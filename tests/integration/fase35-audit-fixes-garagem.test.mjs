import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer, clientIpFromForwardedFor } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { computeMonthlySales } from '../../packages/shared-domain/src/garage-indicators.ts';
import {
  computeNfeCheckDigit,
  createInMemoryRenaveDealerService,
  parseInformedInstant,
  parseStrictInstant,
  submitRenaveSaleExitPg,
  submitRenaveStockEntryPg,
} from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { buildPanelPayload, mapPanelVehicleRow, parsePanelPeriod, upsertPanelSettingsPg } from '../../apps/api/src/infra/renave-dealer-panel.ts';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

function nfeKey(seq) {
  const base43 = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

async function boot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-f35-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const tok = (tenantId, role = 'ADMIN') =>
    signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@f35.local`, name: role });
  const raw = (method, p, token, body) =>
    fetch(`${baseUrl}${p}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body });
  const api = async (method, p, token, body) => {
    const res = await raw(method, p, token, body === undefined ? undefined : JSON.stringify(body));
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { api, raw, tok, stamp, close: () => new Promise((r) => server.close(r)) };
}

// ---------------------------------------------------------------------------
// Item 1 — ano 0000 derrubava o processo (laco infinito na serie mensal)
// ---------------------------------------------------------------------------
test('Fase 35 item 1 — computeMonthlySales: periodo gigante termina rapido (teto) e virada de ano e deterministica', { timeout: 20_000 }, () => {
  const t0 = Date.now();
  const gigante = computeMonthlySales([], { period: { start: '1990-01-01T03:00:00Z', end: '2200-01-01T03:00:00Z' } });
  assert.ok(Date.now() - t0 < 2000, 'termina rapido');
  assert.equal(gigante.months.length, 1200, 'teto duro de 1200 meses');
  // ano 0000 (Intl formata sem era): nunca trava e nunca passa do teto
  const zero = computeMonthlySales([], { period: { start: '0000-06-01T00:00:00Z', end: '0001-01-15T00:00:00Z' } });
  assert.ok(zero.months.length <= 1200);
  // virada de ano
  const virada = computeMonthlySales([], { period: { start: '2025-11-15T12:00:00Z', end: '2026-02-10T12:00:00Z' } });
  assert.deepEqual(virada.months.map((m) => m.month), ['2025-11', '2025-12', '2026-01', '2026-02']);
  // venda fora do mapa (teto) vai para semDado, sem excecao
  const r = computeMonthlySales(
    [{ id: 'x', situation: 'VENDIDO', soldAt: '2199-12-15T12:00:00Z', saleValueCents: 1, acquisitionCostCents: 1, preparationCostCents: 0 }],
    { period: { start: '1990-01-01T03:00:00Z', end: '2200-01-01T03:00:00Z' } },
  );
  assert.equal(r.semDado, 1);
});

test('Fase 35 item 1 — parsePanelPeriod e datas informadas recusam ano fora de 1990..2100', () => {
  for (const [from, to] of [['0000-06-01', '0001-01-15'], ['1989-12-31', '2026-01-01'], ['2026-01-01', '2101-01-01']]) {
    assert.throws(() => parsePanelPeriod(new URLSearchParams({ from, to })), (e) => e.statusCode === 400 && /Ano fora do intervalo/.test(e.message), `${from}..${to}`);
  }
  assert.doesNotThrow(() => parsePanelPeriod(new URLSearchParams({ from: '2026-01-01', to: '2026-01-31' })));
  assert.equal(parseStrictInstant('0000-06-15'), null);
  assert.equal(parseStrictInstant('2101-01-01T00:00:00Z'), null);
  assert.ok(parseStrictInstant('1990-01-01') !== null);
  assert.throws(() => parseInformedInstant('0000-06-15', 'Data da venda'), (e) => e.statusCode === 422);
});

