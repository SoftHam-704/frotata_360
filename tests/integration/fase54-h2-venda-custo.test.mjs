import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessSaleCost,
  checkClientIdempotencyKey,
  createInMemoryRenaveDealerService,
  refuseCostsOnVehicleCreate,
  submitRenaveSaleExitPg,
  validateEntryCosts,
} from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { boot, mkPool, newBuyer, newVehicle, nfeKey, toYard, vehicleBody } from './fase53-h1-helpers.mjs';

// H2 do v6: D-66r (venda abaixo do custo; custo gravado pelo servidor), D-82 (compra obrigatoria), achado 17 (prefixos reservados).

const CPF_A = '52998224725';
const REASON = 'Giro lento do estoque, liquidacao do mes';
const saleBody = (extra = {}) => ({ buyerPersonId: 'p1', saleValueCents: 2_000_000, nfeExitNumber: '1', nfeExitKey: nfeKey(8001), ...extra });

test('H2 D-82: entrada nova exige compra > 0 (ausente, nula ou zero = 422), nos dois titulos; 0 so em registro antigo', () => {
  for (const mode of ['VEICULO_PROPRIO', 'USADO_TERCEIRO']) {
    for (const bad of [undefined, null, 0, -1, '1000', 10.5, NaN]) {
      assert.throws(() => validateEntryCosts({ entryMode: mode, purchaseValueCents: bad }), (e) => e.statusCode === 422, `${mode} ${String(bad)}`);
    }
    assert.deepEqual(validateEntryCosts({ entryMode: mode, purchaseValueCents: 8_500_000 }), { purchaseValueCents: 8_500_000, prepCostCents: 0 });
  }
  assert.throws(() => validateEntryCosts({ entryMode: 'VEICULO_PROPRIO' }), (e) => /art\. 16, IV/.test(e.message));
  assert.throws(() => validateEntryCosts({ entryMode: 'USADO_TERCEIRO' }), (e) => /art\. 15, V/.test(e.message));
});

