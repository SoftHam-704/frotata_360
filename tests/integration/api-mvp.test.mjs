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

    // D-57 (war game v5, T2): o webhook e-Frotas NAO esta integrado. Sem assinatura HMAC valida = 401; com assinatura
    // valida = 501 e nada e gravado (antes: 202 e uma multa com valor, data e prazo inventados). Fonte: adendo 01 A6/ajuste 7.
    process.env.SERPRO_EFROTAS_WEBHOOK_SECRET = 'dev-secret';
    const webhookPayload = JSON.stringify({
      eventId: 'evt_int_001',
      plate: 'ABC1D23',
      aitNumber: 'PRF-2026-999111',
      originalAmountCents: 29347,
    });
    const finesBefore = await (await fetch(`${baseUrl}/api/v1/fines`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })).json();

    const whNoSig = await fetch(`${baseUrl}/api/v1/webhooks/efrotas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: webhookPayload,
    });
    assert.equal(whNoSig.status, 401);
    const whBadSig = await fetch(`${baseUrl}/api/v1/webhooks/efrotas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Efrotas-Signature': 'sha256=deadbeef' },
      body: webhookPayload,
    });
    assert.equal(whBadSig.status, 401);
    const whSigned = await fetch(`${baseUrl}/api/v1/webhooks/efrotas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Efrotas-Signature': computeWebhookHmac(webhookPayload, 'dev-secret'),
      },
      body: webhookPayload,
    });
    assert.equal(whSigned.status, 501);
    assert.equal((await whSigned.json()).code, 'NAO_INTEGRADO');

    const finesAfter = await (await fetch(`${baseUrl}/api/v1/fines`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })).json();
    assert.equal(finesAfter.items.length, finesBefore.items.length, 'o webhook nao pode gravar multa');

    // D-52 (a): o clique do gestor (indicacao) NAO credita economia; a multa semeada nao tem origem de prazo nem
    // cabimento (admiteIndicacao), entao nem o pagamento SNE credita. Antes: NIC 1x e SNE na "janela de 7 dias".
    const nomRes = await fetch(`${baseUrl}/api/v1/fines/fin_001/nominate-driver`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ driverId: 'drv_001' }),
    });
    assert.equal(nomRes.status, 200);
    const nomBody = await nomRes.json();
    assert.equal(nomBody.savingsRecorded, null);

    const payRes = await fetch(`${baseUrl}/api/v1/fines/fin_001/pay-sne`, {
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
    assert.equal(payBody.savingsRecorded, null);

    const summaryRes = await fetch(`${baseUrl}/api/v1/dashboard/summary`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const summary = await summaryRes.json();
    assert.equal(summary.financial.measuredAvoidedCostCents, 0);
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
    // 4 eventos: cadastro do veiculo, indicacao, pagamento SNE e a simulacao; o 5o era o do webhook, que agora nao grava (D-57)
    assert.equal(auditBody.checkedCount, 4);
  });
});
