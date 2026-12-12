import crypto from 'node:crypto';
import { BRL_MAX_CENTS } from '../../../../packages/shared-domain/src/brl-money.ts';
import { resolveGarageDate } from '../../../../packages/shared-domain/src/garage-indicators.ts';
import { isValidCnpj, isValidCpf, normalizeCnpjAlfanumerico } from '../../../../packages/shared-domain/src/value-objects/br-validators.ts';
import { UF_CAPABILITIES_2026 } from '../../../../packages/shared-domain/src/uf-capabilities.ts';
import { checkOptionalReason, checkReason, reasonContainsPersonalDocument } from '../../../../packages/shared-domain/src/personal-data.ts';
import {
  cancellationsByOperation,
  effectiveOperations,
  GARAGE_CANCEL_NOTICE,
} from '../../../../packages/shared-domain/src/garage-operations.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { getCompanySettingsPg } from './company-settings-pg.ts';
import { withTenantContext, type PgClientLike, type PgPoolLike } from './tenant-schema.ts';
import {
  findGarageSaleKeyDocumentTx,
  garageDirectionConflictWarning,
  garageEntryWarnings,
  recordGarageDocumentTx,
  unlinkGarageDocumentsTx,
  type GarageDocumentLinkResult,
} from './fiscal-garage-adapter.ts';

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
  /** Datas do painel (011/D-30): sempre com origem; nulo = sem dado. */
  stockEntryAt: string | null;
  stockEntryAtSource: RenaveDateSource | null;
  readyForSaleAt: string | null;
  readyForSaleAtSource: RenaveDateSource | null;
  soldAt: string | null;
  soldAtSource: RenaveDateSource | null;
  listedPriceCents: number | null;
  aptitudeSource: string | null;
  aptitudeDeclaredBy: string | null;
  aptitudeDeclaredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type RenaveDateSource = 'DERIVADA' | 'INFORMADA' | 'NOTA_FISCAL';

export interface RenaveListedPriceChange {
  id: string;
  stockVehicleId: string;
  previousPriceCents: number | null;
  newPriceCents: number;
  reason: string;
  changedByUserId: string;
  changedAt: string;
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
  /** So em CANCELAMENTO: a operacao cancelada (016). */
  cancelsOperationId?: string | null;
  /** Retrato do veiculo no momento da operacao (016, gravado pelo gatilho; no modo memoria, gravado aqui). */
  vehicleSnapshot?: RenaveVehicleSnapshot | null;
  /** So no overview: id do cancelamento que cancelou esta operacao. */
  cancelledByOperationId?: string | null;
}

export interface RenaveVehicleSnapshot {
  vinChassi: string;
  plate: string;
  brand: string;
  model: string;
}

/** `NOT EXISTS` de cancelamento confirmado apontando para a operacao de alias `alias`. */
export function notCancelledSql(alias: string): string {
  return `NOT EXISTS (SELECT 1 FROM frotas.renave_operations_queue cnc WHERE cnc.empresa_id = ${alias}.empresa_id AND cnc.cancels_operation_id = ${alias}.id AND cnc.operation_type = 'CANCELAMENTO' AND cnc.status = 'CONFIRMADA')`;
}

/**
 * Regra unica de operacao efetiva (adendo 01 §3), espelho SQL de `isEffectiveOperation`. Todo leitor da fila usa este
 * fragmento, salvo a lista de excecoes conferida pelo teste `fase59-h3-sql`.
 */
export function effectiveOpSql(alias: string): string {
  return `${alias}.status = 'CONFIRMADA' AND ${alias}.operation_type <> 'CANCELAMENTO' AND ${notCancelledSql(alias)}`;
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
  /** Nulo quando a loja ainda nao configurou a UF (nenhum valor de reserva). */
  pilotUf: string | null;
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
  operations: RenaveOperationRecord[];
  divergences: RenaveReconciliationDivergence[];
  ufFeeConfig: RenaveUfFeeConfig | null;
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
  // pesos 2..9 ciclicos, do ultimo digito para o primeiro
  let sum = 0;
  for (let i = first43Digits.length - 1; i >= 0; i--) {
    const weight = 2 + ((first43Digits.length - 1 - i) % 8);
    sum += Number(first43Digits[i]) * weight;
  }
  const mod = sum % 11;
  return mod < 2 ? 0 : 11 - mod;
}

export function validateNfeAccessKey44(rawKey: string): string {
  const digits = (rawKey || '').replace(/\D/g, '');
  if (digits.length !== 44) {
    throw new RenaveDealerError(
      422,
      `Chave de acesso da NF-e deve conter exatamente 44 dígitos numéricos (recebido: ${digits.length}).`,
    );
  }
  const model = digits.slice(20, 22);
  if (model !== '55') {
    throw new RenaveDealerError(
      422,
      `Chave informada não corresponde a NF-e modelo 55 (modelo encontrado: ${model}).`,
    );
  }
  const expectedDv = computeNfeCheckDigit(digits.slice(0, 43));
  const actualDv = Number(digits[43]);
  if (expectedDv !== actualDv) {
    throw new RenaveDealerError(
      422,
      `Dígito verificador da chave NF-e inválido (esperado ${expectedDv}, recebido ${actualDv}).`,
    );
  }
  return digits;
}

/**
 * Formato e tamanho antes do banco: texto que nao e texto ou nao cabe na coluna responde 422, nunca 500.
 * Ausente e nulo passam (quem exige o campo confere depois).
 */
function checkText(value: unknown, label: string, max?: number): void {
  if (value === undefined || value === null) return;
  if (typeof value !== 'string' || value.includes('\u0000')) throw new RenaveDealerError(422, `${label}: texto inválido.`);
  if (max && value.trim().length > max) throw new RenaveDealerError(422, `${label}: no máximo ${max} caracteres.`);
}

const UF_MESSAGE = 'UF inválida: informe a sigla de um estado brasileiro.';
function checkUf(value: unknown): void {
  checkText(value, 'UF');
  const uf = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (uf && !Object.prototype.hasOwnProperty.call(UF_CAPABILITIES_2026, uf)) throw new RenaveDealerError(422, UF_MESSAGE);
}

/** Pessoa: telefone VARCHAR(24), UF existente, papeis em lista (colunas da 009). */
function validatePersonText(input: Partial<RenavePersonInput> | null | undefined): void {
  checkText(input?.document, 'CPF / CNPJ');
  checkText(input?.fullName, 'Nome / razão social');
  checkText(input?.phone, 'Telefone', 24);
  if (input?.phone && !/^[0-9()+\-.\/\s]*$/.test(input.phone)) {
    throw new RenaveDealerError(422, 'Telefone: use só números, espaços e ( ) + - . /');
  }
  checkText(input?.email, 'E-mail');
  checkText(input?.city, 'Cidade');
  checkUf(input?.uf);
  const roles: unknown = input?.roleTags;
  if (roles !== undefined && roles !== null && (!Array.isArray(roles) || roles.some((r) => typeof r !== 'string' || !r.trim() || r.includes('\u0000')))) {
    throw new RenaveDealerError(422, 'Papéis da pessoa: envie uma lista de textos.');
  }
}

/** Veiculo: CRV e codigo VARCHAR(32), tipo do CRV DIGITAL ou PAPEL; os demais so precisam ser texto. */
function validateVehicleText(input: RenaveVehiclePatch & { crvType?: unknown }): void {
  checkText(input.vinChassi, 'Chassi (VIN)');
  checkText(input.plate, 'Placa');
  checkText(input.renavam, 'RENAVAM');
  checkText(input.brand, 'Marca');
  checkText(input.model, 'Modelo');
  checkText(input.version, 'Versão');
  checkText(input.color, 'Cor');
  checkText(input.crvNumber, 'Número do CRV', 32);
  checkText(input.crvSecurityCode, 'Código de segurança do CRV', 32);
  if (input.crvType !== undefined && input.crvType !== null && input.crvType !== 'DIGITAL' && input.crvType !== 'PAPEL') {
    throw new RenaveDealerError(422, 'Tipo do CRV inválido (DIGITAL ou PAPEL).');
  }
}

function validateNewVehicleText(input: RenaveVehiclePatch & { crvType?: unknown }): void {
  validateVehicleText(input);
  if (!String(input.brand ?? '').trim()) throw new RenaveDealerError(422, 'Informe a marca.');
  if (!String(input.model ?? '').trim()) throw new RenaveDealerError(422, 'Informe o modelo.');
}

export function normalizeVinChassi(raw: string): string {
  const clean = (raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 17 || /[IOQ]/.test(clean)) {
    throw new RenaveDealerError(
      422,
      'Chassi (VIN) inválido: informe exatamente 17 caracteres alfanuméricos (sem letras I, O ou Q).',
    );
  }
  return clean;
}

export function buildDefaultUfFeeConfig(uf: string): RenaveUfFeeConfig {
  return {
    uf,
    serproOpFeeCents: null,
    integratorFeeCents: null,
    detranTransferFeeCents: null,
    requiresLocalInspection: false,
    localNotes: `Confirmar procedimentos complementares e taxas vigentes no DETRAN-${uf} e na Loja SERPRO.`,
    sourceReference: 'A confirmar na Loja SERPRO / DETRAN estadual (Res. CONTRAN 1.026/2026)',
    verifiedAt: null,
  };
}

/** Veiculo na resposta da API: o codigo de seguranca do CRV nunca sai do servidor (D-69); so se ja foi informado. */
export type RenaveStockVehiclePublic = Omit<RenaveStockVehicle, 'crvSecurityCode'> & { crvSecurityCodeInformed: boolean };

export function toPublicVehicle(v: RenaveStockVehicle): RenaveStockVehiclePublic {
  const { crvSecurityCode, ...rest } = v;
  return { ...rest, crvSecurityCodeInformed: Boolean(crvSecurityCode) };
}

/** Dinheiro (centavos) que chega do cliente: so inteiro seguro, nunca texto (N1 do v6). */
function isCentsNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v);
}

export function validateSaleValueCents(value: unknown): number {
  if (!isCentsNumber(value) || value <= 0 || value > BRL_MAX_CENTS) {
    throw new RenaveDealerError(422, 'Informe o valor da venda em centavos (número inteiro maior que zero).');
  }
  return value;
}

/**
 * Compra e preparo da entrada/cadastro. Ausente = 0 = "sem dado" (como o painel ja trata); 0 explicito na compra e recusado.
 * Compra > 0 (se vier); preparo >= 0 (se vier); ambos inteiros seguros e dentro do teto.
 */
export function validateCostCents(input: { purchaseValueCents?: unknown; prepCostCents?: unknown }): {
  purchaseValueCents: number;
  prepCostCents: number;
} {
  let purchase = 0;
  if (input.purchaseValueCents !== undefined && input.purchaseValueCents !== null) {
    const v = input.purchaseValueCents;
    if (!isCentsNumber(v) || v <= 0 || v > BRL_MAX_CENTS) {
      throw new RenaveDealerError(
        422,
        'Valor de compra inválido: informe centavos inteiros maiores que zero ou deixe em branco (sem dado).',
      );
    }
    purchase = v;
  }
  let prep = 0;
  if (input.prepCostCents !== undefined && input.prepCostCents !== null) {
    const v = input.prepCostCents;
    if (!isCentsNumber(v) || v < 0 || v > BRL_MAX_CENTS) {
      throw new RenaveDealerError(422, 'Valor de preparação inválido: informe centavos inteiros (zero ou mais).');
    }
    prep = v;
  }
  return { purchaseValueCents: purchase, prepCostCents: prep };
}

/**
 * D-82 (H2): entrada nova exige o valor de compra, inteiro maior que zero (arts. 15, V e 16, IV: o registro pede valor).
 * 0 continua "sem dado" so em registro antigo e na importacao; a entrada pela tela e pela API nao aceita mais.
 */
export function validateEntryCosts(input: { entryMode?: unknown; purchaseValueCents?: unknown; prepCostCents?: unknown }): {
  purchaseValueCents: number;
  prepCostCents: number;
} {
  if (input.purchaseValueCents === undefined || input.purchaseValueCents === null) {
    throw new RenaveDealerError(
      422,
      input.entryMode === 'VEICULO_PROPRIO'
        ? 'Informe o valor do veículo declarado pela loja (art. 16, IV), em centavos maior que zero.'
        : 'Informe o valor da compra (art. 15, V), em centavos maior que zero.',
    );
  }
  return validateCostCents(input);
}

/** O cadastro em avaliacao nao tem custo: ele nasce na entrada (H2 do v6). */
export function refuseCostsOnVehicleCreate(input: { purchaseValueCents?: unknown; prepCostCents?: unknown }): void {
  if (input.purchaseValueCents !== undefined || input.prepCostCents !== undefined) {
    throw new RenaveDealerError(422, 'O custo é informado na entrada do veículo, não no cadastro.');
  }
}

/** Prefixos das chaves geradas pelo servidor: chave de cliente nao pode comecar com eles (achado 17 da auditoria). */
const RESERVED_KEY_PREFIXES = ['cnc_', 'ent_', 'sai_', 'apt_', 'est_'] as const;

export function checkClientIdempotencyKey(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string' || raw.trim() === '' || raw.length > 200) {
    throw new RenaveDealerError(422, 'Chave da operação inválida (texto de até 200 caracteres).');
  }
  const key = raw.trim();
  if (RESERVED_KEY_PREFIXES.some((p) => key.toLowerCase().startsWith(p))) {
    throw new RenaveDealerError(422, 'Chave da operação inválida: os prefixos cnc_, ent_, sai_, apt_ e est_ são reservados ao sistema.');
  }
  return key;
}

/**
 * D-66r: venda abaixo do custo. Custo = compra + preparo GRAVADOS (lidos da linha travada, nunca do corpo da requisicao).
 * Compra 0 = custo desconhecido: exige o mesmo motivo. So gerente ou dono aprovam; o motivo nao carrega documento.
 */
export interface SaleCostApproval { costCents: number; costKnown: boolean; reason: string }

export function assessSaleCost(
  vehicle: { purchaseValueCents: number; prepCostCents: number },
  saleValueCents: number,
  opts: { actorRole?: string | null; belowCostReason?: unknown },
): SaleCostApproval | null {
  const costKnown = vehicle.purchaseValueCents > 0;
  const costCents = vehicle.purchaseValueCents + vehicle.prepCostCents;
  if (costKnown && saleValueCents >= costCents) return null;
  const why = costKnown ? 'Venda abaixo do custo' : 'Venda com custo de compra desconhecido';
  if (opts.actorRole !== 'FLEET_MANAGER' && opts.actorRole !== 'ADMIN') {
    throw new RenaveDealerError(
      403,
      costKnown
        ? 'Venda abaixo do custo: peça ao gerente da loja. Só gerente ou dono aprovam, com motivo.'
        : 'O custo de compra deste veículo não foi informado: peça ao gerente da loja. Só gerente ou dono aprovam a venda, com motivo.',
    );
  }
  const chk = checkReason(opts.belowCostReason, why);
  if (!chk.ok) throw new RenaveDealerError(422, chk.error);
  return { costCents, costKnown, reason: chk.reason };
}

/** Taxa por UF: coluna INTEGER no banco, entao ate 2.147.483.647 centavos; nulo = nao informada. */
const MAX_UF_FEE_CENTS = 2_147_483_647;

export function validateUfFeeCents(value: unknown, label: string): number | null {
  if (value === undefined || value === null) return null;
  if (!isCentsNumber(value) || value < 0 || value > MAX_UF_FEE_CENTS) {
    throw new RenaveDealerError(422, `${label}: informe centavos inteiros entre 0 e ${MAX_UF_FEE_CENTS} ou deixe em branco.`);
  }
  return value;
}

export function validateUfFeeInput(input: RenaveUfFeeConfig): RenaveUfFeeConfig {
  const uf = typeof input?.uf === 'string' ? input.uf.trim().toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(uf)) throw new RenaveDealerError(422, 'Informe a UF das taxas (2 letras).');
  return {
    ...input,
    uf,
    serproOpFeeCents: validateUfFeeCents(input.serproOpFeeCents, 'Taxa operacional SERPRO'),
    integratorFeeCents: validateUfFeeCents(input.integratorFeeCents, 'Tarifa da integradora'),
    detranTransferFeeCents: validateUfFeeCents(input.detranTransferFeeCents, 'Taxa de transferência DETRAN'),
  };
}

