import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isValidCnpj, isValidCpf, normalizeCnpjAlfanumerico } from '../../packages/shared-domain/src/value-objects/br-validators.ts';
import { checkPersonDocument } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { boot } from './fase53-h1-helpers.mjs';

// H1 do v6, item 4 + CNPJ alfanumerico (NT Conjunta 2025.001).
test('H1 documentos: CPF e CNPJ numerico, e CNPJ alfanumerico oficial', () => {
  assert.equal(isValidCpf('52998224725'), true);
  assert.equal(isValidCpf('52998224726'), false);
  assert.equal(isValidCnpj('11222333000181'), true);
  assert.equal(isValidCnpj('11222333000182'), false);
  assert.equal(normalizeCnpjAlfanumerico('12.ABC.345/01DE-35'), '12ABC34501DE35');
  assert.equal(isValidCnpj('12ABC34501DE35'), true, 'exemplo oficial da NT');
  assert.equal(isValidCnpj('12ABC34501DE36'), false);
  assert.equal(isValidCnpj('12ABC34501DEAB'), false, 'os 2 ultimos sao numericos');
});

test('H1 documentos: checkPersonDocument separa formato (422) de digito verificador', () => {
  assert.deepEqual(checkPersonDocument('PF', '529.982.247-25'), { doc: '52998224725', dvOk: true });
  assert.equal(checkPersonDocument('PF', '12345678901').dvOk, false);
  assert.equal(checkPersonDocument('PJ', '12.ABC.345/01DE-35').dvOk, true);
  assert.throws(() => checkPersonDocument('PF', '123'), (e) => e.statusCode === 422);
  assert.throws(() => checkPersonDocument('PJ', '12ABC34501DEXX'), (e) => e.statusCode === 422);
});

test('H1 pessoas (HTTP): DV invalido em documento novo = 422; valido (incl. CNPJ alfanumerico) = 201', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h1_dv_${stamp}`;
    const t = tok(tenant);
    await activate(tenant);
    const post = (b) => api('POST', '/api/v1/renave-dealer/people', t, { fullName: 'Pessoa Teste', roleTags: ['COMPRADOR'], ...b });
    assert.equal((await post({ personType: 'PF', document: '12345678901' })).status, 422);
    assert.equal((await post({ personType: 'PJ', document: '11222333000182' })).status, 422);
    assert.equal((await post({ personType: 'PF', document: '52998224725' })).status, 201);
    assert.equal((await post({ personType: 'PJ', document: '12.ABC.345/01DE-35' })).status, 201);
  } finally {
    await close();
  }
});

test('H1 pessoas: a tela nao arranca letras do documento (nada de replace D global)', () => {
  const txt = fs.readFileSync(new URL('../../apps/web/src/components/renave/GaragePeopleCrud.tsx', import.meta.url), 'utf8');
  assert.ok(!txt.includes('replace(/\\D/g'));
  assert.ok(/normalizeCnpjAlfanumerico/.test(txt));
});
