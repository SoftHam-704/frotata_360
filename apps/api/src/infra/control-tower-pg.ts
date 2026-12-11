import crypto from 'node:crypto';
import { nicExposureCents } from '../../../../packages/shared-domain/src/fine-rules.ts';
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

function formatDateBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatDateTimeBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} · ${hh}:${min}`;
}

function formatTimeHm(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function daysUntil(iso: string | null | undefined): number {
  if (!iso) return 365;
  const diffMs = new Date(iso).getTime() - Date.now();
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

function mapSourceLabel(
  source: string | null | undefined,
): 'Via MDF-e · MeuDFe' | 'Via Viagem · TyresControl' | 'Escala Local' {
  if (source === 'MEUDFE') return 'Via MDF-e · MeuDFe';
  if (source === 'TYRESCONTROL') return 'Via Viagem · TyresControl';
  return 'Escala Local';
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

export async function getControlTowerOverviewPg(pool: PgPoolLike, empresaId: number) {
  return withTenantContext(pool, empresaId, async (client) => {
    const [
      empresaRes,
      vehiclesRes,
      driversRes,
      assignmentsRes,
      finesRes,
      termsRes,
      savingsRes,
      certsRes,
      auditCountRes,
    ] = await Promise.all([
      client.query<{ id: number; cnpj: string; razao_social: string }>(
        'SELECT id, cnpj, razao_social FROM frotas.empresa LIMIT 1',
      ),
      client.query<{
        id: string;
        legal_entity_id: string;
        plate: string;
        renavam: string;
        uf: string;
        model_name: string | null;
        crlv_expires_at: string | null;
        has_active_gravame: boolean;
        status: string;
        created_at: string;
      }>(
        `SELECT id, legal_entity_id, plate, renavam, uf, model_name, crlv_expires_at, has_active_gravame, status, created_at
           FROM frotas.vehicles
          ORDER BY created_at DESC`,
      ),
      client.query<{
        id: string;
        name: string;
        cpf: string;
        cnh_number: string;
        cnh_category: string;
        cnh_expires_at: string;
        phone_whatsapp: string | null;
        status: string;
        created_at: string;
      }>(
        `SELECT id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status, created_at
           FROM frotas.drivers
          ORDER BY name ASC`,
      ),
      client.query<{
        vehicle_id: string;
        driver_id: string;
        source: string;
      }>(
        `SELECT vehicle_id, driver_id, source
           FROM frotas.vehicle_driver_assignments
          WHERE ended_at IS NULL
          ORDER BY started_at DESC`,
      ),
      client.query<{
        id: string;
        vehicle_id: string | null;
        plate: string;
        ait_number: string;
        issuing_agency: string;
        infraction_code: string | null;
        description: string;
        infraction_date: string;
        sne_deadline: string | null;
        driver_id_deadline: string | null;
        original_amount_cents: string | number;
        sne_eligible: boolean;
        driver_id_pending: boolean;
        nominated_driver_id: string | null;
        status: string;
        created_at: string;
      }>(
        `SELECT id, vehicle_id, plate, ait_number, issuing_agency, infraction_code, description,
                infraction_date, sne_deadline, driver_id_deadline, original_amount_cents,
                sne_eligible, driver_id_pending, nominated_driver_id, status, created_at
           FROM frotas.traffic_fines
          ORDER BY created_at DESC`,
      ),
      client.query<{
        id: string;
        fine_id: string;
        driver_id: string;
        decision: string;
        contest_reason: string | null;
        signed_at_ntp: string | null;
        created_at: string;
      }>(
        `SELECT id, fine_id, driver_id, decision, contest_reason, signed_at_ntp, created_at
           FROM frotas.driver_nomination_terms
          ORDER BY created_at DESC`,
      ),
      client.query<{
        fine_id: string;
        event_type: string;
        avoided_cost_cents: string | number;
        occurred_at: string;
      }>(
        `SELECT fine_id, event_type, avoided_cost_cents, occurred_at
           FROM frotas.audited_savings
          ORDER BY occurred_at DESC`,
      ),
      client.query<{
        id: string;
        subject_cnpj: string;
        valid_to: string;
        status: string;
      }>(
        `SELECT id, subject_cnpj, valid_to, status
           FROM frotas.certificates_a1
          ORDER BY valid_to DESC`,
      ),
      client.query<{ total: number }>('SELECT count(*)::int AS total FROM frotas.audit_events'),
    ]);

    const empresa = empresaRes.rows[0];
    const companyName = empresa?.razao_social ?? `Empresa ${empresaId}`;
    const companyCnpjRaw = empresa?.cnpj ?? '00000000000000';
    const companyCnpj = formatCnpjDisplay(companyCnpjRaw);

    const vehicleById = new Map(vehiclesRes.rows.map((v) => [v.id, v]));
    const vehicleByPlate = new Map(vehiclesRes.rows.map((v) => [v.plate.toUpperCase(), v]));
    const driverById = new Map(driversRes.rows.map((d) => [d.id, d]));

    const assignmentByVehicle = new Map<string, { driver_id: string; source: string }>();
    for (const a of assignmentsRes.rows) {
      if (!assignmentByVehicle.has(a.vehicle_id)) {
        assignmentByVehicle.set(a.vehicle_id, a);
      }
    }

    const latestTermByFine = new Map<
      string,
      {
        id: string;
        driver_id: string;
        decision: string;
        contest_reason: string | null;
        signed_at_ntp: string | null;
        created_at: string;
      }
    >();
    for (const term of termsRes.rows) {
      if (!latestTermByFine.has(term.fine_id)) {
        latestTermByFine.set(term.fine_id, term);
      }
    }

    const activeCert = certsRes.rows.find((c) => c.status === 'ACTIVE');
    const ecnpjExpiryDays = activeCert ? daysUntil(activeCert.valid_to) : 0;

    // Map traffic_fines -> InfractionItem[]
    const nowMs = Date.now();
    const infractions = finesRes.rows.map((f) => {
      const vehicle =
        (f.vehicle_id ? vehicleById.get(f.vehicle_id) : undefined) ??
        vehicleByPlate.get(f.plate.toUpperCase());
      const assignment = vehicle ? assignmentByVehicle.get(vehicle.id) : undefined;
      const latestTerm = latestTermByFine.get(f.id);
      const driverId = f.nominated_driver_id ?? latestTerm?.driver_id ?? assignment?.driver_id ?? null;
      const driver = driverId ? driverById.get(driverId) : driversRes.rows[0];

      const originalCents = Number(f.original_amount_cents ?? 0);
      const originalValue = originalCents / 100;
      const sne40Value = Math.round(originalCents * 0.6) / 100;
      const nicMultiplier = nicExposureCents(1); // 2x, derivado da funcao unica do dominio (CTB 257 par. 8o)
      const nicRiskValue = nicExposureCents(originalCents) / 100;

      const deadlineMs = f.driver_id_deadline
        ? new Date(f.driver_id_deadline).getTime()
        : nowMs + 48 * 3600 * 1000;
      const initialSecondsRemaining = Math.max(0, Math.floor((deadlineMs - nowMs) / 1000));

      let uiStatus: 'pending_driver' | 'link_sent' | 'driver_confirmed' | 'contested' =
        'pending_driver';
      if (f.status === 'DRIVER_NOMINATED' || f.status === 'PAID_SNE' || f.status === 'PAID_FULL') {
        uiStatus = 'driver_confirmed';
      } else if (f.status === 'DRIVER_CONTESTED' || latestTerm?.decision === 'CONTESTED') {
        uiStatus = 'contested';
      } else if (latestTerm?.decision === 'PENDING') {
        uiStatus = 'link_sent';
      }

      const crlvDays = daysUntil(vehicle?.crlv_expires_at);
      const crlvStatus: 'regular' | 'warning' | 'critical' =
        crlvDays < 0 ? 'critical' : crlvDays <= 30 ? 'warning' : 'regular';

      const cpfDigits = (driver?.cpf ?? '00000000000').replace(/\D/g, '').padStart(11, '0');

      return {
        id: f.id,
        aitNumber: f.ait_number,
        organ: f.issuing_agency,
        plate: f.plate,
        vehicleModel: vehicle?.model_name ?? 'Veículo da frota',
        fleetCode: vehicle ? `FROTA-${vehicle.plate.slice(-3)}` : 'FROTA-000',
        filial: vehicle ? `Unidade / ${vehicle.uf}` : 'Matriz / SP',
        driverName: driver?.name ?? 'Condutor não vinculado',
        suggestionSource: mapSourceLabel(assignment?.source),
        driverPhone: driver?.phone_whatsapp ?? 'Não informado',
        driverCpfMasked: maskCpf(cpfDigits),
        driverCpfLast4: cpfDigits.slice(-4),
        cnhCategory: driver?.cnh_category ?? 'B',
        dateTime: formatDateTimeBr(f.infraction_date),
        location: `${f.issuing_agency} · ${vehicle?.uf ?? 'BR'}`,
        ctbArticle: f.infraction_code ? `Cód. ${f.infraction_code} · CTB` : 'Autuação CTB',
        description: f.description,
        severity: (originalCents >= 29347
          ? 'Gravissima'
          : originalCents >= 19523
            ? 'Grave'
            : originalCents >= 13016
              ? 'Media'
              : 'Leve') as 'Gravissima' | 'Grave' | 'Media' | 'Leve',
        points: originalCents >= 29347 ? 7 : originalCents >= 19523 ? 5 : 4,
        originalValue,
        sne40Value,
        nicMultiplier,
        nicRiskValue,
        initialSecondsRemaining,
        status: uiStatus,
        linkSentAt: latestTerm ? formatTimeHm(latestTerm.created_at) : undefined,
        confirmedAt:
          uiStatus === 'driver_confirmed'
            ? formatDateTimeBr(latestTerm?.signed_at_ntp ?? f.created_at)
            : undefined,
        protocolNumber:
          uiStatus === 'driver_confirmed'
            ? `SERPRO-IND-${f.id.slice(-6).toUpperCase()}`
            : undefined,
        contestReason: latestTerm?.contest_reason ?? undefined,
        crlv: {
          plate: f.plate,
          model: vehicle?.model_name ?? 'Veículo da frota',
          fleetCode: vehicle ? `FROTA-${vehicle.plate.slice(-3)}` : 'FROTA-000',
          renavam: vehicle?.renavam ?? '00000000000',
          chassi: 'CONSULTA-SERPRO-E-FROTAS',
          exerciseYear: new Date().getFullYear(),
          uf: vehicle?.uf ?? 'SP',
          ownerName: companyName,
          ownerCnpj: companyCnpj,
          category: 'Frota Circulante',
          fuel: 'Diesel S10',
          status: crlvStatus,
          expiresAt: formatDateBr(vehicle?.crlv_expires_at),
          securityCode: vehicle?.renavam ?? '00000000000',
        },
      };
    });

    // Compliance alerts from real CRLV-e, CNH, and e-CNPJ A1
    const complianceAlerts: Array<{
      id: string;
      type: 'e-CNPJ A1' | 'CRLV-e' | 'CNH';
      subject: string;
      identifier: string;
      daysRemaining: number;
      status: 'regular' | 'warning' | 'critical';
      detail: string;
      actionLabel: 'Renovar / Baixar' | 'Avisar';
    }> = [];

    for (const v of vehiclesRes.rows) {
      if (!v.crlv_expires_at) continue;
      const d = daysUntil(v.crlv_expires_at);
      if (d <= 30) {
        complianceAlerts.push({
          id: `crlv-${v.id}`,
          type: 'CRLV-e',
          subject: `Placa ${v.plate} · ${v.model_name ?? 'Veículo'}`,
          identifier: `RENAVAM ${v.renavam}`,
          daysRemaining: d,
          status: d < 0 ? 'critical' : 'warning',
          detail:
            d < 0
              ? 'Licenciamento vencido — risco Art. 230 V CTB'
              : `CRLV-e vence em ${d} dias (${formatDateBr(v.crlv_expires_at)})`,
          actionLabel: 'Renovar / Baixar',
        });
      }
    }

    for (const drv of driversRes.rows) {
      const d = daysUntil(drv.cnh_expires_at);
      if (d <= 30) {
        complianceAlerts.push({
          id: `cnh-${drv.id}`,
          type: 'CNH',
          subject: drv.name,
          identifier: `CNH ${drv.cnh_number} · Cat. ${drv.cnh_category}`,
          daysRemaining: d,
          status: d < 0 ? 'critical' : 'warning',
          detail:
            d < 0
              ? 'CNH vencida — bloqueio preventivo de condução'
              : `CNH vence em ${d} dias (${formatDateBr(drv.cnh_expires_at)})`,
          actionLabel: 'Avisar',
        });
      }
    }

    if (activeCert) {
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
            : 'Procuração eletrônica SENATRAN Art. 30 ativa',
        actionLabel: 'Renovar / Baixar',
      });
    } else {
      complianceAlerts.push({
        id: 'cert-pending',
        type: 'e-CNPJ A1',
        subject: `Certificado A1 · ${companyName}`,
        identifier: companyCnpj,
        daysRemaining: 0,
        status: 'warning',
        detail: 'Nenhum e-CNPJ A1 importado no cofre (necessário para SERPRO e-Frotas)',
        actionLabel: 'Renovar / Baixar',
      });
    }

    // Honest ROI KPIs strictly from audited_savings + open fines
    const auditedSneCents = savingsRes.rows
      .filter((s) => s.event_type === 'SNE_DEADLINE_RESCUED')
      .reduce((acc, s) => acc + Number(s.avoided_cost_cents ?? 0), 0);
    const auditedNicCents = savingsRes.rows
      .filter((s) => s.event_type === 'NIC_AVOIDED_BY_NOMINATION')
      .reduce((acc, s) => acc + Number(s.avoided_cost_cents ?? 0), 0);
    const totalAuditedEconomyCents = auditedSneCents + auditedNicCents;

    const openRiskItems = infractions.filter(
      (i) => i.status === 'pending_driver' || i.status === 'link_sent',
    );
    const monitoredNicRisk = openRiskItems.reduce((acc, i) => acc + i.nicRiskValue, 0);
    const critical72hItems = openRiskItems.filter(
      (i) => i.initialSecondsRemaining <= 72 * 3600,
    );
    const nearestSeconds =
      critical72hItems.length > 0
        ? Math.min(...critical72hItems.map((i) => i.initialSecondsRemaining))
        : 0;

    const validCrlvCount = vehiclesRes.rows.filter((v) => daysUntil(v.crlv_expires_at) >= 0).length;
    const validCnhCount = driversRes.rows.filter((d) => daysUntil(d.cnh_expires_at) >= 0).length;
    const crlvRatio = vehiclesRes.rows.length > 0 ? validCrlvCount / vehiclesRes.rows.length : 1;
    const cnhRatio = driversRes.rows.length > 0 ? validCnhCount / driversRes.rows.length : 1;
    const confirmedRatio =
      infractions.length > 0
        ? infractions.filter((i) => i.status === 'driver_confirmed').length / infractions.length
        : 1;
    const healthScore = Math.round(crlvRatio * 40 + cnhRatio * 35 + confirmedRatio * 25);

    // Rankings aggregated from live infractions
    const driverRankMap = new Map<
      string,
      {
        id: string;
        name: string;
        filial: string;
        cnhCategory: string;
        cnhPoints: number;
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
        crlvStatus: 'regular' | 'warning' | 'critical';
        crlvDue: string;
      }
    >();

    for (const inf of infractions) {
      const dKey = inf.driverName;
      const dPrev = driverRankMap.get(dKey) ?? {
        id: `drv-${dKey}`,
        name: inf.driverName,
        filial: inf.filial,
        cnhCategory: inf.cnhCategory,
        cnhPoints: 0,
        infractionsCount: 0,
        totalCost: 0,
        sneSaved: 0,
        onTimeRate: 100,
        confirmedCount: 0,
        status: 'regular' as const,
      };
      dPrev.infractionsCount += 1;
      dPrev.cnhPoints += inf.points;
      dPrev.totalCost += inf.originalValue;
      if (inf.status === 'driver_confirmed') {
        dPrev.confirmedCount += 1;
        dPrev.sneSaved += inf.originalValue - inf.sne40Value;
      }
      dPrev.onTimeRate = Math.round((dPrev.confirmedCount / dPrev.infractionsCount) * 100);
      dPrev.status =
        dPrev.cnhPoints >= 20 ? 'critical' : dPrev.cnhPoints >= 10 ? 'warning' : 'regular';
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
        crlvStatus: inf.crlv.status,
        crlvDue: inf.crlv.expiresAt,
      };
      pPrev.infractionsCount += 1;
      pPrev.totalCost += inf.originalValue;
      if (inf.status === 'driver_confirmed') {
        pPrev.nicAvoided += inf.nicRiskValue;
      }
      plateRankMap.set(pKey, pPrev);
    }

    const monthLabels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const nowDate = new Date();
    const monthlyHistory = Array.from({ length: 6 }, (_, idx) => {
      const ref = new Date(nowDate.getFullYear(), nowDate.getMonth() - (5 - idx), 1);
      const y = ref.getFullYear();
      const m = ref.getMonth();
      const sneSaved = savingsRes.rows
        .filter((s) => {
          const d = new Date(s.occurred_at);
          return s.event_type === 'SNE_DEADLINE_RESCUED' && d.getFullYear() === y && d.getMonth() === m;
        })
        .reduce((acc, s) => acc + Number(s.avoided_cost_cents ?? 0) / 100, 0);
      const nicAvoided = savingsRes.rows
        .filter((s) => {
          const d = new Date(s.occurred_at);
          return s.event_type === 'NIC_AVOIDED_BY_NOMINATION' && d.getFullYear() === y && d.getMonth() === m;
        })
        .reduce((acc, s) => acc + Number(s.avoided_cost_cents ?? 0) / 100, 0);
      const nicExposure = finesRes.rows
        .filter((f) => {
          const d = new Date(f.infraction_date);
          return f.driver_id_pending && d.getFullYear() === y && d.getMonth() === m;
        })
        .reduce((acc, f) => acc + (Number(f.original_amount_cents ?? 0) * 2) / 100, 0);
      return {
        month: monthLabels[m],
        sneSaved,
        nicAvoided,
        nicExposure,
      };
    });

    return {
      company: {
        empresaId,
        name: companyName,
        cnpj: companyCnpj,
        activeVehicles: vehiclesRes.rows.filter((v) => v.status === 'ACTIVE').length,
        activeDrivers: driversRes.rows.filter((d) => d.status === 'ACTIVE').length,
        serproAgreement: 'SERPRO e-Frotas · SNE Ativo',
        ecnpjExpiryDays,
      },
      vehicles: vehiclesRes.rows.map((v) => {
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
          hasActiveGravame: v.has_active_gravame,
          status: v.status,
          primaryDriver: primaryDrv?.name ?? '',
          createdAt: formatDateTimeBr(v.created_at),
        };
      }),
      drivers: driversRes.rows.map((d) => {
        const assignRow = assignmentsRes.rows.find((a) => a.driver_id === d.id);
        const assignedVeh = assignRow ? vehicleById.get(assignRow.vehicle_id) : undefined;
        return {
          id: d.id,
          name: d.name,
          cpf: d.cpf,
          cpfMasked: maskCpf(d.cpf),
          cpfLast4: d.cpf.replace(/\D/g, '').slice(-4),
          cnhNumber: d.cnh_number,
          cnhCategory: d.cnh_category,
          cnhExpiresAt: d.cnh_expires_at,
          phoneWhatsapp: d.phone_whatsapp ?? '',
          defaultVehiclePlate: assignedVeh?.plate ?? '',
          status: d.status,
          createdAt: formatDateTimeBr(d.created_at),
        };
      }),
      infractions,
      complianceAlerts,
      driverRankings: [...driverRankMap.values()].sort((a, b) => b.totalCost - a.totalCost),
      plateRankings: [...plateRankMap.values()].sort((a, b) => b.totalCost - a.totalCost),
      kpis: {
        auditedSne: auditedSneCents / 100,
        auditedNic: auditedNicCents / 100,
        totalAuditedEconomy: totalAuditedEconomyCents / 100,
        monitoredNicRisk,
        openRiskCount: openRiskItems.length,
        critical72hCount: critical72hItems.length,
        nearestSeconds,
        healthScore,
      },
      monthlyHistory,
      auditCount: Number(auditCountRes.rows[0]?.total ?? 0),
    };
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

    const crlvIso = input.crlvExpiresAt
      ? new Date(input.crlvExpiresAt).toISOString()
      : new Date(Date.now() + 365 * 86400000).toISOString();

    await client.query(
      `INSERT INTO frotas.vehicles (
         id, empresa_id, legal_entity_id, plate, renavam, uf, model_name,
         crlv_expires_at, has_active_gravame, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACTIVE')`,
      [
        id,
        empresaId,
        legalEntityId,
        plate,
        renavam,
        input.uf,
        input.modelName?.trim() || 'Veículo da frota',
        crlvIso,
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
      modelName: input.modelName?.trim() || 'Veículo da frota',
      crlvExpiresAt: crlvIso,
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
  const cnhExpiresIso = new Date(input.cnhExpiresAt).toISOString();
  const cnhCategory = (input.cnhCategory ?? 'B').toUpperCase().slice(0, 5);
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
      cnhNumber,
      cnhCategory,
      cnhExpiresAt: cnhExpiresIso,
      phoneWhatsapp: phone ?? '',
      status: 'ACTIVE',
    };
  });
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
    sneDeadlineIso?: string | undefined;
    driverIdDeadlineIso?: string | undefined;
  },
) {
  const plate = normalizePlate(input.plate);
  const aitNumber = input.aitNumber.trim().toUpperCase();
  if (!aitNumber || !input.description.trim() || Number(input.originalAmountCents) < 0) {
    throw new Error('Campos obrigatorios: plate, aitNumber, description e originalAmountCents.');
  }

  const id = `fin_${crypto.randomUUID().slice(0, 12)}`;
  const now = Date.now();
  const infractionIso = input.infractionDateIso
    ? new Date(input.infractionDateIso).toISOString()
    : new Date(now).toISOString();
  const sneIso = input.sneDeadlineIso
    ? new Date(input.sneDeadlineIso).toISOString()
    : new Date(now + 5 * 86400000).toISOString();
  const driverIdDeadlineIso = input.driverIdDeadlineIso
    ? new Date(input.driverIdDeadlineIso).toISOString()
    : new Date(now + 48 * 3600000).toISOString();

  return withTenantContext(pool, empresaId, async (client) => {
    const vehRes = await client.query<{ id: string }>(
      'SELECT id FROM frotas.vehicles WHERE plate = $1 LIMIT 1',
      [plate],
    );
    const vehicleId = vehRes.rows[0]?.id ?? null;

    let nominatedDriverId = input.driverId ?? null;
    if (!nominatedDriverId && vehicleId) {
      const assignRes = await client.query<{ driver_id: string }>(
        `SELECT driver_id FROM frotas.vehicle_driver_assignments
          WHERE vehicle_id = $1 AND ended_at IS NULL
          ORDER BY started_at DESC LIMIT 1`,
        [vehicleId],
      );
      nominatedDriverId = assignRes.rows[0]?.driver_id ?? null;
    }

    await client.query(
      `INSERT INTO frotas.traffic_fines (
         id, empresa_id, vehicle_id, plate, ait_number, issuing_agency, infraction_code,
         description, infraction_date, sne_deadline, driver_id_deadline,
         original_amount_cents, sne_eligible, driver_id_pending, nominated_driver_id, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, TRUE, $13, 'OPEN')`,
      [
        id,
        empresaId,
        vehicleId,
        plate,
        aitNumber,
        input.issuingAgency?.trim() || 'SERPRO e-Frotas / Órgão Autuador',
        input.infractionCode?.trim() || '745-50',
        input.description.trim(),
        infractionIso,
        sneIso,
        driverIdDeadlineIso,
        Math.round(Number(input.originalAmountCents)),
        nominatedDriverId,
      ],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FINE_REGISTERED',
      entityType: 'traffic_fine',
      entityId: id,
      payload: { plate, aitNumber, originalAmountCents: Math.round(Number(input.originalAmountCents)) },
    });

    return {
      id,
      plate,
      aitNumber,
      vehicleId,
      nominatedDriverId,
      status: 'OPEN',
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
    }>(
      'SELECT id, vehicle_id, nominated_driver_id, plate, ait_number FROM frotas.traffic_fines WHERE id = $1 LIMIT 1',
      [fineId],
    );
    const fine = fineRes.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada.');
    }

    let driverId = fine.nominated_driver_id;
    if (!driverId && fine.vehicle_id) {
      const assignRes = await client.query<{ driver_id: string }>(
        `SELECT driver_id FROM frotas.vehicle_driver_assignments
          WHERE vehicle_id = $1 AND ended_at IS NULL
          ORDER BY started_at DESC LIMIT 1`,
        [fine.vehicle_id],
      );
      driverId = assignRes.rows[0]?.driver_id ?? null;
    }
    if (!driverId) {
      const firstDrv = await client.query<{ id: string }>(
        'SELECT id FROM frotas.drivers ORDER BY created_at ASC LIMIT 1',
      );
      driverId = firstDrv.rows[0]?.id ?? null;
    }
    if (!driverId) {
      throw new Error('Cadastre ao menos um motorista antes de enviar o link Zero-App.');
    }

    const drvPhoneRes = await client.query<{ name: string; phone_whatsapp: string | null }>(
      'SELECT name, phone_whatsapp FROM frotas.drivers WHERE id = $1 LIMIT 1',
      [driverId],
    );
    const driverPhone = drvPhoneRes.rows[0]?.phone_whatsapp ?? null;
    const driverName = drvPhoneRes.rows[0]?.name ?? 'Condutor';

    if (!fine.nominated_driver_id) {
      await client.query(
        'UPDATE frotas.traffic_fines SET nominated_driver_id = $2, updated_at = NOW() WHERE id = $1',
        [fineId, driverId],
      );
    }

    const termId = `trm_${crypto.randomUUID().slice(0, 12)}`;
    const rawToken = `${empresaId}.${crypto.randomBytes(24).toString('base64url')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresIso = new Date(Date.now() + 72 * 3600000).toISOString();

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
      payload: { termId, driverId, plate: fine.plate, aitNumber: fine.ait_number },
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
      linkSentAt: formatTimeHm(new Date().toISOString()),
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
      `Confirme sua indicação em 2 toques (sem instalar app) para evitar multa multiplicada:`,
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
    }>(
      `SELECT id, plate, ait_number, original_amount_cents, nominated_driver_id, vehicle_id
         FROM frotas.traffic_fines WHERE id = $1 LIMIT 1`,
      [fineId],
    );
    const fine = fineRes.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada.');
    }

    let driverId = fine.nominated_driver_id;
    if (!driverId && fine.vehicle_id) {
      const assignRes = await client.query<{ driver_id: string }>(
        `SELECT driver_id FROM frotas.vehicle_driver_assignments
          WHERE vehicle_id = $1 AND ended_at IS NULL
          ORDER BY started_at DESC LIMIT 1`,
        [fine.vehicle_id],
      );
      driverId = assignRes.rows[0]?.driver_id ?? null;
    }
    if (!driverId) {
      const firstDrv = await client.query<{ id: string }>(
        'SELECT id FROM frotas.drivers ORDER BY created_at ASC LIMIT 1',
      );
      driverId = firstDrv.rows[0]?.id ?? null;
    }
    if (!driverId) {
      throw new Error('Nenhum motorista vinculado para confirmar a indicacao.');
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

    const existingTerm = await client.query<{ id: string }>(
      `SELECT id FROM frotas.driver_nomination_terms
        WHERE fine_id = $1 AND decision = 'PENDING'
        ORDER BY created_at DESC LIMIT 1`,
      [fineId],
    );

    if (existingTerm.rows[0]) {
      await client.query(
        `UPDATE frotas.driver_nomination_terms
            SET decision = 'ACCEPTED',
                cpf_last4_verified = TRUE,
                signed_at_ntp = $2,
                ip_address = $3,
                term_hash_sha256 = $4
          WHERE id = $1`,
        [existingTerm.rows[0].id, nowIso, input.ipAddress ?? '127.0.0.1', termHash],
      );
    } else {
      const termId = `trm_${crypto.randomUUID().slice(0, 12)}`;
      const tokenHash = crypto
        .createHash('sha256')
        .update(`${fineId}:${driver.id}:${crypto.randomUUID()}`)
        .digest('hex');
      await client.query(
        `INSERT INTO frotas.driver_nomination_terms (
           id, empresa_id, fine_id, driver_id, token_hash_sha256, decision,
           cpf_last4_verified, signed_at_ntp, ip_address, term_hash_sha256, expires_at
         ) VALUES ($1, $2, $3, $4, $5, 'ACCEPTED', TRUE, $6, $7, $8, $9)
         ON CONFLICT DO NOTHING`,
        [
          termId,
          empresaId,
          fineId,
          driver.id,
          tokenHash,
          nowIso,
          input.ipAddress ?? '127.0.0.1',
          termHash,
          new Date(Date.now() + 72 * 3600000).toISOString(),
        ],
      );
    }

    // ROI honesto: registra NIC evitada sem dupla contagem (UNIQUE empresa_id, fine_id, event_type)
    const avoidedNicCents = Math.round(Number(fine.original_amount_cents ?? 0) * 2);
    await client.query(
      `INSERT INTO frotas.audited_savings (id, empresa_id, fine_id, event_type, avoided_cost_cents, occurred_at)
       VALUES ($1, $2, $3, 'NIC_AVOIDED_BY_NOMINATION', $4, $5)
       ON CONFLICT (empresa_id, fine_id, event_type) DO NOTHING`,
      [`sav_${crypto.randomUUID().slice(0, 12)}`, empresaId, fineId, avoidedNicCents, nowIso],
    );

    const protocolNumber = `SERPRO-IND-${fineId.slice(-6).toUpperCase()}`;
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DRIVER_NOMINATION_CONFIRMED',
      entityType: 'traffic_fine',
      entityId: fineId,
      payload: { driverId: driver.id, protocolNumber, avoidedNicCents },
    });

    return {
      fineId,
      protocolNumber,
      confirmedAt: formatDateTimeBr(nowIso),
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
          new Date(Date.now() + 72 * 3600000).toISOString(),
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
  const crlvIso = input.crlvExpiresAt
    ? new Date(input.crlvExpiresAt).toISOString()
    : new Date(Date.now() + 365 * 86400000).toISOString();

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.vehicles
          SET plate = $2,
              renavam = $3,
              uf = $4,
              model_name = $5,
              crlv_expires_at = $6,
              has_active_gravame = $7,
              status = $8,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [
        vehicleId,
        plate,
        renavam,
        input.uf,
        input.modelName?.trim() || 'Veículo da frota',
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
      modelName: input.modelName?.trim() || 'Veículo da frota',
      crlvExpiresAt: crlvIso,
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
    cpf: string;
    cnhNumber: string;
    cnhCategory?: string | undefined;
    cnhExpiresAt: string;
    phoneWhatsapp?: string | undefined;
    status?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | undefined;
  },
) {
  const cpf = normalizeCpf(input.cpf);
  const cnhNumber = input.cnhNumber.replace(/\D/g, '');
  const cnhCategory = (input.cnhCategory ?? 'B').toUpperCase().slice(0, 5);
  const cnhExpiresIso = new Date(input.cnhExpiresAt).toISOString();
  const phone = (input.phoneWhatsapp ?? '').replace(/\D/g, '') || null;
  const status = input.status ?? 'ACTIVE';

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.drivers
          SET name = $2,
              cpf = $3,
              cnh_number = $4,
              cnh_category = $5,
              cnh_expires_at = $6,
              phone_whatsapp = $7,
              status = $8,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [driverId, input.name.trim(), cpf, cnhNumber, cnhCategory, cnhExpiresIso, phone, status],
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

    return { id: driverId, name: input.name.trim(), status };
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
    infractionCode?: string | undefined;
    description: string;
    originalAmountCents: number;
    sneEligible?: boolean | undefined;
    driverIdDeadlineIso?: string | undefined;
    driverId?: string | null | undefined;
    status?: string | undefined;
  },
) {
  const plate = normalizePlate(input.plate);
  const aitNumber = input.aitNumber.trim().toUpperCase();
  const status = input.status ?? 'OPEN';
  const driverIdPending = status === 'OPEN';

  return withTenantContext(pool, empresaId, async (client) => {
    const vehRes = await client.query<{ id: string }>(
      'SELECT id FROM frotas.vehicles WHERE plate = $1 LIMIT 1',
      [plate],
    );
    const vehicleId = vehRes.rows[0]?.id ?? null;

    const res = await client.query<{ id: string }>(
      `UPDATE frotas.traffic_fines
          SET vehicle_id = $2,
              plate = $3,
              ait_number = $4,
              issuing_agency = $5,
              infraction_code = $6,
              description = $7,
              original_amount_cents = $8,
              sne_eligible = $9,
              driver_id_deadline = COALESCE($10, driver_id_deadline),
              nominated_driver_id = $11,
              status = $12,
              driver_id_pending = $13,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [
        fineId,
        vehicleId,
        plate,
        aitNumber,
        input.issuingAgency?.trim() || 'SERPRO e-Frotas / Órgão Autuador',
        input.infractionCode?.trim() || '745-50',
        input.description.trim(),
        Math.round(Number(input.originalAmountCents)),
        input.sneEligible ?? true,
        input.driverIdDeadlineIso ? new Date(input.driverIdDeadlineIso).toISOString() : null,
        input.driverId ?? null,
        status,
        driverIdPending,
      ],
    );
    if (res.rows.length === 0) {
      throw new Error('Multa nao encontrada.');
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
    await client.query('DELETE FROM frotas.driver_nomination_terms WHERE fine_id = $1', [fineId]);
    await client.query('DELETE FROM frotas.audited_savings WHERE fine_id = $1', [fineId]);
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