/** Ano, cor, km e UF do veiculo: obrigatorios, sem valor de reserva (H1 do v6, itens 2 e 3). */
export function validateVehicleSpecs(input: {
  yearFab?: unknown;
  yearModel?: unknown;
  color?: unknown;
  odometerKm?: unknown;
  uf?: unknown;
}): { yearFab: number; yearModel: number; color: string; odometerKm: number; uf: string } {
  const year = (v: unknown, label: string): number => {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1950 || v > 2100) {
      throw new RenaveDealerError(422, `${label}: informe um ano inteiro entre 1950 e 2100.`);
    }
    return v;
  };
  const yearFab = year(input.yearFab, 'Ano de fabricação');
  const yearModel = year(input.yearModel, 'Ano do modelo');
  const color = typeof input.color === 'string' ? input.color.trim() : '';
  if (!color) throw new RenaveDealerError(422, 'Informe a cor do veículo (conforme o documento).');
  const km = input.odometerKm;
  if (typeof km !== 'number' || !Number.isInteger(km) || km < 0 || km > 9_999_999) {
    throw new RenaveDealerError(422, 'Informe a quilometragem do painel (inteiro maior ou igual a zero).');
  }
  const uf = typeof input.uf === 'string' ? input.uf.trim().toUpperCase() : '';
  if (!uf) throw new RenaveDealerError(422, 'Informe a UF do veículo.');
  checkUf(uf);
  return { yearFab, yearModel, color, odometerKm: km, uf };
}

const LEGACY_DOCUMENT_WARNING = 'Documento com dígito verificador inválido: corrija na ficha.';

/**
 * Documento da pessoa: PF so digitos (CPF), PJ alfanumerico (CNPJ). Formato errado = 422.
 * Digito verificador invalido: 422 para documento novo; se o documento ja existe na empresa (legado), segue com aviso.
 */
export function checkPersonDocument(personType: 'PF' | 'PJ', raw: string): { doc: string; dvOk: boolean } {
  if (personType === 'PF') {
    const doc = String(raw ?? '').replace(/\D/g, '');
    if (doc.length !== 11) throw new RenaveDealerError(422, 'Documento inválido: CPF deve ter 11 dígitos e CNPJ 14 caracteres.');
    return { doc, dvOk: isValidCpf(doc) };
  }
  const doc = normalizeCnpjAlfanumerico(raw);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) {
    throw new RenaveDealerError(422, 'Documento inválido: CPF deve ter 11 dígitos e CNPJ 14 caracteres.');
  }
  return { doc, dvOk: isValidCnpj(doc) };
}

export function personDvRefusal(personType: 'PF' | 'PJ'): RenaveDealerError {
  return new RenaveDealerError(422, `${personType === 'PJ' ? 'CNPJ' : 'CPF'} inválido: confira os dígitos.`);
}

export { LEGACY_DOCUMENT_WARNING };

/**
 * Data informada pelo usuario: AAAA-MM-DD (dia civil em America/Sao_Paulo, UTC-3, conferido de volta)
 * ou ISO COM offset obrigatorio (Z ou +-hh:mm). Futuro e recusado.
 */
export function parseInformedInstant(raw: unknown, label: string, nowMs = Date.now()): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new RenaveDealerError(422, `${label}: informe uma data válida (AAAA-MM-DD ou ISO com fuso).`);
  }
  const t = parseStrictInstant(raw);
  if (t === null) {
    throw new RenaveDealerError(422, `${label}: data inválida (use AAAA-MM-DD ou ISO com fuso, ex.: 2026-05-01T10:00:00Z).`);
  }
  if (t > nowMs) throw new RenaveDealerError(422, `${label}: a data informada está no futuro.`);
  return new Date(t).toISOString();
}

/** Ano da data fora de 1990..2100 e recusado (ano 0000 quebrava o formatador de meses e o laco da serie). */
export function isPlausibleYearText(text: string): boolean {
  const y = Number(text.slice(0, 4));
  return Number.isInteger(y) && y >= 1990 && y <= 2100;
}

/** Aceita so AAAA-MM-DD (dia conferido) ou ISO com offset obrigatorio; devolve epoch ms ou null. */
export function parseStrictInstant(raw: string): number | null {
  const text = raw.trim();
  if (!isPlausibleYearText(text)) return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (day) {
    const t = Date.parse(`${text}T00:00:00-03:00`);
    if (!Number.isFinite(t)) return null;
    // confere de volta: o dia lido em Sao Paulo == o dia digitado (recusa 2026-02-30)
    const back = new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
    return back === text ? t : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(text)) return null;
  const t = Date.parse(text);
  // o teto de ano vale tambem para o INSTANTE resultante (um offset -23:59 empurra 2100-12-31T23:00 para 2101)
  return Number.isFinite(t) && isPlausibleYearText(new Date(t).toISOString()) ? t : null;
}

export function validateAptitudeInput(
  input: { hasOpenDebts?: unknown; hasActiveGravame?: unknown; notes?: unknown; aptitudeSource?: unknown } | null | undefined,
): { source: string; hasDebts: boolean; hasGravame: boolean; notes: string | null } {
  const source = typeof input?.aptitudeSource === 'string' ? input.aptitudeSource.trim() : '';
  if (source.length < 3) {
    throw new RenaveDealerError(
      422,
      'Informe a origem da informação de aptidão (declaração do operador, documento apresentado, vistoria da loja ou outra). Não existe aptidão por padrão.',
    );
  }
  for (const k of ['hasOpenDebts', 'hasActiveGravame'] as const) {
    if (typeof input?.[k] !== 'boolean') {
      throw new RenaveDealerError(422, `Campo ${k} é obrigatório e deve ser verdadeiro ou falso (declare a situação; não existe padrão).`);
    }
  }
  return {
    source: source.slice(0, 200),
    hasDebts: input?.hasOpenDebts === true,
    hasGravame: input?.hasActiveGravame === true,
    notes: typeof input?.notes === 'string' && input.notes.trim() ? input.notes.trim() : null,
  };
}

export function validateListedPriceInput(input: { priceCents?: unknown; reason?: unknown } | null | undefined): {
  priceCents: number;
  reason: string;
} {
  const price = input?.priceCents;
  if (typeof price !== 'number' || !Number.isSafeInteger(price) || price < 0) {
    throw new RenaveDealerError(422, 'Informe o preço anunciado em centavos (inteiro maior ou igual a zero).');
  }
  const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < 3) throw new RenaveDealerError(422, 'Informe o motivo da definição/remarcação do preço anunciado.');
  // achado 10: motivo vai para a trilha de auditoria (nao se apaga), entao nao carrega CPF/CNPJ
  const checked = checkOptionalReason(reason, 'Preço anunciado');
  if (!checked.ok) throw new RenaveDealerError(422, checked.error);
  return { priceCents: price, reason: reason.slice(0, 500) };
}

const VEHICLE_LEFT_YARD_STATES: readonly string[] = [
  'VENDIDO_AGUARDANDO_CRV',
  'BAIXADO_CRV_EMITIDO',
  'DEVOLVIDO_PROPRIETARIO',
];

/**
 * Novo ciclo de estoque (decisao de dominio): uma ENTRADA em veiculo cujo ciclo anterior ja teve venda
 * (sold_at preenchido ou estado pos-venda/baixado) abre um ciclo novo. Entrada, pronto-para-venda e venda
 * do ciclo anterior contam como `current = null` na precedencia de datas (o Livro RENAVE guarda o historico).
 */
export function startsNewStockCycle(v: { soldAt: string | null; stockState: string }): boolean {
  return v.soldAt !== null || VEHICLE_LEFT_YARD_STATES.includes(v.stockState);
}

const STATE_CHANGED_MESSAGE = 'O veículo mudou de estado durante a operação. Atualize a tela e tente novamente.';
const ALREADY_IN_YARD_MESSAGE = 'Entrada recusada: o veículo já está em estoque (entrada dupla). Registre a venda antes de uma nova entrada.';
const LINKED_IN_YARD_MESSAGE = 'Entrada recusada: o veículo está no pátio com estoque vinculado. Resolva o vínculo antes de uma nova entrada.';
const IDEMPOTENCY_OTHER_VEHICLE_MESSAGE = 'Esta chave de idempotência já foi usada em outro veículo.';
const IDEMPOTENCY_CANCELLED_MESSAGE = 'Esta chave de idempotência é de uma operação já cancelada. Envie a operação de novo.';
export const SALE_KEY_IN_USE_MESSAGE = 'A chave desta NF-e de saída já está ligada a outra venda ou a outro veículo. Confira a nota.';
export const SALE_KEY_ISSUER_MESSAGE = 'O emitente da chave da NF-e de saída não é um CNPJ desta loja. Confira a nota.';

/** Emitente da chave (posicoes 7 a 20) precisa ser um CNPJ da loja. Sem nenhum CNPJ cadastrado nao ha o que conferir. */
function checkSaleKeyIssuer(key: string, storeDocuments: readonly string[] | undefined): void {
  if (storeDocuments?.length && !storeDocuments.includes(key.slice(6, 20))) throw new RenaveDealerError(422, SALE_KEY_ISSUER_MESSAGE);
}
const REPURCHASE_REFUSED_MESSAGE = 'A recompra deste chassi chega na próxima versão. Fale com o suporte.';
const entryRefusalMessage = (state: string) => (state === 'ESTOQUE_VINCULADO' ? LINKED_IN_YARD_MESSAGE : ALREADY_IN_YARD_MESSAGE);

export function buildReconciliationDivergences(
  vehicles: Array<
    Pick<RenaveStockVehicle, 'id' | 'plate' | 'vinChassi' | 'stockState' | 'entryTitle' | 'nfeEntryKey' | 'nfeExitKey' | 'aptitudeStatus'>
  >,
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
        message: 'Veículo com restrição ou débito superveniente (anotação "veículo em estoque vinculado"). Regularizar antes da venda.',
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
        message: 'Compra de usado em estoque sem chave NF-e de entrada vinculada (art. 5º, VI: NF-e correspondente ao registro).',
      });
    }
    if (v.stockState === 'VENDIDO_AGUARDANDO_CRV' && !v.nfeExitKey) {
      out.push({
        stockVehicleId: v.id,
        plate: v.plate,
        vinChassi: v.vinChassi,
        severity: 'CRITICAL',
        code: 'NFE_SAIDA_AUSENTE',
        message: 'Venda registrada sem chave NF-e de saída vinculada (Art. 18).',
      });
    }
    if (v.stockState === 'EM_AVALIACAO' && v.aptitudeStatus === 'NAO_CONSULTADA') {
      out.push({
        stockVehicleId: v.id,
        plate: v.plate,
        vinChassi: v.vinChassi,
        severity: 'WARNING',
        code: 'APTIDAO_PENDENTE',
        message: 'Veículo em avaliação sem consulta de aptidão (Art. 11 par. 2o).',
      });
    }
  }
  return out;
}

/**
 * Fila que limpa (H1, item 14): aptidao rejeitada deixa de contar como pendente quando ha declaracao posterior
 * do mesmo veiculo ou quando ele ja saiu da avaliacao. Operacao PENDENTE e qualquer outra critica seguem contando.
 */
export function livePendingOperations<
  T extends { stockVehicleId: string; operationType: string; status: string; occurredAt: string },
>(operations: T[], vehicles: Array<{ id: string; stockState: string }>): T[] {
  const stateById = new Map(vehicles.map((v) => [v.id, v.stockState] as [string, string]));
  const cancelled = cancellationsByOperation(operations as unknown as RenaveOperationRecord[]);
  return operations.filter((o) => {
    if (o.status !== 'PENDENTE' && o.status !== 'REJEITADA_COM_CRITICA') return false;
    if (cancelled.has((o as { id?: string }).id ?? '')) return false;
    if (o.operationType !== 'CONSULTA_APTIDAO' || o.status !== 'REJEITADA_COM_CRITICA') return true;
    const later = operations.some(
      (x) => x.operationType === 'CONSULTA_APTIDAO' && x.stockVehicleId === o.stockVehicleId && x.occurredAt > o.occurredAt,
    );
    if (later) return false;
    const state = stateById.get(o.stockVehicleId);
    return state === undefined || state === 'EM_AVALIACAO' || state === 'APTIDAO_CONSULTADA';
  });
}

function computeOverviewFromCollections(params: {
  pilotUf: string | null;
  /** true so quando a empresa configurou a UF da loja. */
  ufConfigured?: boolean;
  dealerCnaePrincipal: string | null;
  integratorProvider: string;
  hasActiveCertA1: boolean;
  vehicles: RenaveStockVehicle[];
  operations: RenaveOperationRecord[];
  ufFeeConfig: RenaveUfFeeConfig | null;
}): RenaveDealerOverview {
  const { vehicles, operations, ufFeeConfig } = params;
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
  const operacoesPendentesOuCritica = livePendingOperations(operations, vehicles).length;
  const cancelled = cancellationsByOperation(operations);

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
        label: 'CNAE Principal compatível (Res. 1.026/2026)',
        ok: cnaeOk,
        detail: cnaeOk
          ? `CNAE ${params.dealerCnaePrincipal} configurado (atividade principal)`
          : 'Configure o CNAE principal da loja (ex.: 4511-1/02) em Configurações.',
      },
      {
        id: 'cert-a1',
        label: 'Certificado digital e-CNPJ ICP-Brasil válido (arts. 10 e 30)',
        ok: params.hasActiveCertA1,
        detail: params.hasActiveCertA1
          ? 'Certificado ativo no cofre de certificados'
          : 'Envie o arquivo .pfx/.p12 válido no cofre de certificados.',
      },
      {
        id: 'uf-renave',
        label: params.pilotUf ? `UF da loja (${params.pilotUf}) — Regras & Taxas` : 'UF da loja — Regras & Taxas',
        ok: Boolean(params.ufConfigured),
        detail: params.ufConfigured
          ? `UF ${params.pilotUf} configurada (${ufFeeConfig?.verifiedAt ? `conferida em ${ufFeeConfig.verifiedAt}` : 'confirmar taxas na Loja SERPRO / DETRAN'})`
          : 'UF da loja não configurada: configure em Configurações.',
      },
      {
        id: 'integrator',
        label: 'Integradora RENAVE Autorizada (Caminho A)',
        ok: Boolean(params.integratorProvider) && params.integratorProvider !== 'SERPRO_HOMOLOG',
        detail:
          params.integratorProvider === 'SERPRO_HOMOLOG'
            ? 'Homologação simulada (SERPRO_HOMOLOG): nenhuma integradora autorizada em produção.'
            : `Provedor ativo: ${params.integratorProvider} (porta agnostica RenavePartnerPort)`,
      },
    ],
    vehicles,
    // nada some da lista: a original cancelada vai marcada com o id do cancelamento
    operations: operations.map((o) => ({ ...o, cancelledByOperationId: cancelled.get(o.id)?.id ?? null })),
    divergences,
    ufFeeConfig,
  };
}

