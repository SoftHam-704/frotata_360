import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listOrderedMigrations } from '../../scripts/run-migrations.mjs';
import { createInMemoryFiscalStore, createLocalFiscalRepo, createPgFiscalRepo, handleFiscalRoute } from '../../apps/api/src/infra/fiscal-documents.ts';
import { STORE, OTHER, key, nfeXml } from './_fiscal-fixtures.mjs';

/** Re-auditoria fiscal (A1 a A4): cada teste abaixo falhava ANTES da correcao correspondente. */

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database/migrations');
const FILIAL = '11222333000181';
const stubPort = { validateLink: async () => ({ avisos: [] }), assetExists: async () => true, loadReconciliationSeeds: async () => [] };

const call = async (repo, method, pathname, body, over = {}) => {
  const out = { status: null, body: null };
  const ctx = { method, pathname, query: new URLSearchParams(), actor: { id: 'usr_a', role: 'ADMIN' }, storeDocument: STORE, repo, port: null,
    readBody: async () => body ?? {}, send: (status, b) => { out.status = status; out.body = b; }, ...over };
  await handleFiscalRoute(ctx);
  return out;
};
const post = (repo, body, over) => call(repo, 'POST', '/api/v1/fiscal/documents', body, over);
const mkLocal = (tenant = 't36') => { const store = createInMemoryFiscalStore(); return { store, repo: createLocalFiscalRepo(store, tenant) }; };
const total = async (repo) => (await repo.listDocuments({ limit: 50, offset: 0, assetId: null, direction: null, model: null })).total;

// ---------------------------------------------------------------------------
// A1 — direcao impossivel
// ---------------------------------------------------------------------------
test('A1: nota de emitente terceiro nao pode ser SAIDA (422, nada gravado); ENTRADA e nota propria passam', async () => {
  const { repo } = mkLocal();
  const terceiroSaida = await post(repo, { accessKey: key('55', 1001, OTHER), direction: 'SAIDA' });
  assert.equal(terceiroSaida.status, 422, JSON.stringify(terceiroSaida.body));
  assert.equal(terceiroSaida.body.error, 'Esta nota foi emitida por outro CNPJ/CPF; para a empresa ela e de ENTRADA.');
  assert.equal(await total(repo), 0, 'nada gravado');
  assert.equal((await post(repo, { accessKey: key('55', 1001, OTHER), direction: 'ENTRADA' })).status, 201);
  assert.equal((await post(repo, { accessKey: key('55', 1002, STORE), direction: 'SAIDA' })).status, 201);
  assert.equal((await post(repo, { accessKey: key('55', 1003, STORE), direction: 'ENTRADA' })).status, 201);
  // filial da empresa (lista de documentos) conta como propria; mascara e minusculas nao enganam
  const emp = { storeDocuments: [STORE, FILIAL.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')] };
  assert.equal((await post(repo, { accessKey: key('55', 1004, FILIAL), direction: 'SAIDA' }, emp)).status, 201);
  assert.equal((await post(repo, { accessKey: key('55', 1005, OTHER), direction: 'SAIDA' }, emp)).status, 422);
});

test('A1: sem documento da empresa configurado nao ha validacao', async () => {
  const { repo } = mkLocal();
  // numeros fixos e distintos: o sorteio anterior colidia de vez em quando (mesma chave => 409)
  for (const [i, over] of [{ storeDocument: null, storeDocuments: [] }, { storeDocument: null, storeDocuments: undefined }, { storeDocument: null }].entries()) {
    const r = await post(repo, { accessKey: key('55', 1100 + i, OTHER), direction: 'SAIDA' }, over);
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
});

test('A1 (PG simulado): recusa antes de qualquer SQL de escrita', async () => {
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text) => { sqls.push(text); return { rows: [] }; } }) };
  const r = await post(createPgFiscalRepo(pool, 7), { accessKey: key('55', 1201, OTHER), direction: 'SAIDA' });
  assert.equal(r.status, 422);
  assert.equal(sqls.length, 0, 'nem transacao foi aberta');
});

