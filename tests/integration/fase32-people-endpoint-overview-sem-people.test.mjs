import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { listDealerPeoplePg, createInMemoryRenaveDealerService } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

async function boot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-a22-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tok = (tenantId, role = 'ADMIN') => signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@a22.local`, name: role });
  const api = async (method, p, token, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { api, tok, stamp: Date.now(), close: () => new Promise((r) => server.close(r)) };
}

test('Fase 32 (A-22): GET /people dedicado; /overview sem people; guarda de modulo e isolamento', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    // nicho Frota: 403 (mesma guarda de modulo)
    assert.equal((await api('GET', '/api/v1/renave-dealer/people', tok(`tnt_a22_frota_${stamp}`))).status, 403);

    const a = `tnt_a22_a_${stamp}`;
    const b = `tnt_a22_b_${stamp}`;
    for (const t of [a, b]) {
      const r = await api('PUT', '/api/v1/settings/company', tok(t), { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
      assert.equal(r.status, 200);
    }
    const ta = tok(a);
    const empty = await api('GET', '/api/v1/renave-dealer/people', ta);
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body, []);

    const mk = (doc, name) => api('POST', '/api/v1/renave-dealer/people', ta, { personType: 'PF', document: doc, fullName: name, roleTags: ['COMPRADOR'] });
    assert.equal((await mk('52998224725', 'Zeca Silva')).status, 201);
    assert.equal((await mk('11144477735', 'Ana Souza')).status, 201);

    const list = await api('GET', '/api/v1/renave-dealer/people', tok(a, 'OPERATOR'));
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.map((p) => p.fullName), ['Ana Souza', 'Zeca Silva']);
    for (const k of ['id', 'personType', 'document', 'fullName', 'phone', 'email', 'city', 'uf', 'roleTags', 'createdAt']) {
      assert.ok(k in list.body[0], `campo ${k}`);
    }
    // outra empresa nao ve
    assert.deepEqual((await api('GET', '/api/v1/renave-dealer/people', tok(b))).body, []);

    const ov = (await api('GET', '/api/v1/renave-dealer/overview', ta)).body;
    assert.equal('people' in ov, false, '/overview nao carrega pessoas');
    assert.equal(JSON.stringify(ov).includes('Zeca Silva'), false);
    assert.ok(Array.isArray(ov.vehicles));
  } finally {
    await close();
  }
});

test('Fase 32 (A-22): listDealerPeoplePg le so pela conexao com contexto da empresa; servico local nao poe people no overview', async () => {
  const calls = [];
  const client = {
    release() {},
    async query(sql, params) {
      calls.push(String(sql));
      if (/FROM frotas\.renave_dealer_people WHERE empresa_id = \$1 ORDER BY full_name ASC/.test(sql)) {
        assert.deepEqual(params, [7]);
        return { rows: [{ id: 'rnp_1', person_type: 'PF', document: '52998224725', full_name: 'Zeca', roles_tags: [], created_at: '2026-01-01T00:00:00Z' }] };
      }
      return { rows: [] };
    },
  };
  const list = await listDealerPeoplePg({ connect: async () => client, query: client.query }, 7);
  assert.equal(list.length, 1);
  assert.equal(list[0].fullName, 'Zeca');
  assert.ok(calls.some((c) => /set_config\('app\.empresa_id'/.test(c)), 'RLS via withTenantContext');

  const svc = createInMemoryRenaveDealerService();
  svc.upsertPerson('t', { personType: 'PF', document: '52998224725', fullName: 'Zeca' });
  assert.equal('people' in svc.getOverview('t', 'PE', null, 'SERPRO_HOMOLOG'), false);
  assert.equal(svc.getPeople('t').length, 1);
});

test('Fase 32 (A-22): as telas usam o endpoint proprio, nao o overview', () => {
  const crud = fs.readFileSync('apps/web/src/components/renave/GaragePeopleCrud.tsx', 'utf8');
  const ops = fs.readFileSync('apps/web/src/components/renave/GarageOperationsViews.tsx', 'utf8');
  const client = fs.readFileSync('apps/web/src/lib/apiClient.ts', 'utf8');
  assert.ok(crud.includes('fetchRenaveDealerPeopleApi') && !/ov\.people/.test(crud));
  assert.ok(ops.includes('fetchRenaveDealerPeopleApi') && !/data\??\.people/.test(ops));
  assert.ok(client.includes("'/api/v1/renave-dealer/people'"));
  assert.equal(/people:\s*RenaveDealerPersonApi\[\]/.test(client.split('export interface RenaveDealerOverviewApi')[1].split('export ')[0]), false, 'tipo do overview sem people');
});
