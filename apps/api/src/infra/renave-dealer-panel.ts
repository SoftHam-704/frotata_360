import {
  computeAging,
  computeGarageCapital,
  computeIdleCapital,
  computeListingDiscount,
  computeMonthlySales,
  computeTurnover,
  computeUnitMargins,
  computeDaysSinceSaleWithoutTransfer,
  computeDaysInStock,
  isGarageCents,
  type GarageAgingBand,
  type GarageMilestone,
  type GarageVehicleFact,
} from '../../../../packages/shared-domain/src/garage-indicators.ts';
import { cancellationsByOperation } from '../../../../packages/shared-domain/src/garage-operations.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { requireAdmin, requireRoles } from './authz-roles.ts';
import {
  RenaveDealerError,
  bookSituation,
  buildReconciliationDivergences,
  listBookArt330Pg,
  livePendingOperations,
  notCancelledSql,
  parseStrictInstant,
  isPlausibleYearText,
  setListedPricePg,
  type RenaveBookEntry,
  type RenaveDateSource,
  type RenaveOperationRecord,
  type RenaveStockState,
  type RenaveStockVehicle,
  type createInMemoryRenaveDealerService,
} from './renave-dealer-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';
import { matchGroup } from './route-match.ts';

/**
 * API do painel da garagem (War Game v4, G4). O servidor calcula; a tela so exibe.
 * Os numeros saem das funcoes puras da G3 (garage-indicators), a mesma funcao para os dois modos
 * (PostgreSQL e memoria): so o CARREGAMENTO dos dados muda. Sem faixa, marco ou meta padrao.
 */

export type PanelMilestoneSetting = 'ENTRADA_ESTOQUE' | 'PRONTO_PARA_VENDA';
export interface PanelSettings {
  stockEntryMilestone: PanelMilestoneSetting | null;
  agingBandLimitsDays: number[] | null;
  /** Limite de dias no patio do card "capital parado" (012). Sem padrao: null = a loja ainda nao definiu. */
  capitalParadoLimitDays: number | null;
  updatedByUserId: string | null;
  updatedAt: string | null;
}
const EMPTY_SETTINGS: PanelSettings = {
  stockEntryMilestone: null,
  agingBandLimitsDays: null,
  capitalParadoLimitDays: null,
  updatedByUserId: null,
  updatedAt: null,
};

type LocalDealer = ReturnType<typeof createInMemoryRenaveDealerService>;

export function createInMemoryPanelSettingsStore() {
  const byTenant = new Map<string, PanelSettings>();
  return {
    get(tenantId: string): PanelSettings {
      return byTenant.get(tenantId) ?? EMPTY_SETTINGS;
    },
    set(tenantId: string, value: PanelSettings): void {
      byTenant.set(tenantId, value);
    },
  };
}
export type LocalPanelSettingsStore = ReturnType<typeof createInMemoryPanelSettingsStore>;

/** Subconjunto do veiculo que o painel usa (nunca SELECT *). */
export type PanelVehicle = Pick<
  RenaveStockVehicle,
  | 'id' | 'plate' | 'vinChassi' | 'brand' | 'stockState' | 'aptitudeStatus' | 'entryTitle'
  | 'nfeEntryKey' | 'nfeExitKey' | 'purchaseValueCents' | 'prepCostCents' | 'saleValueCents'
  | 'listedPriceCents' | 'stockEntryAt' | 'stockEntryAtSource' | 'readyForSaleAt'
  | 'readyForSaleAtSource' | 'soldAt' | 'soldAtSource'
>;
export interface PanelPendingOps {
  total: number;
  items: Array<{
    id: string;
    stockVehicleId: string;
    operationType: string;
    status: string;
    occurredAt: string;
    errorMessageUser: string | null;
  }>;
}

const YARD_STATES: readonly string[] = ['EM_ESTOQUE', 'ESTOQUE_VINCULADO'];
const SOLD_STATES: readonly string[] = ['VENDIDO_AGUARDANDO_CRV', 'BAIXADO_CRV_EMITIDO'];
const ALL_STATES: readonly string[] = [
  'EM_AVALIACAO', 'APTIDAO_CONSULTADA', 'ENTRADA_SOLICITADA', 'EM_ESTOQUE', 'ESTOQUE_VINCULADO',
  'CONSIGNADO_EM_TRANSFERENCIA', 'SAIDA_SOLICITADA', 'AGUARDANDO_CONFIRMACAO_LOJA',
  'VENDIDO_AGUARDANDO_CRV', 'BAIXADO_CRV_EMITIDO', 'DEVOLVIDO_PROPRIETARIO',
];
const QUEUE_LIMIT = 50;
const LIST_LIMIT = 20;
const DAY_MS = 86_400_000;

function cmpPlateNullLast(a: { placa: string | null; stockVehicleId: string }, b: { placa: string | null; stockVehicleId: string }): number {
  if (a.placa !== b.placa) return a.placa === null ? 1 : b.placa === null ? -1 : a.placa < b.placa ? -1 : 1;
  return a.stockVehicleId < b.stockVehicleId ? -1 : a.stockVehicleId > b.stockVehicleId ? 1 : 0;
}

function toFact(v: PanelVehicle): GarageVehicleFact | null {
  const inYard = YARD_STATES.includes(v.stockState);
  const sold = SOLD_STATES.includes(v.stockState);
  if (!inYard && !sold) return null;
  return {
    id: v.id,
    situation: inYard ? 'ESTOQUE' : 'VENDIDO',
    stockEntryAt: v.stockEntryAt,
    stockEntryAtSource: v.stockEntryAtSource,
    readyForSaleAt: v.readyForSaleAt,
    readyForSaleAtSource: v.readyForSaleAtSource,
    soldAt: v.soldAt,
    soldAtSource: v.soldAtSource,
    // coluna NOT NULL DEFAULT 0 (009): custo <= 0 e "sem dado", nunca custo real
    acquisitionCostCents: v.purchaseValueCents > 0 ? v.purchaseValueCents : null,
    preparationCostCents: v.prepCostCents,
    saleValueCents: v.saleValueCents,
    listedPriceCents: v.listedPriceCents,
    // decisao provisoria (ledger v4): "retido" = ESTOQUE_VINCULADO
    retained: inYard ? v.stockState === 'ESTOQUE_VINCULADO' : null,
    transferStatus: sold ? (v.stockState === 'BAIXADO_CRV_EMITIDO' ? 'TRANSFERIDO' : 'PENDENTE') : null,
  };
}