export function mapPersonRow(r: Record<string, unknown>): RenaveDealerPerson {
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

export function mapVehicleRow(r: Record<string, unknown>): RenaveStockVehicle {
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
    stockEntryAt: r.stock_entry_at ? new Date(String(r.stock_entry_at)).toISOString() : null,
    stockEntryAtSource: r.stock_entry_at_source ? (r.stock_entry_at_source as RenaveDateSource) : null,
    readyForSaleAt: r.ready_for_sale_at ? new Date(String(r.ready_for_sale_at)).toISOString() : null,
    readyForSaleAtSource: r.ready_for_sale_at_source ? (r.ready_for_sale_at_source as RenaveDateSource) : null,
    soldAt: r.sold_at ? new Date(String(r.sold_at)).toISOString() : null,
    soldAtSource: r.sold_at_source ? (r.sold_at_source as RenaveDateSource) : null,
    listedPriceCents:
      r.listed_price_cents !== null && r.listed_price_cents !== undefined ? Number(r.listed_price_cents) : null,
    aptitudeSource: r.aptitude_source ? String(r.aptitude_source) : null,
    aptitudeDeclaredBy: r.aptitude_declared_by ? String(r.aptitude_declared_by) : null,
    aptitudeDeclaredAt: r.aptitude_declared_at ? new Date(String(r.aptitude_declared_at)).toISOString() : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export function mapOperationRow(r: Record<string, unknown>): RenaveOperationRecord {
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
    cancelsOperationId: r.cancels_operation_id ? String(r.cancels_operation_id) : null,
    vehicleSnapshot: r.vehicle_vin_snapshot
      ? {
          vinChassi: String(r.vehicle_vin_snapshot),
          plate: String(r.vehicle_plate_snapshot),
          brand: String(r.vehicle_brand_snapshot),
          model: String(r.vehicle_model_snapshot),
        }
      : null,
  };
}

export async function getRenaveDealerOverviewPg(
  appPool: PgPoolLike,
  empresaId: number,
): Promise<RenaveDealerOverview> {
  const settings = await getCompanySettingsPg(appPool, empresaId);
  const pilotUf = settings.dealerUf || null;

  return withTenantContext(appPool, empresaId, async (client) => {
    const [vehRes, opsRes, feeRes, certRes] = await Promise.all([
      client.query(`SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 ORDER BY updated_at DESC`, [empresaId]),
      client.query(`SELECT * FROM frotas.renave_operations_queue WHERE empresa_id = $1 ORDER BY occurred_at DESC LIMIT 100`, [empresaId]),
      pilotUf
        ? client.query(`SELECT * FROM frotas.renave_uf_fee_configs WHERE empresa_id = $1 AND uf = $2 LIMIT 1`, [empresaId, pilotUf])
        : Promise.resolve({ rows: [] as unknown[] }),
      client.query(`SELECT count(*)::int AS active_cnt FROM frotas.certificates_a1 WHERE empresa_id = $1 AND status = 'ACTIVE' AND valid_to > NOW()`, [empresaId]),
    ]);

    const feeRow = feeRes.rows[0] as Record<string, unknown> | undefined;
    const ufFeeConfig: RenaveUfFeeConfig | null = feeRow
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
      : pilotUf
        ? buildDefaultUfFeeConfig(pilotUf)
        : null;

    return computeOverviewFromCollections({
      pilotUf,
      ufConfigured: Boolean(settings.dealerUf),
      dealerCnaePrincipal: settings.dealerCnaePrincipal,
      integratorProvider: settings.renaveIntegratorProvider,
      hasActiveCertA1: Number((certRes.rows[0] as { active_cnt?: number })?.active_cnt ?? 0) > 0,
      vehicles: vehRes.rows.map((r) => mapVehicleRow(r as Record<string, unknown>)),
      operations: opsRes.rows.map((r) => mapOperationRow(r as Record<string, unknown>)),
      ufFeeConfig,
    });
  });
}

/** Lista de pessoas da garagem (endpoint proprio; o /overview nao carrega mais pessoas, A-22). */
export async function listDealerPeoplePg(appPool: PgPoolLike, empresaId: number): Promise<RenaveDealerPerson[]> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(`SELECT * FROM frotas.renave_dealer_people WHERE empresa_id = $1 ORDER BY full_name ASC`, [empresaId]);
    return res.rows.map((r) => mapPersonRow(r as Record<string, unknown>));
  });
}

/** Ficha de uma pessoa (D-70r): documento inteiro; quem chama decide o que mostra ao papel. null = nao existe nesta empresa. */
/** Documento digitado na consulta: so o numero INTEIRO vale (CPF 11 digitos ou CNPJ 14, alfanumerico); o resto e null. */
export function normalizeLookupDocument(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const doc = raw.replace(/[.\-/\s]/g, '').toUpperCase();
  return /^\d{11}$/.test(doc) || /^[0-9A-Z]{12}\d{2}$/.test(doc) ? doc : null;
}

/** Pessoa da empresa pelo documento (a mesma chave unica do cadastro). So leitura: nada na trilha. */
export async function findDealerPersonByDocumentPg(appPool: PgPoolLike, empresaId: number, document: string): Promise<RenaveDealerPerson | null> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(`SELECT * FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND document = $2 LIMIT 1`, [empresaId, document]);
    return res.rows[0] ? mapPersonRow(res.rows[0] as Record<string, unknown>) : null;
  });
}

export async function getDealerPersonPg(appPool: PgPoolLike, empresaId: number, personId: string): Promise<RenaveDealerPerson | null> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(`SELECT * FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND id = $2 LIMIT 1`, [empresaId, personId]);
    return res.rows[0] ? mapPersonRow(res.rows[0] as Record<string, unknown>) : null;
  });
}

/** Exportar pessoas deixa rastro: quem, quando e quantas linhas. Nenhum documento vai para a trilha. */
export async function recordPeopleExportPg(appPool: PgPoolLike, empresaId: number, actorUserId: string, rows: number): Promise<void> {
  await withTenantContext(appPool, empresaId, async (client) => {
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_PEOPLE_EXPORTED',
      entityType: 'renave_dealer_people',
      entityId: String(empresaId),
      payload: { rows },
    });
  });
}

export const PERSON_EXISTS_MESSAGE = 'Pessoa já cadastrada com este documento: abra a ficha.';
const PERSON_DOCUMENT_TAKEN_MESSAGE = 'Já existe outra pessoa com este documento nesta loja.';
const PERSON_REMOVABLE_FIELDS = ['phone', 'email', 'city', 'uf'] as const;

export interface RenavePersonInput {
  personType: 'PF' | 'PJ';
  document: string;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  uf?: string | null;
  roleTags?: string[];
}

export interface RenavePersonPatch extends Partial<RenavePersonInput> {
  /** Campos a apagar de verdade: vazio sozinho nao apaga (D-71r). */
  remover?: unknown;
  /** Motivo da troca de CPF/CNPJ. */
  reason?: unknown;
}

/** D-71r: POST so cria. Documento ja cadastrado = 409; a alteracao e pela ficha (`updateDealerPersonPg`). */
export async function createDealerPersonPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: RenavePersonInput,
): Promise<RenaveDealerPerson> {
  validatePersonText(input);
  if (input.personType !== 'PF' && input.personType !== 'PJ') throw new RenaveDealerError(422, 'Tipo de pessoa inválido (PF ou PJ).');
  const { doc, dvOk } = checkPersonDocument(input.personType, input.document);
  if (!input.fullName?.trim()) {
    throw new RenaveDealerError(422, 'Informe o nome completo ou razão social.');
  }
  const id = `rnp_${crypto.randomUUID().slice(0, 12)}`;
  const roles = input.roleTags?.length ? input.roleTags : ['COMPRADOR'];

  return withTenantContext(appPool, empresaId, async (client) => {
    if (!dvOk) {
      // documento legado ja cadastrado responde "abra a ficha"; documento novo com DV errado e recusado (R-149)
      const known = await client.query(
        `SELECT 1 FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND document = $2 LIMIT 1`,
        [empresaId, doc],
      );
      if (known.rows.length > 0) throw new RenaveDealerError(409, PERSON_EXISTS_MESSAGE);
      throw personDvRefusal(input.personType);
    }
    const res = await client.query(
      `INSERT INTO frotas.renave_dealer_people (
         id, empresa_id, person_type, document, full_name, phone, email, city, uf, role_tags, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
       ON CONFLICT (empresa_id, document) DO NOTHING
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
    if (res.rows.length === 0) throw new RenaveDealerError(409, PERSON_EXISTS_MESSAGE);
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

function hasValidDv(personType: 'PF' | 'PJ', document: string): boolean {
  try {
    return checkPersonDocument(personType, document).dvOk;
  } catch {
    return false;
  }
}

/**
 * Alteracao da ficha (D-71r), a mesma regra nos dois modos: so o que veio muda; vazio nao apaga (apagar e `remover`);
 * trocar CPF/CNPJ (ou o tipo) e de gerente ou dono, com motivo e DV valido. Documento legado invalido que nao muda segue
 * gravavel, com aviso.
 */
export function applyPersonPatch(current: RenaveDealerPerson, input: RenavePersonPatch, actorRole: string | null | undefined) {
  // antes de qualquer comparacao: a mesma resposta para o numero certo e o errado (a ficha nao vira oraculo de CPF)
  const manager = actorRole === 'FLEET_MANAGER' || actorRole === 'ADMIN';
  if (!manager && (input.document !== undefined || input.personType !== undefined)) {
    throw new RenaveDealerError(403, 'Trocar CPF/CNPJ é só de gerente ou dono, com motivo. Peça ao gerente da loja.');
  }
  validatePersonText(input);
  const next: RenaveDealerPerson = { ...current };
  const personType = input.personType ?? current.personType;
  if (personType !== 'PF' && personType !== 'PJ') throw new RenaveDealerError(422, 'Tipo de pessoa inválido (PF ou PJ).');
  const typed = typeof input.document === 'string' ? input.document.trim() : '';
  if (typed.includes('*')) {
    throw new RenaveDealerError(422, 'Documento mascarado não é gravado: informe o número completo ou não envie o campo.');
  }
  let documentChanged = personType !== current.personType;
  let dvOk = hasValidDv(current.personType, current.document);
  if (typed || documentChanged) {
    const checked = checkPersonDocument(personType, typed || current.document);
    if (checked.doc !== current.document) documentChanged = true;
    next.document = checked.doc;
    dvOk = checked.dvOk;
  }
  let reason: string | null = null;
  if (documentChanged) {
    if (!dvOk) throw personDvRefusal(personType);
    const why = checkReason(input.reason, 'Troca de CPF/CNPJ');
    if (!why.ok) throw new RenaveDealerError(422, why.error);
    reason = why.reason;
    next.personType = personType;
  }
  const changedFields: string[] = [];
  const name = typeof input.fullName === 'string' ? input.fullName.trim() : '';
  if (name && name !== current.fullName) {
    next.fullName = name;
    changedFields.push('fullName');
  }
  const remover = Array.isArray(input.remover) ? input.remover.map(String) : [];
  for (const field of PERSON_REMOVABLE_FIELDS) {
    const raw = input[field];
    const sent = typeof raw === 'string' && raw.trim() ? (field === 'uf' ? raw.trim().toUpperCase() : raw.trim()) : null;
    const value = sent ?? (remover.includes(field) ? null : current[field]);
    if (value !== current[field]) {
      next[field] = value;
      changedFields.push(field);
    }
  }
  if (input.roleTags?.length && JSON.stringify(input.roleTags) !== JSON.stringify(current.roleTags)) {
    next.roleTags = input.roleTags;
    changedFields.push('roleTags');
  }
  return { next, changedFields, documentChanged, reason, avisos: dvOk ? [] : [LEGACY_DOCUMENT_WARNING] };
}

export async function updateDealerPersonPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  actorRole: string | null | undefined,
  personId: string,
  input: RenavePersonPatch,
): Promise<RenaveDealerPerson & { avisos?: string[] }> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const cur = await client.query(
      `SELECT * FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND id = $2 LIMIT 1 FOR NO KEY UPDATE`,
      [empresaId, personId],
    );
    if (cur.rows.length === 0) throw new RenaveDealerError(404, 'Pessoa não encontrada nesta loja.');
    const current = mapPersonRow(cur.rows[0] as Record<string, unknown>);
    const patch = applyPersonPatch(current, input, actorRole);
    const warn = patch.avisos.length ? { avisos: patch.avisos } : {};
    if (!patch.documentChanged && patch.changedFields.length === 0) return { ...current, ...warn };
    if (patch.documentChanged) {
      const taken = await client.query(
        `SELECT 1 FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND document = $2 AND id <> $3 LIMIT 1`,
        [empresaId, patch.next.document, personId],
      );
      if (taken.rows.length > 0) throw new RenaveDealerError(409, PERSON_DOCUMENT_TAKEN_MESSAGE);
    }
    const n = patch.next;
    const res = await client.query(
      `UPDATE frotas.renave_dealer_people
          SET person_type = $3, document = $4, full_name = $5, phone = $6, email = $7, city = $8, uf = $9, role_tags = $10,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2
        RETURNING *`,
      [empresaId, personId, n.personType, n.document, n.fullName, n.phone, n.email, n.city, n.uf, n.roleTags],
    );
    const saved = mapPersonRow(res.rows[0] as Record<string, unknown>);
    // trilha sem documento nem dado pessoal: so os nomes dos campos e o motivo (conferido contra documento)
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: patch.documentChanged ? 'RENAVE_PERSON_DOCUMENT_CHANGED' : 'RENAVE_PERSON_UPDATED',
      entityType: 'renave_dealer_people',
      entityId: saved.id,
      payload: patch.documentChanged
        ? { reason: patch.reason, documentChanged: true, personType: saved.personType, fields: patch.changedFields }
        : { fields: patch.changedFields },
    });
    return { ...saved, ...warn };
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
  validateNewVehicleText(input);
  const vin = normalizeVinChassi(input.vinChassi);
  const specs = validateVehicleSpecs(input);
  refuseCostsOnVehicleCreate(input);
  const plate = (input.plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const renavam = (input.renavam || '').replace(/\D/g, '');
  if (plate.length !== 7) throw new RenaveDealerError(422, 'Placa inválida (informe 7 caracteres).');
  if (renavam.length < 9 || renavam.length > 11) {
    throw new RenaveDealerError(422, 'RENAVAM inválido (9 a 11 dígitos).');
  }
  const id = `rnv_${crypto.randomUUID().slice(0, 12)}`;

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
        specs.yearFab,
        specs.yearModel,
        specs.color,
        specs.odometerKm,
        input.crvNumber?.trim() || null,
        input.crvType ?? 'DIGITAL',
        input.crvSecurityCode?.trim() || null,
        specs.uf,
        0,
        0,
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
  input: { hasOpenDebts?: boolean; hasActiveGravame?: boolean; notes?: string; aptitudeSource?: string },
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord }> {
  const declared = validateAptitudeInput(input);
  const hasDebts = declared.hasDebts;
  const hasGravame = declared.hasGravame;
  const aptitudeStatus: RenaveAptitudeStatus = hasDebts
    ? 'BLOQUEADO_DEBITO'
    : hasGravame
      ? 'BLOQUEADO_RESTRICAO'
      : 'APTO';
  const nextState: RenaveStockState = aptitudeStatus === 'APTO' ? 'APTIDAO_CONSULTADA' : 'EM_AVALIACAO';
  const notes =
    declared.notes ||
    (aptitudeStatus === 'APTO'
      ? 'Consulta de aptidão limpa: sem débitos nem restrições impeditivas (Art. 11 par. 2o).'
      : 'Entrada bloqueada pelo Art. 11 par. 2o da Res. CONTRAN 1.026/2026: regularize débitos/restrições antes de registrar no RENAVE.');

  return withTenantContext(appPool, empresaId, async (client) => {
    const vRes = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET aptitude_status = $3,
              aptitude_notes = $4,
              aptitude_checked_at = NOW(),
              aptitude_source = $8,
              aptitude_declared_by = $9,
              aptitude_declared_at = NOW(),
              has_open_debts = $5,
              has_active_gravame = $6,
              stock_state = CASE WHEN stock_state IN ('EM_AVALIACAO','APTIDAO_CONSULTADA') THEN $7 ELSE stock_state END,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2
        RETURNING *`,
      [empresaId, stockVehicleId, aptitudeStatus, notes, hasDebts, hasGravame, nextState, declared.source, actorUserId],
    );
    if (vRes.rows.length === 0) throw new RenaveDealerError(404, 'Veículo não encontrado no estoque.');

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
        `SIM-APT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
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
    purchaseValueCents?: number;
    prepCostCents?: number;
    nfeEntryNumber?: string | null;
    nfeEntryKey?: string | null;
    sellerSignedAt?: string | null;
    idempotencyKey?: string;
    stockEntryAt?: string | null;
    readyForSaleAt?: string | null;
  },
  /** `allowRepurchase: false` (a rota): recompra de chassi que ja foi vendido e recusada ate a H4 (ciclos de estoque). */
  opts: { allowRepurchase?: boolean } = {},
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord; avisos?: string[] }> {
  validateEntryText(input);
  const costs = validateEntryCosts(input);
  const clientKey = checkClientIdempotencyKey(input.idempotencyKey);
  const informedEntryAt = parseInformedInstant(input.stockEntryAt, 'Data de entrada no estoque');
  const informedReadyAt = parseInformedInstant(input.readyForSaleAt, 'Data de pronto para venda');
  const isOwnVehicle = input.entryMode === 'VEICULO_PROPRIO';
  const legalTitle: RenaveLegalTitle = isOwnVehicle ? 'ENTRADA_VEICULO_PROPRIO' : 'COMPRA';
  let validatedNfeKey: string | null = null;

  if (!isOwnVehicle) {
    if (!input.sellerPersonId) {
      throw new RenaveDealerError(422, 'Compra de usado (Art. 15) exige informar o vendedor.');
    }
    validatedNfeKey = validateNfeAccessKey44(input.nfeEntryKey || '');
    if (!input.nfeEntryNumber?.trim()) {
      throw new RenaveDealerError(422, 'Compra de usado (Art. 15) exige o número da NF-e de entrada.');
    }
  }

  const idemBase = `ent_${stockVehicleId}_${legalTitle}`;

  return withTenantContext(appPool, empresaId, async (client) => {
    // trava a linha do veiculo: venda/entrada concorrentes serializam aqui (NO KEY UPDATE: a FK de fiscal_documents pede FOR KEY SHARE, que nao conflita)
    const vCurRes = await client.query(
      `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1 FOR NO KEY UPDATE`,
      [empresaId, stockVehicleId],
    );
    if (vCurRes.rows.length === 0) throw new RenaveDealerError(404, 'Veículo não encontrado.');
    const current = mapVehicleRow(vCurRes.rows[0] as Record<string, unknown>);
    // Chave padrao pela contagem de entradas do veiculo (apos a trava): reenvio apos sucesso cai na checagem de estado (409),
    // nunca devolve a operacao do ciclo anterior; duas recompras no mesmo instante informado nao colidem.
    const entryCountRes = await client.query(
      `SELECT COUNT(*) AS n FROM frotas.renave_operations_queue WHERE empresa_id = $1 AND stock_vehicle_id = $2 AND operation_type IN ('ENTRADA_USADO','ENTRADA_PROPRIO')`,
      [empresaId, stockVehicleId],
    );
    const entryCount = Number((entryCountRes.rows[0] as { n?: unknown } | undefined)?.n ?? 0) || 0;
    const idemKey = clientKey || (entryCount === 0 ? idemBase : `${idemBase}_n${entryCount + 1}`);
    const existingOp = await client.query(
      `SELECT * FROM frotas.renave_operations_queue WHERE empresa_id = $1 AND idempotency_key = $2 LIMIT 1`,
      [empresaId, idemKey],
    );

    if (existingOp.rows.length > 0) {
      const found = mapOperationRow(existingOp.rows[0] as Record<string, unknown>);
      if (found.stockVehicleId !== stockVehicleId) throw new RenaveDealerError(409, IDEMPOTENCY_OTHER_VEHICLE_MESSAGE);
      await refuseCancelledReplay(client, empresaId, found.id);
      return { vehicle: current, operation: found };
    }

    if (opts.allowRepurchase === false && startsNewStockCycle(current)) throw new RenaveDealerError(409, REPURCHASE_REFUSED_MESSAGE);
    if (current.stockState === 'EM_ESTOQUE' || current.stockState === 'ESTOQUE_VINCULADO') {
      throw new RenaveDealerError(409, entryRefusalMessage(current.stockState));
    }
    if (current.aptitudeStatus !== 'APTO') {
      throw new RenaveDealerError(
        422,
        'Entrada bloqueada: realize a Consulta de Aptidão limpa (APTO) antes de registrar entrada no RENAVE (Art. 11 par. 2o).',
      );
    }

    const protocol = `SIM-ENT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const stockCode = `SIM-EST-${current.uf}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    // precedencia INFORMADA > NOTA_FISCAL > DERIVADA (dominio): fonte menor nunca sobrescreve a maior
    const newCycle = startsNewStockCycle(current);
    const entryDate = resolveGarageDate(
      newCycle ? null : { value: current.stockEntryAt, source: current.stockEntryAtSource },
      informedEntryAt ? { value: informedEntryAt, source: 'INFORMADA' } : { value: new Date().toISOString(), source: 'DERIVADA' },
    );
    const readyDate = resolveGarageDate(
      newCycle ? null : { value: current.readyForSaleAt, source: current.readyForSaleAtSource },
      { value: informedReadyAt, source: 'INFORMADA' },
    );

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
              stock_entry_at = $12::timestamptz,
              stock_entry_at_source = $13,
              ready_for_sale_at = $14::timestamptz,
              ready_for_sale_at_source = $15,
              sold_at = CASE WHEN $17::boolean THEN NULL ELSE sold_at END,
              sold_at_source = CASE WHEN $17::boolean THEN NULL ELSE sold_at_source END,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = $16
        RETURNING *`,
      [
        empresaId,
        stockVehicleId,
        legalTitle,
        isOwnVehicle ? null : input.sellerPersonId,
        costs.purchaseValueCents,
        costs.prepCostCents,
        isOwnVehicle ? null : input.nfeEntryNumber?.trim() || null,
        validatedNfeKey,
        isOwnVehicle ? null : input.sellerSignedAt || new Date().toISOString(),
        stockCode,
        protocol,
        entryDate.value,
        entryDate.source,
        readyDate.value,
        readyDate.value ? readyDate.source : null,
        current.stockState,
        newCycle,
      ],
    );
    if ((vUpd.rowCount ?? vUpd.rows.length) === 0) throw new RenaveDealerError(409, STATE_CHANGED_MESSAGE);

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
        costs.purchaseValueCents,
        isOwnVehicle ? null : input.nfeEntryNumber?.trim() || null,
        validatedNfeKey,
        protocol,
        actorUserId,
      ],
    );

    const vehicle = mapVehicleRow(vUpd.rows[0] as Record<string, unknown>);
    const operation = mapOperationRow(opRes.rows[0] as Record<string, unknown>);
    // G6: nota de entrada declarada so pela chave, no mesmo commit da operacao (modulo fiscal; falha isolada por SAVEPOINT)
    const link = await recordGarageDocumentTx(client, empresaId, { accessKey: validatedNfeKey, direction: 'ENTRADA', actor: actorUserId, vehicleId: vehicle.id, operationId: operation.id });
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_STOCK_ENTRY_CONFIRMED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { legalTitle, protocol, stockCode, nfeEntryKey: validatedNfeKey },
    });
    const avisos = garageEntryWarnings(isOwnVehicle, input.nfeEntryKey);
    // direcao divergente no modulo Fiscal nao bloqueia a operacao: avisa e nao liga (decisao da direcao)
    avisos.push(...garageLinkWarnings(link));
    return avisos.length ? { vehicle, operation, avisos } : { vehicle, operation };
  });
}

