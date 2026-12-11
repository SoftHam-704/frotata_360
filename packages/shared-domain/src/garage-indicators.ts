/**
 * Indicadores da garagem (War Game v4, G3). Funcoes PURAS: sem banco, sem rede,
 * sem relogio implicito (`now` entra como parametro). Dinheiro em CENTAVOS inteiros.
 * Definicoes: especialista revenda-veiculos cap. 04 e 13 (metodo, nao regra aprovada).
 * Sem faixa de aging, meta ou nota composta embutidas: tudo vem por parametro.
 * Sem dado suficiente o valor e `null` e o registro entra em `semDado`; nunca 0 por padrao.
 */

export type GarageDateInput = Date | string | null | undefined;
export type GarageDateSource = 'DERIVADA' | 'INFORMADA' | 'NOTA_FISCAL' | null | undefined;
export type GarageMilestone = 'stockEntryAt' | 'readyForSaleAt';
export type GarageTransferStatus = 'TRANSFERIDO' | 'PENDENTE' | null | undefined;

export interface GarageVehicleFact {
  id: string;
  /** ESTOQUE = no patio; VENDIDO = saiu por venda. Outros estados nao entram aqui. */
  situation: 'ESTOQUE' | 'VENDIDO';
  stockEntryAt?: GarageDateInput;
  stockEntryAtSource?: GarageDateSource;
  readyForSaleAt?: GarageDateInput;
  readyForSaleAtSource?: GarageDateSource;
  soldAt?: GarageDateInput;
  soldAtSource?: GarageDateSource;
  acquisitionCostCents?: number | null;
  preparationCostCents?: number | null;
  saleValueCents?: number | null;
  listedPriceCents?: number | null;
  /** Retido = capital preso (ex.: gravame, pendencia). null = nao informado. */
  retained?: boolean | null;
  transferStatus?: GarageTransferStatus;
}

export interface GaragePeriod {
  start: GarageDateInput;
  end: GarageDateInput;
}

export interface GarageAgingBand {
  label: string;
  /** Limite inferior inclusivo, em dias. */
  minDays: number;
  /** Limite superior inclusivo, em dias; null = sem teto. */
  maxDays: number | null;
}

const DAY_MS = 86_400_000;

export function toGarageTimestamp(value: GarageDateInput): number | null {
  if (value === null || value === undefined || value === '') return null;
  const t = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

export function isGarageCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function readMilestone(v: GarageVehicleFact, m: GarageMilestone): number | null {
  const date = m === 'stockEntryAt' ? v.stockEntryAt : v.readyForSaleAt;
  const source = m === 'stockEntryAt' ? v.stockEntryAtSource : v.readyForSaleAtSource;
  if (!source) return null; // data sem origem declarada nao conta
  return toGarageTimestamp(date);
}

function readSoldAt(v: GarageVehicleFact): number | null {
  if (!v.soldAtSource) return null;
  return toGarageTimestamp(v.soldAt);
}

function requireNow(now: GarageDateInput): number {
  const t = toGarageTimestamp(now);
  if (t === null) throw new Error('Informe "now" (data de referencia valida): o dominio nao le o relogio.');
  return t;
}

function requireMilestone(m: unknown): GarageMilestone {
  if (m !== 'stockEntryAt' && m !== 'readyForSaleAt') {
    throw new Error('Informe o marco de entrada no estoque: "stockEntryAt" ou "readyForSaleAt". Nao ha marco padrao.');
  }
  return m;
}

function requirePeriod(p: GaragePeriod): { start: number; end: number; days: number } {
  const start = toGarageTimestamp(p?.start);
  const end = toGarageTimestamp(p?.end);
  if (start === null || end === null || end <= start) {
    throw new Error('Informe o periodo (inicio e fim validos, fim depois do inicio).');
  }
  return { start, end, days: (end - start) / DAY_MS };
}

function median(sorted: number[]): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  const mid = Math.floor(n / 2);
  const upper = sorted[mid];
  if (upper === undefined) return null;
  if (n % 2 === 1) return upper;
  const lower = sorted[mid - 1];
  if (lower === undefined) return null;
  return Math.floor((lower + upper) / 2); // centavos inteiros (arredonda para baixo)
}

