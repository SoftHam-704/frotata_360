import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMonthlySales, garageCivilMonth } from '../../packages/shared-domain/src/garage-indicators.ts';
import { buildPanelPayload, mapPanelVehicleRow } from '../../apps/api/src/infra/renave-dealer-panel.ts';
import { mapVehicleRow } from '../../apps/api/src/infra/renave-dealer-pg.ts';

const sold = (id, soldAt, o = {}) => ({
  id, situation: 'VENDIDO', soldAt, soldAtSource: 'INFORMADA',
  saleValueCents: 2_500_000, acquisitionCostCents: 2_000_000, preparationCostCents: 100_000, ...o,
});

test('Fase 31 item 2 — computeMonthlySales: mes civil de Sao Paulo', async (t) => {
  const period = { start: '2026-01-01T03:00:00Z', end: '2026-04-01T03:00:00Z' }; // jan a mar (SP)

  await t.test('virada de mes e fuso: 2026-03-01T02:00Z ainda e fevereiro em SP', () => {
    assert.equal(garageCivilMonth(Date.parse('2026-03-01T02:00:00Z')), '2026-02');
    assert.equal(garageCivilMonth(Date.parse('2026-03-01T03:00:00Z')), '2026-03');
    const r = computeMonthlySales([
      sold('a', '2026-03-01T02:00:00Z'),
      sold('b', '2026-03-01T03:00:00Z'),
      sold('c', '2026-01-31T23:59:59-03:00'),
      sold('d', '2026-02-01T00:00:00-03:00'),
    ], { period });
    const by = Object.fromEntries(r.months.map((m) => [m.month, m]));
    assert.equal(by['2026-01'].units, 1);
    assert.equal(by['2026-02'].units, 2, 'a (02:00Z) e d caem em fevereiro');
    assert.equal(by['2026-03'].units, 1);
    assert.equal(by['2026-02'].saleValueCents, 5_000_000);
    assert.equal(by['2026-02'].marginCents, 2 * 400_000);
  });

  await t.test('meses sem venda: 0 unidades e valores null (nunca 0 inventado)', () => {
    const r = computeMonthlySales([sold('a', '2026-03-10T12:00:00Z')], { period });
    assert.deepEqual(r.months.map((m) => m.month), ['2026-01', '2026-02', '2026-03']);
    for (const m of r.months.slice(0, 2)) {
      assert.deepEqual([m.units, m.saleValueCents, m.marginCents], [0, null, null]);
    }
    assert.equal(r.semDado, 0);
  });

  await t.test('periodo atravessa o ano e inclui todos os meses; fora do periodo nao conta', () => {
    const r = computeMonthlySales([sold('a', '2025-12-15T12:00:00Z'), sold('x', '2026-02-10T12:00:00Z')], {
      period: { start: '2025-11-10T03:00:00Z', end: '2026-01-20T03:00:00Z' },
    });
    assert.deepEqual(r.months.map((m) => m.month), ['2025-11', '2025-12', '2026-01']);
    assert.equal(r.months[1].units, 1);
    assert.equal(r.months.reduce((s, m) => s + m.units, 0), 1);
  });

  await t.test('sem dado de venda/custo: conta a unidade, fica fora dos valores e entra em semDado', () => {
    const r = computeMonthlySales([
      sold('ok', '2026-02-10T12:00:00Z'),
      sold('semCusto', '2026-02-11T12:00:00Z', { acquisitionCostCents: null }),
      sold('semValor', '2026-02-12T12:00:00Z', { saleValueCents: null }),
      sold('semData', null, { soldAtSource: null }),
    ], { period });
    const fev = r.months.find((m) => m.month === '2026-02');
    assert.equal(fev.units, 3);
    assert.equal(fev.unitsWithData, 1);
    assert.equal(fev.saleValueCents, 2_500_000);
    assert.equal(fev.marginCents, 400_000);
    assert.equal(r.semDado, 3, 'dois sem valor/custo + um sem data de venda');
  });

  await t.test('mes so com veiculos sem dado: unidades > 0 e valores null', () => {
    const r = computeMonthlySales([sold('a', '2026-01-10T12:00:00Z', { saleValueCents: null })], { period });
    assert.deepEqual([r.months[0].units, r.months[0].saleValueCents, r.months[0].marginCents], [1, null, null]);
  });

  await t.test('estoque nao entra; periodo invalido lanca', () => {
    const r = computeMonthlySales([{ id: 's', situation: 'ESTOQUE' }], { period });
    assert.equal(r.months.every((m) => m.units === 0), true);
    assert.throws(() => computeMonthlySales([], { period: { start: '2026-02-01', end: '2026-01-01' } }));
  });
});

