import crypto from 'node:crypto';
import {
  civilDaySP,
  deadlineStatus,
  evaluateNicAvoidedCredit,
  informedDeadline,
  nicExposureCents,
  nicRiskForFine,
  nominationDeadlineFromNotification,
  sneAmountToPayCents,
  toCivilDaySP,
} from '../../../../packages/shared-domain/src/fine-rules.ts';
import {
  UF_CAPABILITIES_2026,
  type BrazilianUf,
} from '../../../../packages/shared-domain/src/uf-capabilities.ts';
import {
  normalizeCpf,
  normalizePlate,
  normalizeRenavam,
} from '../../../../packages/shared-domain/src/value-objects/br-identifiers.ts';
import { computeTenantAuditLockKey } from './audit-worm.ts';
import {
  buildPeriodReport,
  civilDaysUntil,
  isOpenNicRiskStatus,
  deadlineView,
  effectiveSneEligible,
  formatDateSP,
  formatDateTimeSP,
  formatTimeSP,
  resolveTowerPeriod,
  toDeadline,
  type FineFact,
  type SavingFact,
} from './control-tower-domain.ts';
import { computeAuditHash } from './security.ts';
import {
  withTenantContext,
  type PgClientLike,
  type PgPoolLike,
} from './tenant-schema.ts';
import { isEvolutionConfigured, sendWhatsappTextPg } from './whatsapp-evolution.ts';

function formatCnpjDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length !== 14) return raw;
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function maskCpf(cpf: string): string {
  const digits = cpf.replace(/\D/g, '').padStart(11, '0').slice(-11);
  return `***.***.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

/** B4 (LGPD): telefone so com os 4 ultimos digitos; o numero inteiro so e lido no servidor, na hora de enviar o WhatsApp. */
export function maskPhone(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (digits.length === 0) return '';
  return `(**) *****-${digits.slice(-4).padStart(4, '*')}`;
}

/** B4 (LGPD): numero da CNH so com os 4 ultimos digitos. */
export function maskCnh(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (digits.length === 0) return '';
  return `*******${digits.slice(-4).padStart(4, '*')}`;
}

function mapSourceLabel(
  source: string | null | undefined,
): 'Via MDF-e · MeuDFe' | 'Via Viagem · TyresControl' | 'Escala Local' {
  if (source === 'MEUDFE') return 'Via MDF-e · MeuDFe';
  if (source === 'TYRESCONTROL') return 'Via Viagem · TyresControl';
  return 'Escala Local';
}

/** Data de documento (CRLV/CNH): 'YYYY-MM-DD' vale ate o fim do dia civil SP (M1); ISO com hora vale como instante. */
function documentExpiryIso(input: string): string {
  const d = informedDeadline(input);
  if (d.at === null) throw new Error(`Data invalida: ${input}`);
  return d.at;
}

/**
 * Grava evento imutavel na trilha WORM (frotas.audit_events) dentro da transacao RLS ativa,
 * serializando a cadeia SHA-256 por empresa via pg_advisory_xact_lock.
 */
export async function appendWormEventTx(
  client: PgClientLike,
  empresaId: number,
  input: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    payload: unknown;
  },
): Promise<void> {
  const lockKey = computeTenantAuditLockKey(`empresa_${empresaId}`);
  await client.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);

  const lastRes = await client.query<{ event_hash: string }>(
    'SELECT event_hash FROM frotas.audit_events ORDER BY id DESC LIMIT 1',
  );
  const prevHash = lastRes.rows[0]?.event_hash ?? 'GENESIS';
  const occurredAtIso = new Date().toISOString();
  const payloadJson = JSON.stringify(input.payload);

  const eventHash = computeAuditHash({
    tenantId: String(empresaId),
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    payloadJson,
    occurredAtIso,
    prevHash,
  });

  await client.query(
    `INSERT INTO frotas.audit_events (
       empresa_id, actor_user_id, action, entity_type, entity_id,
       payload_json, occurred_at_ntp, prev_hash, event_hash
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)`,
    [
      empresaId,
      input.actorUserId,
      input.action,
      input.entityType,
      input.entityId,
      payloadJson,
      occurredAtIso,
      prevHash,
      eventHash,
    ],
  );
}

/** Fluxo bloqueado por regra (nao e erro de servidor): a API responde 409 com o codigo. */
export class FineFlowBlockedError extends Error {
  readonly statusCode = 409;
  readonly code:
    | 'SEM_CONDUTOR'
    | 'PRAZO_DESCONHECIDO'
    | 'PRAZO_A_CONFIRMAR'
    | 'PRAZO_VENCIDO'
    | 'MULTA_COM_TRILHA'
    | 'NAO_ADMITE_INDICACAO'
    | 'SEM_LINK_VALIDO'
    | 'MULTA_ENCERRADA';
  constructor(code: FineFlowBlockedError['code'], message: string) {
    super(message);
    this.name = 'FineFlowBlockedError';
    this.code = code;
  }
}

interface VehicleRow {
  id: string;
  legal_entity_id: string;
  plate: string;
  renavam: string;
  uf: string;
  model_name: string | null;
  crlv_expires_at: string | null;
  crlv_expires_at_source: string | null;
  has_active_gravame: boolean;
  status: string;
  created_at: string;
}
interface DriverRow {
  id: string;
  name: string;
  cpf: string;
  cnh_number: string;
  cnh_category: string;
  cnh_expires_at: string;
  phone_whatsapp: string | null;
  status: string;
  created_at: string;
}
interface AssignmentRow {
  vehicle_id: string;
  driver_id: string;
  source: string;
  started_at?: string | null;
  ended_at?: string | null;
}
interface FineRow {
  id: string;
  vehicle_id: string | null;
  plate: string;
  ait_number: string;
  issuing_agency: string;
  infraction_code: string | null;
  description: string;
  infraction_date: string;
  sne_deadline: string | null;
  sne_deadline_source: string | null;
  driver_id_deadline: string | null;
  driver_id_deadline_source: string | null;
  notification_date: string | null;
  original_amount_cents: string | number;
  sne_eligible: boolean | null;
  sne_eligible_source: string | null;
  admite_indicacao: boolean | null;
  driver_id_pending: boolean;
  nominated_driver_id: string | null;
  status: string;
  created_at: string;
}
interface TermRow {
  id: string;
  fine_id: string;
  driver_id: string;
  decision: string;
  contest_reason: string | null;
  signed_at_ntp: string | null;
  created_at: string;
}
interface SavingRow {
  fine_id: string;
  event_type: string;
  avoided_cost_cents: string | number;
  occurred_at: string;
  audit_status: string;
}

const VEHICLE_COLS =
  'id, legal_entity_id, plate, renavam, uf, model_name, crlv_expires_at, crlv_expires_at_source, has_active_gravame, status, created_at';
const DRIVER_COLS = 'id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status, created_at';
const FINE_COLS = `id, vehicle_id, plate, ait_number, issuing_agency, infraction_code, description,
                infraction_date, sne_deadline, sne_deadline_source, driver_id_deadline, driver_id_deadline_source,
                notification_date::text AS notification_date, original_amount_cents,
                sne_eligible, sne_eligible_source, admite_indicacao, driver_id_pending, nominated_driver_id, status, created_at`;

function queryVehicles(client: PgClientLike) {
  return client.query<VehicleRow>(`SELECT ${VEHICLE_COLS} FROM frotas.vehicles ORDER BY created_at DESC`);
}
function queryDrivers(client: PgClientLike) {
  return client.query<DriverRow>(`SELECT ${DRIVER_COLS} FROM frotas.drivers ORDER BY name ASC`);
}
/** Todas as atribuicoes (inclusive as encerradas): a multa e sugerida pela atribuicao da DATA DA INFRACAO (R-112). */
function queryAssignments(client: PgClientLike) {
  return client.query<AssignmentRow>(
    `SELECT vehicle_id, driver_id, source, started_at, ended_at
       FROM frotas.vehicle_driver_assignments
      ORDER BY started_at DESC`,
  );
}

/** Atribuicao vigente HOJE (listas de veiculos e motoristas): a que nao foi encerrada. */
function currentAssignments(assignments: AssignmentRow[]): AssignmentRow[] {
  return assignments.filter((a) => a.ended_at === null || a.ended_at === undefined);
}

/**
 * R-112: o condutor sugerido para uma multa e o da atribuicao vigente NA DATA DA INFRACAO
 * (started_at <= data E (ended_at nulo OU ended_at > data)); sem atribuicao naquela data = sem condutor.
 * Nunca a atribuicao de hoje. Mais recente primeiro quando houver sobreposicao.
 */
export function assignmentAtInfractionDate(
  assignments: AssignmentRow[],
  vehicleId: string,
  infractionDate: string | number | Date,
): AssignmentRow | undefined {
  const at = new Date(infractionDate).getTime();
  if (!Number.isFinite(at)) return undefined;
  return assignments
    .filter((a) => {
      if (a.vehicle_id !== vehicleId || !a.started_at) return false;
      const start = new Date(a.started_at).getTime();
      const end = a.ended_at ? new Date(a.ended_at).getTime() : null;
      return start <= at && (end === null || end > at);
    })
    .sort((a, b) => new Date(b.started_at as string).getTime() - new Date(a.started_at as string).getTime())[0];
}

/** SQL unico do "condutor na data da infracao" (criacao e confirmacao); parametros: [vehicle_id, infraction_date]. */
const DRIVER_AT_INFRACTION_SQL = `SELECT driver_id FROM frotas.vehicle_driver_assignments
          WHERE vehicle_id = $1 AND started_at <= $2::timestamptz
            AND (ended_at IS NULL OR ended_at > $2::timestamptz)
          ORDER BY started_at DESC LIMIT 1`;
function queryFines(client: PgClientLike) {
  return client.query<FineRow>(`SELECT ${FINE_COLS} FROM frotas.traffic_fines ORDER BY created_at DESC`);
}
function queryTerms(client: PgClientLike) {
  return client.query<TermRow>(
    `SELECT id, fine_id, driver_id, decision, contest_reason, signed_at_ntp, created_at
       FROM frotas.driver_nomination_terms
      ORDER BY created_at DESC`,
  );
}
function querySavings(client: PgClientLike) {
  return client.query<SavingRow>(
    // I5: economia de auto CANCELADO sai da leitura (nao se altera nem apaga a linha: a trilha e so de inclusao)
    `SELECT s.fine_id, s.event_type, s.avoided_cost_cents, s.occurred_at, s.audit_status
       FROM frotas.audited_savings s
       JOIN frotas.traffic_fines f ON f.id = s.fine_id
      WHERE f.status <> 'CANCELLED'
      ORDER BY s.occurred_at DESC`,
  );
}

/** Validade do CRLV que vale como dado: so a informada (ou da notificacao). LEGADO_PADRAO e nulo = sem dado. */
function crlvEffectiveDate(v: Pick<VehicleRow, 'crlv_expires_at' | 'crlv_expires_at_source'>): string | null {
  return v.crlv_expires_at && (v.crlv_expires_at_source === 'INFORMADO' || v.crlv_expires_at_source === 'NOTIFICACAO')
    ? v.crlv_expires_at
    : null;
}

function mapVehicleRows(vehicles: VehicleRow[], assignments: AssignmentRow[], drivers: DriverRow[]) {
  const driverById = new Map(drivers.map((d) => [d.id, d]));
  const assignmentByVehicle = new Map<string, AssignmentRow>();
  for (const a of currentAssignments(assignments)) if (!assignmentByVehicle.has(a.vehicle_id)) assignmentByVehicle.set(a.vehicle_id, a);
  return vehicles.map((v) => {
    const assign = assignmentByVehicle.get(v.id);
    const primaryDrv = assign ? driverById.get(assign.driver_id) : undefined;
    return {
      id: v.id,
      legalEntityId: v.legal_entity_id,
      plate: v.plate,
      renavam: v.renavam,
      uf: v.uf,
      modelName: v.model_name ?? '',
      crlvExpiresAt: v.crlv_expires_at,
      crlvExpiresAtSource: v.crlv_expires_at_source ?? null,
      hasActiveGravame: v.has_active_gravame,
      status: v.status,
      primaryDriver: primaryDrv?.name ?? '',
      createdAt: formatDateTimeSP(v.created_at),
    };
  });
}

/** M2: nenhuma lista devolve CPF inteiro; so mascara e ultimos 4 digitos. */
function mapDriverRows(drivers: DriverRow[], assignments: AssignmentRow[], vehicles: VehicleRow[]) {
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const current = currentAssignments(assignments);
  return drivers.map((d) => {
    const assignRow = current.find((a) => a.driver_id === d.id);
    const assignedVeh = assignRow ? vehicleById.get(assignRow.vehicle_id) : undefined;
    return {
      id: d.id,
      name: d.name,
      cpfMasked: maskCpf(d.cpf),
      cpfLast4: d.cpf.replace(/\D/g, '').slice(-4),
      cnhNumber: maskCnh(d.cnh_number),
      cnhCategory: d.cnh_category || '',
      cnhExpiresAt: d.cnh_expires_at,
      phoneWhatsapp: maskPhone(d.phone_whatsapp),
      defaultVehiclePlate: assignedVeh?.plate ?? '',
      status: d.status,
      createdAt: formatDateTimeSP(d.created_at),
    };
  });
}

interface InfractionContext {
  nowMs: number;
  companyName: string;
  companyCnpj: string;
  vehicles: VehicleRow[];
  drivers: DriverRow[];
  assignments: AssignmentRow[];
  terms: TermRow[];
}

function mapInfractionRows(fines: FineRow[], ctx: InfractionContext) {
  const { nowMs } = ctx;
  const vehicleById = new Map(ctx.vehicles.map((v) => [v.id, v]));
  const vehicleByPlate = new Map(ctx.vehicles.map((v) => [v.plate.toUpperCase(), v]));
  const driverById = new Map(ctx.drivers.map((d) => [d.id, d]));
  const latestTermByFine = new Map<string, TermRow>();
  for (const t of ctx.terms) if (!latestTermByFine.has(t.fine_id)) latestTermByFine.set(t.fine_id, t);

  return fines.map((f) => {
    const vehicle =
      (f.vehicle_id ? vehicleById.get(f.vehicle_id) : undefined) ?? vehicleByPlate.get(f.plate.toUpperCase());
    // R-112: sugestao = atribuicao vigente na DATA DA INFRACAO (nunca a de hoje); sem atribuicao naquela data = sem condutor
    const assignment = vehicle ? assignmentAtInfractionDate(ctx.assignments, vehicle.id, f.infraction_date) : undefined;
    const latestTerm = latestTermByFine.get(f.id);
    // Condutor GRAVADO (indicado ou do termo): base dos rankings. A sugestao so aparece na tela, nunca entra em ranking.
    const recordedDriverId = f.nominated_driver_id ?? latestTerm?.driver_id ?? null;
    // C2: sem condutor = sem condutor. Nunca "o primeiro motorista da empresa".
    const driverId = recordedDriverId ?? assignment?.driver_id ?? null;
    const driver = driverId ? driverById.get(driverId) : undefined;

    const originalCents = Number(f.original_amount_cents ?? 0);
    const nicRisk = nicRiskForFine({ originalCents, admiteIndicacao: f.admite_indicacao });
    const nominationDeadline = deadlineView(f.driver_id_deadline, f.driver_id_deadline_source, nowMs);
    const sneDeadline = deadlineView(f.sne_deadline, f.sne_deadline_source, nowMs);
    const secondsRemaining =
      (nominationDeadline.state === 'URGENTE' || nominationDeadline.state === 'NO_PRAZO') && nominationDeadline.at
        ? Math.max(0, Math.floor((Date.parse(nominationDeadline.at) - nowMs) / 1000))
        : 0;

    let uiStatus: 'pending_driver' | 'link_sent' | 'driver_confirmed' | 'contested' | 'cancelled' = 'pending_driver';
    if (f.status === 'CANCELLED') {
      uiStatus = 'cancelled';
    } else if (f.status === 'DRIVER_NOMINATED' || f.status === 'PAID_SNE' || f.status === 'PAID_FULL') {
      uiStatus = 'driver_confirmed';
    } else if (f.status === 'DRIVER_CONTESTED' || latestTerm?.decision === 'CONTESTED') {
      uiStatus = 'contested';
    } else if (latestTerm?.decision === 'PENDING') {
      uiStatus = 'link_sent';
    }

    const crlvDate = vehicle ? crlvEffectiveDate(vehicle) : null;
    const crlvDays = civilDaysUntil(crlvDate, nowMs);
    const crlvStatus: 'regular' | 'warning' | 'critical' =
      crlvDays === null ? 'warning' : crlvDays < 0 ? 'critical' : crlvDays <= 30 ? 'warning' : 'regular';

    const cpfDigits = driver ? driver.cpf.replace(/\D/g, '').padStart(11, '0') : '';

    return {
      id: f.id,
      aitNumber: f.ait_number,
      organ: f.issuing_agency,
      plate: f.plate,
      vehicleModel: vehicle?.model_name ?? 'Sem dado',
      // fleetCode e filial nao existem no cadastro: sem derivacao nem fallback (os codigos antigos eram inventados)
      fleetCode: 'Sem dado',
      filial: vehicle ? `Unidade / ${vehicle.uf}` : 'Sem dado',
      driverId,
      driverIdRecorded: recordedDriverId,
      semCondutor: driverId === null || !driver,
      driverName: driver?.name ?? 'Sem condutor',
      suggestionSource: recordedDriverId === null && assignment ? mapSourceLabel(assignment.source) : 'Sem dado',
      driverPhone: driver?.phone_whatsapp ? maskPhone(driver.phone_whatsapp) : 'Não informado',
      driverCpfMasked: driver ? maskCpf(cpfDigits) : '',
      driverCpfLast4: cpfDigits.slice(-4),
      cnhCategory: driver?.cnh_category || 'Sem dado',
      dateTime: formatDateTimeSP(f.infraction_date),
      infractionDateIso: new Date(f.infraction_date).toISOString(),
      location: `${f.issuing_agency} · ${vehicle?.uf ?? 'UF sem dado'}`,
      ctbArticle: f.infraction_code ? `Cód. ${f.infraction_code} · CTB` : 'Autuação CTB',
      description: f.description,
      // D-45 (b): gravidade e pontos nao saem do valor da multa (nao ha tabela de codigos com fonte)
      severity: null,
      points: null,
      originalValue: originalCents / 100,
      sne40Value: sneAmountToPayCents(originalCents) / 100,
      nicMultiplier: nicExposureCents(1), // 2x, funcao unica do dominio (CTB 257 par. 8o)
      nicRiskValue: nicRisk.status === 'RISCO' ? nicRisk.nicCents / 100 : 0,
      nicRiskStatus: nicRisk.status,
      admiteIndicacao: f.admite_indicacao,
      sneEligible: effectiveSneEligible(f.sne_eligible, f.sne_eligible_source),
      notificationDate: f.notification_date,
      nominationDeadline,
      sneDeadline,
      initialSecondsRemaining: secondsRemaining,
      status: uiStatus,
      fineStatus: f.status,
      linkSentAt: latestTerm ? formatTimeSP(latestTerm.created_at) : undefined,
      confirmedAt:
        uiStatus === 'driver_confirmed'
          ? formatDateTimeSP(latestTerm?.signed_at_ntp ?? f.created_at)
          : undefined,
      contestReason: latestTerm?.contest_reason ?? undefined,
      crlv: {
        plate: f.plate,
        model: vehicle?.model_name ?? 'Sem dado',
        fleetCode: 'Sem dado',
        renavam: vehicle?.renavam ?? 'Sem dado',
        chassi: 'Sem dado',
        exerciseYear: null,
        uf: vehicle?.uf ?? 'Sem dado',
        ownerName: ctx.companyName,
        ownerCnpj: ctx.companyCnpj,
        category: 'Sem dado',
        fuel: 'Sem dado',
        status: crlvStatus,
        expiresAt: crlvDate ? formatDateSP(crlvDate) : vehicle?.crlv_expires_at ? 'A confirmar' : 'Sem dado',
        securityCode: 'Sem dado',
      },
    };
  });
}

export interface OverviewOptions {
  period?: string | null | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
  nowMs?: number | undefined;
}

export async function getControlTowerOverviewPg(pool: PgPoolLike, empresaId: number, options?: OverviewOptions) {
  const nowMs = options?.nowMs ?? Date.now();
  const period = resolveTowerPeriod({ period: options?.period, from: options?.from, to: options?.to }, nowMs);

  return withTenantContext(pool, empresaId, async (client) => {
    const [empresaRes, vehiclesRes, driversRes, assignmentsRes, finesRes, termsRes, savingsRes, certsRes, auditCountRes] =
      await Promise.all([
        client.query<{ id: number; cnpj: string; razao_social: string }>(
          'SELECT id, cnpj, razao_social FROM frotas.empresa LIMIT 1',
        ),
        queryVehicles(client),
        queryDrivers(client),
        queryAssignments(client),
        queryFines(client),
        queryTerms(client),
        querySavings(client),
        client.query<{ id: string; subject_cnpj: string; valid_to: string; status: string }>(
          `SELECT id, subject_cnpj, valid_to, status
             FROM frotas.certificates_a1
            ORDER BY valid_to DESC`,
        ),
        client.query<{ total: number }>('SELECT count(*)::int AS total FROM frotas.audit_events'),
      ]);

    const empresa = empresaRes.rows[0];
    const companyName = empresa?.razao_social ?? `Empresa ${empresaId}`;
    const companyCnpj = empresa?.cnpj ? formatCnpjDisplay(empresa.cnpj) : 'Sem dado';

    const activeCert = certsRes.rows.find((c) => c.status === 'ACTIVE');
    // e-CNPJ: dias reais do certificado; sem certificado = sem dado (null), nunca 0
    const ecnpjExpiryDays = activeCert ? civilDaysUntil(activeCert.valid_to, nowMs) : null;

    const infractions = mapInfractionRows(finesRes.rows, {
      nowMs,
      companyName,
      companyCnpj,
      vehicles: vehiclesRes.rows,
      drivers: driversRes.rows,
      assignments: assignmentsRes.rows,
      terms: termsRes.rows,
    });
    const infractionById = new Map(infractions.map((i) => [i.id, i]));
    const vehicleRows = mapVehicleRows(vehiclesRes.rows, assignmentsRes.rows, driversRes.rows);
    const driverRows = mapDriverRows(driversRes.rows, assignmentsRes.rows, vehiclesRes.rows);

    // Alertas de conformidade: CRLV, CNH, e-CNPJ A1. Sem data = alerta "sem dado", nunca silencio nem +365 dias.
    const complianceAlerts: Array<{
      id: string;
      type: 'e-CNPJ A1' | 'CRLV-e' | 'CNH';
      subject: string;
      identifier: string;
      daysRemaining: number | null;
      status: 'regular' | 'warning' | 'critical';
      detail: string;
      actionLabel: 'Renovar / Baixar' | 'Avisar';
    }> = [];

    for (const v of vehiclesRes.rows) {
      const date = crlvEffectiveDate(v);
      const d = civilDaysUntil(date, nowMs);
      const base = {
        id: `crlv-${v.id}`,
        type: 'CRLV-e' as const,
        subject: `Placa ${v.plate} · ${v.model_name ?? 'Veículo'}`,
        identifier: `RENAVAM ${v.renavam}`,
        actionLabel: 'Renovar / Baixar' as const,
      };
      if (d === null) {
        complianceAlerts.push({
          ...base,
          daysRemaining: null,
          status: 'warning',
          detail: v.crlv_expires_at ? 'Validade do CRLV-e a confirmar (valor padrão antigo, sem origem)' : 'Validade do CRLV-e sem dado',
        });
      } else if (d <= 30) {
        complianceAlerts.push({
          ...base,
          daysRemaining: d,
          status: d < 0 ? 'critical' : 'warning',
          detail: d < 0 ? 'Licenciamento vencido — risco Art. 230 V CTB' : `CRLV-e vence em ${d} dias (${formatDateSP(date)})`,
        });
      }
    }

    for (const drv of driversRes.rows) {
      const d = civilDaysUntil(drv.cnh_expires_at, nowMs);
      if (d !== null && d <= 30) {
        complianceAlerts.push({
          id: `cnh-${drv.id}`,
          type: 'CNH',
          subject: drv.name,
          identifier: `CNH ${maskCnh(drv.cnh_number)} · Cat. ${drv.cnh_category || 'sem dado'}`,
          daysRemaining: d,
          status: d < 0 ? 'critical' : 'warning',
          detail: d < 0 ? 'CNH vencida — bloqueio preventivo de condução' : `CNH vence em ${d} dias (${formatDateSP(drv.cnh_expires_at)})`,
          actionLabel: 'Avisar',
        });
      }
    }

    if (activeCert && ecnpjExpiryDays !== null) {
      complianceAlerts.push({
        id: `cert-${activeCert.id}`,
        type: 'e-CNPJ A1',
        subject: `Certificado Digital ${companyName}`,
        identifier: formatCnpjDisplay(activeCert.subject_cnpj),
        daysRemaining: ecnpjExpiryDays,
        status: ecnpjExpiryDays < 0 ? 'critical' : ecnpjExpiryDays <= 30 ? 'warning' : 'regular',
        detail:
          ecnpjExpiryDays < 0
            ? 'Certificado vencido — operações bloqueadas (Art. 30)'
            : `Certificado A1 válido até ${formatDateSP(activeCert.valid_to)}`,
        actionLabel: 'Renovar / Baixar',
      });
    } else {
      complianceAlerts.push({
        id: 'cert-pending',
        type: 'e-CNPJ A1',
        subject: `Certificado A1 · ${companyName}`,
        identifier: companyCnpj,
        daysRemaining: null,
        status: 'warning',
        detail: 'Nenhum e-CNPJ A1 importado no cofre (necessário para SERPRO e-Frotas)',
        actionLabel: 'Renovar / Baixar',
      });
    }

    // Economia: so o que esta AUDITADA entra nos totais; as antigas ficam "nao auditadas" (D-55), sem apagar
    // I5 (defesa em profundidade, alem do SQL): multa CANCELLED nao soma economia
    const cancelledFineIds = new Set(finesRes.rows.filter((f) => f.status === 'CANCELLED').map((f) => f.id));
    const savingsRows = savingsRes.rows.filter((s) => !cancelledFineIds.has(s.fine_id));
    const savingsAudited = savingsRows.filter((s) => s.audit_status === 'AUDITADA');
    const sumCents = (rows: SavingRow[], type: string) =>
      rows.filter((s) => s.event_type === type).reduce((acc, s) => acc + Number(s.avoided_cost_cents ?? 0), 0);
    const auditedSneCents = sumCents(savingsAudited, 'SNE_DEADLINE_RESCUED');
    const auditedNicCents = sumCents(savingsAudited, 'NIC_AVOIDED_BY_NOMINATION');
    const notAuditedSavings = savingsRows.filter((s) => s.audit_status !== 'AUDITADA');
    const savingByFineAudited = new Map<string, { sne: number; nic: number }>();
    for (const s of savingsAudited) {
      const e = savingByFineAudited.get(s.fine_id) ?? { sne: 0, nic: 0 };
      if (s.event_type === 'SNE_DEADLINE_RESCUED') e.sne += Number(s.avoided_cost_cents ?? 0) / 100;
      else if (s.event_type === 'NIC_AVOIDED_BY_NOMINATION') e.nic += Number(s.avoided_cost_cents ?? 0) / 100;
      savingByFineAudited.set(s.fine_id, e);
    }

    // M1: mesma definicao do relatorio do periodo (isOpenNicRiskStatus): estado atual da multa, sem olhar o periodo
    const openRiskItems = infractions.filter((i) => isOpenNicRiskStatus(i.fineStatus));
    const monitoredNicRisk = openRiskItems.reduce((acc, i) => acc + i.nicRiskValue, 0);
    const nicSemDadoCount = openRiskItems.filter((i) => i.nicRiskStatus === 'SEM_DADO').length;
    const urgentItems = openRiskItems.filter((i) => i.nominationDeadline.state === 'URGENTE');
    const nearestSeconds =
      urgentItems.length > 0 ? Math.min(...urgentItems.map((i) => i.initialSecondsRemaining)) : 0;
    const countState = (state: string) => openRiskItems.filter((i) => i.nominationDeadline.state === state).length;

    // Rankings (legado, todas as multas): por condutor real, sem "reserva"; NIC so de quem admite indicacao
    const driverRankMap = new Map<
      string,
      {
        id: string;
        name: string;
        filial: string;
        cnhCategory: string;
        cnhPoints: null;
        infractionsCount: number;
        totalCost: number;
        sneSaved: number;
        onTimeRate: number;
        confirmedCount: number;
        status: 'regular' | 'warning' | 'critical';
      }
    >();
    const plateRankMap = new Map<
      string,
      {
        id: string;
        plate: string;
        model: string;
        filial: string;
        infractionsCount: number;
        totalCost: number;
        nicAvoided: number;
        nicSemDado: number;
        crlvStatus: 'regular' | 'warning' | 'critical';
        crlvDue: string;
      }
    >();

    for (const inf of infractions) {
      // ranking por motorista = condutor GRAVADO na multa; sugestao (atribuicao) e atribuicao de hoje nunca entram
      const dKey = inf.driverIdRecorded ?? 'sem-condutor';
      const rankedDriver = inf.driverIdRecorded ? driversRes.rows.find((d) => d.id === inf.driverIdRecorded) : undefined;
      const dPrev = driverRankMap.get(dKey) ?? {
        id: `drv-${dKey}`,
        name: rankedDriver?.name ?? 'Sem condutor',
        filial: inf.filial,
        cnhCategory: rankedDriver?.cnh_category || 'Sem dado',
        cnhPoints: null,
        infractionsCount: 0,
        totalCost: 0,
        sneSaved: 0,
        onTimeRate: 0,
        confirmedCount: 0,
        status: 'regular' as 'regular' | 'warning' | 'critical',
      };
      dPrev.infractionsCount += 1;
      dPrev.totalCost += inf.originalValue;
      if (inf.status === 'driver_confirmed') dPrev.confirmedCount += 1;
      dPrev.sneSaved += savingByFineAudited.get(inf.id)?.sne ?? 0;
      dPrev.onTimeRate = Math.round((dPrev.confirmedCount / dPrev.infractionsCount) * 100);
      // situacao pelos prazos reais (nao por pontos): vencido = critico, urgente = atencao
      if (inf.status !== 'driver_confirmed') {
        if (inf.nominationDeadline.state === 'VENCIDO') dPrev.status = 'critical';
        else if (inf.nominationDeadline.state === 'URGENTE' && dPrev.status !== 'critical') dPrev.status = 'warning';
      }
      driverRankMap.set(dKey, dPrev);

      const pKey = inf.plate;
      const pPrev = plateRankMap.get(pKey) ?? {
        id: `plt-${pKey}`,
        plate: inf.plate,
        model: inf.vehicleModel,
        filial: inf.filial,
        infractionsCount: 0,
        totalCost: 0,
        nicAvoided: 0,
        nicSemDado: 0,
        crlvStatus: inf.crlv.status,
        crlvDue: inf.crlv.expiresAt,
      };
      pPrev.infractionsCount += 1;
      pPrev.totalCost += inf.originalValue;
      pPrev.nicAvoided += savingByFineAudited.get(inf.id)?.nic ?? 0;
      if (isOpenNicRiskStatus(inf.fineStatus) && inf.nicRiskStatus === 'SEM_DADO') pPrev.nicSemDado += 1;
      plateRankMap.set(pKey, pPrev);
    }

    // Contrato do periodo (D-47): do servidor, a partir das linhas
    const fineFacts: FineFact[] = finesRes.rows.map((f) => {
      const inf = infractionById.get(f.id);
      return {
        id: f.id,
        plate: f.plate,
        aitNumber: f.ait_number,
        infractionDate: f.infraction_date,
        originalCents: Number(f.original_amount_cents ?? 0),
        status: f.status,
        driverIdPending: f.driver_id_pending,
        admiteIndicacao: f.admite_indicacao,
        sneEligible: effectiveSneEligible(f.sne_eligible, f.sne_eligible_source),
        driverIdDeadline: toDeadline(f.driver_id_deadline, f.driver_id_deadline_source),
        sneDeadline: toDeadline(f.sne_deadline, f.sne_deadline_source),
        driverId: inf?.driverIdRecorded ?? null,
      };
    });
    const savingFacts: SavingFact[] = savingsRows.map((s) => ({
      fineId: s.fine_id,
      eventType: s.event_type,
      avoidedCents: Number(s.avoided_cost_cents ?? 0),
      occurredAt: s.occurred_at,
      auditStatus: s.audit_status,
    }));
    const reportInput = {
      nowMs,
      fines: fineFacts,
      savings: savingFacts,
      drivers: driversRes.rows.map((d) => ({ id: d.id, name: d.name, cnhExpiresAt: d.cnh_expires_at })),
      vehicles: vehiclesRes.rows.map((v) => ({ id: v.id, plate: v.plate, crlvExpiresAt: crlvEffectiveDate(v) })),
    };
    const periodReport = buildPeriodReport({ ...reportInput, period });

    // monthlyHistory (campo antigo): 6 meses civis SP reais, mesma fonte da serie nova
    const todaySp = civilDaySP(nowMs);
    const monthStart = (() => {
      const y = Number(todaySp.slice(0, 4));
      const m = Number(todaySp.slice(5, 7));
      const total = y * 12 + (m - 1) - 5;
      return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}-01`;
    })();
    const sixMonths = buildPeriodReport({
      ...reportInput,
      period: { from: monthStart, to: todaySp, days: 0, rotulo: 'personalizado' },
    }).blocos.serieMensal.itens as Array<{
      rotulo: string;
      economiaSneCents: number;
      economiaNicCents: number;
      exposicaoNicCents: number;
    }>;
    const monthlyHistory = sixMonths.map((s) => ({
      month: s.rotulo.slice(0, 3),
      sneSaved: s.economiaSneCents / 100,
      nicAvoided: s.economiaNicCents / 100,
      nicExposure: s.exposicaoNicCents / 100,
    }));

    return {
      company: {
        empresaId,
        name: companyName,
        cnpj: companyCnpj,
        activeVehicles: vehiclesRes.rows.filter((v) => v.status === 'ACTIVE').length,
        activeDrivers: driversRes.rows.filter((d) => d.status === 'ACTIVE').length,
        // convenio SERPRO nao e lido de nenhuma fonte: sem dado (era texto fixo "SNE Ativo")
        serproAgreement: null,
        ecnpjExpiryDays,
      },
      vehicles: vehicleRows,
      drivers: driverRows,
      infractions,
      complianceAlerts,
      driverRankings: [...driverRankMap.values()].sort((a, b) => b.totalCost - a.totalCost),
      plateRankings: [...plateRankMap.values()].sort((a, b) => b.totalCost - a.totalCost),
      kpis: {
        auditedSne: auditedSneCents / 100,
        auditedNic: auditedNicCents / 100,
        totalAuditedEconomy: (auditedSneCents + auditedNicCents) / 100,
        monitoredNicRisk,
        openRiskCount: openRiskItems.length,
        critical72hCount: urgentItems.length,
        nearestSeconds,
        // indice unico inventado (40/35/25) removido: ver healthComponents
        healthScore: null,
        nicSemDadoCount,
        prazoDesconhecidoCount: countState('DESCONHECIDO'),
        prazoAConfirmarCount: countState('A_CONFIRMAR'),
        vencidoCount: countState('VENCIDO'),
        economiaNaoAuditadaCount: notAuditedSavings.length,
      },
      healthComponents: periodReport.blocos.saude.componentes,
      monthlyHistory,
      // contrato novo (aditivo): periodo real, fonte/formula/periodo por bloco
      periodReport,
      auditCount: Number(auditCountRes.rows[0]?.total ?? 0),
    };
  });
}

