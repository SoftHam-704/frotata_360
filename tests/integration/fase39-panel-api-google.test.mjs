import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { mapVehicleRow } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import {
  buildPanelPayload,
  mapPanelVehicleRow,
  handleRenaveDealerPanelRoute,
} from '../../apps/api/src/infra/renave-dealer-panel.ts';

const NOW = new Date();
const daysAgo = (d) => new Date(NOW.getTime() - d * 86_400_000 - 3_600_000).toISOString();

const row = (o) => ({
  id: o.id, vin_chassi: `V${o.id}`, plate: o.plate, renavam: '1', brand: o.brand ?? 'Toyota', model: 'M',
  year_fab: 2023, year_model: 2024, color: 'Prata', odometer_km: 0, crv_type: 'DIGITAL', uf: 'PE', stock_state: o.state,
  aptitude_status: o.apt ?? 'APTO', purchase_value_cents: String(o.buy ?? 0), prep_cost_cents: o.prep ?? '0',
  sale_value_cents: o.sale ?? null, listed_price_cents: null,
  stock_entry_at: o.entry ?? null, stock_entry_at_source: o.entry ? 'INFORMADA' : null,
  ready_for_sale_at: o.ready ?? null, ready_for_sale_at_source: o.ready ? 'INFORMADA' : null,
  sold_at: o.sold ?? null, sold_at_source: o.sold ? 'INFORMADA' : null,
  created_at: '2026-01-01T00:00:00Z', updated_at: o.upd ?? '2026-01-01T00:00:00Z',
});

const ROWS = [
  row({ id: '1', plate: 'AAA0001', state: 'EM_ESTOQUE', buy: 5_000_000, prep: '250000', entry: daysAgo(10), ready: daysAgo(3), upd: '2026-03-01T00:00:00Z' }),
  row({ id: '2', plate: 'AAA0002', state: 'ESTOQUE_VINCULADO', buy: 3_000_000, prep: '0', entry: daysAgo(40), upd: '2026-03-02T00:00:00Z' }),
  row({ id: '3', plate: 'AAA0003', state: 'EM_ESTOQUE', buy: 0, prep: '900', entry: daysAgo(5), upd: '2026-03-03T00:00:00Z' }),
  row({ id: '4', plate: 'BBB0001', state: 'VENDIDO_AGUARDANDO_CRV', buy: 2_000_000, sale: '2500000', entry: daysAgo(90), sold: daysAgo(7), upd: '2026-03-04T00:00:00Z' }),
  row({ id: '5', plate: 'BBB0002', state: 'VENDIDO_AGUARDANDO_CRV', buy: 2_000_000, sale: '2500000', sold: daysAgo(20), upd: '2026-03-05T00:00:00Z' }),
  row({ id: '6', plate: 'BBB0003', state: 'VENDIDO_AGUARDANDO_CRV', buy: 1_000_000, upd: '2026-03-06T00:00:00Z' }),
  row({ id: '7', plate: 'CCC0002', state: 'EM_AVALIACAO', apt: 'NAO_CONSULTADA', buy: 100, upd: '2026-03-07T00:00:00Z' }),
  row({ id: '8', plate: 'CCC0001', state: 'EM_AVALIACAO', apt: 'NAO_CONSULTADA', buy: 100, upd: '2026-03-08T00:00:00Z' }),
  row({ id: '9', plate: 'DDD0001', state: 'BAIXADO_CRV_EMITIDO', buy: 100, sale: '200', entry: daysAgo(100), sold: daysAgo(30), upd: '2026-03-09T00:00:00Z' }),
];
const period = { from: Date.parse('2026-01-01T03:00:00Z'), to: Date.parse('2026-12-31T03:00:00Z'), days: 364 };
const settingsOf = (m) => ({ stockEntryMilestone: m, agingBandLimitsDays: [30, 60], capitalParadoLimitDays: null, updatedByUserId: 'u', updatedAt: null });

test('Fase 39: filaAcao com itens de aptidao pendente (por placa) e transferencias em aberto (dias desc, null por ultimo)', () => {
  const p = buildPanelPayload({
    vehicles: ROWS.map(mapPanelVehicleRow), pendingOps: { total: 0, items: [] }, settings: settingsOf('ENTRADA_ESTOQUE'),
    readiness: {}, period, now: NOW,
  });
  const f = p.filaAcao;
  assert.equal(f.aptidaoPendente.total, 2);
  assert.deepEqual(f.aptidaoPendente.itens, [
    { stockVehicleId: '8', placa: 'CCC0001' },
    { stockVehicleId: '7', placa: 'CCC0002' },
  ]);
  assert.equal(f.transferenciasEmAberto.total, 3);
  assert.deepEqual(f.transferenciasEmAberto.itens, [
    { stockVehicleId: '5', placa: 'BBB0002', dias: 20 },
    { stockVehicleId: '4', placa: 'BBB0001', dias: 7 },
    { stockVehicleId: '6', placa: 'BBB0003', dias: null },
  ]);
});

function fakePool(rows, settings, calls) {
  const client = {
    release() {},
    async query(text, params = []) {
      calls.push({ text, params });
      const t = String(text);
      if (/^\s*(BEGIN|COMMIT|ROLLBACK|SET LOCAL)/.test(t) || /set_config/.test(t)) return { rows: [] };
      if (/GROUP BY stock_state/.test(t)) {
        assert.match(t, /empresa_id = \$1/);
        const m = {};
        for (const r of rows) m[r.stock_state] = (m[r.stock_state] ?? 0) + 1;
        return { rows: Object.entries(m).map(([stock_state, n]) => ({ stock_state, n })) };
      }
      if (/count\(\*\)::int AS n FROM frotas.renave_stock_vehicles/.test(t)) return { rows: [{ n: rows.length }] };
      if (/stock_entry_milestone/.test(t)) {
        return { rows: [{ stock_entry_milestone: settings.stockEntryMilestone, aging_band_limits_days: settings.agingBandLimitsDays, capital_parado_limit_days: null, updated_by_user_id: null, updated_at: null }] };
      }
      if (/FROM frotas.renave_stock_vehicles/.test(t)) return { rows };
      throw new Error(`consulta inesperada: ${t.slice(0, 60)}`);
    },
  };
  return { connect: async () => client, query: client.query };
}

