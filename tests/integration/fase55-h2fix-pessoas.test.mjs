import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { GARAGE_ROUTE_POLICIES, findRoutePolicy } from '../../apps/api/src/infra/garage-authz.ts';
import { maskPersonDocument } from '../../packages/shared-domain/src/personal-data.ts';
import { boot } from './fase53-h1-helpers.mjs';
import { rawFetch } from './_garage-contract.mjs';

// H2-fix do v6: I-2 (consulta de pessoa pelo documento, sem sobrescrever em silencio) e M-2 (todo documento de 11 digitos mascarado).

const CPF = '52998224725';
const CNPJ = '11222333000181';
const L = '/api/v1/renave-dealer/people/lookup';
const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');

test('H2-fix M-2: documento de 11 digitos e mascarado qualquer que seja o tipo da pessoa', () => {
  assert.equal(maskPersonDocument('PJ', CPF), '***.***.247-25');
  assert.equal(maskPersonDocument('PJ', '529.982.247-25'), '***.***.247-25');
  assert.equal(maskPersonDocument('PF', CPF), '***.***.247-25');
  assert.equal(maskPersonDocument('PJ', CNPJ), CNPJ, 'CNPJ e publico');
  assert.equal(maskPersonDocument('PJ', '12ABC34501DE35'), '12ABC34501DE35', 'CNPJ alfanumerico segue inteiro');
});

test('H2-fix I-2: a consulta esta na tabela de papeis (todos), por POST e sem ser gravacao', () => {
  const p = findRoutePolicy(GARAGE_ROUTE_POLICIES, 'POST', 'people/lookup');
  assert.equal(p?.template, 'people/lookup');
  assert.deepEqual([...p.roles], ['OPERATOR', 'FLEET_MANAGER', 'ADMIN']);
  assert.equal(p.write, false);
  assert.equal(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'GET', 'people/lookup')?.template, 'people/:id', 'o documento nunca vai na URL');
});

