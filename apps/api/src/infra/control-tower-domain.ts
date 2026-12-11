/**
 * Torre de Controle — montagem pura (sem banco) do que a API devolve (fase T2 do war game v5).
 * Toda regra vem de packages/shared-domain/src/fine-rules.ts (fonte unica); aqui so se compoe e se rotula.
 * Nada de valor padrao: dado ausente vira "sem dado"/"prazo desconhecido", nunca um numero inventado.
 */
import {
  addCivilDays,
  civilDaySP,
  deadlineStatus,
  fineTotalsByDriver,
  fleetHealthComponents,
  isDocumentInForce,
  nicRiskForFine,
  toCivilDaySP,
  type CivilDay,
  type Deadline,
  type DeadlineSource,
  type DeadlineState,
  type FleetHealth,
} from '../../../../packages/shared-domain/src/fine-rules.ts';

const SP_TZ = 'America/Sao_Paulo';
const MS_DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Formatacao em Sao Paulo (nunca no fuso do servidor)
// ---------------------------------------------------------------------------

function spParts(iso: string | null | undefined): Record<string, string> | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: SP_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const out: Record<string, string> = {};
  for (const p of parts) out[p.type] = p.value;
  return out;
}

export function formatDateSP(iso: string | null | undefined): string {
  const p = spParts(iso);
  return p ? `${p.day}/${p.month}/${p.year}` : '—';
}

export function formatDateTimeSP(iso: string | null | undefined): string {
  const p = spParts(iso);
  return p ? `${p.day}/${p.month}/${p.year} · ${p.hour}:${p.minute}` : '—';
}

export function formatTimeSP(iso: string | null | undefined): string {
  const p = spParts(iso);
  return p ? `${p.hour}:${p.minute}` : '';
}

/** Dias CIVIS (SP) ate a data: 0 = hoje; negativo = vencido. null = sem data (sem dado; nunca 365). */
export function civilDaysUntil(iso: string | null | undefined, nowMs: number): number | null {
  const day = toCivilDaySP(iso ?? null);
  if (day === null) return null;
  const a = Date.parse(`${day}T00:00:00Z`);
  const b = Date.parse(`${civilDaySP(nowMs)}T00:00:00Z`);
  return Math.round((a - b) / MS_DAY);
}

// ---------------------------------------------------------------------------
// Prazo com origem -> visao da API
// ---------------------------------------------------------------------------

export const DEADLINE_LABEL: Record<DeadlineState, string> = {
  DESCONHECIDO: 'prazo desconhecido',
  A_CONFIRMAR: 'prazo a confirmar',
  VENCIDO: 'vencido',
  URGENTE: 'urgente',
  NO_PRAZO: 'no prazo',
};

export interface DeadlineView {
  at: string | null;
  source: DeadlineSource | null;
  state: DeadlineState;
  label: string;
  hoursLeft: number | null;
  band: 12 | 24 | 72 | null;
}

function normalizeSource(source: string | null | undefined): DeadlineSource | null {
  return source === 'NOTIFICACAO' || source === 'INFORMADO' || source === 'LEGADO_PADRAO' ? source : null;
}

/**
 * A3: elegibilidade ao SNE que vale como dado. sne_eligible = TRUE so conta com origem INFORMADO; TRUE com origem nula
 * (ou LEGADO_PADRAO) e valor padrao antigo = "sem dado" (null), nunca credito nem exibicao de desconto. FALSE e NULL ficam como estao.
 */
export function effectiveSneEligible(eligible: boolean | null | undefined, source: string | null | undefined): boolean | null {
  if (eligible === true) return source === 'INFORMADO' ? true : null;
  return eligible === false ? false : null;
}

export function toDeadline(at: string | Date | null | undefined, source: string | null | undefined): Deadline {
  const iso = at === null || at === undefined ? null : new Date(at).toISOString();
  const src = normalizeSource(source);
  // prazo sem origem nao e prazo de fonte: desconhecido
  if (iso === null || src === null) return { at: null, source: null };
  return { at: iso, source: src };
}

export function deadlineView(at: string | Date | null | undefined, source: string | null | undefined, nowMs: number): DeadlineView {
  const deadline = toDeadline(at, source);
  const st = deadlineStatus(deadline, nowMs);
  return {
    at: deadline.at,
    // LEGADO_PADRAO mostra o instante (para o gestor conferir), mas nunca como contagem
    source: deadline.source,
    state: st.state,
    label: DEADLINE_LABEL[st.state],
    hoursLeft: st.hoursLeft,
    band: st.band,
  };
}