export function bandsFromLimits(limits: readonly number[]): GarageAgingBand[] {
  let previousMax = -1;
  const bands: GarageAgingBand[] = limits.map((max) => {
    const min = previousMax + 1;
    previousMax = max;
    return { label: `${min} a ${max} dias`, minDays: min, maxDays: max };
  });
  return bands.concat([{ label: `${previousMax + 1}+ dias`, minDays: previousMax + 1, maxDays: null }]);
}

function bloco<T extends Record<string, unknown>>(
  fonte: string,
  formula: string,
  periodo: Record<string, unknown>,
  semDado: number,
  extra: T,
) {
  return { fonte, formula, periodo, semDado, ...extra };
}

export interface PanelPeriod {
  from: string;
  to: string;
}

export function parsePanelPeriod(query: URLSearchParams): { from: number; to: number; days: number } {
  const rawFrom = query.get('from');
  const rawTo = query.get('to');
  if (!rawFrom || !rawTo) {
    throw new RenaveDealerError(400, 'Informe o período: from e to (AAAA-MM-DD ou ISO com fuso). O servidor não assume período.');
  }
  const bound = (raw: string, isEnd: boolean): number => {
    if (/^\d{4}-/.test(raw.trim()) && !isPlausibleYearText(raw.trim())) {
      throw new RenaveDealerError(400, `Ano fora do intervalo aceito (1990 a 2100) no período: ${raw}.`);
    }
    const t = parseStrictInstant(raw);
    if (t === null) {
      throw new RenaveDealerError(400, `Data inválida no período: ${raw}. Use AAAA-MM-DD ou ISO com fuso (Z ou +-hh:mm).`);
    }
    // "to" so com data = dia inclusivo (fim exclusivo = inicio do dia seguinte), fuso America/Sao_Paulo
    return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) && isEnd ? t + DAY_MS : t;
  };
  const from = bound(rawFrom, false);
  const to = bound(rawTo, true);
  if (to <= from) throw new RenaveDealerError(400, 'Período inválido: o fim deve ser depois do início.');
  if ((to - from) / DAY_MS > 3660) throw new RenaveDealerError(400, 'Período longo demais (máximo de 3660 dias).');
  return { from, to, days: (to - from) / DAY_MS };
}

export interface PanelInput {
  vehicles: PanelVehicle[];
  pendingOps: PanelPendingOps;
  settings: PanelSettings;
  readiness: unknown;
  period: { from: number; to: number; days: number };
  now: Date;
}

