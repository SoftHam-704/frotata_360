import React, { useEffect, useState } from 'react';
import { formatBuildTime } from '../../lib/appUpdate';
import {
  Building2,
  CalendarDays,
  Clock,
  Database,
  Maximize2,
  Minimize2,
  MonitorSmartphone,
  X,
} from 'lucide-react';

/** URL única institucional da frota SoftHam (padrão RepOne v2 / 4Graf / MeuDFe). */
const SOBRE_URL = 'https://www.softham.com.br/sobre/';

function stationName(): string {
  try {
    const saved = localStorage.getItem('@Frotas360:station');
    if (saved) return saved;
  } catch {
    // ignore
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /Windows/.test(ua)
    ? 'Windows'
    : /Mac/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /Linux/.test(ua)
          ? 'Linux'
          : 'Web';
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function StatusPanel({
  icon: Icon,
  children,
  className = '',
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex h-full items-center gap-2 truncate border-l border-[var(--border-subtle)] px-3.5 text-[12px] text-[#9CB9C1] ${className}`}
    >
      <Icon size={14} className="shrink-0 text-[#9CB9C1]" />
      <span className="truncate">{children}</span>
    </div>
  );
}

function SobreModal({ onClose }: { onClose: () => void }) {
  const [maximizado, setMaximizado] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed top-14 bottom-9 right-0 left-0 lg:left-[var(--sb-w,64px)] z-[65] flex items-center justify-center bg-black/45 backdrop-blur-[2px] transition-[left] duration-200"
      style={{ padding: maximizado ? 0 : '12px' }}
      role="dialog"
      aria-modal="true"
      aria-label="Sobre a SoftHam"
    >
      <div
        className="flex h-full w-full flex-col overflow-hidden border border-[#68ACBF]/35 bg-[#0C1114] shadow-2xl"
        style={{
          borderRadius: maximizado ? 0 : 14,
        }}
      >
        {/* Barra de título da janela interna do app */}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[#0C1114] px-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/softham-logo.webp"
              alt=""
              className="h-4 w-4 rounded-full shrink-0"
            />
            <span className="text-xs font-bold text-[#FDFEFF] truncate">
              Sobre a SoftHam
            </span>
            <span className="font-data text-[11px] text-[#9CB9C1] hidden sm:inline">
              · softham.com.br/sobre
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMaximizado((m) => !m)}
              title={maximizado ? 'Restaurar janela' : 'Maximizar na área do app'}
              aria-label={maximizado ? 'Restaurar' : 'Maximizar'}
              className="grid h-7 w-7 place-items-center rounded-md border border-white/15 bg-white/5 text-[#FDFEFF] transition hover:bg-white/15 cursor-pointer"
            >
              {maximizado ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Fechar janela (Esc)"
              aria-label="Fechar"
              className="grid h-7 w-7 place-items-center rounded-md border border-white/15 bg-white/5 text-[#FDFEFF] transition hover:bg-red-500/30 hover:border-red-400/50 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Conteúdo 100% contido dentro da janela do app (sem abrir janelas separadas) */}
        <iframe
          src={SOBRE_URL}
          title="Sobre a SoftHam"
          sandbox="allow-scripts allow-same-origin allow-forms"
          className="h-full w-full flex-1 border-0 bg-[#0a0a0a]"
          loading="eager"
        />
      </div>
    </div>
  );
}

interface RepOneStatusBarProps {
  cnpj: string;
  companyName: string;
  dbMode?: 'cloud' | 'local';
  versionLabel?: string;
}

export function RepOneStatusBar({
  cnpj,
  companyName,
  dbMode = 'cloud',
  versionLabel = __APP_VERSION__,
}: RepOneStatusBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [estacao, setEstacao] = useState('Web');
  const [sobreAberto, setSobreAberto] = useState(false);
  const builtAtLabel = formatBuildTime(__BUILD_TIME__);

  useEffect(() => {
    setEstacao(stationName());
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const dataExtenso = cap(
    now.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }),
  );
  const hora = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <>
      <footer className="fixed inset-x-0 bottom-0 z-50 flex h-9 items-center border-t border-[var(--border-subtle)] bg-[#0C1114]/95 backdrop-blur-xl text-[12px] text-[#FDFEFF]">
        {/* CNPJ + Empresa */}
        <div className="flex h-full items-center gap-2 px-3.5 text-[#9CB9C1] min-w-0">
          <Building2 size={14} className="shrink-0 text-[#9CB9C1]" />
          <span className="font-data tabular-nums whitespace-nowrap">{cnpj || '—'}</span>
          <span className="mx-0.5 text-[#9CB9C1]/60 hidden sm:inline">·</span>
          <span className="font-medium text-[#FDFEFF] truncate hidden sm:inline">
            {companyName || 'SoftHam Frotas 360'}
          </span>
        </div>

        <StatusPanel icon={MonitorSmartphone} className="hidden lg:flex">
          Estação: <span className="ml-1 font-medium text-[#FDFEFF]">{estacao}</span>
        </StatusPanel>

        <StatusPanel icon={Database} className="hidden sm:flex">
          Banco:{' '}
          <span
            className={`ml-1 font-medium ${
              dbMode === 'cloud' ? 'text-[#68ACBF]' : 'text-[#F59E0B]'
            }`}
          >
            {dbMode === 'cloud' ? 'Cloud' : 'Local'}
          </span>
        </StatusPanel>

        {/* SOBRE — modal em 96% da tela com https://www.softham.com.br/sobre/ */}
        <button
          type="button"
          onClick={() => setSobreAberto(true)}
          title="Sobre a SoftHam — conheça quem desenvolve o sistema"
          className="group flex h-full cursor-pointer items-center gap-2 border-l border-[var(--border-subtle)] pl-3 pr-2.5 transition-colors hover:bg-white/[0.06]"
        >
          <img
            src="/softham-logo.webp"
            alt=""
            className="h-[18px] w-[18px] rounded-full shadow-sm outline outline-1 outline-offset-1 outline-[var(--border-subtle)] transition-transform group-hover:scale-110"
          />
          <span className="text-[#9CB9C1] hidden sm:inline">por</span>
          <span className="font-semibold text-[#FDFEFF] hidden sm:inline">SoftHam</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#F59E0B]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
            Sobre
          </span>
        </button>

        {/* Data + Hora — empurrados para a direita */}
        <div className="ml-auto flex h-full items-center">
          <span
            className="mr-3 font-data text-[11px] tabular-nums text-[#9CB9C1] hidden sm:inline"
            title={
              builtAtLabel
                ? `Versão do SoftHam Frotas 360 — build de ${builtAtLabel} (horário de Brasília)`
                : 'Versão do SoftHam Frotas 360'
            }
          >
            v{versionLabel} · build {__BUILD_ID__}
          </span>
          <StatusPanel icon={CalendarDays} className="hidden md:flex">
            {dataExtenso}
          </StatusPanel>
          <StatusPanel icon={Clock}>
            <span className="font-data font-medium tabular-nums text-[#FDFEFF]">{hora}</span>
          </StatusPanel>
        </div>
      </footer>

      {/* FORA do <footer> (que é fixed h-9) */}
      {sobreAberto && <SobreModal onClose={() => setSobreAberto(false)} />}
    </>
  );
}