/** Reenvio da chave de uma operacao que foi cancelada nao devolve "sucesso" da operacao antiga. */
async function refuseCancelledReplay(client: PgClientLike, empresaId: number, operationId: string): Promise<void> {
  const cancelled = await client.query(
    `SELECT id FROM frotas.renave_operations_queue WHERE empresa_id = $1 AND cancels_operation_id = $2 LIMIT 1`,
    [empresaId, operationId],
  );
  if (cancelled.rows.length > 0) throw new RenaveDealerError(409, IDEMPOTENCY_CANCELLED_MESSAGE);
}

/** Aviso conforme o estado real do vinculo do documento fiscal da chave. */
function garageLinkWarnings(link: GarageDocumentLinkResult): string[] {
  if (link.conflict) return [garageDirectionConflictWarning(link.conflict)];
  return link.elsewhere ? ['A NF-e informada já está ligada a outro registro no módulo Fiscal. O vínculo com esta operação não foi feito.'] : [];
}

const CRV_ALREADY_INFORMED_MESSAGE =
  'Código de segurança (ou número do CRV) já informado: a troca é pela ficha do veículo, com gerente.';

/**
 * CRV da venda (D-69): com valor gravado, a venda usa o gravado; corpo diferente do gravado = 409.
 * Sem gravado, aceita o do corpo (o art. 18, II exige numero do CRV e codigo de seguranca na saida).
 */
function validateSaleText(input: { nfeExitNumber?: unknown; nfeExitKey?: unknown; crvNumber?: unknown; crvSecurityCode?: unknown }): void {
  checkText(input?.nfeExitNumber, 'Número da NF-e de saída', 32);
  checkText(input?.nfeExitKey, 'Chave da NF-e de saída');
  checkText(input?.crvNumber, 'Número do CRV', 32);
  checkText(input?.crvSecurityCode, 'Código de segurança do CRV', 32);
}

function validateEntryText(input: { nfeEntryNumber?: unknown; nfeEntryKey?: unknown }): void {
  checkText(input?.nfeEntryNumber, 'Número da NF-e de entrada', 32);
  checkText(input?.nfeEntryKey, 'Chave da NF-e de entrada');
}

function resolveSaleCrv(
  current: { crvNumber: string | null; crvSecurityCode: string | null },
  input: { crvNumber?: string | null; crvSecurityCode?: string | null },
): { crvNum: string | null; crvSec: string | null } {
  const bodyNum = input.crvNumber?.trim() || null;
  const bodySec = input.crvSecurityCode?.trim() || null;
  if ((current.crvSecurityCode && bodySec && bodySec !== current.crvSecurityCode) || (current.crvNumber && bodyNum && bodyNum !== current.crvNumber)) {
    throw new RenaveDealerError(409, CRV_ALREADY_INFORMED_MESSAGE);
  }
  return { crvNum: current.crvNumber || bodyNum, crvSec: current.crvSecurityCode || bodySec };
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
    soldAt?: string | null;
  },
  /** D-66r: papel de quem vende e o motivo de venda abaixo do custo (ou com custo desconhecido). O custo vem da linha travada. */
  opts: { actorRole?: string | null; belowCostReason?: unknown; storeDocuments?: readonly string[] } = {},
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord; avisos?: string[] }> {
  validateSaleText(input);
  const informedSoldAt = parseInformedInstant(input.soldAt, 'Data da venda');
  const saleValueCents = validateSaleValueCents(input.saleValueCents);
  const clientSaleKey = checkClientIdempotencyKey(input.idempotencyKey);
  if (!input.buyerPersonId) {
    throw new RenaveDealerError(422, 'Venda de usado (Art. 18) exige informar o comprador.');
  }
  const validatedNfeKey = validateNfeAccessKey44(input.nfeExitKey || '');
  if (!input.nfeExitNumber?.trim()) {
    throw new RenaveDealerError(422, 'Venda de usado (Art. 18) exige o número da NF-e de saída.');
  }
  checkSaleKeyIssuer(validatedNfeKey, opts.storeDocuments);
  const idemBase = `sai_${stockVehicleId}_${validatedNfeKey.slice(-8)}`;

  return withTenantContext(appPool, empresaId, async (client) => {
    // trava a linha do veiculo: venda/entrada concorrentes serializam aqui (NO KEY UPDATE: a FK de fiscal_documents pede FOR KEY SHARE, que nao conflita)
    const vCurRes = await client.query(
      `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1 FOR NO KEY UPDATE`,
      [empresaId, stockVehicleId],
    );
    if (vCurRes.rows.length === 0) throw new RenaveDealerError(404, 'Veículo não encontrado.');
    const current = mapVehicleRow(vCurRes.rows[0] as Record<string, unknown>);
    // chave padrao pela contagem de TODAS as saidas do veiculo (inclusive canceladas), no padrao da entrada
    const saleCountRes = await client.query(
      `SELECT COUNT(*) AS n FROM frotas.renave_operations_queue WHERE empresa_id = $1 AND stock_vehicle_id = $2 AND operation_type = 'SAIDA_VENDA'`,
      [empresaId, stockVehicleId],
    );
    const saleCount = Number((saleCountRes.rows[0] as { n?: unknown } | undefined)?.n ?? 0) || 0;
    const idemKey = clientSaleKey || (saleCount === 0 ? idemBase : `${idemBase}_n${saleCount + 1}`);
    const existingOp = await client.query(
      `SELECT * FROM frotas.renave_operations_queue WHERE empresa_id = $1 AND idempotency_key = $2 LIMIT 1`,
      [empresaId, idemKey],
    );
    if (existingOp.rows.length > 0) {
      const found = mapOperationRow(existingOp.rows[0] as Record<string, unknown>);
      if (found.stockVehicleId !== stockVehicleId) throw new RenaveDealerError(409, IDEMPOTENCY_OTHER_VEHICLE_MESSAGE);
      await refuseCancelledReplay(client, empresaId, found.id);
      return { vehicle: current, operation: found };
    }

    if (current.stockState === 'ESTOQUE_VINCULADO') {
      throw new RenaveDealerError(
        422,
        'Saída bloqueada: veículo em ESTOQUE VINCULADO (débito ou restrição superveniente). Regularize antes de vender.',
      );
    }
    if (current.stockState !== 'EM_ESTOQUE') {
      throw new RenaveDealerError(
        422,
        `Saída bloqueada: o veículo precisa estar EM_ESTOQUE no RENAVE (estado atual: ${current.stockState}).`,
      );
    }
    if (current.hasActiveGravame || current.hasOpenDebts) {
      throw new RenaveDealerError(
        422,
        'Saída bloqueada: existe gravame ativo ou débito pendente no veículo.',
      );
    }
    const { crvNum, crvSec } = resolveSaleCrv(current, input);
    if (!crvNum || !crvSec) {
      throw new RenaveDealerError(
        422,
        'Art. 18 da Res. CONTRAN 1.026/2026 exige número do CRV e código de segurança do veículo para registrar a saída.',
      );
    }
    // D-66r: custo gravado (compra + preparo) contra o preco; abaixo do custo ou custo desconhecido so com gerente/dono e motivo
    const costApproval = assessSaleCost(current, saleValueCents, opts);
    // nota de saida de outra venda efetiva, ou documento ligado a outro veiculo / operacao efetiva, recusa a venda
    const keyInUse = await client.query(
      `SELECT o.id FROM frotas.renave_operations_queue o
        WHERE o.empresa_id = $1 AND o.nfe_key = $2 AND o.operation_type = 'SAIDA_VENDA' AND ${effectiveOpSql('o')} LIMIT 1`,
      [empresaId, validatedNfeKey],
    );
    if (keyInUse.rows.length > 0) throw new RenaveDealerError(409, SALE_KEY_IN_USE_MESSAGE);
    const linked = await findGarageSaleKeyDocumentTx(client, empresaId, validatedNfeKey);
    if (linked) {
      const effectiveLink = linked.operationId
        ? (await client.query(
            `SELECT o.id FROM frotas.renave_operations_queue o WHERE o.empresa_id = $1 AND o.id = $2 AND ${effectiveOpSql('o')} LIMIT 1`,
            [empresaId, linked.operationId],
          )).rows.length > 0
        : false;
      if (effectiveLink || (linked.vehicleId && linked.vehicleId !== stockVehicleId)) {
        throw new RenaveDealerError(409, SALE_KEY_IN_USE_MESSAGE);
      }
    }

    const protocol = `SIM-SAI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const soldDate = resolveGarageDate(
      { value: current.soldAt, source: current.soldAtSource },
      informedSoldAt ? { value: informedSoldAt, source: 'INFORMADA' } : { value: new Date().toISOString(), source: 'DERIVADA' },
    );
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
              sold_at = $10::timestamptz,
              sold_at_source = $11,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = $12
        RETURNING *`,
      [
        empresaId,
        stockVehicleId,
        input.buyerPersonId,
        saleValueCents,
        input.nfeExitNumber.trim(),
        validatedNfeKey,
        crvNum,
        crvSec,
        protocol,
        soldDate.value,
        soldDate.source,
        current.stockState,
      ],
    );
    if ((vUpd.rowCount ?? vUpd.rows.length) === 0) throw new RenaveDealerError(409, STATE_CHANGED_MESSAGE);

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
        saleValueCents,
        input.nfeExitNumber.trim(),
        validatedNfeKey,
        protocol,
        actorUserId,
      ],
    );

    const vehicle = mapVehicleRow(vUpd.rows[0] as Record<string, unknown>);
    const operation = mapOperationRow(opRes.rows[0] as Record<string, unknown>);
    const link = await recordGarageDocumentTx(client, empresaId, { accessKey: validatedNfeKey, direction: 'SAIDA', actor: actorUserId, vehicleId: vehicle.id, operationId: operation.id });
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_SALE_EXIT_CONFIRMED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { protocol, saleValueCents: vehicle.saleValueCents, nfeExitKey: validatedNfeKey },
    });
    if (costApproval) {
      await appendWormEventTx(client, empresaId, {
        actorUserId,
        action: 'RENAVE_SALE_BELOW_COST_APPROVED',
        entityType: 'renave_stock_vehicles',
        entityId: vehicle.id,
        payload: {
          costCents: costApproval.costCents,
          costKnown: costApproval.costKnown,
          saleValueCents,
          approvedByRole: opts.actorRole ?? null,
          reason: costApproval.reason,
        },
      });
    }
    const avisos = garageLinkWarnings(link);
    return avisos.length ? { vehicle, operation, avisos } : { vehicle, operation };
  });
}

