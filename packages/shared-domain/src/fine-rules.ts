/**
 * Regras puras de multas de transito (fase T1 do war game v5). Fonte unica de cada regra.
 * Fontes normativas: project-war-game/specs/TF-fontes-juridicas.md (Planalto e gov.br, consulta 2026-12-11).
 * Dinheiro sempre em centavos inteiros; arredondamento explicito (meio para cima) e testado.
 * Datas sem hora ('YYYY-MM-DD') sao dia civil de Sao Paulo, nunca meia-noite UTC.
 */

// ---------------------------------------------------------------------------
// Dinheiro (centavos inteiros)
// ---------------------------------------------------------------------------

function assertCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} deve ser inteiro nao negativo em centavos (recebido: ${value}).`);
  }
}

/**
 * NIC (multa por nao identificacao do condutor) = 2 (duas) vezes a multa originaria.
 * Fonte: CTB art. 257 par. 8o, redacao da Lei 14.229/2021 ("cujo valor sera igual a 2 (duas) vezes o da multa originaria").
 * ARMADILHA: a redacao antiga de 1997 ("o valor da multa multiplicada pelo numero de infracoes iguais cometidas no
 * periodo de doze meses") esta REVOGADA; o art. 3o da Res. CONTRAN 710/2017 ainda a repete e NAO deve ser usado.
 * A NIC e uma multa NOVA: a originaria continua de pe (ver nicTotalExposureCents). Nao ha arredondamento (2x inteiro).
 */
export function nicExposureCents(originalCents: number): number {
  assertCents(originalCents, 'originalCents');
  return originalCents * 2;
}

/**
 * Exposicao total da pessoa juridica que nao indica o condutor = multa originaria (1x, mantida) + NIC (2x) = 3x.
 * Fonte: CTB art. 257 par. 8o ("mantida a originada pela infracao"). Use esta quando a tela mostrar o total devido;
 * use nicExposureCents quando mostrar so a multa NIC.
 */
export function nicTotalExposureCents(originalCents: number): number {
  assertCents(originalCents, 'originalCents');
  return originalCents + nicExposureCents(originalCents);
}

/** Valor a pagar com desconto SNE de 40% (paga 60%). Fonte: CTB art. 284 par. 1o. Meio centavo arredonda para cima. */
export function sneAmountToPayCents(originalCents: number): number {
  assertCents(originalCents, 'originalCents');
  // 60% = 6/10 em aritmetica inteira (sem ponto flutuante); meio para cima.
  return Math.floor((originalCents * 6 + 5) / 10);
}

/** Desconto SNE de 40% em centavos = original - valor a pagar (soma exata, sem perda de centavo). */
export function sneDiscountCents(originalCents: number): number {
  return originalCents - sneAmountToPayCents(originalCents);
}

export type NicRiskResult =
  | { status: 'RISCO'; nicCents: number; totalExposureCents: number }
  | { status: 'NAO_CABE'; nicCents: 0; totalExposureCents: 0 }
  | { status: 'SEM_DADO'; nicCents: null; totalExposureCents: null };

/**
 * Risco de NIC de uma multa. D-56: `admiteIndicacao` tri-estado.
 * true = cabe indicacao (risco 2x); false = nao cabe (ex.: art. 230 V e infracoes do proprietario, CTB 257 par. 2o) = sem NIC;
 * null/undefined = sem dado: fora do risco, devolvido como SEM_DADO (nunca como zero disfarcado).
 */
export function nicRiskForFine(params: {
  originalCents: number;
  admiteIndicacao?: boolean | null | undefined;
}): NicRiskResult {
  if (params.admiteIndicacao === true) {
    return {
      status: 'RISCO',
      nicCents: nicExposureCents(params.originalCents),
      totalExposureCents: nicTotalExposureCents(params.originalCents),
    };
  }
  if (params.admiteIndicacao === false) {
    assertCents(params.originalCents, 'originalCents');
    return { status: 'NAO_CABE', nicCents: 0, totalExposureCents: 0 };
  }
  assertCents(params.originalCents, 'originalCents');
  return { status: 'SEM_DADO', nicCents: null, totalExposureCents: null };
}

// ---------------------------------------------------------------------------
// Dia civil de Sao Paulo (UTC-3 fixo; o Brasil nao tem horario de verao desde 2019)
// ---------------------------------------------------------------------------

const SP_OFFSET_MS = 3 * 3_600_000;
const HOUR_MS = 3_600_000;
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type CivilDay = string; // 'YYYY-MM-DD' no calendario de Sao Paulo

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDay(y: number, m: number, d: number): CivilDay {
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

function parseDayParts(day: CivilDay): { y: number; m: number; d: number } | null {
  const match = DAY_RE.exec(day);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** Dia civil de Sao Paulo de um instante (ms epoch). */
export function civilDaySP(instantMs: number): CivilDay {
  const shifted = new Date(instantMs - SP_OFFSET_MS);
  return formatDay(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

/**
 * Normaliza entrada para dia civil SP: 'YYYY-MM-DD' vale como esta (nunca meia-noite UTC);
 * ISO com hora/Date/ms viram o dia civil SP do instante. Devolve null se invalido.
 */
export function toCivilDaySP(input: string | number | Date | null | undefined): CivilDay | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'string' && DAY_RE.test(input)) return parseDayParts(input) ? input : null;
  const ms = input instanceof Date ? input.getTime() : typeof input === 'number' ? input : Date.parse(input);
  return Number.isFinite(ms) ? civilDaySP(ms) : null;
}

/** Ultimo instante (23:59:59.999, UTC-3) do dia civil SP, em ms epoch. */
export function endOfCivilDaySP(day: CivilDay): number | null {
  const p = parseDayParts(day);
  if (!p) return null;
  return Date.UTC(p.y, p.m - 1, p.d, 23, 59, 59, 999) + SP_OFFSET_MS;
}

/** Soma `days` dias corridos a um dia civil (virada de mes/ano/bissexto pelo calendario). */
export function addCivilDays(day: CivilDay, days: number): CivilDay | null {
  const p = parseDayParts(day);
  if (!p) return null;
  const shifted = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return formatDay(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

// ---------------------------------------------------------------------------
// Prazos com origem (D-44 c)
// ---------------------------------------------------------------------------

export type DeadlineSource = 'NOTIFICACAO' | 'INFORMADO' | 'LEGADO_PADRAO';

/** Prazo com origem. Sem valor padrao: `at: null` = desconhecido. `at` e instante ISO 8601 (UTC). */
export interface Deadline {
  at: string | null;
  source: DeadlineSource | null;
}

export const NO_DEADLINE: Deadline = { at: null, source: null };

/** Prazo legal para indicar o condutor: 30 dias corridos da notificacao. CTB art. 257 par. 7o (Lei 14.071/2020). */
export const NOMINATION_LEGAL_DAYS = 30;

/**
 * Prazo de indicacao calculavel = dia da notificacao + 30 dias corridos, ate o fim do dia civil SP.
 * Fontes: CTB art. 257 par. 7o (Lei 14.071/2020); Res. CONTRAN 918/2022 art. 29 (dia da notificacao nao conta, o do
 * vencimento conta). A fonte da verdade e a data impressa na NA: quando existir, informe-a como INFORMADO.
 * NAO aplica prorrogacao por dia nao util (exige calendario de feriados; art. 29 par. unico): o vencimento calculado
 * pode ser anterior ao do orgao. Sem notificacao valida devolve NO_DEADLINE (nunca um padrao).
 */
export function nominationDeadlineFromNotification(
  notification: string | number | Date | null | undefined,
): Deadline {
  const day = toCivilDaySP(notification);
  if (!day) return NO_DEADLINE;
  const due = addCivilDays(day, NOMINATION_LEGAL_DAYS);
  const end = due ? endOfCivilDaySP(due) : null;
  if (end === null) return NO_DEADLINE;
  return { at: new Date(end).toISOString(), source: 'NOTIFICACAO' };
}

/**
 * Prazo informado pelo gestor/NA. Data 'YYYY-MM-DD' = fim desse dia civil SP (nunca meia-noite UTC);
 * ISO com hora e usado como instante.
 */
export function informedDeadline(input: string | number | Date | null | undefined): Deadline {
  if (input === null || input === undefined) return NO_DEADLINE;
  if (typeof input === 'string' && DAY_RE.test(input)) {
    const end = endOfCivilDaySP(input);
    return end === null ? NO_DEADLINE : { at: new Date(end).toISOString(), source: 'INFORMADO' };
  }
  const ms = input instanceof Date ? input.getTime() : typeof input === 'number' ? input : Date.parse(input);
  return Number.isFinite(ms) ? { at: new Date(ms).toISOString(), source: 'INFORMADO' } : NO_DEADLINE;
}

export type DeadlineState =
  | 'DESCONHECIDO' // sem prazo ou sem origem: "prazo desconhecido"
  | 'A_CONFIRMAR' // LEGADO_PADRAO: "prazo a confirmar", sem contagem de horas
  | 'VENCIDO' // prazo de fonte ja passou (separado de urgente)
  | 'URGENTE' // prazo de fonte a 72 h ou menos
  | 'NO_PRAZO'; // prazo de fonte a mais de 72 h

export interface DeadlineStatus {
  state: DeadlineState;
  /** Horas restantes (arredondadas para cima) so para prazo de fonte ainda nao vencido; senao null. */
  hoursLeft: number | null;
  /** Faixa de urgencia 12/24/72 h (menor faixa que contem o restante); null fora delas ou sem fonte. */
  band: 12 | 24 | 72 | null;
}

/** Classifica um prazo. "Faltam N horas" e faixas so para NOTIFICACAO/INFORMADO. No instante exato do prazo ainda nao venceu. */
export function deadlineStatus(deadline: Deadline, nowMs: number): DeadlineStatus {
  const atMs = deadline.at === null ? NaN : Date.parse(deadline.at);
  if (deadline.at === null || deadline.source === null || !Number.isFinite(atMs)) {
    return { state: 'DESCONHECIDO', hoursLeft: null, band: null };
  }
  if (deadline.source === 'LEGADO_PADRAO') {
    return { state: 'A_CONFIRMAR', hoursLeft: null, band: null };
  }
  const remainingMs = atMs - nowMs;
  if (remainingMs < 0) return { state: 'VENCIDO', hoursLeft: null, band: null };
  const hoursLeft = Math.ceil(remainingMs / HOUR_MS);
  const band = remainingMs <= 12 * HOUR_MS ? 12 : remainingMs <= 24 * HOUR_MS ? 24 : remainingMs <= 72 * HOUR_MS ? 72 : null;
  return { state: band === null ? 'NO_PRAZO' : 'URGENTE', hoursLeft, band };
}

function hasSourceDeadline(deadline: Deadline): boolean {
  return deadline.at !== null && (deadline.source === 'NOTIFICACAO' || deadline.source === 'INFORMADO');
}

// ---------------------------------------------------------------------------
// Janela de 12 meses e agregacao por motorista (D-45 b: sem pontos)
// ---------------------------------------------------------------------------

/**
 * Janela movel de 12 meses em dias civis SP, extremos inclusivos: de (hoje - 12 meses de calendario) ate hoje.
 * Fonte do periodo: CTB art. 261 I ("no periodo de 12 meses"). Dia 29/02 recua para 28/02 em ano sem bissexto.
 * Ex.: hoje 2026-12-11 -> 2025-12-11 (365 dias); hoje 2024-12-11 -> 2023-12-11 (366 dias, atravessa 29/02/2024).
 */
export function last12MonthsWindowSP(nowMs: number): { fromDay: CivilDay; toDay: CivilDay } {
  const toDay = civilDaySP(nowMs);
  const p = parseDayParts(toDay) as { y: number; m: number; d: number };
  const lastDayOfMonth = new Date(Date.UTC(p.y - 1, p.m, 0)).getUTCDate();
  return { fromDay: formatDay(p.y - 1, p.m, Math.min(p.d, lastDayOfMonth)), toDay };
}

export interface FineFact {
  driverId: string | null;
  /** Data da infracao: 'YYYY-MM-DD' (dia civil SP) ou instante ISO. */
  infractionDate: string | number | Date;
  originalCents: number;
}

export interface DriverFineTotals {
  /** null = multas sem condutor identificado (nunca atribuidas a um motorista). */
  driverId: string | null;
  finesCount: number;
  totalCents: number;
}

/**
 * Por motorista: numero de multas e custo total (centavos) com infracao na janela [fromDay, toDay] (dia civil SP, inclusive).
 * Sem pontos nem gravidade (D-45 b): a gravidade viria do codigo da infracao (CTB art. 259), que nao temos. Multa sem
 * condutor entra no grupo `driverId: null`. Ordem: maior custo primeiro, depois id. Multa com data invalida e ignorada.
 */
export function fineTotalsByDriver(
  fines: FineFact[],
  window: { fromDay: CivilDay; toDay: CivilDay },
): DriverFineTotals[] {
  const acc = new Map<string | null, DriverFineTotals>();
  for (const fine of fines) {
    const day = toCivilDaySP(fine.infractionDate);
    if (day === null || day < window.fromDay || day > window.toDay) continue;
    assertCents(fine.originalCents, 'originalCents');
    const entry = acc.get(fine.driverId) ?? { driverId: fine.driverId, finesCount: 0, totalCents: 0 };
    entry.finesCount += 1;
    entry.totalCents += fine.originalCents;
    acc.set(fine.driverId, entry);
  }
  return [...acc.values()].sort(
    (a, b) => b.totalCents - a.totalCents || String(a.driverId).localeCompare(String(b.driverId)),
  );
}

// ---------------------------------------------------------------------------
// Saude da frota em componentes (D-46): sem numero unico, sem meta
// ---------------------------------------------------------------------------

export interface HealthComponent {
  /** Itens em dia. */
  numerator: number;
  /** Itens COM dado (em dia + fora de dia). */
  denominator: number;
  /** Itens sem dado, fora da conta. */
  semDado: number;
  /** numerator/denominator em %, uma casa decimal; null quando denominator = 0. */
  percent: number | null;
}

/** true = em dia, false = fora, null = sem dado. */
export function healthComponent(items: ReadonlyArray<boolean | null>): HealthComponent {
  let numerator = 0;
  let denominator = 0;
  let semDado = 0;
  for (const item of items) {
    if (item === null) semDado += 1;
    else {
      denominator += 1;
      if (item) numerator += 1;
    }
  }
  const percent = denominator === 0 ? null : Math.round((numerator * 1000) / denominator) / 10;
  return { numerator, denominator, semDado, percent };
}

/** Documento em vigor? Validade 'YYYY-MM-DD' vale ate o fim desse dia civil SP. Sem validade = null (sem dado, nunca +365 dias). */
export function isDocumentInForce(validUntil: string | number | Date | null | undefined, nowMs: number): boolean | null {
  const day = toCivilDaySP(validUntil);
  if (day === null) return null;
  return civilDaySP(nowMs) <= day;
}

export interface FleetHealth {
  crlvEmDia: HealthComponent;
  cnhEmDia: HealthComponent;
  indicacoesNoPrazo: HealthComponent;
}

/** Tres componentes independentes; nao ha indice agregado nem meta (D-46). */
export function fleetHealthComponents(params: {
  crlv: ReadonlyArray<boolean | null>;
  cnh: ReadonlyArray<boolean | null>;
  indicacoesNoPrazo: ReadonlyArray<boolean | null>;
}): FleetHealth {
  return {
    crlvEmDia: healthComponent(params.crlv),
    cnhEmDia: healthComponent(params.cnh),
    indicacoesNoPrazo: healthComponent(params.indicacoesNoPrazo),
  };
}

// ---------------------------------------------------------------------------
// Economia creditavel (D-52 a)
// ---------------------------------------------------------------------------

export type SavingsReason =
  | 'OK'
  | 'VALOR_INVALIDO'
  | 'SEM_ACEITE'
  | 'CLIQUE_DO_GESTOR_NAO_CREDITA'
  | 'ADMISSAO_SEM_DADO'
  | 'MULTA_NAO_ADMITE_INDICACAO'
  | 'PRAZO_SEM_FONTE'
  | 'FORA_DO_PRAZO'
  | 'SNE_NAO_ELEGIVEL'
  | 'SNE_ELEGIBILIDADE_SEM_DADO'
  | 'SEM_PAGAMENTO_COM_DESCONTO';

export interface SavingsCredit {
  creditavel: boolean;
  motivo: SavingsReason;
  valorCents: number;
}

const NOT_CREDITED = (motivo: SavingsReason): SavingsCredit => ({ creditavel: false, motivo, valorCents: 0 });

/**
 * NIC evitada creditavel? So com: aceite do PROPRIO condutor (link com CPF) dentro do prazo de fonte
 * (NOTIFICACAO/INFORMADO; LEGADO_PADRAO e nulo nao creditam) e multa com admiteIndicacao === true.
 * O clique do gestor registra a indicacao mas NAO credita. Valor = 2x a multa originaria (nicExposureCents).
 * Aceite em instante exatamente igual ao prazo ainda vale.
 */
export function evaluateNicAvoidedCredit(facts: {
  originalCents: number;
  admiteIndicacao: boolean | null | undefined;
  nominationDeadline: Deadline;
  acceptance: { by: 'CONDUTOR_LINK_CPF' | 'GESTOR'; atMs: number } | null;
}): SavingsCredit {
  if (!Number.isSafeInteger(facts.originalCents) || facts.originalCents < 0) return NOT_CREDITED('VALOR_INVALIDO');
  if (facts.acceptance === null) return NOT_CREDITED('SEM_ACEITE');
  if (facts.acceptance.by !== 'CONDUTOR_LINK_CPF') return NOT_CREDITED('CLIQUE_DO_GESTOR_NAO_CREDITA');
  if (facts.admiteIndicacao === false) return NOT_CREDITED('MULTA_NAO_ADMITE_INDICACAO');
  if (facts.admiteIndicacao !== true) return NOT_CREDITED('ADMISSAO_SEM_DADO');
  if (!hasSourceDeadline(facts.nominationDeadline)) return NOT_CREDITED('PRAZO_SEM_FONTE');
  if (facts.acceptance.atMs > Date.parse(facts.nominationDeadline.at as string)) return NOT_CREDITED('FORA_DO_PRAZO');
  return { creditavel: true, motivo: 'OK', valorCents: nicExposureCents(facts.originalCents) };
}

/**
 * Desconto SNE de 40% creditavel? So com sneEligible === true (null/LEGADO = nao credita; a elegibilidade e ENTRADA:
 * adesao ao SNE antes da NA, renuncia a defesa/recurso e pagamento ate o vencimento, CTB art. 284 par. 1o, nao e deduzida aqui)
 * e pagamento com desconto ate o vencimento de fonte. Valor = desconto de 40% (sneDiscountCents).
 */
export function evaluateSneCredit(facts: {
  originalCents: number;
  sneEligible: boolean | null | undefined;
  sneDeadline: Deadline;
  paidWithDiscountAtMs: number | null;
}): SavingsCredit {
  if (!Number.isSafeInteger(facts.originalCents) || facts.originalCents < 0) return NOT_CREDITED('VALOR_INVALIDO');
  if (facts.sneEligible === false) return NOT_CREDITED('SNE_NAO_ELEGIVEL');
  if (facts.sneEligible !== true) return NOT_CREDITED('SNE_ELEGIBILIDADE_SEM_DADO');
  if (facts.paidWithDiscountAtMs === null) return NOT_CREDITED('SEM_PAGAMENTO_COM_DESCONTO');
  if (!hasSourceDeadline(facts.sneDeadline)) return NOT_CREDITED('PRAZO_SEM_FONTE');
  if (facts.paidWithDiscountAtMs > Date.parse(facts.sneDeadline.at as string)) return NOT_CREDITED('FORA_DO_PRAZO');
  return { creditavel: true, motivo: 'OK', valorCents: sneDiscountCents(facts.originalCents) };
}
