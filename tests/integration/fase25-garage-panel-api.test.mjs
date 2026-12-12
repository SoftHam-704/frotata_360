import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { computeNfeCheckDigit, mapVehicleRow } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { buildPanelPayload, mapPanelVehicleRow } from '../../apps/api/src/infra/renave-dealer-panel.ts';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

function nfeKey(seq) {
  const base43 = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

async function boot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-g4-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const tok = (tenantId, role = 'ADMIN') =>
    signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@g4.local`, name: role });
  const api = async (method, p, token, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const activate = async (tenantId) => {
    const r = await api('PUT', '/api/v1/settings/company', tok(tenantId), {
      businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    });
    assert.equal(r.status, 200);
  };
  return { server, api, tok, stamp, close: () => new Promise((r) => server.close(r)) };
}

let seqVeh = 0;
async function newVehicle(api, token, extra = {}) {
  seqVeh += 1;
  const n = String(seqVeh).padStart(6, '0');
  const r = await api('POST', '/api/v1/renave-dealer/vehicles', token, {
    vinChassi: `9BWZZZ377VT${n}`, plate: `AAA${String(seqVeh).padStart(4, '0')}`, renavam: '01234567890',
    brand: extra.brand ?? 'Toyota', model: 'Corolla', yearFab: 2023, yearModel: 2024, color: 'Branca', odometerKm: 1000,
    crvNumber: 'CRV-1', crvSecurityCode: 'SEC-1', uf: 'PE',
  });
  assert.equal(r.status, 201);
  return r.body;
}
async function toYard(api, token, vehicleId, { purchase, prep = 0, entryAt, listed }) {
  const apt = await api('POST', `/api/v1/renave-dealer/vehicles/${vehicleId}/aptitude`, token, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });
  assert.equal(apt.status, 200);
  const ent = await api('POST', `/api/v1/renave-dealer/vehicles/${vehicleId}/entry`, token, {
    entryMode: 'VEICULO_PROPRIO', purchaseValueCents: purchase, prepCostCents: prep, ...(entryAt ? { stockEntryAt: entryAt } : {}),
  });
  assert.equal(ent.status, 200);
  if (listed !== undefined) {
    const p = await api('PUT', `/api/v1/renave-dealer/vehicles/${vehicleId}/listed-price`, token, { priceCents: listed, reason: 'Preco inicial' });
    assert.equal(p.status, 200);
  }
  return ent.body;
}
async function sell(api, token, vehicleId, buyerId, { value, soldAt }) {
  seqVeh += 1;
  const r = await api('POST', `/api/v1/renave-dealer/vehicles/${vehicleId}/sale-exit`, token, {
    buyerPersonId: buyerId, saleValueCents: value, nfeExitNumber: String(seqVeh), nfeExitKey: nfeKey(900000 + seqVeh), soldAt, belowCostReason: 'Venda de teste abaixo do custo, autorizada pela gerencia',
  });
  assert.equal(r.status, 200);
  return r.body;
}
const isoDay = (offsetDays) => new Date(Date.now() - offsetDays * 86_400_000).toISOString().slice(0, 10);

test('Fase 25 (G4): guarda 403 para Frota e loja vazia sem numero inventado', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const frota = tok(`tnt_g4_frota_${stamp}`);
    for (const p of ['/panel?from=2026-01-01&to=2026-01-31', '/panel/vehicles', '/book', '/book/export', '/panel-settings']) {
      assert.equal((await api('GET', `/api/v1/renave-dealer${p}`, frota)).status, 403, p);
    }
    assert.equal((await api('PUT', '/api/v1/renave-dealer/vehicles/x/listed-price', frota, { priceCents: 1, reason: 'teste' })).status, 403);

    const tenant = `tnt_g4_vazia_${stamp}`;
    await (async () => {
      const r = await api('PUT', '/api/v1/settings/company', tok(tenant), { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
      assert.equal(r.status, 200);
    })();
    const t = tok(tenant);
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel', t)).status, 400, 'sem periodo o servidor nao assume');
    const r = await api('GET', '/api/v1/renave-dealer/panel?from=2026-11-01&to=2026-11-30', t);
    assert.equal(r.status, 200);
    const p = r.body;
    assert.equal(p.capitalPatio.totalCents, null);
    assert.equal(p.capitalPatio.livreCents, null);
    assert.equal(p.vendasMargem.unidades, null);
    assert.equal(p.vendasMargem.margemMediaCents, null);
    assert.equal(p.giro.precisaConfigurar, true);
    assert.equal(p.idadeEstoque.precisaConfigurar, true);
    assert.equal(p.idadeEstoque.faixas, undefined, 'sem parametros nao ha faixa padrao');
    assert.equal(p.capitalParado.precisaConfigurar, true);
    assert.equal(p.descontoAnuncio.unidades, null);
    assert.equal(p.composicaoPatio.porMarca, null);
    for (const k of ['capitalPatio', 'idadeEstoque', 'capitalParado', 'vendasMargem', 'giro', 'descontoAnuncio', 'vendidosSemTransferencia', 'composicaoPatio', 'filaAcao', 'prontidao']) {
      assert.ok(p[k].fonte && p[k].formula && p[k].periodo && typeof p[k].semDado === 'number', `bloco ${k} sem fonte/formula/periodo/semDado`);
    }
    assert.ok(p.prontidao.resumo, 'prontidao vem do motor do v3');
    assert.equal(JSON.stringify(p).includes('"people"'), false, 'painel nao carrega pessoas');
    assert.equal(JSON.stringify(p).includes('fullName'), false);
  } finally {
    await close();
  }
});

test('Fase 25 (G4): parametros sem padrao, PUT so ADMIN, validacao e periodo filtra de fato', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const tenant = `tnt_g4_painel_${stamp}`;
    await api('PUT', '/api/v1/settings/company', tok(tenant), { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
    const admin = tok(tenant, 'ADMIN');
    const operator = tok(tenant, 'OPERATOR');
    const S = '/api/v1/renave-dealer/panel-settings';

    const s0 = await api('GET', S, operator);
    assert.equal(s0.status, 200);
    assert.equal(s0.body.stockEntryMilestone, null);
    assert.equal(s0.body.agingBandLimitsDays, null);
    assert.equal((await api('PUT', S, operator, { stockEntryMilestone: 'ENTRADA_ESTOQUE', agingBandLimitsDays: [30, 60] })).status, 403);
    assert.equal((await api('PUT', S, admin, {})).status, 422, 'sem valor padrao');
    assert.equal((await api('PUT', S, admin, { agingBandLimitsDays: [60, 30] })).status, 422);
    assert.equal((await api('PUT', S, admin, { agingBandLimitsDays: [30, 30] })).status, 422);
    assert.equal((await api('PUT', S, admin, { agingBandLimitsDays: [0, 30] })).status, 422);
    assert.equal((await api('PUT', S, admin, { agingBandLimitsDays: [10.5] })).status, 422);
    assert.equal((await api('PUT', S, admin, { stockEntryMilestone: 'QUALQUER' })).status, 422);
    const ok = await api('PUT', S, admin, { stockEntryMilestone: 'ENTRADA_ESTOQUE', agingBandLimitsDays: [30, 60] });
    assert.equal(ok.status, 200);
    assert.deepEqual((await api('GET', S, operator)).body.agingBandLimitsDays, [30, 60]);

    // preco anunciado: motivo obrigatorio, papel, historico
    const buyer = (await api('POST', '/api/v1/renave-dealer/people', admin, { personType: 'PF', document: '98765432100', fullName: 'Comprador Teste', roleTags: ['COMPRADOR'] })).body;

    const v1 = await newVehicle(api, admin);
    await toYard(api, admin, v1.id, { purchase: 8_000_000, prep: 100_000, entryAt: '2026-09-01', listed: 10_500_000 });
    const v2 = await newVehicle(api, admin);
    await toYard(api, admin, v2.id, { purchase: 7_000_000, entryAt: '2026-09-01' });
    const v3 = await newVehicle(api, admin);
    await toYard(api, admin, v3.id, { purchase: 5_000_000, entryAt: '2026-09-01' });
    const v4 = await newVehicle(api, admin, { brand: 'Honda' });
    await toYard(api, admin, v4.id, { purchase: 3_000_000, prep: 50_000, entryAt: isoDay(40) });
    const v5 = await newVehicle(api, admin);
    await toYard(api, admin, v5.id, { purchase: 1_000_000, entryAt: isoDay(10) });

    const L = (id) => `/api/v1/renave-dealer/vehicles/${id}/listed-price`;
    assert.equal((await api('PUT', L(v4.id), operator, { priceCents: 1, reason: 'teste' })).status, 403);
    assert.equal((await api('PUT', L(v4.id), admin, { priceCents: 1 })).status, 422, 'motivo obrigatorio');
    assert.equal((await api('PUT', L(v4.id), admin, { priceCents: -5, reason: 'teste' })).status, 422);
    const p1 = await api('PUT', L(v4.id), admin, { priceCents: 3_900_000, reason: 'Preco de entrada' });
    assert.equal(p1.body.previousPriceCents, null);
    const p2 = await api('PUT', L(v4.id), admin, { priceCents: 3_700_000, reason: 'Remarcacao por giro lento' });
    assert.equal(p2.body.previousPriceCents, 3_900_000);
    assert.ok(p2.body.changedByUserId.startsWith('usr_admin'));

    await sell(api, admin, v1.id, buyer.id, { value: 10_000_000, soldAt: '2026-11-10' });
    await sell(api, admin, v2.id, buyer.id, { value: 6_800_000, soldAt: '2026-11-20' });
    await sell(api, admin, v3.id, buyer.id, { value: 5_300_000, soldAt: '2026-10-05' });
    assert.equal((await api('POST', `/api/v1/renave-dealer/vehicles/${v5.id}/flag-linked`, admin, { reason: 'debito', kind: 'DEBITO' })).status, 200);
    assert.equal((await api('PUT', L(v1.id), admin, { priceCents: 1, reason: 'ja vendido' })).status, 422);

    const P = (from, to) => api('GET', `/api/v1/renave-dealer/panel?from=${from}&to=${to}`, operator);
    const nov = (await P('2026-11-01', '2026-11-30')).body;
    assert.equal(nov.vendasMargem.unidades, 2);
    assert.equal(nov.vendasMargem.margemTotalCents, 1_700_000);
    assert.equal(nov.vendasMargem.margemMediaCents, 850_000);
    assert.equal(nov.vendasMargem.margemMedianaCents, 850_000);
    assert.equal(nov.vendasMargem.unidadesNegativas, 1);
    assert.equal(nov.vendasMargem.piores[0].margemCents, -200_000);
    assert.equal(nov.giro.vendidosNoPeriodo, 2);
    assert.equal(nov.descontoAnuncio.unidades, 1, 'so com preco anunciado');
    assert.equal(nov.descontoAnuncio.descontoTotalCents, 500_000);
    assert.equal(nov.descontoAnuncio.semDado, 1, 'venda sem preco anunciado conta em semDado');
    const oct = (await P('2026-10-01', '2026-10-31')).body;
    assert.equal(oct.vendasMargem.unidades, 1);
    assert.equal(oct.vendasMargem.margemTotalCents, 300_000);
    const sep = (await P('2026-09-01', '2026-09-30')).body;
    assert.equal(sep.vendasMargem.unidades, null);
    assert.equal(sep.vendasMargem.margemTotalCents, null);

    // posicao atual (independe do periodo)
    assert.equal(nov.capitalPatio.totalCents, 4_050_000);
    assert.equal(nov.capitalPatio.livreCents, 3_050_000);
    assert.equal(nov.capitalPatio.retidoCents, 1_000_000);
    assert.equal(nov.idadeEstoque.precisaConfigurar, false);
    assert.equal(nov.idadeEstoque.faixas.length, 3);
    assert.deepEqual(nov.idadeEstoque.faixas.map((f) => f.count), [1, 1, 0]);
    assert.equal(nov.capitalParado.precisaConfigurar, true, 'capital parado sem parametro proprio nao usa a ultima faixa');
    assert.equal(nov.capitalParado.valorCents, undefined);
    assert.equal(nov.vendidosSemTransferencia.veiculos, 3);
    assert.equal(nov.composicaoPatio.totalCustoCents, 4_050_000);
    assert.equal(nov.filaAcao.transferenciasEmAberto.total, 3);
    assert.ok(nov.filaAcao.divergencias.total >= 1);
    assert.equal(JSON.stringify(nov).includes('"people"'), false);

    // datas sempre com origem
    const list = (await api('GET', '/api/v1/renave-dealer/panel/vehicles?pageSize=2&page=1', operator)).body;
    assert.equal(list.total, 5);
    assert.equal(list.items.length, 2);
    assert.equal(list.totalPages, 3);
    for (const it of (await api('GET', '/api/v1/renave-dealer/panel/vehicles?pageSize=100', operator)).body.items) {
      for (const k of ['stockEntryAt', 'readyForSaleAt', 'soldAt']) {
        assert.equal(it[k] === null, it[`${k}Source`] === null, `${k} sem origem`);
      }
    }
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel/vehicles?state=EM_ESTOQUE', operator)).body.total, 1);
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel/vehicles?q=honda', operator)).body.total, 1);
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel/vehicles?pageSize=101', operator)).status, 400);
    const entered = (await api('GET', '/api/v1/renave-dealer/panel/vehicles?q=honda', operator)).body.items[0];
    assert.equal(entered.stockEntryAtSource, 'INFORMADA');
    assert.equal(entered.listedPriceCents, 3_700_000);
    assert.equal(entered.readyForSaleAt, null);

    // A-22: o overview nao traz mais people; a lista vem do endpoint proprio
    const ov = (await api('GET', '/api/v1/renave-dealer/overview', operator)).body;
    assert.equal('people' in ov, false);
    const ppl = await api('GET', '/api/v1/renave-dealer/people', operator);
    assert.equal(ppl.status, 200);
    assert.ok(Array.isArray(ppl.body));
  } finally {
    await close();
  }
});

test('Fase 25 (G4): aptidao exige origem e autor/data do servidor; datas derivadas; futuro recusado', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const tenant = `tnt_g4_apt_${stamp}`;
    await api('PUT', '/api/v1/settings/company', tok(tenant), { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
    const admin = tok(tenant);
    const v = await newVehicle(api, admin);
    const A = `/api/v1/renave-dealer/vehicles/${v.id}/aptitude`;
    const empty = await api('POST', A, admin, {});
    assert.equal(empty.status, 422);
    assert.match(empty.body.error, /origem da informacao de aptidao/i);
    assert.equal((await api('POST', A, admin, { hasOpenDebts: false, hasActiveGravame: false })).status, 422, 'sem origem nao ha APTO por clique');
    // os dois booleanos sao obrigatorios e explicitos
    assert.equal((await api('POST', A, admin, { aptitudeSource: 'Vistoria da loja' })).status, 422, 'sem booleanos nao ha aptidao');
    assert.equal((await api('POST', A, admin, { hasOpenDebts: false, aptitudeSource: 'Vistoria da loja' })).status, 422);
    assert.equal((await api('POST', A, admin, { hasOpenDebts: 'false', hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' })).status, 422);
    const before = Date.now();
    const ok = await api('POST', A, admin, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Declaracao do operador', aptitudeDeclaredBy: 'forjado', aptitudeDeclaredAt: '2020-01-01' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.vehicle.aptitudeStatus, 'APTO');
    assert.equal(ok.body.vehicle.aptitudeSource, 'Declaracao do operador');
    assert.equal(ok.body.vehicle.aptitudeDeclaredBy, `usr_admin_${tenant}`, 'autor vem do token');
    assert.ok(new Date(ok.body.vehicle.aptitudeDeclaredAt).getTime() >= before - 1000, 'data vem do servidor');

    const E = `/api/v1/renave-dealer/vehicles/${v.id}/entry`;
    const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
    assert.equal((await api('POST', E, admin, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, stockEntryAt: future })).status, 422);
    for (const bad of ['ontem', '1', '12', '2026-02-30', '2026-05-01T10:00:00', '2026-05-01 10:00']) {
      assert.equal((await api('POST', E, admin, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000, stockEntryAt: bad })).status, 422, `data ${bad} deve ser recusada`);
    }
    const ent = await api('POST', E, admin, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 });
    assert.equal(ent.status, 200);
    assert.equal(ent.body.vehicle.stockEntryAtSource, 'DERIVADA');
    assert.ok(ent.body.vehicle.stockEntryAt);
    assert.equal(ent.body.vehicle.readyForSaleAt, null);
    assert.equal(ent.body.vehicle.readyForSaleAtSource, null);
    assert.equal(ent.body.vehicle.soldAt, null);
  } finally {
    await close();
  }
});

test('Fase 25 (G4): Livro art. 330 completo (250 operacoes), paginado, exportacao com o mesmo total e isolamento entre empresas', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const tA = `tnt_g4_livroA_${stamp}`;
    const tB = `tnt_g4_livroB_${stamp}`;
    for (const t of [tA, tB]) {
      await api('PUT', '/api/v1/settings/company', tok(t), { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
    }
    const a = tok(tA);
    const b = tok(tB);
    await newVehicle(api, b); // empresa B tem 1 veiculo
    for (let i = 0; i < 125; i++) {
      const v = await newVehicle(api, a);
      await toYard(api, a, v.id, { purchase: 1000 + i });
    }
    const first = (await api('GET', '/api/v1/renave-dealer/book?page=1&pageSize=100', a)).body;
    assert.equal(first.total, 250);
    assert.equal(first.totalPages, 3);
    const ids = [];
    for (let page = 1; page <= 3; page++) {
      const r = (await api('GET', `/api/v1/renave-dealer/book?page=${page}&pageSize=100`, a)).body;
      ids.push(...r.items.map((e) => e.id));
      assert.equal(r.items.length, page < 3 ? 100 : 50);
    }
    assert.equal(new Set(ids).size, 250);
    const exp = (await api('GET', '/api/v1/renave-dealer/book/export', a)).body;
    assert.equal(exp.total, 250);
    assert.equal(exp.entries.length, 250);
    // rota antiga do livro (usada pela tela) tambem completa
    const old = (await api('GET', '/api/v1/renave-dealer/electronic-book', a)).body;
    assert.equal(old.totalOperations, 250);
    assert.equal(old.entries.length, 250);
    // paginacao/periodo invalidos viram 400, nao 500
    assert.equal((await api('GET', '/api/v1/renave-dealer/book?page=99999999999999999999', a)).status, 400);
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel/vehicles?page=99999999999999999999', a)).status, 400);
    const P = (f, t) => api('GET', `/api/v1/renave-dealer/panel?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`, a);
    assert.equal((await P('1', '12')).status, 400);
    assert.equal((await P('2026-11-01T00:00:00', '2026-11-30')).status, 400, 'ISO sem offset recusado');
    assert.equal((await P('2026-02-30', '2026-03-10')).status, 400);
    assert.equal((await P('2026-11-01T00:00:00-03:00', '2026-11-30')).status, 200);
    assert.deepEqual(exp.entries.map((e) => e.id), ids, 'mesma ordem e mesmo conteudo da paginacao');
    for (let i = 1; i < exp.entries.length; i++) assert.ok(exp.entries[i - 1].occurredAt >= exp.entries[i].occurredAt);

    // isolamento: B nao enxerga nada de A
    const bBook = (await api('GET', '/api/v1/renave-dealer/book/export', b)).body;
    assert.equal(bBook.total, 0);
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel/vehicles', b)).body.total, 1);
    assert.equal((await api('GET', '/api/v1/renave-dealer/panel/vehicles', a)).body.total, 125);
  } finally {
    await close();
  }
});

test('Fase 25 (G4): mesmos numeros no modo PostgreSQL (linhas do banco) e no modo local (memoria)', () => {
  const row = (o) => ({
    id: o.id, vin_chassi: `V${o.id}`, plate: `P${o.id}`, renavam: '1', brand: o.brand, model: 'M', year_fab: 2023, year_model: 2024,
    color: 'Prata', odometer_km: 0, crv_type: 'DIGITAL', uf: 'PE', stock_state: o.state, aptitude_status: 'APTO',
    purchase_value_cents: String(o.buy), prep_cost_cents: String(o.prep ?? 0), sale_value_cents: o.sale ?? null,
    listed_price_cents: o.listed ?? null, stock_entry_at: o.entry ?? null, stock_entry_at_source: o.entry ? 'INFORMADA' : null,
    sold_at: o.sold ?? null, sold_at_source: o.sold ? 'DERIVADA' : null, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  });
  const rows = [
    row({ id: '1', brand: 'Toyota', state: 'EM_ESTOQUE', buy: 8_000_000, prep: 1, entry: '2026-10-01T03:00:00Z' }),
    row({ id: '2', brand: 'Honda', state: 'ESTOQUE_VINCULADO', buy: 3_000_000, entry: '2026-11-01T03:00:00Z' }),
    row({ id: '3', brand: 'Honda', state: 'VENDIDO_AGUARDANDO_CRV', buy: 2_000_000, sale: '2_500_000'.replace(/_/g, ''), listed: '2600000', entry: '2026-09-01T03:00:00Z', sold: '2026-11-15T12:00:00Z' }),
    row({ id: '4', brand: 'Fiat', state: 'EM_AVALIACAO', buy: 100 }),
  ];
  const settings = { stockEntryMilestone: 'ENTRADA_ESTOQUE', agingBandLimitsDays: [30, 60], updatedByUserId: 'u', updatedAt: null };
  const period = { from: Date.parse('2026-11-01T03:00:00Z'), to: Date.parse('2026-12-01T03:00:00Z'), days: 30 };
  const now = new Date('2026-12-10T12:00:00Z');
  const common = { pendingOps: { total: 0, items: [] }, settings, readiness: { x: 1 }, period, now };
  const fromPg = buildPanelPayload({ ...common, vehicles: rows.map(mapPanelVehicleRow) });
  const fromLocal = buildPanelPayload({ ...common, vehicles: rows.map(mapVehicleRow) });
  assert.deepEqual(fromPg, fromLocal);
  assert.equal(fromPg.capitalPatio.totalCents, 11_000_001);
  assert.equal(fromPg.capitalPatio.retidoCents, 3_000_000);
  assert.equal(fromPg.vendasMargem.margemTotalCents, 500_000);
  assert.equal(fromPg.descontoAnuncio.descontoTotalCents, 100_000);
});

test('Fase 25 (G4-fix): custo de compra 0 e SEM DADO (fora de capital e margem), nunca custo real', () => {
  const base = { stock_state: 'VENDIDO_AGUARDANDO_CRV', vin_chassi: 'V1', plate: 'P1', renavam: '1', brand: 'Fiat', model: 'M', year_fab: 2023, year_model: 2024,
    color: 'Prata', odometer_km: 0, crv_type: 'DIGITAL', uf: 'PE', aptitude_status: 'APTO', prep_cost_cents: '0', sale_value_cents: '2500000',
    stock_entry_at: '2026-09-01T03:00:00Z', stock_entry_at_source: 'INFORMADA', sold_at: '2026-11-15T12:00:00Z', sold_at_source: 'DERIVADA',
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
  const rows = [
    { ...base, id: '1', purchase_value_cents: '0' },
    { ...base, id: '2', vin_chassi: 'V2', plate: 'P2', purchase_value_cents: '2000000' },
    { ...base, id: '3', vin_chassi: 'V3', plate: 'P3', stock_state: 'EM_ESTOQUE', purchase_value_cents: '0', sale_value_cents: null, sold_at: null, sold_at_source: null },
  ];
  const settings = { stockEntryMilestone: 'ENTRADA_ESTOQUE', agingBandLimitsDays: [30, 60], updatedByUserId: 'u', updatedAt: null };
  const period = { from: Date.parse('2026-11-01T03:00:00Z'), to: Date.parse('2026-12-01T03:00:00Z'), days: 30 };
  const p = buildPanelPayload({ vehicles: rows.map(mapPanelVehicleRow), pendingOps: { total: 0, items: [] }, settings, readiness: {}, period, now: new Date('2026-12-10T12:00:00Z') });
  assert.equal(p.vendasMargem.semDado, 1, 'vendido com compra 0 conta em semDado');
  assert.equal(p.vendasMargem.margemTotalCents, 500_000, 'so a unidade com custo real entra na margem');
  assert.equal(p.capitalPatio.semDado, 1, 'patio com compra 0 conta em semDado');
  assert.equal(p.capitalPatio.totalCents, null);
  assert.equal(p.composicaoPatio.semDado, 1);
  assert.equal(p.capitalParado.precisaConfigurar, true);
});

test('Fase 25 (G4-fix): trava D-21 usa os status reais da fila (PENDENTE/ENVIADA) no modo PostgreSQL e no local', async () => {
  const { loadOperationalCountsPg } = await import('../../apps/api/src/infra/company-profile-service.ts');
  // pool simulado: a fila tem UMA operacao PENDENTE; o filtro da consulta decide se ela e contada
  const queue = [{ status: 'PENDENTE' }];
  const client = {
    release() {},
    async query(sql) {
      const m = /FROM frotas\.renave_operations_queue WHERE status IN \(([^)]*)\)/.exec(sql);
      if (m) {
        const allowed = [...m[1].matchAll(/'([A-Z_]+)'/g)].map((x) => x[1]);
        return { rows: [{ c: queue.filter((o) => allowed.includes(o.status)).length }] };
      }
      return { rows: [{ c: 0 }] };
    },
  };
  const counts = await loadOperationalCountsPg({ connect: async () => client, query: client.query }, 1);
  assert.equal(counts.pendingRenaveOps, 1, 'PG: operacao PENDENTE bloqueia');

  const { LocalCompanyProfileStore, CompanyProfileError } = await import('../../apps/api/src/infra/company-profile-service.ts');
  const local = new LocalCompanyProfileStore();
  local.upsertFull('t_d21_g4', 'usr1', { activeNiches: ['REVENDA_USADOS'] });
  assert.throws(
    () => local.upsertFull('t_d21_g4', 'usr1', { activeNiches: ['FROTA'] }, undefined, { pendingRenaveOps: counts.pendingRenaveOps, garageVehicles: 1 }),
    (err) => err instanceof CompanyProfileError && err.statusCode === 409,
  );
});
