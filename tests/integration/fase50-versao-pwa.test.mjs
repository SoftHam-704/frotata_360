/**
 * Fase 50 (P1) — controle de versao e PWA instalavel: versao unica no package.json da raiz, /api/v1/version publico
 * com so 3 campos, manifest valido com icones no disco, service worker que nunca guarda dado (API, /m/, version.json),
 * cabecalhos de cache do estatico, registro do SW so em producao e botao de instalar fora de /m/. Nenhum banco real.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer, loadAppVersionInfo, staticCacheControl } from '../../apps/api/src/server.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PUBLIC = path.join(ROOT, 'apps/web/public');
const rootPkg = JSON.parse(read('package.json'));
const webPkg = JSON.parse(read('apps/web/package.json'));

test('Fase 50: versao vem do package.json da raiz (mesma no web) e o App nao tem literal', () => {
  assert.match(rootPkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(webPkg.version, rootPkg.version, 'raiz e apps/web com a mesma versao');
  const app = read('apps/web/src/App.tsx');
  assert.doesNotMatch(app, /versionLabel\s*=\s*["'{]/, 'App nao passa versao fixa ao rodape');
  assert.doesNotMatch(app, /["']1\.0\.0["']/);
  const bar = read('apps/web/src/components/layout/RepOneStatusBar.tsx');
  assert.match(bar, /__APP_VERSION__/);
  assert.match(bar, /__BUILD_ID__/);
  assert.match(bar, /America\/Sao_Paulo|formatBuildTime/);
  const vite = read('apps/web/vite.config.ts');
  for (const k of ['__APP_VERSION__', '__BUILD_ID__', '__BUILD_TIME__']) assert.match(vite, new RegExp(k));
  assert.match(vite, /\.\.\/\.\.\/package\.json/, 'versao lida da raiz');
  // T5 (C4): o id do build mora em build-id.ts (hash + "-dirty"; sem git = timestamp), testado no fase52
  const buildId = read('apps/web/build-id.ts');
  assert.match(buildId, /git rev-parse --short HEAD/);
  assert.match(buildId, /-dirty/);
  assert.match(vite, /resolveBuildId/);
  assert.match(vite, /version\.json/);
  assert.match(vite, /closeBundle/);
  const dts = read('apps/web/src/vite-env.d.ts');
  for (const k of ['__APP_VERSION__', '__BUILD_ID__', '__BUILD_TIME__']) assert.match(dts, new RegExp(`declare const ${k}: string`));
  assert.match(read('DEPLOY-PASSO-A-PASSO.md'), /npm version .*--no-git-tag-version/);
  assert.match(read('DEPLOY-PASSO-A-PASSO.md'), /curl https:\/\/frotas360\.softham\.com\.br\/api\/v1\/version/);
});

test('Fase 50: loadAppVersionInfo le dist/version.json, cai no package.json sem ele e filtra campos extras', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f50-'));
  const pkgPath = path.join(ROOT, 'package.json');
  assert.deepEqual(loadAppVersionInfo(dir, pkgPath), { version: rootPkg.version, buildId: null, builtAt: null });
  fs.writeFileSync(
    path.join(dir, 'version.json'),
    JSON.stringify({ version: '9.9.9', buildId: 'abc1234', builtAt: '2026-12-11T10:00:00.000Z', segredo: 'x' }),
  );
  assert.deepEqual(loadAppVersionInfo(dir, pkgPath), { version: '9.9.9', buildId: 'abc1234', builtAt: '2026-12-11T10:00:00.000Z' });
  fs.writeFileSync(path.join(dir, 'version.json'), '{quebrado');
  assert.equal(loadAppVersionInfo(dir, pkgPath).buildId, null);
});

test('Fase 50: GET /api/v1/version publico, so 3 campos; estatico com cabecalhos de cache e tipo do manifest', async () => {
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'f50s-'))));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await fetch(`${base}/api/v1/version`); // sem Authorization
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), ['buildId', 'builtAt', 'version']);
    assert.equal(typeof body.version, 'string');

    const sw = await fetch(`${base}/sw.js`);
    assert.equal(sw.status, 200);
    assert.equal(sw.headers.get('cache-control'), 'no-cache');
    assert.match(sw.headers.get('content-type'), /javascript/);
    const mf = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(mf.status, 200);
    assert.equal(mf.headers.get('cache-control'), 'no-cache');
    assert.match(mf.headers.get('content-type'), /^application\/manifest\+json/);
    const idx = await fetch(`${base}/`);
    assert.equal(idx.headers.get('cache-control'), 'no-cache');
    const spa = await fetch(`${base}/m/algum-token`); // fallback do SPA: tambem no-cache
    assert.equal(spa.headers.get('cache-control'), 'no-cache');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('Fase 50: regra de Cache-Control do estatico', () => {
  assert.equal(staticCacheControl('/assets/index-AbC123.js'), 'public, max-age=31536000, immutable');
  for (const p of ['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/version.json']) {
    assert.equal(staticCacheControl(p), 'no-cache', p);
  }
  assert.equal(staticCacheControl('/icon-192.png'), null);
});

test('Fase 50: manifest valido e icones existem no disco com o tamanho declarado', () => {
  const m = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'SoftHam Frotas 360');
  assert.equal(m.short_name, 'Frotas 360');
  assert.equal(m.lang, 'pt-BR');
  assert.equal(m.start_url, '/');
  assert.equal(m.scope, '/');
  assert.equal(m.display, 'standalone');
  assert.match(m.theme_color, /^#[0-9A-Fa-f]{6}$/);
  assert.match(m.background_color, /^#[0-9A-Fa-f]{6}$/);
  assert.ok(m.icons.some((i) => i.sizes === '192x192'), 'icone 192');
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'), 'icone maskable');
  for (const icon of m.icons) {
    const file = path.join(PUBLIC, icon.src.replace(/^\//, ''));
    assert.ok(fs.existsSync(file), `${icon.src} existe`);
    const buf = fs.readFileSync(file);
    assert.equal(buf.subarray(1, 4).toString('ascii'), 'PNG');
    const [w, h] = [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    assert.equal(`${w}x${h}`, icon.sizes, `${icon.src} tem o tamanho declarado (sem upscale mentiroso)`);
  }
  const html = read('apps/web/index.html');
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html, /<meta name="theme-color" content="#[0-9A-Fa-f]{6}"/);
});

// Carrega sw.js num contexto isolado, so para extrair as funcoes puras
function loadSw(search = '?v=abc1234') {
  const listeners = {};
  const self = {
    location: { href: `https://frotas360.softham.com.br/sw.js${search}`, origin: 'https://frotas360.softham.com.br' },
    addEventListener: (t, fn) => { listeners[t] = fn; },
  };
  vm.runInNewContext(read('apps/web/public/sw.js'), { self, URL, Response: class {}, caches: {}, fetch: () => {} });
  return { sw: self.frotas360Sw, listeners };
}
const req = (over) => ({ method: 'GET', pathname: '/', sameOrigin: true, hasAuthorization: false, mode: 'navigate', ...over });

test('Fase 50: SW nunca cacheia /api, /m, version.json, nao-GET, Authorization e outra origem', () => {
  const { sw } = loadSw();
  for (const pathname of ['/api/v1/fines', '/api/v1/auth/me', '/api', '/m/tok123', '/m', '/version.json']) {
    assert.equal(sw.decideStrategy(req({ pathname, mode: 'navigate' })), 'bypass', `navegacao ${pathname}`);
    assert.equal(sw.decideStrategy(req({ pathname, mode: 'cors' })), 'bypass', `fetch ${pathname}`);
  }
  assert.equal(sw.decideStrategy(req({ pathname: '/assets/a-1.js', method: 'POST', mode: 'cors' })), 'bypass');
  assert.equal(sw.decideStrategy(req({ pathname: '/assets/a-1.js', hasAuthorization: true, mode: 'cors' })), 'bypass');
  assert.equal(sw.decideStrategy(req({ pathname: '/assets/a-1.js', sameOrigin: false, mode: 'cors' })), 'bypass');
  assert.equal(sw.decideStrategy(req({ pathname: '/', mode: 'navigate' })), 'navigate');
  assert.equal(sw.decideStrategy(req({ pathname: '/assets/index-abc.js', mode: 'no-cors' })), 'cache-first');
  assert.equal(sw.decideStrategy(req({ pathname: '/icon-192.png', mode: 'no-cors' })), 'bypass');
});

test('Fase 50: sw.js estatico — cache por build, limpeza de outros builds, SKIP_WAITING e pagina offline em pt-BR', () => {
  const src = read('apps/web/public/sw.js');
  assert.match(src, /searchParams\.get\('v'\)/);
  assert.match(src, /'frotas360-'/);
  assert.match(src, /k !== CACHE_NAME/);
  assert.match(src, /caches\.delete/);
  assert.match(src, /SKIP_WAITING/);
  assert.match(src, /skipWaiting\(\)/);
  const installBlock = /addEventListener\('install'[\s\S]*?\n\}\);/.exec(src)?.[0] ?? '';
  assert.ok(installBlock && !/skipWaiting/.test(installBlock.replace(/\/\/.*$/gm, '')), 'sem skipWaiting automatico no install');
  assert.match(src, /Sem conexão — o Frotas 360 precisa de internet para mostrar dados atualizados/);
  assert.match(src, /startsWith\('\/api\/'\)/);
  assert.match(src, /startsWith\('\/m\/'\)/);
  assert.match(src, /\/version\.json/);
  const { listeners } = loadSw('?v=xyz');
  for (const t of ['install', 'activate', 'message', 'fetch']) assert.equal(typeof listeners[t], 'function', t);
});

test('Fase 50: registro do SW so em producao e contexto seguro; atualizacao sem recarregar sozinho', () => {
  const lib = read('apps/web/src/lib/appUpdate.ts');
  assert.match(lib, /import\.meta\.env\.PROD/);
  assert.match(lib, /isSecureContext/);
  assert.match(lib, /import\.meta\.env\.DEV\) return/, 'sem checagem de versao em desenvolvimento');
  assert.match(lib, /cache: 'no-store'/);
  assert.match(lib, /10 \* 60 \* 1000/);
  assert.match(lib, /visibilitychange/);
  assert.match(lib, /SKIP_WAITING/);
  assert.match(lib, /controllerchange/);
  const reg = /serviceWorker\.register\(/g;
  const guarded = lib.slice(lib.indexOf('export function registerServiceWorker'), lib.indexOf('async function fetchLatestBuildId'));
  assert.match(guarded, /if \(!canUseServiceWorker\(\)\) return;/, 'registro protegido por PROD');
  assert.ok((lib.match(reg) ?? []).length >= 1);
  const banner = read('apps/web/src/components/pwa/AppUpdateBanner.tsx');
  assert.match(banner, /Nova versão do Frotas 360 disponível/);
  assert.match(banner, /Atualizar agora/);
  assert.doesNotMatch(banner, /location\.reload/, 'banner nao recarrega por conta propria');
  const main = read('apps/web/src/main.tsx');
  assert.match(main, /registerServiceWorker\(\)/);
  assert.match(main, /AppUpdateBanner/);
});

test('Fase 50: botao Instalar app — captura o evento, esconde se instalado e nunca aparece em /m/', () => {
  const lib = read('apps/web/src/lib/pwaInstall.ts');
  assert.match(lib, /beforeinstallprompt/);
  assert.match(lib, /appinstalled/);
  assert.match(lib, /display-mode: standalone/);
  assert.match(lib, /pathname === '\/m' \|\| pathname\.startsWith\('\/m\/'\)/);
  assert.match(lib, /iPad\|iPhone\|iPod/);
  const btn = read('apps/web/src/components/pwa/InstallAppButton.tsx');
  assert.match(btn, /isPublicDriverPath\(window\.location\.pathname\)\) return null/);
  assert.match(btn, /Toque em Compartilhar e depois em Adicionar à Tela de Início/);
  assert.match(btn, /Instalar app/);
  // O botao vive no cabecalho do app logado; a pagina publica do motorista retorna antes dele no App.
  const app = read('apps/web/src/App.tsx');
  assert.match(app, /<InstallAppButton \/>/);
  assert.ok(app.indexOf('<PublicDriverZeroAppView') < app.indexOf('<InstallAppButton />'));
  assert.ok(!read('apps/web/src/components/PublicDriverZeroAppView.tsx').includes('InstallAppButton'));
});

test('iOS: icone da tela de inicio sem resposta HTML falsa', () => {
  const html = fs.readFileSync(new URL('../../apps/web/index.html', import.meta.url), 'utf8');
  assert.match(html, /rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png"/);
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="Frotas 360"/);
  assert.ok(fs.existsSync(new URL('../../apps/web/public/apple-touch-icon-precomposed.png', import.meta.url)));
  const srv = fs.readFileSync(new URL('../../apps/api/src/server.ts', import.meta.url), 'utf8');
  assert.match(srv, /png\|jpe\?g\|gif\|webp\|svg\|ico/, 'arquivo estatico inexistente nao pode cair no index.html');
});