/** Montagem do painel: funcao pura, a mesma para o modo PostgreSQL e o modo local. */
export function buildPanelPayload(input: PanelInput) {
  const { vehicles, pendingOps, settings, period, now } = input;
  const nowIso = now.toISOString();
  const plateById = new Map(vehicles.map((v) => [v.id, v.plate]));
  const facts = vehicles.map(toFact).filter((f): f is GarageVehicleFact => f !== null);
  const posicao = { tipo: 'POSICAO_ATUAL', em: nowIso };
  const periodo = {
    tipo: 'PERIODO',
    from: new Date(period.from).toISOString(),
    to: new Date(period.to).toISOString(),
    fimExclusivo: true,
    dias: period.days,
  };
  const milestone: GarageMilestone | null =
    settings.stockEntryMilestone === 'ENTRADA_ESTOQUE'
      ? 'stockEntryAt'
      : settings.stockEntryMilestone === 'PRONTO_PARA_VENDA'
        ? 'readyForSaleAt'
        : null;
  const limits = settings.agingBandLimitsDays && settings.agingBandLimitsDays.length ? settings.agingBandLimitsDays : null;
  const configuredAging = milestone !== null && limits !== null;
  const needConfig = (fonte: string, formula: string, per: Record<string, unknown>, missing: string[]) =>
    bloco(fonte, formula, per, 0, { precisaConfigurar: true, configurar: missing, valor: null });

  // 1. Capital no patio (livre x retido)
  const cap = computeGarageCapital(facts);
  const capitalPatio = bloco(
    'renave_stock_vehicles (veículos em EM_ESTOQUE e ESTOQUE_VINCULADO)',
    'soma de (valor de compra + custo de preparação) dos veículos no pátio; retido = ESTOQUE_VINCULADO, livre = EM_ESTOQUE',
    posicao,
    cap.semDado,
    {
      totalCents: cap.totalCents,
      livreCents: cap.freeCents,
      retidoCents: cap.retainedCents,
      veiculos: cap.counted,
      semDadoRetencao: cap.semDadoRetencao,
    },
  );

  // 2. Idade do estoque por faixas dos PARAMETROS da empresa
  const idadeFonte = 'renave_stock_vehicles (datas com origem) + garage_dashboard_settings (marco e faixas da empresa)';
  const idadeFormula = 'dias entre o marco de entrada configurado e hoje, agrupados nas faixas configuradas pela loja';
  const missing: string[] = [];
  if (milestone === null) missing.push('stockEntryMilestone');
  if (limits === null) missing.push('agingBandLimitsDays');
  let idadeEstoque;
  if (configuredAging) {
    const aging = computeAging(facts, { now, milestone: milestone!, bands: bandsFromLimits(limits!) });
    idadeEstoque = bloco(idadeFonte, idadeFormula, posicao, aging.semDado, {
      precisaConfigurar: false,
      faixas: aging.buckets,
      foraDasFaixas: aging.outsideBands,
    });
  } else {
    idadeEstoque = needConfig(idadeFonte, idadeFormula, posicao, missing);
  }
  // Capital parado depende SO do marco de entrada + limite proprio da loja (capitalParadoLimitDays);
  // NAO usa a ultima faixa como marco e NAO exige faixas de aging.
  const idleFormula = 'soma de (compra + preparação) dos veículos no pátio acima de um limite de dias próprio da loja';
  const idleMissing: string[] = [];
  if (milestone === null) idleMissing.push('stockEntryMilestone');
  if (settings.capitalParadoLimitDays === null || settings.capitalParadoLimitDays === undefined) idleMissing.push('capitalParadoLimitDays');
  let capitalParado;
  if (idleMissing.length) {
    capitalParado = needConfig(idadeFonte, idleFormula, posicao, idleMissing);
  } else {
    const idle = computeIdleCapital(facts, { now, milestone: milestone!, thresholdDays: settings.capitalParadoLimitDays! });
    capitalParado = bloco(idadeFonte, idleFormula, posicao, idle.semDado, {
      precisaConfigurar: false,
      limiteDias: settings.capitalParadoLimitDays,
      capitalCents: idle.idleCents,
      veiculos: idle.idleCount,
    });
  }

  // 3. Vendas e margem bruta por unidade do periodo
  const margins = computeUnitMargins(facts, { period: { start: periodo.from, end: periodo.to }, worstCount: 5 });
  const nMargin = margins.items?.length ?? 0;
  const vendasMargem = bloco(
    'renave_stock_vehicles (veículos vendidos com data de venda no período)',
    'margem bruta da unidade = valor de venda - valor de compra - custo de preparação; média = soma / unidades',
    periodo,
    margins.semDado,
    {
      unidades: margins.items ? nMargin : null,
      margemTotalCents: margins.totalCents,
      margemMediaCents: margins.totalCents !== null && nMargin ? Math.round(margins.totalCents / nMargin) : null,
      margemMedianaCents: margins.medianCents,
      unidadesNegativas: margins.negativeCount,
      piores: margins.worst.map((w) => ({ id: w.id, placa: plateById.get(w.id) ?? null, margemCents: w.marginCents })),
    },
  );

  // 3b. Serie mensal (mes civil de Sao Paulo) das vendas do periodo
  const monthly = computeMonthlySales(facts, { period: { start: periodo.from, end: periodo.to } });
  const serieMensal = bloco(
    'renave_stock_vehicles (veículos vendidos com data de venda no período, agrupados por mês civil de São Paulo)',
    'por mês: unidades vendidas; valor de venda e margem bruta somados só dos veículos com venda, compra e preparação válidos (margem = venda - compra - preparação); mês sem venda = 0 unidades e valores nulos',
    periodo,
    monthly.semDado,
    {
      meses: monthly.months.map((m) => ({
        mes: m.month,
        unidades: m.units,
        unidadesComDado: m.unitsWithData,
        valorVendaCents: m.saleValueCents,
        margemBrutaCents: m.marginCents,
      })),
    },
  );

  // 4. Giro do periodo
  const giroFonte = 'renave_stock_vehicles (entrada, venda e marco configurado)';
  const giroFormula = 'giro = vendidos no período / estoque médio do período; dias médios = dias do período / giro';
  let giro;
  if (milestone === null) {
    giro = needConfig(giroFonte, giroFormula, periodo, ['stockEntryMilestone']);
  } else {
    const t = computeTurnover(facts, { period: { start: periodo.from, end: periodo.to }, milestone });
    giro = bloco(giroFonte, giroFormula, periodo, t.semDado, {
      precisaConfigurar: false,
      giro: t.turnover,
      estoqueMedio: t.averageStock,
      vendidosNoPeriodo: t.soldInPeriod,
      diasMedios: t.averageDays,
    });
  }

  // 5. Desconto anuncio -> fechamento (so com preco anunciado)
  const disc = computeListingDiscount(facts, { period: { start: periodo.from, end: periodo.to } });
  const descontoAnuncio = bloco(
    'renave_stock_vehicles (preço anunciado e valor de venda; só vendidos com preço anunciado)',
    'desconto = preço anunciado - valor de fechamento (negativo = vendeu acima do anúncio)',
    periodo,
    disc.semDado,
    {
      unidades: disc.items ? disc.items.length : null,
      descontoTotalCents: disc.totalCents,
      descontoMedianoCents: disc.medianCents,
    },
  );

  // 6. Vendidos sem transferencia
  const untr = computeDaysSinceSaleWithoutTransfer(facts, { now });
  const vendidosSemTransferencia = bloco(
    'renave_stock_vehicles (VENDIDO_AGUARDANDO_CRV com data de venda)',
    'dias entre a data da venda e hoje, para veículos vendidos cujo novo CRV ainda não foi confirmado',
    posicao,
    untr.semDado,
    {
      veiculos: untr.items ? untr.items.length : null,
      maiorDias: untr.items ? Math.max(...untr.items.map((i) => i.days)) : null,
      itens: (untr.items ?? [])
        .slice()
        .sort((a, b) => b.days - a.days || (a.id < b.id ? -1 : 1))
        .slice(0, LIST_LIMIT)
        .map((i) => ({ id: i.id, placa: plateById.get(i.id) ?? null, dias: i.days })),
    },
  );

  // 7. Composicao do patio (so veiculos no patio, so em custo)
  const byBrand = new Map<string, { quantidade: number; custoCents: number }>();
  let compSemDado = 0;
  for (const v of vehicles) {
    if (!YARD_STATES.includes(v.stockState)) continue;
    if (!isGarageCents(v.purchaseValueCents) || v.purchaseValueCents <= 0 || !isGarageCents(v.prepCostCents)) {
      compSemDado++;
      continue;
    }
    const key = v.brand?.trim() || 'SEM MARCA';
    const cur = byBrand.get(key) ?? { quantidade: 0, custoCents: 0 };
    cur.quantidade++;
    cur.custoCents += v.purchaseValueCents + v.prepCostCents;
    byBrand.set(key, cur);
  }
  const composicao = [...byBrand.entries()]
    .map(([marca, x]) => ({ marca, ...x }))
    .sort((a, b) => b.custoCents - a.custoCents || (a.marca < b.marca ? -1 : 1));
  const composicaoPatio = bloco(
    'renave_stock_vehicles (veículos no pátio)',
    'custo (compra + preparação) agrupado por marca; não inclui veículos fora do pátio nem valor de venda',
    posicao,
    compSemDado,
    {
      porMarca: composicao.length ? composicao : null,
      totalCustoCents: composicao.length ? composicao.reduce((s, c) => s + c.custoCents, 0) : null,
    },
  );

  // 8. Fila de acao
  const divergences = buildReconciliationDivergences(vehicles);
  const aptidaoPendente = divergences.filter((d) => d.code === 'APTIDAO_PENDENTE');
  const divergenciasReais = divergences.filter((d) => d.code !== 'APTIDAO_PENDENTE');
  const transfersOpen = vehicles.filter((v) => v.stockState === 'VENDIDO_AGUARDANDO_CRV');
  const transferDays = new Map(
    (computeDaysSinceSaleWithoutTransfer(facts, { now }).items ?? []).map((i) => [i.id, i.days] as const),
  );
  const filaAcao = bloco(
    'renave_operations_queue (PENDENTE e REJEITADA_COM_CRITICA) + conciliação dos veículos',
    'contagens de pendências que exigem ação; aptidão pendente = veículo em avaliação sem consulta; transferência em aberto = VENDIDO_AGUARDANDO_CRV',
    posicao,
    0,
    {
      operacoes: {
        total: pendingOps.total,
        itens: pendingOps.items.slice(0, QUEUE_LIMIT).map((o) => ({ ...o, placa: plateById.get(o.stockVehicleId) ?? null })),
      },
      divergencias: {
        total: divergenciasReais.length,
        itens: divergenciasReais.slice(0, QUEUE_LIMIT).map((d) => ({
          stockVehicleId: d.stockVehicleId, placa: d.plate, severidade: d.severity, codigo: d.code, mensagem: d.message,
        })),
      },
      aptidaoPendente: {
        total: aptidaoPendente.length,
        itens: aptidaoPendente
          .map((d) => ({ stockVehicleId: d.stockVehicleId, placa: (d.plate || null) as string | null }))
          .sort(cmpPlateNullLast)
          .slice(0, QUEUE_LIMIT),
      },
      transferenciasEmAberto: {
        total: transfersOpen.length,
        itens: transfersOpen
          .map((v) => ({ stockVehicleId: v.id, placa: v.plate || null, dias: transferDays.get(v.id) ?? null }))
          .sort((a, b) => {
            if (a.dias !== b.dias) return a.dias === null ? 1 : b.dias === null ? -1 : b.dias - a.dias;
            return cmpPlateNullLast(a, b);
          })
          .slice(0, QUEUE_LIMIT),
      },
    },
  );

  // 9. Prontidao (motor do v3, company-profile-service)
  const prontidao = bloco(
    'company-profile-service (evaluateReadiness)',
    'prontidao do cadastro da empresa para operar o nicho ativo, calculada pelo motor do v3',
    posicao,
    0,
    { resumo: input.readiness },
  );

  return {
    geradoEm: nowIso,
    periodo,
    parametros: {
      configurado: configuredAging,
      marcoEntrada: settings.stockEntryMilestone,
      limitesAgingDias: settings.agingBandLimitsDays,
      capitalParadoLimitDays: settings.capitalParadoLimitDays,
    },
    capitalPatio,
    idadeEstoque,
    capitalParado,
    vendasMargem,
    serieMensal,
    giro,
    descontoAnuncio,
    vendidosSemTransferencia,
    composicaoPatio,
    filaAcao,
    prontidao,
  };
}