async function callList(mode, rows, settings, qs = '') {
  let out;
  const calls = [];
  const ctx = {
    method: 'GET', pathname: '/api/v1/renave-dealer/panel/vehicles', query: new URLSearchParams(qs),
    actor: { id: 'u', role: 'ADMIN' }, tenantId: 't1',
    pg: mode === 'pg' ? { pool: fakePool(rows, settings, calls), empresaId: 7 } : null,
    local: {
      dealer: { getVehicles: () => rows.map(mapVehicleRow) },
      settings: { get: () => settings },
    },
    readiness: {}, readBody: async () => ({}), send: (s, b) => { out = { status: s, body: b }; },
  };
  assert.equal(await handleRenaveDealerPanelRoute(ctx), true);
  return { ...out, calls };
}

test('Fase 39: lista de veiculos com custoTotalCents e diasNoPatio (marco configurado, patio apenas)', async () => {
  const byId = (b) => Object.fromEntries(b.items.map((i) => [i.id, i]));
  const e = byId((await callList('pg', ROWS, settingsOf('ENTRADA_ESTOQUE'), 'pageSize=100')).body);
  assert.equal(e['1'].custoTotalCents, 5_250_000);
  assert.equal(e['2'].custoTotalCents, 3_000_000, 'preparo 0 conta 0 se ha compra');
  assert.equal(e['3'].custoTotalCents, null, 'compra ausente => null');
  assert.equal(e['1'].diasNoPatio, 10);
  assert.equal(e['2'].diasNoPatio, 40);
  assert.equal(e['4'].diasNoPatio, null, 'vendido => null');
  assert.equal(e['7'].diasNoPatio, null, 'fora do patio => null');
  assert.equal(e['9'].diasNoPatio, null);

  const rdy = byId((await callList('pg', ROWS, settingsOf('PRONTO_PARA_VENDA'), 'pageSize=100')).body);
  assert.equal(rdy['1'].diasNoPatio, 3);
  assert.equal(rdy['2'].diasNoPatio, null, 'data do marco ausente => null');

  const none = byId((await callList('pg', ROWS, settingsOf(null), 'pageSize=100')).body);
  assert.equal(none['1'].diasNoPatio, null, 'marco nao configurado => null');
  assert.equal(none['1'].custoTotalCents, 5_250_000);
});

test('Fase 39: contagemPorEstado independe de pagina/filtro; PG (GROUP BY com empresa_id) e modo local identicos', async () => {
  const settings = settingsOf('ENTRADA_ESTOQUE');
  const esperado = { EM_ESTOQUE: 2, ESTOQUE_VINCULADO: 1, VENDIDO_AGUARDANDO_CRV: 3, EM_AVALIACAO: 2, BAIXADO_CRV_EMITIDO: 1 };
  for (const qs of ['', 'pageSize=2&page=2', 'state=EM_ESTOQUE', 'q=BBB', 'state=EM_AVALIACAO&q=zzz']) {
    const pg = await callList('pg', ROWS, settings, qs);
    const local = await callList('local', ROWS, settings, qs);
    assert.deepEqual(pg.body.contagemPorEstado, esperado, qs);
    assert.deepEqual(local.body.contagemPorEstado, esperado, qs);
  }
  // modo local: itens enriquecidos iguais aos do PG para a mesma pagina completa
  const pgAll = (await callList('pg', ROWS, settings, 'pageSize=100')).body;
  const localAll = (await callList('local', ROWS, settings, 'pageSize=100')).body;
  const pick = (b) => b.items.map((i) => [i.id, i.custoTotalCents, i.diasNoPatio]).sort();
  assert.deepEqual(pick(localAll), pick(pgAll));
  const { calls } = await callList('pg', ROWS, settings);
  const g = calls.find((c) => /GROUP BY stock_state/.test(c.text));
  assert.ok(g, 'uma consulta GROUP BY');
  assert.deepEqual(g.params, [7], 'filtra por empresa_id');
  assert.equal(calls.filter((c) => /ROLLBACK TO SAVEPOINT/i.test(c.text)).length, 0);
});

test('Fase 39: contrato aditivo pela API real (loja vazia) - campos novos presentes, sem numero inventado', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-g39-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const tenant = `tnt_g39_${Date.now()}`;
    const token = signAuthToken({ sub: 'usr_admin', tenantId: tenant, role: 'ADMIN', email: 'a@g39.local', name: 'A' });
    const call = async (method, p, body) => {
      const res = await fetch(`${base}${p}`, {
        method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    assert.equal((await call('PUT', '/api/v1/settings/company', {
      businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    })).status, 200);
    const panel = await call('GET', '/api/v1/renave-dealer/panel?from=2026-01-01&to=2026-01-31');
    assert.equal(panel.status, 200);
    const fila = panel.body.filaAcao.valor ?? panel.body.filaAcao;
    assert.deepEqual(fila.aptidaoPendente, { total: 0, itens: [] });
    assert.deepEqual(fila.transferenciasEmAberto, { total: 0, itens: [] });
    const list = await call('GET', '/api/v1/renave-dealer/panel/vehicles');
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.contagemPorEstado, {});
    assert.deepEqual(list.body.items, []);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
