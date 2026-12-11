import test from 'node:test';
import assert from 'node:assert/strict';
import { submitRenaveStockEntryPg } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { boot, mkPool, newBuyer, newVehicle, nfeKey, toYard } from './fase53-h1-helpers.mjs';

// H1 do v6, item 16: a recompra nao e liberada pela rota ate a H3.
test('H1 recompra (HTTP): entrada de veiculo ja vendido = 409 com a mensagem honesta', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h1_rec_${stamp}`;
    const t = tok(tenant);
    await activate(tenant);
    const v = await newVehicle(api, t);
    await toYard(api, t, v.id);
    const buyer = await newBuyer(api, t);
    const s = await api('POST', `/api/v1/renave-dealer/vehicles/${v.id}/sale-exit`, t, { buyerPersonId: buyer.id, saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(5701), belowCostReason: 'Venda de teste abaixo do custo, autorizada pela gerencia' });
    assert.equal(s.status, 200);
    const again = await api('POST', `/api/v1/renave-dealer/vehicles/${v.id}/entry`, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 });
    assert.equal(again.status, 409);
    assert.match(JSON.stringify(again.body), /recompra deste chassi chega na pr/);
  } finally {
    await close();
  }
});

test('H1 recompra (pool simulado): allowRepurchase=false recusa depois da trava e sem UPDATE; primeiro ciclo passa', async () => {
  const sold = mkPool({ stock_state: 'VENDIDO_AGUARDANDO_CRV' });
  await assert.rejects(
    () => submitRenaveStockEntryPg(sold.pool, 1, 'u1', 'rnv_x', { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 }, { allowRepurchase: false }),
    (e) => e.statusCode === 409,
  );
  assert.ok(sold.log.some((l) => /FOR NO KEY UPDATE/.test(l.sql)), 'a trava veio antes da recusa');
  assert.ok(!sold.log.some((l) => /UPDATE frotas.renave_stock_vehicles/.test(l.sql)), 'nenhum UPDATE');
  const fresh = mkPool({ stock_state: 'APTIDAO_CONSULTADA' });
  await submitRenaveStockEntryPg(fresh.pool, 1, 'u1', 'rnv_x', { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 }, { allowRepurchase: false });
  assert.ok(fresh.log.some((l) => /SET stock_state = 'EM_ESTOQUE'/.test(l.sql)), 'primeiro ciclo nao e recompra');
});