function daysBetween(from: number, to: number): number | null {
  if (to < from) return null; // data no futuro = dado inconsistente
  return Math.floor((to - from) / DAY_MS);
}

// ---------------------------------------------------------------------------
// 1. Capital no patio (livre x retido)
// ---------------------------------------------------------------------------
export interface GarageCapitalResult {
  /** Soma de aquisicao + preparacao dos veiculos em estoque com custo completo. null = nada computavel. */
  totalCents: number | null;
  freeCents: number | null;
  retainedCents: number | null;
  /** Veiculos computados no total. */
  counted: number;
  /** Veiculos em estoque sem custo valido (aquisicao ou preparacao nulos/nao inteiros). */
  semDado: number;
  /** Computados no total, mas sem informacao de retencao (ficam fora de livre/retido). */
  semDadoRetencao: number;
}

export function computeGarageCapital(vehicles: GarageVehicleFact[]): GarageCapitalResult {
  let total = 0, free = 0, retained = 0, counted = 0, semDado = 0, semRet = 0, nFree = 0, nRet = 0;
  for (const v of vehicles) {
    if (v.situation !== 'ESTOQUE') continue;
    if (!isGarageCents(v.acquisitionCostCents) || !isGarageCents(v.preparationCostCents)) { semDado++; continue; }
    const cost = v.acquisitionCostCents + v.preparationCostCents;
    total += cost; counted++;
    if (v.retained === true) { retained += cost; nRet++; }
    else if (v.retained === false) { free += cost; nFree++; }
    else semRet++;
  }
  return {
    totalCents: counted ? total : null,
    freeCents: nFree ? free : null,
    retainedCents: nRet ? retained : null,
    counted, semDado, semDadoRetencao: semRet,
  };
}

// ---------------------------------------------------------------------------
// 2. Dias em estoque por veiculo
// ---------------------------------------------------------------------------
export interface GarageDaysInStockItem { id: string; days: number }
export interface GarageDaysInStockResult { items: GarageDaysInStockItem[] | null; semDado: number }

export function computeDaysInStock(
  vehicles: GarageVehicleFact[],
  opts: { now: GarageDateInput; milestone: GarageMilestone },
): GarageDaysInStockResult {
  const now = requireNow(opts?.now);
  const milestone = requireMilestone(opts?.milestone);
  const items: GarageDaysInStockItem[] = [];
  let semDado = 0;
  for (const v of vehicles) {
    if (v.situation !== 'ESTOQUE') continue;
    const from = readMilestone(v, milestone);
    const days = from === null ? null : daysBetween(from, now);
    if (days === null) { semDado++; continue; }
    items.push({ id: v.id, days });
  }
  return { items: items.length ? items : null, semDado };
}

// ---------------------------------------------------------------------------
// 3. Aging por faixas RECEBIDAS (sem faixa padrao)
// ---------------------------------------------------------------------------
export interface GarageAgingBucket { label: string; minDays: number; maxDays: number | null; count: number; capitalCents: number | null }
export interface GarageAgingResult { buckets: GarageAgingBucket[] | null; outsideBands: number; semDado: number }

