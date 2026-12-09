import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';

test('Fase 15: Modulo de Configuracoes (Ramo de Atividade) atua como seletor no boot e bloqueia CNAE 7490-1/04 e nao-ADMIN', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-cfg-boot-'));
  const store = new FrotasStore(tmpDir);
  const server = createFrotasServer(store);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Token ADMIN do tenant demo
    const adminToken = signAuthToken({
      sub: 'usr_admin_demo',
      tenantId: 'tnt_softham_demo',
      role: 'ADMIN',
      email: 'admin@frotas360.local',
      name: 'Admin Demo',
    });

    // 2. GET /api/v1/settings/company retorna default FROTA
    const getRes = await fetch(`${baseUrl}/api/v1/settings/company`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(getRes.status, 200);
    const initialCfg = await getRes.json();
    assert.equal(initialCfg.businessProfile, 'FROTA');
    assert.equal(initialCfg.isDefault, true);

    // 3. PUT com CNAE 7490-1/04 para GARAGEM_RENAVE deve retornar 422 (Res. CONTRAN 1.026/2026)
    const badCnaeRes = await fetch(`${baseUrl}/api/v1/settings/company`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        businessProfile: 'GARAGEM_RENAVE',
        dealerCnaePrincipal: '7490-1/04',
        dealerUf: 'SP',
      }),
    });
    assert.equal(badCnaeRes.status, 422);

    // 4. PUT por usuario OPERATOR deve retornar 403
    const opToken = signAuthToken({
      sub: 'usr_op_test',
      tenantId: 'tnt_softham_demo',
      role: 'OPERATOR',
      email: 'op@frotas360.local',
      name: 'Operador Teste',
    });
    const forbiddenRes = await fetch(`${baseUrl}/api/v1/settings/company`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${opToken}`,
      },
      body: JSON.stringify({
        businessProfile: 'GARAGEM_RENAVE',
      }),
    });
    assert.equal(forbiddenRes.status, 403);

    // 5. PUT valido para GARAGEM_RENAVE persiste e reflete imediatamente no /api/v1/auth/me (boot)
    const saveRes = await fetch(`${baseUrl}/api/v1/settings/company`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        businessProfile: 'GARAGEM_RENAVE',
        dealerCnaePrincipal: '4511-1/02',
        dealerUf: 'SP',
        renaveIntegratorProvider: 'DATASTOCK_TRILLIA',
        showDealerPrepCosts: true,
      }),
    });
    assert.equal(saveRes.status, 200);
    const savedCfg = await saveRes.json();
    assert.equal(savedCfg.businessProfile, 'GARAGEM_RENAVE');
    assert.equal(savedCfg.dealerCnaePrincipal, '4511-1/02');
    assert.equal(savedCfg.isDefault, false);

    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.businessProfile, 'GARAGEM_RENAVE');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
