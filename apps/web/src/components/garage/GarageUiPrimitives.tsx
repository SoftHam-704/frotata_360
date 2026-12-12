import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DATE_SOURCE_CHIP_META,
  describeBlockPeriod,
  formatDateSP,
  type StatusTone,
} from './format';
import type { PanelBlockBase } from './types';

// ============================================================================
// Placa Mercosul (faixa petrol/ciano da marca + texto mono)
// ============================================================================

interface GarageMercosulPlateProps {
  plate: string | null | undefined;
  size?: 'xs' | 'sm' | 'md';
}

export function GarageMercosulPlate({
  plate,
  size = 'sm',
}: GarageMercosulPlateProps) {
  if (!plate) {
    return (
      <span className="font-data text-xs text-[var(--text-muted)]" aria-label="Sem placa">
        —
      </span>
    );
  }

  const sizeMap = {
    xs: {
      box: 'w-[76px] rounded-[5px]',
      band: 'h-[8px] px-1 text-[5.5px]',
      code: 'text-[11px] py-[2px] tracking-[0.08em]',
    },
    sm: {
      box: 'w-[86px] rounded-[5px]',
      band: 'h-[9px] px-1.5 text-[6px]',
      code: 'text-xs py-0.5 tracking-[0.08em]',
    },
    md: {
      box: 'w-[102px] rounded-[6px]',
      band: 'h-[11px] px-1.5 text-[7px]',
      code: 'text-sm py-0.5 tracking-[0.1em]',
    },
  }[size];

  const normalized = plate.trim().toUpperCase();

  return (
    <span
      className={`inline-flex flex-col overflow-hidden border border-[var(--brand-deep-petrol)]/40 dark:border-[var(--mist-soft-ice)]/35 bg-[var(--brand-pure-white)] text-[var(--brand-obsidian-surface)] shrink-0 select-all ${sizeMap.box}`}
      aria-label={`Placa Mercosul ${normalized}`}
    >
      <span
        className={`flex items-center justify-between bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] font-bold leading-none ${sizeMap.band}`}
      >
        <span className="text-[var(--brand-luminous-cyan)]">BR</span>
        <span>BRASIL</span>
        <span
          className="w-1.5 h-1 rounded-[1px] bg-[var(--status-regular)]"
          aria-hidden="true"
        />
      </span>
      <span
        className={`font-data font-bold text-center leading-tight whitespace-nowrap ${sizeMap.code}`}
      >
        {normalized}
      </span>
    </span>
  );
}

// ============================================================================
// Pill de Estado Semântico (somente tokens --status-*)
// ============================================================================

interface StatusTonePillProps {
  label: string;
  tone: StatusTone;
  className?: string;
}

