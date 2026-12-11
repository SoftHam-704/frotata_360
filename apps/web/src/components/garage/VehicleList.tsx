import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  CarFront,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileCheck2,
  Filter,
  Plus,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  STOCK_STATE_ORDER,
  formatCents,
  formatNumber,
  getStockStateMeta,
} from './format';
import {
  BlockInfoPopover,
  CardErrorState,
  CardSkeleton,
  DateWithSource,
  GarageMercosulPlate,
  StatusTonePill,
} from './GarageUiPrimitives';
import type {
  GaragePanelData,
  GarageVehicleListState,
  GarageVehicleRef,
  GarageVehicleRow,
  PanelBlockBase,
} from './types';

interface VehicleListProps {
  list: GarageVehicleListState;
  data: GaragePanelData | null;
  /** Painel inteiro carregando: todos os blocos, inclusive esta lista, mostram skeleton. */
  loading: boolean;
  highlightedVehicleId: string | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onStateFilterChange: (state: string) => void;
  onSearchChange: (q: string) => void;
  onClearBrand: () => void;
  onNewEntry: () => void;
  onNewSale: (vehicle?: GarageVehicleRow) => void;
  onConfirmCrv?: (vehicle: GarageVehicleRow) => void;
  busyVehicleId?: string | null;
  actionError?: string | null;
  onSelectForDossier: (ref: GarageVehicleRef) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** Valor da linha: preço de venda quando vendido; senão o custo total que o servidor calculou. */
function displayValue(v: GarageVehicleRow): {
  cents: number | null;
  caption: string;
} {
  if (v.saleValueCents !== null) return { cents: v.saleValueCents, caption: 'Valor de venda' };
  if (v.custoTotalCents !== null && v.custoTotalCents !== undefined) {
    return { cents: v.custoTotalCents, caption: 'Custo total' };
  }
  return { cents: null, caption: 'Custo não informado' };
}

export function VehicleList({
  list,
  data,
  loading,
  highlightedVehicleId,
  onRetry,
  onPageChange,
  onStateFilterChange,
  onSearchChange,
  onClearBrand,
  onNewEntry,
  onNewSale,
  onConfirmCrv,
  busyVehicleId,
  actionError,
  onSelectForDossier,
}: VehicleListProps) {
  const prefersReducedMotion = useReducedMotion();
  const [searchInput, setSearchInput] = useState(list.search);

  // A busca vai ao servidor (parâmetro q), com atraso para não consultar a cada tecla.
  useEffect(() => {
    setSearchInput(list.search);
  }, [list.search]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === list.search) return;
    const timer = window.setTimeout(() => onSearchChange(trimmed), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, list.search, onSearchChange]);

  const listInfoBlock: Pick<PanelBlockBase, 'fonte' | 'formula' | 'periodo'> = useMemo(
    () => ({
      fonte: 'renave_stock_vehicles: base completa de veículos da loja, paginada e filtrada no servidor',
      formula:
        'custo total (compra + preparo) e dias no pátio são calculados pelo servidor; sem dado aparece como —',
      periodo: { tipo: 'POSICAO_ATUAL', em: data?.geradoEm },
    }),
    [data?.geradoEm]
  );

  // Chips de estado: a contagem vem do servidor (toda a empresa, independente do filtro atual)
  const stateChips = useMemo(() => {
    const counts = list.contagemPorEstado ?? {};
    const all = Object.values(counts).reduce((acc, n) => acc + n, 0);
    const chips: Array<{ value: string; label: string; count: number | null }> = [
      { value: '', label: 'Todos', count: all },
    ];
    const known = STOCK_STATE_ORDER.filter(
      (s) => (counts[s] ?? 0) > 0 || list.stateFilter === s
    );
    const unknown = Object.keys(counts).filter(
      (s) => !STOCK_STATE_ORDER.includes(s) && counts[s] > 0
    );
    for (const s of [...known, ...unknown]) {
      chips.push({ value: s, label: getStockStateMeta(s).label, count: counts[s] ?? 0 });
    }
    return chips;
  }, [list.contagemPorEstado, list.stateFilter]);

