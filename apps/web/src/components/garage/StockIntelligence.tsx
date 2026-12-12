import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Filter,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BRAND_CHART_PALETTE,
  formatCents,
  formatCompactCents,
  formatNumber,
  isNeedsConfig,
} from './format';
import {
  BlockInfoPopover,
  CardErrorState,
  CardSkeleton,
  MissingDataCaption,
  NeedsConfigState,
} from './GarageUiPrimitives';
import type { GaragePanelData } from './types';

interface StockIntelligenceProps {
  data: GaragePanelData | null;
  loading: boolean;
  error: string | null;
  canConfigure: boolean;
  /** Marca aplicada ao filtro da lista (servidor, via `q`). */
  selectedBrand: string | null;
  onSelectBrand: (brand: string | null) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  /** Mostra só um conjunto (usado dentro dos modais da tela única); sem isso, a linha completa. */
  only?: 'idadeMarcas' | 'regularidade';
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function StockIntelligence({
  data,
  loading,
  error,
  canConfigure,
  selectedBrand,
  onSelectBrand,
  onRefresh,
  onOpenSettings,
  only,
}: StockIntelligenceProps) {
  const showAge = !only || only === 'idadeMarcas';
  const showReadiness = !only || only === 'regularidade';
  const prefersReducedMotion = useReducedMotion();
  const [hoveredBrand, setHoveredBrand] = useState<string | null>(null);

  // Escala visual das barras de idade (a maior faixa ocupa a largura toda)
  const maxBandCount = useMemo(() => {
    if (!data || isNeedsConfig(data.idadeEstoque) || !data.idadeEstoque.faixas) {
      return 1;
    }
    return Math.max(1, ...data.idadeEstoque.faixas.map((f) => f.count));
  }, [data]);

  // Geometria SVG do Donut de composição por marca
  const donutSpec = useMemo(() => {
    const items = data?.composicaoPatio.porMarca ?? [];
    if (items.length === 0) return null;

    const totalCost = items.reduce((acc, item) => acc + Math.max(0, item.custoCents), 0);
    const totalQty = items.reduce((acc, item) => acc + item.quantidade, 0);
    const denom = totalCost > 0 ? totalCost : Math.max(1, totalQty);

    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    const slices = items.map((item, idx) => {
      const value = totalCost > 0 ? Math.max(0, item.custoCents) : item.quantidade;
      const ratio = value / denom;
      const dashLength = ratio * circumference;
      const offset = -cumulative * circumference;
      cumulative += ratio;
      return {
        ...item,
        color: BRAND_CHART_PALETTE[idx % BRAND_CHART_PALETTE.length],
        ratio,
        pctLabel: `${Math.round(ratio * 100)}%`,
        dashLength,
        offset,
      };
    });

    const summary = slices
      .map(
        (s) =>
          `${s.marca}: ${s.quantidade} veículo(s), ${formatCents(s.custoCents)} (${s.pctLabel})`
      )
      .join('; ');

    return { slices, radius, circumference, totalQty, summary };
  }, [data]);

  const activeBrandSlice = useMemo(() => {
    const focusKey = hoveredBrand ?? selectedBrand;
    if (!donutSpec || !focusKey) return null;
    return donutSpec.slices.find((s) => s.marca === focusKey) ?? null;
  }, [donutSpec, hoveredBrand, selectedBrand]);

  // Prontidão: contagem direta dos itens que o servidor entrega (ok / warning / missing)
  const readinessStats = useMemo(() => {
    const resumo = data?.prontidao.resumo;
    if (!resumo) return null;
    const items = resumo.items ?? [];
    const total = resumo.totalCount ?? items.length;
    const ready =
      resumo.readyCount ?? items.filter((i) => i.status === 'ok').length;
    return { items, total, ready };
  }, [data]);

  return (
    <section
      aria-label="Inteligência de estoque e regularidade da loja"
      className={only ? 'flex flex-col gap-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch'}
    >
      {/* ====================================================================
          ESQUERDA (7 col): Idade do Estoque + Composição por Marca
          ==================================================================== */}
      {showAge && (
      <motion.div
        {...(prefersReducedMotion
          ? {}
          : {
              initial: { opacity: 0, y: 12 },
              animate: { opacity: 1, y: 0 },
              transition: { duration: 0.34, delay: 0.18, ease: EASE_OUT_EXPO },
            })}
        className="lg:col-span-7 glass-surface glass-kpi-sheen rounded-2xl p-5 grid grid-cols-1 xl:grid-cols-12 gap-6"
      >
        {/* Bloco 1: Idade do estoque (barras horizontais) */}
        <div className="xl:col-span-7 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
                Distribuição temporal
              </p>
              <h2 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                Idade do estoque
              </h2>
            </div>
            <BlockInfoPopover
              title="Idade do estoque"
              block={loading ? null : data?.idadeEstoque}
              generatedAt={data?.geradoEm}
            />
          </div>

          {loading ? (
            <CardSkeleton lines={4} />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Não foi possível carregar a idade do estoque.'}
              onRetry={onRefresh}
            />
          ) : isNeedsConfig(data.idadeEstoque) ? (
            <NeedsConfigState
              configurar={data.idadeEstoque.configurar}
              onOpenSettings={onOpenSettings}
              canConfigure={canConfigure}
            />
          ) : !data.idadeEstoque.faixas || data.idadeEstoque.faixas.length === 0 ? (
            <div className="flex-1 flex flex-col justify-center">
              <p className="text-xs text-[var(--text-muted)] py-4">
                Sem dados de idade: registre a data de entrada dos veículos no estoque.
              </p>
              <MissingDataCaption semDado={data.idadeEstoque.semDado} />
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-2.5">
              {/* As faixas dividem a altura disponível: nada de vazio embaixo */}
              <ul className="flex-1 flex flex-col gap-2">
                {data.idadeEstoque.faixas.map((band, idx) => {
                  const widthPct =
                    band.count > 0 ? Math.max(6, (band.count / maxBandCount) * 100) : 0;

                  return (
                    <li
                      key={band.label}
                      className="flex-1 flex flex-col justify-center rounded-xl p-3 border bg-[var(--bg-surface-elevated)]/45 border-[var(--border-subtle)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[var(--text-primary)]">
                          {band.label}
                        </span>
                        <div className="flex items-center gap-3 font-data">
                          <span className="text-[var(--text-secondary)] whitespace-nowrap">
                            {formatNumber(band.count)}{' '}
                            {band.count === 1 ? 'veículo' : 'veículos'}
                          </span>
                          <span className="font-bold text-[var(--text-primary)] whitespace-nowrap">
                            {formatCents(band.capitalCents)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 h-2 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden">
                        <motion.div
                          initial={prefersReducedMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{
                            duration: 0.7,
                            delay: idx * 0.06,
                            ease: EASE_OUT_EXPO,
                          }}
                          style={{
                            width: `${widthPct}%`,
                            transformOrigin: 'left center',
                          }}
                          className="h-full rounded-full bg-[var(--brand-cyan-teal)] dark:bg-[var(--brand-luminous-cyan)]/80"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>

              {data.idadeEstoque.foraDasFaixas > 0 && (
                <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)] font-data">
                  {formatNumber(data.idadeEstoque.foraDasFaixas)} veículo(s) fora das faixas configuradas
                </div>
              )}

              <MissingDataCaption semDado={data.idadeEstoque.semDado} />
            </div>
          )}
        </div>

        {/* Bloco 2: Composição do pátio por marca (Donut SVG inline) */}
        <div className="xl:col-span-5 xl:border-l xl:border-[var(--border-subtle)] xl:pl-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Mix de pátio
              </p>
              <h2 className="text-sm font-bold text-[var(--text-primary)] mt-0.5">
                Composição por marca
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              {!loading && selectedBrand && (
                <button
                  type="button"
                  onClick={() => onSelectBrand(null)}
                  className="min-h-[30px] px-2.5 rounded-full text-[11px] font-medium bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] border border-[var(--brand-luminous-cyan)]/45 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Filter className="w-3 h-3" aria-hidden="true" />
                  <span>{selectedBrand}</span>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
              <BlockInfoPopover
                title="Composição do pátio por marca"
                block={loading ? null : data?.composicaoPatio}
                generatedAt={data?.geradoEm}
              />
            </div>
          </div>

          {loading ? (
            <CardSkeleton lines={4} />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Não foi possível carregar composição por marca.'}
              onRetry={onRefresh}
            />
          ) : !donutSpec ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
              <p className="font-data text-2xl font-bold text-[var(--text-muted)]">
                —
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Sem dados: nenhum veículo com valor de compra no pátio para compor por marca.
              </p>
              <MissingDataCaption semDado={data.composicaoPatio.semDado} />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Donut interativo: clicar na fatia filtra a lista (servidor) */}
              <div className="flex items-center justify-center">
                <div className="relative w-[156px] h-[156px]">
                  <svg
                    viewBox="0 0 156 156"
                    role="img"
                    aria-label={`Composição do pátio por marca: ${donutSpec.summary}`}
                    className="w-full h-full -rotate-90"
                  >
                    <circle
                      cx="78"
                      cy="78"
                      r={donutSpec.radius}
                      fill="none"
                      stroke="var(--border-subtle)"
                      strokeWidth="18"
                    />
                    {donutSpec.slices.map((slice) => {
                      const focusKey = hoveredBrand ?? selectedBrand;
                      const isDimmed =
                        focusKey !== null && focusKey !== slice.marca;
                      const isFocused = focusKey === slice.marca;
                      return (
                        <motion.circle
                          key={slice.marca}
                          cx="78"
                          cy="78"
                          r={donutSpec.radius}
                          fill="none"
                          stroke={slice.color}
                          strokeWidth={isFocused ? 21 : 18}
                          strokeDasharray={`${Math.max(
                            0,
                            slice.dashLength - 3
                          )} ${donutSpec.circumference}`}
                          strokeDashoffset={slice.offset}
                          // pathLength do motion reescreve o stroke-dasharray (fica "1 1" e cada fatia vira o anel inteiro):
                          // a fatia entra so com opacidade, preservando o tracejado calculado acima.
                          initial={prefersReducedMotion ? false : { opacity: 0 }}
                          animate={{ opacity: isDimmed ? 0.35 : 1 }}
                          transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
                          onMouseEnter={() => setHoveredBrand(slice.marca)}
                          onMouseLeave={() => setHoveredBrand(null)}
                          onClick={() =>
                            onSelectBrand(
                              selectedBrand === slice.marca ? null : slice.marca
                            )
                          }
                          className="cursor-pointer transition-opacity duration-150"
                        />
                      );
                    })}
                  </svg>

                  {/* Leitura central do Donut */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                    {activeBrandSlice ? (
                      <>
                        <span className="font-data text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)] truncate max-w-full">
                          {activeBrandSlice.marca}
                        </span>
                        <span className="font-data text-sm font-bold text-[var(--text-primary)] whitespace-nowrap mt-0.5">
                          {formatCompactCents(activeBrandSlice.custoCents)}
                        </span>
                        <span className="font-data text-[10px] text-[var(--text-muted)]">
                          {formatNumber(activeBrandSlice.quantidade)} un. · {activeBrandSlice.pctLabel}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-data text-[10px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
                          Total
                        </span>
                        <span className="font-data text-sm font-bold text-[var(--text-primary)] whitespace-nowrap mt-0.5">
                          {formatCompactCents(data.composicaoPatio.totalCustoCents)}
                        </span>
                        <span className="font-data text-[10px] text-[var(--text-muted)]">
                          {formatNumber(donutSpec.totalQty)} un.
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Legenda sincronizada e clicável (continua mostrando o valor de cada marca) */}
              <ul className="space-y-1">
                {donutSpec.slices.map((slice) => {
                  const isSelected = selectedBrand === slice.marca;
                  const active = hoveredBrand === slice.marca || isSelected;
                  return (
                    <li key={slice.marca}>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onMouseEnter={() => setHoveredBrand(slice.marca)}
                        onFocus={() => setHoveredBrand(slice.marca)}
                        onMouseLeave={() => setHoveredBrand(null)}
                        onBlur={() => setHoveredBrand(null)}
                        onClick={() =>
                          onSelectBrand(isSelected ? null : slice.marca)
                        }
                        className={`w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--bg-surface-elevated)] border-[var(--brand-cyan-teal)] dark:border-[var(--brand-luminous-cyan)]/70'
                            : active
                              ? 'bg-[var(--bg-surface-hover)] border-transparent'
                              : 'border-transparent hover:bg-[var(--bg-surface-elevated)]/65'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: slice.color }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {slice.marca}
                          </span>
                          <span className="font-data text-[11px] text-[var(--text-muted)]">
                            ({formatNumber(slice.quantidade)})
                          </span>
                        </span>
                        <span className="font-data text-[11px] font-bold text-[var(--text-primary)] whitespace-nowrap">
                          {formatCents(slice.custoCents)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <MissingDataCaption semDado={data.composicaoPatio.semDado} />
            </div>
          )}
        </div>
      </motion.div>
      )}

      {/* ====================================================================
          DIREITA (5 col): Regularidade da loja (Checklist de prontidão)
          ==================================================================== */}
      {showReadiness && (
      <motion.aside
        aria-label="Regularidade da loja"
        {...(prefersReducedMotion
          ? {}
          : {
              initial: { opacity: 0, y: 12 },
              animate: { opacity: 1, y: 0 },
              transition: { duration: 0.34, delay: 0.24, ease: EASE_OUT_EXPO },
            })}
        className="lg:col-span-5 glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col justify-between gap-4"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck
                  className="w-3.5 h-3.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]"
                  aria-hidden="true"
                />
                <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Prontidão cadastral
                </p>
              </div>
              <h2 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                Regularidade de hoje
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {!loading && readinessStats && (
                <span className="font-data text-xs font-bold px-2.5 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] whitespace-nowrap">
                  {formatNumber(readinessStats.ready)} de{' '}
                  {formatNumber(readinessStats.total)} prontos
                </span>
              )}
              <BlockInfoPopover
                title="Regularidade de hoje"
                block={loading ? null : data?.prontidao}
                generatedAt={data?.geradoEm}
              />
            </div>
          </div>

          {loading ? (
            <CardSkeleton lines={5} heightClass="min-h-[260px]" />
          ) : error || !data ? (
            <CardErrorState
              message={error ?? 'Não foi possível carregar regularidade da loja.'}
              onRetry={onRefresh}
            />
          ) : !readinessStats || readinessStats.items.length === 0 ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/45 p-5 text-center">
              <p className="text-xs text-[var(--text-muted)]">
                Sem dados: nenhum veículo cadastrado, nada a verificar. Registre a entrada de um veículo.
              </p>
            </div>
          ) : (
            <>
              {/* Checklist item por item */}
              <ul className="space-y-2">
                {readinessStats.items.map((item) => {
                  const isReady = item.status === 'ok';
                  const isCritical = item.status === 'missing';
                  const isWarning = item.status === 'warning';

                  const Icon = isReady
                    ? CheckCircle2
                    : isCritical
                      ? AlertCircle
                      : isWarning
                        ? AlertTriangle
                        : Clock;

                  const iconColor = isReady
                    ? 'text-[var(--status-regular)]'
                    : isCritical
                      ? 'text-[var(--status-critical)]'
                      : isWarning
                        ? 'text-[var(--status-warning)]'
                        : 'text-[var(--text-muted)]';

                  return (
                    <li
                      key={item.id}
                      className={`rounded-xl p-3 border ${
                        isCritical
                          ? 'bg-[var(--status-critical-bg)] border-[var(--status-critical-border)]'
                          : isReady
                            ? 'bg-[var(--bg-surface-elevated)]/45 border-[var(--border-subtle)]'
                            : 'bg-[var(--bg-surface-elevated)]/75 border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <Icon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[var(--text-primary)] leading-snug">
                            {item.label}
                          </p>
                          {item.reason && (
                            <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-snug break-words">
                              {item.reason}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <MissingDataCaption semDado={data.prontidao.semDado} />
            </>
          )}
        </div>

        {!loading && data && readinessStats && readinessStats.ready < readinessStats.total && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full min-h-[40px] px-3.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-surface-hover)] text-xs font-bold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]" aria-hidden="true" />
            <span>Abrir parâmetros</span>
          </button>
        )}
      </motion.aside>
      )}
    </section>
  );
}
