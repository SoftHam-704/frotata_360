import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/* ============================================================================
 * Input Masking Helpers (Brazilian Fleet & Compliance Formats)
 * ============================================================================ */

export function maskMercosulPlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
}

export function maskRenavam(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 11);
}

export function maskCpf(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function maskCpfPrivacy(cpf: string): string {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length < 11) return cpf;
  return `***.***.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function maskCnpj(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  }
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function maskWhatsapp(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/* ============================================================================
 * .fsec — Section Card Component for CRUD Tab 2
 * ============================================================================ */

interface CrudFormSectionProps {
  title: string;
  icon: React.ReactNode;
  fullWidth?: boolean;
  rightBadge?: React.ReactNode;
  children: React.ReactNode;
}

export function CrudFormSection({
  title,
  icon,
  fullWidth = false,
  rightBadge,
  children,
}: CrudFormSectionProps) {
  return (
    <section
      className={`rounded-[14px] glass-surface p-5 flex flex-col gap-4 ${
        fullWidth ? 'lg:col-span-2' : ''
      }`}
    >
      <header className="pb-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#047C94] dark:text-[#68ACBF]">
          <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
            {icon}
          </span>
          <h3 className="font-data text-[10px] font-bold uppercase tracking-[0.08em]">
            {title}
          </h3>
        </div>
        {rightBadge}
      </header>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">{children}</div>
    </section>
  );
}

/* ============================================================================
 * Form Field Primitives (Mono Uppercase 10px Labels + #070B0D / #F4F7FA Inputs)
 * ============================================================================ */

interface CrudFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  span?: 1 | 2;
  children: React.ReactNode;
}

export function CrudField({
  label,
  htmlFor,
  required = false,
  error,
  hint,
  span = 1,
  children,
}: CrudFieldProps) {
  return (
    <div className={`flex flex-col gap-1.5 ${span === 2 ? 'sm:col-span-2' : ''}`}>
      <label
        htmlFor={htmlFor}
        className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)] flex items-center gap-1"
      >
        <span>{label}</span>
        {required && (
          <span className="text-[#047C94] dark:text-[#68ACBF]" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-[11px] font-medium text-[var(--status-critical)]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

const sharedInputClass =
  'w-full h-10 px-3 rounded-[9px] text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#047C94]/30 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-elevated)]';

interface CrudInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
  mono?: boolean;
}

export function CrudInput({
  hasError = false,
  mono = false,
  className = '',
  ...props
}: CrudInputProps) {
  return (
    <input
      className={`${sharedInputClass} ${mono ? 'font-data' : ''} ${
        hasError
          ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)]'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[#047C94]'
      } ${className}`}
      {...props}
    />
  );
}

interface CrudSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  hasError?: boolean;
  mono?: boolean;
}

export function CrudSelect({
  hasError = false,
  mono = false,
  className = '',
  children,
  ...props
}: CrudSelectProps) {
  return (
    <select
      className={`${sharedInputClass} cursor-pointer ${mono ? 'font-data' : ''} ${
        hasError
          ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)]'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[#047C94]'
      } ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

interface CrudTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export function CrudTextarea({
  hasError = false,
  className = '',
  ...props
}: CrudTextareaProps) {
  return (
    <textarea
      className={`w-full p-3 rounded-[9px] text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#047C94]/30 resize-y min-h-[76px] ${
        hasError
          ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)]'
          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[#047C94]'
      } ${className}`}
      {...props}
    />
  );
}

interface CrudSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  activeLabel?: string;
  inactiveLabel?: string;
  description?: string;
  id?: string;
}

export function CrudSwitch({
  checked,
  onChange,
  activeLabel = 'Ativo',
  inactiveLabel = 'Inativo',
  description,
  id,
}: CrudSwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full min-h-[40px] px-3 py-2 rounded-[9px] bg-[#F4F7FA] dark:bg-[#070B0D] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
    >
      <div className="min-w-0">
        <span
          className={`text-xs font-bold ${
            checked ? 'text-[var(--status-regular)]' : 'text-[var(--text-muted)]'
          }`}
        >
          {checked ? activeLabel : inactiveLabel}
        </span>
        {description && (
          <p className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
            {description}
          </p>
        )}
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
          checked ? 'bg-[#047C94]' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-[#FDFEFF] shadow-sm transform transition-transform duration-200 mt-0.5 ${
            checked ? 'translate-x-[18px]' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

interface CrudPasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  hasError?: boolean;
}

export function CrudPasswordInput({
  hasError = false,
  className = '',
  ...props
}: CrudPasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative flex items-center">
      <input
        type={visible ? 'text' : 'password'}
        className={`${sharedInputClass} pr-10 font-data ${
          hasError
            ? 'border-[var(--status-critical)] focus:border-[var(--status-critical)]'
            : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:border-[#047C94]'
        } ${className}`}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
        className="absolute right-1.5 w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] transition-colors cursor-pointer"
      >
        {visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}
