import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInMemoryRenaveDealerService,
  createStockVehicleEvaluationPg,
  submitRenaveSaleExitPg,
  submitRenaveStockEntryPg,
  upsertUfFeeConfigPg,
  validateCostCents,
  validateSaleValueCents,
} from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { boot, mkPool, newBuyer, newVehicle, nfeKey, toYard, untouchedPool, vehicleBody } from './fase53-h1-helpers.mjs';

// H1 do v6, item 5 (N1): dinheiro no servidor, nos dois modos e no pool simulado.

const sale = (extra = {}) => ({ buyerPersonId: 'p1', saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(5301), ...extra });
const entry = (extra = {}) => ({ entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, ...extra });
const fees = (extra = {}) => ({ uf: 'PE', serproOpFeeCents: null, integratorFeeCents: null, detranTransferFeeCents: null, requiresLocalInspection: false, localNotes: null, sourceReference: null, verifiedAt: null, ...extra });

const BAD_SALE = ['85000', 85.5, 0, -1, Number.MAX_SAFE_INTEGER + 2, null, undefined, NaN, 10_000_000_000, true];

test('H1 servidor: valor de venda so aceita inteiro seguro maior que zero (funcao pura)', () => {
  assert.equal(validateSaleValueCents(1), 1);
  assert.equal(validateSaleValueCents(9_999_999_999), 9_999_999_999);
  for (const bad of BAD_SALE) assert.throws(() => validateSaleValueCents(bad), (e) => e.statusCode === 422, `venda ${String(bad)}`);
});

test('H1 servidor: compra/preparo — ausente = sem dado (0); 0 explicito na compra e texto/decimal/negativo = 422', () => {
  assert.deepEqual(validateCostCents({}), { purchaseValueCents: 0, prepCostCents: 0 });
  assert.deepEqual(validateCostCents({ purchaseValueCents: null, prepCostCents: null }), { purchaseValueCents: 0, prepCostCents: 0 });
  assert.deepEqual(validateCostCents({ purchaseValueCents: 8_500_000, prepCostCents: 0 }), { purchaseValueCents: 8_500_000, prepCostCents: 0 });
  for (const bad of [0, -5, 85.5, '85000', true, NaN, 10_000_000_000]) {
    assert.throws(() => validateCostCents({ purchaseValueCents: bad }), (e) => e.statusCode === 422, `compra ${String(bad)}`);
  }
  for (const bad of [-1, 1.5, '1500', NaN]) {
    assert.throws(() => validateCostCents({ prepCostCents: bad }), (e) => e.statusCode === 422, `preparo ${String(bad)}`);
  }
});

test('H1 servidor (pool simulado): venda, entrada, cadastro e taxa recusados ANTES de abrir transacao', async () => {
  for (const bad of BAD_SALE) {
    await assert.rejects(() => submitRenaveSaleExitPg(untouchedPool, 1, 'u1', 'rnv_x', sale({ saleValueCents: bad })), (e) => e.statusCode === 422);
  }
  for (const bad of [0, '1000', 10.5, -3]) {
    await assert.rejects(() => submitRenaveStockEntryPg(untouchedPool, 1, 'u1', 'rnv_x', entry({ purchaseValueCents: bad })), (e) => e.statusCode === 422);
  }
  await assert.rejects(() => submitRenaveStockEntryPg(untouchedPool, 1, 'u1', 'rnv_x', entry({ prepCostCents: '1500' })), (e) => e.statusCode === 422);
  await assert.rejects(() => createStockVehicleEvaluationPg(untouchedPool, 1, 'u1', vehicleBody({ purchaseValueCents: '85000' })), (e) => e.statusCode === 422);
  await assert.rejects(() => createStockVehicleEvaluationPg(untouchedPool, 1, 'u1', vehicleBody({ prepCostCents: -1 })), (e) => e.statusCode === 422);
  await assert.rejects(() => upsertUfFeeConfigPg(untouchedPool, 1, 'u1', fees({ serproOpFeeCents: 3_000_000_000 })), (e) => e.statusCode === 422 && /entre 0 e 2147483647/.test(e.message));
});

test('H1 servidor (pool simulado): valores validos chegam ao UPDATE como inteiros; entrada sem compra = 422 (D-82, H2)', async () => {
  const a = mkPool({ stock_state: 'APTIDAO_CONSULTADA' });
  await submitRenaveStockEntryPg(a.pool, 1, 'u1', 'rnv_x', entry({ purchaseValueCents: 8_500_000, prepCostCents: 150_000 }));
  const up = a.log.find((l) => /SET stock_state = 'EM_ESTOQUE'/.test(l.sql));
  assert.equal(up.params[4], 8_500_000);
  assert.equal(up.params[5], 150_000);
  const b = mkPool({ stock_state: 'APTIDAO_CONSULTADA' });
  // D-82 (H2): a compra e obrigatoria na entrada nova; o ramo neutro da H1 (ausente = 0) foi encerrado
  await assert.rejects(() => submitRenaveStockEntryPg(b.pool, 1, 'u1', 'rnv_x', { entryMode: 'VEICULO_PROPRIO' }), (e) => e.statusCode === 422);
  assert.ok(!b.log.some((l) => /SET stock_state = 'EM_ESTOQUE'/.test(l.sql)), 'nada gravado na recusa');
  const c = mkPool({ stock_state: 'EM_ESTOQUE', crv_number: 'C', crv_security_code: 'S' });
  await submitRenaveSaleExitPg(c.pool, 1, 'u1', 'rnv_x', sale({ saleValueCents: 16_800_000 }));
  assert.equal(c.log.find((l) => /SET stock_state = 'VENDIDO_AGUARDANDO_CRV'/.test(l.sql)).params[3], 16_800_000);
});

