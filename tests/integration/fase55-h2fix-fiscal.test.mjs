import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { createInMemoryFiscalStore, createLocalFiscalRepo, handleFiscalRoute } from '../../apps/api/src/infra/fiscal-documents.ts';
import { STORE, key } from './_fiscal-fixtures.mjs';

// H2-fix do v6: M-1 (Fiscal nega por padrao) e I-3 (D-83 no Fiscal: papel e situacao relidos no banco).

test('H2-fix M-1: rota do Fiscal fora da tabela de papeis responde 404 sem chegar ao despachante', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't55m');
  for (const [method, route] of [['POST', 'documents/fd_1/unlink'], ['DELETE', 'documents/fd_1'], ['GET', 'inventada'], ['PUT', 'documents'], ['POST', 'rules/r1']]) {
    let out = null;
    let read = false;
    const handled = await handleFiscalRoute({
      method, pathname: `/api/v1/fiscal/${route}`, query: new URLSearchParams(), actor: { id: 'u', role: 'ADMIN' }, storeDocument: STORE, repo, port: null,
      readBody: async () => { read = true; return {}; }, send: (status, body) => { out = { status, body }; },
    });
    assert.equal(handled, true, `${method} ${route}`);
    assert.equal(out?.status, 404, `${method} ${route}`);
    assert.equal(read, false);
  }
});

const CHANGED = 'Seu acesso mudou. Entre de novo.';
const DOC_ROW = {
  id: 'fdoc_1', access_key: key('55', 5601), key_model: '55', direction: 'SAIDA', origin: 'DIGITADA', has_xml: false, created_by: 'u',
  recipient_document: '52998224725', recipient_name: 'Comprador', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
  stock_vehicle_id: null, operation_id: null, asset_kind: null, asset_id: null,
};

async function bootPg(state) {
  const log = [];
  const appPool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          log.push({ sql: q, params });
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) {
            if (state.fail) throw new Error('banco indisponivel');
            const u = state.user;
            return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
          }
          if (/count\(\*\)/i.test(q) && q.includes('fiscal_documents')) return { rows: [{ total: 1, n: 1 }], rowCount: 1 };
          if (q.includes('FROM frotas.fiscal_documents')) return { rows: [DOC_ROW], rowCount: 1 };
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query(sql, params) { return (await this.connect()).query(sql, params); },
  };
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2fix-f-'))), { authPools: { masterPool: appPool, appPool } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = (role) => signAuthToken({ sub: 'usr-1', tenantId: '135', email: 'u@h2fix.local', name: 'U', role, cnpj: STORE });
  const call = async (method, p, role, body) => {
    const res = await fetch(`${baseUrl}/api/v1/fiscal/${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(role)}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, text: await res.text() };
  };
  return { log, call, close: () => new Promise((r) => server.close(r)) };
}

const READS = ['documents', 'documents/fdoc_1', 'reconciliation', 'rules', 'rules/resolve?operation=X&originUf=PE&destUf=PE&regime=SIMPLES_NACIONAL&counterparty=PF'];
const WRITES = [['POST', 'documents'], ['POST', 'documents/import-xml'], ['POST', 'documents/fdoc_1/direction'], ['PUT', 'documents/fdoc_1/link'],
  ['POST', 'rules'], ['PUT', 'rules/r1'], ['POST', 'rules/r1/approve'], ['POST', 'rules/r1/revoke'], ['POST', 'rules/r1/new-version']];
const touched = (log) => log.filter((l) => /frotas\.fiscal_|audit_events/.test(l.sql));

test('H2-fix I-3 (HTTP, pool simulado): gerente ou dono rebaixado, inativado ou apagado nao le CPF nem grava no Fiscal', async () => {
  const state = { user: { role: 'FLEET_MANAGER', ativo: true } };
  const { log, call, close } = await bootPg(state);
  try {
    // tudo igual ao token: le o CPF inteiro, e a releitura vem dentro do withTenantContext
    const ok = await call('GET', 'documents/fdoc_1', 'FLEET_MANAGER');
    assert.equal(ok.status, 200, ok.text);
    assert.ok(ok.text.includes('52998224725'));
    const i = log.findIndex((l) => /^SELECT role, ativo FROM frotas\.usuarios/.test(l.sql));
    assert.ok(i > 0, 'a rota releu o usuario');
    assert.deepEqual(log[i].params, ['usr-1']);
    const before = log.slice(0, i).map((l) => l.sql);
    assert.ok(before.slice(before.lastIndexOf('BEGIN')).some((s) => /set_config\('app\.empresa_id'/.test(s)));

    for (const user of [{ role: 'OPERATOR', ativo: true }, { role: 'FLEET_MANAGER', ativo: false }, null]) {
      state.user = user;
      for (const [method, p, role] of [...READS.map((r) => ['GET', r, 'FLEET_MANAGER']), ...READS.map((r) => ['GET', r, 'ADMIN']), ...WRITES.map(([m, r]) => [m, r, 'ADMIN'])]) {
        log.length = 0;
        const r = await call(method, p, role, method === 'GET' ? undefined : {});
        const label = `${JSON.stringify(user)} ${role} ${method} ${p} -> ${r.status} ${r.text}`;
        assert.equal(r.status, 403, label);
        assert.equal(JSON.parse(r.text).error, CHANGED, label);
        assert.deepEqual(touched(log), [], label);
      }
    }
  } finally {
    await close();
  }
});

test('H2-fix I-3: falha na releitura fecha a porta; GET do balcao (sempre mascarado) segue o token', async () => {
  const state = { user: null, fail: true };
  const { log, call, close } = await bootPg(state);
  try {
    const down = await call('GET', 'documents/fdoc_1', 'ADMIN');
    assert.ok(down.status >= 400, `${down.status} ${down.text}`);
    assert.ok(!down.text.includes('52998224725'));
    assert.deepEqual(touched(log), []);
    log.length = 0;
    const op = await call('GET', 'documents/fdoc_1', 'OPERATOR');
    assert.equal(op.status, 200, op.text);
    assert.ok(!op.text.includes('52998224725'));
    assert.ok(op.text.includes('***.***.247-25'));
    assert.ok(!log.some((l) => /frotas\.usuarios/.test(l.sql)));
  } finally {
    await close();
  }
});
