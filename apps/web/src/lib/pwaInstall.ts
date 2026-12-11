import { useSyncExternalStore } from 'react';

/** Evento nao padronizado (Chrome/Edge/Android): guardado para disparar o dialogo nativo ao clicar. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Pagina publica do motorista: nunca oferece instalacao. */
export function isPublicDriverPath(pathname: string): boolean {
  return pathname === '/m' || pathname.startsWith('/m/');
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone/iPad (inclui iPadOS que se apresenta como Mac): sem beforeinstallprompt, so "Adicionar a Tela de Inicio". */
export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/** Chamado uma vez em main.tsx, antes do React montar (o evento pode disparar cedo). */
export function initPwaInstall(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export type InstallMode = 'prompt' | 'ios' | null;

function snapshot(): InstallMode {
  if (installed || isStandalone() || isPublicDriverPath(window.location.pathname)) return null;
  if (deferred) return 'prompt';
  if (isIosDevice()) return 'ios';
  return null;
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    snapshot,
    () => null,
  );
}

export async function promptInstall(): Promise<void> {
  if (!deferred) return;
  const ev = deferred;
  await ev.prompt();
  await ev.userChoice.catch(() => undefined);
  deferred = null; // o evento so vale uma vez
  emit();
}
