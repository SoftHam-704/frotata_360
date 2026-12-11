/*
 * Service worker do SoftHam Frotas 360 — nomeado por build: o buildId chega em /sw.js?v=<buildId> (registro em
 * src/lib/appUpdate.ts) e vira o nome do cache "frotas360-<buildId>".
 *
 * Regra de ouro: dado (multa, fiscal, cadastro, sessao) vem SEMPRE do servidor. Nada de /api/*, /m/*, /version.json,
 * nem requisicao que nao seja GET ou que leve Authorization passa por cache. So se guarda /assets/* (nome com hash).
 * Atualizacao: o worker novo fica em "waiting"; a pagina manda SKIP_WAITING quando o usuario clica em "Atualizar agora".
 */
const BUILD_ID = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE_PREFIX = 'frotas360-';
const CACHE_NAME = CACHE_PREFIX + BUILD_ID;

const OFFLINE_HTML =
  '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<meta name="theme-color" content="#0C1114"><title>Sem conexão — Frotas 360</title>' +
  '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#010101;color:#FDFEFF;' +
  'font-family:system-ui,sans-serif;text-align:center;padding:24px}main{max-width:420px}' +
  'h1{font-size:20px;margin:0 0 12px}p{color:#9CB9C1;line-height:1.5;margin:0 0 20px}' +
  'button{background:#047C94;color:#FDFEFF;border:0;border-radius:8px;padding:10px 18px;font-size:14px;cursor:pointer}' +
  '</style></head><body><main><h1>Sem conexão</h1>' +
  '<p>Sem conexão — o Frotas 360 precisa de internet para mostrar dados atualizados.</p>' +
  '<button onclick="location.reload()">Tentar novamente</button></main></body></html>';

/**
 * Decide o que fazer com uma requisicao. Funcao pura (testada em tests/integration/fase50-versao-pwa.test.mjs).
 * @param {{method: string, pathname: string, sameOrigin: boolean, hasAuthorization: boolean, mode: string}} req
 * @returns {'bypass' | 'navigate' | 'cache-first'}
 */
function decideStrategy(req) {
  if (req.method !== 'GET') return 'bypass';
  if (!req.sameOrigin) return 'bypass';
  if (req.hasAuthorization) return 'bypass';
  const p = req.pathname;
  if (p === '/version.json' || p === '/api' || p.startsWith('/api/') || p === '/m' || p.startsWith('/m/')) {
    return 'bypass';
  }
  if (req.mode === 'navigate') return 'navigate';
  if (p.startsWith('/assets/')) return 'cache-first';
  return 'bypass';
}

self.frotas360Sw = { decideStrategy, CACHE_PREFIX };

self.addEventListener('install', () => {
  // Sem skipWaiting aqui: a troca so acontece quando o usuario pede (mensagem SKIP_WAITING).
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const strategy = decideStrategy({
    method: request.method,
    pathname: url.pathname,
    sameOrigin: url.origin === self.location.origin,
    hasAuthorization: request.headers.has('Authorization'),
    mode: request.mode,
  });
  if (strategy === 'bypass') return; // o navegador segue direto para a rede

  if (strategy === 'navigate') {
    // Rede primeiro; offline mostra so a pagina de aviso (nenhum dado).
    event.respondWith(
      fetch(request).catch(
        () => new Response(OFFLINE_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
      ),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok && response.status === 200) cache.put(request, response.clone());
      return response;
    })(),
  );
});
