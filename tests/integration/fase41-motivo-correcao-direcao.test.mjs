import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInMemoryFiscalStore, createLocalFiscalRepo, createPgFiscalRepo, handleFiscalRoute } from '../../apps/api/src/infra/fiscal-documents.ts';
import { STORE, key } from './_fiscal-fixtures.mjs';

/** Fase 41: o motivo da correcao de direcao vai para a trilha de auditoria (10 a 500 caracteres aparados). */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const MOTIVO = 'Digitei a direcao errada no cadastro';

const call = async (repo, method, pathname, body, over = {}) => {
  const out = { status: null, body: null };
  const ctx = { method, pathname, query: new URLSearchParams(), actor: { id: 'usr_a', role: 'ADMIN' }, storeDocument: STORE, repo, port: null,
    readBody: async () => body ?? {}, send: (status, b) => { out.status = status; out.body = b; }, ...over };
  await handleFiscalRoute(ctx);
  return out;
};
const post = (repo, body) => call(repo, 'POST', '/api/v1/fiscal/documents', body);
const fix = (repo, id, body) => call(repo, 'POST', `/api/v1/fiscal/documents/${id}/direction`, body);
const mkLocal = () => { const store = createInMemoryFiscalStore(); return { store, repo: createLocalFiscalRepo(store, 't41') }; };

test('local: o payload da auditoria carrega o motivo aparado, sem hasReason/reasonLength', async () => {
  const { store, repo } = mkLocal();
  const id = (await post(repo, { accessKey: key('55', 4101), direction: 'SAIDA' })).body.documento.id;
  assert.equal((await fix(repo, id, { direction: 'ENTRADA', reason: `   ${MOTIVO}   ` })).status, 200);
  const ev = store.worm.filter((w) => w.action === 'FISCAL_DOCUMENT_DIRECTION_CORRECTED');
  assert.equal(ev.length, 1);
  assert.deepEqual(ev[0].payload, { documentId: id, previousDirection: 'SAIDA', newDirection: 'ENTRADA', reason: MOTIVO });
});

test('local: 501 caracteres aparados => 422 e nada muda; 500 passa; espacos nao contam', async () => {
  const { store, repo } = mkLocal();
  const id = (await post(repo, { accessKey: key('55', 4102), direction: 'SAIDA' })).body.documento.id;
  const r501 = await fix(repo, id, { direction: 'ENTRADA', reason: 'a'.repeat(501) });
  assert.equal(r501.status, 422);
  assert.equal(r501.body.error, 'O motivo deve ter no maximo 500 caracteres.');
  assert.equal((await repo.getDocument(id)).direction, 'SAIDA');
  assert.equal(store.worm.length, 0);
  assert.equal((await fix(repo, id, { direction: 'ENTRADA', reason: `  ${'a'.repeat(500)}  ` })).status, 200);
  assert.equal(store.worm[0].payload.reason.length, 500);
});

test('PG simulado: o INSERT da auditoria leva o motivo; 501 => 422 antes de qualquer escrita', async () => {
  const row = { id: 'fdoc_1', access_key: key('55', 4103), key_model: '55', direction: 'SAIDA', origin: 'DIGITADA', has_xml: false, created_by: 'u',
    created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', stock_vehicle_id: null, operation_id: null, asset_kind: null, asset_id: null };
  const mk = () => {
    const log = []; const cur = { ...row };
    const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
      log.push({ text, p });
      if (/FROM frotas\.fiscal_documents d WHERE d\.empresa_id = \$1 AND d\.id = \$2/.test(text)) return { rows: [{ ...cur }] };
      if (/^UPDATE frotas\.fiscal_documents SET direction/.test(text)) { cur.direction = p[2]; return { rows: [{ id: p[1] }] }; }
      return { rows: [] };
    } }) };
    return { pool, log };
  };
  const ok = mk();
  assert.equal((await fix(createPgFiscalRepo(ok.pool, 7), 'fdoc_1', { direction: 'ENTRADA', reason: MOTIVO })).status, 200);
  const audit = ok.log.find((l) => /INSERT INTO frotas\.audit_events/.test(l.text));
  assert.deepEqual(JSON.parse(audit.p[5]), { documentId: 'fdoc_1', previousDirection: 'SAIDA', newDirection: 'ENTRADA', reason: MOTIVO });

  const big = mk();
  const r = await fix(createPgFiscalRepo(big.pool, 7), 'fdoc_1', { direction: 'ENTRADA', reason: 'b'.repeat(501) });
  assert.equal(r.status, 422);
  assert.equal(big.log.length, 0, 'nem transacao aberta');
  const edge = mk();
  assert.equal((await fix(createPgFiscalRepo(edge.pool, 7), 'fdoc_1', { direction: 'ENTRADA', reason: 'b'.repeat(500) })).status, 200);
});

test('front (estatico): apiClient chama a rota; botao so ADMIN; aviso exato; limites 10/500', () => {
  const api = read('apps/web/src/lib/apiClient.ts');
  assert.match(api, /export function correctFiscalDocumentDirectionApi\(/);
  assert.match(api, /\/api\/v1\/fiscal\/documents\/\$\{encodeURIComponent\(id\)\}\/direction/);
  const fn = api.slice(api.indexOf('export function correctFiscalDocumentDirectionApi'));
  assert.match(fn.slice(0, 500), /method: 'POST'/);
  assert.match(fn.slice(0, 500), /fiscalRequest/);

  const tab = read('apps/web/src/components/fiscal/FiscalDocumentsTab.tsx');
  assert.match(tab, /if \(!isAdmin \|\| !canCorrectDirection\(doc\)\) return null;/);
  assert.match(tab, /d\.origin === 'DIGITADA' && !d\.hasXml/);
  assert.equal((tab.match(/<DocActions /g) ?? []).length, 2, 'mesmo componente na tabela e nos cartoes');
  assert.match(tab, /Corrigir direção/);
  assert.ok(tab.includes('O motivo fica guardado na trilha de auditoria. Não escreva nomes, CPF ou CNPJ.'));
  assert.match(tab, /aria-describedby="direction-reason-warning"/);
  assert.match(tab, /id="direction-reason-warning"/);
  assert.match(tab, /REASON_MIN = 10/);
  assert.match(tab, /REASON_MAX = 500/);
  assert.match(tab, /disabled=\{busy \|\| !valid\}/);
  assert.match(tab, /Motivo da correção/);
  assert.ok(!/console\.log|localStorage/.test(tab));
  assert.match(read('apps/web/src/components/fiscal/FiscalView.tsx'), /<FiscalDocumentsTab [^>]*isAdmin=\{isAdmin\}/);
});
