import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { GARAGE_ACCESS_CHANGED_MESSAGE, GARAGE_ROUTE_POLICIES, findRoutePolicy } from '../../apps/api/src/infra/garage-authz.ts';
import { boot } from './fase53-h1-helpers.mjs';
import { rawFetch } from './_garage-contract.mjs';

// H2-fix2 do v6, I-A: a consulta por documento rele papel e situacao no banco e tem limite por usuario.

const CPF = '52998224725';
const L = '/api/v1/renave-dealer/people/lookup';
const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');

/** Pool simulado: `user()` diz o que a releitura do papel encontra (linhas de frotas.usuarios). */
async function bootPg(user) {
  const log = [];
  const appPool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          log.push({ sql: q, params });
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) {
            const rows = user();
            return { rows, rowCount: rows.length };
          }
          if (q.includes('FROM frotas.company_settings')) {
            return { rows: [{ empresa_id: 135, business_profile: 'GARAGEM_RENAVE', dealer_cnae_principal: '4511-1/02', dealer_uf: 'PE', renave_integrator_provider: 'SERPRO_HOMOLOG', show_dealer_prep_costs: true, updated_at: new Date().toISOString() }], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query(sql, params) { return (await this.connect()).query(sql, params); },
  };
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2fix2-c-'))), { authPools: { masterPool: appPool, appPool } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const token = signAuthToken({ sub: 'usr-1', tenantId: '135', email: 'u@h2fix2.local', name: 'U', role: 'OPERATOR', cnpj: '55360360000196' });
  const lookup = async (documento = CPF) => {
    const res = await rawFetch(`http://127.0.0.1:${server.address().port}${L}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ documento }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { log, lookup, close: () => new Promise((r) => server.close(r)) };
}

const peopleQueries = (log) => log.filter((l) => /renave_dealer_people/.test(l.sql));

test('H2-fix2 I-A: a consulta rele o papel no banco (freshRead) sem virar gravacao', () => {
  const p = findRoutePolicy(GARAGE_ROUTE_POLICIES, 'POST', 'people/lookup');
  assert.equal(p.freshRead, true);
  assert.equal(p.write, false);
});

test('H2-fix2 I-A: usuario inativado, rebaixado/promovido ou apagado recebe 403 e nada e consultado', async () => {
  for (const rows of [[{ role: 'OPERATOR', ativo: false }], [{ role: 'ADMIN', ativo: true }], []]) {
    const { log, lookup, close } = await bootPg(() => rows);
    try {
      const r = await lookup();
      assert.equal(r.status, 403, JSON.stringify(rows));
      assert.equal(r.body.error, GARAGE_ACCESS_CHANGED_MESSAGE);
      assert.deepEqual(peopleQueries(log), []);
    } finally {
      await close();
    }
  }
});

test('H2-fix2 I-A: falha na releitura fecha a porta (500, sem consultar a pessoa)', async () => {
  const { log, lookup, close } = await bootPg(() => {
    throw new Error('banco fora');
  });
  try {
    assert.equal((await lookup()).status, 500);
    assert.deepEqual(peopleQueries(log), []);
  } finally {
    await close();
  }
});

test('H2-fix2 I-A: a 21a consulta no mesmo minuto recebe 429 em portugues, sem consultar e sem gravar nada', async () => {
  const { log, lookup, close } = await bootPg(() => [{ role: 'OPERATOR', ativo: true }]);
  try {
    for (let i = 0; i < 20; i++) assert.equal((await lookup()).status, 200, `consulta ${i + 1}`);
    log.length = 0;
    const r = await lookup();
    assert.equal(r.status, 429, JSON.stringify(r.body));
    assert.match(r.body.error, /Muitas consultas de documento seguidas\. Aguarde um minuto/);
    assert.ok(!JSON.stringify(r.body).includes('247'), 'a recusa nao ecoa o documento');
    assert.deepEqual(peopleQueries(log), []);
    assert.ok(!log.some((l) => /^(INSERT|UPDATE|DELETE)\b|audit_events/.test(l.sql)), 'nada gravado, nada na trilha');
  } finally {
    await close();
  }
});

test('H2-fix2 I-A: o limite e por usuario e so vale para a consulta', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2fix2_${stamp}`;
    await activate(tenant);
    const [op, mgr] = [tok(tenant, 'OPERATOR'), tok(tenant, 'FLEET_MANAGER')];
    for (let i = 0; i < 20; i++) assert.equal((await api('POST', L, op, { documento: CPF })).status, 200);
    assert.equal((await api('POST', L, op, { documento: CPF })).status, 429);
    assert.equal((await api('POST', L, mgr, { documento: CPF })).status, 200, 'outro usuario segue consultando');
    assert.equal((await api('GET', '/api/v1/renave-dealer/people', op)).status, 200, 'a lista nao conta no limite');
  } finally {
    await close();
  }
});

test('H2-fix2 I-A: a janela anda - depois de um minuto a consulta volta (relogio injetado)', async () => {
  const { createUserRateLimiter } = await import('../../apps/api/src/infra/rate-limit.ts');
  let now = 1_000_000;
  const allow = createUserRateLimiter(2, 60_000, () => now);
  assert.deepEqual([allow('a'), allow('a'), allow('a'), allow('b')], [true, true, false, true]);
  now += 59_999;
  assert.equal(allow('a'), false);
  now += 1;
  assert.equal(allow('a'), true, 'recusa nao conta: a janela nao se estica por insistir');
});

test('H2-fix2 I-A (tela): consulta que falha avisa que nada foi gravado e nao chega ao upsert', () => {
  const crud = read('apps/web/src/components/renave/GaragePeopleCrud.tsx');
  const save = crud.slice(crud.indexOf('const handleSaveForm'), crud.indexOf('const columns'));
  const iLookup = save.indexOf('lookupRenaveDealerPersonApi(');
  const iFail = save.indexOf('Nada foi gravado. ${');
  const iReturn = save.indexOf('return;', iFail);
  assert.ok(iLookup > 0 && iFail > iLookup && iReturn > iFail && iReturn < save.indexOf('upsertRenaveDealerPersonApi('));
});

test('H2-fix2 cosmeticos: aviso sem "pessoa fisica" para PJ antiga e teto de 500 no motivo da revogacao', () => {
  assert.ok(!read('apps/web/src/components/renave/GaragePeopleCrud.tsx').includes('cadastro de uma pessoa física'));
  const tab = read('apps/web/src/components/fiscal/FiscalRulesTab.tsx');
  assert.match(tab, /<textarea id="revoke-reason" rows=\{3\} maxLength=\{500\}/);
});

test('H2-fix2 I-A: teto diario de 200 consultas por usuario (limitador com relogio injetado) ligado na rota', async () => {
  const { createUserRateLimiter } = await import('../../apps/api/src/infra/rate-limit.ts');
  let now = 1_000_000;
  const allow = createUserRateLimiter(200, 86_400_000, () => now);
  for (let i = 0; i < 200; i++) {
    assert.equal(allow('a'), true, `consulta ${i + 1}`);
    now += 60_000;
  }
  assert.equal(allow('a'), false, 'a 201a no mesmo dia e recusada');
  now += 86_400_000;
  assert.equal(allow('a'), true, 'no dia seguinte volta');
  const server = read('apps/api/src/server.ts');
  assert.match(server, /createUserRateLimiter\(200, 86_400_000\)/);
  assert.match(server, /!allowDocumentLookupDaily\(/);
});
