import crypto from 'node:crypto';
import { BRL_MAX_CENTS } from '../../../../packages/shared-domain/src/brl-money.ts';
import { resolveGarageDate } from '../../../../packages/shared-domain/src/garage-indicators.ts';
import { isValidCnpj, isValidCpf, normalizeCnpjAlfanumerico } from '../../../../packages/shared-domain/src/value-objects/br-validators.ts';
import { checkOptionalReason, checkReason } from '../../../../packages/shared-domain/src/personal-data.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { getCompanySettingsPg } from './company-settings-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';
import { garageDirectionConflictWarning, garageEntryWarnings, recordGarageDocumentTx } from './fiscal-garage-adapter.ts';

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
    throw new RenaveDealerError(422, 'Informe o valor da venda em centavos (numero inteiro maior que zero).');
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
        'Valor de compra invalido: informe centavos inteiros maiores que zero ou deixe em branco (sem dado).',
      );
    }
    purchase = v;
  }
  let prep = 0;
  if (input.prepCostCents !== undefined && input.prepCostCents !== null) {
    const v = input.prepCostCents;
    if (!isCentsNumber(v) || v < 0 || v > BRL_MAX_CENTS) {
      throw new RenaveDealerError(422, 'Valor de preparacao invalido: informe centavos inteiros (zero ou mais).');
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
    detranTransferFeeCents: validateUfFeeCents(input.detranTransferFeeCents, 'Taxa de transferencia DETRAN'),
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
  const yearFab = year(input.yearFab, 'Ano de fabricacao');
  const yearModel = year(input.yearModel, 'Ano do modelo');
  const color = typeof input.color === 'string' ? input.color.trim() : '';
  if (!color) throw new RenaveDealerError(422, 'Informe a cor do veiculo (conforme o documento).');
  const km = input.odometerKm;
  if (typeof km !== 'number' || !Number.isInteger(km) || km < 0 || km > 9_999_999) {
    throw new RenaveDealerError(422, 'Informe a quilometragem do painel (inteiro maior ou igual a zero).');
  }
  const uf = typeof input.uf === 'string' ? input.uf.trim().toUpperCase() : '';
  if (!uf) throw new RenaveDealerError(422, 'Informe a UF do veiculo.');
  if (!/^[A-Z]{2}$/.test(uf)) throw new RenaveDealerError(422, 'UF do veiculo invalida (2 letras).');
  return { yearFab, yearModel, color, odometerKm: km, uf };
}

const LEGACY_DOCUMENT_WARNING = 'Documento com digito verificador invalido: corrija na ficha.';

/**
 * Documento da pessoa: PF so digitos (CPF), PJ alfanumerico (CNPJ). Formato errado = 422.
 * Digito verificador invalido: 422 para documento novo; se o documento ja existe na empresa (legado), segue com aviso.
 */
export function checkPersonDocument(personType: 'PF' | 'PJ', raw: string): { doc: string; dvOk: boolean } {
  if (personType === 'PF') {
    const doc = String(raw ?? '').replace(/\D/g, '');
    if (doc.length !== 11) throw new RenaveDealerError(422, 'Documento invalido: CPF deve ter 11 digitos e CNPJ 14 caracteres.');
    return { doc, dvOk: isValidCpf(doc) };
  }
  const doc = normalizeCnpjAlfanumerico(raw);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) {
    throw new RenaveDealerError(422, 'Documento invalido: CPF deve ter 11 digitos e CNPJ 14 caracteres.');
  }
  return { doc, dvOk: isValidCnpj(doc) };
}

export function personDvRefusal(personType: 'PF' | 'PJ'): RenaveDealerError {
  return new RenaveDealerError(422, `${personType === 'PJ' ? 'CNPJ' : 'CPF'} invalido: confira os digitos.`);
}

export { LEGACY_DOCUMENT_WARNING };

/**
 * Data informada pelo usuario: AAAA-MM-DD (dia civil em America/Sao_Paulo, UTC-3, conferido de volta)
 * ou ISO COM offset obrigatorio (Z ou +-hh:mm). Futuro e recusado.
 */
