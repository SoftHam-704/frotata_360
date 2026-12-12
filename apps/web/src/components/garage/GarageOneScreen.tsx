/**
 * ============================================================================
 * GarageOneScreen — a primeira tela do Painel da Garagem (tudo que pede ação, sem rolar)
 * ============================================================================
 * Componente de apresentação: faixa de 6 cards, "Hoje na loja" compacto e os minis da
 * direita. Nada é calculado aqui: os números vêm prontos do servidor. Cada card/mini
 * apenas pede ao pai (GaragePanelView) para abrir o modal com o bloco completo.
 *
 * MAPA CARD / MINI → MODAL (blocos reaproveitados, sem reescrever cálculo)
 * ----------------------------------------------------------------------------
 * | Card / mini               | Modal (bloco existente)                        |
 * |---------------------------|------------------------------------------------|
 * | Capital no pátio          | GarageHero only="capital"                      |
 * | Capital parado            | GarageHero only="parado"                       |
 * | Margem bruta              | GarageHero only="margem"                       |
 * | Giro                      | GarageHero only="giro"                         |
 * | Anúncio × fechamento      | GarageHero only="desconto"                     |
 * | Pós-venda documental      | GarageHero only="posvenda"                     |
 * | Hoje na loja (ver todas)  | ActionCockpit (lista completa + dossiê)        |
 * | Vendas por mês (mini)     | GarageHero only="vendas"                       |
 * | Idade do estoque (mini)   | StockIntelligence only="idadeMarcas"           |
 * | Selo de regularidade      | StockIntelligence only="regularidade"          |
 * | Veículos da loja          | tela de Estoque (navegação, sem modal)         |
 * ============================================================================
 */

import React, { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { buildCockpitRows, type CockpitTab } from './ActionCockpit';
import {
  formatCents,
  compareCockpitRows,
  formatCardCents,
  formatCompactCents,
  formatNumber,
  formatYearMonth,
  getSeverityMeta,
  isNeedsConfig,
} from './format';
import {
  BlockInfoPopover,
  CardErrorState,
  GarageMercosulPlate,
} from './GarageUiPrimitives';
import type { GaragePanelData, GarageVehicleRef } from './types';

export type GarageModalKey =
  | 'capital'
  | 'parado'
  | 'margem'
  | 'giro'
  | 'desconto'
  | 'posvenda'
  | 'hoje'
  | 'vendas'
  | 'idade'
  | 'regularidade';

type CardTone = 'neutral' | 'warning' | 'critical';

const PANEL_SURFACE =
  'rounded-2xl bg-[var(--brand-obsidian-surface)] text-[var(--brand-pure-white)] border border-[var(--mist-soft-ice)]/20 shadow-[0_18px_40px_-28px_rgba(1,1,1,0.92)]';

const TONE_BORDER: Record<CardTone, string> = {
  neutral: 'border-[var(--mist-soft-ice)]/20 hover:border-[var(--brand-luminous-cyan)]/55',
  warning: 'border-[var(--status-warning)]/55 hover:border-[var(--status-warning)]',
  critical: 'border-[var(--status-critical)]/65 hover:border-[var(--status-critical)]',
};

const TONE_TEXT: Record<CardTone, string> = {
  neutral: 'text-[var(--mist-soft-ice)]',
  warning: 'text-[var(--status-warning)]',
  critical: 'text-[var(--status-critical)]',
};

const TODAY_TABS: Array<{ id: CockpitTab; label: string }> = [
  { id: 'divergencias', label: 'Divergências' },
  { id: 'operacoes', label: 'Operações RENAVE' },
  { id: 'aptidao', label: 'Aptidão' },
  { id: 'transferencias', label: 'Transferências' },
];

const TODAY_ROWS = 5;
const AGE_MINI_ROWS = 5;

interface KpiCardProps {
  label: string;
  /** Número principal; `null` quando o indicador precisa de parâmetro ("configurar"). */
  value: string | null;
  context: string;
  tone?: CardTone;
  /** Texto completo do número quando o card mostra a forma compacta. */
  fullValue?: string;
  onOpen: () => void;
  info: React.ReactNode;
}

function KpiCard({ label, value, context, tone = 'neutral', fullValue, onOpen, info }: KpiCardProps) {
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-label={`${label}: ${fullValue ?? value ?? 'precisa de configuração'}. ${context}. Abrir detalhes.`}
        className={`w-full h-full text-left rounded-xl bg-[var(--brand-obsidian-surface)] border px-3.5 pt-2.5 pb-2.5 pr-10 transition-colors cursor-pointer ${TONE_BORDER[tone]}`}
      >
        <span className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)] truncate">
          {label}
        </span>
        {value === null ? (
          <span className="mt-1.5 block font-data text-xl font-bold leading-none text-[var(--mist-soft-ice)]">
            configurar
          </span>
        ) : (
          <span
            title={fullValue}
            className="mt-1.5 block font-data text-[21px] sm:text-[26px] font-bold tracking-[-0.03em] leading-none tabular-nums whitespace-nowrap text-[var(--brand-pure-white)]"
          >
            {value}
          </span>
        )}
        <span className={`mt-1.5 block font-data text-[11px] leading-snug truncate ${TONE_TEXT[tone]}`}>
          {context}
        </span>
      </button>
      <div className="absolute top-2 right-2">{info}</div>
    </div>
  );
}