// ---------------------------------------------------------------------------
// A2 — 409 diz qual documento
// ---------------------------------------------------------------------------
test('A2: chave repetida no POST manual devolve documentoExistenteId e direcaoExistente (local e PG simulado)', async () => {
  const { repo } = mkLocal();
  const k = key('55', 2001);
  const first = await post(repo, { accessKey: k, direction: 'ENTRADA' });
  const dup = await post(repo, { accessKey: k, direction: 'SAIDA' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.documentoExistenteId, first.body.documento.id);
  assert.equal(dup.body.direcaoExistente, 'ENTRADA');
  assert.deepEqual(Object.keys(dup.body).sort(), ['direcaoExistente', 'documentoExistenteId', 'error']);

  const pool = { connect: async () => ({ release() {}, query: async (text) => {
    if (/SELECT d\.id, d\.origin/.test(text)) return { rows: [{ id: 'fdoc_x', origin: 'DIGITADA', direction: 'SAIDA', status: null, issuer_document: null, stock_vehicle_id: null, operation_id: null, has_xml: false }] };
    return { rows: [] };
  } }) };
  const pg = await post(createPgFiscalRepo(pool, 7), { accessKey: k, direction: 'ENTRADA' });
  assert.equal(pg.status, 409);
  assert.equal(pg.body.documentoExistenteId, 'fdoc_x');
  assert.equal(pg.body.direcaoExistente, 'SAIDA');
});

// ---------------------------------------------------------------------------
// A3 — correcao de direcao
// ---------------------------------------------------------------------------
const fix = (repo, id, body, over) => call(repo, 'POST', `/api/v1/fiscal/documents/${id}/direction`, body, over);
const MOTIVO = 'Digitei a direcao errada no cadastro';

test('A3: so ADMIN; motivo minimo 10; direcao valida; 404', async () => {
  const { repo } = mkLocal();
  const id = (await post(repo, { accessKey: key('55', 3001), direction: 'SAIDA' })).body.documento.id;
  for (const role of ['FLEET_MANAGER', 'OPERATOR', undefined]) {
    assert.equal((await fix(repo, id, { direction: 'ENTRADA', reason: MOTIVO }, { actor: { id: 'u', role } })).status, 403, String(role));
  }
  assert.equal((await fix(repo, id, { direction: 'ENTRADA', reason: 'curto' })).status, 422);
  assert.equal((await fix(repo, id, { direction: 'ENTRADA', reason: '   123456789   ' })).status, 422, 'conta so o texto aparado');
  assert.equal((await fix(repo, id, { direction: 'LATERAL', reason: MOTIVO })).status, 422);
  assert.equal((await fix(repo, id, { reason: MOTIVO })).status, 422);
  assert.equal((await fix(repo, 'fdoc_inexistente', { direction: 'ENTRADA', reason: MOTIVO })).status, 404);
  assert.equal((await repo.getDocument(id)).direction, 'SAIDA', 'nada mudou');
});

test('A3 (local): corrige, audita sem dado pessoal; mesma direcao 422; XML/vinculo/importada 409; terceiro nao vira SAIDA', async () => {
  const { store, repo } = mkLocal();
  const id = (await post(repo, { accessKey: key('55', 3101), direction: 'SAIDA' })).body.documento.id;
  const ok = await fix(repo, id, { direction: 'ENTRADA', reason: MOTIVO });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.documento.direction, 'ENTRADA');
  assert.equal((await repo.getDocument(id)).direction, 'ENTRADA');
  const ev = store.worm.filter((w) => w.action === 'FISCAL_DOCUMENT_DIRECTION_CORRECTED');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].entityId, id);
  assert.deepEqual(ev[0].payload, { documentId: id, previousDirection: 'SAIDA', newDirection: 'ENTRADA', reason: MOTIVO });
  assert.equal(ev[0].payload.reason, MOTIVO, 'motivo aparado na trilha');
  // mesma direcao = 422 e sem novo evento
  assert.equal((await fix(repo, id, { direction: 'ENTRADA', reason: MOTIVO })).status, 422);
  assert.equal(store.worm.length, 1);

  // nota importada de XML: 409
  const kx = key('55', 3102);
  const imp = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(kx) }] });
  const xmlId = imp.body.resultados[0].documento.id;
  const r1 = await fix(repo, xmlId, { direction: 'ENTRADA', reason: MOTIVO });
  assert.equal(r1.status, 409, JSON.stringify(r1.body));
  assert.match(r1.body.error, /XML/);

  // digitada que depois recebeu XML (continua DIGITADA, mas tem XML guardado): 409
  const kd = key('55', 3103);
  const dId = (await post(repo, { accessKey: kd, direction: 'ENTRADA' })).body.documento.id;
  await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'b.xml', xml: nfeXml(kd) }] });
  const dDoc = await repo.getDocument(dId);
  assert.equal(dDoc.origin, 'DIGITADA');
  assert.equal(dDoc.hasXml, true);
  assert.equal((await fix(repo, dId, { direction: 'SAIDA', reason: MOTIVO })).status, 409);

  // com vinculo: 409 (legado, operacao e generico)
  const l1 = (await post(repo, { accessKey: key('55', 3104), direction: 'ENTRADA', assetId: 'veh_1' }, { port: stubPort })).body.documento.id;
  const l2 = (await post(repo, { accessKey: key('55', 3105), direction: 'ENTRADA', operationId: 'op_1' }, { port: stubPort })).body.documento.id;
  const l3 = (await post(repo, { accessKey: key('55', 3106), direction: 'ENTRADA', assetKind: 'VEICULO_FROTA', assetId: 'v9' }, { port: stubPort })).body.documento.id;
  for (const x of [l1, l2, l3]) {
    const r = await fix(repo, x, { direction: 'SAIDA', reason: MOTIVO });
    assert.equal(r.status, 409, x);
    assert.match(r.body.error, /vinculad/);
  }

  // prevencao do A1 vale: emitente terceiro so pode ser ENTRADA
  const t = (await post(repo, { accessKey: key('55', 3107, OTHER), direction: 'ENTRADA' })).body.documento.id;
  const rt = await fix(repo, t, { direction: 'SAIDA', reason: MOTIVO });
  assert.equal(rt.status, 422, JSON.stringify(rt.body));
  assert.match(rt.body.error, /outro CNPJ/);
  // nota propria SAIDA -> ENTRADA e de volta
  const p = (await post(repo, { accessKey: key('55', 3108, STORE), direction: 'SAIDA' })).body.documento.id;
  assert.equal((await fix(repo, p, { direction: 'ENTRADA', reason: MOTIVO })).status, 200);
  assert.equal((await fix(repo, p, { direction: 'SAIDA', reason: MOTIVO })).status, 200);
});

