import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import {
  GARAGE_CONTRACT_VERSION,
  hasGarageContract,
  recheckUserAccess,
} from '../../apps/api/src/infra/garage-authz.ts';
import { boot } from './fase53-h1-helpers.mjs';
import { rawFetch } from './_garage-contract.mjs';

// H2 do v6: D-86 (app antigo recusado: cabecalho de versao + marcador contratoGaragem, 409 APP_DESATUALIZADO)
// e D-83 (papel e situacao relidos no banco, dentro do withTenantContext, nas gravacoes e leituras sensiveis).

const FEE = { uf: 'PE', serproOpFeeCents: 500, integratorFeeCents: null, detranTransferFeeCents: null, requiresLocalInspection: false, localNotes: null, sourceReference: null, verifiedAt: null };

test('H2 D-86 (funcao pura): marcador exige inteiro >= contrato atual', () => {
  assert.equal(GARAGE_CONTRACT_VERSION, 3);
  assert.equal(hasGarageContract({ contratoGaragem: 2 }), false, 'o app do bloco A ficou antigo');
  assert.equal(hasGarageContract({ contratoGaragem: 3 }), true);
  assert.equal(hasGarageContract({ contratoGaragem: 4 }), true, 'app mais novo que o servidor passa');
  for (const bad of [{}, null, undefined, 'x', { contratoGaragem: 1 }, { contratoGaragem: '2' }, { contratoGaragem: 2.5 }, { contratoGaragem: null }, { contratoGaragem: true }]) {
    assert.equal(hasGarageContract(bad), false, JSON.stringify(bad));
  }
});

test('H2 D-86 (HTTP): toda gravacao da garagem sem cabecalho de versao ou sem o marcador => 409 APP_DESATUALIZADO; leitura segue livre', async () => {
  const { baseUrl, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_ctr_${stamp}`;
    await activate(tenant);
    const admin = tok(tenant, 'ADMIN');
    const call = (method, p, body, headers = {}) =>
      rawFetch(`${baseUrl}${p}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const stale = async (res, label) => {
      assert.equal(res.status, 409, label);
      const j = await res.json();
      assert.equal(j.code, 'APP_DESATUALIZADO', label);
      assert.match(j.error, /atualize a p.gina/, label);
    };
    const U = '/api/v1/renave-dealer/uf-fees';
    // sem cabecalho e sem marcador (a aba antiga)
    await stale(await call('PUT', U, FEE), 'sem nada');
    // so o cabecalho (o 1.1.0 ja o manda em toda chamada): nao basta
    await stale(await call('PUT', U, FEE, { 'X-Frotas-App-Version': '1.1.0' }), 'so cabecalho');
    // so o marcador, sem o cabecalho
    await stale(await call('PUT', U, { ...FEE, contratoGaragem: 2 }), 'so marcador');
    // marcador de contrato antigo
    await stale(await call('PUT', U, { ...FEE, contratoGaragem: 1 }, { 'X-Frotas-App-Version': '1.1.0' }), 'contrato 1');
    // o marcador do bloco A ficou antigo com a H3 (D-86: sobe a cada bloco que muda o contrato)
    await stale(await call('PUT', U, { ...FEE, contratoGaragem: 2 }, { 'X-Frotas-App-Version': '1.1.0' }), 'contrato 2');
    // o mesmo vale para as demais gravacoes
    for (const [m, p] of [['POST', '/api/v1/renave-dealer/people'], ['POST', '/api/v1/renave-dealer/vehicles'], ['POST', '/api/v1/renave-dealer/vehicles/x/aptitude'],
      ['POST', '/api/v1/renave-dealer/vehicles/x/entry'], ['POST', '/api/v1/renave-dealer/vehicles/x/sale-exit'], ['POST', '/api/v1/renave-dealer/vehicles/x/confirm-crv'],
      ['POST', '/api/v1/renave-dealer/vehicles/x/flag-linked'], ['PUT', '/api/v1/renave-dealer/vehicles/x/listed-price'], ['PUT', '/api/v1/renave-dealer/panel-settings']]) {
      await stale(await call(m, p, { contratoGaragem: 1 }), `${m} ${p}`);
    }
    // com os dois, a gravacao passa (e o marcador nao vaza para a validacao: o corpo chega limpo)
    const ok = await call('PUT', U, { ...FEE, contratoGaragem: 3 }, { 'X-Frotas-App-Version': '1.1.0' });
    assert.equal(ok.status, 200, await ok.clone().text());
    assert.ok(!JSON.stringify(await ok.json()).includes('contratoGaragem'), 'o marcador nao e gravado nem devolvido');
    const panel = await call('PUT', '/api/v1/renave-dealer/panel-settings', { stockEntryMilestone: 'ENTRADA_ESTOQUE', contratoGaragem: 3 }, { 'X-Frotas-App-Version': 'x' });
    assert.equal(panel.status, 200, await panel.clone().text());
    // leitura nao exige marcador
    assert.equal((await call('GET', '/api/v1/renave-dealer/overview')).status, 200);
    assert.equal((await call('GET', '/api/v1/renave-dealer/people')).status, 200);
    // a recusa de app antigo nao grava nada
    const people = await (await call('GET', '/api/v1/renave-dealer/people')).json();
    assert.equal(people.length, 0);
  } finally {
    await close();
  }
});