test('Fase 31 item 2 — payload do painel traz serieMensal no formato dos demais blocos', () => {
  const base = { vin_chassi: 'V', plate: 'P', renavam: '1', brand: 'Fiat', model: 'M', year_fab: 2023, year_model: 2024, color: 'Prata',
    odometer_km: 0, crv_type: 'DIGITAL', uf: 'PE', aptitude_status: 'APTO', stock_state: 'VENDIDO_AGUARDANDO_CRV', purchase_value_cents: '2000000',
    prep_cost_cents: '100000', sale_value_cents: '2500000', stock_entry_at: '2026-01-01T03:00:00Z', stock_entry_at_source: 'INFORMADA',
    sold_at_source: 'INFORMADA', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  const rows = [
    { ...base, id: '1', sold_at: '2026-03-01T02:00:00Z' }, // fevereiro em SP
    { ...base, id: '2', vin_chassi: 'V2', plate: 'P2', sold_at: '2026-03-20T12:00:00Z' },
    { ...base, id: '3', vin_chassi: 'V3', plate: 'P3', sold_at: '2026-03-21T12:00:00Z', purchase_value_cents: '0' },
  ];
  const settings = { stockEntryMilestone: null, agingBandLimitsDays: null, capitalParadoLimitDays: null, updatedByUserId: null, updatedAt: null };
  const period = { from: Date.parse('2026-01-01T03:00:00Z'), to: Date.parse('2026-04-01T03:00:00Z'), days: 90 };
  const common = { pendingOps: { total: 0, items: [] }, settings, readiness: {}, period, now: new Date('2026-04-10T12:00:00Z') };
  const p = buildPanelPayload({ ...common, vehicles: rows.map(mapPanelVehicleRow) });
  const b = p.serieMensal;
  assert.ok(b.fonte && b.formula && b.periodo?.tipo === 'PERIODO' && typeof b.semDado === 'number');
  assert.deepEqual(b.meses.map((m) => m.mes), ['2026-01', '2026-02', '2026-03']);
  assert.deepEqual(b.meses[0], { mes: '2026-01', unidades: 0, unidadesComDado: 0, valorVendaCents: null, margemBrutaCents: null });
  assert.equal(b.meses[1].unidades, 1, 'venda de 2026-03-01T02:00Z pertence a fevereiro');
  assert.equal(b.meses[2].unidades, 2);
  assert.equal(b.meses[2].unidadesComDado, 1, 'compra 0 e sem dado');
  assert.equal(b.meses[2].margemBrutaCents, 400_000);
  assert.equal(b.semDado, 1);
  // PG e local geram o mesmo bloco
  assert.deepEqual(buildPanelPayload({ ...common, vehicles: rows.map(mapVehicleRow) }).serieMensal, b);
  // loja vazia: todos os meses com unidades 0 e valores null
  const empty = buildPanelPayload({ ...common, vehicles: [] }).serieMensal;
  assert.equal(empty.meses.every((m) => m.unidades === 0 && m.valorVendaCents === null && m.margemBrutaCents === null), true);
  assert.equal(JSON.stringify(p).includes('"people"'), false);
});