test('H2 cadastro (POST /vehicles) nao aceita custo: o custo nasce na entrada', async () => {
  assert.throws(() => refuseCostsOnVehicleCreate({ purchaseValueCents: 1000 }), (e) => e.statusCode === 422 && /informado na entrada/.test(e.message));
  assert.throws(() => refuseCostsOnVehicleCreate({ prepCostCents: 0 }), (e) => e.statusCode === 422);
  assert.doesNotThrow(() => refuseCostsOnVehicleCreate({}));
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_cad_${stamp}`;
    await activate(tenant);
    const t = tok(tenant, 'OPERATOR');
    assert.equal((await api('POST', '/api/v1/renave-dealer/vehicles', t, vehicleBody({ purchaseValueCents: 1_000_000 }))).status, 422);
    assert.equal((await api('POST', '/api/v1/renave-dealer/vehicles', t, vehicleBody({ prepCostCents: 5000 }))).status, 422);
    const ok = await api('POST', '/api/v1/renave-dealer/vehicles', t, vehicleBody());
    assert.equal(ok.status, 201);
    assert.equal(ok.body.purchaseValueCents, 0);
  } finally {
    await close();
  }
});

test('H2 achado 17: chave de cliente nao pode usar os prefixos reservados do servidor', () => {
  for (const k of ['cnc_1', 'ent_x', 'sai_x', 'apt_x', 'est_x', 'ENT_x', 'Cnc_9']) {
    assert.throws(() => checkClientIdempotencyKey(k), (e) => e.statusCode === 422, k);
  }
  assert.equal(checkClientIdempotencyKey('minha-chave-1'), 'minha-chave-1');
  assert.equal(checkClientIdempotencyKey('entrada1'), 'entrada1', 'ent sem sublinhado nao e reservado');
  assert.equal(checkClientIdempotencyKey(undefined), undefined);
  assert.equal(checkClientIdempotencyKey(''), undefined);
  assert.throws(() => checkClientIdempotencyKey(123), (e) => e.statusCode === 422);
});

test('H2 D-66r (funcao pura): custo gravado = compra + preparo; abaixo do custo e custo desconhecido exigem gerente/dono e motivo limpo', () => {
  const v = { purchaseValueCents: 5_000_000, prepCostCents: 200_000 };
  assert.equal(assessSaleCost(v, 5_200_000, { actorRole: 'OPERATOR' }), null, 'no custo passa para qualquer papel');
  assert.equal(assessSaleCost(v, 9_000_000, {}), null);
  // abaixo do custo
  assert.throws(() => assessSaleCost(v, 5_199_999, { actorRole: 'OPERATOR', belowCostReason: REASON }), (e) => e.statusCode === 403 && /peça ao gerente/.test(e.message));
  assert.throws(() => assessSaleCost(v, 5_199_999, {}), (e) => e.statusCode === 403, 'sem papel = fechado');
  assert.throws(() => assessSaleCost(v, 4_000_000, { actorRole: 'FLEET_MANAGER' }), (e) => e.statusCode === 422, 'sem motivo');
  assert.throws(() => assessSaleCost(v, 4_000_000, { actorRole: 'FLEET_MANAGER', belowCostReason: 'curto' }), (e) => e.statusCode === 422);
  assert.throws(() => assessSaleCost(v, 4_000_000, { actorRole: 'ADMIN', belowCostReason: `cliente ${CPF_A}` }), (e) => e.statusCode === 422 && !e.message.includes(CPF_A));
  assert.deepEqual(assessSaleCost(v, 4_000_000, { actorRole: 'FLEET_MANAGER', belowCostReason: REASON }), { costCents: 5_200_000, costKnown: true, reason: REASON });
  // compra 0 = custo desconhecido: exige o mesmo motivo, ate com preco alto
  const legacy = { purchaseValueCents: 0, prepCostCents: 0 };
  assert.throws(() => assessSaleCost(legacy, 9_999_000, { actorRole: 'OPERATOR' }), (e) => e.statusCode === 403 && /custo de compra/.test(e.message));
  assert.throws(() => assessSaleCost(legacy, 9_999_000, { actorRole: 'ADMIN' }), (e) => e.statusCode === 422);
  assert.equal(assessSaleCost(legacy, 9_999_000, { actorRole: 'ADMIN', belowCostReason: REASON })?.costKnown, false);
});

test('H2 D-66r (HTTP, memoria): OPERATOR 403 abaixo do custo; gerente e dono com motivo; custo do corpo e ignorado; no custo passa', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_venda_${stamp}`;
    await activate(tenant);
    const [op, mgr, adm] = [tok(tenant, 'OPERATOR'), tok(tenant, 'FLEET_MANAGER'), tok(tenant, 'ADMIN')];
    const buyer = await newBuyer(api, mgr);
    const sell = (id, n, token, extra) => api('POST', `/api/v1/renave-dealer/vehicles/${id}/sale-exit`, token, {
      buyerPersonId: buyer.id, saleValueCents: 3_000_000, nfeExitNumber: String(n), nfeExitKey: nfeKey(8100 + n), ...extra,
    });
    const mk = async () => { const v = await newVehicle(api, mgr); await toYard(api, mgr, v.id, { purchaseValueCents: 4_000_000, prepCostCents: 100_000 }); return v; };

    const a = await mk();
    const r1 = await sell(a.id, 1, op, { belowCostReason: REASON });
    assert.equal(r1.status, 403);
    assert.match(r1.body.error, /peça ao gerente/);
    const ovA = await api('GET', '/api/v1/renave-dealer/overview', op);
    assert.equal(ovA.body.vehicles.find((x) => x.id === a.id).stockState, 'EM_ESTOQUE', 'recusa nao muda o estado');
    // custo falso no corpo nao engana o servidor
    const r2 = await sell(a.id, 1, mgr, { costCents: 1, purchaseValueCents: 1, prepCostCents: 0, custo: 1 });
    assert.equal(r2.status, 422, 'gerente sem motivo');
    const r3 = await sell(a.id, 1, mgr, { belowCostReason: `abaixo do custo para ${CPF_A}` });
    assert.equal(r3.status, 422);
    assert.ok(!JSON.stringify(r3.body).includes(CPF_A));
    const r4 = await sell(a.id, 1, mgr, { belowCostReason: REASON });
    assert.equal(r4.status, 200, JSON.stringify(r4.body));
    // dono tambem aprova
    const b = await mk();
    assert.equal((await sell(b.id, 2, adm, { belowCostReason: REASON })).status, 200);
    // no custo (compra + preparo = 4.100.000): qualquer papel vende
    const c = await mk();
    assert.equal((await sell(c.id, 3, op, { saleValueCents: 4_100_000 })).status, 200);
    const d = await mk();
    assert.equal((await sell(d.id, 4, op, { saleValueCents: 4_099_999 })).status, 403, 'um centavo abaixo do custo');
  } finally {
    await close();
  }
});