// ---------------- D-83: pool simulado com a tabela de usuarios ----------------
function makeAuthPools(state) {
  const log = [];
  const appPool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          log.push({ sql: q, params });
          if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK' || q.startsWith('SET LOCAL')) return { rows: [], rowCount: 0 };
          if (q.startsWith("SELECT set_config('app.empresa_id'")) return { rows: [{ set_config: String(params[0]) }], rowCount: 1 };
          if (q.includes('FROM frotas.company_settings')) {
            return { rows: [{ empresa_id: 135, business_profile: 'GARAGEM_RENAVE', brand_subtitle: 'Garagem Demo', dealer_cnae_principal: '4511-1/02', dealer_uf: 'PE', renave_integrator_provider: 'SERPRO_HOMOLOG', show_dealer_prep_costs: true, updated_by_user_id: 'x', updated_at: new Date().toISOString() }], rowCount: 1 };
          }
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) {
            const u = state.users[params[0]];
            return { rows: u ? [{ role: u.role, ativo: u.ativo }] : [], rowCount: u ? 1 : 0 };
          }
          if (q.startsWith('INSERT INTO frotas.renave_uf_fee_configs')) {
            return { rows: [{ uf: params[1], serpro_op_fee_cents: params[2], integrator_fee_cents: params[3], detran_transfer_fee_cents: params[4], requires_local_inspection: params[5], local_notes: params[6], source_reference: params[7], verified_at: params[8] }], rowCount: 1 };
          }
          if (q.includes('FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND id = $2')) {
            return { rows: [{ id: params[1], person_type: 'PF', document: '52998224725', full_name: 'Pessoa Teste', phone: null, email: null, city: null, uf: null, role_tags: ['COMPRADOR'], created_at: '2026-01-01T00:00:00Z' }], rowCount: 1 };
          }
          if (q.includes('FROM frotas.renave_dealer_people')) return { rows: [], rowCount: 0 };
          if (q.startsWith('SELECT event_hash FROM frotas.audit_events')) return { rows: [], rowCount: 0 };
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query(sql, params) { return (await this.connect()).query(sql, params); },
  };
  return { log, authPools: { masterPool: appPool, appPool } };
}

