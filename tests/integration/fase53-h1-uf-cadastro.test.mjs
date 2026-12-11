import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStockVehicleEvaluationPg, validateVehicleSpecs } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { boot, untouchedPool, vehicleBody } from './fase53-h1-helpers.mjs';

// H1 do v6, itens 2 e 3: UF da loja e dados do cadastro vem do usuario, nunca de um padrao.
test('H1 cadastro: ano, cor, km e UF obrigatorios (funcao pura)', () => {
  const ok = { yearFab: 2023, yearModel: 2024, color: 'Branca', odometerKm: 0, uf: 'pe' };
  assert.equal(validateVehicleSpecs(ok).uf, 'PE');
  for (const bad of [{ yearFab: undefined }, { yearModel: 1900 }, { yearFab: 2023.5 }, { color: '' }, { color: undefined }, { odometerKm: undefined }, { odometerKm: -1 }, { odometerKm: '100' }, { uf: '' }, { uf: 'P' }, { uf: undefined }]) {
    assert.throws(() => validateVehicleSpecs({ ...ok, ...bad }), (e) => e.statusCode === 422, JSON.stringify(bad));
  }
});

test('H1 cadastro (pool simulado): especificacao invalida recusada antes do pool', async () => {
  await assert.rejects(() => createStockVehicleEvaluationPg(untouchedPool, 1, 'u1', vehicleBody({ color: '' })), (e) => e.statusCode === 422);
  await assert.rejects(() => createStockVehicleEvaluationPg(untouchedPool, 1, 'u1', vehicleBody({ odometerKm: undefined })), (e) => e.statusCode === 422);
});

test('H1 cadastro/UF (HTTP): 422 sem ano/cor/km/UF; loja sem UF = pilotUf e ufFeeConfig nulos', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const a = `tnt_h1_uf_a_${stamp}`;
    const ta = tok(a);
    await activate(a);
    for (const k of ['yearFab', 'yearModel', 'color', 'odometerKm', 'uf']) {
      const body = vehicleBody();
      delete body[k];
      assert.equal((await api('POST', '/api/v1/renave-dealer/vehicles', ta, body)).status, 422, `sem ${k}`);
    }
    const ov = await api('GET', '/api/v1/renave-dealer/overview', ta);
    assert.equal(ov.body.pilotUf, 'PE');
    const b = `tnt_h1_uf_b_${stamp}`;
    const tb = tok(b);
    await activate(b, null);
    const ovB = await api('GET', '/api/v1/renave-dealer/overview', tb);
    assert.equal(ovB.status, 200);
    assert.equal(ovB.body.pilotUf, null);
    assert.equal(ovB.body.ufFeeConfig, null);
  } finally {
    await close();
  }
});

test("H1 UF: o literal 'PE' nao existe mais nos arquivos da garagem no servidor", () => {
  for (const f of ['apps/api/src/infra/renave-dealer-pg.ts', 'apps/api/src/infra/renave-dealer-panel.ts']) {
    const txt = fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.ok(!/'PE'|"PE"/.test(txt), `${f} ainda tem 'PE'`);
  }
});