test('H2 D-66r (pool simulado): custo vem da linha travada; recusa antes de qualquer UPDATE; WORM com custo, preco e autor, sem documento', async () => {
  const worm = (m) => m.log.filter((l) => /INSERT INTO frotas\.audit_events/.test(l.sql));
  // custo conhecido 5.000.000 + 200.000; preco 4.000.000
  const known = () => mkPool({ stock_state: 'EM_ESTOQUE', crv_number: 'C', crv_security_code: 'S', purchase_value_cents: 5_000_000, prep_cost_cents: 200_000 });
  const a = known();
  await assert.rejects(() => submitRenaveSaleExitPg(a.pool, 1, 'u1', 'rnv_x', saleBody({ saleValueCents: 4_000_000 }), { actorRole: 'OPERATOR', belowCostReason: REASON }), (e) => e.statusCode === 403);
  assert.ok(a.log.some((l) => /FOR NO KEY UPDATE/.test(l.sql)), 'o custo foi lido depois da trava da linha');
  assert.ok(!a.log.some((l) => /UPDATE frotas\.renave_stock_vehicles/.test(l.sql)), 'nenhum UPDATE na recusa');
  assert.ok(!a.log.some((l) => /INSERT INTO frotas\.renave_operations_queue/.test(l.sql)), 'nenhuma operacao gravada na recusa');
  const b = known();
  await submitRenaveSaleExitPg(b.pool, 1, 'gerente-1', 'rnv_x', saleBody({ saleValueCents: 4_000_000 }), { actorRole: 'FLEET_MANAGER', belowCostReason: REASON });
  assert.ok(b.log.some((l) => /UPDATE frotas\.renave_stock_vehicles/.test(l.sql)));
  const logged = worm(b).map((l) => JSON.stringify(l.params)).join('\n');
  assert.match(logged, /RENAVE_SALE_BELOW_COST_APPROVED/);
  assert.match(logged, /5200000/, 'custo gravado (compra + preparo)');
  assert.match(logged, /4000000/, 'preco de venda');
  assert.match(logged, /gerente-1/, 'autor');
  assert.ok(!logged.includes(CPF_A));
  // acima do custo: nenhum evento de aprovacao
  const c = known();
  await submitRenaveSaleExitPg(c.pool, 1, 'u1', 'rnv_x', saleBody({ saleValueCents: 5_200_000 }), { actorRole: 'OPERATOR' });
  assert.ok(!worm(c).some((l) => /BELOW_COST/.test(JSON.stringify(l.params))));
  // custo desconhecido (compra 0 = registro antigo)
  const d = mkPool({ stock_state: 'EM_ESTOQUE', crv_number: 'C', crv_security_code: 'S', purchase_value_cents: 0, prep_cost_cents: 0 });
  await assert.rejects(() => submitRenaveSaleExitPg(d.pool, 1, 'u1', 'rnv_x', saleBody({ saleValueCents: 9_000_000 }), { actorRole: 'OPERATOR' }), (e) => e.statusCode === 403);
  const e2 = mkPool({ stock_state: 'EM_ESTOQUE', crv_number: 'C', crv_security_code: 'S', purchase_value_cents: 0, prep_cost_cents: 0 });
  await submitRenaveSaleExitPg(e2.pool, 1, 'u1', 'rnv_x', saleBody({ saleValueCents: 9_000_000 }), { actorRole: 'ADMIN', belowCostReason: REASON });
  assert.ok(worm(e2).some((l) => JSON.parse(l.params[5] ?? '{}').costKnown === false), 'WORM registra custo desconhecido');
});

test('H2 D-66r (memoria): o servico local aplica a mesma regra; sem papel informado, a venda abaixo do custo fica fechada', () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'h2-venda';
  const v = svc.createVehicle(T, vehicleBody());
  svc.runAptitude(T, 'u1', v.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 5_000_000 });
  assert.throws(() => svc.submitSaleExit(T, 'u1', v.id, saleBody({ saleValueCents: 4_000_000 })), (e) => e.statusCode === 403);
  assert.throws(() => svc.submitSaleExit(T, 'u1', v.id, saleBody({ saleValueCents: 4_000_000 }), { actorRole: 'OPERATOR', belowCostReason: REASON }), (e) => e.statusCode === 403);
  assert.equal(svc.getVehicles(T)[0].stockState, 'EM_ESTOQUE');
  const ok = svc.submitSaleExit(T, 'u1', v.id, saleBody({ saleValueCents: 4_000_000 }), { actorRole: 'FLEET_MANAGER', belowCostReason: REASON });
  assert.equal(ok.vehicle.stockState, 'VENDIDO_AGUARDANDO_CRV');
});

test('H2 prefixos reservados (HTTP): entrada e venda recusam chave de cliente com prefixo do sistema', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_pref_${stamp}`;
    await activate(tenant);
    const mgr = tok(tenant, 'FLEET_MANAGER');
    const v = await newVehicle(api, mgr);
    await api('POST', `/api/v1/renave-dealer/vehicles/${v.id}/aptitude`, mgr, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria' });
    const E = `/api/v1/renave-dealer/vehicles/${v.id}/entry`;
    for (const k of ['ent_1', 'cnc_1', 'sai_1', 'apt_1', 'est_1']) {
      assert.equal((await api('POST', E, mgr, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1_000_000, idempotencyKey: k })).status, 422, k);
    }
    assert.equal((await api('POST', E, mgr, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1_000_000, idempotencyKey: 'minha-chave-1' })).status, 200);
  } finally {
    await close();
  }
});
