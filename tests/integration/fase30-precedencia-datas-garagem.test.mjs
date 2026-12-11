import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGarageDate } from '../../packages/shared-domain/src/garage-indicators.ts';
import { createInMemoryRenaveDealerService, computeNfeCheckDigit } from '../../apps/api/src/infra/renave-dealer-pg.ts';

const D1 = '2026-05-01T10:00:00.000Z';
const D2 = '2026-06-01T10:00:00.000Z';

test('Fase 30 item 1 — resolveGarageDate: INFORMADA > NOTA_FISCAL > DERIVADA', async (t) => {
  await t.test('fonte menor nunca sobrescreve a maior (todas as combinacoes)', () => {
    const ranks = ['DERIVADA', 'NOTA_FISCAL', 'INFORMADA'];
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < c; k++) {
        const r = resolveGarageDate({ value: D1, source: ranks[c] }, { value: D2, source: ranks[k] });
        assert.deepEqual(r, { value: D1, source: ranks[c], changed: false }, `${ranks[k]} nao vence ${ranks[c]}`);
      }
    }
  });
  await t.test('fonte maior substitui a menor', () => {
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'DERIVADA' }, { value: D2, source: 'NOTA_FISCAL' }), { value: D2, source: 'NOTA_FISCAL', changed: true });
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'NOTA_FISCAL' }, { value: D2, source: 'INFORMADA' }), { value: D2, source: 'INFORMADA', changed: true });
    assert.equal(resolveGarageDate({ value: D1, source: 'DERIVADA' }, { value: D2, source: 'INFORMADA' }).source, 'INFORMADA');
  });
  await t.test('mesma precedencia: so a INFORMADA troca; DERIVADA e NOTA_FISCAL nao oscilam', () => {
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'INFORMADA' }, { value: D2, source: 'INFORMADA' }), { value: D2, source: 'INFORMADA', changed: true });
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'INFORMADA' }, { value: D1, source: 'INFORMADA' }).changed, false);
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'DERIVADA' }, { value: D2, source: 'DERIVADA' }), { value: D1, source: 'DERIVADA', changed: false });
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'NOTA_FISCAL' }, { value: D2, source: 'NOTA_FISCAL' }), { value: D1, source: 'NOTA_FISCAL', changed: false });
  });
  await t.test('sem valor atual: candidato entra; candidato vazio mantem o atual', () => {
    assert.deepEqual(resolveGarageDate(null, { value: D1, source: 'DERIVADA' }), { value: D1, source: 'DERIVADA', changed: true });
    assert.deepEqual(resolveGarageDate({ value: null, source: null }, { value: D1, source: 'NOTA_FISCAL' }), { value: D1, source: 'NOTA_FISCAL', changed: true });
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'INFORMADA' }, { value: null, source: 'INFORMADA' }), { value: D1, source: 'INFORMADA', changed: false });
    assert.deepEqual(resolveGarageDate(null, { value: null, source: 'INFORMADA' }), { value: null, source: 'DERIVADA', changed: false });
    assert.equal(resolveGarageDate(null, { value: 'lixo', source: 'INFORMADA' }).changed, false);
  });
  await t.test('valor sem origem e tratado como DERIVADA', () => {
    assert.equal(resolveGarageDate({ value: D1 }, { value: D2, source: 'DERIVADA' }).changed, false);
    assert.deepEqual(resolveGarageDate({ value: D1 }, { value: D2, source: 'NOTA_FISCAL' }), { value: D2, source: 'NOTA_FISCAL', changed: true });
    assert.deepEqual(resolveGarageDate({ value: D1, source: 'INFORMADA' }, { value: D2 }), { value: D1, source: 'INFORMADA', changed: false });
  });
  await t.test('aceita Date e compara por instante', () => {
    const r = resolveGarageDate({ value: new Date(D1), source: 'INFORMADA' }, { value: D1, source: 'INFORMADA' });
    assert.equal(r.changed, false);
  });
});