function fixPool(row, { hasUpdateRow = true } = {}) {
  const log = [];
  const cur = { ...row };
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
    log.push({ text, p });
    if (/FROM frotas\.fiscal_documents d WHERE d\.empresa_id = \$1 AND d\.id = \$2/.test(text)) return { rows: p[1] === cur.id ? [{ ...cur }] : [] };
    if (/^UPDATE frotas\.fiscal_documents SET direction/.test(text)) { if (hasUpdateRow) cur.direction = p[2]; return { rows: hasUpdateRow ? [{ id: p[1] }] : [] }; }
    return { rows: [] };
  } }) };
  return { pool, log };
}
const baseRow = (over = {}) => ({ id: 'fdoc_1', access_key: key('55', 3201), key_model: '55', direction: 'SAIDA', origin: 'DIGITADA', has_xml: false, created_by: 'u',
  created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', stock_vehicle_id: null, operation_id: null, asset_kind: null, asset_id: null, ...over });

test('A3 (PG simulado): FOR UPDATE, depois set_config da correcao, UPDATE da direcao e auditoria, nessa ordem e na mesma transacao', async () => {
  const { pool, log } = fixPool(baseRow());
  const r = await fix(createPgFiscalRepo(pool, 7), 'fdoc_1', { direction: 'ENTRADA', reason: MOTIVO });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.documento.direction, 'ENTRADA');
  const idx = (re) => log.findIndex((l) => re.test(l.text));
  const iBegin = idx(/^BEGIN/), iLock = idx(/FOR UPDATE OF d/), iFlag = idx(/set_config\('app\.fiscal_direction_fix', 'on', true\)/), iUpd = idx(/^UPDATE frotas\.fiscal_documents SET direction/);
  const iWorm = idx(/INSERT INTO frotas\.audit_events/), iCommit = idx(/^COMMIT/);
  assert.ok(iBegin >= 0 && iBegin < iLock && iLock < iFlag && iFlag < iUpd && iUpd < iWorm && iWorm < iCommit, JSON.stringify([iBegin, iLock, iFlag, iUpd, iWorm, iCommit]));
  assert.match(log[iFlag].text, /, true\)$/, 'set_config local a transacao');
  assert.match(log[iLock].text, /empresa_id = \$1 AND d\.id = \$2/);
  const audit = log[iWorm].p;
  assert.equal(audit[2], 'FISCAL_DOCUMENT_DIRECTION_CORRECTED');
  assert.equal(JSON.parse(audit[5]).reason, MOTIVO);
  assert.equal(JSON.parse(audit[5]).previousDirection, 'SAIDA');
});