export function validateAgingBands(bands: GarageAgingBand[] | null | undefined): GarageAgingBand[] {
  if (!Array.isArray(bands) || bands.length === 0) {
    throw new Error('Faixas de aging sao obrigatorias: a loja precisa configura-las. Nao ha faixa padrao.');
  }
  const sorted = [...bands].sort((a, b) => a.minDays - b.minDays);
  sorted.forEach((b, i) => {
    if (!b.label || !Number.isInteger(b.minDays) || b.minDays < 0 || (b.maxDays !== null && (!Number.isInteger(b.maxDays) || b.maxDays < b.minDays))) {
      throw new Error(`Faixa de aging invalida: "${b?.label ?? ''}".`);
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      if (prev === undefined) return;
      if (prev.maxDays === null || prev.maxDays >= b.minDays) {
        throw new Error(`Faixas de aging se sobrepoem: "${prev.label}" e "${b.label}".`);
      }
    }
  });
  return sorted;
}

export function computeAging(
  vehicles: GarageVehicleFact[],
  opts: { now: GarageDateInput; milestone: GarageMilestone; bands: GarageAgingBand[] },
): GarageAgingResult {
  const bands = validateAgingBands(opts?.bands);
  const { items, semDado } = computeDaysInStock(vehicles, opts);
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const buckets: GarageAgingBucket[] = bands.map((b) => ({ ...b, count: 0, capitalCents: null }));
  let outsideBands = 0;
  for (const it of items ?? []) {
    const bucket = buckets.find((b) => it.days >= b.minDays && (b.maxDays === null || it.days <= b.maxDays));
    if (!bucket) { outsideBands++; continue; }
    bucket.count++;
    const v = byId.get(it.id)!;
    if (isGarageCents(v.acquisitionCostCents) && isGarageCents(v.preparationCostCents)) {
      bucket.capitalCents = (bucket.capitalCents ?? 0) + v.acquisitionCostCents + v.preparationCostCents;
    }
  }
  return { buckets: items ? buckets : null, outsideBands, semDado };
}

// ---------------------------------------------------------------------------
// 4. Capital parado (acima do marco recebido)
// ---------------------------------------------------------------------------
export interface GarageIdleCapitalResult { idleCents: number | null; idleCount: number; semDado: number }

export function computeIdleCapital(
  vehicles: GarageVehicleFact[],
  opts: { now: GarageDateInput; milestone: GarageMilestone; thresholdDays: number },
): GarageIdleCapitalResult {
  if (!Number.isInteger(opts?.thresholdDays) || opts.thresholdDays < 0) {
    throw new Error('Informe o marco de dias do capital parado (inteiro >= 0). Nao ha marco padrao.');
  }
  const { items, semDado } = computeDaysInStock(vehicles, opts);
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  let sum = 0, n = 0, semCusto = 0;
  for (const it of items ?? []) {
    if (it.days <= opts.thresholdDays) continue;
    const v = byId.get(it.id)!;
    if (!isGarageCents(v.acquisitionCostCents) || !isGarageCents(v.preparationCostCents)) { semCusto++; continue; }
    sum += v.acquisitionCostCents + v.preparationCostCents; n++;
  }
  return { idleCents: n ? sum : null, idleCount: n, semDado: semDado + semCusto };
}

// ---------------------------------------------------------------------------
// 5. Giro do periodo e dias medios
// ---------------------------------------------------------------------------
export interface GarageTurnoverResult {
  /** vendidos no periodo / estoque medio. null = sem dado ou estoque medio zero. */
  turnover: number | null;
  averageStock: number | null;
  soldInPeriod: number | null;
  /** Dias do periodo / giro. null quando giro nulo ou zero. */
  averageDays: number | null;
  semDado: number;
}

