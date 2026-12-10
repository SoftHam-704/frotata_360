import crypto from 'node:crypto';
import { appendWormEventTx } from './control-tower-pg.ts';
import { getCompanySettingsPg } from './company-settings-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';

export type RenaveStockState =
  | 'EM_AVALIACAO'
  | 'APTIDAO_CONSULTADA'
  | 'ENTRADA_SOLICITADA'
  | 'EM_ESTOQUE'
  | 'ESTOQUE_VINCULADO'
  | 'CONSIGNADO_EM_TRANSFERENCIA'
  | 'SAIDA_SOLICITADA'
  | 'AGUARDANDO_CONFIRMACAO_LOJA'
  | 'VENDIDO_AGUARDANDO_CRV'
  | 'BAIXADO_CRV_EMITIDO'
  | 'DEVOLVIDO_PROPRIETARIO';

export type RenaveLegalTitle =
  | 'COMPRA'
  | 'VENDA'
  | 'TRANSFERENCIA_ESTABELECIMENTO'
  | 'CONSIGNACAO'
  | 'EXECUCAO_GARANTIA'
  | 'ENTRADA_VEICULO_PROPRIO'
  | 'ENTRADA_VEICULO_RETOMADO';

export type RenaveAptitudeStatus =
  | 'NAO_CONSULTADA'
  | 'APTO'
  | 'BLOQUEADO_DEBITO'
  | 'BLOQUEADO_RESTRICAO';

export type RenaveOperationType =
  | 'CONSULTA_APTIDAO'
  | 'ENTRADA_USADO'
  | 'ENTRADA_PROPRIO'
  | 'SAIDA_VENDA'
  | 'CANCELAMENTO'
  | 'CONFIRMACAO_CRV'
  | 'MARCAR_ESTOQUE_VINCULADO';

export type RenaveOperationStatus =
  | 'PENDENTE'
  | 'ENVIADA'
  | 'CONFIRMADA'
  | 'REJEITADA_COM_CRITICA'
  | 'CANCELADA';

export interface RenaveDealerPerson {
  id: string;
  personType: 'PF' | 'PJ';
  document: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  uf: string | null;
  roleTags: string[];
  createdAt: string;
}

export interface RenaveStockVehicle {
  id: string;
  vinChassi: string;
  plate: string;
  renavam: string;
  brand: string;
  model: string;
  version: string | null;
  yearFab: number;
  yearModel: number;
  color: string;
  odometerKm: number;
  crvNumber: string | null;
  crvType: 'DIGITAL' | 'PAPEL';
  crvSecurityCode: string | null;
  uf: string;
  stockState: RenaveStockState;
  renaveAnnotation: string | null;
  aptitudeStatus: RenaveAptitudeStatus;
  aptitudeNotes: string | null;
  aptitudeCheckedAt: string | null;
  entryTitle: RenaveLegalTitle | null;
  sellerPersonId: string | null;
  buyerPersonId: string | null;
  purchaseValueCents: number;
  prepCostCents: number;
  saleValueCents: number | null;
  nfeEntryNumber: string | null;
  nfeEntryKey: string | null;
  nfeExitNumber: string | null;
  nfeExitKey: string | null;
  sellerSignedAt: string | null;
  atpvSignedAt: string | null;
  hasActiveGravame: boolean;
  hasOpenDebts: boolean;
  renaveStockCode: string | null;
  renaveEntryProtocol: string | null;
  renaveExitProtocol: string | null;
  newCrvIssuedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RenaveOperationRecord {
  id: string;
  stockVehicleId: string;
  idempotencyKey: string;
  operationType: RenaveOperationType;
  legalTitle: RenaveLegalTitle | null;
  providerId: string;
  status: RenaveOperationStatus;
  operationValueCents: number;
  nfeNumber: string | null;
  nfeKey: string | null;
  protocolId: string | null;
  httpStatus: number | null;
  errorMessageUser: string | null;
  traceLogId: string | null;
  operatorUserId: string;
  attempts: number;
  occurredAt: string;
  updatedAt: string;
}

export interface RenaveUfFeeConfig {
  uf: string;
  serproOpFeeCents: number | null;
  integratorFeeCents: number | null;
  detranTransferFeeCents: number | null;
  requiresLocalInspection: boolean;
  localNotes: string | null;
  sourceReference: string | null;
  verifiedAt: string | null;
}

export interface RenaveReconciliationDivergence {
  stockVehicleId: string;
  plate: string;
  vinChassi: string;
  severity: 'CRITICAL' | 'WARNING';
  code: string;
  message: string;
}

export interface RenaveDealerOverview {
  pilotUf: string;
  kpis: {
    emAvaliacao: number;
    emEstoque: number;
    estoqueVinculado: number;
    vendidosAguardandoCrv: number;
    baixadosCrvEmitido: number;
    operacoesPendentesOuCritica: number;
    divergenciasConciliacao: number;
    valorEstoqueCents: number;
    margemRealizadaCents: number;
  };
  onboardingChecklist: Array<{
    id: string;
    label: string;
    ok: boolean;
    detail: string;
  }>;
  vehicles: RenaveStockVehicle[];
  people: RenaveDealerPerson[];
  operations: RenaveOperationRecord[];
  divergences: RenaveReconciliationDivergence[];
  ufFeeConfig: RenaveUfFeeConfig;
}

export class RenaveDealerError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'RenaveDealerError';
    this.statusCode = statusCode;
  }
}

export function computeNfeCheckDigit(first43Digits: string): number {
  const weights = [2, 3, 4, 5, 6, 7, 8, 9];
  let sum = 0;
  let wIdx = 0;
  for (let i = first43Digits.length - 1; i >= 0; i--) {
    sum += Number(first43Digits[i]) * weights[wIdx];
    wIdx = (wIdx + 1) % weights.length;
  }
  const mod = sum % 11;
  return mod < 2 ? 0 : 11 - mod;
}

export function validateNfeAccessKey44(rawKey: string): string {
  const digits = (rawKey || '').replace(/\D/g, '');
  if (digits.length !== 44) {
    throw new RenaveDealerError(
      422,
      `Chave de acesso da NF-e deve conter exatamente 44 digitos numericos (recebido: ${digits.length}).`,
    );
  }
  const model = digits.slice(20, 22);
  if (model !== '55') {
    throw new RenaveDealerError(
      422,
      `Chave informada nao corresponde a NF-e modelo 55 (modelo encontrado: ${model}).`,
    );
  }
  const expectedDv = computeNfeCheckDigit(digits.slice(0, 43));
  const actualDv = Number(digits[43]);
  if (expectedDv !== actualDv) {
    throw new RenaveDealerError(
      422,
      `Digito verificador da chave NF-e invalido (esperado ${expectedDv}, recebido ${actualDv}).`,
    );
  }
  return digits;
}

