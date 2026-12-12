import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Clock,
  FileClock,
  Repeat2,
  Tag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  formatCents,
  formatCompactCents,
  formatNumber,
  formatYearMonth,
  isNeedsConfig,
} from './format';
import {
  BlockInfoPopover,
  CardErrorState,
  CardSkeleton,
  GarageMercosulPlate,
  MissingDataCaption,
  NeedsConfigState,
} from './GarageUiPrimitives';
import type { GaragePanelData, GarageVehicleRef } from './types';

interface GarageHeroProps {
  data: GaragePanelData | null;
  loading: boolean;
  error: string | null;
  canConfigure: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onSelectVehicle?: (ref: GarageVehicleRef) => void;
  /** Mostra só um bloco (usado dentro dos modais da tela única); sem isso, o hero completo. */
  only?: GarageHeroBlockKey;
}

export type GarageHeroBlockKey =
  | 'capital'
  | 'parado'
  | 'vendas'
  | 'margem'
  | 'giro'
  | 'desconto'
  | 'posvenda';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function GarageHero({
  data,
  loading,
  error,
  canConfigure,
  onRefresh,
  onOpenSettings,
  onSelectVehicle,
  only,
}: GarageHeroProps) {
  const show = (key: GarageHeroBlockKey) => !only || only === key;
  const showFocal = show('capital') || show('parado') || show('vendas');
  const showSupport =
    show('margem') || show('giro') || show('desconto') || show('posvenda');
  const prefersReducedMotion = useReducedMotion();
  const focalCardRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState({ x: 260, y: 120, active: false });

  const handleFocalMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = focalCardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpotlight({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  const cardMotion = (delay: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.34, delay, ease: EASE_OUT_EXPO },
        };

  // Proporção da barra Livre x Retido (só visual; os valores vêm do servidor)
  const capitalSplit = useMemo(() => {
    if (!data) return null;
    const { livreCents, retidoCents } = data.capitalPatio;
    if (livreCents === null && retidoCents === null) return null;
    const safeFree = Math.max(0, livreCents ?? 0);
    const safeRetained = Math.max(0, retidoCents ?? 0);
    const sum = safeFree + safeRetained;
    if (sum <= 0) return { freePct: 0, retainedPct: 0, hasValues: false };
    return {
      freePct: (safeFree / sum) * 100,
      retainedPct: (safeRetained / sum) * 100,
      hasValues: true,
    };
  }, [data]);

  return (
    <section
      aria-label="Indicadores principais da garagem"
      className={only ? 'flex flex-col gap-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch'}
    >
      {/* ====================================================================
          CARD FOCAL ESCURO (7 col no lg/xl, 6 col no 2xl) — SEMPRE var(--brand-obsidian-surface)
          ==================================================================== */}
      {showFocal && (
      <motion.div
        ref={focalCardRef}
        onMouseMove={handleFocalMouseMove}
        onMouseLeave={() => setSpotlight((prev) => ({ ...prev, active: false }))}
        {...cardMotion(0)}
        className="lg:col-span-7 2xl:col-span-6 relative rounded-2xl bg-[var(--brand-obsidian-surface)] text-[var(--brand-pure-white)] border border-[var(--mist-soft-ice)]/20 glass-kpi-sheen overflow-hidden p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-[0_24px_54px_-30px_rgba(1,1,1,0.92)]"
      >
        {/* Textura dot-matrix e halo sutil que segue o cursor */}
        <div
          className="pointer-events-none absolute inset-0 softham-dot-matrix opacity-75"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full bg-[var(--brand-deep-petrol)]/45 blur-3xl"
          aria-hidden="true"
        />
        {!prefersReducedMotion && (
          <div
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: spotlight.active ? 1 : 0,
              background: `radial-gradient(340px circle at ${spotlight.x}px ${spotlight.y}px, rgba(4, 124, 148, 0.22), transparent 68%)`,
            }}
            aria-hidden="true"
          />
        )}

        <div className="relative z-10 flex flex-col gap-5 flex-1">
          {loading ? (
            <CardSkeleton darkSurface lines={6} heightClass="min-h-[380px]" />
          ) : error || !data ? (
            <CardErrorState
              darkSurface
              message={error ?? 'Não foi possível carregar a posição do pátio.'}
              onRetry={onRefresh}
            />
          ) : (
            <>
              {/* Cabeçalho + Número Focal: Capital no pátio */}
              {show('capital') && (
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-luminous-cyan)]">
                      Capital no pátio
                    </h2>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <p className="font-data text-3xl sm:text-[40px] font-bold tracking-[-0.03em] leading-none tabular-nums whitespace-nowrap text-[var(--brand-pure-white)]">
                        {formatCents(data.capitalPatio.totalCents)}
                      </p>
                      <span className="font-data text-xs text-[var(--mist-soft-ice)] whitespace-nowrap">
                        {formatNumber(data.capitalPatio.veiculos)}{' '}
                        {data.capitalPatio.veiculos === 1 ? 'veículo' : 'veículos'} contados
                      </span>
                    </div>
                    <MissingDataCaption
                      semDado={data.capitalPatio.semDado}
                      darkSurface
                    />
                  </div>
                  <BlockInfoPopover
                    title="Capital no pátio"
                    block={data.capitalPatio}
                    generatedAt={data.geradoEm}
                    darkSurface
                  />
                </div>

                {/* Barra de composição Livre × Retido */}
                <div className="pt-1">
                  <div className="h-2.5 w-full rounded-full bg-[#11191E] border border-[var(--mist-soft-ice)]/15 overflow-hidden flex">
                    {capitalSplit?.hasValues ? (
                      <>
                        <motion.div
                          initial={prefersReducedMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
                          style={{
                            width: `${capitalSplit.freePct}%`,
                            transformOrigin: 'left center',
                          }}
                          className="h-full bg-[var(--brand-cyan-teal)]"
                          aria-label="Parcela livre do capital no pátio"
                        />
                        <motion.div
                          initial={prefersReducedMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{
                            duration: 0.7,
                            delay: 0.08,
                            ease: EASE_OUT_EXPO,
                          }}
                          style={{
                            width: `${capitalSplit.retainedPct}%`,
                            transformOrigin: 'left center',
                          }}
                          className="h-full bg-[var(--brand-luminous-cyan)]/55"
                          aria-label="Parcela retida do capital no pátio"
                        />
                      </>
                    ) : (
                      <div className="h-full w-full bg-[var(--brand-petrol-mid)]/25" />
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-[var(--brand-cyan-teal)] shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-[var(--mist-soft-ice)]">Livre para venda</span>
                        <span className="font-data font-bold text-[var(--brand-pure-white)] whitespace-nowrap">
                          {formatCents(data.capitalPatio.livreCents)}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-[var(--brand-luminous-cyan)]/65 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-[var(--mist-soft-ice)]">Retido (pendência documental)</span>
                        <span className="font-data font-bold text-[var(--brand-pure-white)] whitespace-nowrap">
                          {formatCents(data.capitalPatio.retidoCents)}
                        </span>
                      </span>
                    </div>

                    {data.capitalPatio.semDadoRetencao > 0 && (
                      <span className="font-data text-[11px] text-[var(--mist-soft-ice)]">
                        {data.capitalPatio.semDadoRetencao} veículo(s) sem dado de retenção
                      </span>
                    )}
                  </div>
                </div>
              </div>

              )}

              {/* Destaque secundário embutido: Capital parado */}
              {show('parado') && (
              <div className="rounded-xl border border-[var(--mist-soft-ice)]/16 bg-[#11191E]/85 p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Clock className="w-3.5 h-3.5 text-[var(--brand-luminous-cyan)] shrink-0" aria-hidden="true" />
                    <h3 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--mist-soft-ice)]">
                      Capital parado
                      {!isNeedsConfig(data.capitalParado) && (
                        <span className="text-[var(--brand-luminous-cyan)]">
                          {' '}
                          · acima de {formatNumber(data.capitalParado.limiteDias)} dias
                        </span>
                      )}
                    </h3>
                  </div>
                  <BlockInfoPopover
                    title="Capital parado"
                    block={data.capitalParado}
                    generatedAt={data.geradoEm}
                    darkSurface
                  />
                </div>

                {isNeedsConfig(data.capitalParado) ? (
                  <NeedsConfigState
                    configurar={data.capitalParado.configurar}
                    onOpenSettings={onOpenSettings}
                    canConfigure={canConfigure}
                    darkSurface
                    compact
                  />
                ) : (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-data text-xl sm:text-2xl font-bold tracking-tight leading-none text-[var(--brand-pure-white)] whitespace-nowrap">
                        {formatCents(data.capitalParado.capitalCents)}
                      </span>
                      <span className="font-data text-xs text-[var(--mist-soft-ice)] whitespace-nowrap">
                        {formatNumber(data.capitalParado.veiculos)}{' '}
                        {data.capitalParado.veiculos === 1 ? 'veículo' : 'veículos'}
                      </span>
                    </div>
                    {data.capitalParado.semDado > 0 && (
                      <span className="font-data text-[11px] text-[var(--mist-soft-ice)]">
                        {data.capitalParado.semDado} veículo(s) sem dado de entrada ou custo
                      </span>
                    )}
                  </div>
                )}
              </div>

              )}

              {/* Gráfico embaixo do card focal: Vendas por mês (SVG inline) */}
              {show('vendas') && <GarageSalesSeries data={data} borderTop={!only} />}
            </>
          )}
        </div>
      </motion.div>
      )}

      {/* ====================================================================
          COLUNA DIREITA (5 col no lg/xl, 6 col no 2xl)
          Margem em coluna alta (2 linhas) + Giro e Anúncio empilhados + Pós-venda em largura total.
          O conteúdo de cada card se distribui na altura (flex-1) para não sobrar vazio.
          ==================================================================== */}
      {showSupport && (
      <div
        className={
          only
            ? 'flex flex-col gap-4'
            : 'lg:col-span-5 2xl:col-span-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4'
        }
      >
        {/* ------------------------------------------------------------------
            APOIO 1 — Margem bruta do período (Card financeiro + ranking 3 piores)
            ------------------------------------------------------------------ */}
        {show('margem') && (
        <motion.article
          {...cardMotion(0.06)}
          className="glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col gap-3.5 sm:row-span-2"
        >
          {loading ? (
            <CardSkeleton lines={4} heightClass="min-h-[240px]" />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Erro ao carregar margem bruta.'}
              onRetry={onRefresh}
            />
          ) : (
            <>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {data.vendasMargem.margemTotalCents !== null &&
                    data.vendasMargem.margemTotalCents < 0 ? (
                      <TrendingDown
                        className="w-3.5 h-3.5 text-[var(--status-critical)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <TrendingUp
                        className="w-3.5 h-3.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]"
                        aria-hidden="true"
                      />
                    )}
                    <h2 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Margem bruta do período
                    </h2>
                  </div>
                  <BlockInfoPopover
                    title="Margem bruta do período"
                    block={data.vendasMargem}
                    generatedAt={data.geradoEm}
                  />
                </div>

                <p
                  className={`mt-2.5 font-data text-2xl font-bold tracking-tight leading-none tabular-nums whitespace-nowrap ${
                    data.vendasMargem.margemTotalCents !== null &&
                    data.vendasMargem.margemTotalCents < 0
                      ? 'text-[var(--status-critical)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {formatCents(data.vendasMargem.margemTotalCents)}
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span className="font-data">
                    {data.vendasMargem.unidades === null
                      ? '—'
                      : `${formatNumber(data.vendasMargem.unidades)} venda(s)`}
                  </span>
                  {data.vendasMargem.unidadesNegativas > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--status-critical-bg)] text-[var(--status-critical)] border border-[var(--status-critical-border)]">
                      {formatNumber(data.vendasMargem.unidadesNegativas)} com margem negativa
                    </span>
                  )}
                </div>

                {/* Média e Mediana em sub-bloco */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[var(--bg-surface-elevated)]/75 border border-[var(--border-subtle)] px-2.5 py-2">
                    <p className="font-data text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Média / un.
                    </p>
                    <p className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                      {formatCents(data.vendasMargem.margemMediaCents)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-surface-elevated)]/75 border border-[var(--border-subtle)] px-2.5 py-2">
                    <p className="font-data text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Mediana / un.
                    </p>
                    <p className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                      {formatCents(data.vendasMargem.margemMedianaCents)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Menores margens (cresce para ocupar a altura da coluna) */}
              <div className="pt-2.5 border-t border-[var(--border-subtle)] flex-1 flex flex-col">
                <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] mb-2">
                  Menores margens
                </p>
                {data.vendasMargem.piores.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Sem vendas com margem calculada no período.
                  </p>
                ) : (
                  <ul className="flex-1 flex flex-col justify-start gap-1.5">
                    {data.vendasMargem.piores.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectVehicle?.({ id: item.id, placa: item.placa })
                          }
                          className="w-full flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
                        >
                          <GarageMercosulPlate plate={item.placa} size="xs" />
                          <span
                            className={`font-data text-xs font-bold whitespace-nowrap ${
                              item.margemCents < 0
                                ? 'text-[var(--status-critical)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {formatCents(item.margemCents)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <MissingDataCaption semDado={data.vendasMargem.semDado} />
              </div>
            </>
          )}
        </motion.article>
        )}

        {/* ------------------------------------------------------------------
            APOIO 2 — Giro do período (telemetria pura, sem medidor com meta)
            ------------------------------------------------------------------ */}
        {show('giro') && (
        <motion.article
          {...cardMotion(0.11)}
          className="glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col gap-3"
        >
          {loading ? (
            <CardSkeleton lines={4} />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Erro ao carregar giro do período.'}
              onRetry={onRefresh}
            />
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Repeat2
                    className="w-3.5 h-3.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]"
                    aria-hidden="true"
                  />
                  <h2 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    Giro do período
                  </h2>
                </div>
                <BlockInfoPopover
                  title="Giro do período"
                  block={data.giro}
                  generatedAt={data.geradoEm}
                />
              </div>

              {isNeedsConfig(data.giro) ? (
                <NeedsConfigState
                  configurar={data.giro.configurar}
                  onOpenSettings={onOpenSettings}
                  canConfigure={canConfigure}
                />
              ) : (
                <>
                  <div className="flex items-end justify-between gap-3">
                    <div className="flex items-baseline gap-1.5">
                      <p className="font-data text-3xl font-bold tracking-tight leading-none tabular-nums text-[var(--text-primary)]">
                        {formatNumber(data.giro.giro, 2)}
                      </p>
                      {data.giro.giro !== null && (
                        <span className="font-data text-sm font-bold text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
                          ×
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] leading-snug text-[var(--text-muted)] text-right max-w-[11rem]">
                      Vendidos ÷ estoque médio no período
                    </p>
                  </div>

                  {/* As três leituras ocupam toda a altura restante do card */}
                  <dl className="flex-1 flex flex-col divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/55">
                    <div className="flex-1 flex items-center justify-between px-3 py-2 text-xs">
                      <dt className="text-[var(--text-secondary)]">Estoque médio</dt>
                      <dd className="font-data font-bold text-[var(--text-primary)]">
                        {data.giro.estoqueMedio === null
                          ? '—'
                          : `${formatNumber(data.giro.estoqueMedio, 1)} un.`}
                      </dd>
                    </div>
                    <div className="flex-1 flex items-center justify-between px-3 py-2 text-xs">
                      <dt className="text-[var(--text-secondary)]">Vendidos no período</dt>
                      <dd className="font-data font-bold text-[var(--text-primary)]">
                        {data.giro.vendidosNoPeriodo === null
                          ? '—'
                          : `${formatNumber(data.giro.vendidosNoPeriodo)} un.`}
                      </dd>
                    </div>
                    <div className="flex-1 flex items-center justify-between px-3 py-2 text-xs">
                      <dt className="text-[var(--text-secondary)]">Dias médios para girar</dt>
                      <dd className="font-data font-bold text-[var(--text-primary)]">
                        {data.giro.diasMedios === null
                          ? '—'
                          : `${formatNumber(data.giro.diasMedios)} d`}
                      </dd>
                    </div>
                  </dl>
                  <MissingDataCaption semDado={data.giro.semDado} />
                </>
              )}
            </>
          )}
        </motion.article>
        )}

        {/* ------------------------------------------------------------------
            APOIO 3 — Anúncio × fechamento (desconto mediano/total)
            ------------------------------------------------------------------ */}
        {show('desconto') && (
        <motion.article
          {...cardMotion(0.16)}
          className="glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col gap-3"
        >
          {loading ? (
            <CardSkeleton lines={3} />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Erro ao carregar desconto de anúncio.'}
              onRetry={onRefresh}
            />
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Tag
                    className="w-3.5 h-3.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]"
                    aria-hidden="true"
                  />
                  <h2 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                    Anúncio × fechamento
                  </h2>
                </div>
                <BlockInfoPopover
                  title="Anúncio × fechamento"
                  block={data.descontoAnuncio}
                  generatedAt={data.geradoEm}
                />
              </div>

              <div className="flex items-end justify-between gap-3">
                <p className="font-data text-2xl font-bold tracking-tight leading-none tabular-nums whitespace-nowrap text-[var(--text-primary)]">
                  {formatCents(data.descontoAnuncio.descontoMedianoCents)}
                </p>
                <p className="text-[11px] leading-snug text-[var(--text-muted)] text-right max-w-[10rem]">
                  Desconto mediano por unidade (anúncio menos fechamento)
                </p>
              </div>

              {/* Leituras em linhas que dividem a altura restante */}
              <dl className="flex-1 flex flex-col divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/55">
                <div className="flex-1 flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <dt className="text-[var(--text-secondary)]">Desconto total</dt>
                  <dd className="font-data font-bold text-[var(--text-primary)] whitespace-nowrap">
                    {formatCents(data.descontoAnuncio.descontoTotalCents)}
                  </dd>
                </div>
                <div className="flex-1 flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <dt className="text-[var(--text-secondary)]">Vendas comparadas</dt>
                  <dd className="font-data font-bold text-[var(--text-primary)] whitespace-nowrap">
                    {data.descontoAnuncio.unidades === null
                      ? '—'
                      : `${formatNumber(data.descontoAnuncio.unidades)} un.`}
                  </dd>
                </div>
              </dl>
              <MissingDataCaption semDado={data.descontoAnuncio.semDado} />
            </>
          )}
        </motion.article>
        )}

        {/* ------------------------------------------------------------------
            APOIO 4 — Pós-venda documental (fila compacta de transferências CRV)
            ------------------------------------------------------------------ */}
        {show('posvenda') && (
        <motion.article
          {...cardMotion(0.21)}
          className="glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col gap-3.5 sm:col-span-2 lg:col-span-1 xl:col-span-2"
        >
          {loading ? (
            <CardSkeleton lines={4} />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Erro ao carregar pós-venda documental.'}
              onRetry={onRefresh}
            />
          ) : (
            <>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FileClock
                      className="w-3.5 h-3.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]"
                      aria-hidden="true"
                    />
                    <h2 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Pós-venda documental
                    </h2>
                  </div>
                  <BlockInfoPopover
                    title="Pós-venda documental"
                    block={data.vendidosSemTransferencia}
                    generatedAt={data.geradoEm}
                  />
                </div>

                <div className="mt-2.5 flex items-baseline justify-between gap-2">
                  <p className="font-data text-2xl font-bold tracking-tight leading-none tabular-nums text-[var(--text-primary)]">
                    {formatNumber(data.vendidosSemTransferencia.veiculos)}
                  </p>
                  <span className="font-data text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                    {data.vendidosSemTransferencia.maiorDias !== null
                      ? `mais antigo há ${formatNumber(
                          data.vendidosSemTransferencia.maiorDias
                        )} dia(s)`
                      : 'sem pendências'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Vendidos aguardando transferência do CRV
                </p>
              </div>

              <div className="pt-2.5 border-t border-[var(--border-subtle)]">
                {data.vendidosSemTransferencia.itens.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Nenhum veículo vendido aguardando CRV.
                  </p>
                ) : (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5">
                    {data.vendidosSemTransferencia.itens.slice(0, 4).map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectVehicle?.({ id: item.id, placa: item.placa })
                          }
                          className="w-full flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 hover:bg-[var(--bg-surface-hover)] transition-colors group cursor-pointer"
                        >
                          <GarageMercosulPlate plate={item.placa} size="xs" />
                          <span className="inline-flex items-center gap-1 font-data text-xs font-bold text-[var(--text-primary)] whitespace-nowrap">
                            <span>{formatNumber(item.dias)} d</span>
                            <ArrowRight
                              className="w-3 h-3 text-[var(--text-muted)] group-hover:text-[var(--brand-cyan-teal)] dark:group-hover:text-[var(--brand-luminous-cyan)] transition-colors"
                              aria-hidden="true"
                            />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <MissingDataCaption
                  semDado={data.vendidosSemTransferencia.semDado}
                />
              </div>
            </>
          )}
        </motion.article>
        )}
      </div>
      )}
    </section>
  );
}

/* ============================================================================
 * Série "Vendas por mês" (gráfico SVG com eixo fixo, rolagem lateral e detalhe do mês).
 * Usada no modal "Vendas por mês" (GarageHero only="vendas") e no hero grande do painel
 * (`fill` + `monthList={false}`). Só desenha o que a API entregou.
 * ============================================================================ */
interface GarageSalesSeriesProps {
  data: GaragePanelData;
  /** Linha divisória em cima (hero completo antigo). */
  borderTop?: boolean;
  /** Ocupa a altura que sobrar no pai (o pai precisa ser flex-col com altura definida). */
  fill?: boolean;
  /** Cartões mês a mês abaixo do gráfico (alternativa acessível); no hero ficam só no modal. */
  monthList?: boolean;
  /** Texto do período no título (ex.: "30 dias"). */
  periodLabel?: string;
  /** Botão "ver detalhes" no cabeçalho (abre o modal). */
  onOpenDetail?: () => void;
}

export function GarageSalesSeries({
  data,
  borderTop = false,
  fill = false,
  monthList = true,
  periodLabel,
  onOpenDetail,
}: GarageSalesSeriesProps) {
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  // Largura real da caixa do grafico: ele e desenhado nela (texto no tamanho natural) em vez de encolher por escala.
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartBoxW, setChartBoxW] = useState(560);
  const [chartBoxH, setChartBoxH] = useState(0);
  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      const h = entries[0]?.contentRect.height;
      if (w && Math.abs(w - chartBoxW) > 1) setChartBoxW(w);
      if (fill && h && Math.abs(h - chartBoxH) > 1) setChartBoxH(h);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [chartBoxW, chartBoxH, fill, data]);

  // Geometria do gráfico SVG inline "Vendas por mês"
  const chartSpec = useMemo(() => {
    const meses = data?.serieMensal.meses ?? [];
    if (meses.length === 0) return null;

    const maxPositive = meses.reduce((acc, m) => {
      const s = m.valorVendaCents ?? 0;
      const g = m.margemBrutaCents ?? 0;
      return Math.max(acc, s, g);
    }, 0);

    const minNegative = meses.reduce((acc, m) => {
      const g = m.margemBrutaCents ?? 0;
      return Math.min(acc, g);
    }, 0);

    const hasNegative = minNegative < 0;
    // Sem nenhum valor no período o eixo não tem escala: nada de ticks nem rótulos de R$.
    const hasScale = maxPositive > 0 || hasNegative;
    const showPositiveTicks = maxPositive > 0;
    const topMax =
      maxPositive > 0
        ? maxPositive * 1.12
        : hasNegative
          ? Math.abs(minNegative) * 0.5
          : 1;
    // O piso negativo ganha altura mínima para o rótulo não colidir com o "R$ 0".
    const bottomMin = hasNegative
      ? Math.max(Math.abs(minNegative) * 1.25, topMax * 0.2)
      : 0;

    // No modo `fill` (hero) o gráfico ocupa a altura que sobrar na caixa; no modal fica em 196.
    const height = fill ? Math.max(90, Math.round(chartBoxH)) : 196;
    const padLeft = 64;
    const padRight = 10;
    // Cada mes tem largura minima: se nao couberem, o grafico rola na horizontal (nunca encolhe barras e texto).
    const MIN_GROUP_W = 44;
    const width = Math.max(Math.round(chartBoxW), padLeft + padRight + Math.max(1, meses.length) * MIN_GROUP_W);
    const padTop = 16;
    const padBottom = 32;
    const plotHeight = height - padTop - padBottom;

    const totalRange = topMax + bottomMin;
    const baselineY = padTop + (topMax / totalRange) * plotHeight;
    const floorY = height - padBottom;
    const positiveHeight = baselineY - padTop;
    const tickRatios = showPositiveTicks
      ? positiveHeight >= 64
        ? [0.5, 1]
        : positiveHeight >= 30
          ? [1]
          : []
      : [];
    const groupW = (width - padLeft - padRight) / Math.max(1, meses.length);

    const summary = meses
      .map((m) =>
        m.unidades === 0
          ? `${formatYearMonth(m.mes)}: sem vendas`
          : `${formatYearMonth(m.mes)}: ${m.unidades} unidade(s), venda ${formatCents(
              m.valorVendaCents
            )}, margem ${formatCents(m.margemBrutaCents)}`
      )
      .join('; ');

    return {
      meses,
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotHeight,
      topMax,
      bottomMin,
      totalRange,
      baselineY,
      floorY,
      tickRatios,
      groupW,
      hasNegative,
      hasScale,
      summary,
    };
  }, [data, chartBoxW, chartBoxH, fill]);

  // Quando o grafico rola, ele abre mostrando os meses mais recentes (a direita).
  useEffect(() => {
    const el = chartBoxRef.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth;
  }, [chartSpec?.width]);

  const activeMonth =
    chartSpec && hoveredMonthIdx !== null
      ? chartSpec.meses[hoveredMonthIdx] ?? null
      : null;

  return (
              <div className={`pt-1 ${borderTop ? 'border-t' : ''} border-[var(--mist-soft-ice)]/14 flex flex-col ${fill ? 'gap-2 flex-1 min-h-0' : 'gap-3'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={monthList ? '' : 'flex flex-wrap items-baseline gap-x-4 gap-y-0.5'}>
                    <h3 className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--mist-soft-ice)]">
                      Vendas por mês{periodLabel ? ` · ${periodLabel}` : ''}
                    </h3>
                    {!monthList && activeMonth && (
                      <p className="font-data text-[11px] text-[var(--mist-soft-ice)]">
                        <strong className="text-[var(--brand-luminous-cyan)] uppercase">{formatYearMonth(activeMonth.mes)}</strong>
                        {activeMonth.unidades === 0
                          ? ' · sem vendas'
                          : ` · ${formatNumber(activeMonth.unidades)} un. · venda ${formatCents(activeMonth.valorVendaCents)} · margem ${formatCents(activeMonth.margemBrutaCents)}`}
                      </p>
                    )}
                    <div className={`${monthList ? 'mt-1' : ''} flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--mist-soft-ice)] ${!monthList && activeMonth ? 'hidden' : 'flex'}`}>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2 rounded-[2px] bg-[var(--brand-cyan-teal)]" aria-hidden="true" />
                        Valor de venda
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2 rounded-[2px] bg-[var(--status-regular)]" aria-hidden="true" />
                        Margem bruta
                      </span>
                      {chartSpec?.hasNegative && (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2 rounded-[2px] bg-[var(--status-critical)]" aria-hidden="true" />
                          Margem negativa
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onOpenDetail && (
                      <button
                        type="button"
                        onClick={onOpenDetail}
                        aria-haspopup="dialog"
                        className="min-h-[30px] px-2 rounded-lg text-xs font-bold text-[#68ACBF] hover:text-[#FDFEFF] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <span className="hidden sm:inline">detalhes</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <BlockInfoPopover
                      title="Vendas por mês"
                      block={data.serieMensal}
                      generatedAt={data.geradoEm}
                      darkSurface
                    />
                  </div>
                </div>

                {/* Detalhe interativo do mês sob hover/foco */}
                <div className={`min-h-[30px] rounded-lg bg-[#11191E]/90 border border-[var(--mist-soft-ice)]/14 px-3 py-1.5 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs ${monthList ? 'flex' : 'hidden'}`}>
                  {activeMonth ? (
                    activeMonth.unidades === 0 ? (
                      <span className="font-data text-[var(--mist-soft-ice)]">
                        <strong className="text-[var(--brand-pure-white)] uppercase">
                          {formatYearMonth(activeMonth.mes)}
                        </strong>{' '}
                        · sem vendas
                      </span>
                    ) : (
                      <>
                        <span className="font-data font-bold text-[var(--brand-luminous-cyan)] uppercase">
                          {formatYearMonth(activeMonth.mes)} ·{' '}
                          {formatNumber(activeMonth.unidades)}{' '}
                          {activeMonth.unidades === 1 ? 'unidade' : 'unidades'}
                        </span>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 font-data">
                          <span className="text-[var(--mist-soft-ice)]">
                            Venda:{' '}
                            <strong className="text-[var(--brand-pure-white)] whitespace-nowrap">
                              {formatCents(activeMonth.valorVendaCents)}
                            </strong>
                          </span>
                          <span className="text-[var(--mist-soft-ice)]">
                            Margem:{' '}
                            <strong
                              className={`whitespace-nowrap ${
                                activeMonth.margemBrutaCents !== null &&
                                activeMonth.margemBrutaCents < 0
                                  ? 'text-[var(--status-critical)]'
                                  : 'text-[var(--brand-pure-white)]'
                              }`}
                            >
                              {formatCents(activeMonth.margemBrutaCents)}
                            </strong>
                          </span>
                        </div>
                      </>
                    )
                  ) : (
                    <span className="text-[var(--mist-slate)] text-[11px]">
                      {monthList ? 'Passe o cursor ou selecione um mês abaixo para inspecionar vendas e margem bruta.' : 'Passe o cursor sobre um mês para inspecionar vendas e margem bruta.'}
                    </span>
                  )}
                </div>

                {chartSpec && chartSpec.meses.length > 0 ? (
                  <>
                    <div className={`relative ${fill ? 'flex-1 min-h-[110px] [@media(max-height:820px)]:min-h-[96px]' : ''}`}>
                    <div
                      ref={chartBoxRef}
                      className={`${fill ? 'absolute inset-0' : 'w-full'} overflow-x-auto overflow-y-hidden overscroll-x-contain`}
                      tabIndex={chartSpec.width > chartBoxW + 1 ? 0 : -1}
                      aria-label={chartSpec.width > chartBoxW + 1 ? 'Gráfico de vendas por mês: role para o lado para ver os meses anteriores' : undefined}
                    >
                      <svg
                        viewBox={`0 0 ${chartSpec.width} ${chartSpec.height}`}
                        width={chartSpec.width}
                        height={chartSpec.height}
                        role="img"
                        aria-label={`Gráfico de vendas por mês: ${chartSpec.summary}`}
                        className="block select-none max-w-none"
                      >
                        <defs>
                          <linearGradient id="garageSaleBar" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0" stopColor="var(--brand-luminous-cyan)" />
                            <stop offset="1" stopColor="var(--brand-cyan-teal)" />
                          </linearGradient>
                        </defs>

                        {/* Linhas de grade + ticks do eixo Y (só quando há valor no período) */}
                        {chartSpec.tickRatios.map((ratio) => {
                          const y =
                            chartSpec.padTop +
                            (1 - ratio) * (chartSpec.baselineY - chartSpec.padTop);
                          const tickCents = Math.round(chartSpec.topMax * ratio);
                          return (
                            <g key={ratio}>
                              <line
                                x1={chartSpec.padLeft}
                                x2={chartSpec.width - chartSpec.padRight}
                                y1={y}
                                y2={y}
                                stroke="rgba(156, 185, 193, 0.1)"
                                strokeDasharray="3 4"
                              />
                              <text
                                x={chartSpec.padLeft - 8}
                                y={y + 3}
                                textAnchor="end"
                                fill="var(--mist-slate)"
                                fontSize="9.5"
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {formatCompactCents(tickCents)}
                              </text>
                            </g>
                          );
                        })}

                        {/* Linha base (zero). O rótulo "R$ 0" só aparece quando existe escala;
                            com piso negativo ele sobe para cima da linha e não colide com o rótulo do piso. */}
                        <line
                          x1={chartSpec.padLeft}
                          x2={chartSpec.width - chartSpec.padRight}
                          y1={chartSpec.baselineY}
                          y2={chartSpec.baselineY}
                          stroke="rgba(156, 185, 193, 0.28)"
                          strokeWidth="1"
                        />
                        {chartSpec.hasScale && (
                          <text
                            x={chartSpec.padLeft - 8}
                            y={
                              chartSpec.hasNegative
                                ? chartSpec.baselineY - 4
                                : chartSpec.baselineY + 3
                            }
                            textAnchor="end"
                            fill="var(--mist-soft-ice)"
                            fontSize="9.5"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            R$ 0
                          </text>
                        )}

                        {/* Piso negativo quando houver margem negativa (rótulo abaixo da linha do piso) */}
                        {chartSpec.hasNegative && (
                          <g>
                            <line
                              x1={chartSpec.padLeft}
                              x2={chartSpec.width - chartSpec.padRight}
                              y1={chartSpec.floorY}
                              y2={chartSpec.floorY}
                              stroke="var(--status-critical-border)"
                              strokeDasharray="3 4"
                            />
                            <text
                              x={chartSpec.padLeft - 8}
                              y={chartSpec.floorY + 11}
                              textAnchor="end"
                              fill="var(--status-critical)"
                              fontSize="9.5"
                              fontFamily="JetBrains Mono, monospace"
                            >
                              {formatCompactCents(-Math.round(chartSpec.bottomMin))}
                            </text>
                          </g>
                        )}

                        {chartSpec.meses.map((m, idx) => {
                          const gx = chartSpec.padLeft + idx * chartSpec.groupW;
                          const centerX = gx + chartSpec.groupW / 2;
                          // Poucos meses = grupo largo: a barra cresce (até 56 px) para nunca virar um risco solto.
                          const barW = Math.min(chartSpec.groupW >= 160 ? 56 : 28, Math.max(14, chartSpec.groupW * 0.24));
                          const showValues = chartSpec.groupW >= 120;
                          const gap = 6;
                          const isHovered = hoveredMonthIdx === idx;

                          const saleVal = m.valorVendaCents ?? 0;
                          const marginVal = m.margemBrutaCents ?? 0;

                          const posScale =
                            (chartSpec.baselineY - chartSpec.padTop) / chartSpec.topMax;
                          const negScale =
                            chartSpec.bottomMin > 0
                              ? (chartSpec.floorY - chartSpec.baselineY) /
                                chartSpec.bottomMin
                              : 0;

                          const saleH =
                            m.valorVendaCents !== null && saleVal > 0
                              ? Math.max(4, saleVal * posScale)
                              : 0;
                          const marginH =
                            m.margemBrutaCents !== null && marginVal !== 0
                              ? Math.max(
                                  4,
                                  Math.abs(marginVal) *
                                    (marginVal >= 0 ? posScale : negScale)
                                )
                              : 0;

                          const saleX = centerX - barW - gap / 2;
                          const marginX = centerX + gap / 2;
                          const marginY =
                            marginVal >= 0
                              ? chartSpec.baselineY - marginH
                              : chartSpec.baselineY;

                          return (
                            <g
                              key={m.mes}
                              onMouseEnter={() => setHoveredMonthIdx(idx)}
                              onMouseLeave={() => setHoveredMonthIdx(null)}
                              onClick={() =>
                                setHoveredMonthIdx((prev) => (prev === idx ? null : idx))
                              }
                              className="cursor-pointer"
                            >
                              {/* Área de toque/hover da coluna */}
                              <rect
                                x={gx + 2}
                                y={chartSpec.padTop - 4}
                                width={Math.max(10, chartSpec.groupW - 4)}
                                height={chartSpec.plotHeight + 24}
                                rx={8}
                                fill={
                                  isHovered
                                    ? 'rgba(104, 172, 191, 0.10)'
                                    : 'transparent'
                                }
                              />

                              {m.unidades === 0 ? (
                                <text
                                  x={centerX}
                                  y={chartSpec.baselineY - 8}
                                  textAnchor="middle"
                                  fill="var(--mist-slate)"
                                  fontSize="10"
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  sem vendas
                                </text>
                              ) : (
                                <>
                                  {saleH > 0 && (
                                    <rect
                                      x={saleX}
                                      y={chartSpec.baselineY - saleH}
                                      width={barW}
                                      height={saleH}
                                      rx={4}
                                      fill="url(#garageSaleBar)"
                                      opacity={
                                        hoveredMonthIdx === null || isHovered ? 1 : 0.45
                                      }
                                    />
                                  )}
                                  {showValues && saleH > 0 && (
                                    <text
                                      x={saleX + barW / 2}
                                      y={chartSpec.baselineY - saleH - 5}
                                      textAnchor="middle"
                                      fill="var(--brand-pure-white)"
                                      fontSize="10.5"
                                      fontWeight="700"
                                      fontFamily="JetBrains Mono, monospace"
                                    >
                                      {formatCompactCents(m.valorVendaCents)}
                                    </text>
                                  )}
                                  {marginH > 0 && (
                                    <rect
                                      x={marginX}
                                      y={marginY}
                                      width={barW}
                                      height={marginH}
                                      rx={4}
                                      fill={
                                        marginVal < 0
                                          ? 'var(--status-critical)'
                                          : 'var(--status-regular)'
                                      }
                                      opacity={
                                        hoveredMonthIdx === null || isHovered ? 0.95 : 0.45
                                      }
                                    />
                                  )}
                                  {showValues && marginH > 0 && marginVal >= 0 && (
                                    <text
                                      x={marginX + barW / 2}
                                      y={marginY - 5}
                                      textAnchor="middle"
                                      fill="var(--status-regular)"
                                      fontSize="10.5"
                                      fontWeight="700"
                                      fontFamily="JetBrains Mono, monospace"
                                    >
                                      {formatCompactCents(m.margemBrutaCents)}
                                    </text>
                                  )}
                                </>
                              )}

                              <text
                                x={centerX}
                                y={chartSpec.height - 8}
                                textAnchor="middle"
                                fill={isHovered ? 'var(--brand-pure-white)' : 'var(--mist-soft-ice)'}
                                fontSize="11"
                                fontWeight={isHovered ? '700' : '500'}
                                fontFamily="JetBrains Mono, monospace"
                              >
                                {formatYearMonth(m.mes)}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                    {/* Eixo fixo: quando o grafico rola, os valores (R$) ficam parados a esquerda em vez de sumir */}
                    {chartSpec.width > chartBoxW + 1 && (
                      <svg
                        aria-hidden="true"
                        width={chartSpec.padLeft}
                        height={chartSpec.height}
                        className="pointer-events-none absolute left-0 top-0"
                      >
                        <rect x="0" y="0" width={chartSpec.padLeft} height={chartSpec.height} fill="var(--brand-obsidian-surface)" />
                        {chartSpec.tickRatios.map((ratio) => {
                          const y = chartSpec.padTop + (1 - ratio) * (chartSpec.baselineY - chartSpec.padTop);
                          return (
                            <text key={ratio} x={chartSpec.padLeft - 8} y={y + 3} textAnchor="end" fill="var(--mist-slate)" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                              {formatCompactCents(Math.round(chartSpec.topMax * ratio))}
                            </text>
                          );
                        })}
                        {chartSpec.hasScale && (
                          <text x={chartSpec.padLeft - 8} y={chartSpec.hasNegative ? chartSpec.baselineY - 4 : chartSpec.baselineY + 3} textAnchor="end" fill="var(--mist-soft-ice)" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                            R$ 0
                          </text>
                        )}
                        {chartSpec.hasNegative && (
                          <text x={chartSpec.padLeft - 8} y={chartSpec.floorY + 11} textAnchor="end" fill="var(--status-critical)" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                            {formatCompactCents(-Math.round(chartSpec.bottomMin))}
                          </text>
                        )}
                      </svg>
                    )}
                    </div>

                    {!chartSpec.hasScale && (
                      <p className="text-[11px] text-[var(--mist-soft-ice)]">
                        Sem venda com valor e custo no período: o eixo não mostra escala.
                      </p>
                    )}

                    {monthList && (
                    <>
                    {/* Alternativa acessível mês a mês */}
                    <ul
                      aria-label="Resumo mensal de vendas e margem bruta"
                      className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                    >
                      {chartSpec.meses.map((m, idx) => {
                        const selected = hoveredMonthIdx === idx;
                        return (
                          <li key={m.mes}>
                            <button
                              type="button"
                              onMouseEnter={() => setHoveredMonthIdx(idx)}
                              onFocus={() => setHoveredMonthIdx(idx)}
                              onMouseLeave={() => setHoveredMonthIdx(null)}
                              onClick={() =>
                                setHoveredMonthIdx((prev) => (prev === idx ? null : idx))
                              }
                              className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[var(--brand-luminous-cyan)]/55 bg-[#152128]'
                                  : 'border-[var(--mist-soft-ice)]/14 bg-[#11191E]/65 hover:border-[var(--brand-luminous-cyan)]/35'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-data text-[10px] font-bold uppercase text-[var(--brand-luminous-cyan)]">
                                  {formatYearMonth(m.mes)}
                                </span>
                                <span className="font-data text-[10px] text-[var(--mist-soft-ice)]">
                                  {m.unidades === 0
                                    ? 'sem vendas'
                                    : `${formatNumber(m.unidades)} un.`}
                                </span>
                              </div>
                              <p className="font-data text-xs font-bold text-[var(--brand-pure-white)] mt-1 whitespace-nowrap">
                                {m.unidades === 0
                                  ? '—'
                                  : formatCompactCents(m.valorVendaCents)}
                              </p>
                              <p
                                className={`font-data text-[10px] whitespace-nowrap mt-0.5 ${
                                  m.margemBrutaCents !== null && m.margemBrutaCents < 0
                                    ? 'text-[var(--status-critical)]'
                                    : 'text-[var(--mist-soft-ice)]'
                                }`}
                              >
                                {m.unidades === 0
                                  ? '—'
                                  : `Margem ${formatCompactCents(m.margemBrutaCents)}`}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    </>
                    )}
                    <MissingDataCaption
                      semDado={data.serieMensal.semDado}
                      darkSurface
                    />
                  </>
                ) : (
                  <p className="text-xs text-[var(--mist-soft-ice)] py-4">
                    Nenhum mês disponível no período selecionado.
                  </p>
                )}
              </div>
  );
}