/** M2: lista de veiculos sem recalcular o overview inteiro. */
export async function listVehiclesPg(pool: PgPoolLike, empresaId: number) {
  return withTenantContext(pool, empresaId, async (client) => {
    const [vehicles, assignments, drivers] = await Promise.all([
      queryVehicles(client),
      queryAssignments(client),
      queryDrivers(client),
    ]);
    return mapVehicleRows(vehicles.rows, assignments.rows, drivers.rows);
  });
}

/** M2: motoristas com CPF mascarado, sem recalcular o overview inteiro. */
export async function listDriversPg(pool: PgPoolLike, empresaId: number) {
  return withTenantContext(pool, empresaId, async (client) => {
    const [drivers, assignments, vehicles] = await Promise.all([
      queryDrivers(client),
      queryAssignments(client),
      queryVehicles(client),
    ]);
    return mapDriverRows(drivers.rows, assignments.rows, vehicles.rows);
  });
}

/** M2: multas (infractions) sem recalcular KPIs, rankings e serie. */
export async function listFinesPg(pool: PgPoolLike, empresaId: number, nowMs = Date.now()) {
  return withTenantContext(pool, empresaId, async (client) => {
    const [empresa, fines, vehicles, drivers, assignments, terms] = await Promise.all([
      client.query<{ cnpj: string; razao_social: string }>('SELECT cnpj, razao_social FROM frotas.empresa LIMIT 1'),
      queryFines(client),
      queryVehicles(client),
      queryDrivers(client),
      queryAssignments(client),
      queryTerms(client),
    ]);
    const e = empresa.rows[0];
    return mapInfractionRows(fines.rows, {
      nowMs,
      companyName: e?.razao_social ?? `Empresa ${empresaId}`,
      companyCnpj: e?.cnpj ? formatCnpjDisplay(e.cnpj) : 'Sem dado',
      vehicles: vehicles.rows,
      drivers: drivers.rows,
      assignments: assignments.rows,
      terms: terms.rows,
    });
  });
}