async function bootPg(state) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2-pg-'));
  const { log, authPools } = makeAuthPools(state);
  const server = createFrotasServer(new FrotasStore(tmpDir), { authPools });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = (role, sub = 'usr-1') => signAuthToken({ sub, tenantId: '135', email: 'u@h2.local', name: 'U', role, cnpj: '55360360000196' });
  const call = (method, p, tk, body, withContract = true) =>
    rawFetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}`, ...(withContract ? { 'X-Frotas-App-Version': 'teste' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(withContract && body ? { ...body, contratoGaragem: 3 } : body),
    });
  return { log, call, token, close: () => new Promise((r) => server.close(r)) };
}

test('H2 D-83 (HTTP, pool simulado): gravacao relê papel e situacao dentro do withTenantContext; mudou ou inativou = 403 "entre de novo"', async () => {
  const state = { users: { 'usr-1': { role: 'ADMIN', ativo: true } } };
  const { log, call, token, close } = await bootPg(state);
  try {
    const U = '/api/v1/renave-dealer/uf-fees';
    // 1) tudo igual ao token: grava
    const ok = await call('PUT', U, token('ADMIN'), FEE);
    assert.equal(ok.status, 200, await ok.clone().text());
    const idxSelect = log.findIndex((l) => /^SELECT role, ativo FROM frotas\.usuarios/.test(l.sql));
    assert.ok(idxSelect > 0, 'a rota releu o usuario no banco');
    assert.deepEqual(log[idxSelect].params, ['usr-1']);
    // a leitura veio DENTRO do contexto de empresa: BEGIN -> SET LOCAL -> set_config antes do SELECT
    const before = log.slice(0, idxSelect).map((l) => l.sql);
    const iBegin = before.lastIndexOf('BEGIN');
    assert.ok(iBegin >= 0 && before.slice(iBegin).some((s) => /set_config\('app\.empresa_id'/.test(s)), 'withTenantContext antes do SELECT');
    assert.ok(log.some((l) => /INSERT INTO frotas\.renave_uf_fee_configs/.test(l.sql)));

    // 2) rebaixado no banco: o token de 8 h ainda diz ADMIN
    state.users['usr-1'].role = 'OPERATOR';
    log.length = 0;
    const down = await call('PUT', U, token('ADMIN'), FEE);
    assert.equal(down.status, 403);
    assert.equal((await down.json()).error, 'Seu acesso mudou. Entre de novo.');
    assert.ok(!log.some((l) => /INSERT INTO frotas\.renave_uf_fee_configs/.test(l.sql)), 'nada gravado');

    // 3) inativado
    state.users['usr-1'] = { role: 'ADMIN', ativo: false };
    assert.equal((await call('PUT', U, token('ADMIN'), FEE)).status, 403);

    // 4) apagado
    delete state.users['usr-1'];
    assert.equal((await call('PUT', U, token('ADMIN'), FEE)).status, 403);

    // 5) promovido no banco, mas o token e antigo (diz OPERATOR): vale a tabela do token, entao segue 403 ate entrar de novo
    state.users['usr-1'] = { role: 'ADMIN', ativo: true };
    assert.equal((await call('PUT', U, token('OPERATOR'), FEE)).status, 403);
  } finally {
    await close();
  }
});

test('H2 D-83 (HTTP, pool simulado): leitura sensivel (ficha da pessoa) tambem relê; leitura comum nao consulta usuarios; app antigo e recusado antes da releitura', async () => {
  const state = { users: { 'usr-1': { role: 'FLEET_MANAGER', ativo: true } } };
  const { log, call, token, close } = await bootPg(state);
  try {
    // ficha com o papel igual: CPF inteiro para o gerente
    const ficha = await call('GET', '/api/v1/renave-dealer/people/rnp_1', token('FLEET_MANAGER'), undefined, false);
    assert.equal(ficha.status, 200, await ficha.clone().text());
    assert.equal((await ficha.json()).document, '52998224725');
    // rebaixado no banco: 403 e nada de CPF
    state.users['usr-1'].role = 'OPERATOR';
    const down = await call('GET', '/api/v1/renave-dealer/people/rnp_1', token('FLEET_MANAGER'), undefined, false);
    assert.equal(down.status, 403);
    assert.ok(!(await down.text()).includes('52998224725'));
    // leitura comum (lista) nao consulta a tabela de usuarios
    log.length = 0;
    assert.equal((await call('GET', '/api/v1/renave-dealer/people', token('OPERATOR'), undefined, false)).status, 200);
    assert.ok(!log.some((l) => /FROM frotas\.usuarios/.test(l.sql)), 'leitura comum so confere o token');
    // exportacao (leitura sensivel, so ADMIN): papel mudou = 403 mesmo com token ADMIN
    state.users['usr-1'] = { role: 'FLEET_MANAGER', ativo: true };
    assert.equal((await call('GET', '/api/v1/renave-dealer/people/export', token('ADMIN'), undefined, false)).status, 403);
    // app antigo: 409 sem consultar o banco
    log.length = 0;
    const stale = await call('PUT', '/api/v1/renave-dealer/uf-fees', token('ADMIN'), FEE, false);
    assert.equal(stale.status, 409);
    assert.ok(!log.some((l) => /FROM frotas\.usuarios/.test(l.sql)));
  } finally {
    await close();
  }
});

test('H2 D-83 (funcao): recheckUserAccess compara papel do token com o do banco e exige usuario ativo', async () => {
  const pool = (row) => ({
    async connect() { return { async query(sql) { return /usuarios/.test(sql) ? { rows: row ? [row] : [], rowCount: row ? 1 : 0 } : { rows: [], rowCount: 0 }; }, release() {} }; },
    async query() { return { rows: [], rowCount: 0 }; },
  });
  assert.deepEqual(await recheckUserAccess(pool({ role: 'ADMIN', ativo: true }), 1, 'u', 'ADMIN'), { ok: true });
  assert.equal((await recheckUserAccess(pool({ role: 'OPERATOR', ativo: true }), 1, 'u', 'ADMIN')).ok, false);
  assert.equal((await recheckUserAccess(pool({ role: 'ADMIN', ativo: false }), 1, 'u', 'ADMIN')).ok, false);
  assert.equal((await recheckUserAccess(pool(null), 1, 'u', 'ADMIN')).ok, false);
  const denied = await recheckUserAccess(pool(null), 1, 'u', 'ADMIN');
  assert.equal(denied.error, 'Seu acesso mudou. Entre de novo.');
});
