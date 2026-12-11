import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { isPublicDriverPath, promptInstall, useInstallMode } from '../../lib/pwaInstall';

/** "Instalar app" no cabecalho: so quando o navegador permite (ou no iPhone/iPad), nunca ja instalado nem em /m/:token. */
export function InstallAppButton() {
  const mode = useInstallMode();
  const [iosHelp, setIosHelp] = useState(false);
  if (typeof window !== 'undefined' && isPublicDriverPath(window.location.pathname)) return null;
  if (!mode) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (mode === 'ios' ? setIosHelp(true) : void promptInstall())}
        title="Instalar o Frotas 360 neste dispositivo"
        className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Instalar app</span>
      </button>
      {iosHelp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Instalar o app"
          className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 sm:items-center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setIosHelp(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#68ACBF]/35 bg-[#0C1114] p-5 text-[#FDFEFF] shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold">Instalar o Frotas 360</h2>
              <button
                type="button"
                onClick={() => setIosHelp(false)}
                aria-label="Fechar"
                className="grid h-7 w-7 cursor-pointer place-items-center rounded-md border border-white/15 bg-white/5"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm text-[#9CB9C1]">
              Toque em Compartilhar e depois em Adicionar à Tela de Início.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