/** Item 7 da H3: data do novo CRV (nao futura) e descricao do comprovante (vai para a trilha: sem documento de pessoa). */
export function validateCrvConfirmation(input: { newCrvIssuedAt?: unknown; evidenceNote?: unknown } | null | undefined): {
  newCrvIssuedAt: string;
  evidenceNote: string;
} {
  const date = parseInformedInstant(input?.newCrvIssuedAt, 'Data do novo CRV');
  if (!date) throw new RenaveDealerError(422, 'Informe a data do novo CRV (CRLV-e).');
  const evidence = checkReason(input?.evidenceNote, 'Comprovante da transferência');
  if (!evidence.ok) throw new RenaveDealerError(422, evidence.error);
  return { newCrvIssuedAt: date, evidenceNote: evidence.reason };
}

const CRV_CONFIRM_STATE_MESSAGE =
  'Somente veículos em VENDIDO_AGUARDANDO_CRV podem receber o registro interno do novo CRV (CRLV-e); no RENAVE real a informação vem do sistema (art. 18, § 4º).';

export async function confirmNewCrvIssuedPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: { newCrvIssuedAt?: unknown; evidenceNote?: unknown },
): Promise<RenaveStockVehicle> {
  const { newCrvIssuedAt, evidenceNote } = validateCrvConfirmation(input);
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'BAIXADO_CRV_EMITIDO',
              renave_annotation = NULL,
              new_crv_issued_at = $3::timestamptz,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = 'VENDIDO_AGUARDANDO_CRV'
        RETURNING *`,
      [empresaId, stockVehicleId, newCrvIssuedAt],
    );
    if (res.rows.length === 0) throw new RenaveDealerError(422, CRV_CONFIRM_STATE_MESSAGE);
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    const operationId = `rop_${crypto.randomUUID().slice(0, 12)}`;
    // request_payload em contrato fixo (newCrvIssuedAt, evidenceNote): o preenchimento da 017 le daqui
    await client.query(
      `INSERT INTO frotas.renave_operations_queue (
         id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status,
         protocol_id, http_status, request_payload, operator_user_id
       ) VALUES ($1,$2,$3,$4,'CONFIRMACAO_CRV','CONFIRMADA',$5,200,$6::jsonb,$7)`,
      [
        operationId,
        empresaId,
        stockVehicleId,
        `crv_${stockVehicleId}_${crypto.randomUUID().slice(0, 12)}`,
        `SIM-CRV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        JSON.stringify({ newCrvIssuedAt, evidenceNote }),
        actorUserId,
      ],
    );
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_NEW_CRV_ISSUED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { plate: vehicle.plate, vinChassi: vehicle.vinChassi, newCrvIssuedAt, evidenceNote, operationId },
    });
    return vehicle;
  });
}

export type LinkedStockKind = 'DEBITO' | 'RESTRICAO' | 'OUTRA';

/** Motivo (opcional, sem documento) e tipo do vinculo (obrigatorio): o sistema nao grava debito por conta propria. */
export function validateFlagLinked(reason: unknown, kind: unknown): { reason: string; kind: LinkedStockKind } {
  const checked = checkOptionalReason(reason, 'Estoque vinculado');
  if (!checked.ok) throw new RenaveDealerError(422, checked.error);
  if (kind !== 'DEBITO' && kind !== 'RESTRICAO' && kind !== 'OUTRA') {
    throw new RenaveDealerError(422, 'Informe o tipo do vínculo: débito, restrição ou outra.');
  }
  return { reason: checked.reason, kind };
}

export async function flagLinkedStockPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  reason: string,
  kind: unknown,
): Promise<RenaveStockVehicle> {
  const flag = validateFlagLinked(reason, kind);
  return withTenantContext(appPool, empresaId, async (client) => {
    // aptitude_notes nao e tocado: a nota da aptidao fica; o motivo do vinculo vai para a trilha
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'ESTOQUE_VINCULADO',
              renave_annotation = 'VEICULO_EM_ESTOQUE_VINCULADO',
              has_open_debts = has_open_debts OR $3,
              has_active_gravame = has_active_gravame OR $4,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = 'EM_ESTOQUE'
        RETURNING *`,
      [empresaId, stockVehicleId, flag.kind === 'DEBITO', flag.kind === 'RESTRICAO'],
    );
    if (res.rows.length === 0) {
      throw new RenaveDealerError(422, 'Somente veículos EM_ESTOQUE podem ser marcados como ESTOQUE_VINCULADO.');
    }
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_STOCK_LINKED_FLAGGED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { reason: flag.reason, kind: flag.kind },
    });
    return vehicle;
  });
}

// ---------------------------------------------------------------------------
// H3: corrigir e desfazer. Toda transicao trava a linha do veiculo (nunca a da fila, que e so inclusao).
// ---------------------------------------------------------------------------
const VEHICLE_NOT_FOUND_MESSAGE = 'Veículo não encontrado.';

async function lockVehicleTx(client: PgClientLike, empresaId: number, stockVehicleId: string): Promise<RenaveStockVehicle> {
  const res = await client.query(
    `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1 FOR NO KEY UPDATE`,
    [empresaId, stockVehicleId],
  );
  if (res.rows.length === 0) throw new RenaveDealerError(404, VEHICLE_NOT_FOUND_MESSAGE);
  return mapVehicleRow(res.rows[0] as Record<string, unknown>);
}

export type RenaveUndoKind = 'ENTRADA' | 'VENDA' | 'CONFIRMACAO';

const UNDO_TARGET_TYPES: Record<RenaveUndoKind, readonly RenaveOperationType[]> = {
  ENTRADA: ['ENTRADA_USADO', 'ENTRADA_PROPRIO'],
  VENDA: ['SAIDA_VENDA'],
  CONFIRMACAO: ['CONFIRMACAO_CRV'],
};
const UNDO_LABEL: Record<RenaveUndoKind, string> = {
  ENTRADA: 'Estorno da entrada',
  VENDA: 'Cancelamento da venda',
  CONFIRMACAO: 'Desfazer a confirmação',
};
const UNDO_MISSING: Record<RenaveUndoKind, string> = {
  ENTRADA: 'Não há entrada ativa para estornar neste veículo.',
  VENDA: 'Não há venda ativa para cancelar neste veículo.',
  CONFIRMACAO: 'Esta confirmação não tem registro na fila (feita em versão anterior). Fale com o suporte.',
};
const REPURCHASE_UNDO_MESSAGE = 'Estorno de entrada de recompra chega na próxima versão. Fale com o suporte.';

/** Estado do veiculo que permite cada desfazer; fora dele, 409 dizendo o que fazer antes. */
function refuseUndoByState(kind: RenaveUndoKind, state: RenaveStockState): void {
  const sold = state === 'VENDIDO_AGUARDANDO_CRV' || state === 'BAIXADO_CRV_EMITIDO';
  if (kind === 'ENTRADA' && state !== 'EM_ESTOQUE') {
    if (state === 'ESTOQUE_VINCULADO') throw new RenaveDealerError(409, 'Regularize o estoque vinculado antes de estornar a entrada.');
    throw new RenaveDealerError(409, sold ? 'Cancele a venda antes de estornar a entrada.' : UNDO_MISSING.ENTRADA);
  }
  if (kind === 'VENDA' && state !== 'VENDIDO_AGUARDANDO_CRV') {
    throw new RenaveDealerError(
      409,
      state === 'BAIXADO_CRV_EMITIDO' ? 'Desfaça a confirmação de transferência antes de cancelar a venda.' : UNDO_MISSING.VENDA,
    );
  }
  if (kind === 'CONFIRMACAO' && state !== 'BAIXADO_CRV_EMITIDO') {
    throw new RenaveDealerError(409, 'Não há confirmação de transferência para desfazer neste veículo.');
  }
}

/** Colunas que cada desfazer tira da linha (os valores antigos ficam na operacao original e na trilha). */
const UNDO_VEHICLE_SQL: Record<RenaveUndoKind, string> = {
  ENTRADA: `UPDATE frotas.renave_stock_vehicles
          SET stock_state = CASE WHEN aptitude_status = 'APTO' THEN 'APTIDAO_CONSULTADA' ELSE 'EM_AVALIACAO' END,
              renave_annotation = NULL, entry_title = NULL, seller_person_id = NULL,
              purchase_value_cents = 0, prep_cost_cents = 0, nfe_entry_number = NULL, nfe_entry_key = NULL,
              seller_signed_at = NULL, renave_stock_code = NULL, renave_entry_protocol = NULL,
              stock_entry_at = NULL, stock_entry_at_source = NULL, ready_for_sale_at = NULL, ready_for_sale_at_source = NULL,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = $3
        RETURNING *`,
  VENDA: `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'EM_ESTOQUE', renave_annotation = 'VEICULO_EM_ESTOQUE',
              buyer_person_id = NULL, sale_value_cents = NULL, nfe_exit_number = NULL, nfe_exit_key = NULL,
              atpv_signed_at = NULL, renave_exit_protocol = NULL, sold_at = NULL, sold_at_source = NULL,
              new_crv_issued_at = NULL, updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = $3
        RETURNING *`,
  CONFIRMACAO: `UPDATE frotas.renave_stock_vehicles
          SET stock_state = 'VENDIDO_AGUARDANDO_CRV', renave_annotation = 'VEICULO_EM_ESTOQUE',
              new_crv_issued_at = NULL, updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = $3
        RETURNING *`,
};

export interface RenaveUndoResult {
  vehicle: RenaveStockVehicle;
  operation: RenaveOperationRecord;
  cancelledOperationId: string;
  /** Texto da P4. */
  aviso: string;
}

export async function cancelRenaveOperationPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  kind: RenaveUndoKind,
  input: { reason?: unknown },
): Promise<RenaveUndoResult> {
  const why = checkReason(input?.reason, UNDO_LABEL[kind]);
  if (!why.ok) throw new RenaveDealerError(422, why.error);

  return withTenantContext(appPool, empresaId, async (client) => {
    const current = await lockVehicleTx(client, empresaId, stockVehicleId);
    refuseUndoByState(kind, current.stockState);
    if (kind === 'ENTRADA') {
      // ciclo com venda: veiculo em estoque com venda efetiva = a entrada atual e uma recompra (H4)
      const sale = await client.query(
        `SELECT o.id FROM frotas.renave_operations_queue o
          WHERE o.empresa_id = $1 AND o.stock_vehicle_id = $2 AND o.operation_type = 'SAIDA_VENDA' AND ${effectiveOpSql('o')} LIMIT 1`,
        [empresaId, stockVehicleId],
      );
      if (sale.rows.length > 0) throw new RenaveDealerError(409, REPURCHASE_UNDO_MESSAGE);
    }
    const found = await client.query(
      `SELECT * FROM frotas.renave_operations_queue o
        WHERE o.empresa_id = $1 AND o.stock_vehicle_id = $2 AND o.operation_type = ANY($3) AND ${effectiveOpSql('o')}
        ORDER BY o.occurred_at DESC, o.id DESC LIMIT 1`,
      [empresaId, stockVehicleId, UNDO_TARGET_TYPES[kind]],
    );
    if (found.rows.length === 0) throw new RenaveDealerError(409, UNDO_MISSING[kind]);
    const original = mapOperationRow(found.rows[0] as Record<string, unknown>);

    const vUpd = await client.query(UNDO_VEHICLE_SQL[kind], [empresaId, stockVehicleId, current.stockState]);
    if ((vUpd.rowCount ?? vUpd.rows.length) === 0) throw new RenaveDealerError(409, STATE_CHANGED_MESSAGE);

    const opRes = await client.query(
      `INSERT INTO frotas.renave_operations_queue (
         id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, legal_title, status, operation_value_cents,
         protocol_id, http_status, request_payload, operator_user_id, cancels_operation_id
       ) VALUES ($1,$2,$3,$4,'CANCELAMENTO',$5,'CONFIRMADA',0,$6,200,$7::jsonb,$8,$9)
       RETURNING *`,
      [
        `rop_${crypto.randomUUID().slice(0, 12)}`,
        empresaId,
        stockVehicleId,
        `cnc_${original.id}`,
        original.legalTitle,
        `SIM-CNC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        JSON.stringify({ reason: why.reason, cancelledOperationType: original.operationType }),
        actorUserId,
        original.id,
      ],
    );
    const operation = mapOperationRow(opRes.rows[0] as Record<string, unknown>);
    const vehicle = mapVehicleRow(vUpd.rows[0] as Record<string, unknown>);
    // mesma transacao: o documento fiscal da operacao cancelada fica livre para o novo registro
    for (const documentId of await unlinkGarageDocumentsTx(client, empresaId, original.id)) {
      await appendWormEventTx(client, empresaId, {
        actorUserId,
        action: 'FISCAL_DOCUMENT_UNLINKED_BY_CANCEL',
        entityType: 'fiscal_documents',
        entityId: documentId,
        payload: { documentId, operationId: original.id, cancellationId: operation.id },
      });
    }
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_OPERATION_CANCELLED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: {
        cancelledOperationId: original.id,
        cancellationId: operation.id,
        cancelledOperationType: original.operationType,
        cancelledValueCents: original.operationValueCents,
        reason: why.reason,
      },
    });
    return { vehicle, operation, cancelledOperationId: original.id, aviso: GARAGE_CANCEL_NOTICE };
  });
}

export interface RenaveRegularizeInput {
  source?: unknown;
  proofDate?: unknown;
  proofDescription?: unknown;
  hasOpenDebts?: unknown;
  hasActiveGravame?: unknown;
}

/** Sair do vinculado: origem, data e descricao do comprovante; debito e gravame sao os declarados, nunca `false` por padrao. */
export function validateRegularizeInput(input: RenaveRegularizeInput | null | undefined) {
  const declared = validateAptitudeInput({
    aptitudeSource: input?.source,
    hasOpenDebts: input?.hasOpenDebts,
    hasActiveGravame: input?.hasActiveGravame,
  });
  const source = checkOptionalReason(declared.source, 'Origem da informação');
  if (!source.ok) throw new RenaveDealerError(422, source.error);
  const proofDate = parseInformedInstant(input?.proofDate, 'Data do comprovante');
  if (!proofDate) throw new RenaveDealerError(422, 'Informe a data do comprovante da regularização.');
  if (typeof input?.proofDescription !== 'string' || input.proofDescription.trim().length < 10) {
    throw new RenaveDealerError(422, 'Descrição do comprovante: escreva pelo menos 10 caracteres.');
  }
  const proof = checkReason(input.proofDescription, 'Descrição do comprovante');
  if (!proof.ok) throw new RenaveDealerError(422, proof.error);
  const aptitudeStatus: RenaveAptitudeStatus = declared.hasDebts ? 'BLOQUEADO_DEBITO' : declared.hasGravame ? 'BLOQUEADO_RESTRICAO' : 'APTO';
  return { source: source.reason, proofDate, proofDescription: proof.reason, hasDebts: declared.hasDebts, hasGravame: declared.hasGravame, aptitudeStatus };
}

const PLATE_TAKEN_MESSAGE = 'Placa já cadastrada em outro veículo desta loja: confira a placa ou abra a ficha dele.';
const NOT_LINKED_MESSAGE = 'Somente veículos em estoque vinculado podem ser regularizados.';
export const LINKED_KEPT_MESSAGE =
  'Regularização registrada, mas há débito ou gravame declarado: o veículo continua em estoque vinculado (retido).';

/** Estado depois da regularizacao: com debito ou gravame declarado o veiculo continua retido. */
function regularizedState(data: { hasDebts: boolean; hasGravame: boolean }): { stockState: RenaveStockState; renaveAnnotation: string } {
  return data.hasDebts || data.hasGravame
    ? { stockState: 'ESTOQUE_VINCULADO', renaveAnnotation: 'VEICULO_EM_ESTOQUE_VINCULADO' }
    : { stockState: 'EM_ESTOQUE', renaveAnnotation: 'VEICULO_EM_ESTOQUE' };
}

