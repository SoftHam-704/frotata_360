/**
 * ============================================================================
 * GarageOneScreen — a primeira tela do Painel da Garagem (tudo que pede ação, sem rolar)
 * ============================================================================
 * Mesma linguagem da Torre de Controle: hero escuro (capital + série de vendas) à esquerda,
 * anel de regularidade e "Hoje na loja" à direita, cards compactos embaixo. Nada é calculado
 * aqui: os números vêm prontos do servidor. Cada card apenas pede ao pai (GaragePanelView)
 * para abrir o modal com o bloco completo.
 *
 * MAPA CARD / MINI → MODAL (blocos reaproveitados, sem reescrever cálculo)
 * ----------------------------------------------------------------------------
 * | Card / mini                      | Modal (bloco existente)                  |
 * |----------------------------------|------------------------------------------|
 * | Hero: Capital no pátio           | GarageHero only="capital"                |
 * | Hero: série Vendas por mês       | GarageHero only="vendas"                 |
 * | Anel de regularidade (X de N)    | StockIntelligence only="regularidade"    |
 * | Hoje na loja (ver todas)         | ActionCockpit (lista completa + dossiê)  |
 * | Margem bruta                     | GarageHero only="margem"                 |
 * | Anúncio × fechamento             | GarageHero only="desconto"               |
 * | Pós-venda documental             | GarageHero only="posvenda"               |
 * | Idade do estoque                 | StockIntelligence only="idadeMarcas"     |
 * | Capital parado / Giro            | GarageHero only="parado" / "giro"        |
 * | Veículos da loja                 | tela de Estoque (navegação, sem modal)   |
 * ----------------------------------------------------------------------------
 * Capital parado, Giro e Idade só viram card quando a loja configurou o parâmetro; sem ele,
 * um único aviso discreto lista os indicadores pendentes (cada nome abre o modal dele).
 * ============================================================================
 */

