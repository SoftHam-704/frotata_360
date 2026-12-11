import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Regras de publicacao (DEPLOY-PASSO-A-PASSO.md): pelo PM2 o main.ts so e importado e nao liga o servidor,
// e um app reiniciando em laco esgota o Pgpool de toda a frota SoftHam.
const require = createRequire(import.meta.url);

test('Fase 43 (deploy): o PM2 sobe o start.mjs, que chama startFrotasApi', () => {
  const eco = require('../../infra/deploy/ecosystem.frota360.config.js');
  const app = eco.apps.find((a) => a.name === 'frota360');
  assert.ok(app, 'app frota360 no ecosystem');
  assert.equal(app.script, 'start.mjs');
  const start = readFileSync('start.mjs', 'utf8');
  assert.match(start, /import \{ startFrotasApi \} from '\.\/apps\/api\/src\/main\.ts'/);
  assert.match(start, /startFrotasApi\(\)\.catch/);
  assert.match(start, /process\.exit\(1\)/);
  const main = readFileSync('apps/api/src/main.ts', 'utf8');
  assert.match(main, /export async function startFrotasApi/);
});

test('Fase 43 (deploy): reinicio limitado, porta 8110 e fuso de Sao Paulo', () => {
  const app = require('../../infra/deploy/ecosystem.frota360.config.js').apps[0];
  assert.equal(app.max_restarts, 5);
  assert.equal(app.restart_delay, 10000);
  assert.equal(app.min_uptime, '30s');
  assert.equal(app.env.API_PORT, '8110');
  assert.equal(app.env.API_HOST, '0.0.0.0');
  assert.equal(app.env.TZ, 'America/Sao_Paulo');
  assert.equal(app.env.NODE_ENV, 'production');
  assert.ok(!('STORAGE_MODE' in app.env), 'STORAGE_MODE vem do .env do servidor, nao do ecosystem');
});

test('Fase 43 (deploy): a tela de login so mostra os atalhos de demonstracao em desenvolvimento', () => {
  const src = readFileSync('apps/web/src/components/auth/LoginBladeView.tsx', 'utf8');
  const i = src.indexOf('fillDemoUser(0)');
  assert.ok(i > 0, 'atalho existe no codigo');
  const before = src.slice(Math.max(0, i - 900), i);
  assert.match(before, /mode === 'login' && import\.meta\.env\.DEV && \(/, 'atalhos so com import.meta.env.DEV');
});