export async function regularizeLinkedStockPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: RenaveRegularizeInput,
): Promise<RenaveStockVehicle> {
  const data = validateRegularizeInput(input);
  return withTenantContext(appPool, empresaId, async (client) => {
    const current = await lockVehicleTx(client, empresaId, stockVehicleId);
    if (current.stockState !== 'ESTOQUE_VINCULADO') throw new RenaveDealerError(409, NOT_LINKED_MESSAGE);
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET stock_state = $8, renave_annotation = $9,
              has_open_debts = $3, has_active_gravame = $4, aptitude_status = $5,
              aptitude_source = $6, aptitude_declared_by = $7, aptitude_declared_at = NOW(), aptitude_checked_at = NOW(),
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = 'ESTOQUE_VINCULADO'
        RETURNING *`,
      [empresaId, stockVehicleId, data.hasDebts, data.hasGravame, data.aptitudeStatus, data.source, actorUserId,
        regularizedState(data).stockState, regularizedState(data).renaveAnnotation],
    );
    if (res.rows.length === 0) throw new RenaveDealerError(409, STATE_CHANGED_MESSAGE);
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_STOCK_LINKED_REGULARIZED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: {
        source: data.source,
        proofDate: data.proofDate,
        proofDescription: data.proofDescription,
        hasOpenDebts: data.hasDebts,
        hasActiveGravame: data.hasGravame,
      },
    });
    return vehicle;
  });
}

export interface RenaveVehiclePatch {
  vinChassi?: unknown;
  plate?: unknown;
  renavam?: unknown;
  brand?: unknown;
  model?: unknown;
  version?: unknown;
  yearFab?: unknown;
  yearModel?: unknown;
  color?: unknown;
  odometerKm?: unknown;
  uf?: unknown;
  crvNumber?: unknown;
  crvSecurityCode?: unknown;
  reason?: unknown;
}

const BEFORE_ENTRY_STATES: readonly string[] = ['EM_AVALIACAO', 'APTIDAO_CONSULTADA'];
const VEHICLE_TEXT_LABELS = { brand: 'Marca', model: 'Modelo', color: 'Cor', version: 'Versão' } as const;
const EDITABLE_VEHICLE_FIELDS = [
  'vinChassi', 'plate', 'renavam', 'brand', 'model', 'version', 'yearFab', 'yearModel', 'color', 'odometerKm', 'uf', 'crvNumber', 'crvSecurityCode',
] as const;
const IDENTITY_FIELDS: readonly string[] = ['vinChassi', 'plate', 'renavam', 'brand', 'model'];

/** Regras do "editar cadastro" (D-85, D-69, matriz da H2), iguais nos dois modos. Nao grava: devolve o proximo estado. */
export function planVehicleEdit(current: RenaveStockVehicle, patch: RenaveVehiclePatch, actorRole: string | null | undefined) {
  const beforeEntry = BEFORE_ENTRY_STATES.includes(current.stockState);
  const manager = actorRole === 'FLEET_MANAGER' || actorRole === 'ADMIN';
  if (!manager && !beforeEntry) {
    throw new RenaveDealerError(403, 'Depois da entrada, só gerente ou dono alteram o cadastro, com motivo. Peça ao gerente da loja.');
  }
  validateVehicleText(patch);
  const has = (k: keyof RenaveVehiclePatch) => patch[k] !== undefined && patch[k] !== null;
  const next: RenaveStockVehicle = { ...current };
  // campo nao enviado nao e revalidado (cadastro antigo nao trava a edicao): os valores de reserva so completam a conferencia
  const specs = validateVehicleSpecs({
    yearFab: has('yearFab') ? patch.yearFab : 2000,
    yearModel: has('yearModel') ? patch.yearModel : 2000,
    color: has('color') ? patch.color : '-',
    odometerKm: has('odometerKm') ? patch.odometerKm : 0,
    uf: has('uf') ? patch.uf : current.uf,
  });
  if (has('yearFab')) next.yearFab = specs.yearFab;
  if (has('yearModel')) next.yearModel = specs.yearModel;
  if (has('color')) next.color = specs.color;
  if (has('odometerKm')) next.odometerKm = specs.odometerKm;
  if (has('uf')) next.uf = specs.uf;
  if (has('vinChassi')) next.vinChassi = normalizeVinChassi(String(patch.vinChassi));
  if (has('plate')) {
    next.plate = String(patch.plate).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (next.plate.length !== 7) throw new RenaveDealerError(422, 'Placa inválida (informe 7 caracteres).');
  }
  if (has('renavam')) {
    next.renavam = String(patch.renavam).replace(/\D/g, '');
    if (next.renavam.length < 9 || next.renavam.length > 11) throw new RenaveDealerError(422, 'RENAVAM inválido (9 a 11 dígitos).');
  }
  for (const k of ['brand', 'model'] as const) {
    if (!has(k)) continue;
    next[k] = String(patch[k]).trim();
    if (!next[k]) throw new RenaveDealerError(422, `${VEHICLE_TEXT_LABELS[k]}: não pode ficar em branco.`);
  }
  if (patch.version !== undefined) next.version = String(patch.version ?? '').trim() || null;
  for (const k of ['brand', 'model', 'color', 'version'] as const) {
    if (next[k] !== current[k] && reasonContainsPersonalDocument(String(next[k] ?? ''))) {
      throw new RenaveDealerError(422, `${VEHICLE_TEXT_LABELS[k]}: não escreva CPF, CNPJ, telefone ou outro número longo.`);
    }
  }
  // CRV e codigo (D-69): vazio nunca apaga; a primeira informacao e livre antes da entrada; trocar e de gerente ou dono
  for (const k of ['crvNumber', 'crvSecurityCode'] as const) {
    const value = has(k) ? String(patch[k]).trim() : '';
    if (!value || value === current[k]) continue;
    if (current[k] && !manager) throw new RenaveDealerError(403, CRV_ALREADY_INFORMED_MESSAGE);
    next[k] = value;
  }
  if (next.vinChassi !== current.vinChassi && !beforeEntry) {
    throw new RenaveDealerError(409, 'Chassi errado depois da entrada se corrige por estorno da entrada.');
  }

  const changed = EDITABLE_VEHICLE_FIELDS.filter((f) => next[f] !== current[f]);
  if (changed.length === 0) throw new RenaveDealerError(422, 'Nada a alterar.');
  // motivo obrigatorio, menos para o balcao antes da entrada; identidade do veiculo exige motivo de qualquer papel
  const identity = changed.some((f) => IDENTITY_FIELDS.includes(f));
  const why = manager || !beforeEntry || identity
    ? checkReason(patch.reason, 'Editar cadastro')
    : checkOptionalReason(patch.reason, 'Editar cadastro');
  if (!why.ok) throw new RenaveDealerError(422, why.error);
  // trocou chassi, placa ou RENAVAM antes da entrada: a aptidao declarada era de outro identificador (achado 23)
  const resetAptitude =
    beforeEntry && current.aptitudeStatus !== 'NAO_CONSULTADA' && (['vinChassi', 'plate', 'renavam'] as const).some((f) => next[f] !== current[f]);
  if (resetAptitude) {
    Object.assign(next, {
      stockState: 'EM_AVALIACAO', aptitudeStatus: 'NAO_CONSULTADA', aptitudeNotes: null, aptitudeCheckedAt: null,
      aptitudeSource: null, aptitudeDeclaredBy: null, aptitudeDeclaredAt: null, hasOpenDebts: false, hasActiveGravame: false,
    });
  }
  // trilha: antes e depois; numero do CRV e codigo de seguranca so como "alterado"
  const changes = Object.fromEntries(
    changed.map((f) => [f, f === 'crvNumber' || f === 'crvSecurityCode' ? { alterado: true } : { antes: current[f], depois: next[f] }]),
  );
  return { next, resetAptitude, reason: why.reason, changes };
}

export async function editStockVehiclePg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  actorRole: string | null | undefined,
  stockVehicleId: string,
  patch: RenaveVehiclePatch,
): Promise<RenaveStockVehicle> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const current = await lockVehicleTx(client, empresaId, stockVehicleId);
    const plan = planVehicleEdit(current, patch, actorRole);
    const n = plan.next;
    // so quando a placa muda: cadastro antigo repetido nao trava o resto da edicao
    if (n.plate !== current.plate) {
      const taken = await client.query(
        `SELECT 1 FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND plate = $2 AND id <> $3 LIMIT 1`,
        [empresaId, n.plate, stockVehicleId],
      );
      if (taken.rows.length > 0) throw new RenaveDealerError(409, PLATE_TAKEN_MESSAGE);
    }
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles
          SET vin_chassi = $3, plate = $4, renavam = $5, brand = $6, model = $7, version = $8, year_fab = $9, year_model = $10,
              color = $11, odometer_km = $12, uf = $13, crv_number = $14, crv_security_code = $15,
              stock_state = CASE WHEN $17::boolean THEN 'EM_AVALIACAO' ELSE stock_state END,
              aptitude_status = CASE WHEN $17::boolean THEN 'NAO_CONSULTADA' ELSE aptitude_status END,
              aptitude_notes = CASE WHEN $17::boolean THEN NULL ELSE aptitude_notes END,
              aptitude_checked_at = CASE WHEN $17::boolean THEN NULL ELSE aptitude_checked_at END,
              aptitude_source = CASE WHEN $17::boolean THEN NULL ELSE aptitude_source END,
              aptitude_declared_by = CASE WHEN $17::boolean THEN NULL ELSE aptitude_declared_by END,
              aptitude_declared_at = CASE WHEN $17::boolean THEN NULL ELSE aptitude_declared_at END,
              has_open_debts = CASE WHEN $17::boolean THEN FALSE ELSE has_open_debts END,
              has_active_gravame = CASE WHEN $17::boolean THEN FALSE ELSE has_active_gravame END,
              updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 AND stock_state = $16
        RETURNING *`,
      [empresaId, stockVehicleId, n.vinChassi, n.plate, n.renavam, n.brand, n.model, n.version, n.yearFab, n.yearModel,
        n.color, n.odometerKm, n.uf, n.crvNumber, n.crvSecurityCode, current.stockState, plan.resetAptitude],
    );
    if (res.rows.length === 0) throw new RenaveDealerError(409, STATE_CHANGED_MESSAGE);
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_VEHICLE_EDITED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { reason: plan.reason, changes: plan.changes, aptitudeReset: plan.resetAptitude },
    });
    return vehicle;
  });
}

export const PREP_AFTER_SALE_WARNING = 'Muda a margem da venda já registrada.';
const AFTER_ENTRY_STATES: readonly string[] = ['EM_ESTOQUE', 'ESTOQUE_VINCULADO', 'VENDIDO_AGUARDANDO_CRV', 'BAIXADO_CRV_EMITIDO'];

export interface RenavePrepCostInput {
  prepCostCents?: unknown;
  purchaseValueCents?: unknown;
  reason?: unknown;
}

/** "Editar preparacao" (D-85): so o preparo; compra, venda, nota, partes e datas se corrigem por estorno ou cancelamento. */
export function planPrepCostEdit(current: RenaveStockVehicle, input: RenavePrepCostInput) {
  if (input?.purchaseValueCents !== undefined) {
    throw new RenaveDealerError(422, 'O valor de compra se corrige só por estorno da entrada e nova entrada.');
  }
  if (typeof input?.prepCostCents !== 'number') throw new RenaveDealerError(422, 'Informe o custo de preparação em centavos (zero ou mais).');
  const { prepCostCents } = validateCostCents({ prepCostCents: input.prepCostCents });
  const why = checkReason(input.reason, 'Editar preparação');
  if (!why.ok) throw new RenaveDealerError(422, why.error);
  if (!AFTER_ENTRY_STATES.includes(current.stockState)) {
    throw new RenaveDealerError(409, 'O custo de preparação é informado na entrada do veículo.');
  }
  if (prepCostCents === current.prepCostCents) throw new RenaveDealerError(422, 'Nada a alterar.');
  const sold = current.stockState === 'VENDIDO_AGUARDANDO_CRV' || current.stockState === 'BAIXADO_CRV_EMITIDO';
  return { prepCostCents, reason: why.reason, avisos: sold ? [PREP_AFTER_SALE_WARNING] : [] };
}

export async function editPrepCostPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: RenavePrepCostInput,
): Promise<{ vehicle: RenaveStockVehicle; avisos?: string[] }> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const current = await lockVehicleTx(client, empresaId, stockVehicleId);
    const plan = planPrepCostEdit(current, input);
    const res = await client.query(
      `UPDATE frotas.renave_stock_vehicles SET prep_cost_cents = $3, updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2 RETURNING *`,
      [empresaId, stockVehicleId, plan.prepCostCents],
    );
    const vehicle = mapVehicleRow(res.rows[0] as Record<string, unknown>);
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_PREP_COST_EDITED',
      entityType: 'renave_stock_vehicles',
      entityId: vehicle.id,
      payload: { reason: plan.reason, before: current.prepCostCents, after: plan.prepCostCents },
    });
    return plan.avisos.length ? { vehicle, avisos: plan.avisos } : { vehicle };
  });
}

export async function upsertUfFeeConfigPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: RenaveUfFeeConfig,
): Promise<RenaveUfFeeConfig> {
  const fees = validateUfFeeInput(input);
  const uf = fees.uf;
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
        fees.serproOpFeeCents,
        fees.integratorFeeCents,
        fees.detranTransferFeeCents,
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
    return fees;
  });
}

export async function getElectronicBookArt330Pg(
  appPool: PgPoolLike,
  empresaId: number,
) {
  const overview = await getRenaveDealerOverviewPg(appPool, empresaId);
  // Livro completo: consulta propria sem LIMIT (o overview corta em 100 operacoes)
  const book = await listBookArt330Pg(appPool, empresaId, null);
  return {
    legalBasis: 'Art. 330 do CTB + Resolucao CONTRAN 1.026/2026 (Livro Eletronico RENAVE)',
    generatedAtIso: new Date().toISOString(),
    pilotUf: overview.pilotUf,
    totalVehicles: overview.vehicles.length,
    totalOperations: book.total,
    divergences: overview.divergences,
    entries: book.entries,
  };
}

export interface RenaveBookEntry {
  id: string;
  occurredAt: string;
  operationType: RenaveOperationType;
  legalTitle: RenaveLegalTitle | null;
  status: RenaveOperationStatus;
  protocolId: string | null;
  /** Provedor que gravou a operacao; SERPRO_HOMOLOG = simulado (nada enviado). */
  providerId: string;
  vinChassi: string;
  plate: string;
  model: string;
  nfeNumber: string | null;
  nfeKey: string | null;
  valueCents: number;
  operatorUserId: string;
  /** So em CANCELAMENTO: a operacao cancelada. */
  cancelsOperationId: string | null;
  cancelledByOperationId: string | null;
  cancelledByUserId: string | null;
  cancelledAt: string | null;
  /** "cancelada por ... em ..." / "cancela a operacao ..."; nulo = sem cancelamento. */
  situation: string | null;
}

const BOOK_TARGET_LABEL: Partial<Record<RenaveOperationType, string>> = {
  ENTRADA_USADO: 'a entrada',
  ENTRADA_PROPRIO: 'a entrada',
  SAIDA_VENDA: 'a venda',
  CONFIRMACAO_CRV: 'a confirmação da transferência',
};
const storeDateTime = (iso: string): string =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

/** Situacao em portugues claro (sem identificador interno), no fuso da loja; nulo = sem cancelamento. */
export function bookSituation(e: {
  cancelsOperationId: string | null;
  target?: { operationType: RenaveOperationType; occurredAt: string } | null;
  cancelledByName?: string | null;
  cancelledAt: string | null;
}): string | null {
  if (e.cancelsOperationId) {
    if (!e.target) return 'cancela uma operação anterior';
    return `cancela ${BOOK_TARGET_LABEL[e.target.operationType] ?? 'a operação'} de ${storeDateTime(e.target.occurredAt)}`;
  }
  if (!e.cancelledAt) return null;
  return `cancelada por ${e.cancelledByName || 'usuário da loja'} em ${storeDateTime(e.cancelledAt)}`;
}