export function parseInformedInstant(raw: unknown, label: string, nowMs = Date.now()): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new RenaveDealerError(422, `${label}: informe uma data valida (AAAA-MM-DD ou ISO com fuso).`);
  }
  const t = parseStrictInstant(raw);
  if (t === null) {
    throw new RenaveDealerError(422, `${label}: data invalida (use AAAA-MM-DD ou ISO com fuso, ex.: 2026-05-01T10:00:00Z).`);
  }
  if (t > nowMs) throw new RenaveDealerError(422, `${label}: a data informada esta no futuro.`);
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
      'Informe a origem da informacao de aptidao (declaracao do operador, documento apresentado, vistoria da loja ou outra). Nao existe aptidao por padrao.',
    );
  }
  for (const k of ['hasOpenDebts', 'hasActiveGravame'] as const) {
    if (typeof input?.[k] !== 'boolean') {
      throw new RenaveDealerError(422, `Campo ${k} e obrigatorio e deve ser verdadeiro ou falso (declare a situacao; nao existe padrao).`);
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
    throw new RenaveDealerError(422, 'Informe o preco anunciado em centavos (inteiro maior ou igual a zero).');
  }
  const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < 3) throw new RenaveDealerError(422, 'Informe o motivo da definicao/remarcacao do preco anunciado.');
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

const STATE_CHANGED_MESSAGE = 'O veiculo mudou de estado durante a operacao. Atualize a tela e tente novamente.';
const ALREADY_IN_YARD_MESSAGE = 'Entrada recusada: o veiculo ja esta em estoque (entrada dupla). Registre a venda antes de uma nova entrada.';
const LINKED_IN_YARD_MESSAGE = 'Entrada recusada: o veiculo esta no patio com estoque vinculado. Resolva o vinculo antes de uma nova entrada.';
const IDEMPOTENCY_OTHER_VEHICLE_MESSAGE = 'Esta chave de idempotencia ja foi usada em outro veiculo.';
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

/**
 * Fila que limpa (H1, item 14): aptidao rejeitada deixa de contar como pendente quando ha declaracao posterior
 * do mesmo veiculo ou quando ele ja saiu da avaliacao. Operacao PENDENTE e qualquer outra critica seguem contando.
 */
export function livePendingOperations<
  T extends { stockVehicleId: string; operationType: string; status: string; occurredAt: string },
