import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { createInMemoryFiscalStore, createLocalFiscalRepo, handleFiscalRoute } from '../../apps/api/src/infra/fiscal-documents.ts';
import { checkReason, reasonContainsPersonalDocument } from '../../packages/shared-domain/src/personal-data.ts';
import { isValidCnpj, isValidCpf } from '../../packages/shared-domain/src/value-objects/br-validators.ts';
import { STORE, key } from './_fiscal-fixtures.mjs';

// H2-fix do v6: I-1 (motivo sem documento em TODA rota com motivo livre, D-66r) e M-3 (falso positivo do detector).

const CPF = '52998224725'; // DV valido
const CNPJ_ALFA = '12ABC34501DE35'; // CNPJ alfanumerico de DV valido

test('H2-fix M-3: lista de valores separados por traco com espacos passa', () => {
  for (const t of [
    'Tabela 85.000 - 80.000 - 75.500 negociado',
    'Ofertas 85.000 – 80.000 – 75.500, fechou na ultima',
    'Parcelas 1.500 - 1.450 - 1.400 - 1.350 combinadas',
  ]) {
    assert.equal(reasonContainsPersonalDocument(t), false, `deveria aceitar: ${t}`);
    assert.equal(checkReason(t, 'Teste').ok, true, t);
  }
});

test('H2-fix M-3: CPF e CNPJ reais continuam recusados, com e sem pontuacao (inclusive CNPJ alfanumerico)', () => {
  assert.ok(isValidCpf(CPF) && isValidCnpj('11222333000181') && isValidCnpj(CNPJ_ALFA));
  for (const t of [
    CPF, '529.982.247-25', '529 982 247 25', '529.982.247 - 25', '529 - 982 - 247 - 25', '529 . 982 . 247 - 25',
    'lote 100 - 529.982.247-25 - ok', 'valor 100 529.982.247 - 25', 'Tabela 85.000 - 80.000 - CPF 529.982.247-25',
    '11222333000181', '11.222.333/0001-81', '11.222.333 / 0001 - 81', '11 222 333 0001 81',
    CNPJ_ALFA, '12.ABC.345/01DE-35', 'empresa 12.abc.345/01de-35.',
    // D-66r: 11 ou 14 digitos ignorando pontuacao seguem recusados mesmo sem DV valido
    '12345678900', '123.456.789-00', '12345678000199',
  ]) {
    assert.equal(reasonContainsPersonalDocument(t), true, `deveria recusar: ${t}`);
  }
});

const call = async (repo, method, pathname, body) => {
  const out = { status: null, body: null };
  await handleFiscalRoute({
    method, pathname, query: new URLSearchParams(), actor: { id: 'usr_a', role: 'ADMIN' }, storeDocument: STORE, repo, port: null,
    readBody: async () => body ?? {}, send: (status, b) => { out.status = status; out.body = b; },
  });
  return out;
};
const RULE = { operationType: 'OPERACAO_TESTE', originUf: 'PE', destinationUf: 'PE', taxRegime: 'SIMPLES_NACIONAL', counterpartyType: 'PF', cfop: '5102', icmsCsosn: '102' };
const refused = (r, message = /não pode conter CPF, CNPJ, telefone ou outro número longo/) => {
  assert.equal(r.status, 422, JSON.stringify(r.body));
  assert.match(r.body.error, message);
  assert.ok(!JSON.stringify(r.body).includes('247'), 'a recusa nao ecoa o documento');
};

test('H2-fix I-1: correcao de direcao recusa motivo com documento; nada muda e nada vai para a trilha', async () => {
  const store = createInMemoryFiscalStore();
  const repo = createLocalFiscalRepo(store, 't55');
  const id = (await call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', 5501), direction: 'SAIDA' })).body.documento.id;
  const P = `/api/v1/fiscal/documents/${id}/direction`;
  for (const reason of [`NF da cliente 529.982.247-25 veio como entrada`, `NF do cliente ${CPF} veio errada`]) {
    refused(await call(repo, 'POST', P, { direction: 'ENTRADA', reason }));
  }
  assert.equal((await repo.getDocument(id)).direction, 'SAIDA');
  assert.equal(store.worm.length, 0);
  assert.equal((await call(repo, 'POST', P, { direction: 'ENTRADA', reason: 'Digitei a direcao errada no cadastro' })).status, 200);
});

test('H2-fix I-1: revogacao de regra recusa motivo com documento; a regra segue aprovada', async () => {
  const store = createInMemoryFiscalStore();
  const repo = createLocalFiscalRepo(store, 't55r');
  const id = (await call(repo, 'POST', '/api/v1/fiscal/rules', RULE)).body.id;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const appr = await call(repo, 'POST', `/api/v1/fiscal/rules/${id}/approve`, { accountantName: 'Maria', accountantRegistration: 'CRC-PE 1', validFrom: today });
  assert.equal(appr.status, 200, JSON.stringify(appr.body));
  const P = `/api/v1/fiscal/rules/${id}/revoke`;
  refused(await call(repo, 'POST', P, { reason: `pedido do contador, CPF ${CPF}` }));
  assert.equal((await repo.getRule(id)).status, 'APROVADA');
  assert.equal((await repo.getRule(id)).revocationReason, null);
  const ok = await call(repo, 'POST', P, { reason: 'pedido do contador' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.revocationReason, 'pedido do contador');
});

// ---------------- outras rotas com motivo livre que vao para a trilha: multas (frota) e link publico ----------------
async function bootPg() {
  const log = [];
  const appPool = {
    async connect() {
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          log.push({ sql: q, params });
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) return { rows: [{ role: 'ADMIN', ativo: true }], rowCount: 1 };
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query(sql, params) { return (await this.connect()).query(sql, params); },
  };
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2fix-m-'))), { authPools: { masterPool: appPool, appPool } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const token = signAuthToken({ sub: 'usr-1', tenantId: '135', email: 'u@h2fix.local', name: 'U', role: 'ADMIN', cnpj: '55360360000196' });
  const post = async (p, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Frotas-App-Version': 'teste' },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { log, post, close: () => new Promise((r) => server.close(r)) };
}

test('H2-fix I-1: contestacao e cancelamento de multa e contestacao pelo link publico recusam motivo com documento antes do banco', async () => {
  const { log, post, close } = await bootPg();
  try {
    for (const [p, body] of [
      ['/api/v1/fines/fin_1/contest', { reason: `quem dirigia era o CPF ${CPF}` }],
      ['/api/v1/fines/fin_1/cancel', { reason: 'auto do CPF 529.982.247-25 em duplicidade' }],
      ['/api/v1/public/m/tok123/decide', { decision: 'CONTESTED', cpfLast4: '4725', contestReason: `nao era eu, meu CPF e ${CPF}` }],
    ]) {
      log.length = 0;
      // o link publico fala so de CPF/CNPJ (decisao da direcao)
      refused(await post(p, body), p.includes('/public/') ? /não pode conter CPF ou CNPJ\./ : undefined);
      assert.deepEqual(log.filter((l) => /traffic_fines|audit_events|driver_nomination_terms/.test(l.sql) && !/^SELECT COUNT/.test(l.sql)).map((l) => l.sql), [], `${p}: nada lido nem gravado`);
    }
    // motivo limpo passa pela conferencia e segue para a regra da rota (multa inexistente no pool simulado)
    log.length = 0;
    const clean = await post('/api/v1/fines/fin_1/cancel', { reason: 'Auto lancado em duplicidade' });
    assert.ok(log.some((l) => /FROM frotas\.traffic_fines WHERE id/.test(l.sql)), JSON.stringify(clean));
  } finally {
    await close();
  }
});
