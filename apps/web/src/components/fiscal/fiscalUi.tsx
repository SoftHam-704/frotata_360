import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { FiscalTone } from './fiscalFormat';

export const FIELD_CLASS =
  'h-9 w-full min-w-0 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 text-xs text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#68ACBF]';

export function Panel({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl glass-surface border border-[var(--border-subtle)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{title}</h2>
          {description && (
            <p className="mt-1 text-xs text-[var(--text-muted)] break-words">{description}</p>
          )}
        </div>
        {actions}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

const TONE_STYLE: Record<FiscalTone, React.CSSProperties> = {
  regular: {
    color: 'var(--status-regular)',
    background: 'var(--status-regular-bg)',
    borderColor: 'var(--status-regular-border)',
  },
  warning: {
    color: 'var(--status-warning)',
    background: 'var(--status-warning-bg)',
    borderColor: 'var(--status-warning-border)',
  },
  critical: {
    color: 'var(--status-critical)',
    background: 'var(--status-critical-bg)',
    borderColor: 'var(--status-critical-border)',
  },
  neutral: {
    color: 'var(--text-secondary)',
    background: 'var(--bg-surface-elevated)',
    borderColor: 'var(--border-subtle)',
  },
};

export function Pill({ tone, children }: { tone: FiscalTone; children: React.ReactNode }) {
  return (
    <span
      className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold"
      style={TONE_STYLE[tone]}
    >
      {children}
    </span>
  );
}

/** Aviso em bloco. `error` e `warning` anunciam para leitor de tela; `info` e `success` tambem, de forma educada. */
export function Notice({
  tone,
  children,
}: {
  tone: 'error' | 'warning' | 'info' | 'success';
  children: React.ReactNode;
}) {
  const toneKey: FiscalTone = tone === 'error' ? 'critical' : tone === 'success' ? 'regular' : tone === 'warning' ? 'warning' : 'neutral';
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="flex items-start gap-2 rounded-lg border p-3 text-xs break-words"
      style={TONE_STYLE[toneKey]}
    >
      <Icon className="w-4 h-4 shrink-0 mt-px" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function LoadingBlock({ label = 'Carregando' }: { label?: string }) {
  return (
    <div className="space-y-2 animate-pulse" aria-busy="true" role="status" aria-label={label}>
      <div className="h-8 w-2/3 rounded bg-[var(--border-subtle)]" />
      <div className="h-3 w-full rounded bg-[var(--border-subtle)]" />
      <div className="h-3 w-4/5 rounded bg-[var(--border-subtle)]" />
    </div>
  );
}

export function EmptyBlock({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-muted)]">
      {children}
    </p>
  );
}

/** Container com rolagem horizontal propria: a pagina nunca rola de lado. */
export function TableScroll({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div
      className="max-w-full overflow-x-auto rounded-lg border border-[var(--border-subtle)]"
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      {children}
    </div>
  );
}

export const TH_CLASS =
  'px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)] whitespace-nowrap bg-[var(--bg-surface-elevated)]';
export const TD_CLASS = 'px-3 py-2 align-top text-xs text-[var(--text-primary)] border-t border-[var(--border-subtle)]';

/** Dialogo modal simples: foco no primeiro campo, Esc fecha, foco volta ao botao que abriu. */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  React.useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl"
      >
        <h2 id={titleId} className="text-base font-bold text-[var(--text-primary)]">
          {title}
        </h2>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}
