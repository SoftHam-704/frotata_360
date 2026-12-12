import test from 'node:test';
import assert from 'node:assert/strict';
import { submitRenaveSaleExitPg, toPublicVehicle } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { boot, mkPool, newBuyer, newVehicle, nfeKey, toYard, vehicleBody } from './fase53-h1-helpers.mjs';

// H1 do v6, item 6 (D-69): o codigo de seguranca do CRV nunca sai do servidor.
const SEGREDO = 'SEGREDO-CRV-777';
const KEY = /"crvSecurityCode"\s*:/; // a chave exata; "crvSecurityCodeInformed" nao casa por causa da aspa

test('H1 CRV: nenhuma rota da garagem devolve a chave crvSecurityCode nem o valor; so crvSecurityCodeInformed', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h1_crv_${stamp}`;
    const t = tok(tenant);
    await activate(tenant);
    const seen = [];
    const take = (label, r) => { seen.push([label, JSON.stringify(r.body)]); return r; };
    const veh = take('create', await api('POST', '/api/v1/renave-dealer/vehicles', t, vehicleBody()));
    assert.equal(veh.status, 201);
    assert.equal(veh.body.crvSecurityCodeInformed, true);
    const id = veh.body.id;
    take('apt', await api('POST', `/api/v1/renave-dealer/vehicles/${id}/aptitude`, t, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria' }));
    take('entry', await api('POST', `/api/v1/renave-dealer/vehicles/${id}/entry`, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 }));
    const buyer = await newBuyer(api, t);
    take('sale', await api('POST', `/api/v1/renave-dealer/vehicles/${id}/sale-exit`, t, { buyerPersonId: buyer.id, saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(5601) }));
    take('confirm', await api('POST', `/api/v1/renave-dealer/vehicles/${id}/confirm-crv`, t, { newCrvIssuedAt: new Date().toISOString(), evidenceNote: 'CRLV-e novo conferido no balcao' }));
    take('overview', await api('GET', '/api/v1/renave-dealer/overview', t));
    take('list', await api('GET', '/api/v1/renave-dealer/vehicles', t));
    take('book', await api('GET', '/api/v1/renave-dealer/book', t));
    for (const [label, json] of seen) {
      assert.ok(!KEY.test(json), `${label}: a chave crvSecurityCode vazou`);
      assert.ok(!json.includes(SEGREDO), `${label}: o valor do codigo vazou`);
    }
  } finally {
    await close();
  }
});

test('H1 CRV: venda com codigo diferente do gravado = 409; igual ou ausente passa', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h1_crv2_${stamp}`;
    const t = tok(tenant);
    await activate(tenant);
    const buyer = await newBuyer(api, t);
    const sell = (id, n, extra) => api('POST', `/api/v1/renave-dealer/vehicles/${id}/sale-exit`, t, { buyerPersonId: buyer.id, saleValueCents: 2000, nfeExitNumber: String(n), nfeExitKey: nfeKey(5610 + n), belowCostReason: 'Venda de teste abaixo do custo, autorizada pela gerencia', ...extra });
    const a = await newVehicle(api, t);
    await toYard(api, t, a.id);
    assert.equal((await sell(a.id, 1, { crvSecurityCode: 'OUTRO-CODIGO' })).status, 409);
    assert.equal((await sell(a.id, 1, { crvSecurityCode: SEGREDO })).status, 200, 'igual ao gravado');
    const b = await newVehicle(api, t);
    await toYard(api, t, b.id);
    assert.equal((await sell(b.id, 2, {})).status, 200, 'ausente usa o gravado');
  } finally {
    await close();
  }
});

test('H1 CRV (pool simulado): venda usa o gravado, recusa o diferente e aceita o do corpo quando nao ha gravado', async () => {
  const mk = (extra) => mkPool({ stock_state: 'EM_ESTOQUE', ...extra });
  const sale = (extra) => ({ buyerPersonId: 'p1', saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(5620), ...extra });
  const upd = (m) => m.log.find((l) => /UPDATE frotas.renave_stock_vehicles/.test(l.sql));
  const a = mk({ crv_number: 'C1', crv_security_code: 'GRAVADO' });
  await assert.rejects(() => submitRenaveSaleExitPg(a.pool, 1, 'u1', 'rnv_x', sale({ crvSecurityCode: 'DIFERENTE' })), (e) => e.statusCode === 409);
  assert.equal(upd(a), undefined, 'nada gravado na recusa');
  const b = mk({ crv_number: 'C1', crv_security_code: 'GRAVADO' });
  await submitRenaveSaleExitPg(b.pool, 1, 'u1', 'rnv_x', sale({}));
  assert.equal(upd(b).params[7], 'GRAVADO');
  const c = mk({});
  await submitRenaveSaleExitPg(c.pool, 1, 'u1', 'rnv_x', sale({ crvNumber: 'N9', crvSecurityCode: 'DOCORPO' }));
  assert.equal(upd(c).params[6], 'N9');
  assert.equal(upd(c).params[7], 'DOCORPO');
  for (const l of [...b.log, ...c.log].filter((x) => /INSERT INTO frotas.(renave_operations_queue|audit)/.test(x.sql))) {
    const j = JSON.stringify(l.params);
    assert.ok(!j.includes('GRAVADO') && !j.includes('DOCORPO'), 'codigo nao vai para fila/auditoria');
  }
});

test('H1 CRV: toPublicVehicle remove o codigo e nao altera o objeto original', () => {
  const v = { id: 'x', crvNumber: 'C', crvSecurityCode: SEGREDO };
  const pub = toPublicVehicle(v);
  assert.equal(pub.crvSecurityCode, undefined);
  assert.equal(pub.crvSecurityCodeInformed, true);
  assert.equal(v.crvSecurityCode, SEGREDO, 'o original (servico em memoria) segue intacto');
  assert.equal(toPublicVehicle({ ...v, crvSecurityCode: null }).crvSecurityCodeInformed, false);
});