function nfeKey(seq) {
  const base43 = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

test('Fase 30 item 1 — caminho real (servico local): derivada nunca derruba informada', () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'tnt_f30';
  const v = svc.createVehicle(T, { vinChassi: '9BWZZZ377VT000030', plate: 'AAA0030', renavam: '01234567890', brand: 'Fiat', model: 'Uno', yearFab: 2020, yearModel: 2020, color: 'Branca', odometerKm: 1000, uf: 'PE', crvNumber: 'C', crvSecurityCode: 'S' });
  svc.runAptitude(T, 'u1', v.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, stockEntryAt: '2026-05-01T10:00:00Z', readyForSaleAt: '2026-05-03T10:00:00Z' });
  assert.equal(v.stockEntryAtSource, 'INFORMADA');
  assert.equal(v.stockEntryAt, D1);
  // Fase 35: entrada dupla em EM_ESTOQUE agora e 409; para exercitar a precedencia, volta o estado a pre-entrada (sem venda = mesmo ciclo)
  v.stockState = 'APTIDAO_CONSULTADA';
  // nova entrada sem data (DERIVADA): nao derruba a informada
  svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, idempotencyKey: 'ent2' });
  assert.equal(v.stockEntryAtSource, 'INFORMADA');
  assert.equal(v.stockEntryAt, D1);
  assert.equal(v.readyForSaleAtSource, 'INFORMADA');
  v.stockState = 'APTIDAO_CONSULTADA';
  // nova data informada substitui
  svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, idempotencyKey: 'ent3', stockEntryAt: '2026-05-02T10:00:00Z' });
  assert.equal(v.stockEntryAt, '2026-05-02T10:00:00.000Z');
  // venda: informada vence derivada; derivada sem informada fica DERIVADA
  svc.submitSaleExit(T, 'u1', v.id, { buyerPersonId: 'p1', saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(1), soldAt: '2026-05-10T10:00:00Z' });
  assert.equal(v.soldAtSource, 'INFORMADA');
  const w = svc.createVehicle(T, { vinChassi: '9BWZZZ377VT000031', plate: 'AAA0031', renavam: '01234567890', brand: 'Fiat', model: 'Uno', yearFab: 2020, yearModel: 2020, color: 'Branca', odometerKm: 1000, uf: 'PE', crvNumber: 'C', crvSecurityCode: 'S' });
  svc.runAptitude(T, 'u1', w.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  svc.submitEntry(T, 'u1', w.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 });
  assert.equal(w.stockEntryAtSource, 'DERIVADA');
  const firstDerived = w.stockEntryAt;
  w.stockState = 'APTIDAO_CONSULTADA';
  svc.submitEntry(T, 'u1', w.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, idempotencyKey: 'e2' });
  assert.equal(w.stockEntryAt, firstDerived, 'DERIVADA nao oscila');
  svc.submitSaleExit(T, 'u1', w.id, { buyerPersonId: 'p1', saleValueCents: 2000, nfeExitNumber: '2', nfeExitKey: nfeKey(2) });
  assert.equal(w.soldAtSource, 'DERIVADA');
});

test('Fase 30 item 1 — caminho PG (pool simulado): UPDATE grava o resultado da precedencia', async () => {
  const { submitRenaveStockEntryPg } = await import('../../apps/api/src/infra/renave-dealer-pg.ts');
  const row = { created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', id: 'rnv_x', empresa_id: 1, uf: 'PE', stock_state: 'APTIDAO_CONSULTADA', aptitude_status: 'APTO', stock_entry_at: D1, stock_entry_at_source: 'INFORMADA', ready_for_sale_at: null, ready_for_sale_at_source: null };
  let updateParams = null;
  const client = {
    async query(sql, params) {
      if (/^\s*(BEGIN|COMMIT|ROLLBACK|SET|SELECT set_config)/i.test(sql) || /set_config|SET LOCAL/i.test(sql)) return { rows: [], rowCount: 0 };
      if (/FROM frotas.renave_operations_queue WHERE empresa_id = \$1 AND idempotency_key/.test(sql)) return { rows: [], rowCount: 0 };
      if (/SELECT \* FROM frotas.renave_stock_vehicles/.test(sql)) return { rows: [row], rowCount: 1 };
      if (/UPDATE frotas.renave_stock_vehicles/.test(sql)) { updateParams = params; return { rows: [{ ...row }], rowCount: 1 }; }
      if (/INSERT INTO frotas.renave_operations_queue/.test(sql)) return { rows: [{ id: 'rop_1', stock_vehicle_id: 'rnv_x', operation_type: 'ENTRADA_PROPRIO', status: 'CONFIRMADA' }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const pool = { async connect() { return client; }, async query(sql, p) { return client.query(sql, p); } };
  await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 }).catch((e) => { globalThis.__err = e; });
  assert.ok(updateParams, 'UPDATE executado: ' + (globalThis.__err?.stack ?? ''));
  // $12/$13 = entrada resolvida: DERIVADA candidata nao derruba a INFORMADA atual
  assert.equal(new Date(updateParams[11]).toISOString(), D1);
  assert.equal(updateParams[12], 'INFORMADA');
  assert.equal(updateParams[13], null);
  assert.equal(updateParams[14], null);
});