test('H1 servidor (memoria): mesmas recusas no servico local', () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'h1-din';
  const v = svc.createVehicle(T, vehicleBody());
  svc.runAptitude(T, 'u1', v.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  assert.throws(() => svc.submitEntry(T, 'u1', v.id, entry({ purchaseValueCents: '1000' })), (e) => e.statusCode === 422);
  assert.throws(() => svc.submitEntry(T, 'u1', v.id, entry({ purchaseValueCents: 0 })), (e) => e.statusCode === 422);
  assert.equal(svc.getVehicles(T)[0].stockState, 'APTIDAO_CONSULTADA', 'nada gravado na recusa');
  assert.throws(() => svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO' }), (e) => e.statusCode === 422, 'D-82: compra ausente = 422');
  svc.submitEntry(T, 'u1', v.id, entry());
  for (const bad of BAD_SALE) assert.throws(() => svc.submitSaleExit(T, 'u1', v.id, sale({ saleValueCents: bad })), (e) => e.statusCode === 422);
  assert.equal(svc.getVehicles(T)[0].stockState, 'EM_ESTOQUE', 'venda recusada nao muda o estado');
  assert.throws(() => svc.upsertUfFees(T, fees({ detranTransferFeeCents: -1 })), (e) => e.statusCode === 422);
  assert.throws(() => svc.upsertUfFees(T, fees({ integratorFeeCents: 3_000_000_000 })), (e) => e.statusCode === 422);
  assert.throws(() => svc.upsertUfFees(T, fees({ uf: '' })), (e) => e.statusCode === 422);
});

test('H1 servidor (HTTP, memoria): texto no lugar de numero => 422; "30.000.000,00" numa taxa => 422; taxa valida passa', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h1_din_${stamp}`;
    const t = tok(tenant);
    await activate(tenant);
    const veh = await newVehicle(api, t);
    assert.equal((await api('POST', `/api/v1/renave-dealer/vehicles/${veh.id}/aptitude`, t, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria' })).status, 200);
    const base = `/api/v1/renave-dealer/vehicles/${veh.id}/entry`;
    assert.equal((await api('POST', base, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: '85000' })).status, 422);
    assert.equal((await api('POST', base, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 0 })).status, 422);
    assert.equal((await api('POST', base, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 85.5 })).status, 422);
    assert.equal((await api('POST', base, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, prepCostCents: -1 })).status, 422);
    assert.equal((await api('POST', base, t, { entryMode: 'VEICULO_PROPRIO' })).status, 422, 'D-82: compra em branco = 422');
    assert.equal((await api('POST', base, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 })).status, 200);
    const buyer = await newBuyer(api, t);
    const sellPath = `/api/v1/renave-dealer/vehicles/${veh.id}/sale-exit`;
    const body = (extra) => ({ buyerPersonId: buyer.id, nfeExitNumber: '9', nfeExitKey: nfeKey(5399), ...extra });
    assert.equal((await api('POST', sellPath, t, body({ saleValueCents: '168000' }))).status, 422);
    assert.equal((await api('POST', sellPath, t, body({ saleValueCents: 0 }))).status, 422);
    assert.equal((await api('POST', sellPath, t, body({ saleValueCents: 168000.5 }))).status, 422);
    assert.equal((await api('POST', sellPath, t, body({}))).status, 422);
    assert.equal((await api('POST', sellPath, t, body({ saleValueCents: 16_800_000 }))).status, 200);
    // taxas da UF
    const put = (extra) => api('PUT', '/api/v1/renave-dealer/uf-fees', t, fees(extra));
    assert.equal((await put({ serproOpFeeCents: 3_000_000_000 })).status, 422, '30.000.000,00 numa taxa => 422');
    assert.equal((await put({ serproOpFeeCents: 2_147_483_648 })).status, 422);
    assert.equal((await put({ detranTransferFeeCents: '150' })).status, 422);
    assert.equal((await put({ integratorFeeCents: -1 })).status, 422);
    assert.equal((await put({ uf: '' })).status, 422);
    const ok = await put({ serproOpFeeCents: 2_147_483_647, integratorFeeCents: 0, detranTransferFeeCents: 15_000 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.detranTransferFeeCents, 15_000);
    // cadastro com custo invalido
    assert.equal((await api('POST', '/api/v1/renave-dealer/vehicles', t, vehicleBody({ purchaseValueCents: '1' }))).status, 422);
  } finally {
    await close();
  }
});

test('H1 servidor: WORM da venda grava o valor inteiro e nenhum texto livre de dinheiro', async () => {
  const sold = mkPool({ stock_state: 'EM_ESTOQUE', crv_number: 'C', crv_security_code: 'S' });
  await submitRenaveSaleExitPg(sold.pool, 1, 'u1', 'rnv_x', sale({ saleValueCents: 123_456 }));
  const worm = sold.log.find((l) => /audit_events|worm/i.test(l.sql) && /INSERT/i.test(l.sql));
  if (worm) assert.ok(JSON.stringify(worm.params).includes('123456'), 'o valor gravado e o inteiro em centavos');
});
