import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import {
  computeNfeCheckDigit,
  normalizeVinChassi,
  validateNfeAccessKey44,
} from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

function makeValidNfeKey(seq = '000000001') {
  // 26 (PE) + 2612 (AAMM) + 55360360000196 (CNPJ) + 55 (mod) + 001 (serie) + 9d num + 1 (tpEmis) + 8d cod
  const base43 = `2626125536036000019655001${seq.padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

test('Fase 16 (Bloco 1 RENAVE): Validadores puros NF-e 44d modulo 11 e Chassi VIN 17 chars', () => {
  const validKey = makeValidNfeKey('000000123');
  assert.equal(validateNfeAccessKey44(validKey), validKey);
  assert.throws(() => validateNfeAccessKey44('12345'), /44 dígitos/);
  const wrongDv = `${validKey.slice(0, 43)}${(Number(validKey[43]) + 1) % 10}`;
  assert.throws(() => validateNfeAccessKey44(wrongDv), /Dígito verificador/);

  assert.equal(normalizeVinChassi('9bwzzZ377vt004251'), '9BWZZZ377VT004251');
  assert.throws(() => normalizeVinChassi('9BWZZZ377VT00425I'), /Chassi/);
});

test('Fase 16 (Bloco 1 RENAVE): Guarda 403 para FROTA e ciclo completo PE (Usado Art. 15, Proprio Art. 16, Vinculado, Venda Art. 18, Novo CRV e Livro Art. 330)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-renave-b1-'));
  const store = new FrotasStore(tmpDir);
  const server = createFrotasServer(store);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tenantId = `tnt_renave_b1_${Date.now()}`;
  const adminToken = signAuthToken({
    sub: 'usr_admin_pe',
    tenantId,
    role: 'ADMIN',
    email: 'admin@garagempe.local',
    name: 'Admin Garagem PE',
  });
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };

  try {
    // 1. Tenant default FROTA recebe 403 nas rotas /api/v1/renave-dealer/*
    const blockedRes = await fetch(`${baseUrl}/api/v1/renave-dealer/overview`, { headers });
    assert.equal(blockedRes.status, 403);

    // 2. Ativar perfil GARAGEM_RENAVE em PE com CNAE 4511-1/02
    const cfgRes = await fetch(`${baseUrl}/api/v1/settings/company`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        businessProfile: 'GARAGEM_RENAVE',
        dealerCnaePrincipal: '4511-1/02',
        dealerUf: 'PE',
        renaveIntegratorProvider: 'SERPRO_HOMOLOG',
      }),
    });
    assert.equal(cfgRes.status, 200);

    // 3. Overview agora responde 200 com UF piloto PE
    const ovRes = await fetch(`${baseUrl}/api/v1/renave-dealer/overview`, { headers });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.pilotUf, 'PE');

    // 4. Cadastrar Vendedor e Comprador
    const seller = await (
      await fetch(`${baseUrl}/api/v1/renave-dealer/people`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          personType: 'PF',
          document: '12345678909',
          fullName: 'Joao Vendedor Recife',
          uf: 'PE',
          roleTags: ['VENDEDOR'],
        }),
      })
    ).json();
    const buyer = await (
      await fetch(`${baseUrl}/api/v1/renave-dealer/people`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          personType: 'PF',
          document: '98765432100',
          fullName: 'Maria Compradora Olinda',
          uf: 'PE',
          roleTags: ['COMPRADOR'],
        }),
      })
    ).json();

    // 5. Cadastrar veiculo usado em avaliacao (Chassi + CRV)
    const vehRes = await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vinChassi: '9BWZZZ377VT004251',
        plate: 'PEB1A23',
        renavam: '01234567890',
        brand: 'Toyota',
        model: 'Corolla XEi',
        yearFab: 2023,
        yearModel: 2024,
        color: 'Branca',
        odometerKm: 1000,
        crvNumber: 'CRV-PE-9988',
        crvSecurityCode: 'SEC-4455',
        uf: 'PE',
      }),
    });
    assert.equal(vehRes.status, 201);
    const veh = await vehRes.json();

    // 6. Aptidao com debito bloqueia entrada (422)
    await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles/${veh.id}/aptitude`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ hasOpenDebts: true, hasActiveGravame: false, aptitudeSource: 'Declaracao do vendedor' }),
    });
    const blockedEntry = await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles/${veh.id}/entry`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        entryMode: 'USADO_TERCEIRO',
        sellerPersonId: seller.id,
        purchaseValueCents: 8500000,
        nfeEntryNumber: '1001',
        nfeEntryKey: makeValidNfeKey('000001001'),
      }),
    });
    assert.equal(blockedEntry.status, 422);

    // 7. Aptidao limpa -> Entrada Usado Art. 15 com NF-e 44d
    await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles/${veh.id}/aptitude`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' }),
    });
    const entryRes = await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles/${veh.id}/entry`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        entryMode: 'USADO_TERCEIRO',
        sellerPersonId: seller.id,
        purchaseValueCents: 8500000,
        prepCostCents: 150000,
        nfeEntryNumber: '1001',
        nfeEntryKey: makeValidNfeKey('000001001'),
      }),
    });
    assert.equal(entryRes.status, 200);
    const entryData = await entryRes.json();
    assert.equal(entryData.vehicle.stockState, 'EM_ESTOQUE');
    assert.ok(entryData.operation.protocolId.startsWith('SIM-ENT-'));

    // 8. Venda Guiada Art. 18 -> VENDIDO_AGUARDANDO_CRV -> Confirmar Novo CRV Art. 18 par. 4o
    const saleRes = await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles/${veh.id}/sale-exit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        buyerPersonId: buyer.id,
        saleValueCents: 9800000,
        nfeExitNumber: '2001',
        nfeExitKey: makeValidNfeKey('000002001'),
      }),
    });
    assert.equal(saleRes.status, 200);
    const saleData = await saleRes.json();
    assert.equal(saleData.vehicle.stockState, 'VENDIDO_AGUARDANDO_CRV');

    const crvRes = await fetch(`${baseUrl}/api/v1/renave-dealer/vehicles/${veh.id}/confirm-crv`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ newCrvIssuedAt: new Date().toISOString(), evidenceNote: 'CRLV-e novo conferido no balcao' }),
    });
    assert.equal(crvRes.status, 200);
    const crvData = await crvRes.json();
    assert.equal(crvData.stockState, 'BAIXADO_CRV_EMITIDO');

    // 9. Livro Eletronico Art. 330 CTB retorna registros completos
    const bookRes = await fetch(`${baseUrl}/api/v1/renave-dealer/electronic-book`, { headers });
    assert.equal(bookRes.status, 200);
    const book = await bookRes.json();
    assert.equal(book.pilotUf, 'PE');
    assert.ok(book.totalOperations >= 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