export function normalizeVinChassi(raw: string): string {
  const clean = (raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 17 || /[IOQ]/.test(clean)) {
    throw new RenaveDealerError(
      422,
      'Chassi (VIN) invalido: informe exatamente 17 caracteres alfanumericos (sem letras I, O ou Q).',
    );
  }
  return clean;
}

export function buildDefaultUfFeeConfig(uf = 'PE'): RenaveUfFeeConfig {
  return {
    uf,
    serproOpFeeCents: null,
    integratorFeeCents: null,
    detranTransferFeeCents: null,
    requiresLocalInspection: false,
    localNotes:
      uf === 'PE'
        ? 'Pernambuco (PE) e UF ativa no RENAVE Usados. Confirmar taxas vigentes na Loja SERPRO e no DETRAN-PE antes da operacao em producao.'
        : `Confirmar procedimentos complementares e taxas vigentes no DETRAN-${uf} e na Loja SERPRO.`,
    sourceReference: 'A confirmar na Loja SERPRO / DETRAN estadual (Res. CONTRAN 1.026/2026)',
    verifiedAt: null,
  };
}

function buildReconciliationDivergences(
  vehicles: RenaveStockVehicle[],
): RenaveReconciliationDivergence[] {
  const out: RenaveReconciliationDivergence[] = [];
  for (const v of vehicles) {
    if (v.stockState === 'ESTOQUE_VINCULADO') {
      out.push({
        stockVehicleId: v.id,
        plate: v.plate,
        vinChassi: v.vinChassi,
        severity: 'CRITICAL',
        code: 'ESTOQUE_VINCULADO',
        message: 'Veiculo com restricao ou debito superveniente (anotacao "veiculo em estoque vinculado"). Regularizar antes da venda.',
      });
    }
    if (
      (v.stockState === 'EM_ESTOQUE' || v.stockState === 'VENDIDO_AGUARDANDO_CRV') &&
      v.entryTitle === 'COMPRA' &&
      !v.nfeEntryKey
    ) {
      out.push({
        stockVehicleId: v.id,
        plate: v.plate,
        vinChassi: v.vinChassi,
        severity: 'CRITICAL',
        code: 'NFE_ENTRADA_AUSENTE',
        message: 'Compra de usado em estoque sem chave NF-e de entrada vinculada (divergencia detectavel no SPED - Art. 29).',
      });
    }
    if (v.stockState === 'VENDIDO_AGUARDANDO_CRV' && !v.nfeExitKey) {
      out.push({
        stockVehicleId: v.id,
        plate: v.plate,
        vinChassi: v.vinChassi,
        severity: 'CRITICAL',
        code: 'NFE_SAIDA_AUSENTE',
        message: 'Venda registrada sem chave NF-e de saida vinculada (Art. 18).',
      });
    }
    if (v.stockState === 'EM_AVALIACAO' && v.aptitudeStatus === 'NAO_CONSULTADA') {
      out.push({
        stockVehicleId: v.id,
        plate: v.plate,
        vinChassi: v.vinChassi,
        severity: 'WARNING',
        code: 'APTIDAO_PENDENTE',
        message: 'Veiculo em avaliacao sem consulta de aptidao (Art. 11 par. 2o).',
      });
    }
  }
  return out;
}

function computeOverviewFromCollections(params: {
  pilotUf: string;
  /** true so quando a empresa configurou a UF (nao o fallback 'PE'). */
  ufConfigured?: boolean;
  dealerCnaePrincipal: string | null;
  integratorProvider: string;
  hasActiveCertA1: boolean;
  vehicles: RenaveStockVehicle[];
  people: RenaveDealerPerson[];
  operations: RenaveOperationRecord[];
  ufFeeConfig: RenaveUfFeeConfig;
}): RenaveDealerOverview {
  const { vehicles, people, operations, ufFeeConfig } = params;
  const divergences = buildReconciliationDivergences(vehicles);
  const emAvaliacao = vehicles.filter(
    (v) => v.stockState === 'EM_AVALIACAO' || v.stockState === 'APTIDAO_CONSULTADA',
  ).length;
  const emEstoque = vehicles.filter((v) => v.stockState === 'EM_ESTOQUE').length;
  const estoqueVinculado = vehicles.filter((v) => v.stockState === 'ESTOQUE_VINCULADO').length;
  const vendidosAguardandoCrv = vehicles.filter(
    (v) => v.stockState === 'VENDIDO_AGUARDANDO_CRV',
  ).length;
  const baixadosCrvEmitido = vehicles.filter(
    (v) => v.stockState === 'BAIXADO_CRV_EMITIDO',
  ).length;
  const operacoesPendentesOuCritica = operations.filter(
    (o) => o.status === 'PENDENTE' || o.status === 'REJEITADA_COM_CRITICA',
  ).length;

  const valorEstoqueCents = vehicles
    .filter((v) => v.stockState === 'EM_ESTOQUE' || v.stockState === 'ESTOQUE_VINCULADO')
    .reduce((acc, v) => acc + v.purchaseValueCents + v.prepCostCents, 0);

  const margemRealizadaCents = vehicles
    .filter(
      (v) =>
        (v.stockState === 'VENDIDO_AGUARDANDO_CRV' || v.stockState === 'BAIXADO_CRV_EMITIDO') &&
        v.saleValueCents !== null,
    )
    .reduce(
      (acc, v) => acc + ((v.saleValueCents ?? 0) - v.purchaseValueCents - v.prepCostCents),
      0,
    );

  const cnaeDigits = (params.dealerCnaePrincipal || '').replace(/\D/g, '');
  const cnaeOk = Boolean(cnaeDigits) && cnaeDigits !== '7490104';

  return {
    pilotUf: params.pilotUf,
    kpis: {
      emAvaliacao,
      emEstoque,
      estoqueVinculado,
      vendidosAguardandoCrv,
      baixadosCrvEmitido,
      operacoesPendentesOuCritica,
      divergenciasConciliacao: divergences.length,
      valorEstoqueCents,
      margemRealizadaCents,
    },
    onboardingChecklist: [
      {
        id: 'cnae',
        label: 'CNAE Principal compativel (Res. 1.026/2026)',
        ok: cnaeOk,
        detail: cnaeOk
          ? `CNAE ${params.dealerCnaePrincipal} configurado (atividade principal)`
          : 'Configure o CNAE principal da loja (ex.: 4511-1/02) em Configuracoes.',
      },
      {
        id: 'cert-a1',
        label: 'Certificado Digital e-CNPJ A1 ICP-Brasil (Art. 10 / Art. 30)',
        ok: params.hasActiveCertA1,
        detail: params.hasActiveCertA1
          ? 'e-CNPJ A1 ativo no Cofre criptografado'
          : 'Suba o arquivo .pfx/.p12 valido no Cofre e-CNPJ A1.',
      },
      {
        id: 'uf-renave',
        label: `UF Piloto (${params.pilotUf}) — Regras & Taxas`,
        ok: Boolean(params.ufConfigured),
        detail: params.ufConfigured
          ? `UF ${params.pilotUf} configurada (${ufFeeConfig.verifiedAt ? `conferida em ${ufFeeConfig.verifiedAt}` : 'confirmar taxas na Loja SERPRO / DETRAN'})`
          : 'UF da loja nao configurada em Configuracoes; UF padrao exibida apenas como referencia.',
      },
      {
        id: 'integrator',
        label: 'Integradora RENAVE Autorizada (Caminho A)',
        ok: Boolean(params.integratorProvider) && params.integratorProvider !== 'SERPRO_HOMOLOG',
        detail:
          params.integratorProvider === 'SERPRO_HOMOLOG'
            ? 'Homologacao simulada (SERPRO_HOMOLOG): nenhuma integradora autorizada em producao.'
            : `Provedor ativo: ${params.integratorProvider} (porta agnostica RenavePartnerPort)`,
      },
    ],
    vehicles,
    people,
    operations,
    divergences,
    ufFeeConfig,
  };
}