test('Fase 35 item 1 — HTTP: painel com periodo 0000..0001 responde 400 sem travar o processo', { timeout: 20_000 }, async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const t = tok(`tnt_f35_${stamp}`);
    const act = await api('PUT', '/api/v1/settings/company', t, { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
    assert.equal(act.status, 200);
    const r = await api('GET', '/api/v1/renave-dealer/panel?from=0000-06-01&to=0001-01-15', t);
    assert.equal(r.status, 400);
    assert.match(r.body.error, /1990 a 2100/);
    const veh = await api('POST', '/api/v1/renave-dealer/vehicles', t, { vinChassi: '9BWZZZ377VT000351', plate: 'AAA0351', renavam: '01234567890', brand: 'Fiat', model: 'Uno', yearFab: 2020, yearModel: 2020, color: 'Branca', odometerKm: 1000, crvNumber: 'C', crvSecurityCode: 'S', uf: 'PE' });
    assert.equal(veh.status, 201);
    const sale = await api('POST', `/api/v1/renave-dealer/vehicles/${veh.body.id}/sale-exit`, t, {
      buyerPersonId: 'p', saleValueCents: 1, nfeExitNumber: '1', nfeExitKey: nfeKey(1), soldAt: '0000-06-15',
    });
    assert.equal(sale.status, 422, 'venda informada no ano 0000 e recusada');
  } finally {
    await close();
  }
});

// ---------------------------------------------------------------------------
// Item 2 — reentrada abre novo ciclo; entrada dupla => 409
// ---------------------------------------------------------------------------
function localVehicle(svc, T, n) {
  const v = svc.createVehicle(T, { vinChassi: `9BWZZZ377VT00035${n}`, plate: `AAA035${n}`, renavam: '01234567890', brand: 'Fiat', model: 'Uno', yearFab: 2020, yearModel: 2020, color: 'Branca', odometerKm: 1000, uf: 'PE', crvNumber: 'C', crvSecurityCode: 'S' });
  svc.runAptitude(T, 'u1', v.id, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  return v;
}

test('Fase 35 item 2 — servico local: reentrada apos venda abre novo ciclo; entrada dupla e 409', () => {
  const svc = createInMemoryRenaveDealerService();
  const T = 'tnt_f35_local';
  const v = localVehicle(svc, T, 1);
  svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, stockEntryAt: '2025-01-05T12:00:00Z', readyForSaleAt: '2025-01-08T12:00:00Z' });
  assert.throws(() => svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, idempotencyKey: 'dup' }), (e) => e.statusCode === 409 && /entrada dupla/.test(e.message));
  svc.submitSaleExit(T, 'u1', v.id, { buyerPersonId: 'p1', saleValueCents: 2000, nfeExitNumber: '1', nfeExitKey: nfeKey(1), soldAt: '2025-02-10T12:00:00Z' });
  assert.equal(v.soldAtSource, 'INFORMADA');
  // reentrada (recompra)
  svc.submitEntry(T, 'u1', v.id, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1500, idempotencyKey: 'reentrada' });
  assert.equal(v.stockState, 'EM_ESTOQUE');
  assert.equal(v.soldAt, null, 'sold_at do ciclo anterior zerado');
  assert.equal(v.soldAtSource, null);
  assert.equal(v.readyForSaleAt, null, 'pronto para venda do ciclo anterior zerado');
  assert.equal(v.stockEntryAtSource, 'DERIVADA');
  assert.ok(v.stockEntryAt > '2026-01-01', 'entrada nova (nao a de 2025-01-05)');
  // segunda venda sem data: cai no mes da segunda venda
  svc.submitSaleExit(T, 'u1', v.id, { buyerPersonId: 'p1', saleValueCents: 2500, nfeExitNumber: '2', nfeExitKey: nfeKey(2) });
  assert.equal(v.soldAtSource, 'DERIVADA');
  assert.ok(v.soldAt.slice(0, 7) >= '2026-01', `sold_at no mes da 2a venda: ${v.soldAt}`);
  assert.equal(v.soldAt.slice(0, 7), v.stockEntryAt.slice(0, 7));
});