test('A3 (PG simulado): recusas nao ligam a flag nem escrevem; UPDATE vazio vira 409 sem auditoria', async () => {
  for (const [row, status] of [[baseRow({ origin: 'XML_IMPORTADO' }), 409], [baseRow({ has_xml: true }), 409], [baseRow({ stock_vehicle_id: 'v' }), 409],
    [baseRow({ asset_kind: 'K1', asset_id: 'a' }), 409], [baseRow({ direction: 'ENTRADA' }), 422]]) {
    const { pool, log } = fixPool(row);
    const r = await fix(createPgFiscalRepo(pool, 7), 'fdoc_1', { direction: 'ENTRADA', reason: MOTIVO });
    assert.equal(r.status, status, JSON.stringify(row));
    assert.ok(!log.some((l) => /fiscal_direction_fix|^UPDATE|audit_events/.test(l.text)), 'nenhuma escrita');
    assert.ok(log.some((l) => /^ROLLBACK/.test(l.text)));
  }
  const { pool, log } = fixPool(baseRow(), { hasUpdateRow: false });
  const r = await fix(createPgFiscalRepo(pool, 7), 'fdoc_1', { direction: 'ENTRADA', reason: MOTIVO });
  assert.equal(r.status, 409);
  assert.ok(!log.some((l) => /audit_events/.test(l.text)));
  assert.equal((await fix(createPgFiscalRepo(fixPool(baseRow()).pool, 7), 'outro', { direction: 'ENTRADA', reason: MOTIVO })).status, 404);
  const t = fixPool(baseRow({ access_key: key('55', 3202, OTHER), direction: 'ENTRADA' }));
  assert.equal((await fix(createPgFiscalRepo(t.pool, 7), 'fdoc_1', { direction: 'SAIDA', reason: MOTIVO })).status, 422);
});