// ---------------------------------------------------------------------------
// Carregamento (PostgreSQL) — colunas explicitas, sem SELECT *
// ---------------------------------------------------------------------------
const PANEL_VEHICLE_COLUMNS = `id, plate, vin_chassi, brand, stock_state, aptitude_status, entry_title, nfe_entry_key,
       nfe_exit_key, purchase_value_cents, prep_cost_cents, sale_value_cents, listed_price_cents,
       stock_entry_at, stock_entry_at_source, ready_for_sale_at, ready_for_sale_at_source, sold_at, sold_at_source`;

function iso(v: unknown): string | null {
  return v ? new Date(String(v)).toISOString() : null;
}
function numOrNull(v: unknown): number | null {
  return v !== null && v !== undefined ? Number(v) : null;
}

export function mapPanelVehicleRow(r: Record<string, unknown>): PanelVehicle {
  return {
    id: String(r.id),
    plate: String(r.plate),
    vinChassi: String(r.vin_chassi),
    brand: String(r.brand),
    stockState: r.stock_state as RenaveStockState,
    aptitudeStatus: r.aptitude_status as PanelVehicle['aptitudeStatus'],
    entryTitle: r.entry_title ? (r.entry_title as PanelVehicle['entryTitle']) : null,
    nfeEntryKey: r.nfe_entry_key ? String(r.nfe_entry_key).trim() : null,
    nfeExitKey: r.nfe_exit_key ? String(r.nfe_exit_key).trim() : null,
    purchaseValueCents: Number(r.purchase_value_cents ?? 0),
    // nulo nao e zero: segue como sem dado (a coluna e NOT NULL, mas nao inventamos 0)
    prepCostCents: numOrNull(r.prep_cost_cents) as number,
    saleValueCents: numOrNull(r.sale_value_cents),
    listedPriceCents: numOrNull(r.listed_price_cents),
    stockEntryAt: iso(r.stock_entry_at),
    stockEntryAtSource: (r.stock_entry_at_source as RenaveDateSource) ?? null,
    readyForSaleAt: iso(r.ready_for_sale_at),
    readyForSaleAtSource: (r.ready_for_sale_at_source as RenaveDateSource) ?? null,
    soldAt: iso(r.sold_at),
    soldAtSource: (r.sold_at_source as RenaveDateSource) ?? null,
  };
}

function mapSettingsRow(r: Record<string, unknown> | undefined): PanelSettings {
  if (!r) return EMPTY_SETTINGS;
  return {
    stockEntryMilestone: r.stock_entry_milestone ? (String(r.stock_entry_milestone) as PanelMilestoneSetting) : null,
    agingBandLimitsDays: Array.isArray(r.aging_band_limits_days) ? (r.aging_band_limits_days as unknown[]).map(Number) : null,
    capitalParadoLimitDays: numOrNull(r.capital_parado_limit_days),
    updatedByUserId: r.updated_by_user_id ? String(r.updated_by_user_id) : null,
    updatedAt: iso(r.updated_at),
  };
}

const SETTINGS_SQL = `SELECT stock_entry_milestone, aging_band_limits_days, capital_parado_limit_days, updated_by_user_id, updated_at
                        FROM frotas.garage_dashboard_settings WHERE empresa_id = $1`;