export function computeTurnover(
  vehicles: GarageVehicleFact[],
  opts: { period: GaragePeriod; milestone: GarageMilestone },
): GarageTurnoverResult {
  const { start, end, days } = requirePeriod(opts?.period);
  const milestone = requireMilestone(opts?.milestone);
  let semDado = 0, sold = 0, stockDays = 0, usable = 0;
  for (const v of vehicles) {
    const entry = readMilestone(v, milestone);
    const soldAt = readSoldAt(v);
    if (entry === null || (v.situation === 'VENDIDO' && soldAt === null)) { semDado++; continue; }
    usable++;
    const leave = v.situation === 'VENDIDO' ? soldAt! : Number.POSITIVE_INFINITY;
    if (leave < entry) { semDado++; usable--; continue; }
    const overlap = Math.min(leave, end) - Math.max(entry, start);
    if (overlap > 0) stockDays += overlap / DAY_MS;
    if (v.situation === 'VENDIDO' && soldAt! >= start && soldAt! < end) sold++;
  }
  if (usable === 0) return { turnover: null, averageStock: null, soldInPeriod: null, averageDays: null, semDado };
  const averageStock = stockDays / days;
  if (averageStock <= 0) return { turnover: null, averageStock: 0, soldInPeriod: sold, averageDays: null, semDado };
  const turnover = sold / averageStock;
  return { turnover, averageStock, soldInPeriod: sold, averageDays: turnover > 0 ? days / turnover : null, semDado };
}

// ---------------------------------------------------------------------------
// 6. Margem bruta por unidade, mediana e piores
// ---------------------------------------------------------------------------
export interface GarageMarginItem { id: string; marginCents: number }
export interface GarageMarginResult {
  items: GarageMarginItem[] | null;
  totalCents: number | null;
  medianCents: number | null;
  negativeCount: number;
  /** Menores margens primeiro (inclui negativas). */
  worst: GarageMarginItem[];
  semDado: number;
}

export function computeUnitMargins(
  vehicles: GarageVehicleFact[],
  opts: { period: GaragePeriod; worstCount: number },
): GarageMarginResult {
  const { start, end } = requirePeriod(opts?.period);
  if (!Number.isInteger(opts?.worstCount) || opts.worstCount < 0) {
    throw new Error('Informe quantas piores unidades listar (inteiro >= 0).');
  }
  const items: GarageMarginItem[] = [];
  let semDado = 0;
  for (const v of vehicles) {
    if (v.situation !== 'VENDIDO') continue;
    const soldAt = readSoldAt(v);
    if (soldAt === null) { semDado++; continue; }
    if (soldAt < start || soldAt >= end) continue;
    if (!isGarageCents(v.saleValueCents) || !isGarageCents(v.acquisitionCostCents) || !isGarageCents(v.preparationCostCents)) { semDado++; continue; }
    items.push({ id: v.id, marginCents: v.saleValueCents - v.acquisitionCostCents - v.preparationCostCents });
  }
  if (!items.length) return { items: null, totalCents: null, medianCents: null, negativeCount: 0, worst: [], semDado };
  const ordered = [...items].sort((a, b) => a.marginCents - b.marginCents);
  return {
    items,
    totalCents: items.reduce((s, i) => s + i.marginCents, 0),
    medianCents: median(ordered.map((i) => i.marginCents)),
    negativeCount: items.filter((i) => i.marginCents < 0).length,
    worst: ordered.slice(0, opts.worstCount),
    semDado,
  };
}

// ---------------------------------------------------------------------------
// 7. Desconto anuncio -> fechamento
// ---------------------------------------------------------------------------
export interface GarageDiscountItem { id: string; discountCents: number; discountBasisPoints: number | null }
export interface GarageDiscountResult {
  items: GarageDiscountItem[] | null;
  totalCents: number | null;
  medianCents: number | null;
  semDado: number;
}

