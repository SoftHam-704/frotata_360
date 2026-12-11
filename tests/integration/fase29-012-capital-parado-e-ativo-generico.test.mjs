import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { buildPanelPayload } from '../../apps/api/src/infra/renave-dealer-panel.ts';
import { createGarageFiscalPort } from '../../apps/api/src/infra/fiscal-garage-adapter.ts';
import { STORE, key } from './_fiscal-fixtures.mjs';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

async function boot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-m012-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const tok = (tenantId, role = 'ADMIN') =>
    signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@m012.local`, name: role, cnpj: STORE });
  const api = async (method, p, token, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { api, tok, stamp, close: () => new Promise((r) => server.close(r)) };
}
const isoDay = (offsetDays) => new Date(Date.now() - offsetDays * 86_400_000).toISOString().slice(0, 10);
let seq = 0;
async function yardVehicle(api, token, { purchase, prep = 0, entryAt }) {
  seq += 1;
  const r = await api('POST', '/api/v1/renave-dealer/vehicles', token, {
    vinChassi: `9BWZZZ377VT${String(700000 + seq)}`, plate: `MZZ${String(seq).padStart(4, '0')}`, renavam: '01234567890',
    brand: 'Toyota', model: 'Corolla', yearFab: 2023, yearModel: 2024, color: 'Branca', odometerKm: 1000, crvNumber: 'CRV-1', crvSecurityCode: 'SEC-1', uf: 'PE',
  });
  assert.equal(r.status, 201);
  const id = r.body.id;
  assert.equal((await api('POST', `/api/v1/renave-dealer/vehicles/${id}/aptitude`, token, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' })).status, 200);
  assert.equal((await api('POST', `/api/v1/renave-dealer/vehicles/${id}/entry`, token, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: purchase, prepCostCents: prep, stockEntryAt: entryAt })).status, 200);
  return id;
}

test('M012: limite de capital parado (salvar/ler/validar) e card needConfig x calculado', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const t = `tnt_m012_cp_${stamp}`;
    const admin = tok(t);
    const operator = tok(t, 'OPERATOR');
    assert.equal((await api('PUT', '/api/v1/settings/company', admin, {
      businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    })).status, 200);
    const S = '/api/v1/renave-dealer/panel-settings';
    assert.equal((await api('GET', S, operator)).body.capitalParadoLimitDays, null);
    for (const bad of [0, 3651, 'abc', 1.5, -1, '30']) {
      assert.equal((await api('PUT', S, admin, { capitalParadoLimitDays: bad })).status, 422, `invalido: ${bad}`);
    }
    assert.equal((await api('PUT', S, operator, { capitalParadoLimitDays: 30 })).status, 403);

    const v1 = await yardVehicle(api, admin, { purchase: 5_000_000, prep: 100_000, entryAt: isoDay(100) });
    const v2 = await yardVehicle(api, admin, { purchase: 1_000_000, entryAt: isoDay(10) });
    assert.ok(v1 && v2);
    const P = () => api('GET', `/api/v1/renave-dealer/panel?from=${isoDay(30)}&to=${isoDay(0)}`, operator);

    // sem faixas/marco: depende da configuracao; com faixas mas sem limite: needConfig proprio
    assert.equal((await P()).body.capitalParado.precisaConfigurar, true);
    assert.equal((await api('PUT', S, admin, { stockEntryMilestone: 'ENTRADA_ESTOQUE', agingBandLimitsDays: [30, 60] })).status, 200);
    const semLimite = (await P()).body;
    assert.equal(semLimite.capitalParado.precisaConfigurar, true);
    assert.deepEqual(semLimite.capitalParado.configurar, ['capitalParadoLimitDays']);
    assert.equal(semLimite.parametros.capitalParadoLimitDays, null);

    const ok = await api('PUT', S, admin, { capitalParadoLimitDays: 30 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.capitalParadoLimitDays, 30);
    assert.deepEqual(ok.body.agingBandLimitsDays, [30, 60], 'PUT parcial preserva o que nao foi enviado');
    assert.equal((await api('GET', S, operator)).body.capitalParadoLimitDays, 30);
    const cp = (await P()).body;
    assert.equal(cp.parametros.capitalParadoLimitDays, 30);
    assert.equal(cp.capitalParado.precisaConfigurar, false);
    assert.equal(cp.capitalParado.capitalCents, 5_100_000);
    assert.equal(cp.capitalParado.veiculos, 1);
    assert.equal(cp.capitalParado.limiteDias, 30);
    assert.ok(cp.capitalParado.fonte && cp.capitalParado.formula && cp.capitalParado.periodo);

    // limite alto: nenhum veiculo acima => sem valor (null), nunca 0 inventado
    assert.equal((await api('PUT', S, admin, { capitalParadoLimitDays: 3650 })).status, 200);
    const alto = (await P()).body.capitalParado;
    assert.equal(alto.capitalCents, null);
    assert.equal(alto.veiculos, 0);
    // null explicito limpa
    const clr = await api('PUT', S, admin, { capitalParadoLimitDays: null });
    assert.equal(clr.status, 200);
    assert.equal(clr.body.capitalParadoLimitDays, null);
    assert.equal((await P()).body.capitalParado.precisaConfigurar, true);
  } finally {
    await close();
  }
});

test('M012: buildPanelPayload sem dado de custo vira semDado, nao zero', () => {
  const vehicle = { id: 'v1', plate: 'AAA1111', vinChassi: 'X', brand: 'T', stockState: 'EM_ESTOQUE', aptitudeStatus: 'APTO', entryTitle: null, nfeEntryKey: null, nfeExitKey: null,
    purchaseValueCents: 0, prepCostCents: 0, saleValueCents: null, listedPriceCents: null, stockEntryAt: '2026-01-01T00:00:00.000Z', stockEntryAtSource: 'INFORMADA',
    readyForSaleAt: null, readyForSaleAtSource: null, soldAt: null, soldAtSource: null };
  const p = buildPanelPayload({
    vehicles: [vehicle], pendingOps: { total: 0, items: [] }, readiness: null, now: new Date('2026-12-10T12:00:00Z'),
    period: { from: Date.parse('2026-11-01'), to: Date.parse('2026-12-01'), days: 30 },
    settings: { stockEntryMilestone: 'ENTRADA_ESTOQUE', agingBandLimitsDays: [30], capitalParadoLimitDays: 10, updatedByUserId: null, updatedAt: null },
  });
  assert.equal(p.capitalParado.capitalCents, null);
  assert.equal(p.capitalParado.semDado, 1);
});

test('M012: documento fiscal com vinculo generico assetKind/assetId (VEICULO_ESTOQUE)', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const t = `tnt_m012_fd_${stamp}`;
    const admin = tok(t);
    assert.equal((await api('PUT', '/api/v1/settings/company', admin, {
      businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    })).status, 200);
    const vid = await yardVehicle(api, admin, { purchase: 2_000_000, entryAt: isoDay(5) });
    const D = '/api/v1/fiscal/documents';

    const ausentes = await api('POST', D, admin, { accessKey: key('55', 4101), direction: 'ENTRADA' });
    assert.equal(ausentes.status, 201);
    assert.equal(ausentes.body.documento.assetKind, null);
    assert.equal(ausentes.body.documento.assetId, null);

    const ok = await api('POST', D, admin, { accessKey: key('55', 4102), direction: 'ENTRADA', assetKind: 'VEICULO_ESTOQUE', assetId: vid });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.documento.assetKind, 'VEICULO_ESTOQUE');
    assert.equal(ok.body.documento.assetId, vid);
    assert.equal(ok.body.documento.linkedAssetId, null, 'nao mexe no vinculo legado');
    const list = (await api('GET', D, admin)).body;
    const found = list.items.find((d) => d.assetId === vid);
    assert.equal(found.assetKind, 'VEICULO_ESTOQUE');
    assert.equal(list.items.find((d) => d.id === ausentes.body.documento.id).assetKind, null);

    const inexistente = await api('POST', D, admin, { accessKey: key('55', 4103), direction: 'ENTRADA', assetKind: 'VEICULO_ESTOQUE', assetId: 'veh_inexistente' });
    assert.equal(inexistente.status, 422);
    assert.match(inexistente.body.error, /Ativo nao encontrado/);
    assert.equal((await api('POST', D, admin, { accessKey: key('55', 4104), direction: 'ENTRADA', assetKind: 'OUTRO_KIND', assetId: vid })).status, 422);
    assert.equal((await api('POST', D, admin, { accessKey: key('55', 4105), direction: 'ENTRADA', assetKind: 'VEICULO_ESTOQUE' })).status, 422, 'kind sem id');
    assert.equal((await api('POST', D, admin, { accessKey: key('55', 4106), direction: 'ENTRADA', assetKind: 'veiculo', assetId: vid })).status, 422, 'formato do kind');
    assert.equal((await api('POST', D, admin, { accessKey: key('55', 4107), direction: 'ENTRADA', assetKind: 'VEICULO_ESTOQUE', assetId: '   ' })).status, 422);
    // empresa de outro tenant nao enxerga o veiculo
    const other = tok(`tnt_m012_other_${stamp}`);
    assert.equal((await api('PUT', '/api/v1/settings/company', other, {
      businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    })).status, 200);
    assert.equal((await api('POST', D, other, { accessKey: key('55', 4108), direction: 'ENTRADA', assetKind: 'VEICULO_ESTOQUE', assetId: vid })).status, 422);
  } finally {
    await close();
  }
});

test('M012: porta do adaptador da garagem so reconhece VEICULO_ESTOQUE', async () => {
  const port = createGarageFiscalPort({
    vehicles: async () => [], operations: async () => [], operationById: async () => null, peopleDocuments: async () => new Map(),
    vehicleById: async (id) => (id === 'veh_1' ? { id: 'veh_1' } : null),
  }, { companyId: 1, storeDocument: null });
  assert.equal(await port.assetExists('VEICULO_ESTOQUE', 'veh_1'), true);
  assert.equal(await port.assetExists('VEICULO_ESTOQUE', 'veh_2'), false);
  assert.equal(await port.assetExists('MAQUINA', 'veh_1'), false);
});