export async function createVehiclePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    legalEntityId?: string | undefined;
    plate: string;
    renavam: string;
    uf: BrazilianUf;
    modelName?: string | undefined;
    crlvExpiresAt?: string | null | undefined;
    hasActiveGravame?: boolean | undefined;
  },
) {
  if (!(input.uf in UF_CAPABILITIES_2026)) {
    throw new Error(`UF invalida: ${input.uf}`);
  }
  const plate = normalizePlate(input.plate);
  const renavam = normalizeRenavam(input.renavam);
  const id = `veh_${crypto.randomUUID().slice(0, 12)}`;

  return withTenantContext(pool, empresaId, async (client) => {
    let legalEntityId = input.legalEntityId;
    if (!legalEntityId) {
      const leRes = await client.query<{ id: string }>(
        'SELECT id FROM frotas.legal_entities ORDER BY created_at ASC LIMIT 1',
      );
      legalEntityId = leRes.rows[0]?.id;
      if (!legalEntityId) {
        throw new Error('Nenhuma unidade/CNPJ (legal_entity) cadastrada para esta empresa.');
      }
    }

    // Sem data de CRLV informada: grava nulo e origem nula ("sem dado"); nunca agora + 365 dias
    const crlvIso = input.crlvExpiresAt ? documentExpiryIso(input.crlvExpiresAt) : null;

    await client.query(
      `INSERT INTO frotas.vehicles (
         id, empresa_id, legal_entity_id, plate, renavam, uf, model_name,
         crlv_expires_at, crlv_expires_at_source, has_active_gravame, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ACTIVE')`,
      [
        id,
        empresaId,
        legalEntityId,
        plate,
        renavam,
        input.uf,
        input.modelName?.trim() || null,
        crlvIso,
        crlvIso ? 'INFORMADO' : null,
        Boolean(input.hasActiveGravame),
      ],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_CREATED',
      entityType: 'vehicle',
      entityId: id,
      payload: { plate, renavam, uf: input.uf, modelName: input.modelName ?? null },
    });

    return {
      id,
      legalEntityId,
      plate,
      renavam,
      uf: input.uf,
      modelName: input.modelName?.trim() || '',
      crlvExpiresAt: crlvIso,
      crlvExpiresAtSource: crlvIso ? 'INFORMADO' : null,
      hasActiveGravame: Boolean(input.hasActiveGravame),
      status: 'ACTIVE',
    };
  });
}

export async function createDriverPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    name: string;
    cpf: string;
    cnhNumber: string;
    cnhCategory?: string | undefined;
    cnhExpiresAt: string;
    phoneWhatsapp?: string | undefined;
  },
) {
  const cpf = normalizeCpf(input.cpf);
  const cnhNumber = input.cnhNumber.replace(/\D/g, '');
  if (!input.name.trim() || !cnhNumber || !input.cnhExpiresAt) {
    throw new Error('Campos obrigatorios: name, cpf, cnhNumber e cnhExpiresAt.');
  }
  const id = `drv_${crypto.randomUUID().slice(0, 12)}`;
  const cnhExpiresIso = documentExpiryIso(input.cnhExpiresAt);
  // B6: sem categoria informada nao ha categoria (nunca 'B' por padrao): a coluna e NOT NULL, entao grava vazio = "sem dado"
  const cnhCategory = (input.cnhCategory ?? '').trim().toUpperCase().slice(0, 5);
  const phone = (input.phoneWhatsapp ?? '').replace(/\D/g, '') || null;

  return withTenantContext(pool, empresaId, async (client) => {
    await client.query(
      `INSERT INTO frotas.drivers (
         id, empresa_id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE')`,
      [id, empresaId, input.name.trim(), cpf, cnhNumber, cnhCategory, cnhExpiresIso, phone],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DRIVER_CREATED',
      entityType: 'driver',
      entityId: id,
      payload: { name: input.name.trim(), cnhCategory },
    });

    return {
      id,
      name: input.name.trim(),
      cpfMasked: maskCpf(cpf),
      cpfLast4: cpf.slice(-4),
      cnhNumber: maskCnh(cnhNumber),
      cnhCategory,
      cnhExpiresAt: cnhExpiresIso,
      phoneWhatsapp: maskPhone(phone),
      status: 'ACTIVE',
    };
  });
}