export async function getPanelSettingsPg(appPool: PgPoolLike, empresaId: number): Promise<PanelSettings> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query(SETTINGS_SQL, [empresaId]);
    return mapSettingsRow(res.rows[0] as Record<string, unknown> | undefined);
  });
}

export function validatePanelSettingsInput(
  body: Record<string, unknown> | null | undefined,
  current: PanelSettings,
): { stockEntryMilestone: PanelMilestoneSetting | null; agingBandLimitsDays: number[] | null; capitalParadoLimitDays: number | null } {
  const hasMilestone = body?.stockEntryMilestone !== undefined;
  const hasLimits = body?.agingBandLimitsDays !== undefined;
  const hasIdle = body?.capitalParadoLimitDays !== undefined;
  if (!hasMilestone && !hasLimits && !hasIdle) {
    throw new RenaveDealerError(422, 'Informe o marco de entrada (stockEntryMilestone), as faixas de aging (agingBandLimitsDays) e/ou o limite de capital parado (capitalParadoLimitDays). Não há valor padrão.');
  }
  let milestone = current.stockEntryMilestone;
  let limits = current.agingBandLimitsDays;
  let idleDays = current.capitalParadoLimitDays;
  if (hasIdle) {
    const d = body!.capitalParadoLimitDays;
    // null enviado de forma explicita limpa o parametro; qualquer outro valor fora de 1..3650 inteiro e recusado
    if (d !== null && (typeof d !== 'number' || !Number.isSafeInteger(d) || d < 1 || d > 3650)) {
      throw new RenaveDealerError(422, 'Limite de capital parado: informe um número inteiro de dias entre 1 e 3650.');
    }
    idleDays = d as number | null;
  }
  if (hasMilestone) {
    const m = body!.stockEntryMilestone;
    if (m !== 'ENTRADA_ESTOQUE' && m !== 'PRONTO_PARA_VENDA') {
      throw new RenaveDealerError(422, 'Marco de entrada inválido: use ENTRADA_ESTOQUE ou PRONTO_PARA_VENDA.');
    }
    milestone = m;
  }
  if (hasLimits) {
    const l = body!.agingBandLimitsDays;
    if (!Array.isArray(l) || l.length < 1 || l.length > 12) {
      throw new RenaveDealerError(422, 'Faixas de aging: informe de 1 a 12 limites em dias.');
    }
    for (let i = 0; i < l.length; i++) {
      if (typeof l[i] !== 'number' || !Number.isSafeInteger(l[i]) || l[i] <= 0 || l[i] > 36500) {
        throw new RenaveDealerError(422, 'Faixas de aging: cada limite deve ser um número inteiro positivo de dias.');
      }
      if (i > 0 && l[i] <= l[i - 1]) {
        throw new RenaveDealerError(422, 'Faixas de aging: os limites devem ser estritamente crescentes.');
      }
    }
    limits = l as number[];
  }
  return { stockEntryMilestone: milestone, agingBandLimitsDays: limits, capitalParadoLimitDays: idleDays };
}

export async function upsertPanelSettingsPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  body: Record<string, unknown>,
): Promise<PanelSettings> {
  return withTenantContext(appPool, empresaId, async (client) => {
    // garante a linha ANTES de travar (1a gravacao): sem ela, dois PUTs parciais leriam vazio e o 2o zeraria o campo do 1o.
    // Colunas de parametro ficam nulas (permitido pelos CHECKs); so empresa_id e autor sao obrigatorios.
    await client.query(
      `INSERT INTO frotas.garage_dashboard_settings (empresa_id, updated_by_user_id) VALUES ($1, $2) ON CONFLICT (empresa_id) DO NOTHING`,
      [empresaId, actorUserId],
    );
    // trava a linha na transacao: PUT parcial preserva o que nao foi enviado, sem corrida entre admins
    const curRes = await client.query(`${SETTINGS_SQL} FOR UPDATE`, [empresaId]);
    const current = mapSettingsRow(curRes.rows[0] as Record<string, unknown> | undefined);
    const next = validatePanelSettingsInput(body, current);
    const res = await client.query(
      `INSERT INTO frotas.garage_dashboard_settings (empresa_id, stock_entry_milestone, aging_band_limits_days, capital_parado_limit_days, updated_by_user_id, updated_at)
       VALUES ($1, $2, $3::integer[], $4, $5, NOW())
       ON CONFLICT (empresa_id) DO UPDATE SET
         stock_entry_milestone = EXCLUDED.stock_entry_milestone,
         aging_band_limits_days = EXCLUDED.aging_band_limits_days,
         capital_parado_limit_days = EXCLUDED.capital_parado_limit_days,
         updated_by_user_id = EXCLUDED.updated_by_user_id,
         updated_at = NOW()
       RETURNING stock_entry_milestone, aging_band_limits_days, capital_parado_limit_days, updated_by_user_id, updated_at`,
      [empresaId, next.stockEntryMilestone, next.agingBandLimitsDays, next.capitalParadoLimitDays, actorUserId],
    );
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'GARAGE_PANEL_SETTINGS_UPDATED',
      entityType: 'garage_dashboard_settings',
      entityId: String(empresaId),
      payload: {
        stockEntryMilestone: next.stockEntryMilestone,
        agingBandLimitsDays: next.agingBandLimitsDays,
        capitalParadoLimitDays: next.capitalParadoLimitDays,
      },
    });
    return mapSettingsRow(res.rows[0] as Record<string, unknown>);
  });
}

/**
 * Fila que limpa (H1, item 14): aptidao rejeitada nao conta como pendente quando ha declaracao posterior do
 * mesmo veiculo ou quando ele ja saiu da avaliacao. Mesma regra de `livePendingOperations` (modo memoria).
 */
const SUPERSEDED_APTITUDE_SQL = `o.operation_type = 'CONSULTA_APTIDAO' AND o.status = 'REJEITADA_COM_CRITICA' AND (
  EXISTS (SELECT 1 FROM frotas.renave_operations_queue o2
           WHERE o2.empresa_id = o.empresa_id AND o2.stock_vehicle_id = o.stock_vehicle_id
             AND o2.operation_type = 'CONSULTA_APTIDAO' AND o2.occurred_at > o.occurred_at)
  OR EXISTS (SELECT 1 FROM frotas.renave_stock_vehicles v
              WHERE v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id
                AND v.stock_state NOT IN ('EM_AVALIACAO', 'APTIDAO_CONSULTADA')))`;

