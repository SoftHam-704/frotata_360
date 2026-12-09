import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';

test('Fase 15: Build apps/web/dist, start-local.ps1 e onboard-tenant.mjs existem e apiClient usa same-origin em PROD', () => {
  assert.ok(
    fs.existsSync(path.resolve(process.cwd(), 'apps/web/dist/index.html')),
    'apps/web/dist/index.html deve existir apos vite build',
  );
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'scripts/start-local.ps1')));
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'scripts/onboard-tenant.mjs')));

  const apiClientSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/lib/apiClient.ts'),
    'utf8',
  );
  assert.ok(apiClientSrc.includes("VITE_ENV?.PROD ? ''"));

  // Fase 16: Sidebar + StatusBar padrão RepOne v2 + SobreModal institucional SoftHam
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'apps/web/public/iris-avatar.png')));
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'apps/web/public/softham-logo.webp')));
  const sbSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/layout/RepOneSidebar.tsx'),
    'utf8',
  );
  const stSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/layout/RepOneStatusBar.tsx'),
    'utf8',
  );
  assert.ok(sbSrc.includes('Auto-ocultar menu lateral'));
  assert.ok(sbSrc.includes('Buscar módulo…'));
  assert.ok(stSrc.includes('https://www.softham.com.br/sobre/'));
  assert.ok(stSrc.includes('Sobre a SoftHam'));
});

test('Fase 15: Servidor unificado serve index.html em / e fallback SPA em /m/:token', async () => {
  const tmpFile = path.join(os.tmpdir(), `frotas-unified-${Date.now()}.json`);
  const store = new FrotasStore(tmpFile);
  const server = createFrotasServer(store);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    assert.ok((rootRes.headers.get('content-type') || '').includes('text/html'));
    const rootHtml = await rootRes.text();
    assert.ok(rootHtml.includes('<div id="root">'));

    const spaRes = await fetch(`${baseUrl}/m/135.TokenDeTesteZeroApp`);
    assert.equal(spaRes.status, 200);
    assert.ok((spaRes.headers.get('content-type') || '').includes('text/html'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpFile, { recursive: true, force: true });
  }
});
