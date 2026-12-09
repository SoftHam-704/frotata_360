import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  ShieldAlert,
} from 'lucide-react';

export type StatusPillTone =
  | 'regular'
  | 'warning'
  | 'critical'
  | 'accent'
  | 'neutral';

interface StatusPillProps {
  tone: StatusPillTone;
  label: string;
  showIcon?: boolean;
  className?: string;
}

export function StatusPill({
  tone,
  label,
  showIcon = true,
  className = '',
}: StatusPillProps) {
  const styles: Record<StatusPillTone, string> = {
    regular:
      'bg-[var(--status-regular-bg)] text-[var(--status-regular)] border-[var(--status-regular-border)]',
    warning:
      'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]',
    critical:
      'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)]',
    accent:
      'bg-[#047C94]/15 text-[#047C94] dark:text-[#68ACBF] border-[#047C94]/35',
    neutral:
      'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  };

  const icons: Record<StatusPillTone, React.ReactNode> = {
    regular: <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />,
    warning: <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />,
    critical: <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />,
    accent: <Info className="w-3 h-3 shrink-0" aria-hidden="true" />,
    neutral: <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap shrink-0 ${styles[tone]} ${className}`}
    >
      {showIcon && icons[tone]}
      <span>{label}</span>
    </span>
  );
}