export function computeListingDiscount(vehicles: GarageVehicleFact[], opts: { period: GaragePeriod }): GarageDiscountResult {
  const { start, end } = requirePeriod(opts?.period);
  const items: GarageDiscountItem[] = [];
  let semDado = 0;
  for (const v of vehicles) {
    if (v.situation !== 'VENDIDO') continue;
    const soldAt = readSoldAt(v);
    if (soldAt === null) { semDado++; continue; }
    if (soldAt < start || soldAt >= end) continue;
    if (!isGarageCents(v.listedPriceCents) || !isGarageCents(v.saleValueCents)) { semDado++; continue; }
    const discountCents = v.listedPriceCents - v.saleValueCents; // negativo = vendeu acima do anuncio
    items.push({
      id: v.id,
      discountCents,
      discountBasisPoints: v.listedPriceCents > 0 ? Math.round((discountCents * 10_000) / v.listedPriceCents) : null,
    });
  }
  if (!items.length) return { items: null, totalCents: null, medianCents: null, semDado };
  return {
    items,
    totalCents: items.reduce((s, i) => s + i.discountCents, 0),
    medianCents: median(items.map((i) => i.discountCents).sort((a, b) => a - b)),
    semDado,
  };
}

// ---------------------------------------------------------------------------
// 8. Dias desde a venda sem transferencia
// ---------------------------------------------------------------------------
export interface GarageUntransferredItem { id: string; days: number }
export interface GarageUntransferredResult { items: GarageUntransferredItem[] | null; semDado: number }

export function computeDaysSinceSaleWithoutTransfer(
  vehicles: GarageVehicleFact[],
  opts: { now: GarageDateInput },
): GarageUntransferredResult {
  const now = requireNow(opts?.now);
  const items: GarageUntransferredItem[] = [];
  let semDado = 0;
  for (const v of vehicles) {
    if (v.situation !== 'VENDIDO') continue;
    if (v.transferStatus === 'TRANSFERIDO') continue;
    const soldAt = readSoldAt(v);
    const days = v.transferStatus === 'PENDENTE' && soldAt !== null ? daysBetween(soldAt, now) : null;
    if (days === null) { semDado++; continue; }
    items.push({ id: v.id, days });
  }
  return { items: items.length ? items : null, semDado };
}

// ---------------------------------------------------------------------------
// 9. Precedencia das datas do veiculo (INFORMADA > NOTA_FISCAL > DERIVADA)
// ---------------------------------------------------------------------------
export type GarageDateSourceName = 'INFORMADA' | 'NOTA_FISCAL' | 'DERIVADA';
export interface GarageDateValue { value: GarageDateInput; source?: GarageDateSource }
export interface GarageResolvedDate { value: GarageDateInput; source: GarageDateSourceName; changed: boolean }

const DATE_SOURCE_RANK: Record<GarageDateSourceName, number> = { DERIVADA: 1, NOTA_FISCAL: 2, INFORMADA: 3 };

function normalizeDateSource(source: GarageDateSource): GarageDateSourceName {
  return source === 'INFORMADA' || source === 'NOTA_FISCAL' ? source : 'DERIVADA'; // valor sem origem = DERIVADA
}

/**
 * Decide qual data vale quando chega um candidato. Fonte de menor precedencia NUNCA sobrescreve
 * a de maior. Mesma precedencia: so a INFORMADA troca (a DERIVADA e a NOTA_FISCAL nao oscilam).
 * `changed` = o valor/origem resultante difere do atual.
 */
export function resolveGarageDate(current: GarageDateValue | null | undefined, candidate: GarageDateValue): GarageResolvedDate {
  const curTs = toGarageTimestamp(current?.value);
  const candTs = toGarageTimestamp(candidate?.value);
  const curSource = normalizeDateSource(current?.source);
  const candSource = normalizeDateSource(candidate?.source);
  if (candTs === null) {
    return { value: curTs === null ? null : current!.value, source: curSource, changed: false };
  }
  if (curTs === null) return { value: candidate.value, source: candSource, changed: true };
  const curRank = DATE_SOURCE_RANK[curSource];
  const candRank = DATE_SOURCE_RANK[candSource];
  const wins = candRank > curRank || (candRank === curRank && candSource === 'INFORMADA');
  if (!wins) return { value: current!.value, source: curSource, changed: false };
  return { value: candidate.value, source: candSource, changed: candTs !== curTs || candSource !== curSource };
}

