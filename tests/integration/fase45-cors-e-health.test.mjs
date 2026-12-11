import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer, resolveAllowedOrigin, isLocalHealthRequest } from '../../apps/api/src/server.ts';

// Ajustes de producao (11/12/2026): CORS so para origens conhecidas e /health publico sem banco/papel/modo.

test('Fase 45: CORS aceita so a origem publica do app, a lista extra e localhost fora de producao', () => {
  const prod = { NODE_ENV: 'production', APP_PUBLIC_URL: 'https://frotas360.softham.com.br' };
  assert.equal(resolveAllowedOrigin('https://frotas360.softham.com.br', prod), 'https://frotas360.softham.com.br');
  assert.equal(resolveAllowedOrigin('https://evil.example', prod), null);
  assert.equal(resolveAllowedOrigin('http://localhost:5173', prod), null, 'localhost nao vale em producao');
  assert.equal(resolveAllowedOrigin(undefined, prod), null);
  assert.equal(resolveAllowedOrigin('https://outro.softham.com.br', { ...prod, CORS_ALLOWED_ORIGINS: 'https://outro.softham.com.br, x' }), 'https://outro.softham.com.br');
  assert.equal(resolveAllowedOrigin('http://localhost:5173', { NODE_ENV: 'development' }), 'http://localhost:5173');
  assert.equal(resolveAllowedOrigin('http://127.0.0.1:4000', {}), 'http://127.0.0.1:4000');
  assert.equal(resolveAllowedOrigin('http://localhost.evil.example', {}), null);
});

test('Fase 45: detalhe do /health so para consulta local sem proxy', () => {
  assert.equal(isLocalHealthRequest('127.0.0.1', undefined), true);
  assert.equal(isLocalHealthRequest('::1', undefined), true);
  assert.equal(isLocalHealthRequest('::ffff:127.0.0.1', ''), true);
  assert.equal(isLocalHealthRequest('127.0.0.1', '200.1.2.3'), false, 'passou pelo Nginx');
  assert.equal(isLocalHealthRequest('10.100.33.10', undefined), false);
});

test('Fase 45: /health pelo proxy mostra so status; local mostra o detalhe; OPTIONS de origem alheia sem CORS', async () => {
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'f45-'))));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const viaProxy = await (await fetch(`${base}/health`, { headers: { 'X-Forwarded-For': '200.1.2.3' } })).json();
    assert.deepEqual(Object.keys(viaProxy).sort(), ['service', 'status', 'timestampIso']);
    const local = await (await fetch(`${base}/health`)).json();
    assert.ok('storageMode' in local && 'dbRole' in local && 'targetDatabase' in local);
    const pre = await fetch(`${base}/api/v1/auth/login`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), null);
    assert.equal(pre.headers.get('access-control-allow-methods'), null);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