export function StatusTonePill({
  label,
  tone,
  className = '',
}: StatusTonePillProps) {
  const toneClasses: Record<StatusTone, string> = {
    regular:
      'text-[var(--status-regular)] bg-[var(--status-regular-bg)] border-[var(--status-regular-border)]',
    warning:
      'text-[var(--status-warning)] bg-[var(--status-warning-bg)] border-[var(--status-warning-border)]',
    critical:
      'text-[var(--status-critical)] bg-[var(--status-critical-bg)] border-[var(--status-critical-border)]',
    neutral:
      'text-[var(--text-secondary)] bg-[var(--bg-surface-elevated)] border-[var(--border-subtle)]',
  };

  const Icon =
    tone === 'regular'
      ? CheckCircle2
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'critical'
          ? AlertCircle
          : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium whitespace-nowrap ${toneClasses[tone]} ${className}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

// ============================================================================
// Data + Chip de Origem (INFORMADA | DERIVADA | NOTA_FISCAL)
// ============================================================================

interface DateWithSourceProps {
  iso: string | null | undefined;
  source: string | null | undefined;
  compact?: boolean;
  darkSurface?: boolean;
}

export function DateWithSource({
  iso,
  source,
  compact = false,
  darkSurface = false,
}: DateWithSourceProps) {
  const formatted = formatDateSP(iso);
  if (formatted === '—') {
    return (
      <span
        className={`font-data text-xs ${
          darkSurface ? 'text-[var(--mist-slate)]' : 'text-[var(--text-muted)]'
        }`}
      >
        —
      </span>
    );
  }

  const chipMeta = source ? DATE_SOURCE_CHIP_META[source] : null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 flex-wrap ${
        compact ? 'leading-tight' : ''
      }`}
    >
      <span
        className={`font-data text-xs whitespace-nowrap ${
          darkSurface ? 'text-[var(--brand-pure-white)]' : 'text-[var(--text-primary)]'
        }`}
      >
        {formatted}
      </span>
      {chipMeta && (
        <span
          title={chipMeta.full}
          className={`font-data px-1.5 py-0.5 rounded text-[10px] leading-none border whitespace-nowrap ${
            darkSurface
              ? 'border-[var(--mist-soft-ice)]/25 bg-[#11191E] text-[var(--mist-soft-ice)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]'
          }`}
        >
          {chipMeta.short}
        </span>
      )}
    </span>
  );
}

// ============================================================================
// Popover "?" obrigatório em todo card (Fonte, Fórmula, Período, Sem dado)
// ============================================================================

interface BlockInfoPopoverProps {
  title: string;
  /** semDado é opcional: a lista de veículos não tem contagem de registros fora. */
  block: (Pick<PanelBlockBase, 'fonte' | 'formula' | 'periodo'> & { semDado?: number }) | null | undefined;
  generatedAt?: string;
  darkSurface?: boolean;
  align?: 'left' | 'right';
}

export function BlockInfoPopover({
  title,
  block,
  generatedAt,
  darkSurface = false,
  align = 'right',
}: BlockInfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Sem bloco (carregando ou erro) não há fonte/fórmula para mostrar.
  if (!block) return null;

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Ver fonte e fórmula de ${title}`}
        title="Fonte, fórmula e período"
        className={`min-w-[36px] min-h-[36px] -m-1.5 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
          darkSurface
            ? 'text-[var(--mist-slate)] hover:text-[var(--brand-luminous-cyan)] hover:bg-[#11191E]'
            : 'text-[var(--text-muted)] hover:text-[var(--brand-cyan-teal)] dark:hover:text-[var(--brand-luminous-cyan)] hover:bg-[var(--bg-surface-elevated)]'
        }`}
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`Detalhes técnicos de ${title}`}
          className={`absolute top-full mt-2 z-40 w-[290px] max-w-[calc(100vw-2rem)] rounded-xl p-3.5 border shadow-2xl text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          } bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)]`}
        >
          <div className="flex items-start justify-between gap-2 pb-2 mb-2.5 border-b border-[var(--border-subtle)]">
            <div>
              <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
                Transparência do indicador
              </p>
              <p className="text-xs font-bold text-[var(--text-primary)] mt-0.5">
                {title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar detalhes"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <dl className="space-y-2 text-xs">
            <div>
              <dt className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Fonte
              </dt>
              <dd className="text-[var(--text-secondary)] mt-0.5 leading-snug break-words">
                {block.fonte}
              </dd>
            </div>

            <div>
              <dt className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Fórmula
              </dt>
              <dd className="text-[var(--text-secondary)] mt-0.5 leading-snug break-words">
                {block.formula}
              </dd>
            </div>

            <div>
              <dt className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Período
              </dt>
              <dd className="font-data text-[11px] text-[var(--text-primary)] mt-0.5">
                {describeBlockPeriod(block.periodo, generatedAt)}
              </dd>
            </div>

            {typeof block.semDado === 'number' && (
              <div className="pt-2 border-t border-[var(--border-subtle)]">
                <dt className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Registros fora por falta de dado
                </dt>
                <dd
                  className={`font-data text-[11px] mt-0.5 ${
                    block.semDado > 0
                      ? 'text-[var(--status-warning)] font-medium'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {block.semDado}
                </dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Estado "Este indicador precisa de configuração da loja"
// ============================================================================

const CONFIG_LABEL: Record<string, string> = {
  stockEntryMilestone: 'marco de entrada no estoque',
  agingBandLimitsDays: 'faixas de idade do estoque',
  capitalParadoLimitDays: 'limite de capital parado (dias no pátio)',
};

interface NeedsConfigStateProps {
  configurar: string[];
  onOpenSettings: () => void;
  /** Somente administrador altera os parâmetros; os demais veem o pedido. */
  canConfigure?: boolean;
  darkSurface?: boolean;
  compact?: boolean;
}

export function NeedsConfigState({
  configurar,
  onOpenSettings,
  canConfigure = true,
  darkSurface = false,
  compact = false,
}: NeedsConfigStateProps) {
  const known = configurar.filter((item) => CONFIG_LABEL[item]);
  const unknown = configurar.filter((item) => !CONFIG_LABEL[item]);
  return (
    <div
      className={`rounded-xl border border-dashed ${
        compact ? 'p-3' : 'p-4'
      } ${
        darkSurface
          ? 'border-[var(--brand-luminous-cyan)]/35 bg-[#11191E]/85 text-[var(--brand-pure-white)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-surface-elevated)]/65 text-[var(--text-primary)]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <SlidersHorizontal
          className={`w-4 h-4 mt-0.5 shrink-0 ${
            darkSurface
              ? 'text-[var(--brand-luminous-cyan)]'
              : 'text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]'
          }`}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-snug">
            Este indicador precisa de configuração da loja
          </p>
          {(known.length > 0 || unknown.length > 0) && (
            <ul
              className={`mt-1.5 space-y-1 text-[11px] leading-snug ${
                darkSurface
                  ? 'text-[var(--mist-soft-ice)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {known.map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <span
                    className="mt-1.5 w-1 h-1 rounded-full bg-[var(--brand-luminous-cyan)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Falta definir: {CONFIG_LABEL[item]}.</span>
                </li>
              ))}
              {unknown.length > 0 && (
                <li className="flex items-start gap-1.5">
                  <span
                    className="mt-1.5 w-1 h-1 rounded-full bg-[var(--brand-luminous-cyan)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Falta um parâmetro que ainda não pode ser configurado nesta versão do sistema.
                  </span>
                </li>
              )}
            </ul>
          )}
          {known.length > 0 &&
            (canConfigure ? (
              <button
                type="button"
                onClick={onOpenSettings}
                className="mt-3 min-h-[40px] px-3.5 rounded-lg bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Configurar agora</span>
              </button>
            ) : (
              <p
                className={`mt-3 text-[11px] ${
                  darkSurface
                    ? 'text-[var(--mist-soft-ice)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Peça a um administrador para configurar.
              </p>
            ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Estados por card: Skeleton e Erro com "Tentar de novo"
// ============================================================================

interface CardSkeletonProps {
  lines?: number;
  darkSurface?: boolean;
  heightClass?: string;
}

export function CardSkeleton({
  lines = 3,
  darkSurface = false,
  heightClass = 'min-h-[164px]',
}: CardSkeletonProps) {
  const barBg = darkSurface
    ? 'bg-[var(--brand-petrol-mid)]/35'
    : 'bg-[var(--bg-surface-elevated)]';

  return (
    <div
      className={`animate-pulse flex flex-col justify-between gap-3 ${heightClass}`}
      aria-busy="true"
      aria-label="Carregando indicador"
    >
      <div className={`h-3 w-28 rounded ${barBg}`} />
      <div className={`h-8 w-44 rounded-lg ${barBg}`} />
      <div className="space-y-2">
        {Array.from({ length: lines }).map((_, idx) => (
          <div
            key={idx}
            className={`h-3 rounded ${barBg} ${
              idx === lines - 1 ? 'w-2/3' : 'w-full'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

interface CardErrorStateProps {
  message: string;
  onRetry: () => void;
  darkSurface?: boolean;
}

export function CardErrorState({
  message,
  onRetry,
  darkSurface = false,
}: CardErrorStateProps) {
  return (
    <div
      role="alert"
      className={`rounded-xl border p-4 flex flex-col items-start gap-2.5 border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] ${
        darkSurface ? 'text-[var(--brand-pure-white)]' : 'text-[var(--text-primary)]'
      }`}
    >
      <div className="flex items-start gap-2">
        <AlertCircle
          className="w-4 h-4 text-[var(--status-critical)] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <p className="text-xs leading-snug break-words">{message}</p>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-[40px] px-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Tentar de novo</span>
      </button>
    </div>
  );
}

// ============================================================================
// Legenda de registros sem dado (regra 6.2)
// ============================================================================

export function MissingDataCaption({
  semDado,
  darkSurface = false,
}: {
  semDado: number;
  darkSurface?: boolean;
}) {
  if (!semDado || semDado <= 0) return null;
  return (
    <p
      className={`font-data text-[11px] mt-1.5 ${
        darkSurface ? 'text-[var(--mist-soft-ice)]' : 'text-[var(--text-muted)]'
      }`}
    >
      {semDado} registro(s) ficaram fora por falta de dado
    </p>
  );
}

// ============================================================================
// Modal acessível do painel (dialog, foco preso, Esc e clique fora fecham, foco volta a quem abriu)
// ============================================================================

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface GarageModalProps {
  title: string;
  /** Linha de apoio sob o título (ex.: período dos indicadores). */
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function GarageModal({ title, subtitle, onClose, children }: GarageModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const titleId = useId();
  const dialogRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null
      );
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (!dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6 bg-[var(--brand-obsidian-frame)]/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        {...(prefersReducedMotion
          ? {}
          : {
              initial: { opacity: 0, y: 12 },
              animate: { opacity: 1, y: 0 },
              transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
            })}
        className="w-full max-w-[1100px] max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl min-w-0 outline-none"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold text-[var(--text-primary)] leading-snug">
              {title}
            </h2>
            {subtitle && (
              <p className="font-data text-[11px] text-[var(--text-muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-w-[40px] min-h-[40px] -mt-1 -mr-2 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 flex flex-col gap-4">
          {children}
        </div>
      </motion.section>
    </div>,
    document.body,
  );
}