// ---------------------------------------------------------------------------
// 10. Serie mensal de vendas (mes CIVIL de Sao Paulo)
// ---------------------------------------------------------------------------
export interface GarageMonthlySalesItem {
  /** Mes civil em America/Sao_Paulo, 'YYYY-MM'. */
  month: string;
  /** Veiculos vendidos no mes (com data de venda no periodo), com ou sem dado de valor/custo. */
  units: number;
  /** Veiculos do mes com venda, compra e preparacao validos (base dos dois valores abaixo). */
  unitsWithData: number;
  /** Soma do valor de venda dos veiculos com dado completo. null = nenhum com dado (nunca 0 inventado). */
  saleValueCents: number | null;
  /** Margem bruta somada dos veiculos com dado completo. null = nenhum com dado. */
  marginCents: number | null;
}
export interface GarageMonthlySalesResult { months: GarageMonthlySalesItem[]; semDado: number }

const SP_MONTH_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' });

/** 'YYYY-MM' do instante, no fuso America/Sao_Paulo (nunca o fuso do servidor). */
export function garageCivilMonth(ts: number): string {
  const parts = SP_MONTH_FORMAT.formatToParts(new Date(ts));
  const year = parts.find((p) => p.type === 'year')!.value;
  const month = parts.find((p) => p.type === 'month')!.value;
  return `${year}-${month}`;
}

/** Indice inteiro de mes (ano*12 + mes-1) a partir da chave 'YYYY-MM'; null se a chave nao for parseavel. */
function monthIndexOfKey(key: string): number | null {
  const m = /^(-?\d+)-(\d{2})$/.exec(key);
  return m ? Number(m[1]) * 12 + (Number(m[2]) - 1) : null;
}

function keyOfMonthIndex(idx: number): string {
  const y = Math.floor(idx / 12);
  return `${y}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** Teto duro de meses na serie (100 anos): o laco NUNCA depende de comparar chaves de texto. */
const MAX_MONTHLY_SERIES = 1200;

export function computeMonthlySales(
  vehicles: GarageVehicleFact[],
  opts: { period: GaragePeriod },
): GarageMonthlySalesResult {
  const { start, end } = requirePeriod(opts?.period);
  const months = new Map<string, GarageMonthlySalesItem>();
  const startIdx = monthIndexOfKey(garageCivilMonth(start));
  const endIdx = monthIndexOfKey(garageCivilMonth(end - 1));
  // iteracoes = meses entre inicio e fim (aritmetica de inteiros), com teto; chave inesperada => serie vazia
  const count = startIdx === null || endIdx === null ? 0 : Math.min(Math.max(endIdx - startIdx + 1, 0), MAX_MONTHLY_SERIES);
  for (let i = 0; i < count; i++) {
    const key = keyOfMonthIndex(startIdx! + i);
    months.set(key, { month: key, units: 0, unitsWithData: 0, saleValueCents: null, marginCents: null });
  }
  let semDado = 0;
  for (const v of vehicles) {
    if (v.situation !== 'VENDIDO') continue;
    const soldAt = readSoldAt(v);
    if (soldAt === null) { semDado++; continue; }
    if (soldAt < start || soldAt >= end) continue;
    const item = months.get(garageCivilMonth(soldAt));
    if (!item) { semDado++; continue; } // fora do mapa (periodo gigante/chave anomala): nunca estoura
    item.units++;
    if (!isGarageCents(v.saleValueCents) || !isGarageCents(v.acquisitionCostCents) || !isGarageCents(v.preparationCostCents)) { semDado++; continue; }
    item.unitsWithData++;
    item.saleValueCents = (item.saleValueCents ?? 0) + v.saleValueCents;
    item.marginCents = (item.marginCents ?? 0) + (v.saleValueCents - v.acquisitionCostCents - v.preparationCostCents);
  }
  return { months: [...months.values()], semDado };
}