function mapPersonRow(r: Record<string, unknown>): RenaveDealerPerson {
  return {
    id: String(r.id),
    personType: r.person_type as 'PF' | 'PJ',
    document: String(r.document),
    fullName: String(r.full_name),
    phone: r.phone ? String(r.phone) : null,
    email: r.email ? String(r.email) : null,
    city: r.city ? String(r.city) : null,
    uf: r.uf ? String(r.uf) : null,
    roleTags: Array.isArray(r.role_tags) ? (r.role_tags as string[]) : ['COMPRADOR'],
    createdAt: new Date(String(r.created_at)).toISOString(),
  };
}

function mapVehicleRow(r: Record<string, unknown>): RenaveStockVehicle {
  return {
    id: String(r.id),
    vinChassi: String(r.vin_chassi),
    plate: String(r.plate),
    renavam: String(r.renavam),
    brand: String(r.brand),
    model: String(r.model),
    version: r.version ? String(r.version) : null,
    yearFab: Number(r.year_fab),
    yearModel: Number(r.year_model),
    color: String(r.color),
    odometerKm: Number(r.odometer_km),
    crvNumber: r.crv_number ? String(r.crv_number) : null,
    crvType: (r.crv_type as 'DIGITAL' | 'PAPEL') || 'DIGITAL',
    crvSecurityCode: r.crv_security_code ? String(r.crv_security_code) : null,
    uf: String(r.uf),
    stockState: r.stock_state as RenaveStockState,
    renaveAnnotation: r.renave_annotation ? String(r.renave_annotation) : null,
    aptitudeStatus: r.aptitude_status as RenaveAptitudeStatus,
    aptitudeNotes: r.aptitude_notes ? String(r.aptitude_notes) : null,
    aptitudeCheckedAt: r.aptitude_checked_at
      ? new Date(String(r.aptitude_checked_at)).toISOString()
      : null,
    entryTitle: r.entry_title ? (r.entry_title as RenaveLegalTitle) : null,
    sellerPersonId: r.seller_person_id ? String(r.seller_person_id) : null,
    buyerPersonId: r.buyer_person_id ? String(r.buyer_person_id) : null,
    purchaseValueCents: Number(r.purchase_value_cents ?? 0),
    prepCostCents: Number(r.prep_cost_cents ?? 0),
    saleValueCents: r.sale_value_cents !== null && r.sale_value_cents !== undefined
      ? Number(r.sale_value_cents)
      : null,
    nfeEntryNumber: r.nfe_entry_number ? String(r.nfe_entry_number) : null,
    nfeEntryKey: r.nfe_entry_key ? String(r.nfe_entry_key).trim() : null,
    nfeExitNumber: r.nfe_exit_number ? String(r.nfe_exit_number) : null,
    nfeExitKey: r.nfe_exit_key ? String(r.nfe_exit_key).trim() : null,
    sellerSignedAt: r.seller_signed_at ? new Date(String(r.seller_signed_at)).toISOString() : null,
    atpvSignedAt: r.atpv_signed_at ? new Date(String(r.atpv_signed_at)).toISOString() : null,
    hasActiveGravame: Boolean(r.has_active_gravame),
    hasOpenDebts: Boolean(r.has_open_debts),
    renaveStockCode: r.renave_stock_code ? String(r.renave_stock_code) : null,
    renaveEntryProtocol: r.renave_entry_protocol ? String(r.renave_entry_protocol) : null,
    renaveExitProtocol: r.renave_exit_protocol ? String(r.renave_exit_protocol) : null,
    newCrvIssuedAt: r.new_crv_issued_at
      ? new Date(String(r.new_crv_issued_at)).toISOString()
      : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

function mapOperationRow(r: Record<string, unknown>): RenaveOperationRecord {
  return {
    id: String(r.id),
    stockVehicleId: String(r.stock_vehicle_id),
    idempotencyKey: String(r.idempotency_key),
    operationType: r.operation_type as RenaveOperationType,
    legalTitle: r.legal_title ? (r.legal_title as RenaveLegalTitle) : null,
    providerId: String(r.provider_id),
    status: r.status as RenaveOperationStatus,
    operationValueCents: Number(r.operation_value_cents ?? 0),
    nfeNumber: r.nfe_number ? String(r.nfe_number) : null,
    nfeKey: r.nfe_key ? String(r.nfe_key).trim() : null,
    protocolId: r.protocol_id ? String(r.protocol_id) : null,
    httpStatus: r.http_status !== null && r.http_status !== undefined ? Number(r.http_status) : null,
    errorMessageUser: r.error_message_user ? String(r.error_message_user) : null,
    traceLogId: r.trace_log_id ? String(r.trace_log_id) : null,
    operatorUserId: String(r.operator_user_id),
    attempts: Number(r.attempts ?? 1),
    occurredAt: new Date(String(r.occurred_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export async function getRenaveDealerOverviewPg(
  appPool: PgPoolLike,
  empresaId: number,
): Promise<RenaveDealerOverview> {
  const settings = await getCompanySettingsPg(appPool, empresaId);
  const pilotUf = settings.dealerUf || 'PE';

  return withTenantContext(appPool, empresaId, async (client) => {
    const [vehRes, pplRes, opsRes, feeRes, certRes] = await Promise.all([
      client.query(`SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 ORDER BY updated_at DESC`, [empresaId]),
      client.query(`SELECT * FROM frotas.renave_dealer_people WHERE empresa_id = $1 ORDER BY full_name ASC`, [empresaId]),
      client.query(`SELECT * FROM frotas.renave_operations_queue WHERE empresa_id = $1 ORDER BY occurred_at DESC LIMIT 100`, [empresaId]),
      client.query(`SELECT * FROM frotas.renave_uf_fee_configs WHERE empresa_id = $1 AND uf = $2 LIMIT 1`, [empresaId, pilotUf]),
      client.query(`SELECT count(*)::int AS active_cnt FROM frotas.certificates_a1 WHERE empresa_id = $1 AND status = 'ACTIVE' AND valid_to > NOW()`, [empresaId]),
    ]);

    const feeRow = feeRes.rows[0] as Record<string, unknown> | undefined;
    const ufFeeConfig: RenaveUfFeeConfig = feeRow
      ? {
          uf: String(feeRow.uf),
          serproOpFeeCents: feeRow.serpro_op_fee_cents !== null ? Number(feeRow.serpro_op_fee_cents) : null,
          integratorFeeCents: feeRow.integrator_fee_cents !== null ? Number(feeRow.integrator_fee_cents) : null,
          detranTransferFeeCents: feeRow.detran_transfer_fee_cents !== null ? Number(feeRow.detran_transfer_fee_cents) : null,
          requiresLocalInspection: Boolean(feeRow.requires_local_inspection),
          localNotes: feeRow.local_notes ? String(feeRow.local_notes) : null,
          sourceReference: feeRow.source_reference ? String(feeRow.source_reference) : null,
          verifiedAt: feeRow.verified_at ? String(feeRow.verified_at).slice(0, 10) : null,
        }
      : buildDefaultUfFeeConfig(pilotUf);

    return computeOverviewFromCollections({
      pilotUf,
      ufConfigured: Boolean(settings.dealerUf),
      dealerCnaePrincipal: settings.dealerCnaePrincipal,
      integratorProvider: settings.renaveIntegratorProvider,
      hasActiveCertA1: Number((certRes.rows[0] as { active_cnt?: number })?.active_cnt ?? 0) > 0,
      vehicles: vehRes.rows.map((r) => mapVehicleRow(r as Record<string, unknown>)),
      people: pplRes.rows.map((r) => mapPersonRow(r as Record<string, unknown>)),
      operations: opsRes.rows.map((r) => mapOperationRow(r as Record<string, unknown>)),
      ufFeeConfig,
    });
  });
}

export async function upsertDealerPersonPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    personType: 'PF' | 'PJ';
    document: string;
    fullName: string;
    phone?: string | null;
    email?: string | null;
    city?: string | null;
    uf?: string | null;
    roleTags?: string[];
  },
): Promise<RenaveDealerPerson> {
  const doc = (input.document || '').replace(/\D/g, '');
  if ((input.personType === 'PF' && doc.length !== 11) || (input.personType === 'PJ' && doc.length !== 14)) {
    throw new RenaveDealerError(422, 'Documento invalido: CPF deve ter 11 digitos e CNPJ 14 digitos.');
  }
  if (!input.fullName?.trim()) {
    throw new RenaveDealerError(422, 'Informe o nome completo ou razao social.');
  }
  const id = `rnp_${crypto.randomUUID().slice(0, 12)}`;
  const roles = input.roleTags?.length ? input.roleTags : ['COMPRADOR'];

  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(
      `INSERT INTO frotas.renave_dealer_people (
         id, empresa_id, person_type, document, full_name, phone, email, city, uf, role_tags, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
       ON CONFLICT (empresa_id, document) DO UPDATE SET
         full_name = EXCLUDED.full_name,
         phone = EXCLUDED.phone,
         email = EXCLUDED.email,
         city = EXCLUDED.city,
         uf = EXCLUDED.uf,
         role_tags = EXCLUDED.role_tags,
         updated_at = NOW()
       RETURNING *`,
      [
        id,
        empresaId,
        input.personType,
        doc,
        input.fullName.trim(),
        input.phone?.trim() || null,
        input.email?.trim() || null,
        input.city?.trim() || null,
        input.uf?.trim().toUpperCase() || null,
        roles,
      ],
    );
    const saved = mapPersonRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_PERSON_UPSERTED',
      entityType: 'renave_dealer_people',
      entityId: saved.id,
      payload: { personType: saved.personType, roles: saved.roleTags },
    });
    return saved;
  });
}

export async function createStockVehicleEvaluationPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    vinChassi: string;
    plate: string;
    renavam: string;
    brand: string;
    model: string;
    version?: string | null;
    yearFab: number;
    yearModel: number;
    color?: string;
    odometerKm?: number;
    crvNumber?: string | null;
    crvType?: 'DIGITAL' | 'PAPEL';
    crvSecurityCode?: string | null;
    uf?: string;
    purchaseValueCents?: number;
    prepCostCents?: number;
  },
): Promise<RenaveStockVehicle> {
  const vin = normalizeVinChassi(input.vinChassi);
  const plate = (input.plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const renavam = (input.renavam || '').replace(/\D/g, '');
  if (plate.length !== 7) throw new RenaveDealerError(422, 'Placa invalida (informe 7 caracteres).');
  if (renavam.length < 9 || renavam.length > 11) {
    throw new RenaveDealerError(422, 'RENAVAM invalido (9 a 11 digitos).');
  }
  const id = `rnv_${crypto.randomUUID().slice(0, 12)}`;
  const uf = (input.uf || 'PE').trim().toUpperCase();

  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(
      `INSERT INTO frotas.renave_stock_vehicles (
         id, empresa_id, vin_chassi, plate, renavam, brand, model, version,
         year_fab, year_model, color, odometer_km, crv_number, crv_type,
         crv_security_code, uf, purchase_value_cents, prep_cost_cents
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       RETURNING *`,
      [
        id,
        empresaId,
        vin,
        plate,
        renavam,
        input.brand.trim(),
        input.model.trim(),
        input.version?.trim() || null,
        Number(input.yearFab),
        Number(input.yearModel),
        input.color?.trim() || 'Prata',
        Number(input.odometerKm ?? 0),
        input.crvNumber?.trim() || null,
        input.crvType ?? 'DIGITAL',
        input.crvSecurityCode?.trim() || null,
        uf,
        Number(input.purchaseValueCents ?? 0),
        Number(input.prepCostCents ?? 0),
      ],
    );
    const saved = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_VEHICLE_CREATED',
      entityType: 'renave_stock_vehicles',
      entityId: saved.id,
      payload: { vinChassi: saved.vinChassi, plate: saved.plate, uf: saved.uf },
    });
    return saved;
  });
}