// ---------------------------------------------------------------------------
// Periodo real (D-47): 30d / 90d / ano, dia civil SP, extremos inclusivos
// ---------------------------------------------------------------------------

export class TowerPeriodError extends Error {
  readonly statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'TowerPeriodError';
  }
}

export interface TowerPeriod {
  from: CivilDay;
  to: CivilDay;
  days: number;
  rotulo: '30d' | '90d' | 'year' | 'personalizado';
}

function daysBetweenInclusive(from: CivilDay, to: CivilDay): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_DAY) + 1;
}

/**
 * 30d = hoje e os 29 dias anteriores (30 dias civis); 90d = 90 dias civis; year = 1o de janeiro do ano civil SP ate hoje.
 * from/to (YYYY-MM-DD, dia civil SP) tem prioridade. Sem nada: 30d.
 */
export function resolveTowerPeriod(
  query: { period?: string | null | undefined; from?: string | null | undefined; to?: string | null | undefined },
  nowMs: number,
): TowerPeriod {
  const today = civilDaySP(nowMs);
  if (query.from || query.to) {
    const from = toCivilDaySP(query.from ?? null);
    const to = toCivilDaySP(query.to ?? null);
    if (!query.from || !query.to || from === null || to === null || !/^\d{4}-\d{2}-\d{2}$/.test(query.from) || !/^\d{4}-\d{2}-\d{2}$/.test(query.to)) {
      throw new TowerPeriodError('Periodo invalido: informe from e to no formato AAAA-MM-DD (dia civil de Sao Paulo).');
    }
    if (from > to) throw new TowerPeriodError('Periodo invalido: from nao pode ser depois de to.');
    const days = daysBetweenInclusive(from, to);
    if (days > 800) throw new TowerPeriodError('Periodo invalido: no maximo 800 dias.');
    return { from, to, days, rotulo: 'personalizado' };
  }
  const raw = (query.period ?? '30d').trim().toLowerCase();
  if (raw === '30d' || raw === '90d') {
    const n = raw === '30d' ? 30 : 90;
    const from = addCivilDays(today, -(n - 1)) as CivilDay;
    return { from, to: today, days: n, rotulo: raw };
  }
  if (raw === 'year' || raw === 'ano') {
    const from = `${today.slice(0, 4)}-01-01`;
    return { from, to: today, days: daysBetweenInclusive(from, today), rotulo: 'year' };
  }
  throw new TowerPeriodError('Periodo invalido: use period=30d, 90d ou year (ou from e to).');
}

// ---------------------------------------------------------------------------
// Contrato do periodo (fonte / formula / periodo por bloco, como /renave-dealer/panel)
// ---------------------------------------------------------------------------

export interface FineFact {
  id: string;
  plate: string;
  aitNumber: string;
  infractionDate: string; // ISO
  originalCents: number;
  status: string;
  driverIdPending: boolean;
  admiteIndicacao: boolean | null;
  sneEligible: boolean | null;
  driverIdDeadline: Deadline;
  sneDeadline: Deadline;
  /** Condutor atribuido (indicado, do termo ou do veiculo). null = sem condutor. Nunca "reserva". */
  driverId: string | null;
}

export interface SavingFact {
  fineId: string;
  eventType: 'SNE_DEADLINE_RESCUED' | 'NIC_AVOIDED_BY_NOMINATION' | string;
  avoidedCents: number;
  occurredAt: string;
  auditStatus: 'AUDITADA' | 'NAO_AUDITADA' | string;
}

export interface PeriodReportInput {
  nowMs: number;
  period: TowerPeriod;
  fines: FineFact[];
  savings: SavingFact[];
  drivers: Array<{ id: string; name: string; cnhExpiresAt: string | null }>;
  vehicles: Array<{ id: string; plate: string; crlvExpiresAt: string | null }>;
}

const CLOSED = new Set(['PAID_SNE', 'PAID_FULL', 'CANCELLED']);

/**
 * M1: DEFINICAO UNICA de "risco NIC em aberto" (card, prazos, ranking por placa, serie e radar por filial/orgao):
 * estado ATUAL da multa pendente de indicacao (status OPEN ou UNMATCHED_PLATE), sem olhar o periodo. Contestada,
 * indicada, paga e cancelada saem. O periodo escolhido filtra so a contagem/serie de multas e a economia.
 * (A admissao de indicacao e tratada a parte por nicRiskForFine: so admite_indicacao = true soma risco.)
 */