  const hasFilters = !!list.stateFilter || !!list.search || !!list.brandFilter;

  const renderActions = (v: GarageVehicleRow, mobile: boolean) => {
    const btn = mobile
      ? 'flex-1 min-h-[40px] px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer'
      : 'min-h-[34px] px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer';
    return (
      <>
        <button
          type="button"
          onClick={() => onSelectForDossier({ id: v.id, placa: v.plate })}
          className={`${btn} border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]`}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{mobile ? 'Ver dossiê' : 'Dossiê'}</span>
        </button>
        {v.stockState === 'EM_ESTOQUE' && (
          <button
            type="button"
            onClick={() => onNewSale(v)}
            className={`${btn} bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)]`}
          >
            <Send className="w-3 h-3" aria-hidden="true" />
            <span>{mobile ? 'Registrar venda' : 'Vender'}</span>
          </button>
        )}
        {v.stockState === 'VENDIDO_AGUARDANDO_CRV' && onConfirmCrv && (
          <button
            type="button"
            disabled={busyVehicleId === v.id}
            onClick={() => onConfirmCrv(v)}
            className={`${btn} bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] disabled:opacity-50 text-[var(--brand-pure-white)]`}
          >
            <FileCheck2 className="w-3 h-3" aria-hidden="true" />
            <span>Confirmar transferência</span>
          </button>
        )}
      </>
    );
  };