// ---------------------------------------------------------------------------
// A3 — migration 013 (estatico; nada e executado)
// ---------------------------------------------------------------------------
const UP = '013_frotas_fiscal_correcao_direcao.sql', DOWN = '013_frotas_fiscal_correcao_direcao.down.sql';
const rd = (f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8').replace(/\r\n/g, '\n');
const norm = (x) => x.replace(/\s+/g, ' ');
const fnOf = (sql) => {
  const i = sql.indexOf('CREATE OR REPLACE FUNCTION frotas.fn_fiscal_documents_identity_guard');
  return sql.slice(i, sql.indexOf('$fn$;', sql.indexOf('AS $fn$', i) + 8) + 5);
};

test('A3 migration 013: aditiva, so mexe na funcao, com as 5 travas; down restaura o texto da 011; runner lista apos a 012', () => {
  const up = rd(UP), down = rd(DOWN), m011 = rd('011_frotas_painel_fiscal.sql');
  assert.doesNotMatch(up, /\b(DROP|RENAME|CASCADE|TRUNCATE|DELETE\s+FROM|INSERT\s+INTO|GRANT|REVOKE|CREATE\s+TABLE|ALTER\s+TABLE)\b/i);
  assert.doesNotMatch(up, /^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\s*;/im);
  assert.doesNotMatch(up, /\bUPDATE\s+frotas\./i);
  assert.equal([...up.matchAll(/CREATE OR REPLACE FUNCTION/g)].length, 1, 'so uma funcao');
  assert.ok(up.includes('SET LOCAL lock_timeout') && up.includes('SET LOCAL statement_timeout') && up.includes('SET LOCAL search_path'));
  // pre-checagem (012 aplicada) antes da funcao; asserts finais depois
  const iPre = up.indexOf('M013 abortada: a 012'), iFn = up.indexOf('CREATE OR REPLACE FUNCTION'), iAssert = up.indexOf('$m013_assert$');
  assert.ok(iPre > 0 && iPre < iFn && iFn < iAssert);
  assert.match(up, /'asset_kind', 'asset_id'/);
  for (const must of ['to_regprocedure', 'trg_fiscal_documents_identity_guard', 'relforcerowsecurity']) assert.ok(up.indexOf(must, iAssert) > 0, must);

  const fn = norm(fnOf(up));
  assert.ok(fn.includes('SET search_path = pg_catalog'));
  assert.ok(!/[^.\w]fiscal_document_xml/.test(fn.replace(/frotas\.fiscal_document_xml/g, '')), 'tabelas qualificadas com frotas.');
  const cond = fn.slice(fn.indexOf('NEW.direction IS DISTINCT FROM OLD.direction'), fn.indexOf('OR NEW.created_by'));
  for (const trava of ["current_setting('app.fiscal_direction_fix', true), '') = 'on'", "OLD.origin = 'DIGITADA'", "NEW.origin = 'DIGITADA'",
    'NOT EXISTS (SELECT 1 FROM frotas.fiscal_document_xml x WHERE x.empresa_id = OLD.empresa_id AND x.fiscal_document_id = OLD.id)',
    'OLD.stock_vehicle_id IS NULL AND NEW.stock_vehicle_id IS NULL', 'OLD.operation_id IS NULL AND NEW.operation_id IS NULL',
    'OLD.asset_kind IS NULL AND NEW.asset_kind IS NULL', 'OLD.asset_id IS NULL AND NEW.asset_id IS NULL']) assert.ok(cond.includes(trava), trava);
  // demais protecoes iguais as da 011: so a linha da direcao difere
  const rest = (s) => norm(s).replace(/OR \(NEW\.direction.*?OLD\.asset_id IS NULL AND NEW\.asset_id IS NULL\)\)/, 'OR NEW.direction IS DISTINCT FROM OLD.direction');
  assert.equal(rest(fnOf(up)), norm(fnOf(m011)), 'fora da condicao de direcao a funcao e identica a da 011');

  // down: corpo EXATO da 011
  assert.equal(fnOf(down), fnOf(m011));
  assert.doesNotMatch(down, /fiscal_direction_fix/);

  const list = listOrderedMigrations(MIGRATIONS_DIR);
  const v13 = list.find((m) => m.version === '013');
  assert.ok(v13, '013 listada');
  assert.equal(v13.downFile, DOWN);
  assert.ok(list.findIndex((m) => m.version === '012') < list.indexOf(v13), '013 depois da 012');
});

// ---------------------------------------------------------------------------
// A4 — promocao de XML autorizado
// ---------------------------------------------------------------------------
test('A4 (local): promocao atualiza valor, data, partes, numero, protocolo e situacao; chave, origem, direcao e criacao nao mudam', async () => {
  const { repo } = mkLocal();
  const k = key('55', 4001);
  const first = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k, { withProt: false, vNF: '100.00' }) }] });
  const a = first.body.resultados[0].documento;
  assert.equal(a.totalValueCents, 10000);
  const xml2 = nfeXml(k, { vNF: '777.50', dest: FILIAL }).replace('2026-12-01T10:00:00-03:00', '2026-12-05T08:00:00-03:00').replace('Destino LTDA', 'Destino Novo');
  const promo = await call(repo, 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'b.xml', xml: xml2 }] });
  const r = promo.body.resultados[0];
  assert.equal(promo.status, 200, JSON.stringify(promo.body));
  assert.equal(r.promovido, true);
  const d = await repo.getDocument(a.id);
  assert.equal(d.status, 'AUTORIZADA');
  assert.ok(d.authorizationProtocol);
  assert.equal(d.totalValueCents, 77750);
  assert.match(d.issuedAt, /^2026-12-05T11:00:00/);
  assert.equal(d.recipientDocument, FILIAL);
  assert.equal(d.recipientName, 'Destino Novo');
  for (const f of ['accessKey', 'origin', 'direction', 'createdBy', 'createdAt', 'issuerDocument']) assert.equal(d[f], a[f], f);
});