export async function runAptitudeCheckPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: { hasOpenDebts?: boolean; hasActiveGravame?: boolean; notes?: string },
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord }> {
  const hasDebts = Boolean(input.hasOpenDebts);
  const hasGravame = Boolean(input.hasActiveGravame);
  const aptitudeStatus: RenaveAptitudeStatus = hasDebts
    ? 'BLOQUEADO_DEBITO'
    : hasGravame
      ? 'BLOQUEADO_RESTRICAO'
      : 'APTO';
  const nextState: RenaveStockState = aptitudeStatus === 'APTO' ? 'APTIDAO_CONSULTADA' : 'EM_AVALIACAO';
  const notes =
    input.notes?.trim() ||
    (aptitudeStatus === 'APTO'
      ? 'Consulta de aptidao limpa: sem debitos nem restricoes impeditivas (Art. 11 par. 2o).'
      : 'Entrada bloqueada pelo Art. 11 par. 2o da Res. CONTRAN 1.026/2026: regularize debitos/restricoes antes de registrar no RENAVE.');

  return withTenantContext(appPool, empresaId, async (client) => {
    const vRes = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET aptitude_status = $3,
              aptitude_notes = $4,
              aptitude_checked_at = NOW(),
              has_open_debts = $5,
              has_active_gravame = $6,
              stock_state = CASE WHEN stock_state IN ('EM_AVALIACAO','APTIDAO_CONSULTADA') THEN $7 ELSE stock_state END,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2
        RETURNING *`,
      [empresaId, stockVehicleId, aptitudeStatus, notes, hasDebts, hasGravame, nextState],
    );
    if (vRes.rows.length === 0) throw new RenaveDealerError(404, 'Veiculo nao encontrado no estoque.');

    const opId = `rop_${crypto.randomUUID().slice(0, 12)}`;
    const opRes = await client.query(
      `INSERT INTO frotas.renave_operations_queue (
         id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status,
         protocol_id, http_status, error_message_user, operator_user_id
       ) VALUES ($1,$2,$3,$4,'CONSULTA_APTIDAO',$5,$6,$7,$8,$9)
       RETURNING *`,
      [
        opId,
        empresaId,
        stockVehicleId,
        `apt_${stockVehicleId}_${Date.now()}`,
        aptitudeStatus === 'APTO' ? 'CONFIRMADA' : 'REJEITADA_COM_CRITICA',
        `APT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        aptitudeStatus === 'APTO' ? 200 : 422,
        aptitudeStatus === 'APTO' ? null : notes,
        actorUserId,
      ],
    );
    const vehicle = mapVehicleRow(vRes.rows[0] as Record<string, unknown>);
    const operation = mapOperationRow(opRes.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_APTITUDE_CHECKED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { aptitudeStatus, protocolId: operation.protocolId },
    });
    return { vehicle, operation };
  });
}

export async function submitRenaveStockEntryPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: {
    entryMode: 'USADO_TERCEIRO' | 'VEICULO_PROPRIO';
    sellerPersonId?: string | null;
    purchaseValueCents: number;
    prepCostCents?: number;
    nfeEntryNumber?: string | null;
    nfeEntryKey?: string | null;
    sellerSignedAt?: string | null;
    idempotencyKey?: string;
  },
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord }> {
  const isOwnVehicle = input.entryMode === 'VEICULO_PROPRIO';
  const legalTitle: RenaveLegalTitle = isOwnVehicle ? 'ENTRADA_VEICULO_PROPRIO' : 'COMPRA';
  let validatedNfeKey: string | null = null;

  if (!isOwnVehicle) {
    if (!input.sellerPersonId) {
      throw new RenaveDealerError(422, 'Compra de usado (Art. 15) exige informar o vendedor.');
    }
    validatedNfeKey = validateNfeAccessKey44(input.nfeEntryKey || '');
    if (!input.nfeEntryNumber?.trim()) {
      throw new RenaveDealerError(422, 'Compra de usado (Art. 15) exige o numero da NF-e de entrada.');
    }
  }

  const idemKey = input.idempotencyKey?.trim() || `ent_${stockVehicleId}_${legalTitle}`;

  return withTenantContext(appPool, empresaId, async (client) => {
    const existingOp = await client.query(
      `SELECT * FROM frotas.renave_operations_queue WHERE empresa_id = $1 AND idempotency_key = $2 LIMIT 1`,
      [empresaId, idemKey],
    );
    const vCurRes = await client.query(
      `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1`,
      [empresaId, stockVehicleId],
    );
    if (vCurRes.rows.length === 0) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
    const current = mapVehicleRow(vCurRes.rows[0] as Record<string, unknown>);

    if (existingOp.rows.length > 0) {
      return {
        vehicle: current,
        operation: mapOperationRow(existingOp.rows[0] as Record<string, unknown>),
      };
    }

    if (current.aptitudeStatus !== 'APTO') {
      throw new RenaveDealerError(
        422,
        'Entrada bloqueada: realize a Consulta de Aptidao limpa (APTO) antes de registrar entrada no RENAVE (Art. 11 par. 2o).',
      );
    }

    const protocol = `RENAVE-ENT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const stockCode = `EST-${current.uf}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    const vUpd = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'EM_ESTOQUE',
              renave_annotation = 'VEICULO_EM_ESTOQUE',
              entry_title = $3,
              seller_person_id = $4,
              purchase_value_cents = $5,
              prep_cost_cents = $6,
              nfe_entry_number = $7,
              nfe_entry_key = $8,
              seller_signed_at = $9,
              renave_stock_code = $10,
              renave_entry_protocol = $11,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2
        RETURNING *`,
      [
        empresaId,
        stockVehicleId,
        legalTitle,
        isOwnVehicle ? null : input.sellerPersonId,
        Number(input.purchaseValueCents ?? 0),
        Number(input.prepCostCents ?? 0),
        isOwnVehicle ? null : input.nfeEntryNumber?.trim() || null,
        validatedNfeKey,
        isOwnVehicle ? null : input.sellerSignedAt || new Date().toISOString(),
        stockCode,
        protocol,
      ],
    );

    const opId = `rop_${crypto.randomUUID().slice(0, 12)}`;
    const opRes = await client.query(
      `INSERT INTO frotas.renave_operations_queue (
         id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, legal_title,
         status, operation_value_cents, nfe_number, nfe_key, protocol_id, http_status, operator_user_id
       ) VALUES ($1,$2,$3,$4,$5,$6,'CONFIRMADA',$7,$8,$9,$10,200,$11)
       RETURNING *`,
      [
        opId,
        empresaId,
        stockVehicleId,
        idemKey,
        isOwnVehicle ? 'ENTRADA_PROPRIO' : 'ENTRADA_USADO',
        legalTitle,
        Number(input.purchaseValueCents ?? 0),
        isOwnVehicle ? null : input.nfeEntryNumber?.trim() || null,
        validatedNfeKey,
        protocol,
        actorUserId,
      ],
    );

    const vehicle = mapVehicleRow(vUpd.rows[0] as Record<string, unknown>);
    const operation = mapOperationRow(opRes.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_STOCK_ENTRY_CONFIRMED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { legalTitle, protocol, stockCode, nfeEntryKey: validatedNfeKey },
    });
    return { vehicle, operation };
  });
}

export async function submitRenaveSaleExitPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: {
    buyerPersonId: string;
    saleValueCents: number;
    nfeExitNumber: string;
    nfeExitKey: string;
    crvNumber?: string | null;
    crvSecurityCode?: string | null;
    idempotencyKey?: string;
  },
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord }> {
  if (!input.buyerPersonId) {
    throw new RenaveDealerError(422, 'Venda de usado (Art. 18) exige informar o comprador.');
  }
  const validatedNfeKey = validateNfeAccessKey44(input.nfeExitKey || '');
  if (!input.nfeExitNumber?.trim()) {
    throw new RenaveDealerError(422, 'Venda de usado (Art. 18) exige o numero da NF-e de saida.');
  }
  const idemKey = input.idempotencyKey?.trim() || `sai_${stockVehicleId}_${validatedNfeKey.slice(-8)}`;

  return withTenantContext(appPool, empresaId, async (client) => {
    const vCurRes = await client.query(
      `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1`,
      [empresaId, stockVehicleId],
    );
    if (vCurRes.rows.length === 0) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
    const current = mapVehicleRow(vCurRes.rows[0] as Record<string, unknown>);

    if (current.stockState === 'ESTOQUE_VINCULADO') {
      throw new RenaveDealerError(
        422,
        'Saida bloqueada: veiculo em ESTOQUE VINCULADO (debito ou restricao superveniente). Regularize antes de vender.',
      );
    }
    if (current.stockState !== 'EM_ESTOQUE') {
      throw new RenaveDealerError(
        422,
        `Saida bloqueada: o veiculo precisa estar EM_ESTOQUE no RENAVE (estado atual: ${current.stockState}).`,
      );
    }
    if (current.hasActiveGravame || current.hasOpenDebts) {
      throw new RenaveDealerError(
        422,
        'Saida bloqueada: existe gravame ativo ou debito pendente no veiculo.',
      );
    }
    const crvNum = input.crvNumber?.trim() || current.crvNumber;
    const crvSec = input.crvSecurityCode?.trim() || current.crvSecurityCode;
    if (!crvNum || !crvSec) {
      throw new RenaveDealerError(
        422,
        'Art. 18 da Res. CONTRAN 1.026/2026 exige numero do CRV e codigo de seguranca do veiculo para registrar a saida.',
      );
    }

    const protocol = `RENAVE-SAI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const vUpd = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'VENDIDO_AGUARDANDO_CRV',
              buyer_person_id = $3,
              sale_value_cents = $4,
              nfe_exit_number = $5,
              nfe_exit_key = $6,
              crv_number = $7,
              crv_security_code = $8,
              atpv_signed_at = NOW(),
              renave_exit_protocol = $9,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2
        RETURNING *`,
      [
        empresaId,
        stockVehicleId,
        input.buyerPersonId,
        Number(input.saleValueCents),
        input.nfeExitNumber.trim(),
        validatedNfeKey,
        crvNum,
        crvSec,
        protocol,
      ],
    );

    const opId = `rop_${crypto.randomUUID().slice(0, 12)}`;
    const opRes = await client.query(
      `INSERT INTO frotas.renave_operations_queue (
         id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, legal_title,
         status, operation_value_cents, nfe_number, nfe_key, protocol_id, http_status, operator_user_id
       ) VALUES ($1,$2,$3,$4,'SAIDA_VENDA','VENDA','CONFIRMADA',$5,$6,$7,$8,200,$9)
       RETURNING *`,
      [
        opId,
        empresaId,
        stockVehicleId,
        idemKey,
        Number(input.saleValueCents),
        input.nfeExitNumber.trim(),
        validatedNfeKey,
        protocol,
        actorUserId,
      ],
    );

    const vehicle = mapVehicleRow(vUpd.rows[0] as Record<string, unknown>);
    const operation = mapOperationRow(opRes.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_SALE_EXIT_CONFIRMED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { protocol, saleValueCents: vehicle.saleValueCents, nfeExitKey: validatedNfeKey },
    });
    return { vehicle, operation };
  });
}

export async function confirmNewCrvIssuedPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
): Promise<RenaveStockVehicle> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'BAIXADO_CRV_EMITIDO',
              renave_annotation = NULL,
              new_crv_issued_at = NOW(),
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = 'VENDIDO_AGUARDANDO_CRV'
        RETURNING *`,
      [empresaId, stockVehicleId],
    );
    if (res.rows.length === 0) {
      throw new RenaveDealerError(
        422,
        'Somente veiculos em VENDIDO_AGUARDANDO_CRV podem receber confirmacao de novo CRV (Art. 18 par. 4o).',
      );
    }
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_NEW_CRV_ISSUED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { plate: vehicle.plate, vinChassi: vehicle.vinChassi },
    });
    return vehicle;
  });
}