  return (
    <motion.section
      id="garage-vehicle-list"
      aria-label="Lista de veículos da loja"
      {...(prefersReducedMotion
        ? {}
        : {
            initial: { opacity: 0, y: 12 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.34, delay: 0.25, ease: EASE_OUT_EXPO },
          })}
      className="glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col gap-4"
    >
      {/* Cabeçalho da Lista */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
            Inventário completo
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Veículos da loja
            </h2>
            {!loading && !list.error && (
              <span className="font-data text-xs text-[var(--text-muted)]">
                {formatNumber(list.total)} veículo(s) neste filtro
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Custos, datas com origem e situação documental. Valores em reais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!loading && list.brandFilter && (
            <button
              type="button"
              onClick={onClearBrand}
              className="min-h-[36px] px-3 rounded-full text-xs font-medium bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] border border-[var(--brand-luminous-cyan)]/45 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Marca: {list.brandFilter}</span>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <BlockInfoPopover
            title="Veículos da loja"
            block={loading ? null : listInfoBlock}
            generatedAt={data?.geradoEm}
          />
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-xs text-[var(--status-critical)]"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <CardSkeleton lines={6} heightClass="min-h-[280px]" />
      ) : list.error ? (
        <CardErrorState message={list.error} onRetry={onRetry} />
      ) : (
        <>
          {/* Barra de busca + chips de estado (sempre visível, para a busca não perder o foco) */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filtrar veículos por estado"
            >
              {stateChips.map((chip) => {
                const active = list.stateFilter === chip.value;
                return (
                  <button
                    key={chip.value || 'todos'}
                    type="button"
                    onClick={() => onStateFilterChange(chip.value)}
                    aria-pressed={active}
                    className={`min-h-[36px] px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] border-[var(--brand-luminous-cyan)]/45'
                        : 'bg-[var(--bg-surface-elevated)]/70 text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span>{chip.label}</span>
                    <span className="font-data text-[11px] opacity-80">
                      {formatNumber(chip.count)}
                    </span>
                  </button>
                );
              })}
            </div>

            <label className="relative w-full lg:w-72 shrink-0">
              <span className="sr-only">Buscar veículo por placa, marca ou modelo</span>
              <Search
                className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar placa, chassi ou modelo..."
                aria-label="Buscar veículo"
                className="w-full min-h-[40px] pl-8 pr-3 rounded-lg text-xs bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand-cyan-teal)] focus:outline-none"
              />
            </label>
          </div>

          {list.loading ? (
            <CardSkeleton lines={6} heightClass="min-h-[280px]" />
          ) : list.items.length === 0 ? (
            hasFilters ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/40 p-6 text-center">
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  Nenhum veículo neste filtro
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    onSearchChange('');
                    onStateFilterChange('');
                    onClearBrand();
                  }}
                  className="mt-3 min-h-[40px] px-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-elevated)]/45 p-8 flex flex-col items-center text-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center">
                  <CarFront className="w-5 h-5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    Sem dados: nenhum veículo cadastrado
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-1 max-w-md">
                    Registre a primeira entrada de veículo para acompanhar capital no pátio, idade de estoque e vendas do período.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onNewEntry}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Dar entrada em um veículo</span>
                </button>
              </div>
            )
          ) : (
            <>
              {/* ============================================================
                  DESKTOP (>= md): Tabela (a ordem vem do servidor)
                  ============================================================ */}
              <div className="hidden md:block rounded-xl border border-[var(--border-subtle)] overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-[var(--bg-surface-elevated)]/85 border-b border-[var(--border-subtle)]">
                      {[
                        { label: 'Placa' },
                        { label: 'Veículo' },
                        { label: 'Estado' },
                        { label: 'Compra', right: true },
                        { label: 'Preparo', right: true },
                        { label: 'Anunciado', right: true },
                        { label: 'Entrada' },
                        { label: 'Dias no pátio', right: true },
                        { label: 'Valor', right: true },
                        { label: 'Ação', right: true },
                      ].map((col) => (
                        <th
                          key={col.label}
                          scope="col"
                          className={`px-3.5 py-2.5 font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] whitespace-nowrap ${
                            col.right ? 'text-right' : 'text-left'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {list.items.map((v) => {
                      const stateMeta = getStockStateMeta(v.stockState);
                      const isHighlighted = highlightedVehicleId === v.id;
                      const value = displayValue(v);
                      const hasPurchase = v.purchaseValueCents > 0;

                      return (
                        <tr
                          key={v.id}
                          className={`transition-colors ${
                            isHighlighted
                              ? 'bg-[var(--brand-cyan-teal)]/10 dark:bg-[var(--brand-deep-petrol)]/45'
                              : 'hover:bg-[var(--bg-surface-hover)]/75'
                          }`}
                        >
                          <td className="px-3.5 py-3 align-middle">
                            <GarageMercosulPlate plate={v.plate} size="xs" />
                          </td>
                          <td className="px-3.5 py-3 align-middle">
                            <p className="text-xs font-bold text-[var(--text-primary)] leading-snug">
                              {v.brand} {v.model}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                              {v.version ?? '—'} ·{' '}
                              <span className="font-data">
                                {v.yearFab}/{v.yearModel}
                              </span>
                            </p>
                          </td>
                          <td className="px-3.5 py-3 align-middle">
                            <StatusTonePill
                              label={stateMeta.label}
                              tone={stateMeta.tone}
                            />
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right font-data text-xs text-[var(--text-primary)] whitespace-nowrap">
                            {hasPurchase ? formatCents(v.purchaseValueCents) : '—'}
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right font-data text-xs text-[var(--text-secondary)] whitespace-nowrap">
                            {hasPurchase ? formatCents(v.prepCostCents) : '—'}
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right font-data text-xs text-[var(--text-primary)] whitespace-nowrap">
                            {formatCents(v.listedPriceCents)}
                          </td>
                          <td className="px-3.5 py-3 align-middle">
                            <DateWithSource
                              iso={v.stockEntryAt}
                              source={v.stockEntryAtSource}
                              compact
                            />
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right font-data text-xs text-[var(--text-primary)] whitespace-nowrap">
                            {v.diasNoPatio === null || v.diasNoPatio === undefined
                              ? '—'
                              : `${formatNumber(v.diasNoPatio)} d`}
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right">
                            <p className="font-data text-xs font-bold text-[var(--text-primary)] whitespace-nowrap">
                              {formatCents(value.cents)}
                            </p>
                            <p className="font-data text-[10px] text-[var(--text-muted)] whitespace-nowrap">
                              {value.caption}
                            </p>
                          </td>
                          <td className="px-3.5 py-3 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {renderActions(v, false)}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* ============================================================
                  MOBILE (< md): Cartões empilhados com ações SEMPRE visíveis
                  ============================================================ */}
              <div className="md:hidden flex flex-col gap-3">
                {list.items.map((v) => {
                  const stateMeta = getStockStateMeta(v.stockState);
                  const value = displayValue(v);
                  const hasPurchase = v.purchaseValueCents > 0;

                  return (
                    <article
                      key={v.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/55 p-4 flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <GarageMercosulPlate plate={v.plate} size="sm" />
                          <h3 className="text-sm font-bold text-[var(--text-primary)] mt-2 leading-snug break-words">
                            {v.brand} {v.model}
                          </h3>
                          <p className="text-xs text-[var(--text-muted)]">
                            {v.version ?? '—'} ·{' '}
                            <span className="font-data">
                              {v.yearFab}/{v.yearModel}
                            </span>
                          </p>
                        </div>
                        <StatusTonePill
                          label={stateMeta.label}
                          tone={stateMeta.tone}
                        />
                      </div>

                      <dl className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-[var(--border-subtle)] text-xs">
                        <div>
                          <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                            Compra
                          </dt>
                          <dd className="font-data font-bold text-[var(--text-primary)] whitespace-nowrap mt-0.5">
                            {hasPurchase ? formatCents(v.purchaseValueCents) : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                            Preparo
                          </dt>
                          <dd className="font-data font-bold text-[var(--text-secondary)] whitespace-nowrap mt-0.5">
                            {hasPurchase ? formatCents(v.prepCostCents) : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                            Anunciado
                          </dt>
                          <dd className="font-data font-bold text-[var(--text-primary)] whitespace-nowrap mt-0.5">
                            {formatCents(v.listedPriceCents)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                            {value.caption}
                          </dt>
                          <dd className="font-data font-bold text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)] whitespace-nowrap mt-0.5">
                            {formatCents(value.cents)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                            Dias no pátio
                          </dt>
                          <dd className="font-data font-bold text-[var(--text-primary)] whitespace-nowrap mt-0.5">
                            {v.diasNoPatio === null || v.diasNoPatio === undefined
                              ? '—'
                              : `${formatNumber(v.diasNoPatio)} d`}
                          </dd>
                        </div>
                        <div className="col-span-2 pt-2 border-t border-[var(--border-subtle)]">
                          <dt className="font-data text-[10px] uppercase text-[var(--text-muted)] mb-1">
                            Entrada
                          </dt>
                          <dd>
                            <DateWithSource
                              iso={v.stockEntryAt}
                              source={v.stockEntryAtSource}
                            />
                          </dd>
                        </div>
                      </dl>

                      <div className="flex items-center gap-2 pt-1">
                        {renderActions(v, true)}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Paginação (no servidor) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
                <p className="font-data text-xs text-[var(--text-muted)]">
                  Página {formatNumber(list.page)} de{' '}
                  {formatNumber(Math.max(1, list.totalPages))} ·{' '}
                  {formatNumber(list.total)} veículo(s)
                </p>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={list.page <= 1 || list.loading}
                    onClick={() => onPageChange(list.page - 1)}
                    aria-label="Página anterior"
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="font-data text-xs px-2.5 text-[var(--text-secondary)]">
                    {formatNumber(list.page)} / {formatNumber(Math.max(1, list.totalPages))}
                  </span>
                  <button
                    type="button"
                    disabled={list.page >= list.totalPages || list.loading}
                    onClick={() => onPageChange(list.page + 1)}
                    aria-label="Próxima página"
                    className="min-w-[40px] min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </motion.section>
  );
}