test('A4 (PG simulado): FOR UPDATE do documento antes do UPDATE da promocao; UPDATE traz os campos nao-identidade e nunca a identidade', async () => {
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
    sqls.push({ text, p });
    if (/^INSERT INTO frotas\.fiscal_documents/.test(text)) return { rows: [] };
    if (/SELECT d\.id, d\.origin/.test(text)) return { rows: [{ id: 'fdoc_x', origin: 'XML_IMPORTADO', direction: 'SAIDA', status: 'RECEBIDA_NAO_AUTORIZADA', issuer_document: STORE, stock_vehicle_id: null, operation_id: null, has_xml: true }] };
    if (/FROM frotas\.fiscal_documents d WHERE d\.empresa_id = \$1 AND d\.id = \$2/.test(text)) return { rows: [{ id: 'fdoc_x', access_key: key('55', 4002), direction: 'SAIDA', origin: 'XML_IMPORTADO', status: 'AUTORIZADA', created_by: 'u', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', has_xml: true }] };
    return { rows: [] };
  } }) };
  const doc = { accessKey: key('55', 4002), model: '55', direction: 'SAIDA', operationType: null, status: 'AUTORIZADA', origin: 'XML_IMPORTADO', issuerDocument: STORE, issuerName: 'Emit', recipientDocument: OTHER,
    recipientName: 'Dest', series: 1, number: 4002, issuedAt: '2026-12-05T11:00:00.000Z', totalValueCents: 77750, authorizationProtocol: 'P9', linkedAssetId: null, linkedOperationId: null, assetKind: null, assetId: null, createdBy: 'u',
    keyParts: { uf: '26', ym: '2612', issuer: STORE, model: '55', series: 1, number: 4002 } };
  const res = await createPgFiscalRepo(pool, 7).insertDocument(doc, { content: '<x/>', sha: 'a'.repeat(64) });
  assert.equal(res.promoted, true);
  const iLock = sqls.findIndex((s) => /SELECT d\.id, d\.origin/.test(s.text) && /FOR UPDATE OF d/.test(s.text));
  const iUpd = sqls.findIndex((s) => /^UPDATE frotas\.fiscal_documents/.test(s.text));
  assert.ok(iLock >= 0 && iUpd > iLock, 'FOR UPDATE antes do UPDATE');
  const upd = sqls[iUpd];
  for (const c of ['total_value_cents', 'issued_at', 'issuer_name', 'recipient_document', 'recipient_name', 'doc_series', 'doc_number', 'authorization_protocol', 'status']) assert.match(upd.text, new RegExp(`${c} = \\$\\d+`), c);
  assert.doesNotMatch(upd.text, /access_key|key_|origin|direction|created_|issuer_document/);
  assert.match(upd.text, /status = 'RECEBIDA_NAO_AUTORIZADA'/);
  assert.ok(upd.p.includes(77750) && upd.p.includes('P9'));
});

test('A4 (PG simulado): segundo import simultaneo ja ve AUTORIZADA depois do FOR UPDATE e cai no 409, sem UPDATE', async () => {
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text) => {
    sqls.push(text);
    if (/^INSERT INTO frotas\.fiscal_documents/.test(text)) return { rows: [] };
    if (/SELECT d\.id, d\.origin/.test(text)) return { rows: [{ id: 'fdoc_x', origin: 'XML_IMPORTADO', direction: 'SAIDA', status: 'AUTORIZADA', issuer_document: STORE, stock_vehicle_id: null, operation_id: null, has_xml: true }] };
    return { rows: [] };
  } }) };
  const k = key('55', 4003);
  const r = await call(createPgFiscalRepo(pool, 7), 'POST', '/api/v1/fiscal/documents/import-xml', { files: [{ name: 'a.xml', xml: nfeXml(k) }] });
  assert.equal(r.body.resultados[0].erro.codigo, 'CHAVE_REPETIDA');
  assert.ok(!sqls.some((t) => /^UPDATE|^INSERT INTO frotas\.fiscal_document_xml/.test(t)));
});

test('Fase 36: o nucleo fiscal segue sem citar a garagem', () => {
  assert.doesNotMatch(fs.readFileSync(path.resolve('apps/api/src/infra/fiscal-documents.ts'), 'utf8'), /garagem|renave|estoque/i);
});