function KpiSkeleton() {
  return (
    <div
      className="h-[92px] rounded-xl border border-[var(--mist-soft-ice)]/15 bg-[var(--brand-obsidian-surface)] animate-pulse px-3.5 py-3 flex flex-col justify-between"
      aria-busy="true"
      aria-label="Carregando indicador"
    >
      <div className="h-2.5 w-24 rounded bg-[var(--brand-petrol-mid)]/35" />
      <div className="h-6 w-28 rounded bg-[var(--brand-petrol-mid)]/35" />
      <div className="h-2.5 w-20 rounded bg-[var(--brand-petrol-mid)]/35" />
    </div>
  );
}

interface GarageOneScreenProps {
  data: GaragePanelData | null;
  loading: boolean;
  error: string | null;
  /** Total de veículos da loja (o mesmo que a tela de Estoque lista). */
  vehicleTotal: number | null;
  todayTab: CockpitTab;
  onTodayTabChange: (tab: CockpitTab) => void;
  onOpen: (key: GarageModalKey, trigger?: GarageVehicleRef) => void;
  onOpenStock: () => void;
  onRefresh: () => void;
}

export function GarageOneScreen({
  data,
  loading,
  error,
  vehicleTotal,
  todayTab,
  onTodayTabChange,
  onOpen,
  onOpenStock,
  onRefresh,
}: GarageOneScreenProps) {
  const totals = useMemo(() => {
    if (!data) return { divergencias: 0, operacoes: 0, aptidao: 0, transferencias: 0, grand: 0 };
    const divergencias = data.filaAcao.divergencias.total;
    const operacoes = data.filaAcao.operacoes.total;
    const aptidao = data.filaAcao.aptidaoPendente.total;
    const transferencias = data.filaAcao.transferenciasEmAberto.total;
    return {
      divergencias,
      operacoes,
      aptidao,
      transferencias,
      grand: divergencias + operacoes + aptidao + transferencias,
    };
  }, [data]);

  const topRows = useMemo(() => {
    if (!data) return [];
    return [...buildCockpitRows(data, todayTab)]
      .sort(compareCockpitRows)
      .slice(0, TODAY_ROWS);
  }, [data, todayTab]);

  const tabTotal = totals[todayTab === 'aptidao' ? 'aptidao' : todayTab];
  const showData = !loading && !error && data;

  const meses = data?.serieMensal.meses ?? [];
  const maxSale = meses.reduce((acc, m) => Math.max(acc, m.valorVendaCents ?? 0), 0);
  const lastMonth = meses.length > 0 ? meses[meses.length - 1] : null;

  const faixas =
    data && !isNeedsConfig(data.idadeEstoque) ? (data.idadeEstoque.faixas ?? []) : [];
  const maxBandCount = Math.max(1, ...faixas.map((f) => f.count));

  const info = (title: string, block: Parameters<typeof BlockInfoPopover>[0]['block']) => (
    <BlockInfoPopover title={title} block={block} generatedAt={data?.geradoEm} darkSurface />
  );

  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      {/* ====================================================================
          FAIXA DE 6 CARDS (mesma altura; clique abre o modal com o detalhe)
          ==================================================================== */}
      <section
        aria-label="Indicadores principais da garagem"
        className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5"
      >
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => <KpiSkeleton key={i} />)
        ) : error || !data ? (
          <div className="col-span-full">
            <CardErrorState
              darkSurface
              message={error ?? 'Não foi possível carregar os indicadores da garagem.'}
              onRetry={onRefresh}
            />
          </div>
        ) : (
          <>
            <KpiCard
              label="Capital no pátio"
              value={formatCardCents(data.capitalPatio.totalCents)}
              fullValue={formatCents(data.capitalPatio.totalCents)}
              context={`${formatNumber(data.capitalPatio.veiculos)} ${
                data.capitalPatio.veiculos === 1 ? 'veículo' : 'veículos'
              }`}
              onOpen={() => onOpen('capital')}
              info={info('Capital no pátio', data.capitalPatio)}
            />
            {isNeedsConfig(data.capitalParado) ? (
              <KpiCard
                label="Capital parado"
                value={null}
                context="defina o limite em dias"
                onOpen={() => onOpen('parado')}
                info={info('Capital parado', data.capitalParado)}
              />
            ) : (
              <KpiCard
                label="Capital parado"
                value={formatCardCents(data.capitalParado.capitalCents)}
                fullValue={formatCents(data.capitalParado.capitalCents)}
                context={`${formatNumber(data.capitalParado.veiculos)} ${
                  data.capitalParado.veiculos === 1 ? 'veículo' : 'veículos'
                } · acima de ${formatNumber(data.capitalParado.limiteDias)} d`}
                tone={data.capitalParado.veiculos > 0 ? 'warning' : 'neutral'}
                onOpen={() => onOpen('parado')}
                info={info('Capital parado', data.capitalParado)}
              />
            )}
            <KpiCard
              label="Margem bruta"
              value={formatCardCents(data.vendasMargem.margemTotalCents)}
              fullValue={formatCents(data.vendasMargem.margemTotalCents)}
              context={
                data.vendasMargem.unidades === null
                  ? '—'
                  : `${formatNumber(data.vendasMargem.unidades)} ${
                      data.vendasMargem.unidades === 1 ? 'venda' : 'vendas'
                    }${
                      data.vendasMargem.unidadesNegativas > 0
                        ? ` · ${formatNumber(data.vendasMargem.unidadesNegativas)} negativa(s)`
                        : ''
                    }`
              }
              tone={
                (data.vendasMargem.margemTotalCents ?? 0) < 0 ||
                data.vendasMargem.unidadesNegativas > 0
                  ? 'critical'
                  : 'neutral'
              }
              onOpen={() => onOpen('margem')}
              info={info('Margem bruta do período', data.vendasMargem)}
            />
            {isNeedsConfig(data.giro) ? (
              <KpiCard
                label="Giro"
                value={null}
                context="defina o marco de entrada"
                onOpen={() => onOpen('giro')}
                info={info('Giro do período', data.giro)}
              />
            ) : (
              <KpiCard
                label="Giro"
                value={data.giro.giro === null ? '—' : `${formatNumber(data.giro.giro, 2)} ×`}
                context={
                  data.giro.vendidosNoPeriodo === null
                    ? '—'
                    : `${formatNumber(data.giro.vendidosNoPeriodo)} vendidos`
                }
                onOpen={() => onOpen('giro')}
                info={info('Giro do período', data.giro)}
              />
            )}
            <KpiCard
              label="Anúncio × fechamento"
              value={formatCardCents(data.descontoAnuncio.descontoMedianoCents)}
              fullValue={formatCents(data.descontoAnuncio.descontoMedianoCents)}
              context={
                data.descontoAnuncio.unidades === null
                  ? '—'
                  : `${formatNumber(data.descontoAnuncio.unidades)} vendas comparadas`
              }
              onOpen={() => onOpen('desconto')}
              info={info('Anúncio × fechamento', data.descontoAnuncio)}
            />
            <KpiCard
              label="Pós-venda documental"
              value={formatNumber(data.vendidosSemTransferencia.veiculos)}
              context={
                data.vendidosSemTransferencia.maiorDias !== null
                  ? `mais antigo ${formatNumber(data.vendidosSemTransferencia.maiorDias)} d`
                  : 'sem pendências'
              }
              tone={data.vendidosSemTransferencia.veiculos > 0 ? 'warning' : 'neutral'}
              onOpen={() => onOpen('posvenda')}
              info={info('Pós-venda documental', data.vendidosSemTransferencia)}
            />
          </>
        )}
      </section>

      {/* ====================================================================
          LINHA PRINCIPAL: Hoje na loja (2/3) + minis empilhados (1/3)
          ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch min-w-0">
        <section
          id="garage-action-cockpit-resumo"
          aria-label="Hoje na loja"
          className={`lg:col-span-2 min-w-0 p-3.5 flex flex-col gap-2.5 ${PANEL_SURFACE}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2 className="text-base font-bold text-[var(--brand-pure-white)]">Hoje na loja</h2>
              {showData && (
                <span className="font-data text-xs px-2 py-0.5 rounded-full border border-[var(--mist-soft-ice)]/25 bg-[#11191E] text-[var(--mist-soft-ice)]">
                  {formatNumber(totals.grand)} pendência(s)
                </span>
              )}
            </div>
            <BlockInfoPopover
              title="Hoje na loja"
              block={loading ? null : data?.filaAcao}
              generatedAt={data?.geradoEm}
              darkSurface
            />
          </div>

          {loading ? (
            <div className="animate-pulse flex flex-col gap-2" aria-busy="true" aria-label="Carregando fila">
              <div className="h-8 w-full rounded-lg bg-[var(--brand-petrol-mid)]/35" />
              {Array.from({ length: TODAY_ROWS }).map((_, i) => (
                <div key={i} className="h-8 w-full rounded-lg bg-[var(--brand-petrol-mid)]/25" />
              ))}
            </div>
          ) : error || !data ? (
            <CardErrorState
              darkSurface
              message={error ?? 'Não foi possível carregar a fila operacional.'}
              onRetry={onRefresh}
            />
          ) : totals.grand === 0 ? (
            <div className="rounded-xl border border-[var(--status-regular-border)] bg-[var(--status-regular-bg)] p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[var(--status-regular)] shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[var(--brand-pure-white)]">Nada na fila de ação</p>
                <p className="text-xs text-[var(--mist-soft-ice)] mt-0.5">
                  Não há divergências documentais, operações RENAVE em aberto, consultas de aptidão nem transferências de CRV pendentes no momento.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div role="tablist" aria-label="Filas de ação da loja" className="flex flex-wrap items-center gap-1.5">
                {TODAY_TABS.map((tab) => {
                  const isActive = todayTab === tab.id;
                  const count = totals[tab.id === 'aptidao' ? 'aptidao' : tab.id];
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => onTodayTabChange(tab.id)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] border-[var(--brand-luminous-cyan)]/45'
                          : 'bg-[#11191E] text-[var(--mist-soft-ice)] border-[var(--mist-soft-ice)]/20 hover:text-[var(--brand-pure-white)]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`font-data text-[11px] font-bold px-1.5 rounded-full ${
                          isActive
                            ? 'bg-[var(--brand-cyan-teal)] text-[var(--brand-pure-white)]'
                            : count > 0
                              ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                              : 'bg-[var(--brand-obsidian-surface)] text-[var(--mist-soft-ice)]'
                        }`}
                      >
                        {formatNumber(count)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {todayTab === 'operacoes' && topRows.length > 0 && (
                <p className="font-data text-[10px] text-[var(--mist-soft-ice)] -mt-1">
                  RENAVE simulado (homologação): as operações abaixo não foram enviadas ao RENAVE de produção.
                </p>
              )}

              {topRows.length === 0 ? (
                <p className="rounded-lg border border-[var(--mist-soft-ice)]/15 bg-[#11191E]/70 px-3 py-3 text-xs text-[var(--mist-soft-ice)]">
                  Nenhum item nesta fila.
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {topRows.map((row) => {
                    const sev = getSeverityMeta(row.severidade);
                    const isCritical = sev.tone === 'critical';
                    const SevIcon = isCritical ? AlertCircle : AlertTriangle;
                    return (
                      <li key={row.key}>
                        <button
                          type="button"
                          onClick={() => onOpen('hoje', { id: row.stockVehicleId, placa: row.placa })}
                          title={row.mensagem}
                          className="w-full min-h-[32px] flex items-center gap-2.5 rounded-lg px-2 py-1 border border-[var(--mist-soft-ice)]/15 bg-[#11191E]/70 hover:border-[var(--brand-luminous-cyan)]/45 text-left transition-colors cursor-pointer"
                        >
                          <GarageMercosulPlate plate={row.placa} size="xs" />
                          <SevIcon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isCritical ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
                            }`}
                            aria-label={sev.label}
                          />
                          <span className="min-w-0 flex-1 truncate text-xs text-[var(--brand-pure-white)]">
                            <span className="font-bold">{row.codigoLabel}</span>
                            <span className="text-[var(--mist-soft-ice)]"> · {row.mensagem}</span>
                          </span>
                          {row.dias !== undefined && row.dias !== null && (
                            <span className="font-data text-xs font-bold text-[var(--status-warning)] whitespace-nowrap">
                              {formatNumber(row.dias)} d
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <p className="font-data text-[11px] text-[var(--mist-soft-ice)]">
                  {tabTotal > topRows.length
                    ? `Mostrando as ${formatNumber(topRows.length)} mais graves (maior atraso primeiro)`
                    : ''}
                </p>
                <button
                  type="button"
                  onClick={() => onOpen('hoje')}
                  aria-haspopup="dialog"
                  className="min-h-[34px] px-2.5 rounded-lg text-xs font-bold text-[var(--brand-luminous-cyan)] hover:text-[var(--brand-pure-white)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <span>ver todas as {formatNumber(totals.grand)}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </section>

        <div className="min-w-0 flex flex-col gap-3">
          {/* Mini: Vendas por mês */}
          <div className={`relative ${PANEL_SURFACE}`}>
            <button
              type="button"
              onClick={() => onOpen('vendas')}
              aria-haspopup="dialog"
              disabled={!showData}
              className="w-full text-left p-3.5 pr-10 rounded-2xl cursor-pointer disabled:cursor-default hover:bg-[#11191E]/60 transition-colors"
            >
              <span className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)]">
                Vendas por mês
              </span>
              {!showData ? (
                <span className="mt-2 block h-12 rounded bg-[var(--brand-petrol-mid)]/25 animate-pulse" />
              ) : meses.length === 0 || maxSale <= 0 ? (
                <span className="mt-2 block text-xs text-[var(--mist-soft-ice)]">
                  Sem venda com valor no período.
                </span>
              ) : (
                <>
                  <svg
                    viewBox={`0 0 ${Math.max(meses.length, 6) * 16} 40`}
                    preserveAspectRatio="xMidYMax meet"
                    role="img"
                    aria-label={`Vendas por mês: ${meses
                      .map((m) =>
                        m.unidades === 0
                          ? `${formatYearMonth(m.mes)}: sem vendas`
                          : `${formatYearMonth(m.mes)}: ${m.unidades} unidade(s), venda ${formatCents(m.valorVendaCents)}`
                      )
                      .join('; ')}`}
                    className="mt-1.5 block w-full h-9"
                  >
                    {meses.map((m, idx) => {
                      const h = m.valorVendaCents ? Math.max(2, (m.valorVendaCents / maxSale) * 38) : 0;
                      return (
                        <rect
                          key={m.mes}
                          x={idx * 16 + 3 + ((Math.max(meses.length, 6) - meses.length) * 16) / 2}
                          y={40 - h}
                          width={10}
                          height={h}
                          rx={2}
                          fill="var(--brand-cyan-teal)"
                        />
                      );
                    })}
                  </svg>
                  {lastMonth && (
                    <span className="mt-1.5 block font-data text-[11px] text-[var(--mist-soft-ice)] truncate">
                      {formatYearMonth(lastMonth.mes)} ·{' '}
                      {lastMonth.unidades === 0
                        ? 'sem vendas'
                        : `${formatNumber(lastMonth.unidades)} un. · ${formatCompactCents(lastMonth.valorVendaCents)}`}
                    </span>
                  )}
                </>
              )}
            </button>
            {showData && data && (
              <div className="absolute top-2.5 right-2.5">{info('Vendas por mês', data.serieMensal)}</div>
            )}
          </div>

          {/* Mini: Idade do estoque */}
          <div className={`relative ${PANEL_SURFACE}`}>
            <button
              type="button"
              onClick={() => onOpen('idade')}
              aria-haspopup="dialog"
              disabled={!showData}
              className="w-full text-left p-3.5 pr-10 rounded-2xl cursor-pointer disabled:cursor-default hover:bg-[#11191E]/60 transition-colors"
            >
              <span className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)]">
                Idade do estoque
              </span>
              {!showData || !data ? (
                <span className="mt-2 block h-14 rounded bg-[var(--brand-petrol-mid)]/25 animate-pulse" />
              ) : isNeedsConfig(data.idadeEstoque) ? (
                <span className="mt-2 block font-data text-lg font-bold text-[var(--mist-soft-ice)]">
                  configurar
                </span>
              ) : faixas.length === 0 ? (
                <span className="mt-2 block text-xs text-[var(--mist-soft-ice)]">
                  Sem dados de idade: registre a data de entrada dos veículos.
                </span>
              ) : (
                <ul className="mt-2 flex flex-col gap-1">
                  {faixas.slice(0, AGE_MINI_ROWS).map((band) => (
                    <li key={band.label} className="flex items-center gap-2 text-[11px]">
                      <span className="w-[72px] shrink-0 truncate font-data text-[var(--mist-soft-ice)]">
                        {band.label}
                      </span>
                      <span className="flex-1 h-1.5 rounded-full bg-[#11191E] overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-[var(--brand-cyan-teal)]"
                          style={{
                            width: `${band.count > 0 ? Math.max(6, (band.count / maxBandCount) * 100) : 0}%`,
                          }}
                        />
                      </span>
                      <span className="w-6 text-right font-data font-bold text-[var(--brand-pure-white)]">
                        {formatNumber(band.count)}
                      </span>
                    </li>
                  ))}
                  {faixas.length > AGE_MINI_ROWS && (
                    <li className="font-data text-[10px] text-[var(--mist-soft-ice)]">
                      mais {formatNumber(faixas.length - AGE_MINI_ROWS)} faixa(s) no detalhe
                    </li>
                  )}
                </ul>
              )}
            </button>
            {showData && data && (
              <div className="absolute top-2.5 right-2.5">{info('Idade do estoque', data.idadeEstoque)}</div>
            )}
          </div>

          {/* Atalho: Veículos da loja -> tela de Estoque */}
          <button
            type="button"
            onClick={onOpenStock}
            className={`w-full text-left px-3.5 py-3 flex items-center justify-between gap-3 hover:border-[var(--brand-luminous-cyan)]/55 transition-colors cursor-pointer ${PANEL_SURFACE}`}
          >
            <span className="min-w-0">
              <span className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)]">
                Veículos da loja
              </span>
              <span className="block mt-1 font-data text-xl font-bold leading-none tabular-nums text-[var(--brand-pure-white)]">
                {vehicleTotal === null ? '—' : formatNumber(vehicleTotal)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--brand-luminous-cyan)] whitespace-nowrap">
              Abrir estoque
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