/**
 * Prazos de uma multa a gravar (D-44 c): prazo INFORMADO vence; senao, com data de notificacao, prazo legal calculado
 * (NOTIFICACAO); senao nulo e origem nula ("prazo desconhecido"). Nunca prazo padrao.
 */
export function resolveFineDeadlines(input: {
  notificationDate?: string | null | undefined;
  driverIdDeadlineIso?: string | null | undefined;
  sneDeadlineIso?: string | null | undefined;
}) {
  const notificationDay =
    input.notificationDate === null || input.notificationDate === undefined || input.notificationDate === ''
      ? null
      : /^\d{4}-\d{2}-\d{2}$/.test(input.notificationDate)
        ? toCivilDaySP(input.notificationDate)
        : null;
  if (input.notificationDate && notificationDay === null) {
    throw new Error('Data de notificacao invalida: use AAAA-MM-DD (dia civil de Sao Paulo).');
  }
  const informed = input.driverIdDeadlineIso ? informedDeadline(input.driverIdDeadlineIso) : null;
  if (input.driverIdDeadlineIso && informed?.at === null) {
    throw new Error('Prazo de indicacao invalido.');
  }
  const nomination =
    informed && informed.at !== null
      ? informed
      : notificationDay !== null
        ? nominationDeadlineFromNotification(notificationDay)
        : { at: null, source: null };
  const sneInformed = input.sneDeadlineIso ? informedDeadline(input.sneDeadlineIso) : null;
  if (input.sneDeadlineIso && sneInformed?.at === null) {
    throw new Error('Prazo SNE invalido.');
  }
  const sne = sneInformed && sneInformed.at !== null ? sneInformed : { at: null, source: null };
  return { notificationDay, nomination, sne };
}

export async function createFinePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string | undefined;
    infractionCode?: string | undefined;
    description: string;
    originalAmountCents: number;
    driverId?: string | null | undefined;
    infractionDateIso?: string | undefined;
    notificationDate?: string | null | undefined;
    sneDeadlineIso?: string | undefined;
    driverIdDeadlineIso?: string | undefined;
    sneEligible?: boolean | null | undefined;
    admiteIndicacao?: boolean | null | undefined;
  },
) {
  const plate = normalizePlate(input.plate);
  const aitNumber = input.aitNumber.trim().toUpperCase();
  if (!aitNumber || !input.description.trim() || Number(input.originalAmountCents) < 0) {
    throw new Error('Campos obrigatorios: plate, aitNumber, description e originalAmountCents.');
  }
  // Data da infracao e orgao autuador sao dado do auto: sem eles nao se grava (nada de "agora" nem orgao generico)
  if (!input.infractionDateIso || Number.isNaN(Date.parse(input.infractionDateIso))) {
    throw new Error('Campo obrigatorio: infractionDateIso (data da infracao).');
  }
  const issuingAgency = input.issuingAgency?.trim();
  if (!issuingAgency) {
    throw new Error('Campo obrigatorio: issuingAgency (orgao autuador).');
  }

  const id = `fin_${crypto.randomUUID().slice(0, 12)}`;
  const infractionIso = new Date(input.infractionDateIso).toISOString();
  const { notificationDay, nomination, sne } = resolveFineDeadlines(input);
  const sneEligible = typeof input.sneEligible === 'boolean' ? input.sneEligible : null;
  const admiteIndicacao = typeof input.admiteIndicacao === 'boolean' ? input.admiteIndicacao : null;

  return withTenantContext(pool, empresaId, async (client) => {
    const vehRes = await client.query<{ id: string }>(
      'SELECT id FROM frotas.vehicles WHERE plate = $1 LIMIT 1',
      [plate],
    );
    const vehicleId = vehRes.rows[0]?.id ?? null;

    // R-112: sem condutor escolhido, a sugestao e a atribuicao vigente na DATA DA INFRACAO (nao a de hoje)
    let nominatedDriverId = input.driverId ?? null;
    if (!nominatedDriverId && vehicleId) {
      const assignRes = await client.query<{ driver_id: string }>(DRIVER_AT_INFRACTION_SQL, [vehicleId, infractionIso]);
      nominatedDriverId = assignRes.rows[0]?.driver_id ?? null;
    }

    await client.query(
      `INSERT INTO frotas.traffic_fines (
         id, empresa_id, vehicle_id, plate, ait_number, issuing_agency, infraction_code,
         description, infraction_date, notification_date,
         sne_deadline, sne_deadline_source, driver_id_deadline, driver_id_deadline_source,
         original_amount_cents, sne_eligible, sne_eligible_source, admite_indicacao,
         driver_id_pending, nominated_driver_id, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, TRUE, $19, 'OPEN')`,
      [
        id,
        empresaId,
        vehicleId,
        plate,
        aitNumber,
        issuingAgency,
        input.infractionCode?.trim() || null,
        input.description.trim(),
        infractionIso,
        notificationDay,
        sne.at,
        sne.source,
        nomination.at,
        nomination.source,
        Math.round(Number(input.originalAmountCents)),
        sneEligible,
        sneEligible === null ? null : 'INFORMADO',
        admiteIndicacao,
        nominatedDriverId,
      ],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FINE_REGISTERED',
      entityType: 'traffic_fine',
      entityId: id,
      payload: {
        plate,
        aitNumber,
        originalAmountCents: Math.round(Number(input.originalAmountCents)),
        nominationDeadlineSource: nomination.source,
        sneDeadlineSource: sne.source,
        admiteIndicacao,
        sneEligible,
      },
    });

    return {
      id,
      plate,
      aitNumber,
      vehicleId,
      nominatedDriverId,
      status: 'OPEN',
      nominationDeadline: { at: nomination.at, source: nomination.source },
      sneDeadline: { at: sne.at, source: sne.source },
      admiteIndicacao,
      sneEligible,
    };
  });
}

export async function dispatchZeroAppLinkPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
  options?: { cnpjDigits?: string | undefined },
) {
  const baseResult = await withTenantContext(pool, empresaId, async (client) => {
    const fineRes = await client.query<{
      id: string;
      vehicle_id: string | null;
      nominated_driver_id: string | null;
      plate: string;
      ait_number: string;
      status: string;
      admite_indicacao: boolean | null;
      driver_id_deadline: string | null;
      driver_id_deadline_source: string | null;
    }>(
      `SELECT id, vehicle_id, nominated_driver_id, plate, ait_number, status, admite_indicacao,
              driver_id_deadline, driver_id_deadline_source
         FROM frotas.traffic_fines WHERE id = $1 LIMIT 1`,
      [fineId],
    );
    const fine = fineRes.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada.');
    }

    // M5: multa que nao esta em aberto ou que nao admite indicacao (admite_indicacao = false) nao recebe link
    if (fine.status !== 'OPEN') {
      throw new FineFlowBlockedError(
        'MULTA_ENCERRADA',
        `Multa ${fine.ait_number} nao esta em aberto (${fine.status}): o link nao pode ser enviado (envio bloqueado).`,
      );
    }
    if (fine.admite_indicacao === false) {
      throw new FineFlowBlockedError(
        'NAO_ADMITE_INDICACAO',
        `Multa ${fine.ait_number} nao admite indicacao de condutor: o link nao pode ser enviado (envio bloqueado).`,
      );
    }

    // R-112/C2: o link so vai para o condutor JA ESCOLHIDO na multa (indicado pelo gestor ou a sugestao da data da
    // infracao gravada/confirmada). Este envio nao grava nominated_driver_id por conta propria e nao busca atribuicao de hoje.
    const driverId = fine.nominated_driver_id;
    if (!driverId) {
      throw new FineFlowBlockedError(
        'SEM_CONDUTOR',
        `Multa ${fine.ait_number} sem condutor: escolha ou confirme o condutor antes de enviar o link Zero-App (envio bloqueado).`,
      );
    }

    // A9: o link vale ate o prazo legal de fonte; sem prazo de fonte ou vencido, nao ha ate quando valer
    const nominationDeadline = toDeadline(fine.driver_id_deadline, fine.driver_id_deadline_source);
    const dlStatus = deadlineStatus(nominationDeadline, Date.now());
    if (dlStatus.state === 'DESCONHECIDO') {
      throw new FineFlowBlockedError(
        'PRAZO_DESCONHECIDO',
        `Multa ${fine.ait_number} sem prazo de indicacao: informe a data de notificacao ou o prazo da NA antes de enviar o link (envio bloqueado).`,
      );
    }
    if (dlStatus.state === 'A_CONFIRMAR') {
      throw new FineFlowBlockedError(
        'PRAZO_A_CONFIRMAR',
        `Multa ${fine.ait_number} com prazo de indicacao a confirmar (valor padrao antigo): confirme o prazo antes de enviar o link (envio bloqueado).`,
      );
    }
    if (dlStatus.state === 'VENCIDO') {
      throw new FineFlowBlockedError(
        'PRAZO_VENCIDO',
        `Prazo de indicacao da multa ${fine.ait_number} vencido: o link nao pode ser enviado (envio bloqueado).`,
      );
    }

    const drvPhoneRes = await client.query<{ name: string; phone_whatsapp: string | null }>(
      'SELECT name, phone_whatsapp FROM frotas.drivers WHERE id = $1 LIMIT 1',
      [driverId],
    );
    const driverPhone = drvPhoneRes.rows[0]?.phone_whatsapp ?? null;
    const driverName = drvPhoneRes.rows[0]?.name ?? 'Condutor';

    // M4: cada novo envio recolhe os links PENDING anteriores da multa (o schema nao tem estado "revogado": o termo e
    // mantido, sem apagar, e o prazo do link anterior e encerrado agora; o link velho passa a responder "substituido")
    const revoked = await client.query(
      `UPDATE frotas.driver_nomination_terms
          SET expires_at = NOW()
        WHERE fine_id = $1 AND decision = 'PENDING' AND expires_at > NOW()`,
      [fineId],
    );

    const termId = `trm_${crypto.randomUUID().slice(0, 12)}`;
    const rawToken = `${empresaId}.${crypto.randomBytes(24).toString('base64url')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    // validade = prazo legal de fonte (nao 72 h fixas)
    const expiresIso = nominationDeadline.at as string;

    await client.query(
      `INSERT INTO frotas.driver_nomination_terms (
         id, empresa_id, fine_id, driver_id, token_hash_sha256, decision, expires_at
       ) VALUES ($1, $2, $3, $4, $5, 'PENDING', $6)`,
      [termId, empresaId, fineId, driverId, tokenHash, expiresIso],
    );

    const canalRes = await client.query<{ status: string }>(
      `SELECT status FROM frotas.wpp_canal WHERE status = 'conectado' LIMIT 1`,
    );
    const canalConectado = canalRes.rows.length > 0;

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'ZERO_APP_LINK_DISPATCHED',
      entityType: 'traffic_fine',
      entityId: fineId,
      payload: { termId, driverId, plate: fine.plate, aitNumber: fine.ait_number, revokedPendingTerms: revoked.rowCount ?? 0 },
    });

    return {
      termId,
      rawToken,
      fineId,
      driverId,
      driverName,
      driverPhone,
      plate: fine.plate,
      aitNumber: fine.ait_number,
      canalConectado,
      linkSentAt: formatTimeSP(new Date().toISOString()),
      linkExpiresAt: expiresIso,
    };
  });

  const publicPath = `/m/${baseResult.rawToken}`;

  // Disparo real via Evolution API (padrao RepOne) com fallback seguro se canal desconectado
  if (
    options?.cnpjDigits &&
    baseResult.driverPhone &&
    baseResult.canalConectado &&
    isEvolutionConfigured()
  ) {
    const publicBase = (process.env.APP_PUBLIC_URL ?? 'https://frotas360.softham.com.br').replace(
      /\/+$/,
      '',
    );
    const deepLink = `${publicBase}${publicPath}`;
    const text = [
      `Olá ${baseResult.driverName},`,
      '',
      `SoftHam Frotas 360 — Indicação de Condutor (NIC)`,
      `Placa: ${baseResult.plate} | AIT: ${baseResult.aitNumber}`,
      `Confirme sua indicação em 2 toques (sem instalar app). Sem a indicação, a empresa pode receber a multa NIC, que é 2× a multa original (CTB art. 257, § 8º).`,
      `Este link vale até o prazo legal informado: ${formatDateSP(baseResult.linkExpiresAt)}.`,
      deepLink,
    ].join('\n');

    try {
      await sendWhatsappTextPg(pool, empresaId, actorUserId, options.cnpjDigits, {
        number: baseResult.driverPhone,
        text,
        fineId,
      });
      return {
        termId: baseResult.termId,
        fineId: baseResult.fineId,
        driverId: baseResult.driverId,
        linkSentAt: baseResult.linkSentAt,
        linkExpiresAt: baseResult.linkExpiresAt,
        publicToken: baseResult.rawToken,
        publicPath,
        whatsappDelivered: true,
        deliveryChannel: 'WHATSAPP_EVOLUTION',
      };
    } catch (err) {
      return {
        termId: baseResult.termId,
        fineId: baseResult.fineId,
        driverId: baseResult.driverId,
        linkSentAt: baseResult.linkSentAt,
        linkExpiresAt: baseResult.linkExpiresAt,
        publicToken: baseResult.rawToken,
        publicPath,
        whatsappDelivered: false,
        deliveryChannel: 'FALLBACK_QUEUE',
        deliveryReason: err instanceof Error ? err.message : 'Falha no envio Evolution.',
      };
    }
  }

  return {
    termId: baseResult.termId,
    fineId: baseResult.fineId,
    driverId: baseResult.driverId,
    linkSentAt: baseResult.linkSentAt,
    linkExpiresAt: baseResult.linkExpiresAt,
    publicToken: baseResult.rawToken,
    publicPath,
    whatsappDelivered: false,
    deliveryChannel: 'FALLBACK_QUEUE',
    deliveryReason: !baseResult.canalConectado
      ? 'Canal WhatsApp desconectado — pareie o QR Code em Canal WhatsApp.'
      : 'Telefone do condutor nao informado.',
  };
}

export async function confirmDriverNominationPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
  input: { cpfLast4?: string | undefined; ipAddress?: string | undefined },
) {
  return withTenantContext(pool, empresaId, async (client) => {
    const fineRes = await client.query<{
      id: string;
      plate: string;
      ait_number: string;
      original_amount_cents: string | number;
      nominated_driver_id: string | null;
      vehicle_id: string | null;
      infraction_date: string;
      status: string;
      admite_indicacao: boolean | null;
      driver_id_deadline: string | null;
      driver_id_deadline_source: string | null;
    }>(
      `SELECT id, plate, ait_number, original_amount_cents, nominated_driver_id, vehicle_id, infraction_date, status,
              admite_indicacao, driver_id_deadline, driver_id_deadline_source
         FROM frotas.traffic_fines WHERE id = $1 LIMIT 1`,
      [fineId],
    );
    const fine = fineRes.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada.');
    }

    // multa liquidada ou cancelada nao volta a "indicada" por clique do gestor
    if (fine.status === 'PAID_SNE' || fine.status === 'PAID_FULL' || fine.status === 'CANCELLED') {
      throw new FineFlowBlockedError(
        'MULTA_ENCERRADA',
        `Multa ${fine.ait_number} ja esta encerrada (${fine.status}): nao ha indicacao a confirmar.`,
      );
    }

    // C2/R-112: sem condutor na multa nao ha indicacao a confirmar; a sugestao e a atribuicao vigente NA DATA DA
    // INFRACAO (nunca a de hoje), e o gestor a confirma neste clique. Nenhuma "reserva" em motorista.
    let driverId = fine.nominated_driver_id;
    if (!driverId && fine.vehicle_id && !Number.isNaN(new Date(fine.infraction_date).getTime())) {
      const assignRes = await client.query<{ driver_id: string }>(DRIVER_AT_INFRACTION_SQL, [
        fine.vehicle_id,
        new Date(fine.infraction_date).toISOString(),
      ]);
      driverId = assignRes.rows[0]?.driver_id ?? null;
    }
    if (!driverId) {
      throw new FineFlowBlockedError(
        'SEM_CONDUTOR',
        `Multa ${fine.ait_number} sem condutor: indique o condutor antes de confirmar a indicacao.`,
      );
    }

    const drvRes = await client.query<{ id: string; name: string; cpf: string }>(
      'SELECT id, name, cpf FROM frotas.drivers WHERE id = $1 LIMIT 1',
      [driverId],
    );
    const driver = drvRes.rows[0];
    if (!driver) {
      throw new Error('Motorista nao encontrado.');
    }

    if (input.cpfLast4) {
      const cleanLast4 = input.cpfLast4.replace(/\D/g, '');
      const expectedLast4 = driver.cpf.replace(/\D/g, '').slice(-4);
      if (cleanLast4 !== expectedLast4) {
        throw new Error('Ultimos 4 digitos do CPF nao conferem com o condutor.');
      }
    }

    // I4: so confirma com link PENDING valido (nao expirado) do condutor ATUAL da multa; termo de outro condutor ou ja
    // recolhido nao serve, e nenhum termo ACCEPTED e criado do nada.
    const pendingTerm = await client.query<{ id: string }>(
      `SELECT id FROM frotas.driver_nomination_terms
        WHERE fine_id = $1 AND driver_id = $2 AND decision = 'PENDING' AND expires_at > NOW()
        ORDER BY created_at DESC LIMIT 1`,
      [fineId, driver.id],
    );
    const term = pendingTerm.rows[0];
    if (!term) {
      throw new FineFlowBlockedError(
        'SEM_LINK_VALIDO',
        `Multa ${fine.ait_number}: nao ha link valido para o condutor atual; reenvie o link ao condutor antes de confirmar.`,
      );
    }
    const cpfVerified = Boolean(input.cpfLast4);

    const nowIso = new Date().toISOString();
    const termHash = crypto
      .createHash('sha256')
      .update(`${empresaId}|${fineId}|${driver.id}|ACCEPTED|${nowIso}`)
      .digest('hex');

    await client.query(
      `UPDATE frotas.traffic_fines
          SET status = 'DRIVER_NOMINATED',
              driver_id_pending = FALSE,
              nominated_driver_id = $2,
              updated_at = NOW()
        WHERE id = $1`,
      [fineId, driver.id],
    );

    await client.query(
      `UPDATE frotas.driver_nomination_terms
          SET decision = 'ACCEPTED',
              cpf_last4_verified = $5,
              signed_at_ntp = $2,
              ip_address = $3,
              term_hash_sha256 = $4
        WHERE id = $1`,
      [term.id, nowIso, input.ipAddress ?? '127.0.0.1', termHash, cpfVerified],
    );

    // D-52 (a): o clique do gestor registra a indicacao mas NAO credita economia. So o aceite do proprio condutor
    // (link com CPF) dentro do prazo de fonte credita (public-zero-app-pg.ts). A regra e a funcao do dominio.
    const economyCredit = evaluateNicAvoidedCredit({
      originalCents: Number(fine.original_amount_cents ?? 0),
      admiteIndicacao: fine.admite_indicacao,
      nominationDeadline: toDeadline(fine.driver_id_deadline, fine.driver_id_deadline_source),
      acceptance: { by: 'GESTOR', atMs: Date.parse(nowIso) },
    });

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DRIVER_NOMINATION_CONFIRMED',
      entityType: 'traffic_fine',
      entityId: fineId,
      // sem protocolo: nao ha integracao SERPRO que o emita (o "SERPRO-IND-xxxx" era inventado)
      payload: { driverId: driver.id, economyCredit: { creditavel: economyCredit.creditavel, motivo: economyCredit.motivo } },
    });

    return {
      fineId,
      protocolNumber: null,
      confirmedAt: formatDateTimeSP(nowIso),
      economyCredit,
    };
  });
}

export async function contestDriverNominationPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
  input: { reason: string; ipAddress?: string },
) {
  const reason = input.reason.trim();
  if (!reason) {
    throw new Error('Informe o motivo da contestacao.');
  }

  return withTenantContext(pool, empresaId, async (client) => {
    const fineRes = await client.query<{ id: string; nominated_driver_id: string | null }>(
      'SELECT id, nominated_driver_id FROM frotas.traffic_fines WHERE id = $1 LIMIT 1',
      [fineId],
    );
    const fine = fineRes.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada.');
    }

    await client.query(
      `UPDATE frotas.traffic_fines
          SET status = 'DRIVER_CONTESTED',
              driver_id_pending = FALSE,
              updated_at = NOW()
        WHERE id = $1`,
      [fineId],
    );

    const existingTerm = await client.query<{ id: string }>(
      `SELECT id FROM frotas.driver_nomination_terms
        WHERE fine_id = $1 AND decision = 'PENDING'
        ORDER BY created_at DESC LIMIT 1`,
      [fineId],
    );

    const nowIso = new Date().toISOString();
    if (existingTerm.rows[0]) {
      await client.query(
        `UPDATE frotas.driver_nomination_terms
            SET decision = 'CONTESTED',
                contest_reason = $2,
                signed_at_ntp = $3,
                ip_address = $4
          WHERE id = $1`,
        [existingTerm.rows[0].id, reason, nowIso, input.ipAddress ?? '127.0.0.1'],
      );
    } else if (fine.nominated_driver_id) {
      const termId = `trm_${crypto.randomUUID().slice(0, 12)}`;
      const tokenHash = crypto
        .createHash('sha256')
        .update(`${fineId}:${fine.nominated_driver_id}:${crypto.randomUUID()}`)
        .digest('hex');
      await client.query(
        `INSERT INTO frotas.driver_nomination_terms (
           id, empresa_id, fine_id, driver_id, token_hash_sha256, decision,
           contest_reason, signed_at_ntp, ip_address, expires_at
         ) VALUES ($1, $2, $3, $4, $5, 'CONTESTED', $6, $7, $8, $9)`,
        [
          termId,
          empresaId,
          fineId,
          fine.nominated_driver_id,
          tokenHash,
          reason,
          nowIso,
          input.ipAddress ?? '127.0.0.1',
          nowIso, // termo ja decidido: nao ha link futuro a expirar
        ],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DRIVER_NOMINATION_CONTESTED',
      entityType: 'traffic_fine',
      entityId: fineId,
      payload: { reason },
    });

    return { fineId, status: 'contested', contestReason: reason };
  });
}

export async function updateVehiclePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  vehicleId: string,
  input: {
    plate: string;
    renavam: string;
    uf: BrazilianUf;
    modelName?: string | undefined;
    crlvExpiresAt?: string | null | undefined;
    hasActiveGravame?: boolean | undefined;
    status?: 'ACTIVE' | 'MAINTENANCE' | 'DEMOBILIZING' | 'INACTIVE' | undefined;
  },
) {
  if (!(input.uf in UF_CAPABILITIES_2026)) {
    throw new Error(`UF invalida: ${input.uf}`);
  }
  const plate = normalizePlate(input.plate);
  const renavam = normalizeRenavam(input.renavam);
  const status = input.status ?? 'ACTIVE';
  // undefined = nao mexe na validade; null/vazio = limpa (sem dado); data = INFORMADO (nunca agora + 365 dias).
  // Mesma data civil SP que a gravada = nao muda valor nem origem (editar o veiculo nao "confirma" um padrao antigo).
  const crlvProvided = input.crlvExpiresAt !== undefined;
  const crlvIso = input.crlvExpiresAt ? documentExpiryIso(input.crlvExpiresAt) : null;

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.vehicles
          SET plate = $2,
              renavam = $3,
              uf = $4,
              model_name = $5,
              crlv_expires_at = CASE
                WHEN NOT $6::boolean THEN crlv_expires_at
                WHEN crlv_expires_at IS NOT NULL AND $7::timestamptz IS NOT NULL
                     AND (crlv_expires_at AT TIME ZONE 'America/Sao_Paulo')::date = ($7::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date
                  THEN crlv_expires_at
                ELSE $7::timestamptz END,
              crlv_expires_at_source = CASE
                WHEN NOT $6::boolean THEN crlv_expires_at_source
                WHEN $7::timestamptz IS NULL THEN NULL
                WHEN crlv_expires_at IS NOT NULL
                     AND (crlv_expires_at AT TIME ZONE 'America/Sao_Paulo')::date = ($7::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date
                  THEN crlv_expires_at_source
                ELSE 'INFORMADO' END,
              has_active_gravame = $8,
              status = $9,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [
        vehicleId,
        plate,
        renavam,
        input.uf,
        input.modelName?.trim() || null,
        crlvProvided,
        crlvIso,
        Boolean(input.hasActiveGravame),
        status,
      ],
    );
    if (res.rows.length === 0) {
      throw new Error('Veiculo nao encontrado.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_UPDATED',
      entityType: 'vehicle',
      entityId: vehicleId,
      payload: { plate, renavam, uf: input.uf, status },
    });

    return {
      id: vehicleId,
      plate,
      renavam,
      uf: input.uf,
      modelName: input.modelName?.trim() || '',
      crlvExpiresAt: crlvProvided ? crlvIso : undefined,
      hasActiveGravame: Boolean(input.hasActiveGravame),
      status,
    };
  });
}

export async function deleteVehiclePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  vehicleId: string,
) {
  return withTenantContext(pool, empresaId, async (client) => {
    await client.query('DELETE FROM frotas.vehicle_driver_assignments WHERE vehicle_id = $1', [
      vehicleId,
    ]);
    const res = await client.query<{ id: string; plate: string }>(
      'DELETE FROM frotas.vehicles WHERE id = $1 RETURNING id, plate',
      [vehicleId],
    );
    const deletedVehicle = res.rows[0];
    if (!deletedVehicle) {
      throw new Error('Veiculo nao encontrado.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_DELETED',
      entityType: 'vehicle',
      entityId: vehicleId,
      payload: { plate: deletedVehicle.plate },
    });

    return { deleted: true, id: vehicleId };
  });
}

export async function updateDriverPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  driverId: string,
  input: {
    name: string;
    /** M2: as listas devolvem CPF mascarado; sem CPF (ou mascarado) na edicao, o CPF gravado nao muda. */
    cpf?: string | undefined;
    cnhNumber: string;
    cnhCategory?: string | undefined;
    cnhExpiresAt: string;
    phoneWhatsapp?: string | undefined;
    status?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | undefined;
  },
) {
  const cpf = input.cpf && !input.cpf.includes('*') ? normalizeCpf(input.cpf) : null;
  // B4: as listas devolvem CNH e telefone mascarados; valor com '*' ou ausente = preserva o gravado (como o CPF)
  const cnhNumber = input.cnhNumber.includes('*') ? null : input.cnhNumber.replace(/\D/g, '');
  // A4/B6: campo nao enviado = preserva o gravado (categoria nunca vira 'B'; telefone nao e apagado sem pedido)
  const cnhCategory = input.cnhCategory === undefined ? null : input.cnhCategory.trim().toUpperCase().slice(0, 5);
  const cnhExpiresIso = documentExpiryIso(input.cnhExpiresAt);
  const phoneProvided = input.phoneWhatsapp !== undefined && !input.phoneWhatsapp.includes('*');
  const phone = (input.phoneWhatsapp ?? '').replace(/\D/g, '') || null;
  const status = input.status ?? null;

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.drivers
          SET name = $2,
              cpf = COALESCE($3, cpf),
              cnh_number = COALESCE($4::text, cnh_number),
              cnh_category = COALESCE($5::text, cnh_category),
              cnh_expires_at = CASE
                WHEN (cnh_expires_at AT TIME ZONE 'America/Sao_Paulo')::date = ($6::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date
                  THEN cnh_expires_at
                ELSE $6::timestamptz END,
              phone_whatsapp = CASE WHEN $7::boolean THEN $8::text ELSE phone_whatsapp END,
              status = COALESCE($9::text, status),
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [driverId, input.name.trim(), cpf, cnhNumber, cnhCategory, cnhExpiresIso, phoneProvided, phone, status],
    );
    if (res.rows.length === 0) {
      throw new Error('Motorista nao encontrado.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DRIVER_UPDATED',
      entityType: 'driver',
      entityId: driverId,
      payload: { name: input.name.trim(), cnhCategory, status },
    });

    return { id: driverId, name: input.name.trim(), status: status ?? undefined };
  });
}

export async function deleteDriverPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  driverId: string,
) {
  return withTenantContext(pool, empresaId, async (client) => {
    await client.query('DELETE FROM frotas.vehicle_driver_assignments WHERE driver_id = $1', [
      driverId,
    ]);
    const res = await client.query<{ id: string; name: string }>(
      'DELETE FROM frotas.drivers WHERE id = $1 RETURNING id, name',
      [driverId],
    );
    const deletedDriver = res.rows[0];
    if (!deletedDriver) {
      throw new Error('Motorista nao encontrado.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DRIVER_DELETED',
      entityType: 'driver',
      entityId: driverId,
      payload: { name: deletedDriver.name },
    });

    return { deleted: true, id: driverId };
  });
}

export async function updateFinePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
  input: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string | undefined;
    infractionCode?: string | null | undefined;
    description: string;
    originalAmountCents: number;
    infractionDateIso?: string | undefined;
    /** undefined = nao muda; null = limpa (sem dado). */
    notificationDate?: string | null | undefined;
    sneDeadlineIso?: string | null | undefined;
    driverIdDeadlineIso?: string | null | undefined;
    sneEligible?: boolean | null | undefined;
    admiteIndicacao?: boolean | null | undefined;
    driverId?: string | null | undefined;
    status?: string | undefined;
  },
) {
  const plate = normalizePlate(input.plate);
  const aitNumber = input.aitNumber.trim().toUpperCase();
  // M2: status ausente = preserva o gravado (editar nao regride status). I6: status gravado = driver_id_pending acompanha
  // (OPEN/UNMATCHED_PLATE = pendente; qualquer outro = nao); sem status o valor gravado e preservado.
  const status = input.status ?? null;
  const EDITABLE_STATUSES = ['OPEN', 'DRIVER_NOMINATED', 'DRIVER_CONTESTED', 'UNMATCHED_PLATE'];
  if (status !== null && !EDITABLE_STATUSES.includes(status)) {
    throw new Error(
      `Status ${status} nao e permitido por esta edicao: use a acao propria (liquidar, cancelar auto).`,
    );
  }
  if (input.infractionDateIso !== undefined && Number.isNaN(Date.parse(input.infractionDateIso))) {
    throw new Error('Data da infracao invalida.');
  }

  const nominationProvided = input.driverIdDeadlineIso !== undefined || input.notificationDate !== undefined;
  const sneProvided = input.sneDeadlineIso !== undefined;
  const notificationProvided = input.notificationDate !== undefined;
  const { notificationDay, nomination, sne } = resolveFineDeadlines({
    notificationDate: input.notificationDate,
    driverIdDeadlineIso: input.driverIdDeadlineIso,
    sneDeadlineIso: input.sneDeadlineIso,
  });
  const sneEligibleProvided = input.sneEligible !== undefined;
  const sneEligible = typeof input.sneEligible === 'boolean' ? input.sneEligible : null;
  const admiteProvided = input.admiteIndicacao !== undefined;
  const admiteIndicacao = typeof input.admiteIndicacao === 'boolean' ? input.admiteIndicacao : null;
  const codeProvided = input.infractionCode !== undefined;
  const SP = `'America/Sao_Paulo'`;

  return withTenantContext(pool, empresaId, async (client) => {
    const vehRes = await client.query<{ id: string }>(
      'SELECT id FROM frotas.vehicles WHERE plate = $1 LIMIT 1',
      [plate],
    );
    const vehicleId = vehRes.rows[0]?.id ?? null;

    const needsCurrent = status !== null || input.infractionDateIso !== undefined;
    let current: { status: string; infraction_date: string | null } | undefined;
    if (needsCurrent) {
      const cur = await client.query<{ status: string; infraction_date: string | null }>(
        'SELECT status, infraction_date FROM frotas.traffic_fines WHERE id = $1 LIMIT 1',
        [fineId],
      );
      current = cur.rows[0];
    }
    if (status !== null && current) {
      if (['PAID_SNE', 'PAID_FULL', 'CANCELLED'].includes(current.status) && current.status !== status) {
        throw new FineFlowBlockedError(
          'MULTA_ENCERRADA',
          `Multa ja encerrada (${current.status}): o status nao pode ser alterado por edicao.`,
        );
      }
    }

    // I3: a data da infracao mudou, o corpo nao trouxe condutor, a multa esta OPEN e nao ha termo ACCEPTED: a sugestao
    // (gravada na criacao pela data da infracao) e recalculada pela data nova e os links PENDING da multa sao recolhidos.
    // Condutor escolhido no corpo (driverId) sempre vale.
    let driverProvided = input.driverId !== undefined;
    let driverValue: string | null = input.driverId ?? null;
    let dateChangedRecalc = false;
    if (
      input.infractionDateIso !== undefined &&
      input.driverId === undefined &&
      current &&
      current.status === 'OPEN' &&
      current.infraction_date &&
      new Date(current.infraction_date).getTime() !== new Date(input.infractionDateIso).getTime()
    ) {
      const accepted = await client.query<{ id: string }>(
        `SELECT id FROM frotas.driver_nomination_terms WHERE fine_id = $1 AND decision = 'ACCEPTED' LIMIT 1`,
        [fineId],
      );
      if (accepted.rows.length === 0) {
        driverValue = null;
        if (vehicleId) {
          const assignRes = await client.query<{ driver_id: string }>(DRIVER_AT_INFRACTION_SQL, [
            vehicleId,
            new Date(input.infractionDateIso).toISOString(),
          ]);
          driverValue = assignRes.rows[0]?.driver_id ?? null;
        }
        driverProvided = true;
        dateChangedRecalc = true;
      }
    }

    // Prazo: mesma data civil SP que a gravada = nao muda valor nem origem (editar a multa nao "confirma" um padrao antigo)
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.traffic_fines
          SET vehicle_id = $2,
              plate = $3,
              ait_number = $4,
              issuing_agency = COALESCE($5, issuing_agency),
              infraction_code = CASE WHEN $6::boolean THEN $7::text ELSE infraction_code END,
              description = $8,
              original_amount_cents = $9,
              infraction_date = COALESCE($10::timestamptz, infraction_date),
              sne_eligible = CASE WHEN $11::boolean THEN $12::boolean ELSE sne_eligible END,
              sne_eligible_source = CASE
                WHEN NOT $11::boolean THEN sne_eligible_source
                WHEN $12::boolean IS NULL THEN CASE WHEN sne_eligible IS NULL THEN sne_eligible_source ELSE NULL END
                ELSE 'INFORMADO' END,
              admite_indicacao = CASE WHEN $13::boolean THEN $14::boolean ELSE admite_indicacao END,
              notification_date = CASE WHEN $15::boolean THEN $16::date ELSE notification_date END,
              driver_id_deadline = CASE
                WHEN NOT $17::boolean THEN driver_id_deadline
                WHEN driver_id_deadline IS NOT NULL AND $18::timestamptz IS NOT NULL
                     AND (driver_id_deadline AT TIME ZONE ${SP})::date = ($18::timestamptz AT TIME ZONE ${SP})::date
                  THEN driver_id_deadline
                ELSE $18::timestamptz END,
              driver_id_deadline_source = CASE
                WHEN NOT $17::boolean THEN driver_id_deadline_source
                WHEN $18::timestamptz IS NULL THEN NULL
                WHEN driver_id_deadline IS NOT NULL
                     AND (driver_id_deadline AT TIME ZONE ${SP})::date = ($18::timestamptz AT TIME ZONE ${SP})::date
                  THEN driver_id_deadline_source
                ELSE $19::text END,
              sne_deadline = CASE
                WHEN NOT $20::boolean THEN sne_deadline
                WHEN sne_deadline IS NOT NULL AND $21::timestamptz IS NOT NULL
                     AND (sne_deadline AT TIME ZONE ${SP})::date = ($21::timestamptz AT TIME ZONE ${SP})::date
                  THEN sne_deadline
                ELSE $21::timestamptz END,
              sne_deadline_source = CASE
                WHEN NOT $20::boolean THEN sne_deadline_source
                WHEN $21::timestamptz IS NULL THEN NULL
                WHEN sne_deadline IS NOT NULL
                     AND (sne_deadline AT TIME ZONE ${SP})::date = ($21::timestamptz AT TIME ZONE ${SP})::date
                  THEN sne_deadline_source
                ELSE $22::text END,
              nominated_driver_id = CASE WHEN $23::boolean THEN $24::text ELSE nominated_driver_id END,
              status = COALESCE($25::text, status),
              driver_id_pending = CASE WHEN $25::text IS NULL THEN driver_id_pending ELSE $25::text IN ('OPEN', 'UNMATCHED_PLATE') END,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [
        fineId,
        vehicleId,
        plate,
        aitNumber,
        input.issuingAgency?.trim() || null,
        codeProvided,
        input.infractionCode?.trim() || null,
        input.description.trim(),
        Math.round(Number(input.originalAmountCents)),
        input.infractionDateIso ? new Date(input.infractionDateIso).toISOString() : null,
        sneEligibleProvided,
        sneEligible,
        admiteProvided,
        admiteIndicacao,
        notificationProvided,
        notificationDay,
        nominationProvided,
        nomination.at,
        nomination.source,
        sneProvided,
        sne.at,
        sne.source,
        driverProvided,
        driverValue,
        status,
      ],
    );
    if (res.rows.length === 0) {
      throw new Error('Multa nao encontrada.');
    }
    if (dateChangedRecalc) {
      // links enviados com a sugestao antiga deixam de valer (expires_at = agora; nada e apagado)
      await client.query(
        `UPDATE frotas.driver_nomination_terms
            SET expires_at = NOW()
          WHERE fine_id = $1 AND decision = 'PENDING' AND expires_at > NOW()`,
        [fineId],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FINE_UPDATED',
      entityType: 'traffic_fine',
      entityId: fineId,
      payload: { plate, aitNumber, status },
    });

    return { id: fineId, plate, aitNumber, status };
  });
}

export async function deleteFinePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
) {
  return withTenantContext(pool, empresaId, async (client) => {
    // T4 (T2 desvio 10): a trilha de economia e so de inclusao. Multa com termo de indicacao ou economia registrada
    // nao e apagada (nem os registros dela); o gestor registra contestacao/cancelamento em vez de excluir.
    const trail = await client.query<{ has_savings: boolean; has_terms: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM frotas.audited_savings WHERE fine_id = $1) AS has_savings,
              EXISTS (SELECT 1 FROM frotas.driver_nomination_terms WHERE fine_id = $1) AS has_terms`,
      [fineId],
    );
    if (trail.rows[0]?.has_savings || trail.rows[0]?.has_terms) {
      throw new FineFlowBlockedError(
        'MULTA_COM_TRILHA',
        'Multa com indicação ou economia registrada não pode ser excluída; registre a contestação/cancelamento.',
      );
    }
    const res = await client.query<{ id: string; ait_number: string }>(
      'DELETE FROM frotas.traffic_fines WHERE id = $1 RETURNING id, ait_number',
      [fineId],
    );
    const deletedFine = res.rows[0];
    if (!deletedFine) {
      throw new Error('Multa nao encontrada.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FINE_DELETED',
      entityType: 'traffic_fine',
      entityId: fineId,
      payload: { aitNumber: deletedFine.ait_number },
    });

    return { deleted: true, id: fineId };
  });
}