async function loadPanelInputPg(appPool: PgPoolLike, empresaId: number) {
  return withTenantContext(appPool, empresaId, async (client) => {
    const [vehRes, setRes, cntRes, opsRes] = await Promise.all([
      client.query(`SELECT ${PANEL_VEHICLE_COLUMNS} FROM frotas.renave_stock_vehicles WHERE empresa_id = $1`, [empresaId]),
      client.query(SETTINGS_SQL, [empresaId]),
      client.query(
        `SELECT count(*)::int AS n FROM frotas.renave_operations_queue o
          WHERE o.empresa_id = $1 AND o.status IN ('PENDENTE', 'REJEITADA_COM_CRITICA') AND ${notCancelledSql('o')}
            AND NOT (${SUPERSEDED_APTITUDE_SQL})`,
        [empresaId],
      ),
      client.query(
        `SELECT o.id, o.stock_vehicle_id, o.operation_type, o.status, o.occurred_at, o.error_message_user
           FROM frotas.renave_operations_queue o
          WHERE o.empresa_id = $1 AND o.status IN ('PENDENTE', 'REJEITADA_COM_CRITICA') AND ${notCancelledSql('o')}
            AND NOT (${SUPERSEDED_APTITUDE_SQL})
          ORDER BY o.occurred_at DESC, o.id LIMIT ${QUEUE_LIMIT}`,
        [empresaId],
      ),
    ]);
    return {
      vehicles: vehRes.rows.map((r) => mapPanelVehicleRow(r as Record<string, unknown>)),
      settings: mapSettingsRow(setRes.rows[0] as Record<string, unknown> | undefined),
      pendingOps: {
        total: Number((cntRes.rows[0] as { n?: number })?.n ?? 0),
        items: opsRes.rows.map((r) => pendingOpFromRow(r as Record<string, unknown>)),
      } as PanelPendingOps,
    };
  });
}

function pendingOpFromRow(x: Record<string, unknown>): PanelPendingOps['items'][number] {
  return {
    id: String(x.id),
    stockVehicleId: String(x.stock_vehicle_id),
    operationType: String(x.operation_type),
    status: String(x.status),
    occurredAt: new Date(String(x.occurred_at)).toISOString(),
    errorMessageUser: x.error_message_user ? String(x.error_message_user) : null,
  };
}

function cmpOpsDesc(a: { occurredAt: string; id: string }, b: { occurredAt: string; id: string }): number {
  if (a.occurredAt !== b.occurredAt) return a.occurredAt < b.occurredAt ? 1 : -1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function loadPanelInputLocal(local: LocalDealer, settings: LocalPanelSettingsStore, tenantId: string) {
  const pending = livePendingOperations(local.getOperations(tenantId) as RenaveOperationRecord[], local.getVehicles(tenantId) as RenaveStockVehicle[]).sort(
    cmpOpsDesc,
  );
  return {
    vehicles: local.getVehicles(tenantId) as PanelVehicle[],
    settings: settings.get(tenantId),
    pendingOps: {
      total: pending.length,
      items: pending.slice(0, QUEUE_LIMIT).map((o: RenaveOperationRecord) => ({
        id: o.id,
        stockVehicleId: o.stockVehicleId,
        operationType: o.operationType,
        status: o.status,
        occurredAt: o.occurredAt,
        errorMessageUser: o.errorMessageUser,
      })),
    } as PanelPendingOps,
  };
}

// ---------------------------------------------------------------------------
// Veiculos do painel (paginado) e Livro do art. 330
// ---------------------------------------------------------------------------
function parsePage(query: URLSearchParams, defaultSize: number, maxSize: number) {
  const page = query.get('page') === null ? 1 : Number(query.get('page'));
  const pageSize = query.get('pageSize') === null ? defaultSize : Number(query.get('pageSize'));
  if (!Number.isSafeInteger(page) || page < 1) throw new RenaveDealerError(400, 'page deve ser um inteiro maior ou igual a 1.');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > maxSize) {
    throw new RenaveDealerError(400, `pageSize deve ser um inteiro entre 1 e ${maxSize}.`);
  }
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(offset)) throw new RenaveDealerError(400, 'page fora do intervalo permitido.');
  return { page, pageSize, offset };
}

function paged<T>(items: T[], total: number, page: number, pageSize: number, extra: Record<string, unknown> = {}) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize), items, ...extra };
}

/** Contagem por estado: so estados com veiculos aparecem (sem zero inventado para estado ausente). */
function countsByState(rows: Array<{ state: string; n: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.state] = (out[r.state] ?? 0) + r.n;
  return out;
}

function panelListItem(v: Record<string, unknown>) {
  return {
    id: String(v.id),
    plate: String(v.plate),
    brand: String(v.brand),
    model: String(v.model),
    version: v.version ? String(v.version) : null,
    yearFab: Number(v.year_fab),
    yearModel: Number(v.year_model),
    stockState: String(v.stock_state),
    aptitudeStatus: String(v.aptitude_status),
    purchaseValueCents: Number(v.purchase_value_cents ?? 0),
    prepCostCents: Number(v.prep_cost_cents ?? 0),
    saleValueCents: numOrNull(v.sale_value_cents),
    listedPriceCents: numOrNull(v.listed_price_cents),
    stockEntryAt: iso(v.stock_entry_at),
    stockEntryAtSource: v.stock_entry_at_source ? String(v.stock_entry_at_source) : null,
    readyForSaleAt: iso(v.ready_for_sale_at),
    readyForSaleAtSource: v.ready_for_sale_at_source ? String(v.ready_for_sale_at_source) : null,
    soldAt: iso(v.sold_at),
    soldAtSource: v.sold_at_source ? String(v.sold_at_source) : null,
    updatedAt: iso(v.updated_at),
  };
}

