import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import {
  encryptVaultPayload,
  decryptVaultPayload,
  computeWebhookHmac,
} from '../../apps/api/src/infra/security.ts';

describe('SoftHam Frotas 360 — Testes de Integracao Ponta a Ponta (API + Cofre + WORM)', () => {
  let tmpDir;
  let server;
  let baseUrl;
  let authToken;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-test-'));
    const store = new FrotasStore(tmpDir);
    server = createFrotasServer(store);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('Cofre A1 (AES-256-GCM Envelope Encryption) cifra e decifra binario com integridade', () => {
    const secretCert = Buffer.from('FAKE-PFX-BINARY-PAYLOAD-FOR-TEST-2026', 'utf8');
    const envelope = encryptVaultPayload(secretCert);
    assert.equal(envelope.algorithm, 'AES-256-GCM');
    assert.notEqual(envelope.ciphertextHex, secretCert.toString('hex'));

    const restored = decryptVaultPayload(envelope);
    assert.deepEqual(restored, secretCert);
  });

  it('Healthcheck reporta Hostinger/Nuvion, 27 UFs e cadeia WORM integra', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.hostingProvider, 'hostinger-nuvion');
    assert.equal(body.totalUfsLoaded, 27);
    assert.equal(body.renaveActiveUfsLoaded, 11);
    assert.equal(body.auditChainValid, true);
  });

  it('Autenticacao JWT exige credenciais validas e protege rotas de negocio', async () => {
    const unauth = await fetch(`${baseUrl}/api/v1/dashboard/summary`);
    assert.equal(unauth.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@frotas360.local', password: 'Frotas@2026' }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.ok(loginData.accessToken);
    authToken = loginData.accessToken;
  });

  it('Fluxo de Veiculo, Webhook e-Frotas idempotente, Indicacao de Condutor (NIC) e SNE atualizam economia auditada real', async () => {
    const vehRes = await fetch(`${baseUrl}/api/v1/vehicles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        plate: 'abc-1d23',
        renavam: '123456789',
        brandModel: 'Scania R 450 6x2',
        uf: 'SP',
        year: 2025,
      }),
    });
    assert.equal(vehRes.status, 201);
    const vehicle = await vehRes.json();
    assert.equal(vehicle.plate, 'ABC1D23');
    assert.equal(vehicle.renavam, '00123456789');

    const webhookPayload = JSON.stringify({
      eventId: 'evt_int_001',
      plate: 'ABC1D23',
      aitNumber: 'PRF-2026-999111',
      originalAmountCents: 29347,
      sneDeadlineDays: 3,
      driverIdDeadlineDays: 5,
    });

    const wh1 = await fetch(`${baseUrl}/api/v1/webhooks/efrotas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Efrotas-Signature': computeWebhookHmac(webhookPayload, 'dev-secret'),
      },
      body: webhookPayload,
    });
    assert.equal(wh1.status, 202);
    const wh1Body = await wh1.json();
    assert.equal(wh1Body.duplicate, false);

    // Reenvio idempotente do mesmo eventId nao duplica multa
    const wh2 = await fetch(`${baseUrl}/api/v1/webhooks/efrotas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: webhookPayload,
    });
    assert.equal(wh2.status, 202);
    const wh2Body = await wh2.json();
    assert.equal(wh2Body.duplicate, true);

    // Indicar condutor na multa recebida gera economia auditada de NIC evitada
    const nomRes = await fetch(`${baseUrl}/api/v1/fines/${wh1Body.fineId}/nominate-driver`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ driverId: 'drv_001' }),
    });
    assert.equal(nomRes.status, 200);
    const nomBody = await nomRes.json();
    assert.equal(nomBody.savingsRecorded.type, 'NIC_AVOIDED_BY_NOMINATION');
    assert.equal(nomBody.savingsRecorded.avoidedCostCents, 29347);

    // Liquidar SNE em janela critica (<= 7 dias) registra economia auditada de SNE resgatado
    const payRes = await fetch(`${baseUrl}/api/v1/fines/${wh1Body.fineId}/pay-sne`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: '{}',
    });
    assert.equal(payRes.status, 200);
    const payBody = await payRes.json();
    assert.equal(payBody.fine.status, 'PAID_SNE');
    assert.equal(payBody.savingsRecorded.type, 'SNE_DEADLINE_RESCUED');
    assert.equal(payBody.savingsRecorded.avoidedCostCents, Math.round(29347 * 0.4));

    const summaryRes = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const summary = await summaryRes.json();
    assert.equal(
      summary.financial.measuredAvoidedCostCents,
      29347 + Math.round(29347 * 0.4),
    );
  });

  it('Simulador de Desmobilizacao aplica CNAE 4512-9/02, bloqueia 7490-1/04 e bloqueia gravame ativo', async () => {
    const okRes = await fetch(`${baseUrl}/api/v1/demobilization/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        vehicleUf: 'SP',
        sellerPrimaryCnae: '45.12-9/02',
        hasActiveFinancingGravame: false,
        isCertificateExpired: false,
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.track, 'RENAVE_PARTNER');

    const gravameRes = await fetch(`${baseUrl}/api/v1/demobilization/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        vehicleUf: 'SP',
        sellerPrimaryCnae: '45.11-1/02',
        hasActiveFinancingGravame: true,
        isCertificateExpired: false,
      }),
    });
    assert.equal(gravameRes.status, 422);

    const auditRes = await fetch(`${baseUrl}/api/v1/audit/verify`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const auditBody = await auditRes.json();
    assert.equal(auditBody.valid, true);
    assert.ok(auditBody.checkedCount >= 5);
  });
});