>(operations: T[], vehicles: Array<{ id: string; stockState: string }>): T[] {
  const stateById = new Map(vehicles.map((v) => [v.id, v.stockState] as [string, string]));
  return operations.filter((o) => {
    if (o.status !== 'PENDENTE' && o.status !== 'REJEITADA_COM_CRITICA') return false;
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
            ? 'Homologacao simulada (SERPRO_HOMOLOG): nenhuma integradora autorizada em producao.'
            : `Provedor ativo: ${params.integratorProvider} (porta agnostica RenavePartnerPort)`,
      },
    ],
    vehicles,
    operations,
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

/** Pessoa da empresa pelo documento (a mesma chave do upsert). So leitura: nada na trilha. */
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
): Promise<RenaveDealerPerson & { avisos?: string[] }> {
  const { doc, dvOk } = checkPersonDocument(input.personType, input.document);
  if (!input.fullName?.trim()) {
    throw new RenaveDealerError(422, 'Informe o nome completo ou razao social.');
  }
  const id = `rnp_${crypto.randomUUID().slice(0, 12)}`;
  const roles = input.roleTags?.length ? input.roleTags : ['COMPRADOR'];

  return withTenantContext(appPool, empresaId, async (client) => {
    // DV invalido so passa para documento que ja existe na empresa (legado): ler e vender nunca trava (R-149)
    if (!dvOk) {
      const known = await client.query(
        `SELECT 1 FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND document = $2 LIMIT 1`,
        [empresaId, doc],
      );
      if (known.rows.length === 0) throw personDvRefusal(input.personType);
    }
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
    return dvOk ? saved : { ...saved, avisos: [LEGACY_DOCUMENT_WARNING] };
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
  const specs = validateVehicleSpecs(input);
  refuseCostsOnVehicleCreate(input);
  const plate = (input.plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const renavam = (input.renavam || '').replace(/\D/g, '');
  if (plate.length !== 7) throw new RenaveDealerError(422, 'Placa invalida (informe 7 caracteres).');
  if (renavam.length < 9 || renavam.length > 11) {
    throw new RenaveDealerError(422, 'RENAVAM invalido (9 a 11 digitos).');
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
      ? 'Consulta de aptidao limpa: sem debitos nem restricoes impeditivas (Art. 11 par. 2o).'
      : 'Entrada bloqueada pelo Art. 11 par. 2o da Res. CONTRAN 1.026/2026: regularize debitos/restricoes antes de registrar no RENAVE.');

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
      throw new RenaveDealerError(422, 'Compra de usado (Art. 15) exige o numero da NF-e de entrada.');
    }
  }

  const idemBase = `ent_${stockVehicleId}_${legalTitle}`;

  return withTenantContext(appPool, empresaId, async (client) => {
    // trava a linha do veiculo: venda/entrada concorrentes serializam aqui (NO KEY UPDATE: a FK de fiscal_documents pede FOR KEY SHARE, que nao conflita)
    const vCurRes = await client.query(
      `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1 FOR NO KEY UPDATE`,
      [empresaId, stockVehicleId],
    );
    if (vCurRes.rows.length === 0) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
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
      return { vehicle: current, operation: found };
    }

    if (opts.allowRepurchase === false && startsNewStockCycle(current)) throw new RenaveDealerError(409, REPURCHASE_REFUSED_MESSAGE);
    if (current.stockState === 'EM_ESTOQUE' || current.stockState === 'ESTOQUE_VINCULADO') {
      throw new RenaveDealerError(409, entryRefusalMessage(current.stockState));
    }
    if (current.aptitudeStatus !== 'APTO') {
      throw new RenaveDealerError(
        422,
        'Entrada bloqueada: realize a Consulta de Aptidao limpa (APTO) antes de registrar entrada no RENAVE (Art. 11 par. 2o).',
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
    if (link.conflict) avisos.push(garageDirectionConflictWarning(link.conflict));
    return avisos.length ? { vehicle, operation, avisos } : { vehicle, operation };
  });
}

const CRV_ALREADY_INFORMED_MESSAGE =
  'Codigo de seguranca (ou numero do CRV) ja informado: a troca e pela ficha do veiculo, com gerente.';

/**
 * CRV da venda (D-69): com valor gravado, a venda usa o gravado; corpo diferente do gravado = 409.
 * Sem gravado, aceita o do corpo (o art. 18, II exige numero do CRV e codigo de seguranca na saida).
 */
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
  opts: { actorRole?: string | null; belowCostReason?: unknown } = {},
): Promise<{ vehicle: RenaveStockVehicle; operation: RenaveOperationRecord; avisos?: string[] }> {
  const informedSoldAt = parseInformedInstant(input.soldAt, 'Data da venda');
  const saleValueCents = validateSaleValueCents(input.saleValueCents);
  const clientSaleKey = checkClientIdempotencyKey(input.idempotencyKey);
  if (!input.buyerPersonId) {
    throw new RenaveDealerError(422, 'Venda de usado (Art. 18) exige informar o comprador.');
  }
  const validatedNfeKey = validateNfeAccessKey44(input.nfeExitKey || '');
  if (!input.nfeExitNumber?.trim()) {
    throw new RenaveDealerError(422, 'Venda de usado (Art. 18) exige o numero da NF-e de saida.');
  }
  const idemKey = clientSaleKey || `sai_${stockVehicleId}_${validatedNfeKey.slice(-8)}`;

  return withTenantContext(appPool, empresaId, async (client) => {
    // trava a linha do veiculo: venda/entrada concorrentes serializam aqui (NO KEY UPDATE: a FK de fiscal_documents pede FOR KEY SHARE, que nao conflita)
    const vCurRes = await client.query(
      `SELECT * FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2 LIMIT 1 FOR NO KEY UPDATE`,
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
    const { crvNum, crvSec } = resolveSaleCrv(current, input);
    if (!crvNum || !crvSec) {
      throw new RenaveDealerError(
        422,
        'Art. 18 da Res. CONTRAN 1.026/2026 exige numero do CRV e codigo de seguranca do veiculo para registrar a saida.',
      );
    }
    // D-66r: custo gravado (compra + preparo) contra o preco; abaixo do custo ou custo desconhecido so com gerente/dono e motivo
    const costApproval = assessSaleCost(current, saleValueCents, opts);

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
    return link.conflict ? { vehicle, operation, avisos: [garageDirectionConflictWarning(link.conflict)] } : { vehicle, operation };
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
        'Somente veiculos em VENDIDO_AGUARDANDO_CRV podem receber o registro interno do novo CRV (CRLV-e); no RENAVE real a informacao vem do sistema (art. 18, § 4º).',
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
  const checked = checkOptionalReason(reason, 'Estoque vinculado');
  if (!checked.ok) throw new RenaveDealerError(422, checked.error);
  reason = checked.reason;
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
    const base = `SELECT o.id, o.occurred_at, o.operation_type, o.legal_title, o.status, o.protocol_id, o.provider_id,
              o.nfe_number, o.nfe_key, o.operation_value_cents, o.operator_user_id,
              v.vin_chassi, v.plate, v.brand, v.model
         FROM frotas.renave_operations_queue o
         LEFT JOIN frotas.renave_stock_vehicles v ON v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id
        WHERE o.empresa_id = $1
        ORDER BY o.occurred_at DESC, o.id`;
    const res = page
      ? await client.query(`${base} LIMIT $2 OFFSET $3`, [empresaId, page.limit, page.offset])
      : await client.query(base, [empresaId]);
    return {
      total: Number((cnt.rows[0] as { n?: number })?.n ?? 0),
      entries: res.rows.map((r) => {
        const x = r as Record<string, unknown>;
        return {
          id: String(x.id),
          occurredAt: new Date(String(x.occurred_at)).toISOString(),
          operationType: x.operation_type as RenaveOperationType,
          legalTitle: x.legal_title ? (x.legal_title as RenaveLegalTitle) : null,
          status: x.status as RenaveOperationStatus,
          protocolId: x.protocol_id ? String(x.protocol_id) : null,
          providerId: x.provider_id ? String(x.provider_id) : 'SERPRO_HOMOLOG',
          vinChassi: x.vin_chassi ? String(x.vin_chassi) : '',
          plate: x.plate ? String(x.plate) : '',
          model: x.brand ? `${String(x.brand)} ${String(x.model ?? '')}`.trim() : '',
          nfeNumber: x.nfe_number ? String(x.nfe_number) : null,
          nfeKey: x.nfe_key ? String(x.nfe_key).trim() : null,
          valueCents: Number(x.operation_value_cents ?? 0),
          operatorUserId: String(x.operator_user_id),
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
    if (cur.rows.length === 0) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
    const row = cur.rows[0] as Record<string, unknown>;
    if (VEHICLE_LEFT_YARD_STATES.includes(String(row.stock_state))) {
      throw new RenaveDealerError(422, 'O veiculo ja saiu do patio: o preco anunciado nao pode mais ser alterado.');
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
/** `onDocument`: gancho do modo local para o modulo fiscal (documento declarado so pela chave). */
export function createInMemoryRenaveDealerService(hooks: { onDocument?: (d: RenaveDocumentDeclaration) => void } = {}) {
  const peopleByTenant = new Map<string, RenaveDealerPerson[]>();
  const vehiclesByTenant = new Map<string, RenaveStockVehicle[]>();
  const opsByTenant = new Map<string, RenaveOperationRecord[]>();
  const feesByTenant = new Map<string, Map<string, RenaveUfFeeConfig>>();
  const priceHistoryByTenant = new Map<string, RenaveListedPriceChange[]>();

  const getList = <T>(m: Map<string, T[]>, k: string): T[] => {
    if (!m.has(k)) m.set(k, []);
    return m.get(k)!;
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
    upsertPerson(tenantId: string, input: Parameters<typeof upsertDealerPersonPg>[3]): RenaveDealerPerson & { avisos?: string[] } {
      const { doc, dvOk } = checkPersonDocument(input.personType, input.document);
      const list = getList(peopleByTenant, tenantId);
      const existing = list.find((p) => p.document === doc);
      // DV invalido so passa para documento que ja existe na empresa (legado)
      if (!dvOk && !existing) throw personDvRefusal(input.personType);
      const warn = dvOk ? {} : { avisos: [LEGACY_DOCUMENT_WARNING] };
      if (existing) {
        existing.fullName = input.fullName.trim();
        existing.phone = input.phone?.trim() || null;
        existing.email = input.email?.trim() || null;
        return { ...existing, ...warn };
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
      return { ...rec, ...warn };
    },
    createVehicle(tenantId: string, input: Parameters<typeof createStockVehicleEvaluationPg>[3]): RenaveStockVehicle {
      const vin = normalizeVinChassi(input.vinChassi);
      const plate = (input.plate || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const renavam = (input.renavam || '').replace(/\D/g, '');
      if (plate.length !== 7) throw new RenaveDealerError(422, 'Placa invalida (informe 7 caracteres).');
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
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      const declared = validateAptitudeInput(input);
      v.hasOpenDebts = declared.hasDebts;
      v.hasActiveGravame = declared.hasGravame;
      v.aptitudeSource = declared.source;
      v.aptitudeDeclaredBy = actorUserId;
      v.aptitudeDeclaredAt = new Date().toISOString();
      v.aptitudeStatus = v.hasOpenDebts ? 'BLOQUEADO_DEBITO' : v.hasActiveGravame ? 'BLOQUEADO_RESTRICAO' : 'APTO';
      v.aptitudeNotes = declared.notes || (v.aptitudeStatus === 'APTO' ? 'Aptidao limpa.' : 'Bloqueado por debito/restricao.');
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
        protocolId: `SIM-APT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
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
    submitEntry(tenantId: string, actorUserId: string, vehicleId: string, input: Parameters<typeof submitRenaveStockEntryPg>[4], opts: { allowRepurchase?: boolean } = {}) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      const costs = validateEntryCosts(input);
      const clientKey = checkClientIdempotencyKey(input.idempotencyKey);
      const isOwn = input.entryMode === 'VEICULO_PROPRIO';
      const informedEntryAt = parseInformedInstant(input.stockEntryAt, 'Data de entrada no estoque');
      const informedReadyAt = parseInformedInstant(input.readyForSaleAt, 'Data de pronto para venda');
      const legalTitle: RenaveLegalTitle = isOwn ? 'ENTRADA_VEICULO_PROPRIO' : 'COMPRA';
      const validatedKey = isOwn ? null : validateNfeAccessKey44(input.nfeEntryKey || '');
      if (!isOwn && (!input.sellerPersonId || !input.nfeEntryNumber?.trim())) {
        throw new RenaveDealerError(422, 'Compra de usado exige vendedor e numero da NF-e.');
      }
      if (opts.allowRepurchase === false && startsNewStockCycle(v)) throw new RenaveDealerError(409, REPURCHASE_REFUSED_MESSAGE);
      if (v.stockState === 'EM_ESTOQUE' || v.stockState === 'ESTOQUE_VINCULADO') {
        throw new RenaveDealerError(409, entryRefusalMessage(v.stockState));
      }
      if (v.aptitudeStatus !== 'APTO') {
        throw new RenaveDealerError(422, 'Realize Consulta de Aptidao limpa (APTO) antes da entrada.');
      }
      const newCycle = startsNewStockCycle(v);
      const tenantOps = getList(opsByTenant, tenantId);
      const entryCount = tenantOps.filter((o) => o.stockVehicleId === v.id && (o.operationType === 'ENTRADA_USADO' || o.operationType === 'ENTRADA_PROPRIO')).length;
      const idemKey = clientKey || (entryCount === 0 ? `ent_${v.id}_${legalTitle}` : `ent_${v.id}_${legalTitle}_n${entryCount + 1}`);
      if (tenantOps.some((o) => o.idempotencyKey === idemKey && o.stockVehicleId !== v.id)) throw new RenaveDealerError(409, IDEMPOTENCY_OTHER_VEHICLE_MESSAGE);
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
      const op: RenaveOperationRecord = {
        id: `rop_${crypto.randomUUID().slice(0, 12)}`,
        stockVehicleId: v.id,
        idempotencyKey: idemKey,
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
      if (validatedKey) hooks.onDocument?.({ tenantId, accessKey: validatedKey, direction: 'ENTRADA', actor: actorUserId, vehicleId: v.id, operationId: op.id });
      const avisos = garageEntryWarnings(isOwn, input.nfeEntryKey);
      return avisos.length ? { vehicle: v, operation: op, avisos } : { vehicle: v, operation: op };
    },
    submitSaleExit(tenantId: string, actorUserId: string, vehicleId: string, input: Parameters<typeof submitRenaveSaleExitPg>[4], opts: { actorRole?: string | null; belowCostReason?: unknown } = {}) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      const validatedKey = validateNfeAccessKey44(input.nfeExitKey || '');
      const informedSoldAt = parseInformedInstant(input.soldAt, 'Data da venda');
      const saleValueCents = validateSaleValueCents(input.saleValueCents);
      const clientSaleKey = checkClientIdempotencyKey(input.idempotencyKey);
      if (v.stockState === 'ESTOQUE_VINCULADO') {
        throw new RenaveDealerError(422, 'Saida bloqueada: veiculo em ESTOQUE_VINCULADO.');
      }
      if (v.stockState !== 'EM_ESTOQUE') {
        throw new RenaveDealerError(422, `Veiculo precisa estar EM_ESTOQUE (atual: ${v.stockState}).`);
      }
      if (v.hasActiveGravame || v.hasOpenDebts) {
        throw new RenaveDealerError(422, 'Saida bloqueada: existe gravame ativo ou debito pendente no veiculo.');
      }
      const { crvNum, crvSec } = resolveSaleCrv(v, input);
      if (!crvNum || !crvSec) throw new RenaveDealerError(422, 'CRV e codigo de seguranca obrigatorios (Art. 18).');
      assessSaleCost(v, saleValueCents, opts);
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
      const op: RenaveOperationRecord = {
        id: `rop_${crypto.randomUUID().slice(0, 12)}`,
        stockVehicleId: v.id,
        idempotencyKey: clientSaleKey || `sai_${v.id}_${Date.now()}`,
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
      hooks.onDocument?.({ tenantId, accessKey: validatedKey, direction: 'SAIDA', actor: actorUserId, vehicleId: v.id, operationId: op.id });
      return { vehicle: v, operation: op };
    },
    confirmCrv(tenantId: string, vehicleId: string) {
      const v = getList(vehiclesByTenant, tenantId).find((x) => x.id === vehicleId);
      if (!v || v.stockState !== 'VENDIDO_AGUARDANDO_CRV') {
        throw new RenaveDealerError(422, 'Somente veiculos em VENDIDO_AGUARDANDO_CRV podem receber o registro interno do novo CRV (CRLV-e).');
      }
      v.stockState = 'BAIXADO_CRV_EMITIDO';
      v.renaveAnnotation = null;
      v.newCrvIssuedAt = new Date().toISOString();
      v.updatedAt = v.newCrvIssuedAt;
      return v;
    },
    flagLinked(tenantId: string, vehicleId: string, reason: string) {
      const checked = checkOptionalReason(reason, 'Estoque vinculado');
      if (!checked.ok) throw new RenaveDealerError(422, checked.error);
      reason = checked.reason;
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
      if (!v) throw new RenaveDealerError(404, 'Veiculo nao encontrado.');
      if (VEHICLE_LEFT_YARD_STATES.includes(v.stockState)) {
        throw new RenaveDealerError(422, 'O veiculo ja saiu do patio: o preco anunciado nao pode mais ser alterado.');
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