/**
 * Campos derivados da lista de veiculos (servidor calcula, a tela so formata).
 * custoTotalCents = compra + preparo (preparo ausente conta 0 so se a compra existir; compra <= 0 = sem dado, igual ao capital).
 * diasNoPatio = marco de entrada CONFIGURADO ate agora, so para veiculos no patio; sem marco/data/patio = null.
 */
export function enrichPanelListItem(
  item: ReturnType<typeof panelListItem>,
  milestoneSetting: PanelMilestoneSetting | null,
  now: Date,
) {
  const custoTotalCents =
    isGarageCents(item.purchaseValueCents) && item.purchaseValueCents > 0
      ? item.purchaseValueCents + (isGarageCents(item.prepCostCents) ? item.prepCostCents : 0)
      : null;
  let diasNoPatio: number | null = null;
  const milestone: GarageMilestone | null =
    milestoneSetting === 'ENTRADA_ESTOQUE' ? 'stockEntryAt' : milestoneSetting === 'PRONTO_PARA_VENDA' ? 'readyForSaleAt' : null;
  if (milestone !== null && YARD_STATES.includes(item.stockState)) {
    const r = computeDaysInStock(
      [{
        id: item.id,
        situation: 'ESTOQUE',
        stockEntryAt: item.stockEntryAt,
        stockEntryAtSource: item.stockEntryAtSource as RenaveDateSource,
        readyForSaleAt: item.readyForSaleAt,
        readyForSaleAtSource: item.readyForSaleAtSource as RenaveDateSource,
      }],
      { now, milestone },
    );
    diasNoPatio = r.items?.[0]?.days ?? null;
  }
  return { ...item, custoTotalCents, diasNoPatio };
}

function snake(v: RenaveStockVehicle): Record<string, unknown> {
  return {
    id: v.id, plate: v.plate, brand: v.brand, model: v.model, version: v.version, year_fab: v.yearFab,
    year_model: v.yearModel, stock_state: v.stockState, aptitude_status: v.aptitudeStatus,
    purchase_value_cents: v.purchaseValueCents, prep_cost_cents: v.prepCostCents, sale_value_cents: v.saleValueCents,
    listed_price_cents: v.listedPriceCents, stock_entry_at: v.stockEntryAt, stock_entry_at_source: v.stockEntryAtSource,
    ready_for_sale_at: v.readyForSaleAt, ready_for_sale_at_source: v.readyForSaleAtSource, sold_at: v.soldAt,
    sold_at_source: v.soldAtSource, updated_at: v.updatedAt,
  };
}