export async function flagLinkedStockPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  reason: string,
): Promise<RenaveStockVehicle> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'ESTOQUE_VINCULADO',
              renave_annotation = 'VEICULO_EM_ESTOQUE_VINCULADO',
              has_open_debts = TRUE,
              aptitude_notes = $3,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = 'EM_ESTOQUE'
        RETURNING *`,
      [empresaId, stockVehicleId, reason.trim() || 'Restricao ou debito superveniente detectado no RENAVAM.'],
    );
    if (res.rows.length === 0) {
      throw new RenaveDealerError(422, 'Somente veiculos EM_ESTOQUE podem ser marcados como ESTOQUE_VINCULADO.');
    }
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_STOCK_LINKED_FLAGGED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { reason },
    });
    return vehicle;
  });
}

export async function upsertUfFeeConfigPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: RenaveUfFeeConfig,
): Promise<RenaveUfFeeConfig> {
  const uf = (input.uf || 'PE').trim().toUpperCase();
  return withTenantContext(appPool, empresaId, async (client) => {
    await client.query(
      `INSERT INTO frotas.renave_uf_fee_configs (
         empresa_id, uf, serpro_op_fee_cents, integrator_fee_cents, detran_transfer_fee_cents,
         requires_local_inspection, local_notes, source_reference, verified_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
       ON CONFLICT (empresa_id, uf) DO UPDATE SET
         serpro_op_fee_cents = EXCLUDED.serpro_op_fee_cents,
         integrator_fee_cents = EXCLUDED.integrator_fee_cents,
         detran_transfer_fee_cents = EXCLUDED.detran_transfer_fee_cents,
         requires_local_inspection = EXCLUDED.requires_local_inspection,
         local_notes = EXCLUDED.local_notes,
         source_reference = EXCLUDED.source_reference,
         verified_at = EXCLUDED.verified_at,
         updated_at = NOW()`,
      [
        empresaId,
        uf,
        input.serproOpFeeCents ?? null,
        input.integratorFeeCents ?? null,
        input.detranTransferFeeCents ?? null,
        Boolean(input.requiresLocalInspection),
        input.localNotes?.trim() || null,
        input.sourceReference?.trim() || null,
        input.verifiedAt || null,
      ],
    );
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_UF_FEES_UPDATED',
      entityType: 'renave_uf_fee_configs',
      entityId: `${empresaId}:${uf}`,
      payload: { uf, sourceReference: input.sourceReference },
    });
    return { ...input, uf };
  });
}

export async function getElectronicBookArt330Pg(
  appPool: PgPoolLike,
  empresaId: number,
) {
  const overview = await getRenaveDealerOverviewPg(appPool, empresaId);
  return {
    legalBasis: 'Art. 330 do CTB + Resolucao CONTRAN 1.026/2026 (Livro Eletronico RENAVE)',
    generatedAtIso: new Date().toISOString(),
    pilotUf: overview.pilotUf,
    totalVehicles: overview.vehicles.length,
    totalOperations: overview.operations.length,
    divergences: overview.divergences,
    entries: overview.operations.map((op) => {
      const v = overview.vehicles.find((x) => x.id === op.stockVehicleId);
      return {
        occurredAt: op.occurredAt,
        operationType: op.operationType,
        legalTitle: op.legalTitle,
        status: op.status,
        protocolId: op.protocolId,
        vinChassi: v?.vinChassi ?? '',
        plate: v?.plate ?? '',
        model: v ? `${v.brand} ${v.model}` : '',
        nfeNumber: op.nfeNumber,
        nfeKey: op.nfeKey,
        valueCents: op.operationValueCents,
        operatorUserId: op.operatorUserId,
      };
    }),
  };
}

/**
 * Servico em memoria para testes de integracao sem banco Postgres (espelha 100% as regras do PG).
 */
export function createInMemoryRenaveDealerService() {
  const peopleByTenant = new Map<string, RenaveDealerPerson[]>();
  const vehiclesByTenant = new Map<string, RenaveStockVehicle[]>();
  const opsByTenant = new Map<string, RenaveOperationRecord[]>();
  const feesByTenant = new Map<string, Map<string, RenaveUfFeeConfig>>();

  const getList = <T>(m: Map<string, T[]>, k: string): T[] => {
    if (!m.has(k)) m.set(k, []);
    return m.get(k)!;
  };

  return {
    getOverview(tenantId: string, pilotUf: string, dealerCnaePrincipal: string | null, integratorProvider: string, ufConfigured = false): RenaveDealerOverview {
      const uf = pilotUf || 'PE';
      const feeMap = feesByTenant.get(tenantId);
      const ufFeeConfig = feeMap?.get(uf) ?? buildDefaultUfFeeConfig(uf);
      return computeOverviewFromCollections({
        pilotUf: uf,
        dealerCnaePrincipal,
        integratorProvider,
        ufConfigured,
        hasActiveCertA1: true,
        vehicles: getList(vehiclesByTenant, tenantId),
        people: getList(peopleByTenant, tenantId),
        operations: getList(opsByTenant, tenantId),
        ufFeeConfig,
      });
    },
    upsertPerson(tenantId: string, input: Parameters<typeof upsertDealerPersonPg>[3]): RenaveDealerPerson {
      const doc = (input.document || '').replace(/\D/g, '');
      if ((input.personType === 'PF' && doc.length !== 11) || (input.personType === 'PJ' && doc.length !== 14)) {
        throw new RenaveDealerError(422, 'Documento invalido: CPF deve ter 11 digitos e CNPJ 14 digitos.');
      }
      const list = getList(peopleByTenant, tenantId);
      const existing = list.find((p) => p.document === doc);
      if (existing) {
        existing.fullName = input.fullName.trim();
        existing.phone = input.phone?.trim() || null;
        existing.email = input.email?.trim() || null;
        return existing;
      }
      const rec: RenaveDealerPerson = {
        id: `rnp_${crypto.randomUUID().slice(0, 12)}`,
        personType: input.personType,
        document: doc,
        fullName: input.fullName.trim(),
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        city: input.city?.trim() || null,
        uf: input.uf?.trim().toUpperCase() || null,
        roleTags: input.roleTags?.length ? input.roleTags : ['COMPRADOR'],
        createdAt: new Date().toISOString(),
      };
      list.push(rec);
      return rec;
    },
    createVehicle(tenantId: string, input: Parameters<typeof createStockVehicleEvaluationPg>[3]): RenaveStockVehicle {
      const vin = normalizeVinChassi(input.vinChassi);
      const plate = (input.plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const renavam = (input.renavam || '').replace(/\D/g, '');
      if (plate.length !== 7) throw new RenaveDealerError(422, 'Placa invalida (informe 7 caracteres).');
      const now = new Date().toISOString();
      const rec: RenaveStockVehicle = {
        id: `rnv_${crypto.randomUUID().slice(0, 12)}`,
        vinChassi: vin,
        plate,
        renavam,
        brand: input.brand.trim(),
        model: input.model.trim(),
        version: input.version?.trim() || null,
        yearFab: Number(input.yearFab),
        yearModel: Number(input.yearModel),
        color: input.color?.trim() || 'Prata',
        odometerKm: Number(input.odometerKm ?? 0),
        crvNumber: input.crvNumber?.trim() || null,
        crvType: input.crvType ?? 'DIGITAL',
        crvSecurityCode: input.crvSecurityCode?.trim() || null,
        uf: (input.uf || 'PE').trim().toUpperCase(),
        stockState: 'EM_AVALIACAO',
        renaveAnnotation: null,
        aptitudeStatus: 'NAO_CONSULTADA',
        aptitudeNotes: null,
        aptitudeCheckedAt: null,
        entryTitle: null,
        sellerPersonId: null,
        buyerPersonId: null,
        purchaseValueCents: Number(input.purchaseValueCents ?? 0),
        prepCostCents: Number(input.prepCostCents ?? 0),
        saleValueCents: null,
        nfeEntryNumber: null,
        nfeEntryKey: null,
        nfeExitNumber: null,
        nfeExitKey: null,
        sellerSignedAt: null,
        atpvSignedAt: null,
        hasActiveGravame: false,
        hasOpenDebts: false,
        renaveStockCode: null,
        renaveEntryProtocol: null,
        renaveExitProtocol: null,
        newCrvIssuedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      getList(vehiclesByTenant, tenantId).unshift(rec);
      return rec;
    },
    runAptitude(tenantId: string, actorUserId: string, vehicleId: string, input: { hasOpenDebts?: boolean; hasActiveGravame?: boolean; notes?: string }) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      v.hasOpenDebts = Boolean(input.hasOpenDebts);
      v.hasActiveGravame = Boolean(input.hasActiveGravame);
      v.aptitudeStatus = v.hasOpenDebts ? 'BLOQUEADO_DEBITO' : v.hasActiveGravame ? 'BLOQUEADO_RESTRICAO' : 'APTO';
      v.aptitudeNotes = input.notes?.trim() || (v.aptitudeStatus === 'APTO' ? 'Aptidao limpa.' : 'Bloqueado por debito/restricao.');
      v.aptitudeCheckedAt = new Date().toISOString();
      if (v.aptitudeStatus === 'APTO' && v.stockState === 'EM_AVALIACAO') v.stockState = 'APTIDAO_CONSULTADA';
      const op: RenaveOperationRecord = {
        id: `rop_${crypto.randomUUID().slice(0, 12)}`,
        stockVehicleId: v.id,
        idempotencyKey: `apt_${v.id}_${Date.now()}`,
        operationType: 'CONSULTA_APTIDAO',
        legalTitle: null,
        providerId: 'SERPRO_HOMOLOG',
        status: v.aptitudeStatus === 'APTO' ? 'CONFIRMADA' : 'REJEITADA_COM_CRITICA',
        operationValueCents: 0,
        nfeNumber: null,
        nfeKey: null,
        protocolId: `APT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        httpStatus: v.aptitudeStatus === 'APTO' ? 200 : 422,
        errorMessageUser: v.aptitudeStatus === 'APTO' ? null : v.aptitudeNotes,
        traceLogId: null,
        operatorUserId: actorUserId,
        attempts: 1,
        occurredAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      getList(opsByTenant, tenantId).unshift(op);
      return { vehicle: v, operation: op };
    },
    submitEntry(tenantId: string, actorUserId: string, vehicleId: string, input: Parameters<typeof submitRenaveStockEntryPg>[4]) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      const isOwn = input.entryMode === 'VEICULO_PROPRIO';
      const legalTitle: RenaveLegalTitle = isOwn ? 'ENTRADA_VEICULO_PROPRIO' : 'COMPRA';
      const validatedKey = isOwn ? null : validateNfeAccessKey44(input.nfeEntryKey || '');
      if (!isOwn && (!input.sellerPersonId || !input.nfeEntryNumber?.trim())) {
        throw new RenaveDealerError(422, 'Compra de usado exige vendedor e numero da NF-e.');
      }
      if (v.aptitudeStatus !== 'APTO') {
        throw new RenaveDealerError(422, 'Realize Consulta de Aptidao limpa (APTO) antes da entrada.');
      }
      const protocol = `RENAVE-ENT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      v.stockState = 'EM_ESTOQUE';
      v.renaveAnnotation = 'VEICULO_EM_ESTOQUE';
      v.entryTitle = legalTitle;
      v.sellerPersonId = isOwn ? null : input.sellerPersonId ?? null;
      v.purchaseValueCents = Number(input.purchaseValueCents ?? 0);
      v.prepCostCents = Number(input.prepCostCents ?? 0);
      v.nfeEntryNumber = isOwn ? null : input.nfeEntryNumber?.trim() || null;
      v.nfeEntryKey = validatedKey;
      v.renaveStockCode = `EST-${v.uf}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      v.renaveEntryProtocol = protocol;
      v.updatedAt = new Date().toISOString();
      const op: RenaveOperationRecord = {
        id: `rop_${crypto.randomUUID().slice(0, 12)}`,
        stockVehicleId: v.id,
        idempotencyKey: input.idempotencyKey || `ent_${v.id}_${legalTitle}`,
        operationType: isOwn ? 'ENTRADA_PROPRIO' : 'ENTRADA_USADO',
        legalTitle,
        providerId: 'SERPRO_HOMOLOG',
        status: 'CONFIRMADA',
        operationValueCents: v.purchaseValueCents,
        nfeNumber: v.nfeEntryNumber,
        nfeKey: validatedKey,
        protocolId: protocol,
        httpStatus: 200,
        errorMessageUser: null,
        traceLogId: null,
        operatorUserId: actorUserId,
        attempts: 1,
        occurredAt: v.updatedAt,
        updatedAt: v.updatedAt,
      };
      getList(opsByTenant, tenantId).unshift(op);
      return { vehicle: v, operation: op };
    },
    submitSaleExit(tenantId: string, actorUserId: string, vehicleId: string, input: Parameters<typeof submitRenaveSaleExitPg>[4]) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      const validatedKey = validateNfeAccessKey44(input.nfeExitKey || '');
      if (v.stockState === 'ESTOQUE_VINCULADO') {
        throw new RenaveDealerError(422, 'Saida bloqueada: veiculo em ESTOQUE_VINCULADO.');
      }
      if (v.stockState !== 'EM_ESTOQUE') {
        throw new RenaveDealerError(422, `Veiculo precisa estar EM_ESTOQUE (atual: ${v.stockState}).`);
      }
      const crvNum = input.crvNumber?.trim() || v.crvNumber;
      const crvSec = input.crvSecurityCode?.trim() || v.crvSecurityCode;
      if (!crvNum || !crvSec) throw new RenaveDealerError(422, 'CRV e codigo de seguranca obrigatorios (Art. 18).');
      const protocol = `RENAVE-SAI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      v.stockState = 'VENDIDO_AGUARDANDO_CRV';
      v.buyerPersonId = input.buyerPersonId;
      v.saleValueCents = Number(input.saleValueCents);
      v.nfeExitNumber = input.nfeExitNumber.trim();
      v.nfeExitKey = validatedKey;
      v.crvNumber = crvNum;
      v.crvSecurityCode = crvSec;
      v.renaveExitProtocol = protocol;
      v.updatedAt = new Date().toISOString();
      const op: RenaveOperationRecord = {
        id: `rop_${crypto.randomUUID().slice(0, 12)}`,
        stockVehicleId: v.id,
        idempotencyKey: input.idempotencyKey || `sai_${v.id}_${Date.now()}`,
        operationType: 'SAIDA_VENDA',
        legalTitle: 'VENDA',
        providerId: 'SERPRO_HOMOLOG',
        status: 'CONFIRMADA',
        operationValueCents: v.saleValueCents,
        nfeNumber: v.nfeExitNumber,
        nfeKey: validatedKey,
        protocolId: protocol,
        httpStatus: 200,
        errorMessageUser: null,
        traceLogId: null,
        operatorUserId: actorUserId,
        attempts: 1,
        occurredAt: v.updatedAt,
        updatedAt: v.updatedAt,
      };
      getList(opsByTenant, tenantId).unshift(op);
      return { vehicle: v, operation: op };
    },
    confirmCrv(tenantId: string, vehicleId: string) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v || v.stockState !== 'VENDIDO_AGUARDANDO_CRV') {
        throw new RenaveDealerError(422, 'Somente veiculos em VENDIDO_AGUARDANDO_CRV podem confirmar novo CRV.');
      }
      v.stockState = 'BAIXADO_CRV_EMITIDO';
      v.renaveAnnotation = null;
      v.newCrvIssuedAt = new Date().toISOString();
      v.updatedAt = v.newCrvIssuedAt;
      return v;
    },
    flagLinked(tenantId: string, vehicleId: string, reason: string) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v || v.stockState !== 'EM_ESTOQUE') {
        throw new RenaveDealerError(422, 'Somente veiculos EM_ESTOQUE podem virar ESTOQUE_VINCULADO.');
      }
      v.stockState = 'ESTOQUE_VINCULADO';
      v.renaveAnnotation = 'VEICULO_EM_ESTOQUE_VINCULADO';
      v.hasOpenDebts = true;
      v.aptitudeNotes = reason;
      v.updatedAt = new Date().toISOString();
      return v;
    },
    upsertUfFees(tenantId: string, cfg: RenaveUfFeeConfig) {
      if (!feesByTenant.has(tenantId)) feesByTenant.set(tenantId, new Map());
      feesByTenant.get(tenantId)!.set(cfg.uf.toUpperCase(), { ...cfg, uf: cfg.uf.toUpperCase() });
      return cfg;
    },
  };
}
