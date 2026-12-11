import React, { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import type { TowerBlockBase } from '../../lib/apiClient';
import { describeTowerPeriod } from './towerModel';

// ============================================================================
// "?" obrigatório em todo card numérico: Fonte, Fórmula, Período, Registros sem dado.
// Mesmo padrão do BlockInfoPopover da garagem; só muda a descrição do período
// (a Torre usa dia civil de São Paulo, 'AAAA-MM-DD', que não pode passar por Date).
// ============================================================================

interface TowerInfoPopoverProps {
  title: string;
  block: Pick<TowerBlockBase, 'fonte' | 'formula' | 'periodo'> & { semDado?: number };
  darkSurface?: boolean;
  align?: 'left' | 'right';
}

export function TowerInfoPopover({
  title,
  block,
  darkSurface = false,
  align = 'right',
}: TowerInfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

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
            ? 'text-[#78959D] hover:text-[#68ACBF] hover:bg-[#11191E]'
            : 'text-[var(--text-muted)] hover:text-[#047C94] dark:hover:text-[#68ACBF] hover:bg-[var(--bg-surface-elevated)]'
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
              <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[#047C94] dark:text-[#68ACBF]">
                Transparência do indicador
              </p>
              <p className="text-xs font-bold text-[var(--text-primary)] mt-0.5">{title}</p>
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
                {describeTowerPeriod(block.periodo)}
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
// Estado vazio honesto (no lugar de número de enfeite)
// ============================================================================

interface TowerEmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
  compact?: boolean;
  darkSurface?: boolean;
}

export function TowerEmptyState({
  icon,
  title,
  description,
  children,
  compact = false,
  darkSurface = false,
}: TowerEmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center text-center gap-2 rounded-xl border border-dashed ${
        compact ? 'p-4' : 'p-8'
      } ${
        darkSurface
          ? 'border-[#9CB9C1]/30 bg-[#11191E]/70'
          : 'border-[var(--border-strong)] bg-[var(--bg-surface-elevated)]/45'
      }`}
    >
      <span className={darkSurface ? 'text-[#68ACBF]' : 'text-[var(--text-muted)]'}>{icon}</span>
      <p
        className={`text-sm font-medium ${
          darkSurface ? 'text-[#FDFEFF]' : 'text-[var(--text-primary)]'
        }`}
      >
        {title}
      </p>
      <p
        className={`text-xs max-w-sm leading-relaxed ${
          darkSurface ? 'text-[#9CB9C1]' : 'text-[var(--text-muted)]'
        }`}
      >
        {description}
      </p>
      {children}
    </div>
  );
}

/** Legenda de registros fora da conta por falta de dado (visível, nunca somada como zero). */
export function SemDadoCaption({
  count,
  label,
  darkSurface = false,
}: {
  count: number;
  label: string;
  darkSurface?: boolean;
}) {
  if (!count || count <= 0) return null;
  return (
    <p
      className={`font-data text-[11px] ${
        darkSurface ? 'text-[#F59E0B]' : 'text-[var(--status-warning)]'
      }`}
    >
      {count} {label}
    </p>
  );
}
