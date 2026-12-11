import { useCallback, useEffect, useState } from 'react';

/** Intervalo da consulta a /version.json (alem da volta de foco da aba). */
export const VERSION_POLL_MS = 10 * 60 * 1000;
const SW_URL = '/sw.js';

/** So registra o service worker em producao e em contexto seguro (HTTPS ou localhost). */
export function canUseServiceWorker(): boolean {
  return (
    import.meta.env.PROD &&
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator
  );
}

/** O buildId vai na query para cada build ter seu proprio worker e seu proprio cache ("frotas360-<buildId>"). */
export function swUrlFor(buildId: string): string {
  return `${SW_URL}?v=${encodeURIComponent(buildId)}`;
}

export function registerServiceWorker(): void {
  if (!canUseServiceWorker()) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(swUrlFor(__BUILD_ID__)).catch(() => {
      // sem service worker o app segue funcionando normalmente (so nao instala/atualiza em segundo plano)
    });
  });
}

async function fetchLatestBuildId(): Promise<string | null> {
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { buildId?: unknown };
    return typeof data.buildId === 'string' && data.buildId ? data.buildId : null;
  } catch {
    return null;
  }
}

/**
 * Fluxo unico de atualizacao: registra o worker do build novo (fica em "waiting"), manda SKIP_WAITING e recarrega no
 * controllerchange. Sem service worker (ou se algo travar em 6 s), recarrega direto — o index.html e no-cache.
 */
export async function applyUpdate(latestBuildId: string | null): Promise<void> {
  if (!canUseServiceWorker()) {
    window.location.reload();
    return;
  }
  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    window.location.reload();
  };
  const fallback = window.setTimeout(reload, 6000);
  try {
    navigator.serviceWorker.addEventListener('controllerchange', reload);
    const reg = await navigator.serviceWorker.register(latestBuildId ? swUrlFor(latestBuildId) : SW_URL);
    const waitFor = (worker: ServiceWorker | null) =>
      new Promise<ServiceWorker | null>((resolve) => {
        if (!worker) return resolve(null);
        if (worker.state === 'installed') return resolve(worker);
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') resolve(worker);
          else if (worker.state === 'redundant') resolve(null);
        });
      });
    const waiting = reg.waiting ?? (await waitFor(reg.installing));
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      return; // o controllerchange recarrega; o timeout cobre o caso de nao vir
    }
  } catch {
    // cai no recarregamento abaixo
  }
  window.clearTimeout(fallback);
  reload();
}

export interface AppUpdateState {
  updateAvailable: boolean;
  update: () => void;
}

/** Consulta /version.json a cada 10 min e ao voltar o foco; NUNCA recarrega sozinho. Sem efeito em desenvolvimento. */
export function useAppUpdate(): AppUpdateState {
  const [latest, setLatest] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let cancelled = false;
    const check = async () => {
      const buildId = await fetchLatestBuildId();
      if (cancelled || !buildId) return;
      if (buildId !== __BUILD_ID__) {
        setLatest(buildId);
        setUpdateAvailable(true);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    void check();
    const timer = window.setInterval(() => void check(), VERSION_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const update = useCallback(() => {
    void applyUpdate(latest);
  }, [latest]);

  return { updateAvailable, update };
}

/** "dd/mm/aaaa HH:mm" em America/Sao_Paulo; vazio se a data for invalida. */
export function formatBuildTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${g('day')}/${g('month')}/${g('year')} ${g('hour')}:${g('minute')}`;
}