/**
 * B3: "Cancelar auto" — a saida de uma multa com trilha (termo ou economia), que nao pode ser excluida. Status CANCELLED,
 * motivo obrigatorio e evento de auditoria; sai do risco e da fila de indicacao e permanece no historico. Os links PENDING
 * da multa sao recolhidos (expires_at = agora). Multa ja liquidada ou ja cancelada nao e cancelada de novo.
 */
export async function cancelFinePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
  input: { reason: string },
) {
  const reason = (input.reason ?? '').trim();
  if (reason.length < 3) {
    throw new Error('Informe o motivo do cancelamento (obrigatorio, minimo 3 caracteres).');
  }
  return withTenantContext(pool, empresaId, async (client) => {
    const cur = await client.query<{ id: string; ait_number: string; status: string }>(
      'SELECT id, ait_number, status FROM frotas.traffic_fines WHERE id = $1 LIMIT 1',
      [fineId],
    );
    const fine = cur.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada.');
    }
    if (fine.status === 'CANCELLED' || fine.status === 'PAID_SNE' || fine.status === 'PAID_FULL') {
      throw new FineFlowBlockedError(
        'MULTA_ENCERRADA',
        `Multa ${fine.ait_number} ja esta encerrada (${fine.status}): nao pode ser cancelada.`,
      );
    }
    await client.query(
      `UPDATE frotas.traffic_fines
          SET status = 'CANCELLED', driver_id_pending = FALSE, updated_at = NOW()
        WHERE id = $1`,
      [fineId],
    );
    await client.query(
      `UPDATE frotas.driver_nomination_terms
          SET expires_at = NOW()
        WHERE fine_id = $1 AND decision = 'PENDING' AND expires_at > NOW()`,
      [fineId],
    );
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FINE_CANCELLED',
      entityType: 'traffic_fine',
      entityId: fineId,
      payload: { aitNumber: fine.ait_number, previousStatus: fine.status, reason },
    });
    return { id: fineId, status: 'CANCELLED', reason };
  });
}