async function listPanelVehiclesPg(
  appPool: PgPoolLike,
  empresaId: number,
  f: { state: string | null; q: string | null; limit: number; offset: number },
) {
  return withTenantContext(appPool, empresaId, async (client) => {
    const where = ['empresa_id = $1'];
    const params: unknown[] = [empresaId];
    if (f.state) {
      params.push(f.state);
      where.push(`stock_state = $${params.length}`);
    }
    if (f.q) {
      params.push(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const p = `$${params.length}`;
      where.push(`(plate ILIKE ${p} OR brand ILIKE ${p} OR model ILIKE ${p} OR vin_chassi ILIKE ${p})`);
    }
    const w = where.join(' AND ');
    const cnt = await client.query(`SELECT count(*)::int AS n FROM frotas.renave_stock_vehicles WHERE ${w}`, params);
    const res = await client.query(
      `SELECT id, plate, brand, model, version, year_fab, year_model, stock_state, aptitude_status,
              purchase_value_cents, prep_cost_cents, sale_value_cents, listed_price_cents,
              stock_entry_at, stock_entry_at_source, ready_for_sale_at, ready_for_sale_at_source,
              sold_at, sold_at_source, updated_at
         FROM frotas.renave_stock_vehicles WHERE ${w}
        ORDER BY updated_at DESC, id LIMIT ${f.limit} OFFSET ${f.offset}`,
      params,
    );
    // contagem por estado de TODA a empresa (independe de page/q/state): chips de filtro
    const byState = await client.query(
      `SELECT stock_state, count(*)::int AS n FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 GROUP BY stock_state`,
      [empresaId],
    );
    const setRes = await client.query(SETTINGS_SQL, [empresaId]);
    const settings = mapSettingsRow(setRes.rows[0] as Record<string, unknown> | undefined);
    const now = new Date();
    return {
      total: Number((cnt.rows[0] as { n?: number })?.n ?? 0),
      items: res.rows.map((r) => enrichPanelListItem(panelListItem(r as Record<string, unknown>), settings.stockEntryMilestone, now)),
      contagemPorEstado: countsByState(byState.rows.map((r) => ({ state: String((r as Record<string, unknown>).stock_state), n: Number((r as Record<string, unknown>).n) }))),
    };
  });
}

/** Livro no modo memoria: retrato gravado na operacao e a mesma situacao do PG. */
export function listBookLocal(local: LocalDealer, tenantId: string, page: { limit: number; offset: number } | null) {
  const all: RenaveOperationRecord[] = local.getOperations(tenantId);
  const cancelled = cancellationsByOperation(all);
  const ops = [...all].sort(cmpOpsDesc);
  const slice = page ? ops.slice(page.offset, page.offset + page.limit) : ops;
  const entries: RenaveBookEntry[] = slice.map((op) => {
    const v = op.vehicleSnapshot;
    const by = cancelled.get(op.id) ?? null;
    const cancel = {
      cancelsOperationId: op.cancelsOperationId ?? null,
      cancelledByOperationId: by?.id ?? null,
      cancelledByUserId: by?.operatorUserId ?? null,
      cancelledAt: by?.occurredAt ?? null,
    };
    return {
      id: op.id,
      occurredAt: op.occurredAt,
      operationType: op.operationType,
      legalTitle: op.legalTitle,
      status: op.status,
      protocolId: op.protocolId,
      providerId: op.providerId,
      vinChassi: v?.vinChassi ?? '',
      plate: v?.plate ?? '',
      model: v ? `${v.brand} ${v.model}`.trim() : '',
      nfeNumber: op.nfeNumber,
      nfeKey: op.nfeKey,
      valueCents: op.operationValueCents,
      operatorUserId: op.operatorUserId,
      ...cancel,
      situation: bookSituation({ ...cancel, target: op.cancelsOperationId ? (all.find((o) => o.id === op.cancelsOperationId) ?? null) : null }),
    };
  });
  return { total: ops.length, entries };
}

// ---------------------------------------------------------------------------
// Despachante (server.ts chama uma unica vez; devolve true quando tratou a rota)
// ---------------------------------------------------------------------------
export interface PanelRouteContext {
  method: string;
  pathname: string;
  query: URLSearchParams;
  actor: { id: string; role: string | undefined };
  tenantId: string;
  pg: { pool: PgPoolLike; empresaId: number } | null;
  local: { dealer: LocalDealer; settings: LocalPanelSettingsStore };
  readiness: unknown;
  readBody: () => Promise<Record<string, unknown>>;
  send: (status: number, body: unknown) => void;
}

const BOOK_LEGAL_BASIS = 'Art. 330 do CTB + Resolucao CONTRAN 1.026/2026 (Livro Eletronico RENAVE)';
const PREFIX = '/api/v1/renave-dealer/';

export async function handleRenaveDealerPanelRoute(ctx: PanelRouteContext): Promise<boolean> {
  const { method, pathname, query, pg, send } = ctx;
  if (!pathname.startsWith(PREFIX)) return false;
  const route = pathname.slice(PREFIX.length);

  if (method === 'GET' && route === 'panel') {
    const period = parsePanelPeriod(query);
    const data = pg ? await loadPanelInputPg(pg.pool, pg.empresaId) : loadPanelInputLocal(ctx.local.dealer, ctx.local.settings, ctx.tenantId);
    send(200, buildPanelPayload({ ...data, readiness: ctx.readiness, period, now: new Date() }));
    return true;
  }

  if (method === 'GET' && route === 'panel/vehicles') {
    const { page, pageSize, offset } = parsePage(query, 25, 100);
    const state = query.get('state');
    if (state && !ALL_STATES.includes(state)) throw new RenaveDealerError(400, 'Estado do veículo inválido.');
    const q = query.get('q')?.trim() || null;
    if (pg) {
      const r = await listPanelVehiclesPg(pg.pool, pg.empresaId, { state, q, limit: pageSize, offset });
      send(200, paged(r.items, r.total, page, pageSize, { contagemPorEstado: r.contagemPorEstado }));
      return true;
    }
    const needle = q?.toLowerCase() ?? null;
    const everyVehicle: RenaveStockVehicle[] = ctx.local.dealer.getVehicles(ctx.tenantId);
    const contagemPorEstado = countsByState(
      Object.entries(
        everyVehicle.reduce<Record<string, number>>((m, v) => ((m[v.stockState] = (m[v.stockState] ?? 0) + 1), m), {}),
      ).map(([state, n]) => ({ state, n })),
    );
    const localSettings = ctx.local.settings.get(ctx.tenantId);
    const nowLocal = new Date();
    const all = everyVehicle
      .filter((v: RenaveStockVehicle) => !state || v.stockState === state)
      .filter(
        (v: RenaveStockVehicle) =>
          !needle || [v.plate, v.brand, v.model, v.vinChassi].some((x) => String(x).toLowerCase().includes(needle)),
      )
      .sort((a: RenaveStockVehicle, b: RenaveStockVehicle) => (a.updatedAt !== b.updatedAt ? (a.updatedAt < b.updatedAt ? 1 : -1) : a.id < b.id ? -1 : 1));
    send(
      200,
      paged(
        all.slice(offset, offset + pageSize).map((v: RenaveStockVehicle) =>
          enrichPanelListItem(panelListItem(snake(v)), localSettings.stockEntryMilestone, nowLocal)),
        all.length, page, pageSize, { contagemPorEstado },
      ),
    );
    return true;
  }

  if (method === 'GET' && (route === 'book' || route === 'book/export')) {
    const exporting = route === 'book/export';
    const pageArgs = exporting ? null : parsePage(query, 50, 200);
    const win = pageArgs ? { limit: pageArgs.pageSize, offset: pageArgs.offset } : null;
    const r = pg ? await listBookArt330Pg(pg.pool, pg.empresaId, win) : listBookLocal(ctx.local.dealer, ctx.tenantId, win);
    const head = { legalBasis: BOOK_LEGAL_BASIS, generatedAtIso: new Date().toISOString() };
    if (pageArgs) {
      send(200, { ...head, ...paged(r.entries, r.total, pageArgs.page, pageArgs.pageSize) });
    } else {
      send(200, { ...head, total: r.entries.length, entries: r.entries });
    }
    return true;
  }

  if (route === 'panel-settings' && (method === 'GET' || method === 'PUT')) {
    if (method === 'GET') {
      send(200, pg ? await getPanelSettingsPg(pg.pool, pg.empresaId) : ctx.local.settings.get(ctx.tenantId));
      return true;
    }
    const authz = requireAdmin(ctx.actor.role, 'alterar os parâmetros do painel da garagem');
    if (!authz.ok) {
      send(authz.statusCode, { error: authz.error });
      return true;
    }
    const body = await ctx.readBody();
    if (pg) {
      send(200, await upsertPanelSettingsPg(pg.pool, pg.empresaId, ctx.actor.id, body));
      return true;
    }
    const current = ctx.local.settings.get(ctx.tenantId);
    const next = validatePanelSettingsInput(body, current);
    const saved: PanelSettings = { ...next, updatedByUserId: ctx.actor.id, updatedAt: new Date().toISOString() };
    ctx.local.settings.set(ctx.tenantId, saved);
    send(200, saved);
    return true;
  }

  const priceMatch = /^vehicles\/([^/]+)\/listed-price$/.exec(route);
  if (method === 'PUT' && priceMatch) {
    const authz = requireRoles(ctx.actor.role, ['ADMIN', 'FLEET_MANAGER'], 'definir ou remarcar o preço anunciado');
    if (!authz.ok) {
      send(authz.statusCode, { error: authz.error });
      return true;
    }
    const body = await ctx.readBody();
    const saved = pg
      ? await setListedPricePg(pg.pool, pg.empresaId, ctx.actor.id, matchGroup(priceMatch, 1), body)
      : ctx.local.dealer.setListedPrice(ctx.tenantId, ctx.actor.id, matchGroup(priceMatch, 1), body);
    send(200, saved);
    return true;
  }

  return false;
}
