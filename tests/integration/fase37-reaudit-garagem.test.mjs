import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import {
  computeNfeCheckDigit,
  createInMemoryRenaveDealerService,
  parseStrictInstant,
  submitRenaveSaleExitPg,
  submitRenaveStockEntryPg,
} from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { createGarageFiscalPort, recordGarageDocumentTx } from '../../apps/api/src/infra/fiscal-garage-adapter.ts';
import { createInMemoryFiscalStore, createLocalFiscalRepo, insertDeclaredDocument } from '../../apps/api/src/infra/fiscal-documents.ts';

function nfeKey(seq) {
  const base43 = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

// pool simulado com estado (veiculo + fila de operacoes + documento fiscal opcional ja existente)
function mkPool(initial, { existingDoc, extraOps = [] } = {}) {
  const row = { created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', id: 'rnv_x', empresa_id: 1, uf: 'PE', aptitude_status: 'APTO', purchase_value_cents: 1000, prep_cost_cents: 0,
    crv_number: 'C', crv_security_code: 'S', has_open_debts: false, has_active_gravame: false, stock_entry_at: null, stock_entry_at_source: null,
    ready_for_sale_at: null, ready_for_sale_at_source: null, sold_at: null, sold_at_source: null, ...initial };
  const log = [];
  const ops = [...extraOps];
  const client = {
    async query(sql, params) {
      log.push({ sql, params });
      if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(sql) || /set_config|SET LOCAL/i.test(sql)) return { rows: [], rowCount: 0 };
      if (/FROM frotas.renave_operations_queue WHERE empresa_id = \$1 AND idempotency_key/.test(sql)) {
        const found = ops.find((o) => o.idempotency_key === params[1]);
        return found ? { rows: [found], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (/SELECT COUNT\(\*\) AS n FROM frotas.renave_operations_queue/.test(sql)) {
        return { rows: [{ n: String(ops.filter((o) => o.stock_vehicle_id === params[1] && /^ENTRADA/.test(o.operation_type)).length) }], rowCount: 1 };
      }
      if (/SELECT id, direction FROM frotas.fiscal_documents/.test(sql)) return existingDoc ? { rows: [existingDoc], rowCount: 1 } : { rows: [], rowCount: 0 };
      if (/SELECT \* FROM frotas.renave_stock_vehicles/.test(sql)) return { rows: [{ ...row }], rowCount: 1 };
      if (/UPDATE frotas.renave_stock_vehicles/.test(sql)) {
        if (/SET stock_state = 'EM_ESTOQUE'/.test(sql)) {
          if (params[15] !== row.stock_state) return { rows: [], rowCount: 0 };
          Object.assign(row, { stock_state: 'EM_ESTOQUE', stock_entry_at: params[11], stock_entry_at_source: params[12], ready_for_sale_at: params[13], ready_for_sale_at_source: params[14] });
          if (params[16]) Object.assign(row, { sold_at: null, sold_at_source: null });
        } else {
          if (params[11] !== row.stock_state) return { rows: [], rowCount: 0 };
          Object.assign(row, { stock_state: 'VENDIDO_AGUARDANDO_CRV', sold_at: params[9], sold_at_source: params[10] });
        }
        return { rows: [{ ...row }], rowCount: 1 };
      }
      if (/INSERT INTO frotas.renave_operations_queue/.test(sql)) {
        const isSale = /'SAIDA_VENDA'/.test(sql);
        const op = { id: `rop_${ops.length + 1}`, stock_vehicle_id: params[2], idempotency_key: params[3], operation_type: isSale ? 'SAIDA_VENDA' : params[4], status: 'CONFIRMADA', occurred_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
        ops.push(op);
        return { rows: [op], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  return { row, log, ops, pool: { async connect() { return client; }, async query(sql, p) { return client.query(sql, p); } } };
}
const sale = (extra = {}) => ({ buyerPersonId: 'p1', saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(7), ...extra });
const own = (extra = {}) => ({ entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, ...extra });
const purchase = (key, extra = {}) => ({ entryMode: 'COMPRA', sellerPersonId: 's1', nfeEntryNumber: '9', nfeEntryKey: key, purchaseValueCents: 1000, ...extra });

// ---------------------------------------------------------------------------
// B1 — direcao divergente nao bloqueia a operacao
// ---------------------------------------------------------------------------
test('Fase 37 B1 — PG: entrada com chave ja registrada como SAIDA => 200 com aviso (id do documento), sem vinculo, operacao gravada', async () => {
  const k = nfeKey(3701);
  const { pool, log, ops } = mkPool({ stock_state: 'APTIDAO_CONSULTADA' }, { existingDoc: { id: 'fdoc_abc123', direction: 'SAIDA' } });
  const r = await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', purchase(k));
  assert.equal(r.operation.operationType, 'ENTRADA_USADO', 'operacao gravada');
  assert.equal(ops.length, 1);
  assert.equal(r.vehicle.stockState, 'EM_ESTOQUE');
  assert.deepEqual(r.avisos, ['A NF-e informada já está registrada no módulo Fiscal como SAIDA (documento fdoc_abc123). O vínculo com esta operação não foi feito; corrija a direção no módulo Fiscal.']);
  assert.ok(!r.avisos.join(' ').includes(k), 'aviso sem a chave inteira');
  assert.ok(!log.some((l) => /UPDATE frotas\.fiscal_documents/.test(l.sql)), 'nada ligado');
  assert.ok(!log.some((l) => /^\s*ROLLBACK/i.test(l.sql) && !/SAVEPOINT/.test(l.sql)), 'transacao nao revertida');
});

test('Fase 37 B1 — PG: venda com chave ja registrada como ENTRADA => 200 com aviso (campo avisos), operacao gravada, sem vinculo', async () => {
  const { pool, log, ops } = mkPool({ stock_state: 'EM_ESTOQUE' }, { existingDoc: { id: 'fdoc_zzz', direction: 'ENTRADA' } });
  const r = await submitRenaveSaleExitPg(pool, 1, 'u1', 'rnv_x', sale());
  assert.equal(ops.length, 1);
  assert.equal(r.operation.operationType, 'SAIDA_VENDA');
  assert.equal(r.avisos.length, 1);
  assert.match(r.avisos[0], /registrada no módulo Fiscal como ENTRADA \(documento fdoc_zzz\)/);
  assert.ok(!log.some((l) => /UPDATE frotas\.fiscal_documents/.test(l.sql)));
  // sem conflito: sem o campo avisos (compativel)
  const ok = mkPool({ stock_state: 'EM_ESTOQUE' });
  const r2 = await submitRenaveSaleExitPg(ok.pool, 1, 'u1', 'rnv_x', sale());
  assert.equal('avisos' in r2, false);
});

test('Fase 37 B1 — adaptador devolve { linked, conflict } e nao lanca', async () => {
  const k = nfeKey(3702);
  const mk = (rows) => ({ query: async (t) => (/^SELECT id, direction/.test(t) ? { rows } : { rows: [] }) });
  const input = { accessKey: k, direction: 'SAIDA', actor: 'u', vehicleId: 'v', operationId: 'o' };
  assert.deepEqual(await recordGarageDocumentTx(mk([{ id: 'd1', direction: 'ENTRADA' }]), 1, input), { linked: false, conflict: { documentId: 'd1', existingDirection: 'ENTRADA' } });
  assert.deepEqual(await recordGarageDocumentTx(mk([{ id: 'd1', direction: 'SAIDA' }]), 1, input), { linked: true });
  assert.deepEqual(await recordGarageDocumentTx(mk([]), 1, { ...input, accessKey: 'curta' }), { linked: false });
});

test('Fase 37 B1 — modo local: direcao divergente nao bloqueia a operacao e nada e ligado', async () => {
  const repo = createLocalFiscalRepo(createInMemoryFiscalStore(), 't37');
  const k = nfeKey(3703);
  await insertDeclaredDocument(repo, { accessKey: k, direction: 'SAIDA', actor: 'u', assetId: null, operationId: null });
  const pending = [];
  const svc = createInMemoryRenaveDealerService({
    onDocument: (d) => pending.push(insertDeclaredDocument(repo, { accessKey: d.accessKey, direction: d.direction, actor: d.actor, assetId: d.vehicleId, operationId: d.operationId }).then(() => null, (e) => e)),
  });
  const v = svc.createVehicle('t37', { vinChassi: '9BWZZZ377VT003703', plate: 'AAA3703', renavam: '01234567890', brand: 'Fiat', model: 'Uno', yearFab: 2020, yearModel: 2020, color: 'Branca', odometerKm: 1000, uf: 'PE', crvNumber: 'C', crvSecurityCode: 'S' });
  svc.runAptitude('t37', 'u1', v.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  const r = svc.submitEntry('t37', 'u1', v.id, purchase(k));
  assert.equal(r.operation.operationType, 'ENTRADA_USADO');
  const [err] = await Promise.all(pending);
  assert.equal(err.statusCode, 409);
  const doc = await repo.getDocument(err.extra.documentoExistenteId);
  assert.equal(doc.direction, 'SAIDA');
  assert.equal(doc.linkedAssetId, null);
  assert.equal(doc.linkedOperationId, null);
});

// ---------------------------------------------------------------------------
// B2 — conciliacao por operacao
// ---------------------------------------------------------------------------
function localVehicle(svc, T, n) {
  const v = svc.createVehicle(T, { vinChassi: `9BWZZZ377VT00370${n}`, plate: `AAA370${n}`, renavam: '01234567890', brand: 'Fiat', model: 'Uno', yearFab: 2020, yearModel: 2020, color: 'Branca', odometerKm: 1000, uf: 'PE', crvNumber: 'C', crvSecurityCode: 'S' });
  svc.runAptitude(T, 'u1', v.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  return v;
}
const srcOf = (svc, T) => ({
  vehicles: async () => svc.getVehicles(T),
  operations: async () => svc.getOperations(T),
  vehicleById: async (id) => svc.getVehicles(T).find((x) => x.id === id) ?? null,
  operationById: async (id) => svc.getOperations(T).find((x) => x.id === id) ?? null,
  peopleDocuments: async () => new Map(),
});

test('Fase 37 B2 — entrada1 -> venda1 -> reentrada2 -> venda2: 4 sementes por operacao, ciclos nao se misturam', async () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'tnt_f37_b2';
  const v = localVehicle(svc, T, 1);
  svc.submitEntry(T, 'u1', v.id, own({ purchaseValueCents: 1000, stockEntryAt: '2025-01-05T12:00:00Z' }));
  svc.submitSaleExit(T, 'u1', v.id, sale({ saleValueCents: 2000, nfeExitKey: nfeKey(1), soldAt: '2025-02-10T12:00:00Z' }));
  svc.submitEntry(T, 'u1', v.id, own({ purchaseValueCents: 1500 }));
  svc.submitSaleExit(T, 'u1', v.id, sale({ saleValueCents: 2500, nfeExitKey: nfeKey(2), soldAt: '2026-02-10T12:00:00Z' }));
  // instantes distintos e deterministicos (o servico local carimba "agora" em todas)
  const byKey = (pred) => svc.getOperations(T).find(pred);
  const e1 = byKey((o) => o.operationType === 'ENTRADA_PROPRIO' && o.operationValueCents === 1000);
  const e2 = byKey((o) => o.operationType === 'ENTRADA_PROPRIO' && o.operationValueCents === 1500);
  const s1 = byKey((o) => o.operationType === 'SAIDA_VENDA' && o.operationValueCents === 2000);
  const s2 = byKey((o) => o.operationType === 'SAIDA_VENDA' && o.operationValueCents === 2500);
  e1.occurredAt = '2026-01-01T10:00:00.000Z'; s1.occurredAt = '2026-01-02T10:00:00.000Z';
  e2.occurredAt = '2026-01-03T10:00:00.000Z'; s2.occurredAt = '2026-01-04T10:00:00.000Z';
  const seeds = await createGarageFiscalPort(srcOf(svc, T), { companyId: T, storeDocument: '55360360000196' }).loadReconciliationSeeds();
  assert.equal(seeds.length, 4);
  assert.deepEqual(seeds.map((s) => s.fact.factId), [e1, s1, e2, s2].map((o) => `op:${o.id}`), 'ordem por occurredAt');
  const [se1, ss1, se2, ss2] = seeds;
  for (const old of [se1, ss1]) {
    assert.equal(old.fact.operation.valueCents, null, 'ciclo anterior: sem dado de valor');
    assert.equal(old.fact.operation.date, null);
    assert.equal(old.fact.operation.buyerDocument, null);
    assert.equal(old.fact.operation.sellerDocument, null);
    assert.equal(old.fact.operation.chassis, v.vinChassi);
  }
  assert.equal(ss1.fact.operation.accessKey, nfeKey(1), 'chave gravada na PROPRIA operacao');
  assert.equal(se1.fact.renave.valueCents, 1000);
  assert.equal(se2.fact.operation.valueCents, 1500, 'entrada2 nao herda o valor do ciclo 1');
  assert.equal(se2.fact.operation.accessKey, null, 'entrada2 nao herda chave');
  assert.equal(ss2.fact.operation.valueCents, 2500);
  assert.equal(ss2.fact.operation.accessKey, nfeKey(2));
  assert.ok(ss2.fact.operation.date);
  assert.equal(ss2.fact.renave.valueCents, 2500);
  assert.equal(se1.noteRequired, false);
  assert.equal(ss1.noteRequired, true);
  assert.equal(ss1.expectedDirection, 'SAIDA');
  assert.equal(se1.expectedDirection, 'ENTRADA');
  assert.equal(ss1.operationId, s1.id);
});

test('Fase 37 B2 — ordem por occurredAt mesmo com a lista fora de ordem; operacao nao confirmada fica de fora; venda sem soldAt nao e "atual"', async () => {
  const veh = { id: 'v1', brand: 'F', model: 'U', plate: 'P', vinChassi: 'CH', entryTitle: 'COMPRA', sellerPersonId: null, buyerPersonId: null,
    purchaseValueCents: 900, saleValueCents: 1900, nfeEntryKey: 'K-ATUAL', nfeExitKey: 'K-SAI', stockEntryAt: '2026-03-01T00:00:00Z', soldAt: null };
  const op = (id, type, occurredAt, extra = {}) => ({ id, stockVehicleId: 'v1', operationType: type, status: 'CONFIRMADA', operationValueCents: 5, occurredAt, nfeKey: `K-${id}`, legalTitle: null, ...extra });
  const ops = [op('s2', 'SAIDA_VENDA', '2026-03-05T00:00:00Z'), op('e2', 'ENTRADA_USADO', '2026-03-01T00:00:00Z'), op('x', 'ENTRADA_USADO', '2026-03-02T00:00:00Z', { status: 'REJEITADA_COM_CRITICA' }),
    op('s1', 'SAIDA_VENDA', '2026-01-05T00:00:00Z'), op('e1', 'ENTRADA_USADO', '2026-01-01T00:00:00Z')];
  const port = createGarageFiscalPort({ vehicles: async () => [veh], operations: async () => ops, vehicleById: async () => veh, operationById: async () => null, peopleDocuments: async () => new Map() }, { companyId: 1, storeDocument: null });
  const seeds = await port.loadReconciliationSeeds();
  assert.deepEqual(seeds.map((s) => s.fact.factId), ['op:e1', 'op:s1', 'op:e2', 'op:s2']);
  assert.equal(seeds[2].fact.operation.valueCents, 900, 'ultima entrada = ciclo atual');
  assert.equal(seeds[2].fact.operation.accessKey, 'K-ATUAL');
  assert.equal(seeds[0].fact.operation.accessKey, 'K-e1', 'ciclo anterior usa a chave da propria operacao');
  assert.equal(seeds[3].fact.operation.valueCents, null, 'veiculo sem soldAt: a venda nao e do ciclo atual');
  assert.equal(seeds[3].fact.operation.accessKey, 'K-s2');
  assert.equal(seeds[0].noteRequired, true);
});

test('Fase 37 B2 — entrada propria: noteRequired=false pelo legalTitle da operacao, senao pelo entryTitle do veiculo', async () => {
  const mk = (vTitle, opTitle) => {
    const veh = { id: 'v1', brand: 'F', model: 'U', plate: 'P', vinChassi: 'CH', entryTitle: vTitle, sellerPersonId: null, buyerPersonId: null, purchaseValueCents: 1, saleValueCents: null, nfeEntryKey: null, nfeExitKey: null, stockEntryAt: null, soldAt: null };
    const ops = [{ id: 'e', stockVehicleId: 'v1', operationType: 'ENTRADA_PROPRIO', status: 'CONFIRMADA', operationValueCents: 1, occurredAt: '2026-01-01T00:00:00Z', nfeKey: null, legalTitle: opTitle }];
    return createGarageFiscalPort({ vehicles: async () => [veh], operations: async () => ops, vehicleById: async () => veh, operationById: async () => null, peopleDocuments: async () => new Map() }, { companyId: 1, storeDocument: null }).loadReconciliationSeeds();
  };
  assert.equal((await mk('COMPRA', 'ENTRADA_VEICULO_PROPRIO'))[0].noteRequired, false, 'legalTitle da operacao vence');
  assert.equal((await mk('ENTRADA_VEICULO_PROPRIO', null))[0].noteRequired, false, 'sem legalTitle: entryTitle do veiculo');
  assert.equal((await mk('COMPRA', 'COMPRA'))[0].noteRequired, true);
});

test('Fase 37 B2 — server.ts: SELECT das operacoes do porto traz nfe_key e legal_title', () => {
  const server = fs.readFileSync(new URL('../../apps/api/src/server.ts', import.meta.url), 'utf8');
  const m = /const OP_COLS = '([^']+)'/.exec(server);
  assert.ok(m && /\bnfe_key\b/.test(m[1]) && /\blegal_title\b/.test(m[1]));
});

// ---------------------------------------------------------------------------
// B3 — idempotencia da entrada
// ---------------------------------------------------------------------------
test('Fase 37 B3 — PG: reenvio apos sucesso (sem chave) => 409 de entrada dupla, nunca devolve a operacao anterior', async () => {
  const { pool, ops } = mkPool({ stock_state: 'APTIDAO_CONSULTADA' });
  const first = await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', own());
  assert.equal(first.operation.idempotencyKey, 'ent_rnv_x_ENTRADA_VEICULO_PROPRIO');
  await assert.rejects(() => submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', own()), (e) => e.statusCode === 409 && /entrada dupla/.test(e.message));
  assert.equal(ops.length, 1);
  // retorno apos venda (sem chave): ciclo novo, chave nova, sem devolver a operacao antiga
  await submitRenaveSaleExitPg(pool, 1, 'u1', 'rnv_x', sale({ idempotencyKey: 's1' }));
  const again = await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', own());
  assert.equal(again.operation.idempotencyKey, 'ent_rnv_x_ENTRADA_VEICULO_PROPRIO_n2');
  assert.notEqual(again.operation.id, first.operation.id);
});

test('Fase 37 B3 — PG: duas recompras com o MESMO instante informado nao colidem', async () => {
  const { pool, ops } = mkPool({ stock_state: 'APTIDAO_CONSULTADA' });
  for (let i = 0; i < 3; i++) {
    await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', own({ stockEntryAt: '2025-01-05' }));
    await submitRenaveSaleExitPg(pool, 1, 'u1', 'rnv_x', sale({ soldAt: '2025-02-10', idempotencyKey: `s${i}` }));
  }
  const keys = ops.filter((o) => /^ENTRADA/.test(o.operation_type)).map((o) => o.idempotency_key);
  assert.deepEqual(keys, ['ent_rnv_x_ENTRADA_VEICULO_PROPRIO', 'ent_rnv_x_ENTRADA_VEICULO_PROPRIO_n2', 'ent_rnv_x_ENTRADA_VEICULO_PROPRIO_n3']);
});

test('Fase 37 B3 — PG: a contagem e feita DENTRO da transacao, depois da trava do veiculo', async () => {
  const { pool, log } = mkPool({ stock_state: 'APTIDAO_CONSULTADA' });
  await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', own());
  const lock = log.findIndex((l) => /FOR NO KEY UPDATE/.test(l.sql));
  const count = log.findIndex((l) => /SELECT COUNT\(\*\) AS n FROM frotas.renave_operations_queue/.test(l.sql));
  assert.ok(lock >= 0 && count > lock);
});

test('Fase 37 B3 — PG: chave de idempotencia explicita de OUTRO veiculo => 409 sem devolver a operacao alheia', async () => {
  const other = { id: 'rop_9', stock_vehicle_id: 'rnv_outro', idempotency_key: 'chave-x', operation_type: 'ENTRADA_PROPRIO', status: 'CONFIRMADA', occurred_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  const { pool, ops } = mkPool({ stock_state: 'APTIDAO_CONSULTADA' }, { extraOps: [other] });
  await assert.rejects(() => submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', own({ idempotencyKey: 'chave-x' })), (e) => e.statusCode === 409 && e.message === 'Esta chave de idempotência já foi usada em outro veículo.');
  assert.equal(ops.length, 1, 'nada gravado');
  // mesma chave, mesmo veiculo: replay idempotente devolve a operacao
  const mine = { ...other, id: 'rop_10', stock_vehicle_id: 'rnv_x', idempotency_key: 'chave-y' };
  const b = mkPool({ stock_state: 'EM_ESTOQUE' }, { extraOps: [mine] });
  const r = await submitRenaveStockEntryPg(b.pool, 1, 'u1', 'rnv_x', own({ idempotencyKey: 'chave-y' }));
  assert.equal(r.operation.id, 'rop_10');
});

test('Fase 37 B3 — servico local: chave padrao por contagem; recompras no mesmo instante nao colidem; chave de outro veiculo => 409', () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'tnt_f37_b3';
  const a = localVehicle(svc, T, 2);
  const b = localVehicle(svc, T, 3);
  for (let i = 0; i < 3; i++) {
    svc.submitEntry(T, 'u1', a.id, own({ stockEntryAt: '2025-01-05T12:00:00Z' }));
    svc.submitSaleExit(T, 'u1', a.id, sale({ soldAt: '2025-02-10T12:00:00Z', nfeExitKey: nfeKey(10 + i) }));
  }
  const keys = svc.getOperations(T).filter((o) => o.stockVehicleId === a.id && /^ENTRADA/.test(o.operationType)).map((o) => o.idempotencyKey).reverse();
  assert.deepEqual(keys, [`ent_${a.id}_ENTRADA_VEICULO_PROPRIO`, `ent_${a.id}_ENTRADA_VEICULO_PROPRIO_n2`, `ent_${a.id}_ENTRADA_VEICULO_PROPRIO_n3`]);
  // H2 (achado 17): chave de cliente nao pode usar o prefixo ent_ do servidor; a colisao com outro veiculo vem de uma chave livre
  svc.submitEntry(T, 'u1', a.id, own({ idempotencyKey: 'chave-livre-a', stockEntryAt: '2025-01-05T12:00:00Z' }));
  assert.throws(() => svc.submitEntry(T, 'u1', b.id, own({ idempotencyKey: 'chave-livre-a' })), (e) => e.statusCode === 409 && /outro veículo/.test(e.message));
  assert.equal(b.stockState, 'APTIDAO_CONSULTADA', 'nada mudou no veiculo recusado');
});

// ---------------------------------------------------------------------------
// B5 — mensagem de entrada recusada em ESTOQUE_VINCULADO (local)
// ---------------------------------------------------------------------------
test('Fase 37 B5 — servico local: ESTOQUE_VINCULADO nao manda "registrar a venda" (a venda e bloqueada nesse estado)', () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'tnt_f37_b5';
  const v = localVehicle(svc, T, 4);
  svc.submitEntry(T, 'u1', v.id, own());
  assert.throws(() => svc.submitEntry(T, 'u1', v.id, own({ idempotencyKey: 'z' })), (e) => e.statusCode === 409 && /Registre a venda antes de uma nova entrada/.test(e.message));
  svc.flagLinked(T, v.id, 'debito superveniente', 'DEBITO');
  assert.throws(() => svc.submitEntry(T, 'u1', v.id, own({ idempotencyKey: 'z2' })),
    (e) => e.statusCode === 409 && e.message === 'Entrada recusada: o veículo está no pátio com estoque vinculado. Resolva o vínculo antes de uma nova entrada.');
});

// ---------------------------------------------------------------------------
// B6 — JSON valido que nao e objeto
// ---------------------------------------------------------------------------
test('Fase 37 B6 — HTTP: corpo null/numero/texto/lista => 400 sem ecoar o corpo (fiscal e login)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-f37-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const t = signAuthToken({ sub: 'usr_admin_f37', tenantId: `tnt_f37_${Date.now()}`, role: 'ADMIN', email: 'a@f37.local', name: 'A' });
    const post = (p, body, token) => fetch(`${baseUrl}${p}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body });
    for (const body of ['null', '5', '"segredo-x"', '[]', 'true', '[{"a":"SEGREDO-ARR"}]']) {
      for (const [p, token] of [['/api/v1/fiscal/rules', t], ['/api/v1/auth/login', null]]) {
        const res = await post(p, body, token);
        const text = await res.text();
        assert.equal(res.status, 400, `${p} ${body}`);
        assert.equal(JSON.parse(text).error, 'O corpo da requisicao deve ser um objeto JSON.');
        assert.ok(!/segredo|SEGREDO/i.test(text), 'nao ecoa o corpo');
      }
    }
    // objeto vazio e corpo vazio continuam seguindo o fluxo normal (nao 400 de formato)
    const empty = await post('/api/v1/auth/login', '', null);
    assert.notEqual((await empty.json()).error, 'O corpo da requisicao deve ser um objeto JSON.');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// ---------------------------------------------------------------------------
// B7 — teto de ano pelo instante
// ---------------------------------------------------------------------------
test('Fase 37 B7 — parseStrictInstant confere o ano UTC do instante resultante', () => {
  assert.equal(parseStrictInstant('2100-12-31T23:00:00-23:59'), null, 'vira 2101 em UTC');
  assert.equal(parseStrictInstant('1990-01-01T00:00:00+23:59'), null, 'vira 1989 em UTC');
  assert.ok(parseStrictInstant('2100-12-31T23:00:00Z') !== null);
  assert.equal(parseStrictInstant('2100-12-31T23:00:00-03:00'), null, '02:00Z de 2101-01-01');
  assert.ok(parseStrictInstant('2100-12-31T10:00:00-03:00') !== null);
  assert.ok(parseStrictInstant('1990-01-01') !== null);
});