test('H2-fix I-2 (HTTP, memoria): a consulta devolve so id, nome, tipo e documento mascarado, para todos os papeis', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2fix_${stamp}`;
    await activate(tenant);
    const [op, mgr, adm] = [tok(tenant, 'OPERATOR'), tok(tenant, 'FLEET_MANAGER'), tok(tenant, 'ADMIN')];
    const pf = await api('POST', '/api/v1/renave-dealer/people', op, { personType: 'PF', document: CPF, fullName: 'Joao da Silva', phone: '81999990000', roleTags: ['VENDEDOR'] });
    assert.equal(pf.status, 201);
    assert.equal((await api('POST', '/api/v1/renave-dealer/people', adm, { personType: 'PJ', document: CNPJ, fullName: 'Empresa Teste LTDA' })).status, 201);

    for (const t of [op, mgr, adm]) {
      for (const documento of [CPF, '529.982.247-25']) {
        const r = await api('POST', L, t, { documento });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body, { encontrada: true, pessoa: { id: pf.body.id, fullName: 'Joao da Silva', personType: 'PF', document: '***.***.247-25' } });
      }
    }
    const pj = await api('POST', L, op, { documento: '11.222.333/0001-81' });
    assert.equal(pj.body.pessoa.document, CNPJ);
    assert.deepEqual((await api('POST', L, op, { documento: '11144477735' })).body, { encontrada: false });
    // numero incompleto (ou nome) nao e consulta: 422 sem eco
    for (const documento of ['529982247', 'Joao', '', 52998224725]) {
      const r = await api('POST', L, op, { documento });
      assert.equal(r.status, 422, JSON.stringify(documento));
      assert.ok(!JSON.stringify(r.body).includes('529982247'));
    }
    // outra empresa nao enxerga
    const other = `tnt_h2fix_b_${stamp}`;
    await activate(other);
    assert.deepEqual((await api('POST', L, tok(other, 'ADMIN'), { documento: CPF })).body, { encontrada: false });
    // consultar nao altera o cadastro
    const ficha = await api('GET', `/api/v1/renave-dealer/people/${pf.body.id}`, mgr);
    assert.equal(ficha.body.fullName, 'Joao da Silva');
    assert.deepEqual(ficha.body.roleTags, ['VENDEDOR']);
  } finally {
    await close();
  }
});

test('H2-fix I-2 (HTTP, pool simulado): consulta dentro do withTenantContext, sem gravar nada (nem WORM) e sem pedir o marcador', async () => {
  const log = [];
  const appPool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          log.push({ sql: q, params });
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) return { rows: [{ role: 'OPERATOR', ativo: true }], rowCount: 1 };
          if (q.includes('FROM frotas.company_settings')) {
            return { rows: [{ empresa_id: 135, business_profile: 'GARAGEM_RENAVE', dealer_cnae_principal: '4511-1/02', dealer_uf: 'PE', renave_integrator_provider: 'SERPRO_HOMOLOG', show_dealer_prep_costs: true, updated_at: new Date().toISOString() }], rowCount: 1 };
          }
          if (q.includes('FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND document = $2')) {
            return { rows: [{ id: 'rnp_1', person_type: 'PJ', document: params[1], full_name: 'Pessoa Antiga', phone: '81999990000', email: 'a@b.c', role_tags: ['VENDEDOR'], created_at: '2026-01-01T00:00:00Z' }], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query(sql, params) { return (await this.connect()).query(sql, params); },
  };
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2fix-p-'))), { authPools: { masterPool: appPool, appPool } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const token = signAuthToken({ sub: 'usr-1', tenantId: '135', email: 'u@h2fix.local', name: 'U', role: 'OPERATOR', cnpj: '55360360000196' });
    const res = await rawFetch(`http://127.0.0.1:${server.address().port}${L}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ documento: '529.982.247-25' }),
    });
    assert.equal(res.status, 200, await res.clone().text());
    assert.deepEqual(await res.json(), { encontrada: true, pessoa: { id: 'rnp_1', fullName: 'Pessoa Antiga', personType: 'PJ', document: '***.***.247-25' } });
    const i = log.findIndex((l) => /AND document = \$2/.test(l.sql));
    assert.deepEqual(log[i].params, [135, CPF]);
    const before = log.slice(0, i).map((l) => l.sql);
    const iBegin = before.lastIndexOf('BEGIN');
    assert.ok(iBegin >= 0 && before.slice(iBegin).some((s) => /set_config\('app\.empresa_id'/.test(s)), 'withTenantContext antes do SELECT');
    assert.ok(!log.some((l) => /^(INSERT|UPDATE|DELETE)\b|audit_events/.test(l.sql)), 'nada gravado, nada na trilha');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('H2-fix I-2 (tela): busca por documento e cadastro novo passam pela consulta antes de gravar', () => {
  const client = read('apps/web/src/lib/apiClient.ts');
  const fn = client.slice(client.indexOf('export function lookupRenaveDealerPersonApi'));
  assert.match(fn.slice(0, 500), /'\/api\/v1\/renave-dealer\/people\/lookup'/);
  assert.match(fn.slice(0, 500), /method: 'POST'/);
  assert.match(fn.slice(0, 500), /body: JSON\.stringify\(\{ documento \}\)/);
  const crud = read('apps/web/src/components/renave/GaragePeopleCrud.tsx');
  const save = crud.slice(crud.indexOf('const handleSaveForm'), crud.indexOf('const columns'));
  const iLookup = save.indexOf('lookupRenaveDealerPersonApi(');
  const iUpsert = save.indexOf('upsertRenaveDealerPersonApi(');
  assert.ok(iLookup > 0 && iUpsert > iLookup, 'consulta antes de salvar');
  assert.match(save, /Já cadastrado/);
  assert.match(crud.slice(0, crud.indexOf('const handleSaveForm')), /lookupRenaveDealerPersonApi\(/, 'a busca usa a consulta');
  // documento mascarado (inclusive PJ antiga de 11 digitos) nunca vira campo de edicao: abre a ficha
  assert.match(crud, /row\.document\.includes\('\*'\)/);
});
