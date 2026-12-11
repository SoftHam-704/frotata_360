import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  List,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PetrolAtmosphere, ReticleMark } from '../ui/PetrolAtmosphere';

export type CrudTabId = 'list' | 'form';
export type SortDirection = 'asc' | 'desc' | null;

export interface CrudColumn<T> {
  key: string;
  header: string;
  width: number;
  minWidth?: number;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  exportValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export interface CrudFilterConfig {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

export interface CrudToast {
  id: string;
  tone: 'regular' | 'warning' | 'critical';
  message: string;
}

interface CrudTwoTabShellProps<T extends { id: string }> {
  breadcrumb: string;
  title: string;
  entitySingular: string;
  entityIcon: React.ReactNode;
  subtitleSummary: string;
  rows: T[];
  totalCount: number;
  columns: CrudColumn<T>[];
  searchPlaceholder: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  filters?: CrudFilterConfig[];
  activeTab: CrudTabId;
  onTabChange: (tab: CrudTabId) => void;
  isEditing: boolean;
  editingBadge?: string;
  editingTitle: string;
  editingSubtitle: string;
  onCreateNew: () => void;
  onEditRow: (row: T) => void;
  onDeleteRow?: (row: T) => void;
  renderRowActions?: (row: T) => React.ReactNode;
  extraHeaderActions?: React.ReactNode;
  hideSaveActions?: boolean;
  saving?: boolean;
  onCancelForm: () => void;
  onSaveForm: (mode: 'save' | 'save-and-new') => void;
  exportFileName: string;
  /** Substitui a exportacao feita no navegador (ex.: exportacao pelo servidor, com conferencia de papel). */
  onExportCsv?: () => void;
  /** Esconde o botao de exportar (ex.: lista com dado pessoal que o papel nao pode exportar). */
  hideExportCsv?: boolean;
  toast: CrudToast | null;
  onDismissToast: () => void;
  pageSize?: number;
  formContent: React.ReactNode;
}

function escapeCsvCell(val: string | number): string {
  const raw = String(val ?? '');
  // Guard against spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",;\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function CrudTwoTabShell<T extends { id: string }>({
  breadcrumb,
  title,
  entitySingular,
  entityIcon,
  subtitleSummary,
  rows,
  totalCount,
  columns,
  searchPlaceholder,
  searchValue,
  onSearchChange,
  filters = [],
  activeTab,
  onTabChange,
  isEditing,
  editingBadge,
  editingTitle,
  editingSubtitle,
  onCreateNew,
  onEditRow,
  onDeleteRow,
  renderRowActions,
  extraHeaderActions,
  hideSaveActions = false,
  saving = false,
  onCancelForm,
  onSaveForm,
  exportFileName,
  onExportCsv,
  hideExportCsv = false,
  toast,
  onDismissToast,
  pageSize = 6,
  formContent,
}: CrudTwoTabShellProps<T>) {
  // Sort state: 1st click asc -> 2nd desc -> 3rd clear
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>(null);

  // Column resize widths initialized from column config
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    columns.forEach((c) => {
      map[c.key] = c.width;
    });
    return map;
  });
  const [resizingKey, setResizingKey] = useState<string | null>(null);
  const dragRef = useRef<{
    key: string;
    startX: number;
    startWidth: number;
    minWidth: number;
  } | null>(null);

  // Pagination & inline safe delete confirmation
  const [page, setPage] = useState(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Sync column widths if columns definition changes
  useEffect(() => {
    setColWidths((prev) => {
      const next = { ...prev };
      columns.forEach((c) => {
        if (next[c.key] === undefined) next[c.key] = c.width;
      });
      return next;
    });
  }, [columns]);

  // Pointer drag listeners for column resizing
  useEffect(() => {
    if (!resizingKey) return;
    const handleMouseMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const delta = e.clientX - drag.startX;
      const nextWidth = Math.max(drag.minWidth, Math.min(540, drag.startWidth + delta));
      setColWidths((prev) => ({ ...prev, [drag.key]: nextWidth }));
    };
    const handleMouseUp = () => {
      dragRef.current = null;
      setResizingKey(null);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [resizingKey]);

  const handleSortClick = (col: CrudColumn<T>) => {
    if (col.sortable === false) return;
    if (sortKey !== col.key) {
      setSortKey(col.key);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey(null);
      setSortDir(null);
    }
  };

  const startResize = (e: React.MouseEvent, col: CrudColumn<T>) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      key: col.key,
      startX: e.clientX,
      startWidth: colWidths[col.key] ?? col.width,
      minWidth: col.minWidth ?? 78,
    };
    setResizingKey(col.key);
  };

  const sortedRows = useMemo(() => {
    if (!sortKey || !sortDir) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col || !col.sortValue) return rows;
    const getter = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb), 'pt-BR', { numeric: true })
        : String(vb).localeCompare(String(va), 'pt-BR', { numeric: true });
    });
  }, [rows, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [searchValue, rows.length]);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const handleExportCsv = () => {
    const headers = columns.map((c) => escapeCsvCell(c.header)).join(';');
    const body = sortedRows
      .map((row) =>
        columns
          .map((c) => {
            const val = c.exportValue
              ? c.exportValue(row)
              : c.sortValue
              ? c.sortValue(row)
              : '';
            return escapeCsvCell(val);
          })
          .join(';')
      )
      .join('\n');
    const bom = '\uFEFF';
    const blob = new Blob([bom + headers + '\n' + body], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exportFileName}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* A. PageHeader + Attached 2-Tab Navigation Bar (ADUANEXP Pattern) */}
      <header className="relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 shadow-[0_18px_42px_-24px_rgba(1,1,1,0.88)]">
        <div className="absolute inset-0 softham-dot-matrix opacity-60 pointer-events-none" />
        <PetrolAtmosphere
          variant="hero"
          className="absolute inset-y-0 right-0 w-full lg:w-3/4 opacity-85"
        />
        <ReticleMark className="absolute top-3.5 right-4 hidden sm:block" />

        {/* Header Top Content */}
        <div className="relative z-10 px-5 pt-5 pb-4 sm:px-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="font-data text-[10px] font-bold uppercase tracking-[0.12em] text-[#68ACBF]">
              {breadcrumb}
            </p>
            <h1 className="mt-1 text-[24px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#FDFEFF] leading-tight">
              {title}
            </h1>
            <p className="mt-1.5 text-xs text-[#9CB9C1] flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>SoftHam Frotas 360</span>
              <span aria-hidden="true">•</span>
              <span className="font-data text-[#FDFEFF]/90">{subtitleSummary}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {extraHeaderActions}
            {!hideExportCsv && (
              <button
                type="button"
                onClick={onExportCsv ?? handleExportCsv}
                className="h-9 px-3.5 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#68ACBF]" aria-hidden="true" />
                Exportar CSV
              </button>
            )}

            <button
              type="button"
              onClick={onCreateNew}
              className="h-9 px-4 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] hover:border-[#68ACBF] hover:shadow-[0_0_18px_rgba(104,172,191,0.34)] text-[#FDFEFF] border border-[#047C94] inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.985]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Novo {entitySingular}
            </button>
          </div>
        </div>

        {/* Attached 2-Tab Bar pinned at the bottom of PageHeader */}
        <div
          role="tablist"
          aria-label={`Abas do módulo ${title}`}
          className="relative z-10 px-5 sm:px-6 border-t border-[#9CB9C1]/15 bg-[#0C1114]/75 backdrop-blur-md flex items-center gap-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'list'}
            onClick={() => onTabChange('list')}
            className={`relative py-3 text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'list'
                ? 'text-[#FDFEFF]'
                : 'text-[#78959D] hover:text-[#9CB9C1]'
            }`}
          >
            <List
              className={`w-3.5 h-3.5 ${
                activeTab === 'list' ? 'text-[#68ACBF]' : 'text-[#78959D]'
              }`}
              aria-hidden="true"
            />
            <span>Listagem</span>
            <span className="font-data text-[10px] px-1.5 py-0.5 rounded bg-[#11191E] text-[#9CB9C1] border border-[#9CB9C1]/18">
              {totalCount}
            </span>
            {activeTab === 'list' && (
              <motion.span
                layoutId={`crud-tab-underline-${exportFileName}`}
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#68ACBF] shadow-[0_0_10px_rgba(104,172,191,0.75)]"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'form'}
            onClick={() => onTabChange('form')}
            className={`relative py-3 text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'form'
                ? 'text-[#FDFEFF]'
                : 'text-[#78959D] hover:text-[#9CB9C1]'
            }`}
          >
            <Pencil
              className={`w-3.5 h-3.5 ${
                activeTab === 'form' ? 'text-[#68ACBF]' : 'text-[#78959D]'
              }`}
              aria-hidden="true"
            />
            <span>Edição / Cadastro</span>
            {editingBadge && (
              <span
                className={`font-data text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                  isEditing
                    ? 'bg-[#047C94]/25 text-[#68ACBF] border-[#68ACBF]/40'
                    : 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/35'
                }`}
              >
                {editingBadge}
              </span>
            )}
            {activeTab === 'form' && (
              <motion.span
                layoutId={`crud-tab-underline-${exportFileName}`}
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#68ACBF] shadow-[0_0_10px_rgba(104,172,191,0.75)]"
              />
            )}
          </button>
        </div>
      </header>

      {/* Inline Toast Confirmation Banner */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={`rounded-xl glass-surface px-4 py-3 flex items-center justify-between gap-3 border ${
              toast.tone === 'regular'
                ? 'border-[var(--status-regular-border)]'
                : toast.tone === 'warning'
                ? 'border-[var(--status-warning-border)]'
                : 'border-[var(--status-critical-border)]'
            }`}
          >
            <div className="flex items-center gap-2.5 text-xs">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  toast.tone === 'regular'
                    ? 'text-[var(--status-regular)]'
                    : toast.tone === 'warning'
                    ? 'text-[var(--status-warning)]'
                    : 'text-[var(--status-critical)]'
                }`}
                aria-hidden="true"
              />
              <span className="font-medium text-[var(--text-primary)]">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={onDismissToast}
              aria-label="Fechar notificação"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tab Body */}
      <AnimatePresence mode="wait">
        {activeTab === 'list' ? (
          <motion.div
            key="crud-tab-list"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col gap-3.5"
          >
            {/* B. Horizontal Filter Toolbar */}
            <div className="rounded-[14px] glass-surface p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchValue}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="w-full h-9 pl-9 pr-3 rounded-[9px] text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25"
                  />
                </div>

                {filters.map((flt) => (
                  <div key={flt.id} className="flex items-center gap-1.5">
                    <label
                      htmlFor={`crud-filter-${flt.id}`}
                      className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] hidden sm:inline"
                    >
                      {flt.label}:
                    </label>
                    <select
                      id={`crud-filter-${flt.id}`}
                      value={flt.value}
                      onChange={(e) => flt.onChange(e.target.value)}
                      className="h-9 px-2.5 rounded-[9px] text-xs font-medium bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] cursor-pointer"
                    >
                      {flt.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="font-data text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                Mostrando{' '}
                <strong className="text-[var(--text-primary)]">{sortedRows.length}</strong> de{' '}
                <strong className="text-[var(--text-primary)]">{totalCount}</strong> registros
              </div>
            </div>

            {/* Professional Resizable + Sortable Data Grid */}
            <div className="rounded-[14px] glass-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table
                  className="w-full border-collapse text-left"
                  style={{ tableLayout: 'fixed', minWidth: '880px' }}
                >
                  <colgroup>
                    {columns.map((col) => (
                      <col key={col.key} style={{ width: `${colWidths[col.key] ?? col.width}px` }} />
                    ))}
                    <col style={{ width: '118px' }} />
                  </colgroup>

                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/65">
                      {columns.map((col) => {
                        const isSorted = sortKey === col.key && sortDir !== null;
                        const canSort = col.sortable !== false && Boolean(col.sortValue);

                        return (
                          <th
                            key={col.key}
                            scope="col"
                            className={`relative select-none py-3 px-3.5 font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] ${
                              col.align === 'right'
                                ? 'text-right'
                                : col.align === 'center'
                                ? 'text-center'
                                : 'text-left'
                            }`}
                          >
                            {canSort ? (
                              <button
                                type="button"
                                onClick={() => handleSortClick(col)}
                                className={`inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors cursor-pointer max-w-full ${
                                  col.align === 'right' ? 'flex-row-reverse' : ''
                                } ${isSorted ? 'text-[#047C94] dark:text-[#68ACBF]' : ''}`}
                              >
                                <span className="truncate">{col.header}</span>
                                <span
                                  aria-hidden="true"
                                  className={`text-[9px] shrink-0 ${
                                    isSorted
                                      ? 'text-[#047C94] dark:text-[#68ACBF]'
                                      : 'opacity-30'
                                  }`}
                                >
                                  {isSorted ? (sortDir === 'asc' ? '▲' : '▼') : '▲'}
                                </span>
                              </button>
                            ) : (
                              <span className="truncate block">{col.header}</span>
                            )}

                            {/* Invisible col-resize handle illuminating in #68ACBF on hover */}
                            <span
                              role="separator"
                              aria-orientation="vertical"
                              aria-label={`Redimensionar coluna ${col.header}`}
                              onMouseDown={(e) => startResize(e, col)}
                              className={`absolute top-1 bottom-1 right-0 w-2 cursor-col-resize flex items-center justify-center group/resizer ${
                                resizingKey === col.key ? 'z-20' : ''
                              }`}
                            >
                              <span
                                className={`w-[2px] h-4 rounded-full transition-colors ${
                                  resizingKey === col.key
                                    ? 'bg-[#68ACBF] h-6'
                                    : 'bg-transparent group-hover/resizer:bg-[#68ACBF]'
                                }`}
                              />
                            </span>
                          </th>
                        );
                      })}

                      {/* Sticky Right Actions Column Header */}
                      <th
                        scope="col"
                        className="sticky right-0 z-10 py-3 px-3.5 text-right font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] bg-[var(--bg-surface-elevated)] border-l border-[var(--border-subtle)]"
                      >
                        Ações
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {paginatedRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={columns.length + 1}
                          className="py-12 px-6 text-center text-[var(--text-muted)]"
                        >
                          <p className="text-sm font-medium text-[var(--text-primary)]">
                            Nenhum registro encontrado
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            Ajuste os filtros de busca ou clique em{' '}
                            <button
                              type="button"
                              onClick={onCreateNew}
                              className="text-[#047C94] dark:text-[#68ACBF] font-bold hover:underline cursor-pointer"
                            >
                              + Novo {entitySingular}
                            </button>{' '}
                            para incluir um cadastro.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      paginatedRows.map((row) => {
                        const isConfirming = confirmDeleteId === row.id;
                        return (
                          <tr
                            key={row.id}
                            className="group hover:bg-[var(--bg-surface-hover)]/75 transition-colors"
                          >
                            {columns.map((col) => (
                              <td
                                key={col.key}
                                className={`py-3 px-3.5 align-middle overflow-hidden ${
                                  col.align === 'right'
                                    ? 'text-right'
                                    : col.align === 'center'
                                    ? 'text-center'
                                    : 'text-left'
                                }`}
                              >
                                {col.render(row)}
                              </td>
                            ))}

                            {/* Sticky Right Row Actions */}
                            <td className="sticky right-0 z-10 py-2.5 px-3 text-right align-middle bg-[var(--bg-surface)] group-hover:bg-[var(--bg-surface-hover)] border-l border-[var(--border-subtle)] transition-colors">
                              {isConfirming ? (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    title="Confirmar exclusão"
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      onDeleteRow(row);
                                    }}
                                    className="h-7 px-2 rounded-md bg-[#EF4444] text-[#FDFEFF] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#DC2626]"
                                  >
                                    <Check className="w-3 h-3" />
                                    Sim
                                  </button>
                                  <button
                                    type="button"
                                    title="Cancelar exclusão"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="h-7 w-7 rounded-md bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {renderRowActions?.(row)}
                                  <button
                                    type="button"
                                    title={`Editar ${entitySingular}`}
                                    aria-label={`Editar ${entitySingular}`}
                                    onClick={() => onEditRow(row)}
                                    className="h-8 w-8 rounded-lg bg-[var(--bg-surface-elevated)] hover:bg-[#047C94] text-[var(--text-secondary)] hover:text-[#FDFEFF] border border-[var(--border-subtle)] hover:border-[#68ACBF]/60 inline-flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {onDeleteRow && (
                                    <button
                                      type="button"
                                      title={`Excluir ${entitySingular}`}
                                      aria-label={`Excluir ${entitySingular}`}
                                      onClick={() => setConfirmDeleteId(row.id)}
                                      className="h-8 w-8 rounded-lg bg-[var(--bg-surface-elevated)] hover:bg-[#EF4444]/15 text-[var(--text-muted)] hover:text-[var(--status-critical)] border border-[var(--border-subtle)] hover:border-[var(--status-critical-border)] inline-flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Grid Footer: Range + Compact Pagination */}
              <div className="px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="font-data text-[11px] text-[var(--text-muted)]">
                  Página <strong className="text-[var(--text-primary)]">{safePage}</strong> de{' '}
                  <strong className="text-[var(--text-primary)]">{totalPages}</strong> ·{' '}
                  {sortedRows.length} {sortedRows.length === 1 ? 'registro' : 'registros'} · arraste as bordas dos cabeçalhos para redimensionar
                </p>

                <nav aria-label="Paginação" className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Página anterior"
                    className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setPage(pageNum)}
                      aria-current={pageNum === safePage ? 'page' : undefined}
                      className={`h-8 min-w-[32px] px-2 rounded-lg font-data text-xs font-bold border transition-colors cursor-pointer ${
                        pageNum === safePage
                          ? 'bg-[#047C94] text-[#FDFEFF] border-[#68ACBF]/50'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {pageNum}
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Próxima página"
                    className="h-8 w-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </nav>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.form
            key="crud-tab-form"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={(e) => {
              e.preventDefault();
              onSaveForm('save');
            }}
            className="flex flex-col gap-4"
          >
            {/* C. Context Edit Bar (#11191E Dark / #E8F0F2 Light) */}
            <div className="rounded-[14px] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] px-[18px] py-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#033744] border border-[#68ACBF]/35 text-[#68ACBF] flex items-center justify-center shrink-0">
                  {entityIcon}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                    {editingTitle}
                  </h2>
                  <p className="font-data text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                    {editingSubtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onCancelForm}
                  className="h-9 px-3.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] border border-[var(--border-subtle)] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {hideSaveActions ? 'Voltar à Listagem' : 'Cancelar'}
                </button>
                {!hideSaveActions && !isEditing && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => onSaveForm('save-and-new')}
                    className="h-9 px-3.5 rounded-lg text-xs font-bold bg-[#033744] hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    Salvar e Novo
                  </button>
                )}
                {!hideSaveActions && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-9 px-4 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] hover:border-[#68ACBF] hover:shadow-[0_0_16px_rgba(104,172,191,0.3)] text-[#FDFEFF] border border-[#047C94] inline-flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    {saving ? 'Salvando...' : `Salvar ${entitySingular}`}
                  </button>
                )}
              </div>
            </div>

            {/* Sectioned Cards Grid (.fsec — 2 columns desktop, 1 column mobile, gap 14px) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">{formContent}</div>

            {/* Footer Action Bar */}
            <div className="rounded-[14px] glass-surface px-[18px] py-3.5 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCancelForm}
                className="h-9 px-4 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] transition-colors whitespace-nowrap cursor-pointer"
              >
                {hideSaveActions ? 'Voltar à Listagem' : 'Cancelar'}
              </button>
              {!hideSaveActions && !isEditing && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => onSaveForm('save-and-new')}
                  className="h-9 px-4 rounded-lg text-xs font-bold bg-[#033744] hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  Salvar e Novo
                </button>
              )}
              {!hideSaveActions && (
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-5 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] hover:border-[#68ACBF] hover:shadow-[0_0_16px_rgba(104,172,191,0.3)] text-[#FDFEFF] border border-[#047C94] inline-flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {saving ? 'Salvando...' : `Salvar ${entitySingular}`}
                </button>
              )}
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
