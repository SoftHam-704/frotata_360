import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createInMemoryFiscalStore, createLocalFiscalRepo, createPgFiscalRepo, handleFiscalRoute, buildReconciliation, insertDeclaredDocument, todayBr,
  RECONCILIATION_MAX_DOCS, FiscalError,
} from '../../apps/api/src/infra/fiscal-documents.ts';
import { recordGarageDocumentTx } from '../../apps/api/src/infra/fiscal-garage-adapter.ts';
import { STORE, OTHER, key, nfeXml } from './_fiscal-fixtures.mjs';

/** Auditoria adversarial pos-G7 (modulo fiscal): cada teste abaixo falhava ANTES da correcao correspondente. */

const mkCtx = (over = {}) => {
  const out = { status: null, body: null };
  const ctx = {
    method: 'GET', pathname: '/api/v1/fiscal/documents', query: new URLSearchParams(), actor: { id: 'usr_a', role: 'ADMIN' }, storeDocument: STORE,
    repo: createLocalFiscalRepo(createInMemoryFiscalStore(), 'tnt_a34'), port: null, readBody: async () => ({}), send: (status, body) => { out.status = status; out.body = body; }, ...over,
  };
  return { ctx, out };
};
const call = async (repo, method, pathname, body, over = {}) => {
  const { ctx, out } = mkCtx({ repo, method, pathname, readBody: async () => body ?? {}, ...over });
  await handleFiscalRoute(ctx);
  return { status: out.status, body: out.body };
};
const day = (n) => new Date(Date.parse(`${todayBr()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const AP = { accountantName: 'Maria', accountantRegistration: 'CRC-PE 1' };
const comboA = { operationType: 'VENDA_USADO', originUf: 'SP', destinationUf: 'SP', taxRegime: 'SIMPLES_NACIONAL', counterpartyType: 'PF' };
const tick = () => new Promise((r) => setImmediate(r));

async function approvedRuleA(repo) {
  const a = (await call(repo, 'POST', '/api/v1/fiscal/rules', { ...comboA, cfop: '5102', icmsCsosn: '102', validFrom: day(0) })).body;
  const ap = await call(repo, 'POST', `/api/v1/fiscal/rules/${a.id}/approve`, AP);
  assert.equal(ap.status, 200, JSON.stringify(ap.body));
  return a;
}

// ---------------------------------------------------------------------------
// Item 1 — nova versao nao troca a combinacao
// ---------------------------------------------------------------------------
test('Fase 34 (item 1): nova versao e PUT de rascunho nao mudam a combinacao; approve recusa combinacao diferente da anterior (local)', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't1');
  const a = await approvedRuleA(repo);
  const asManager = { actor: { id: 'usr_m', role: 'FLEET_MANAGER' } };
  // (a) cenario do revisor: troca de operacao e destino na nova versao
  const bad = await call(repo, 'POST', `/api/v1/fiscal/rules/${a.id}/new-version`, { operationType: 'COMPRA_USADO', destinationUf: 'RJ', cfop: '1102', icmsCsosn: '102', validFrom: day(1) }, asManager);
  assert.equal(bad.status, 422, JSON.stringify(bad.body));
  assert.match(bad.body.error, /combinacao/);
  for (const [k, v] of Object.entries({ originUf: 'RJ', destinationUf: 'RJ', taxRegime: 'LUCRO_REAL', counterpartyType: 'PJ', operationType: 'OUTRA' })) {
    assert.equal((await call(repo, 'POST', `/api/v1/fiscal/rules/${a.id}/new-version`, { [k]: v, validFrom: day(1) }, asManager)).status, 422, k);
  }
  assert.equal((await repo.listRules({ status: null, limit: 50, offset: 0 })).total, 1, 'nenhum rascunho criado');
  // mandar a MESMA combinacao (ou omitir) segue valido; so cfop/icms/vigencia mudam
  const same = await call(repo, 'POST', `/api/v1/fiscal/rules/${a.id}/new-version`, { ...comboA, cfop: '5405', validFrom: day(1) }, asManager);
  assert.equal(same.status, 201, JSON.stringify(same.body));
  assert.equal(same.body.destinationUf, 'SP');
  assert.equal(same.body.cfop, '5405');
  // (b) PUT do rascunho com previousRuleId nao troca a combinacao
  const put = await call(repo, 'PUT', `/api/v1/fiscal/rules/${same.body.id}`, { operationType: 'COMPRA_USADO', destinationUf: 'RJ' }, asManager);
  assert.equal(put.status, 422, JSON.stringify(put.body));
  assert.equal((await call(repo, 'PUT', `/api/v1/fiscal/rules/${same.body.id}`, { cfop: '5102', icmsCsosn: '102' }, asManager)).status, 200);
  // (c) rascunho legado/forjado: aprovar recusa antes de encerrar a anterior
  const forged = await repo.insertRule({ ...comboA, operationType: 'COMPRA_USADO', destinationUf: 'RJ', cfop: '1102', icmsCst: null, icmsCsosn: '102', notes: null,
    validFrom: day(1), validTo: null, id: 'frule_forged', version: 1, previousRuleId: a.id, actor: 'usr_m' });
  assert.notEqual(forged, 'CONFLITO');
  const ap = await call(repo, 'POST', '/api/v1/fiscal/rules/frule_forged/approve', AP);
  assert.equal(ap.status, 409, JSON.stringify(ap.body));
  assert.match(ap.body.error, /combinacao/);
  assert.equal((await repo.getRule(a.id)).validTo, null, 'regra A continua aberta');
  assert.equal((await repo.resolve(comboA, todayBr()))?.id, a.id);
});

function fakeRulePool(rows, { clash = [] } = {}) {
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
    sqls.push({ text, p });
    if (/FROM frotas\.fiscal_rule_matrix WHERE empresa_id = \$1 AND id = \$2/.test(text)) return { rows: [rows[p[1]]].filter(Boolean) };
    if (/SELECT id FROM frotas\.fiscal_rule_matrix/.test(text)) return { rows: clash };
    if (/RETURNING id/.test(text)) return { rows: [{ id: p[1] }] };
    return { rows: [] };
  } }) };
  return { pool, sqls };
}
const ruleRow = (over) => ({ id: 'r1', fiscal_operation_type: 'VENDA_USADO', origin_uf: 'SP', destination_uf: 'SP', tax_regime: 'SIMPLES_NACIONAL', counterparty_type: 'PF', version: 1,
  previous_rule_id: null, valid_from: '2026-12-01', valid_to: null, cfop: '5102', icms_csosn: '102', status: 'APROVADA', created_by_user_id: 'u', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...over });

test('Fase 34 (item 1, PG simulado): approve recusa combinacao diferente da anterior ANTES de encerrar qualquer regra', async () => {
  const rows = { A: ruleRow({ id: 'A' }), B: ruleRow({ id: 'B', fiscal_operation_type: 'COMPRA_USADO', destination_uf: 'RJ', status: 'RASCUNHO', version: 2, previous_rule_id: 'A', valid_from: '2027-01-10' }) };
  const { pool, sqls } = fakeRulePool(rows);
  await assert.rejects(createPgFiscalRepo(pool, 7).approve('B', { actor: 'u', accountantName: 'M', accountantRegistration: 'C', validFrom: '2027-01-10' }),
    (e) => e instanceof FiscalError && e.statusCode === 409 && /combinacao/.test(e.message));
  assert.ok(!sqls.some((s) => /SET valid_to = \$3/.test(s.text)), 'nao encerrou a anterior');
  assert.ok(!sqls.some((s) => /SET status = 'APROVADA'/.test(s.text)), 'nao aprovou');
});

// ---------------------------------------------------------------------------
// Item 4 — aprovacoes concorrentes da mesma combinacao
// ---------------------------------------------------------------------------
test('Fase 34 (item 4, PG simulado): approve toma o advisory lock da combinacao do tenant ANTES da checagem de choque', async () => {
  const rows = { B: ruleRow({ id: 'B', status: 'RASCUNHO', valid_from: '2027-01-10' }) };
  const { pool, sqls } = fakeRulePool(rows, { clash: [{ id: 'outra' }] });
  await assert.rejects(createPgFiscalRepo(pool, 7).approve('B', { actor: 'u', accountantName: 'M', accountantRegistration: 'C', validFrom: '2027-01-10' }), (e) => e.statusCode === 409);
  const lockAt = sqls.findIndex((s) => /pg_advisory_xact_lock\(hashtextextended\(/.test(s.text));
  const clashAt = sqls.findIndex((s) => /SELECT id FROM frotas\.fiscal_rule_matrix/.test(s.text));
  assert.ok(lockAt >= 0, 'lock tomado');
  assert.ok(clashAt > lockAt, 'lock antes do SELECT de choque');
  const keyParam = String(sqls[lockAt].p[0]);
  assert.match(keyParam, /^7\|VENDA_USADO\|SP\|SP\|SIMPLES_NACIONAL\|PF$/);
  // combinacoes diferentes => chaves diferentes; tenants diferentes tambem
  const other = fakeRulePool({ B: ruleRow({ id: 'B', status: 'RASCUNHO', destination_uf: 'RJ' }) }, { clash: [{ id: 'x' }] });
  await assert.rejects(createPgFiscalRepo(other.pool, 8).approve('B', { actor: 'u', accountantName: 'M', accountantRegistration: 'C', validFrom: '2027-01-10' }), (e) => e.statusCode === 409);
  assert.notEqual(String(other.sqls.find((s) => /pg_advisory_xact_lock\(hashtextextended\(/.test(s.text)).p[0]), keyParam);
});

// ---------------------------------------------------------------------------
// Item 2 — chave repetida nao grava vinculo
// ---------------------------------------------------------------------------
const stubPort = { validateLink: async () => ({ avisos: [] }), assetExists: async () => true, loadReconciliationSeeds: async () => [] };

test('Fase 34 (item 2): POST com chave de XML ja importado = 409 e o documento segue sem vinculo (local)', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't2');
  const k = key('55', 6001);
  const imp = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k) }] });
  assert.equal(imp.status, 200);
  const id = imp.body.resultados[0].documento.id;
  assert.equal(imp.body.resultados[0].documento.direction, 'SAIDA');
  const post = await call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: k, direction: 'ENTRADA', assetId: 'veh_1' }, { port: stubPort });
  assert.equal(post.status, 409);
  const doc = await repo.getDocument(id);
  assert.equal(doc.linkedAssetId, null);
  assert.equal(doc.linkedOperationId, null);
  assert.equal(doc.direction, 'SAIDA');
});

test('Fase 34 (item 2, PG simulado): chave repetida no POST nao emite nenhuma escrita alem do INSERT ... DO NOTHING', async () => {
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text) => {
    sqls.push(text);
    if (/SELECT d\.id, d\.origin/.test(text)) return { rows: [{ id: 'fdoc_x', origin: 'XML_IMPORTADO', direction: 'SAIDA', status: 'AUTORIZADA', issuer_document: STORE, stock_vehicle_id: null, operation_id: null, has_xml: true }] };
    return { rows: [] };
  } }) };
  const post = await call(createPgFiscalRepo(pool, 7), 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', 6002), direction: 'ENTRADA', assetId: 'veh_1' }, { port: stubPort });
  assert.equal(post.status, 409);
  assert.ok(!sqls.some((t) => /^\s*UPDATE/.test(t)), 'nenhum UPDATE');
});

test('Fase 34 (item 2): adaptador da garagem com direcao diferente da do documento existente NAO liga e devolve o conflito, sem lancar (PG); local: nucleo recusa o vinculo', async () => {
  const k = key('55', 6003);
  const sqls = [];
  const client = { query: async (text) => {
    sqls.push(text);
    if (/^SELECT id, direction/.test(text)) return { rows: [{ id: 'fdoc_exist', direction: 'SAIDA' }] };
    return { rows: [] };
  } };
  // mudanca de spec (B1, decisao da direcao): direcao divergente nao bloqueia mais a operacao da garagem (antes: FiscalError 409)
  const res = await recordGarageDocumentTx(client, 7, { accessKey: k, direction: 'ENTRADA', actor: 'u', vehicleId: 'veh_1', operationId: 'op_1' });
  assert.deepEqual(res, { linked: false, conflict: { documentId: 'fdoc_exist', existingDirection: 'SAIDA' } });
  assert.ok(!sqls.some((t) => /^\s*UPDATE/.test(t)), 'nao ligou');
  assert.ok(sqls.includes('RELEASE SAVEPOINT fiscal_declared_doc'), 'savepoint liberado, sem log de falha');
  // local: mesma regra no repositorio do nucleo
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't2b');
  const imp = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(key('55', 6004)) }] });
  await assert.rejects(insertDeclaredDocument(repo, { accessKey: key('55', 6004), direction: 'ENTRADA', actor: 'u', assetId: 'veh_1', operationId: 'op_1' }), (e) => e.statusCode === 409);
  assert.equal((await repo.getDocument(imp.body.resultados[0].documento.id)).linkedAssetId, null);
  // mesma direcao continua completando o vinculo vazio
  await insertDeclaredDocument(repo, { accessKey: key('55', 6004), direction: 'SAIDA', actor: 'u', assetId: 'veh_1', operationId: 'op_1' });
  assert.equal((await repo.getDocument(imp.body.resultados[0].documento.id)).linkedAssetId, 'veh_1');
});

// ---------------------------------------------------------------------------
// Item 3 — o event loop cede entre parses; teto 200; XML so de quem precisa
// ---------------------------------------------------------------------------
const bigXml = (k) => nfeXml(k).replace('</nfeProc>', `<!--${'x'.repeat(200_000)}--></nfeProc>`);

test('Fase 34 (item 3): import em lote cede o event loop entre arquivos', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't3');
  let ticks = 0, running = true;
  const loop = () => { ticks++; if (running) setImmediate(loop); };
  setImmediate(loop);
  const files = Array.from({ length: 10 }, (_, i) => ({ name: `f${i}.xml`, xml: bigXml(key('55', 7000 + i)) }));
  const r = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files });
  running = false;
  assert.equal(r.body.resumo.importados, 10);
  assert.ok(ticks >= 9, `o loop rodou ${ticks}x durante o lote (esperado >= 9: um yield por arquivo)`);
});

test('Fase 34 (item 3): conciliacao cede o loop entre parses, limita a 200 e so le XML de quem tem chassi para comparar', async () => {
  assert.equal(RECONCILIATION_MAX_DOCS, 200);
  const base = createLocalFiscalRepo(createInMemoryFiscalStore(), 't3b');
  const n = 12;
  const keys = Array.from({ length: n }, (_, i) => key('55', 7100 + i));
  for (const k of keys) await call(base, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k) }] });
  const mkSeed = (k, i, chassis) => ({ fact: { factId: `f${i}`, vehicleId: `v${i}`, companyId: 't', operation: { typeId: null, valueCents: 5_000_000, date: null, buyerDocument: null, sellerDocument: null, chassis, accessKey: k }, renave: null },
    fiscalType: null, noteRequired: true, assetLabel: 'x', operationId: `op${i}`, assetId: `v${i}`, expectedDirection: 'SAIDA' });
  const asked = [];
  const repo = { ...base, chassisFor: async (ids) => { asked.push(ids.length); return base.chassisFor(ids); } };
  let ticks = 0, running = true;
  const loop = () => { ticks++; if (running) setImmediate(loop); };
  setImmediate(loop);
  const withChassis = await buildReconciliation({ repo, port: { ...stubPort, loadReconciliationSeeds: async () => keys.map((k, i) => mkSeed(k, i, '9BWZZZ377VT004251')) } });
  running = false;
  assert.equal(withChassis.resumo.conciliado + withChassis.resumo.divergente, n);
  assert.ok(ticks >= n - 1, `o loop rodou ${ticks}x durante a conciliacao`);
  assert.deepEqual(asked, [n]);
  // sem chassi em nenhuma via do fato, o XML nao e carregado nem reparseado
  asked.length = 0;
  await buildReconciliation({ repo, port: { ...stubPort, loadReconciliationSeeds: async () => keys.map((k, i) => mkSeed(k, i, null)) } });
  assert.deepEqual(asked, [], 'chassisFor nem foi chamado');
  // teto: 450 sementes = paginas de 200, 200 e 50
  const seeds = Array.from({ length: 450 }, (_, i) => mkSeed(key('55', 9000 + i), i, null));
  const port = { ...stubPort, loadReconciliationSeeds: async () => seeds };
  const p1 = await buildReconciliation({ repo: base, port }, { page: 1, pageSize: 500 });
  assert.equal(p1.resumo.total, 200);
  assert.equal(p1.truncado, true);
  assert.match(p1.aviso, /200/);
  assert.equal((await buildReconciliation({ repo: base, port }, { page: 3, pageSize: 500 })).resumo.total, 50);
});

// ---------------------------------------------------------------------------
// Item 5 — XML recebido sem protocolo pode ser promovido pelo autorizado
// ---------------------------------------------------------------------------
test('Fase 34 (item 5): RECEBIDA_NAO_AUTORIZADA e promovida pelo nfeProc autorizado; autorizado nao e sobrescrito', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't5');
  const k = key('55', 8001);
  const first = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k, { withProt: false }) }] });
  assert.equal(first.body.resultados[0].documento.status, 'RECEBIDA_NAO_AUTORIZADA');
  const id = first.body.resultados[0].documento.id;
  const promo = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'b.xml', xml: nfeXml(k) }] });
  assert.equal(promo.status, 200, JSON.stringify(promo.body));
  const r = promo.body.resultados[0];
  assert.equal(r.sucesso, true);
  assert.equal(r.documento.id, id);
  assert.equal(r.documento.status, 'AUTORIZADA');
  assert.ok(r.documento.authorizationProtocol);
  assert.equal(r.documento.origin, 'XML_IMPORTADO');
  assert.equal(r.documento.direction, 'SAIDA');
  assert.equal((await repo.getDocument(id)).status, 'AUTORIZADA');
  // agora autorizado: nem outro autorizado nem um sem protocolo mexem nele
  assert.equal((await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'c.xml', xml: nfeXml(k) }] })).body.resultados[0].erro.codigo, 'CHAVE_REPETIDA');
  assert.equal((await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'd.xml', xml: nfeXml(k, { withProt: false }) }] })).body.resultados[0].erro.codigo, 'CHAVE_REPETIDA');
  assert.equal((await repo.getDocument(id)).status, 'AUTORIZADA');
  // sem protocolo sobre sem protocolo (mesmo XML) continua 409
  const k2 = key('55', 8002);
  await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k2, { withProt: false }) }] });
  assert.equal((await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k2, { withProt: false }) }] })).body.resultados[0].erro.codigo, 'CHAVE_REPETIDA');
});

test('Fase 34 (item 5, PG simulado): promocao atualiza so campos nao-identidade (linha travada) e so INSERE o novo XML (nunca DELETE/UPDATE em fiscal_document_xml)', async () => {
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
    sqls.push({ text, p });
    if (/^INSERT INTO frotas\.fiscal_documents/.test(text)) return { rows: [] };
    if (/SELECT d\.id, d\.origin/.test(text)) return { rows: [{ id: 'fdoc_x', origin: 'XML_IMPORTADO', direction: 'SAIDA', status: 'RECEBIDA_NAO_AUTORIZADA', issuer_document: STORE, stock_vehicle_id: null, operation_id: null, has_xml: true }] };
    if (/FROM frotas\.fiscal_documents d WHERE d\.empresa_id = \$1 AND d\.id = \$2/.test(text)) return { rows: [{ id: 'fdoc_x', access_key: key('55', 8003), direction: 'SAIDA', origin: 'XML_IMPORTADO', status: 'AUTORIZADA', authorization_protocol: 'P1', created_by: 'u', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', has_xml: true }] };
    return { rows: [] };
  } }) };
  const doc = { accessKey: key('55', 8003), model: '55', direction: 'SAIDA', operationType: null, status: 'AUTORIZADA', origin: 'XML_IMPORTADO', issuerDocument: STORE, issuerName: 'E', recipientDocument: OTHER,
    recipientName: 'D', series: 1, number: 8003, issuedAt: null, totalValueCents: 1, authorizationProtocol: 'P1', linkedAssetId: null, linkedOperationId: null, assetKind: null, assetId: null, createdBy: 'u',
    keyParts: { uf: '26', ym: '2612', issuer: STORE, model: '55', series: 1, number: 8003 } };
  const res = await createPgFiscalRepo(pool, 7).insertDocument(doc, { content: '<x/>', sha: 'a'.repeat(64) });
  assert.equal(res.promoted, true);
  assert.equal(res.created, false);
  const upd = sqls.filter((s) => /^UPDATE frotas\.fiscal_documents/.test(s.text));
  assert.equal(upd.length, 1);
  // spec da re-auditoria (A4): atualiza os campos nao-identidade lidos do XML autorizado, com a linha travada antes
  for (const c of ['total_value_cents', 'issued_at', 'issuer_name', 'recipient_document', 'recipient_name', 'doc_series', 'doc_number', 'authorization_protocol', 'status']) {
    assert.match(upd[0].text, new RegExp(`${c} = \\$\\d+`), c);
  }
  assert.doesNotMatch(upd[0].text, /access_key|key_|direction|origin|created_|issuer_document/);
  const lock = sqls.findIndex((s) => /FOR UPDATE OF d/.test(s.text));
  assert.ok(lock >= 0 && lock < sqls.findIndex((s) => /^UPDATE frotas\.fiscal_documents/.test(s.text)), 'FOR UPDATE antes do UPDATE');
  assert.ok(sqls.some((s) => /^INSERT INTO frotas\.fiscal_document_xml/.test(s.text)));
  assert.ok(!sqls.some((s) => /(UPDATE|DELETE FROM) frotas\.fiscal_document_xml/.test(s.text)));
});

// ---------------------------------------------------------------------------
// Item 6 — mensagens e filtro
// ---------------------------------------------------------------------------
test('Fase 34 (item 6): sem porta, vinculo legado e generico dizem que nao ha vinculo para o nicho (422) e nao citam a 012', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't6');
  const legado = await call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', 8101), direction: 'SAIDA', assetId: 'veh_x' });
  assert.equal(legado.status, 422);
  assert.doesNotMatch(legado.body.error, /migration|012/i);
  const generico = await call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', 8102), direction: 'SAIDA', assetKind: 'VEICULO_ESTOQUE', assetId: 'veh_x' });
  assert.equal(generico.status, 422);
  assert.equal(generico.body.error, 'Vinculo de ativo ainda nao disponivel para este nicho.');
  // com porta que nao conhece o ativo, a mensagem continua a antiga
  const comPorta = await call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', 8103), direction: 'SAIDA', assetKind: 'VEICULO_ESTOQUE', assetId: 'veh_x' }, { port: { ...stubPort, assetExists: async () => false } });
  assert.equal(comPorta.body.error, 'Ativo nao encontrado para esta empresa.');
  const link = await call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', 8104), direction: 'SAIDA' });
  const put = await call(repo, 'PUT', `/api/v1/fiscal/documents/${link.body.documento.id}/link`, { assetId: 'veh_x' });
  assert.equal(put.status, 422);
  assert.doesNotMatch(put.body.error, /migration|012/i);
});

test('Fase 34 (item 6): filtro assetId da listagem enxerga stock_vehicle_id e asset_id; assetKind+assetId filtra o par (local e PG simulado)', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't6b');
  const mk = (n, body) => call(repo, 'POST', '/api/v1/fiscal/documents', { accessKey: key('55', n), direction: 'ENTRADA', ...body }, { port: stubPort });
  const legacy = (await mk(8201, { assetId: 'A1' })).body.documento.id;
  const generic = (await mk(8202, { assetKind: 'VEICULO_ESTOQUE', assetId: 'A1' })).body.documento.id;
  const otherKind = (await mk(8203, { assetKind: 'OUTRO', assetId: 'A1' })).body.documento.id;
  await mk(8204, { assetId: 'A2' });
  const ids = async (q) => (await call(repo, 'GET', '/api/v1/fiscal/documents', undefined, { query: new URLSearchParams(q) })).body.items.map((d) => d.id).sort();
  assert.deepEqual(await ids('assetId=A1'), [legacy, generic, otherKind].sort());
  assert.deepEqual(await ids('assetId=A1&assetKind=VEICULO_ESTOQUE'), [generic]);
  // PG: o SQL olha as duas colunas
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => { sqls.push({ text, p }); return { rows: text.includes('count(*)') ? [{ n: 0 }] : [] }; } }) };
  const pg = createPgFiscalRepo(pool, 7);
  await pg.listDocuments({ limit: 10, offset: 0, assetId: 'A1', assetKind: null, direction: null, model: null });
  const sel = sqls.find((s) => /count\(\*\)/.test(s.text));
  assert.match(sel.text, /d\.stock_vehicle_id = \$2 OR d\.asset_id = \$2/);
  sqls.length = 0;
  await pg.listDocuments({ limit: 10, offset: 0, assetId: 'A1', assetKind: 'VEICULO_ESTOQUE', direction: null, model: null });
  const sel2 = sqls.find((s) => /count\(\*\)/.test(s.text));
  assert.match(sel2.text, /d\.asset_kind = \$2 AND d\.asset_id = \$3/);
});

test('Fase 34: o nucleo fiscal segue sem citar a garagem nos arquivos tocados', () => {
  for (const f of ['fiscal-documents.ts', 'fiscal-xml-reader.ts']) {
    assert.doesNotMatch(fs.readFileSync(path.resolve('apps/api/src/infra', f), 'utf8'), /garagem|renave|estoque/i, f);
  }
  void tick;
});