// pool simulado com estado: aplica os UPDATEs do veiculo e registra todas as queries
function statefulPool(initial, { updateRowCount } = {}) {
  const row = { created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', id: 'rnv_x', empresa_id: 1, uf: 'PE', aptitude_status: 'APTO', purchase_value_cents: 1000, prep_cost_cents: 0,
    crv_number: 'C', crv_security_code: 'S', has_open_debts: false, has_active_gravame: false, stock_entry_at: null, stock_entry_at_source: null,
    ready_for_sale_at: null, ready_for_sale_at_source: null, sold_at: null, sold_at_source: null, ...initial };
  const log = [];
  const ops = [];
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
      if (/SELECT \* FROM frotas.renave_stock_vehicles/.test(sql)) return { rows: [{ ...row }], rowCount: 1 };
      if (/UPDATE frotas.renave_stock_vehicles/.test(sql)) {
        if (updateRowCount !== undefined) return { rows: [], rowCount: updateRowCount };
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
const entry = (extra = {}) => ({ entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, ...extra });

test('Fase 35 item 2 — PG (pool simulado): reentrada apos venda zera o ciclo e a 2a venda cai no mes certo', async () => {
  const { row, pool } = statefulPool({ stock_state: 'APTIDAO_CONSULTADA' });
  await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', entry({ stockEntryAt: '2025-01-05', idempotencyKey: 'e1' }));
  assert.equal(new Date(row.stock_entry_at).toISOString(), '2025-01-05T03:00:00.000Z');
  await submitRenaveSaleExitPg(pool, 1, 'u1', 'rnv_x', sale({ soldAt: '2025-02-10', idempotencyKey: 's1' }));
  assert.equal(row.sold_at_source, 'INFORMADA');
  assert.equal(row.stock_state, 'VENDIDO_AGUARDANDO_CRV');
  await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', entry({ idempotencyKey: 'e2' }));
  assert.equal(row.stock_state, 'EM_ESTOQUE');
  assert.equal(row.sold_at, null, 'sold_at zerado no UPDATE da reentrada');
  assert.equal(row.sold_at_source, null);
  assert.equal(row.ready_for_sale_at, null);
  assert.equal(row.stock_entry_at_source, 'DERIVADA');
  assert.ok(new Date(row.stock_entry_at).getUTCFullYear() >= 2026, 'entrada nova');
  await submitRenaveSaleExitPg(pool, 1, 'u1', 'rnv_x', sale({ idempotencyKey: 's2' }));
  assert.equal(row.sold_at_source, 'DERIVADA');
  assert.ok(new Date(row.sold_at).getUTCFullYear() >= 2026, `2a venda hoje, nao 2025-02-10: ${row.sold_at}`);
});

test('Fase 35 item 2 — PG: entrada dupla (EM_ESTOQUE) => 409', async () => {
  for (const state of ['EM_ESTOQUE', 'ESTOQUE_VINCULADO']) {
    const { pool, log } = statefulPool({ stock_state: state });
    const expected = state === 'EM_ESTOQUE' ? /ja esta em estoque.*Registre a venda/ : /estoque vinculado\. Resolva o vinculo/;
    await assert.rejects(() => submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', entry()), (e) => e.statusCode === 409 && expected.test(e.message) && (state !== 'ESTOQUE_VINCULADO' || !/Registre a venda/.test(e.message)), state);
    assert.ok(!log.some((l) => /UPDATE frotas.renave_stock_vehicles/.test(l.sql)), 'nada gravado');
  }
});

// ---------------------------------------------------------------------------
// Item 3 — trava de linha e predicado de estado
// ---------------------------------------------------------------------------
test('Fase 35 item 3 — entrada e venda: SELECT FOR NO KEY UPDATE + UPDATE com predicado de estado; rowCount 0 => 409', async () => {
  const e = statefulPool({ stock_state: 'APTIDAO_CONSULTADA' });
  await submitRenaveStockEntryPg(e.pool, 1, 'u1', 'rnv_x', entry());
  const sel = e.log.findIndex((l) => /FROM frotas\.renave_stock_vehicles[\s\S]*FOR NO KEY UPDATE/.test(l.sql));
  const upd = e.log.findIndex((l) => /UPDATE frotas\.renave_stock_vehicles/.test(l.sql));
  assert.ok(sel >= 0 && sel < upd, 'FOR NO KEY UPDATE antes do UPDATE');
  assert.ok(!e.log.some((l) => /renave_stock_vehicles[\s\S]*FOR UPDATE/.test(l.sql)), 'sem FOR UPDATE puro (conflita com a FK de fiscal_documents)');
  assert.match(e.log[upd].sql, /AND stock_state = \$16/);
  assert.equal(e.log[upd].params[15], 'APTIDAO_CONSULTADA');

  const s = statefulPool({ stock_state: 'EM_ESTOQUE' });
  await submitRenaveSaleExitPg(s.pool, 1, 'u1', 'rnv_x', sale());
  const sSel = s.log.findIndex((l) => /FROM frotas\.renave_stock_vehicles[\s\S]*FOR NO KEY UPDATE/.test(l.sql));
  const sUpd = s.log.findIndex((l) => /UPDATE frotas\.renave_stock_vehicles/.test(l.sql));
  assert.ok(sSel >= 0 && sSel < sUpd);
  assert.match(s.log[sUpd].sql, /AND stock_state = \$12/);
  assert.equal(s.log[sUpd].params[11], 'EM_ESTOQUE');

  // outra transacao mudou o estado entre o SELECT e o UPDATE: rowCount 0 => 409
  const e0 = statefulPool({ stock_state: 'APTIDAO_CONSULTADA' }, { updateRowCount: 0 });
  await assert.rejects(() => submitRenaveStockEntryPg(e0.pool, 1, 'u1', 'rnv_x', entry()), (x) => x.statusCode === 409 && /mudou de estado/.test(x.message));
  assert.ok(!e0.log.some((l) => /INSERT INTO frotas.renave_operations_queue/.test(l.sql)), 'sem operacao gravada');
  const s0 = statefulPool({ stock_state: 'EM_ESTOQUE' }, { updateRowCount: 0 });
  await assert.rejects(() => submitRenaveSaleExitPg(s0.pool, 1, 'u1', 'rnv_x', sale()), (x) => x.statusCode === 409 && /mudou de estado/.test(x.message));
  assert.ok(s0.log.some((l) => /ROLLBACK/.test(l.sql)), 'transacao revertida');
});

// ---------------------------------------------------------------------------
// Item 4 — capital parado nao exige faixas de aging
// ---------------------------------------------------------------------------
test('Fase 35 item 4 — capital parado depende so de marco + limite, sem faixas de aging', () => {
  const rows = [{ id: '1', stock_state: 'EM_ESTOQUE', vin_chassi: 'V1', plate: 'P1', renavam: '1', brand: 'Fiat', model: 'M', year_fab: 2023, year_model: 2024,
    color: 'Prata', odometer_km: 0, crv_type: 'DIGITAL', uf: 'PE', aptitude_status: 'APTO', prep_cost_cents: '0', purchase_value_cents: '2000000',
    stock_entry_at: '2026-01-01T03:00:00Z', stock_entry_at_source: 'INFORMADA', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }];
  const build = (settings) => buildPanelPayload({ vehicles: rows.map(mapPanelVehicleRow),
    pendingOps: { total: 0, items: [] }, settings: { agingBandLimitsDays: null, updatedByUserId: null, updatedAt: null, ...settings }, readiness: {},
    period: { from: Date.parse('2026-11-01T03:00:00Z'), to: Date.parse('2026-12-01T03:00:00Z'), days: 30 }, now: new Date('2026-12-10T12:00:00Z') });
  const ok = build({ stockEntryMilestone: 'ENTRADA_ESTOQUE', capitalParadoLimitDays: 30 });
  assert.equal(ok.capitalParado.precisaConfigurar, false, 'sem faixas, mas com marco e limite: calcula');
  assert.equal(ok.capitalParado.limiteDias, 30);
  assert.equal(ok.idadeEstoque.precisaConfigurar, true, 'idade do estoque continua pedindo as faixas');
  assert.deepEqual(ok.idadeEstoque.configurar, ['agingBandLimitsDays']);
  const semLimite = build({ stockEntryMilestone: 'ENTRADA_ESTOQUE', capitalParadoLimitDays: null });
  assert.deepEqual(semLimite.capitalParado.configurar, ['capitalParadoLimitDays']);
  const semMarco = build({ stockEntryMilestone: null, capitalParadoLimitDays: 30, agingBandLimitsDays: [30, 60] });
  assert.deepEqual(semMarco.capitalParado.configurar, ['stockEntryMilestone']);
  const nada = build({ stockEntryMilestone: null, capitalParadoLimitDays: null });
  assert.deepEqual(nada.capitalParado.configurar, ['stockEntryMilestone', 'capitalParadoLimitDays']);
});

// ---------------------------------------------------------------------------
// Item 5 — 1a gravacao dos parametros: linha garantida antes de travar
// ---------------------------------------------------------------------------
test('Fase 35 item 5 — upsertPanelSettingsPg garante a linha (ON CONFLICT DO NOTHING) antes do SELECT FOR UPDATE', async () => {
  const log = [];
  const client = {
    async query(sql, params) {
      log.push({ sql, params });
      if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(sql) || /set_config|SET LOCAL/i.test(sql)) return { rows: [], rowCount: 0 };
      if (/FOR UPDATE/.test(sql)) return { rows: [], rowCount: 0 };
      if (/RETURNING/.test(sql)) return { rows: [{ stock_entry_milestone: 'ENTRADA_ESTOQUE', aging_band_limits_days: null, capital_parado_limit_days: null, updated_by_user_id: 'u1', updated_at: '2026-12-10T00:00:00Z' }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const pool = { async connect() { return client; }, async query(sql, p) { return client.query(sql, p); } };
  await upsertPanelSettingsPg(pool, 1, 'u1', { stockEntryMilestone: 'ENTRADA_ESTOQUE' });
  const ensure = log.findIndex((l) => /INSERT INTO frotas\.garage_dashboard_settings \(empresa_id, updated_by_user_id\) VALUES \(\$1, \$2\) ON CONFLICT \(empresa_id\) DO NOTHING/.test(l.sql));
  const lock = log.findIndex((l) => /FOR UPDATE/.test(l.sql));
  const upsert = log.findIndex((l) => /RETURNING/.test(l.sql));
  assert.ok(ensure >= 0, 'INSERT ... DO NOTHING presente');
  assert.ok(ensure < lock && lock < upsert, 'ordem: garante linha, trava, grava');
  assert.deepEqual(log[ensure].params, [1, 'u1']);
});

// ---------------------------------------------------------------------------
// Item 6 — X-Forwarded-For: o nginx acrescenta o IP real ao FINAL
// ---------------------------------------------------------------------------
test('Fase 35 item 6 — IP do cliente usa o ULTIMO valor de X-Forwarded-For', () => {
  assert.equal(clientIpFromForwardedFor('1.1.1.1, 2.2.2.2, 203.0.113.9', '10.0.0.1'), '203.0.113.9', 'forjado a esquerda nao vale');
  assert.equal(clientIpFromForwardedFor('203.0.113.9', '10.0.0.1'), '203.0.113.9');
  assert.equal(clientIpFromForwardedFor(['9.9.9.9', '203.0.113.9'], undefined), '203.0.113.9');
  assert.equal(clientIpFromForwardedFor(undefined, '10.0.0.1'), '10.0.0.1');
  assert.equal(clientIpFromForwardedFor('', undefined), '127.0.0.1');
  assert.equal(clientIpFromForwardedFor(' , ', '10.0.0.1'), '10.0.0.1');
});

// ---------------------------------------------------------------------------
// Item 7 — JSON invalido vira 400 sem ecoar o corpo
// ---------------------------------------------------------------------------
test('Fase 35 item 7 — JSON invalido no corpo: 400 em portugues, sem ecoar o conteudo', async () => {
  const { raw, tok, stamp, close } = await boot();
  try {
    const t = tok(`tnt_f35j_${stamp}`);
    const res = await raw('PUT', '/api/v1/settings/company', t, '{"segredo": SENHA-QUE-NAO-PODE-VAZAR,');
    assert.equal(res.status, 400);
    const text = await res.text();
    assert.equal(JSON.parse(text).error, 'Corpo da requisicao nao e um JSON valido.');
    assert.ok(!/SENHA|segredo|Unexpected|position/i.test(text), 'nao ecoa trecho do corpo');
  } finally {
    await close();
  }
});

test('Fase 35 item 2b — PG: reentrada SEM idempotencyKey nao reaproveita a chave padrao do ciclo anterior', async () => {
  const { log, pool } = statefulPool({ stock_state: 'APTIDAO_CONSULTADA' });
  await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', entry({ stockEntryAt: '2025-01-05' }));
  await submitRenaveSaleExitPg(pool, 1, 'u1', 'rnv_x', sale({ soldAt: '2025-02-10', idempotencyKey: 's1' }));
  await submitRenaveStockEntryPg(pool, 1, 'u1', 'rnv_x', entry());
  const keys = log
    .filter((q) => /FROM frotas.renave_operations_queue WHERE empresa_id = \$1 AND idempotency_key/.test(q.sql) && String(q.params[1]).startsWith('ent_'))
    .map((q) => String(q.params[1]));
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1], 'a reentrada precisa de chave propria');
  assert.equal(keys[0], 'ent_rnv_x_ENTRADA_VEICULO_PROPRIO', '1a entrada: chave padrao sem sufixo');
  assert.equal(keys[1], 'ent_rnv_x_ENTRADA_VEICULO_PROPRIO_n2', 'reentrada: sufixo pela contagem de entradas (nao pelo relogio)');
});

test('Fase 35 item 2c — erro fiscal (FiscalError) dentro de rota da garagem continua virando resposta HTTP, nao 500', () => {
  const server = fs.readFileSync(new URL('../../apps/api/src/server.ts', import.meta.url), 'utf8');
  assert.ok(/err instanceof RenaveDealerError \|\| err instanceof FiscalError/.test(server));
});
