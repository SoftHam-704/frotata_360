import React from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Send,
} from 'lucide-react';
import { SoftHamEmblem } from './SoftHamBrandMark';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#68ACBF]';

  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-[#047C94] text-[#FDFEFF] hover:bg-[#058CA8] hover:border-[#68ACBF] hover:shadow-[0_0_16px_rgba(104,172,191,0.28)] border border-[#047C94]',
    secondary:
      'bg-[#033744] text-[#FDFEFF] hover:bg-[#184C59] border border-[#184C59]',
    outline:
      'bg-transparent text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[#68ACBF] hover:bg-[#047C94]/10',
    ghost:
      'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] border border-transparent',
    danger:
      'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border border-[var(--status-critical-border)] hover:bg-[#EF4444] hover:text-[#FDFEFF]',
  };

  const sizes: Record<ButtonSize, string> = {
    sm: 'h-9 px-3.5 text-xs',
    md: 'h-10 px-4 text-sm',
    lg: 'h-12 px-5 text-sm font-bold',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export type SemanticTone = 'regular' | 'warning' | 'critical' | 'accent' | 'neutral';

interface StatusBadgeProps {
  tone: SemanticTone;
  label: string;
  showIcon?: boolean;
  className?: string;
}

export function StatusBadge({
  tone,
  label,
  showIcon = true,
  className = '',
}: StatusBadgeProps) {
  const styles: Record<SemanticTone, string> = {
    regular:
      'bg-[var(--status-regular-bg)] text-[var(--status-regular)] border-[var(--status-regular-border)]',
    warning:
      'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]',
    critical:
      'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)]',
    accent:
      'bg-[#047C94]/15 text-[#047C94] dark:text-[#68ACBF] border-[#047C94]/30',
    neutral:
      'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  };

  const icons: Record<SemanticTone, React.ReactNode> = {
    regular: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    warning: <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    critical: <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    accent: <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
    neutral: <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border whitespace-nowrap shrink-0 ${styles[tone]} ${className}`}
    >
      {showIcon && icons[tone]}
      <span>{label}</span>
    </span>
  );
}

interface MercosulPlateProps {
  plate: string;
  size?: 'sm' | 'md' | 'lg';
}

export function MercosulPlate({ plate, size = 'md' }: MercosulPlateProps) {
  const sizes = {
    sm: { wrapper: 'w-[86px] rounded-[5px]', band: 'h-[9px] text-[6px]', text: 'text-xs py-0.5 tracking-[0.08em]' },
    md: { wrapper: 'w-[104px] rounded-[6px]', band: 'h-[11px] text-[7px]', text: 'text-sm py-0.5 tracking-[0.1em]' },
    lg: { wrapper: 'w-[138px] rounded-[7px]', band: 'h-[14px] text-[8px]', text: 'text-lg py-1 tracking-[0.12em]' },
  }[size];

  return (
    <div
      className={`inline-flex flex-col overflow-hidden border border-[#033744]/40 dark:border-[#9CB9C1]/35 bg-[#FDFEFF] text-[#0C1114] shrink-0 select-all ${sizes.wrapper}`}
      aria-label={`Placa Mercosul ${plate}`}
    >
      <div
        className={`flex items-center justify-between px-1.5 bg-[#003399] text-[#FDFEFF] font-bold leading-none ${sizes.band}`}
      >
        <span className="opacity-85">BR</span>
        <span>BRASIL</span>
        <span className="w-1.5 h-1 rounded-[1px] bg-[#10B981]" aria-hidden="true" />
      </div>
      <div className={`font-data font-bold text-center leading-tight ${sizes.text}`}>
        {plate}
      </div>
    </div>
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftIcon?: React.ReactNode;
}

export function Input({
  label,
  hint,
  error,
  leftIcon,
  className = '',
  id,
  ...props
}: InputProps) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="flex flex-col gap-1.5 w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-medium text-[var(--text-secondary)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="absolute left-3 text-[var(--text-muted)] pointer-events-none flex items-center">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          className={`w-full h-10 rounded-lg bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border transition-colors duration-150 ${
            leftIcon ? 'pl-9 pr-3.5' : 'px-3.5'
          } ${
            error
              ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)]'
              : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[#047C94]'
          } focus:outline-none focus:ring-2 focus:ring-[#047C94]/25 ${className}`}
          {...props}
        />
      </div>
      {error ? (
        <p className="text-xs text-[var(--status-critical)]">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

interface KpiCardProps {
  title: string;
  value: string;
  subtitle: string;
  detailLine?: string;
  accentTone?: 'regular' | 'warning' | 'critical' | 'accent';
  rightVisual?: React.ReactNode;
  index?: number;
}

export function KpiCard({
  title,
  value,
  subtitle,
  detailLine,
  accentTone = 'accent',
  rightVisual,
  index = 0,
}: KpiCardProps) {
  const toneText = {
    regular: 'text-[var(--status-regular)]',
    warning: 'text-[var(--status-warning)]',
    critical: 'text-[var(--status-critical)]',
    accent: 'text-[#047C94] dark:text-[#68ACBF]',
  }[accentTone];

  const glowBorder = {
    regular: 'hover:border-[var(--status-regular-border)]',
    warning: 'hover:border-[var(--status-warning-border)]',
    critical: 'hover:border-[var(--status-critical-border)]',
    accent: 'hover:border-[#68ACBF]/50',
  }[accentTone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.32,
        delay: index * 0.055,
        ease: [0.16, 1, 0.3, 1],
      }}
      whileHover={{ y: -2, transition: { duration: 0.16, ease: 'easeOut' } }}
      className={`rounded-xl glass-surface glass-kpi-sheen p-5 flex flex-col justify-between gap-3 transition-colors duration-150 ${glowBorder}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--text-muted)]">{title}</p>
          <p className="mt-2 font-data text-2xl xl:text-[26px] font-bold tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
            {value}
          </p>
        </div>
        {rightVisual}
      </div>

      <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-1">
        <p className={`text-xs font-medium leading-snug ${toneText}`}>{subtitle}</p>
        {detailLine && (
          <p className="text-[11px] text-[var(--text-muted)] font-data leading-snug">
            {detailLine}
          </p>
        )}
      </div>
    </motion.div>
  );
}

export function SoftHamLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 group">
      <img
        src="/frotas360-icon.png"
        alt="Frotas 360"
        className="w-9 h-9 rounded-[9px] shrink-0 shadow-[0_6px_18px_-6px_rgba(0,216,255,0.45)] transition-transform duration-200 group-hover:scale-[1.04]"
      />
      {!compact && (
        <>
          <span
            className="h-6 w-px bg-gradient-to-b from-transparent via-[#00D8FF]/70 to-transparent"
            aria-hidden="true"
          />
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-medium tracking-[0.06em] text-[var(--text-secondary)]">
              SoftHam
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-[17px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                Frotas
              </span>
              <span className="text-[17px] font-bold tracking-[-0.03em] text-[#047C94] dark:text-[#00D4FF]">
                360
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