export function isOpenNicRiskStatus(status: string): boolean {
  return status === 'OPEN' || status === 'UNMATCHED_PLATE';
}
const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function bloco<T extends Record<string, unknown>>(
  fonte: string,
  formula: string,
  periodo: Record<string, unknown>,
  semDado: number,
  extra: T,
) {
  return { fonte, formula, periodo, semDado, ...extra };
}

/** Meses civis (YYYY-MM) de from a to, inclusive. */
export function monthsBetween(from: CivilDay, to: CivilDay): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function monthLabel(ym: string): string {
  return `${MONTHS_PT[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
}

/** Economia creditavel agora: so linhas AUDITADA contam; NAO_AUDITADA aparece em contagem propria. */
export function buildPeriodReport(input: PeriodReportInput) {
  const { nowMs, period } = input;
  const periodo = {
    tipo: 'janela',
    rotulo: period.rotulo,
    from: period.from,
    to: period.to,
    dias: period.days,
    fuso: SP_TZ,
    criterio: 'dia civil de Sao Paulo, extremos inclusivos; multa pelo dia da infracao, economia pelo dia do evento',
  };
  const agora = { tipo: 'instantaneo', em: new Date(nowMs).toISOString(), fuso: SP_TZ };

  const inWindow = (iso: string): boolean => {
    const day = toCivilDaySP(iso);
    return day !== null && day >= period.from && day <= period.to;
  };
  const fines = input.fines.filter((f) => inWindow(f.infractionDate));
  const driverName = new Map(input.drivers.map((d) => [d.id, d.name]));

  // 1. multas do periodo
  const fineBlock = bloco(
    'frotas.traffic_fines (multas com dia da infracao dentro do periodo)',
    'multas = contagem; valor = soma de original_amount_cents (centavos inteiros); sem condutor = driverId nulo',
    periodo,
    0,
    {
      total: fines.length,
      valorOriginalCents: fines.reduce((a, f) => a + f.originalCents, 0),
      semCondutor: fines.filter((f) => f.driverId === null).length,
    },
  );

  // 2. risco NIC (so admite_indicacao = true; null fica em "sem dado" visivel). M1: TODAS as multas em aberto agora
  // (nao so as do periodo): o periodo nao filtra o risco aberto.
  const openFines = input.fines.filter((f) => isOpenNicRiskStatus(f.status));
  let nicExposureCents = 0;
  let nicComRisco = 0;
  let nicNaoCabe = 0;
  const nicSemDadoIds: string[] = [];
  for (const f of openFines) {
    const r = nicRiskForFine({ originalCents: f.originalCents, admiteIndicacao: f.admiteIndicacao });
    if (r.status === 'RISCO') {
      nicExposureCents += r.nicCents;
      nicComRisco += 1;
    } else if (r.status === 'NAO_CABE') nicNaoCabe += 1;
    else nicSemDadoIds.push(f.id);
  }
  const nicBlock = bloco(
    'frotas.traffic_fines em aberto agora (status OPEN/UNMATCHED_PLATE, qualquer data de infracao) com admite_indicacao',
    'em aberto agora (o periodo nao filtra este bloco); NIC = 2x a multa originaria (CTB 257 par. 8o, Lei 14.229/2021), somada so quando admite_indicacao = true; null = sem dado; false = nao cabe',
    periodo,
    nicSemDadoIds.length,
    { exposicaoNicCents: nicExposureCents, multasComRisco: nicComRisco, multasNaoCabe: nicNaoCabe, multasSemDadoIds: nicSemDadoIds },
  );

  // 3. economia auditada (so AUDITADA; as antigas aparecem como nao auditadas, sem apagar)
  // I5: economia de multa CANCELLED nunca soma (a linha continua gravada; so a leitura a exclui)
  const cancelledIds = new Set(input.fines.filter((f) => f.status === 'CANCELLED').map((f) => f.id));
  const savingsInWindow = input.savings.filter((s) => inWindow(s.occurredAt) && !cancelledIds.has(s.fineId));
  const audited = savingsInWindow.filter((s) => s.auditStatus === 'AUDITADA');
  const sneCents = audited.filter((s) => s.eventType === 'SNE_DEADLINE_RESCUED').reduce((a, s) => a + s.avoidedCents, 0);
  const nicCents = audited.filter((s) => s.eventType === 'NIC_AVOIDED_BY_NOMINATION').reduce((a, s) => a + s.avoidedCents, 0);
  const naoAuditadas = savingsInWindow.filter((s) => s.auditStatus !== 'AUDITADA');
  const economiaBlock = bloco(
    'frotas.audited_savings com audit_status = AUDITADA',
    'NIC evitada = 2x a originaria, so com aceite do proprio condutor (link com CPF) no prazo de fonte e admite_indicacao = true; SNE = desconto de 40% so com sne_eligible = true e pagamento com desconto ate o vencimento de fonte (D-52 a)',
    periodo,
    0,
    {
      sneCents,
      nicCents,
      totalCents: sneCents + nicCents,
      naoAuditadasCount: naoAuditadas.length,
      naoAuditadasCents: naoAuditadas.reduce((a, s) => a + s.avoidedCents, 0),
    },
  );

  // 4. prazos (estado atual, nao do periodo): desconhecido e a confirmar NUNCA somem
  const open = openFines;
  const buckets: Record<DeadlineState, string[]> = { DESCONHECIDO: [], A_CONFIRMAR: [], VENCIDO: [], URGENTE: [], NO_PRAZO: [] };
  for (const f of open) buckets[deadlineStatus(f.driverIdDeadline, nowMs).state].push(f.id);
  const prazosBlock = bloco(
    'frotas.traffic_fines.driver_id_deadline + driver_id_deadline_source (origem do prazo)',
    'estado do prazo de indicacao (deadlineStatus): desconhecido = sem prazo ou sem origem; a confirmar = LEGADO_PADRAO; vencido = prazo de fonte passou; urgente = 72 h ou menos; no prazo = mais de 72 h',
    agora,
    buckets.DESCONHECIDO.length + buckets.A_CONFIRMAR.length,
    {
      desconhecido: { count: buckets.DESCONHECIDO.length, ids: buckets.DESCONHECIDO },
      aConfirmar: { count: buckets.A_CONFIRMAR.length, ids: buckets.A_CONFIRMAR },
      vencido: { count: buckets.VENCIDO.length, ids: buckets.VENCIDO },
      urgente: { count: buckets.URGENTE.length, ids: buckets.URGENTE },
      noPrazo: { count: buckets.NO_PRAZO.length, ids: buckets.NO_PRAZO },
    },
  );

  // 5. ranking por motorista (D-45 b: nº de multas e custo; sem pontos)
  const byDriver = fineTotalsByDriver(
    fines.map((f) => ({ driverId: f.driverId, infractionDate: f.infractionDate, originalCents: f.originalCents })),
    { fromDay: period.from, toDay: period.to },
  );
  const semCondutorRow = byDriver.find((d) => d.driverId === null) ?? null;
  const rankMotoristas = bloco(
    'frotas.traffic_fines agrupadas por condutor (fineTotalsByDriver)',
    'por motorista: numero de multas e soma do valor original no periodo; sem pontos nem gravidade (D-45 b). Multa sem condutor fica em "semCondutor", nunca atribuida a um motorista',
    periodo,
    0,
    {
      itens: byDriver
        .filter((d) => d.driverId !== null)
        .map((d) => ({
          driverId: d.driverId,
          nome: driverName.get(d.driverId as string) ?? null,
          multas: d.finesCount,
          custoCents: d.totalCents,
        })),
      semCondutor: semCondutorRow ? { multas: semCondutorRow.finesCount, custoCents: semCondutorRow.totalCents } : { multas: 0, custoCents: 0 },
    },
  );

  // 6. ranking por placa
  const plates = new Map<string, { plate: string; multas: number; custoCents: number; nicExposicaoCents: number; nicSemDado: number }>();
  for (const f of fines) {
    const e = plates.get(f.plate) ?? { plate: f.plate, multas: 0, custoCents: 0, nicExposicaoCents: 0, nicSemDado: 0 };
    e.multas += 1;
    e.custoCents += f.originalCents;
    plates.set(f.plate, e);
  }
  // M1: exposicao por placa = multas em aberto agora, independentemente do periodo (placa so com risco aberto aparece com 0 multas no periodo)
  for (const f of openFines) {
    const e = plates.get(f.plate) ?? { plate: f.plate, multas: 0, custoCents: 0, nicExposicaoCents: 0, nicSemDado: 0 };
    const r = nicRiskForFine({ originalCents: f.originalCents, admiteIndicacao: f.admiteIndicacao });
    if (r.status === 'RISCO') e.nicExposicaoCents += r.nicCents;
    else if (r.status === 'SEM_DADO') e.nicSemDado += 1;
    plates.set(f.plate, e);
  }
  const rankPlacas = bloco(
    'frotas.traffic_fines agrupadas por placa',
    'por placa: numero de multas e soma do valor original no periodo; exposicao NIC so de multas com admite_indicacao = true (as sem dado sao contadas a parte)',
    periodo,
    [...plates.values()].reduce((a, p) => a + p.nicSemDado, 0),
    { itens: [...plates.values()].sort((a, b) => b.custoCents - a.custoCents || a.plate.localeCompare(b.plate)) },
  );

  // 7. serie mensal do periodo (mes civil SP) a partir das linhas
  const months = monthsBetween(period.from, period.to);
  const series = months.map((ym) => ({
    mes: ym,
    rotulo: monthLabel(ym),
    multas: 0,
    valorOriginalCents: 0,
    economiaSneCents: 0,
    economiaNicCents: 0,
    exposicaoNicCents: 0,
    exposicaoNicSemDado: 0,
  }));
  const bucket = new Map(series.map((s) => [s.mes, s]));
  for (const f of fines) {
    const ym = (toCivilDaySP(f.infractionDate) as string).slice(0, 7);
    const s = bucket.get(ym);
    if (!s) continue;
    s.multas += 1;
    s.valorOriginalCents += f.originalCents;
  }
  // M1: a exposicao NIC de cada mes da serie e o risco em aberto agora das multas daquele mes (nao so do recorte por dia)
  for (const f of openFines) {
    const s = bucket.get((toCivilDaySP(f.infractionDate) as string).slice(0, 7));
    if (!s) continue;
    const r = nicRiskForFine({ originalCents: f.originalCents, admiteIndicacao: f.admiteIndicacao });
    if (r.status === 'RISCO') s.exposicaoNicCents += r.nicCents;
    else if (r.status === 'SEM_DADO') s.exposicaoNicSemDado += 1;
  }
  for (const sv of audited) {
    const s = bucket.get((toCivilDaySP(sv.occurredAt) as string).slice(0, 7));
    if (!s) continue;
    if (sv.eventType === 'SNE_DEADLINE_RESCUED') s.economiaSneCents += sv.avoidedCents;
    else if (sv.eventType === 'NIC_AVOIDED_BY_NOMINATION') s.economiaNicCents += sv.avoidedCents;
  }
  const serieBlock = bloco(
    'frotas.traffic_fines e frotas.audited_savings agrupadas por mes civil de Sao Paulo',
    'cada mes = soma das linhas do mes dentro do periodo (nenhum fator de escala); a exposicao NIC do mes e o risco em aberto agora das multas daquele mes; meses sem linha valem 0 e nao sao estimados',
    periodo,
    series.reduce((a, s) => a + s.exposicaoNicSemDado, 0),
    { itens: series },
  );

  // 8. saude da frota (T1): componentes com numerador/denominador/sem dado, sem indice nem meta
  const health: FleetHealth = fleetHealthComponents({
    crlv: input.vehicles.map((v) => isDocumentInForce(v.crlvExpiresAt, nowMs)),
    cnh: input.drivers.map((d) => isDocumentInForce(d.cnhExpiresAt, nowMs)),
    indicacoesNoPrazo: open.map((f) => {
      const st = deadlineStatus(f.driverIdDeadline, nowMs).state;
      return st === 'URGENTE' || st === 'NO_PRAZO' ? true : st === 'VENCIDO' ? false : null;
    }),
  });
  const saudeBlock = bloco(
    'frotas.vehicles.crlv_expires_at, frotas.drivers.cnh_expires_at, prazos de indicacao das multas abertas',
    'cada componente = itens em dia / itens com dado; itens sem dado ficam fora da conta e sao contados a parte; sem indice unico e sem meta (D-46)',
    agora,
    health.crlvEmDia.semDado + health.cnhEmDia.semDado + health.indicacoesNoPrazo.semDado,
    { componentes: health },
  );

  return {
    periodo,
    blocos: {
      multas: fineBlock,
      riscoNic: nicBlock,
      economia: economiaBlock,
      prazos: prazosBlock,
      rankingMotoristas: rankMotoristas,
      rankingPlacas: rankPlacas,
      serieMensal: serieBlock,
      saude: saudeBlock,
    },
  };
}