/** Livro do art. 330: consulta propria (sem LIMIT fixo). page = null devolve TODAS as operacoes. */
export async function listBookArt330Pg(
  appPool: PgPoolLike,
  empresaId: number,
  page: { limit: number; offset: number } | null,
): Promise<{ total: number; entries: RenaveBookEntry[] }> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const cnt = await client.query(
      `SELECT count(*)::int AS n FROM frotas.renave_operations_queue WHERE empresa_id = $1`,
      [empresaId],
    );
    // identidade pelo retrato da operacao (D-88): trocar a placa depois nao reescreve o passado. Lista TUDO (art. 330)
    const base = `SELECT o.id, o.occurred_at, o.operation_type, o.legal_title, o.status, o.protocol_id, o.provider_id,
              o.nfe_number, o.nfe_key, o.operation_value_cents, o.operator_user_id, o.cancels_operation_id,
              o.vehicle_vin_snapshot, o.vehicle_plate_snapshot, o.vehicle_brand_snapshot, o.vehicle_model_snapshot,
              c.id AS cancelled_by_id, c.operator_user_id AS cancelled_by_user, c.occurred_at AS cancelled_at,
              NULLIF(TRIM(CONCAT(u.nome, ' ', u.sobrenome)), '') AS cancelled_by_name,
              x.operation_type AS target_type, x.occurred_at AS target_at
         FROM frotas.renave_operations_queue o
         LEFT JOIN frotas.renave_operations_queue c ON c.empresa_id = o.empresa_id AND c.cancels_operation_id = o.id AND c.status = 'CONFIRMADA'
         LEFT JOIN frotas.usuarios u ON u.empresa_id = c.empresa_id AND u.id = c.operator_user_id
         LEFT JOIN frotas.renave_operations_queue x ON x.empresa_id = o.empresa_id AND x.id = o.cancels_operation_id
        WHERE o.empresa_id = $1
        ORDER BY o.occurred_at DESC, o.id`;
    const res = page
      ? await client.query(`${base} LIMIT $2 OFFSET $3`, [empresaId, page.limit, page.offset])
      : await client.query(base, [empresaId]);
    return {
      total: Number((cnt.rows[0] as { n?: number })?.n ?? 0),
      entries: res.rows.map((r) => {
        const x = r as Record<string, unknown>;
        const cancel = {
          cancelsOperationId: x.cancels_operation_id ? String(x.cancels_operation_id) : null,
          cancelledByOperationId: x.cancelled_by_id ? String(x.cancelled_by_id) : null,
          cancelledByUserId: x.cancelled_by_user ? String(x.cancelled_by_user) : null,
          cancelledAt: x.cancelled_at ? new Date(String(x.cancelled_at)).toISOString() : null,
        };
        return {
          id: String(x.id),
          occurredAt: new Date(String(x.occurred_at)).toISOString(),
          operationType: x.operation_type as RenaveOperationType,
          legalTitle: x.legal_title ? (x.legal_title as RenaveLegalTitle) : null,
          status: x.status as RenaveOperationStatus,
          protocolId: x.protocol_id ? String(x.protocol_id) : null,
          providerId: x.provider_id ? String(x.provider_id) : 'SERPRO_HOMOLOG',
          vinChassi: x.vehicle_vin_snapshot ? String(x.vehicle_vin_snapshot) : '',
          plate: x.vehicle_plate_snapshot ? String(x.vehicle_plate_snapshot) : '',
          model: `${String(x.vehicle_brand_snapshot ?? '')} ${String(x.vehicle_model_snapshot ?? '')}`.trim(),
          nfeNumber: x.nfe_number ? String(x.nfe_number) : null,
          nfeKey: x.nfe_key ? String(x.nfe_key).trim() : null,
          valueCents: Number(x.operation_value_cents ?? 0),
          operatorUserId: String(x.operator_user_id),
          ...cancel,
          situation: bookSituation({
            ...cancel,
            cancelledByName: x.cancelled_by_name ? String(x.cancelled_by_name) : null,
            target: x.target_type
              ? { operationType: x.target_type as RenaveOperationType, occurredAt: new Date(String(x.target_at)).toISOString() }
              : null,
          }),
        };
      }),
    };
  });
}

export async function setListedPricePg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  stockVehicleId: string,
  input: { priceCents?: unknown; reason?: unknown },
): Promise<RenaveListedPriceChange> {
  const { priceCents, reason } = validateListedPriceInput(input);
  return withTenantContext(appPool, empresaId, async (client) => {
    const cur = await client.query(
      `SELECT stock_state, listed_price_cents FROM frotas.renave_stock_vehicles
        WHERE empresa_id = $1 AND id = $2 FOR UPDATE`,
      [empresaId, stockVehicleId],
    );
    if (cur.rows.length === 0) throw new RenaveDealerError(404, 'Veículo não encontrado.');
    const row = cur.rows[0] as Record<string, unknown>;
    if (VEHICLE_LEFT_YARD_STATES.includes(String(row.stock_state))) {
      throw new RenaveDealerError(422, 'O veículo já saiu do pátio: o preço anunciado não pode mais ser alterado.');
    }
    const previous = row.listed_price_cents !== null && row.listed_price_cents !== undefined ? Number(row.listed_price_cents) : null;
    await client.query(
      `UPDATE frotas.renave_stock_vehicles SET listed_price_cents = $3, updated_at = NOW()
        WHERE empresa_id = $1 AND id = $2`,
      [empresaId, stockVehicleId, priceCents],
    );
    const id = `rph_${crypto.randomUUID().slice(0, 12)}`;
    const hist = await client.query(
      `INSERT INTO frotas.renave_stock_price_history (
         id, empresa_id, stock_vehicle_id, previous_price_cents, new_price_cents, reason, changed_by_user_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING changed_at`,
      [id, empresaId, stockVehicleId, previous, priceCents, reason, actorUserId],
    );
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'RENAVE_LISTED_PRICE_CHANGED',
      entityType: 'renave_stock_vehicles',
      entityId: stockVehicleId,
      payload: { previousPriceCents: previous, newPriceCents: priceCents },
    });
    return {
      id,
      stockVehicleId,
      previousPriceCents: previous,
      newPriceCents: priceCents,
      reason,
      changedByUserId: actorUserId,
      changedAt: new Date(String((hist.rows[0] as Record<string, unknown>).changed_at)).toISOString(),
    };
  });
}

/**
 * Servico em memoria para testes de integracao sem banco Postgres (espelha 100% as regras do PG).
 */
export interface RenaveDocumentDeclaration { tenantId: string; accessKey: string; direction: 'ENTRADA' | 'SAIDA'; actor: string; vehicleId: string; operationId: string }
export interface RenaveDocumentUnlink { tenantId: string; operationId: string; cancellationId: string; actor: string }
/**
 * `onDocument`: gancho do modo local para o modulo fiscal (documento declarado so pela chave); `onCancel` solta o documento
 * da operacao cancelada; `linkedDocument` diz a que veiculo/operacao a chave de saida ja esta ligada.
 */