import React, { useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { buildCockpitRows, type CockpitTab } from './ActionCockpit';
import { CockpitArcGauge } from '../ui/CockpitArcGauge';
import { ControlTowerRadar, PetrolAtmosphere, ReticleMark } from '../ui/PetrolAtmosphere';
import {
  formatCents,
  compareCockpitRows,
  formatCardCents,
  formatNumber,
  getSeverityMeta,
  isNeedsConfig,
} from './format';
import { GarageSalesSeries } from './GarageHero';
import {
  BlockInfoPopover,
  CardErrorState,
  GarageMercosulPlate,
  MissingDataCaption,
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
  { id: 'operacoes', label: 'Operações' },
  { id: 'aptidao', label: 'Aptidão' },
  { id: 'transferencias', label: 'Transferências' },
];

const TODAY_ROWS = 5;
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** Altura útil do conteúdo: a viewport menos o cromo do app (barra, abas, rodapé) e o cabeçalho do painel. */
const FILL_HEIGHT = 'lg:min-h-[calc(100dvh-318px)]';

interface KpiCardProps {
  label: string;
  /** Rótulo curto para telas até 1535 px (o nome completo fica em title/aria-label). */
  shortLabel?: string;
  value: string;
  context: string;
  tone?: CardTone;
  /** Texto completo do número quando o card mostra a forma compacta. */
  fullValue?: string;
  onOpen: () => void;
  info: React.ReactNode;
  /** Linha com 5+ cards: número um pouco menor e sem reserva do "?" ao lado do valor. */
  dense?: boolean;
}

function KpiCard({ label, shortLabel, dense = false, value, context, tone = 'neutral', fullValue, onOpen, info }: KpiCardProps) {
  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        title={label}
        aria-label={`${label}: ${fullValue ?? value}. ${context}. Abrir detalhes.`}
        className={`w-full h-full text-left rounded-xl bg-[var(--brand-obsidian-surface)] border px-3 pt-2 pb-2 [@media(max-height:820px)]:pt-1.5 [@media(max-height:820px)]:pb-1.5 pr-3 transition-colors cursor-pointer ${TONE_BORDER[tone]}`}
      >
        <span className="block pr-5 font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)] truncate">
          {shortLabel ? (
            <>
              <span className="2xl:hidden">{shortLabel}</span>
              <span className="hidden 2xl:inline">{label}</span>
            </>
          ) : (
            label
          )}
        </span>
        <span
          title={fullValue}
          className={`mt-1 block font-data ${dense ? 'text-[19px]' : 'text-[20px] sm:text-[22px]'} font-bold tracking-[-0.03em] leading-none tabular-nums whitespace-nowrap text-[var(--brand-pure-white)]`}
        >
          {value}
        </span>
        <span className={`mt-1 block font-data text-[11px] leading-snug truncate ${TONE_TEXT[tone]}`}>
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
      className="h-[84px] rounded-xl border border-[var(--mist-soft-ice)]/15 bg-[var(--brand-obsidian-surface)] animate-pulse px-3.5 py-3 flex flex-col justify-between"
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
  /** Rótulo do período escolhido (30 dias, 90 dias, Ano corrente). */
  periodLabel: string;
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
  periodLabel,
  todayTab,
  onTodayTabChange,
  onOpen,
  onOpenStock,
  onRefresh,
}: GarageOneScreenProps) {
  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement | null>(null);
  const [spotlight, setSpotlight] = useState({ x: 260, y: 120, active: false });
  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion) return;
    const rect = heroRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpotlight({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
  };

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

  const faixas =
    data && !isNeedsConfig(data.idadeEstoque) ? (data.idadeEstoque.faixas ?? []) : [];
  // Faixa mais antiga que tem veículo: o número do card de idade (o resto das faixas fica no modal).
  const oldestBand =
    [...faixas].filter((f) => f.count > 0).sort((x, y) => y.minDays - x.minDays)[0] ?? null;

  // Capital no pátio: proporção Livre x Retido (só visual; os valores vêm do servidor).
  const capitalSplit = useMemo(() => {
    if (!data) return null;
    const { livreCents, retidoCents } = data.capitalPatio;
    if (livreCents === null && retidoCents === null) return null;
    const free = Math.max(0, livreCents ?? 0);
    const retained = Math.max(0, retidoCents ?? 0);
    const sum = free + retained;
    if (sum <= 0) return null;
    return { freePct: (free / sum) * 100, retainedPct: (retained / sum) * 100 };
  }, [data]);

  // Regularidade: X de N prontos (contagens da API) e o percentual que o anel desenha.
  const readiness = useMemo(() => {
    const resumo = data?.prontidao.resumo;
    if (!resumo) return null;
    const items = resumo.items ?? [];
    const total = resumo.totalCount ?? items.length;
    const ready = resumo.readyCount ?? items.filter((i) => i.status === 'ok').length;
    return { items, total, ready, percent: total > 0 ? Math.round((ready / total) * 100) : null };
  }, [data]);

  // Indicadores que dependem de parâmetro da loja e ainda não foram configurados.
  const unconfigured = useMemo(() => {
    if (!data) return [];
    const list: Array<{ key: GarageModalKey; label: string }> = [];
    if (isNeedsConfig(data.capitalParado)) list.push({ key: 'parado', label: 'Capital parado' });
    if (isNeedsConfig(data.giro)) list.push({ key: 'giro', label: 'Giro' });
    if (isNeedsConfig(data.idadeEstoque)) list.push({ key: 'idade', label: 'Idade do estoque' });
    return list;
  }, [data]);

  // Cards da linha 2: 4 fixos (margem, anúncio, pós-venda, veículos) + os configurados (parado, giro, idade).
  const configuredExtras = data ? 3 - unconfigured.length : 0;
  const shortcutInHero = configuredExtras > 0;
  const cardCount = 3 + configuredExtras + (shortcutInHero ? 0 : 1);
  const denseCards = cardCount === 5;

  const info = (title: string, block: Parameters<typeof BlockInfoPopover>[0]['block']) => (
    <BlockInfoPopover title={title} block={block} generatedAt={data?.geradoEm} darkSurface />
  );

  const cardMotion = (delay: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.34, delay, ease: EASE_OUT_EXPO },
        };

  const statusDot = (s: 'ok' | 'warning' | 'missing') =>
    s === 'ok'
      ? 'bg-[var(--status-regular)]'
      : s === 'missing'
        ? 'bg-[var(--status-critical)]'
        : 'bg-[var(--status-warning)]';
  const statusWord = (s: 'ok' | 'warning' | 'missing') =>
    s === 'ok' ? 'ok' : s === 'missing' ? 'falta' : 'atenção';

  return (
    <div className={`flex flex-col gap-3 min-w-0 ${FILL_HEIGHT}`}>
      {error || (!loading && !data) ? (
        <CardErrorState
          darkSurface
          message={error ?? 'Não foi possível carregar os indicadores da garagem.'}
          onRetry={onRefresh}
        />
      ) : (
        <>
          {/* ==================================================================
              LINHA 1: hero escuro (7 col) + anel de regularidade e Hoje na loja (5 col)
              ================================================================== */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch flex-1 min-w-0">
            {/* COLUNA ESQUERDA: hero + cards compactos + aviso (equilibra a altura com a coluna da direita) */}
            <div className="lg:col-span-7 min-w-0 flex flex-col gap-3 [@media(max-height:820px)]:gap-2">
            {/* HERO: Capital no pátio + composição + série de vendas (mesma linguagem da Torre) */}
            <motion.article
              ref={heroRef}
              aria-label="Capital no pátio e vendas por mês"
              onMouseMove={handleHeroMouseMove}
              onMouseLeave={() => setSpotlight((s) => ({ ...s, active: false }))}
              {...cardMotion(0)}
              className="flex-1 min-w-0 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/22 p-4 [@media(max-height:820px)]:p-3 [@media(max-height:820px)]:gap-2 flex flex-col gap-3 shadow-[0_24px_54px_-28px_rgba(1,1,1,0.95)]"
            >
              <div className="absolute inset-0 softham-dot-matrix opacity-55 pointer-events-none" />
              <PetrolAtmosphere variant="hero" className="absolute inset-y-0 right-0 w-full opacity-80" />
              <ControlTowerRadar className="absolute inset-0 w-full h-full opacity-60 sm:opacity-100" />
              <ReticleMark className="absolute top-4 right-14 hidden sm:block" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: spotlight.active ? 1 : 0,
                  background: `radial-gradient(360px circle at ${spotlight.x}px ${spotlight.y}px, rgba(104, 172, 191, 0.11), transparent 72%)`,
                }}
              />

              {loading || !data ? (
                <div
                  className="relative z-10 flex-1 animate-pulse flex flex-col gap-4"
                  aria-busy="true"
                  aria-label="Carregando capital e vendas"
                >
                  <div className="h-3 w-32 rounded bg-[#68ACBF]/20" />
                  <div className="h-10 w-64 rounded bg-[#68ACBF]/20" />
                  <div className="h-2 w-full rounded bg-[#68ACBF]/15" />
                  <div className="flex-1 min-h-[160px] rounded-xl bg-[#68ACBF]/10" />
                </div>
              ) : (
                <>
                  <div className="relative z-10 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[#9CB9C1]">
                          Capital no pátio
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <p className="font-data text-3xl sm:text-[40px] font-bold tracking-[-0.03em] text-[#FDFEFF] tabular-nums leading-none whitespace-nowrap">
                            {formatCents(data.capitalPatio.totalCents)}
                          </p>
                          <span className="inline-flex flex-wrap items-baseline gap-x-3">
                            <span className="font-data text-xs text-[#9CB9C1]">
                              {formatNumber(data.capitalPatio.veiculos)}{' '}
                              {data.capitalPatio.veiculos === 1 ? 'veículo' : 'veículos'} contados ·{' '}
                              {periodLabel.toLowerCase()}
                            </span>
                            {shortcutInHero && (
                              <button
                                type="button"
                                onClick={onOpenStock}
                                aria-label={`Abrir estoque${vehicleTotal === null ? '' : ` (${formatNumber(vehicleTotal)} veículos na loja)`}`}
                                className="font-data text-xs font-bold text-[#68ACBF] hover:text-[#FDFEFF] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                Abrir estoque
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        </div>
                        <MissingDataCaption semDado={data.capitalPatio.semDado} darkSurface />
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpen('capital')}
                          aria-haspopup="dialog"
                          className="min-h-[30px] px-2 rounded-lg text-xs font-bold text-[#68ACBF] hover:text-[#FDFEFF] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <span className="hidden sm:inline">detalhes</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {info('Capital no pátio', data.capitalPatio)}
                      </div>
                    </div>

                    {/* Barra de composição do estoque: livre para venda x retido por pendência documental */}
                    <div className="flex flex-col gap-1.5">
                      <div className="h-2 w-full rounded-full bg-[#010101]/70 border border-[#9CB9C1]/15 overflow-hidden flex">
                        {capitalSplit === null ? (
                          <div className="h-full w-full bg-[#9CB9C1]/10" aria-hidden="true" />
                        ) : (
                          <>
                            <motion.div
                              initial={prefersReducedMotion ? false : { scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
                              className="h-full bg-gradient-to-r from-[#047C94] to-[#68ACBF] origin-left"
                              style={{ width: `${capitalSplit.freePct}%` }}
                            />
                            <motion.div
                              initial={prefersReducedMotion ? false : { scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ duration: 0.7, delay: 0.08, ease: EASE_OUT_EXPO }}
                              className="h-full bg-[#F59E0B] origin-left"
                              style={{ width: `${capitalSplit.retainedPct}%` }}
                            />
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 font-data text-[11px]">
                        <span className="text-[#9CB9C1]">
                          Livre para venda:{' '}
                          <strong className="text-[#68ACBF]">{formatCents(data.capitalPatio.livreCents)}</strong>
                        </span>
                        <span className="text-[#9CB9C1]">
                          Retido (pendência documental):{' '}
                          <strong className="text-[#F59E0B]">{formatCents(data.capitalPatio.retidoCents)}</strong>
                        </span>
                      </div>
                      {data.capitalPatio.semDadoRetencao > 0 && (
                        <span className="font-data text-[11px] text-[#9CB9C1]">
                          {data.capitalPatio.semDadoRetencao} veículo(s) sem dado de retenção
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Série mensal: ocupa a altura que sobrar no hero */}
                  <div className="relative z-10 flex-1 min-h-0 flex flex-col pt-3 border-t border-[#9CB9C1]/15">
                    <GarageSalesSeries
                      data={data}
                      fill
                      monthList={false}
                      periodLabel={periodLabel}
                      onOpenDetail={() => onOpen('vendas')}
                    />
                  </div>
                </>
              )}
            </motion.article>

              {/* ==================================================================
                  LINHA 2: cards compactos (clique abre o modal com o detalhe)
                  ================================================================== */}
              <section
                aria-label="Indicadores da garagem"
                className={`grid grid-cols-2 sm:grid-cols-3 gap-2.5 ${
              cardCount >= 6 ? 'lg:grid-cols-3' : 'lg:grid-cols-[repeat(auto-fit,minmax(136px,1fr))]'
            }`}
              >
                {loading || !data ? (
                  Array.from({ length: 4 }).map((_, i) => <KpiSkeleton key={i} />)
                ) : (
                  <>
                    <KpiCard
                      dense={denseCards}
                      label="Margem bruta"
                      value={formatCardCents(data.vendasMargem.margemTotalCents)}
                      fullValue={formatCents(data.vendasMargem.margemTotalCents)}
                      context={
                        data.vendasMargem.unidades === null
                          ? 'sem dado no período'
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
                    <KpiCard
                      dense={denseCards}
                      label="Anúncio × fechamento"
                      shortLabel="Anúncio × fech."
                      value={formatCardCents(data.descontoAnuncio.descontoMedianoCents)}
                      fullValue={formatCents(data.descontoAnuncio.descontoMedianoCents)}
                      context={
                        data.descontoAnuncio.unidades === null
                          ? 'sem dado no período'
                          : `${formatNumber(data.descontoAnuncio.unidades)} vendas comparadas`
                      }
                      onOpen={() => onOpen('desconto')}
                      info={info('Anúncio × fechamento', data.descontoAnuncio)}
                    />
                    <KpiCard
                      dense={denseCards}
                      label="Pós-venda documental"
                      shortLabel="Pós-venda doc."
                      value={formatNumber(data.vendidosSemTransferencia.veiculos)}
                      context={
                        data.vendidosSemTransferencia.maiorDias !== null
                          ? `mais antigo ${formatNumber(data.vendidosSemTransferencia.maiorDias)} d`
                          : 'sem pendências'
                      }
                      tone={(data.vendidosSemTransferencia.veiculos ?? 0) > 0 ? 'warning' : 'neutral'}
                      onOpen={() => onOpen('posvenda')}
                      info={info('Pós-venda documental', data.vendidosSemTransferencia)}
                    />

                    {!isNeedsConfig(data.capitalParado) && (
                      <KpiCard
                        dense={denseCards}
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
                    {!isNeedsConfig(data.giro) && (
                      <KpiCard
                        dense={denseCards}
                        label="Giro"
                        value={data.giro.giro === null ? '—' : `${formatNumber(data.giro.giro, 2)} ×`}
                        context={
                          data.giro.vendidosNoPeriodo === null
                            ? 'sem dado no período'
                            : `${formatNumber(data.giro.vendidosNoPeriodo)} vendidos`
                        }
                        onOpen={() => onOpen('giro')}
                        info={info('Giro do período', data.giro)}
                      />
                    )}

                    {/* Idade do estoque: só aparece quando as faixas foram configuradas (lista de faixas fica no modal) */}
                    {!isNeedsConfig(data.idadeEstoque) && (
                      <KpiCard
                        dense={denseCards}
                        label="Idade do estoque"
                        value={oldestBand ? formatNumber(oldestBand.count) : faixas.length === 0 ? '—' : '0'}
                        context={
                          oldestBand
                            ? `na faixa mais antiga (${oldestBand.label})`
                            : faixas.length === 0
                              ? 'sem data de entrada'
                              : 'nenhum veículo nas faixas'
                        }
                        onOpen={() => onOpen('idade')}
                        info={info('Idade do estoque', data.idadeEstoque)}
                      />
                    )}

                    {/* Atalho: Veículos da loja -> Estoque (com indicador configurado a mais, o atalho vai para o hero) */}
                    {!shortcutInHero && (
                <button
                  type="button"
                  onClick={onOpenStock}
                  className="w-full text-left rounded-xl px-3 pt-2 pb-2 flex flex-col justify-between gap-1 hover:border-[var(--brand-luminous-cyan)]/55 transition-colors cursor-pointer bg-[var(--brand-obsidian-surface)] text-[var(--brand-pure-white)] border border-[var(--mist-soft-ice)]/20"
                >
                  <span className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)]">
                    Veículos da loja
                  </span>
                  <span className="flex items-end justify-between gap-2">
                    <span className="font-data text-[22px] font-bold leading-none tabular-nums text-[var(--brand-pure-white)]">
                      {vehicleTotal === null ? '—' : formatNumber(vehicleTotal)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand-luminous-cyan)] whitespace-nowrap">
                      Abrir estoque
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </span>
                </button>
                    )}
                  </>
                )}
              </section>

              {/* Aviso único e discreto: indicadores que dependem de parâmetros da loja */}
              {showData && unconfigured.length > 0 && (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-elevated)]/45 px-3 py-1 text-xs text-[var(--text-secondary)]"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                  <span>
                    {unconfigured.length === 1
                      ? '1 indicador precisa de parâmetros'
                      : `${unconfigured.length} indicadores precisam de parâmetros`}{' '}
                    <span aria-hidden="true">·</span>
                  </span>
                  <span className="inline-flex flex-wrap items-center gap-1.5 [@media(max-height:820px)]:hidden">
                    {unconfigured.map((u) => (
                      <button
                        key={u.key}
                        type="button"
                        onClick={() => onOpen(u.key)}
                        aria-haspopup="dialog"
                        className="min-h-[24px] px-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-data text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {u.label}
                      </button>
                    ))}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpen(unconfigured[0].key)}
                    aria-haspopup="dialog"
                    aria-label="Configurar parâmetros dos indicadores pendentes"
                    className="ml-auto min-h-[24px] inline-flex items-center gap-1 font-bold text-[var(--brand-cyan-teal)] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Configurar
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {/* DIREITA: anel de regularidade + Hoje na loja */}
            <div className="lg:col-span-5 min-w-0 flex flex-col gap-3 [@media(max-height:820px)]:gap-2">
              <motion.article
                {...cardMotion(0.06)}
                className="rounded-2xl glass-surface glass-kpi-sheen p-3 [@media(max-height:820px)]:p-2 flex flex-col sm:flex-row items-center gap-4 min-w-0"
              >
                {loading || !data ? (
                  <div className="w-full h-[116px] animate-pulse rounded-xl bg-[var(--bg-surface-elevated)]" aria-busy="true" />
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpen('regularidade')}
                      aria-haspopup="dialog"
                      aria-label={
                        readiness
                          ? `Regularidade da loja: ${formatNumber(readiness.ready)} de ${formatNumber(readiness.total)} prontos. Abrir detalhes.`
                          : 'Regularidade da loja: sem dado. Abrir detalhes.'
                      }
                      className="shrink-0 rounded-xl cursor-pointer"
                    >
                      <CockpitArcGauge score={readiness?.percent ?? null} subtitle="prontos" />
                    </button>
                    <div className="flex-1 w-full min-w-0 flex flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--text-primary)]">Regularidade da loja</p>
                          <p className="font-data text-[11px] text-[var(--text-muted)]">
                            {readiness
                              ? `${formatNumber(readiness.ready)} de ${formatNumber(readiness.total)} prontos · sem meta`
                              : 'Sem dado de regularidade'}
                          </p>
                        </div>
                        <BlockInfoPopover
                          title="Regularidade da loja"
                          block={data.prontidao}
                          generatedAt={data.geradoEm}
                        />
                      </div>
                      {readiness && readiness.items.length > 0 && (
                        <ul className="flex flex-col" aria-label="Componentes da regularidade">
                          {readiness.items.map((item) => (
                            <li key={item.id}>
                              <button
                                type="button"
                                onClick={() => onOpen('regularidade')}
                                aria-haspopup="dialog"
                                title={item.reason}
                                className="w-full min-h-[20px] flex items-center justify-between gap-2 rounded-md px-1.5 -mx-1.5 text-left text-[11px] hover:bg-[var(--bg-surface-elevated)]/70 transition-colors cursor-pointer"
                              >
                                <span className="flex items-center gap-1.5 min-w-0">
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDot(item.status)}`} aria-hidden="true" />
                                  <span className="truncate text-[var(--text-secondary)]">{item.label}</span>
                                </span>
                                <span className="font-data text-[10px] font-bold text-[var(--text-muted)] whitespace-nowrap">
                                  {statusWord(item.status)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                )}
              </motion.article>

              <section
                id="garage-action-cockpit-resumo"
                aria-label="Hoje na loja"
                className={`flex-1 min-w-0 p-3 [@media(max-height:820px)]:p-2.5 [@media(max-height:820px)]:gap-1.5 flex flex-col gap-2 ${PANEL_SURFACE}`}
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
                  <div className="flex items-center gap-1.5 shrink-0">
                    {showData && totals.grand > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpen('hoje')}
                        aria-haspopup="dialog"
                        className="min-h-[30px] px-2 rounded-lg text-xs font-bold text-[var(--brand-luminous-cyan)] hover:text-[var(--brand-pure-white)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <span>ver todas as {formatNumber(totals.grand)}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <BlockInfoPopover
                      title="Hoje na loja"
                      block={loading ? null : data?.filaAcao}
                      generatedAt={data?.geradoEm}
                      darkSurface
                    />
                  </div>
                </div>

                {loading || !data ? (
                  <div className="animate-pulse flex flex-col gap-2" aria-busy="true" aria-label="Carregando fila">
                    <div className="h-8 w-full rounded-lg bg-[var(--brand-petrol-mid)]/35" />
                    {Array.from({ length: TODAY_ROWS }).map((_, i) => (
                      <div key={i} className="h-8 w-full rounded-lg bg-[var(--brand-petrol-mid)]/25" />
                    ))}
                  </div>
                ) : totals.grand === 0 ? (
                  <div className="flex-1 rounded-xl border border-[var(--status-regular-border)] bg-[var(--status-regular-bg)] p-4 flex items-start gap-3">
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
                            title={tab.id === 'operacoes' ? 'Operações RENAVE' : undefined}
                            onClick={() => onTodayTabChange(tab.id)}
                            className={`min-h-[28px] px-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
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
                            <li key={row.key} className="min-h-[34px] [@media(max-height:820px)]:min-h-[26px] flex">
                              <button
                                type="button"
                                onClick={() => onOpen('hoje', { id: row.stockVehicleId, placa: row.placa })}
                                title={row.mensagem}
                                className="w-full flex items-center gap-2.5 rounded-lg px-2 py-0.5 [@media(max-height:820px)]:py-0 border border-[var(--mist-soft-ice)]/15 bg-[#11191E]/70 hover:border-[var(--brand-luminous-cyan)]/45 text-left transition-colors cursor-pointer"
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

                    {tabTotal > topRows.length && (
                      <p className="font-data text-[11px] text-[var(--mist-soft-ice)] [@media(max-height:820px)]:hidden">
                        {`Mostrando as ${formatNumber(topRows.length)} mais graves (maior atraso primeiro)`}
                      </p>
                    )}

                    {/* Espaço que sobra (telas altas): estado honesto, só com contagens que já existem */}
                    <div className="flex-1 basis-0 min-h-0 overflow-hidden flex flex-col items-center justify-center gap-1 text-center">
                      {totals.grand <= topRows.length ? (
                        <>
                          <CheckCircle2 className="w-5 h-5 text-[var(--status-regular)]" aria-hidden="true" />
                          <p className="text-xs font-bold text-[var(--brand-pure-white)]">Sem outras pendências hoje</p>
                        </>
                      ) : (
                        <p className="text-xs font-bold text-[var(--brand-pure-white)]">
                          Há mais pendências em outras filas
                        </p>
                      )}
                      <p className="font-data text-[11px] text-[var(--mist-soft-ice)]">
                        {TODAY_TABS.map((t) => `${t.label} ${formatNumber(totals[t.id === 'aptidao' ? 'aptidao' : t.id])}`).join(' · ')}
                      </p>
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>

        </>
      )}
    </div>
  );
}