export function createInMemoryRenaveDealerService(
  hooks: {
    onDocument?: (d: RenaveDocumentDeclaration) => void;
    onCancel?: (c: RenaveDocumentUnlink) => void;
    linkedDocument?: (tenantId: string, accessKey: string) => { vehicleId: string | null; operationId: string | null } | null;
  } = {},
) {
  const peopleByTenant = new Map<string, RenaveDealerPerson[]>();
  const vehiclesByTenant = new Map<string, RenaveStockVehicle[]>();
  const opsByTenant = new Map<string, RenaveOperationRecord[]>();
  const feesByTenant = new Map<string, Map<string, RenaveUfFeeConfig>>();
  const priceHistoryByTenant = new Map<string, RenaveListedPriceChange[]>();

  const getList = <T>(m: Map<string, T[]>, k: string): T[] => {
    if (!m.has(k)) m.set(k, []);
    return m.get(k)!;
  };

  /** Operacao nova do modo local, ja com o retrato do veiculo (o que o gatilho da 016 faz no PostgreSQL). */
  const addOp = (
    tenantId: string,
    v: RenaveStockVehicle,
    actorUserId: string,
    data: Partial<RenaveOperationRecord> & Pick<RenaveOperationRecord, 'idempotencyKey' | 'operationType'>,
  ): RenaveOperationRecord => {
    const now = new Date().toISOString();
    const op: RenaveOperationRecord = {
      id: `rop_${crypto.randomUUID().slice(0, 12)}`,
      stockVehicleId: v.id,
      legalTitle: null,
      providerId: 'SERPRO_HOMOLOG',
      status: 'CONFIRMADA',
      operationValueCents: 0,
      nfeNumber: null,
      nfeKey: null,
      protocolId: null,
      httpStatus: 200,
      errorMessageUser: null,
      traceLogId: null,
      operatorUserId: actorUserId,
      attempts: 1,
      occurredAt: now,
      updatedAt: now,
      cancelsOperationId: null,
      vehicleSnapshot: { vinChassi: v.vinChassi, plate: v.plate, brand: v.brand, model: v.model },
      ...data,
    };
    getList(opsByTenant, tenantId).unshift(op);
    return op;
  };
  const findVehicle = (tenantId: string, vehicleId: string): RenaveStockVehicle => {
    const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
    if (!v) throw new RenaveDealerError(404, VEHICLE_NOT_FOUND_MESSAGE);
    return v;
  };
  const refuseCancelled = (tenantId: string, operationId: string) => {
    if (cancellationsByOperation(getList(opsByTenant, tenantId)).has(operationId)) {
      throw new RenaveDealerError(409, IDEMPOTENCY_CANCELLED_MESSAGE);
    }
  };

  return {
    getOverview(tenantId: string, pilotUf: string | null, dealerCnaePrincipal: string | null, integratorProvider: string, ufConfigured = false): RenaveDealerOverview {
      const uf = pilotUf || null;
      const feeMap = feesByTenant.get(tenantId);
      const ufFeeConfig = uf ? (feeMap?.get(uf) ?? buildDefaultUfFeeConfig(uf)) : null;
      return computeOverviewFromCollections({
        pilotUf: uf,
        dealerCnaePrincipal,
        integratorProvider,
        ufConfigured,
        hasActiveCertA1: true,
        vehicles: getList(vehiclesByTenant, tenantId),
        operations: getList(opsByTenant, tenantId),
        ufFeeConfig,
      });
    },
    /** So cria (D-71r): documento ja cadastrado = 409. A alteracao e `updatePerson`. */
    upsertPerson(tenantId: string, input: RenavePersonInput): RenaveDealerPerson & { avisos?: string[] } {
      validatePersonText(input);
      if (input.personType !== 'PF' && input.personType !== 'PJ') throw new RenaveDealerError(422, 'Tipo de pessoa inválido (PF ou PJ).');
      const { doc, dvOk } = checkPersonDocument(input.personType, input.document);
      if (!input.fullName?.trim()) throw new RenaveDealerError(422, 'Informe o nome completo ou razão social.');
      const list = getList(peopleByTenant, tenantId);
      if (list.some((p) => p.document === doc)) throw new RenaveDealerError(409, PERSON_EXISTS_MESSAGE);
      if (!dvOk) throw personDvRefusal(input.personType);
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
      return { ...rec };
    },
    updatePerson(tenantId: string, actorRole: string | null | undefined, personId: string, input: RenavePersonPatch): RenaveDealerPerson & { avisos?: string[] } {
      const list = getList(peopleByTenant, tenantId);
      const current = list.find((p) => p.id === personId);
      if (!current) throw new RenaveDealerError(404, 'Pessoa não encontrada nesta loja.');
      const patch = applyPersonPatch(current, input, actorRole);
      if (patch.documentChanged && list.some((p) => p.id !== personId && p.document === patch.next.document)) {
        throw new RenaveDealerError(409, PERSON_DOCUMENT_TAKEN_MESSAGE);
      }
      Object.assign(current, patch.next);
      return { ...current, ...(patch.avisos.length ? { avisos: patch.avisos } : {}) };
    },
    createVehicle(tenantId: string, input: Parameters<typeof createStockVehicleEvaluationPg>[3]): RenaveStockVehicle {
      validateNewVehicleText(input);
      const vin = normalizeVinChassi(input.vinChassi);
      const plate = (input.plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const renavam = (input.renavam || '').replace(/\D/g, '');
      if (plate.length !== 7) throw new RenaveDealerError(422, 'Placa inválida (informe 7 caracteres).');
      const specs = validateVehicleSpecs(input);
      refuseCostsOnVehicleCreate(input);
      const now = new Date().toISOString();
      const rec: RenaveStockVehicle = {
        id: `rnv_${crypto.randomUUID().slice(0, 12)}`,
        vinChassi: vin,
        plate,
        renavam,
        brand: input.brand.trim(),
        model: input.model.trim(),
        version: input.version?.trim() || null,
        yearFab: specs.yearFab,
        yearModel: specs.yearModel,
        color: specs.color,
        odometerKm: specs.odometerKm,
        crvNumber: input.crvNumber?.trim() || null,
        crvType: input.crvType ?? 'DIGITAL',
        crvSecurityCode: input.crvSecurityCode?.trim() || null,
        uf: specs.uf,
        stockState: 'EM_AVALIACAO',
        renaveAnnotation: null,
        aptitudeStatus: 'NAO_CONSULTADA',
        aptitudeNotes: null,
        aptitudeCheckedAt: null,
        entryTitle: null,
        sellerPersonId: null,
        buyerPersonId: null,
        purchaseValueCents: 0,
        prepCostCents: 0,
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
        stockEntryAt: null,
        stockEntryAtSource: null,
        readyForSaleAt: null,
        readyForSaleAtSource: null,
        soldAt: null,
        soldAtSource: null,
        listedPriceCents: null,
        aptitudeSource: null,
        aptitudeDeclaredBy: null,
        aptitudeDeclaredAt: null,
        createdAt: now,
        updatedAt: now,
      };
      getList(vehiclesByTenant, tenantId).unshift(rec);
      return rec;
    },
    runAptitude(tenantId: string, actorUserId: string, vehicleId: string, input: { hasOpenDebts?: boolean; hasActiveGravame?: boolean; notes?: string; aptitudeSource?: string }) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veículo não encontrado.');
      const declared = validateAptitudeInput(input);
      v.hasOpenDebts = declared.hasDebts;
      v.hasActiveGravame = declared.hasGravame;
      v.aptitudeSource = declared.source;
      v.aptitudeDeclaredBy = actorUserId;
      v.aptitudeDeclaredAt = new Date().toISOString();
      v.aptitudeStatus = v.hasOpenDebts ? 'BLOQUEADO_DEBITO' : v.hasActiveGravame ? 'BLOQUEADO_RESTRICAO' : 'APTO';
      v.aptitudeNotes = declared.notes || (v.aptitudeStatus === 'APTO' ? 'Aptidão limpa.' : 'Bloqueado por débito/restrição.');
      v.aptitudeCheckedAt = new Date().toISOString();
      if (v.aptitudeStatus === 'APTO' && v.stockState === 'EM_AVALIACAO') v.stockState = 'APTIDAO_CONSULTADA';
      const op = addOp(tenantId, v, actorUserId, {
        idempotencyKey: `apt_${v.id}_${Date.now()}`,
        operationType: 'CONSULTA_APTIDAO',
        status: v.aptitudeStatus === 'APTO' ? 'CONFIRMADA' : 'REJEITADA_COM_CRITICA',
        protocolId: `SIM-APT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        httpStatus: v.aptitudeStatus === 'APTO' ? 200 : 422,
        errorMessageUser: v.aptitudeStatus === 'APTO' ? null : v.aptitudeNotes,
      });
      return { vehicle: v, operation: op };
    },
    submitEntry(tenantId: string, actorUserId: string, vehicleId: string, input: Parameters<typeof submitRenaveStockEntryPg>[4], opts: { allowRepurchase?: boolean } = {}) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veículo não encontrado.');
      validateEntryText(input);
      const costs = validateEntryCosts(input);
      const clientKey = checkClientIdempotencyKey(input.idempotencyKey);
      const isOwn = input.entryMode === 'VEICULO_PROPRIO';
      const informedEntryAt = parseInformedInstant(input.stockEntryAt, 'Data de entrada no estoque');
      const informedReadyAt = parseInformedInstant(input.readyForSaleAt, 'Data de pronto para venda');
      const legalTitle: RenaveLegalTitle = isOwn ? 'ENTRADA_VEICULO_PROPRIO' : 'COMPRA';
      const validatedKey = isOwn ? null : validateNfeAccessKey44(input.nfeEntryKey || '');
      if (!isOwn && (!input.sellerPersonId || !input.nfeEntryNumber?.trim())) {
        throw new RenaveDealerError(422, 'Compra de usado exige vendedor e número da NF-e.');
      }
      const newCycle = startsNewStockCycle(v);
      const tenantOps = getList(opsByTenant, tenantId);
      const entryCount = tenantOps.filter((o) => o.stockVehicleId === v.id && (o.operationType === 'ENTRADA_USADO' || o.operationType === 'ENTRADA_PROPRIO')).length;
      const idemKey = clientKey || (entryCount === 0 ? `ent_${v.id}_${legalTitle}` : `ent_${v.id}_${legalTitle}_n${entryCount + 1}`);
      // mesmo comportamento do PG: chave ja usada devolve a operacao (se nao foi cancelada) antes das regras de estado
      const found = tenantOps.find((o) => o.idempotencyKey === idemKey);
      if (found) {
        if (found.stockVehicleId !== v.id) throw new RenaveDealerError(409, IDEMPOTENCY_OTHER_VEHICLE_MESSAGE);
        refuseCancelled(tenantId, found.id);
        return { vehicle: v, operation: found };
      }
      if (opts.allowRepurchase === false && startsNewStockCycle(v)) throw new RenaveDealerError(409, REPURCHASE_REFUSED_MESSAGE);
      if (v.stockState === 'EM_ESTOQUE' || v.stockState === 'ESTOQUE_VINCULADO') {
        throw new RenaveDealerError(409, entryRefusalMessage(v.stockState));
      }
      if (v.aptitudeStatus !== 'APTO') {
        throw new RenaveDealerError(422, 'Realize Consulta de Aptidão limpa (APTO) antes da entrada.');
      }
      const protocol = `SIM-ENT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      v.stockState = 'EM_ESTOQUE';
      v.renaveAnnotation = 'VEICULO_EM_ESTOQUE';
      v.entryTitle = legalTitle;
      v.sellerPersonId = isOwn ? null : input.sellerPersonId ?? null;
      v.purchaseValueCents = costs.purchaseValueCents;
      v.prepCostCents = costs.prepCostCents;
      v.nfeEntryNumber = isOwn ? null : input.nfeEntryNumber?.trim() || null;
      v.nfeEntryKey = validatedKey;
      v.renaveStockCode = `SIM-EST-${v.uf}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      v.renaveEntryProtocol = protocol;
      v.updatedAt = new Date().toISOString();
      const entryDate = resolveGarageDate(
        newCycle ? null : { value: v.stockEntryAt, source: v.stockEntryAtSource },
        informedEntryAt ? { value: informedEntryAt, source: 'INFORMADA' } : { value: v.updatedAt, source: 'DERIVADA' },
      );
      v.stockEntryAt = entryDate.value as string;
      v.stockEntryAtSource = entryDate.source;
      const readyDate = resolveGarageDate(
        newCycle ? null : { value: v.readyForSaleAt, source: v.readyForSaleAtSource },
        { value: informedReadyAt, source: 'INFORMADA' },
      );
      if (newCycle) {
        v.soldAt = null;
        v.soldAtSource = null;
        v.readyForSaleAt = null;
        v.readyForSaleAtSource = null;
      }
      if (readyDate.value) {
        v.readyForSaleAt = readyDate.value as string;
        v.readyForSaleAtSource = readyDate.source;
      }
      const op = addOp(tenantId, v, actorUserId, {
        idempotencyKey: idemKey,
        operationType: isOwn ? 'ENTRADA_PROPRIO' : 'ENTRADA_USADO',
        legalTitle,
        operationValueCents: v.purchaseValueCents,
        nfeNumber: v.nfeEntryNumber,
        nfeKey: validatedKey,
        protocolId: protocol,
        occurredAt: v.updatedAt,
        updatedAt: v.updatedAt,
      });
      if (validatedKey) hooks.onDocument?.({ tenantId, accessKey: validatedKey, direction: 'ENTRADA', actor: actorUserId, vehicleId: v.id, operationId: op.id });
      const avisos = garageEntryWarnings(isOwn, input.nfeEntryKey);
      return avisos.length ? { vehicle: v, operation: op, avisos } : { vehicle: v, operation: op };
    },
    submitSaleExit(tenantId: string, actorUserId: string, vehicleId: string, input: Parameters<typeof submitRenaveSaleExitPg>[4], opts: { actorRole?: string | null; belowCostReason?: unknown; storeDocuments?: readonly string[] } = {}) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veículo não encontrado.');
      validateSaleText(input);
      const validatedKey = validateNfeAccessKey44(input.nfeExitKey || '');
      const informedSoldAt = parseInformedInstant(input.soldAt, 'Data da venda');
      const saleValueCents = validateSaleValueCents(input.saleValueCents);
      const clientSaleKey = checkClientIdempotencyKey(input.idempotencyKey);
      checkSaleKeyIssuer(validatedKey, opts.storeDocuments);
      const tenantOps = getList(opsByTenant, tenantId);
      const saleCount = tenantOps.filter((o) => o.stockVehicleId === v.id && o.operationType === 'SAIDA_VENDA').length;
      const idemBase = `sai_${v.id}_${validatedKey.slice(-8)}`;
      const idemKey = clientSaleKey || (saleCount === 0 ? idemBase : `${idemBase}_n${saleCount + 1}`);
      const found = tenantOps.find((o) => o.idempotencyKey === idemKey);
      if (found) {
        if (found.stockVehicleId !== v.id) throw new RenaveDealerError(409, IDEMPOTENCY_OTHER_VEHICLE_MESSAGE);
        refuseCancelled(tenantId, found.id);
        return { vehicle: v, operation: found };
      }
      if (v.stockState === 'ESTOQUE_VINCULADO') {
        throw new RenaveDealerError(422, 'Saída bloqueada: veículo em ESTOQUE_VINCULADO.');
      }
      if (v.stockState !== 'EM_ESTOQUE') {
        throw new RenaveDealerError(422, `Veículo precisa estar EM_ESTOQUE (atual: ${v.stockState}).`);
      }
      if (v.hasActiveGravame || v.hasOpenDebts) {
        throw new RenaveDealerError(422, 'Saída bloqueada: existe gravame ativo ou débito pendente no veículo.');
      }
      const { crvNum, crvSec } = resolveSaleCrv(v, input);
      if (!crvNum || !crvSec) throw new RenaveDealerError(422, 'CRV e código de segurança obrigatórios (Art. 18).');
      assessSaleCost(v, saleValueCents, opts);
      const effective = effectiveOperations(tenantOps);
      const linked = hooks.linkedDocument?.(tenantId, validatedKey) ?? null;
      if (
        effective.some((o) => o.operationType === 'SAIDA_VENDA' && o.nfeKey === validatedKey) ||
        (linked && ((linked.vehicleId && linked.vehicleId !== v.id) || effective.some((o) => o.id === linked.operationId)))
      ) {
        throw new RenaveDealerError(409, SALE_KEY_IN_USE_MESSAGE);
      }
      const protocol = `SIM-SAI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
      v.stockState = 'VENDIDO_AGUARDANDO_CRV';
      v.buyerPersonId = input.buyerPersonId;
      v.saleValueCents = saleValueCents;
      v.nfeExitNumber = input.nfeExitNumber.trim();
      v.nfeExitKey = validatedKey;
      v.crvNumber = crvNum;
      v.crvSecurityCode = crvSec;
      v.renaveExitProtocol = protocol;
      v.updatedAt = new Date().toISOString();
      const soldDate = resolveGarageDate(
        { value: v.soldAt, source: v.soldAtSource },
        informedSoldAt ? { value: informedSoldAt, source: 'INFORMADA' } : { value: v.updatedAt, source: 'DERIVADA' },
      );
      v.soldAt = soldDate.value as string;
      v.soldAtSource = soldDate.source;
      const op = addOp(tenantId, v, actorUserId, {
        idempotencyKey: idemKey,
        operationType: 'SAIDA_VENDA',
        legalTitle: 'VENDA',
        operationValueCents: v.saleValueCents,
        nfeNumber: v.nfeExitNumber,
        nfeKey: validatedKey,
        protocolId: protocol,
        occurredAt: v.updatedAt,
        updatedAt: v.updatedAt,
      });
      hooks.onDocument?.({ tenantId, accessKey: validatedKey, direction: 'SAIDA', actor: actorUserId, vehicleId: v.id, operationId: op.id });
      return { vehicle: v, operation: op };
    },
    confirmCrv(tenantId: string, actorUserId: string, vehicleId: string, input: { newCrvIssuedAt?: unknown; evidenceNote?: unknown }) {
      const { newCrvIssuedAt } = validateCrvConfirmation(input);
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v || v.stockState !== 'VENDIDO_AGUARDANDO_CRV') throw new RenaveDealerError(422, CRV_CONFIRM_STATE_MESSAGE);
      v.stockState = 'BAIXADO_CRV_EMITIDO';
      v.renaveAnnotation = null;
      v.newCrvIssuedAt = newCrvIssuedAt;
      v.updatedAt = new Date().toISOString();
      addOp(tenantId, v, actorUserId, {
        idempotencyKey: `crv_${v.id}_${crypto.randomUUID().slice(0, 12)}`,
        operationType: 'CONFIRMACAO_CRV',
        protocolId: `SIM-CRV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      });
      return v;
    },
    flagLinked(tenantId: string, vehicleId: string, reason: string, kind: unknown) {
      const flag = validateFlagLinked(reason, kind);
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v || v.stockState !== 'EM_ESTOQUE') {
        throw new RenaveDealerError(422, 'Somente veículos EM_ESTOQUE podem virar ESTOQUE_VINCULADO.');
      }
      v.stockState = 'ESTOQUE_VINCULADO';
      v.renaveAnnotation = 'VEICULO_EM_ESTOQUE_VINCULADO';
      v.hasOpenDebts = v.hasOpenDebts || flag.kind === 'DEBITO';
      v.hasActiveGravame = v.hasActiveGravame || flag.kind === 'RESTRICAO';
      v.updatedAt = new Date().toISOString();
      return v;
    },
    regularizeLinked(tenantId: string, actorUserId: string, vehicleId: string, input: RenaveRegularizeInput) {
      const data = validateRegularizeInput(input);
      const v = findVehicle(tenantId, vehicleId);
      if (v.stockState !== 'ESTOQUE_VINCULADO') throw new RenaveDealerError(409, NOT_LINKED_MESSAGE);
      const now = new Date().toISOString();
      Object.assign(v, {
        ...regularizedState(data), hasOpenDebts: data.hasDebts, hasActiveGravame: data.hasGravame,
        aptitudeStatus: data.aptitudeStatus, aptitudeSource: data.source, aptitudeDeclaredBy: actorUserId, aptitudeDeclaredAt: now,
        aptitudeCheckedAt: now, updatedAt: now,
      });
      return v;
    },
    cancelOperation(tenantId: string, actorUserId: string, vehicleId: string, kind: RenaveUndoKind, input: { reason?: unknown }): RenaveUndoResult {
      const why = checkReason(input?.reason, UNDO_LABEL[kind]);
      if (!why.ok) throw new RenaveDealerError(422, why.error);
      const v = findVehicle(tenantId, vehicleId);
      refuseUndoByState(kind, v.stockState);
      // a lista guarda a operacao mais nova primeiro
      const effective = effectiveOperations(getList(opsByTenant, tenantId)).filter((o) => o.stockVehicleId === v.id);
      if (kind === 'ENTRADA' && effective.some((o) => o.operationType === 'SAIDA_VENDA')) {
        throw new RenaveDealerError(409, REPURCHASE_UNDO_MESSAGE);
      }
      const original = effective.find((o) => UNDO_TARGET_TYPES[kind].includes(o.operationType));
      if (!original) throw new RenaveDealerError(409, UNDO_MISSING[kind]);
      const now = new Date().toISOString();
      if (kind === 'ENTRADA') {
        Object.assign(v, {
          stockState: v.aptitudeStatus === 'APTO' ? 'APTIDAO_CONSULTADA' : 'EM_AVALIACAO', renaveAnnotation: null, entryTitle: null,
          sellerPersonId: null, purchaseValueCents: 0, prepCostCents: 0, nfeEntryNumber: null, nfeEntryKey: null, sellerSignedAt: null,
          renaveStockCode: null, renaveEntryProtocol: null, stockEntryAt: null, stockEntryAtSource: null, readyForSaleAt: null,
          readyForSaleAtSource: null, updatedAt: now,
        });
      } else if (kind === 'VENDA') {
        Object.assign(v, {
          stockState: 'EM_ESTOQUE', renaveAnnotation: 'VEICULO_EM_ESTOQUE', buyerPersonId: null, saleValueCents: null,
          nfeExitNumber: null, nfeExitKey: null, atpvSignedAt: null, renaveExitProtocol: null, soldAt: null, soldAtSource: null,
          newCrvIssuedAt: null, updatedAt: now,
        });
      } else {
        Object.assign(v, { stockState: 'VENDIDO_AGUARDANDO_CRV', renaveAnnotation: 'VEICULO_EM_ESTOQUE', newCrvIssuedAt: null, updatedAt: now });
      }
      const operation = addOp(tenantId, v, actorUserId, {
        idempotencyKey: `cnc_${original.id}`,
        operationType: 'CANCELAMENTO',
        legalTitle: original.legalTitle,
        protocolId: `SIM-CNC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        cancelsOperationId: original.id,
      });
      hooks.onCancel?.({ tenantId, operationId: original.id, cancellationId: operation.id, actor: actorUserId });
      return { vehicle: v, operation, cancelledOperationId: original.id, aviso: GARAGE_CANCEL_NOTICE };
    },
    editVehicle(tenantId: string, actorRole: string | null | undefined, vehicleId: string, patch: RenaveVehiclePatch) {
      const v = findVehicle(tenantId, vehicleId);
      const plan = planVehicleEdit(v, patch, actorRole);
      if (plan.next.plate !== v.plate && getList(vehiclesByTenant, tenantId).some((x) => x.id !== v.id && x.plate === plan.next.plate)) {
        throw new RenaveDealerError(409, PLATE_TAKEN_MESSAGE);
      }
      if (getList(vehiclesByTenant, tenantId).some((x) => x.id !== v.id && x.vinChassi === plan.next.vinChassi)) {
        throw new RenaveDealerError(409, 'Chassi já cadastrado nesta loja: abra a ficha do veículo.');
      }
      Object.assign(v, plan.next, { updatedAt: new Date().toISOString() });
      return v;
    },
    editPrepCost(tenantId: string, vehicleId: string, input: RenavePrepCostInput) {
      const v = findVehicle(tenantId, vehicleId);
      const plan = planPrepCostEdit(v, input);
      v.prepCostCents = plan.prepCostCents;
      v.updatedAt = new Date().toISOString();
      return plan.avisos.length ? { vehicle: v, avisos: plan.avisos } : { vehicle: v };
    },
    getVehicles(tenantId: string): RenaveStockVehicle[] {
      return getList(vehiclesByTenant, tenantId);
    },
    getPeople(tenantId: string): RenaveDealerPerson[] {
      return getList(peopleByTenant, tenantId);
    },
    getOperations(tenantId: string): RenaveOperationRecord[] {
      return getList(opsByTenant, tenantId);
    },
    getPriceHistory(tenantId: string, vehicleId: string): RenaveListedPriceChange[] {
      return (priceHistoryByTenant.get(tenantId) ?? []).filter((h) => h.stockVehicleId === vehicleId);
    },
    setListedPrice(tenantId: string, actorUserId: string, vehicleId: string, input: { priceCents?: unknown; reason?: unknown }): RenaveListedPriceChange {
      const { priceCents, reason } = validateListedPriceInput(input);
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veículo não encontrado.');
      if (VEHICLE_LEFT_YARD_STATES.includes(v.stockState)) {
        throw new RenaveDealerError(422, 'O veículo já saiu do pátio: o preço anunciado não pode mais ser alterado.');
      }
      const change: RenaveListedPriceChange = {
        id: `rph_${crypto.randomUUID().slice(0, 12)}`,
        stockVehicleId: v.id,
        previousPriceCents: v.listedPriceCents,
        newPriceCents: priceCents,
        reason,
        changedByUserId: actorUserId,
        changedAt: new Date().toISOString(),
      };
      v.listedPriceCents = priceCents;
      v.updatedAt = change.changedAt;
      if (!priceHistoryByTenant.has(tenantId)) priceHistoryByTenant.set(tenantId, []);
      priceHistoryByTenant.get(tenantId)!.push(change);
      return change;
    },
    upsertUfFees(tenantId: string, input: RenaveUfFeeConfig) {
      const cfg = validateUfFeeInput(input);
      if (!feesByTenant.has(tenantId)) feesByTenant.set(tenantId, new Map());
      feesByTenant.get(tenantId)!.set(cfg.uf, cfg);
      return cfg;
    },
  };
}
