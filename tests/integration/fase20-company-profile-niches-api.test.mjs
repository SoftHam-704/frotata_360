import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import {
  LocalCompanyProfileStore,
  CompanyProfileError,
} from '../../apps/api/src/infra/company-profile-service.ts';

function makeToken(tenantId, role = 'ADMIN', cnpj = '55360360000196') {
  return signAuthToken({
    sub: `usr-${tenantId}-${role.toLowerCase()}`,
    tenantId,
    email: `${role.toLowerCase()}@${tenantId}.com.br`,
    name: `User ${role}`,
    role,
    cnpj,
  });
}

test('Fase 20 (War Game v3 N4) — API de Cadastro, Nichos, Prontidao, D-21 e Isolamento', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-n4-'));
  const store = new FrotasStore(tmpDir);
  const server = createFrotasServer(store);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    await t.test('T1: Corpo antigo (businessProfile) continua aceito e retorna nichos, modulos e prontidao', async () => {
      const tokenA = makeToken('tenant_a_n4', 'ADMIN', '55360360000196');
      const res = await fetch(`${baseUrl}/api/v1/settings/company`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessProfile: 'GARAGEM_RENAVE', dealerUf: 'PE' }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.businessProfile, 'GARAGEM_RENAVE');
      assert.deepEqual(data.activeNiches, ['REVENDA_USADOS']);
      assert.equal(data.primaryNiche, 'REVENDA_USADOS');
      assert.equal(data.homeView, 'renave-dealer-dashboard');
      assert.ok(data.enabledModules.includes('GARAGE_SALES'));
      assert.equal(data.profile.uf, 'PE');
      assert.ok(data.readiness && Array.isArray(data.readiness.items));
    });

    await t.test('T2 & T3: Cadastro completo valida CPF/CEP/CNAE por nicho e nao grava CPF no WORM', async () => {
      const local = new LocalCompanyProfileStore();
      // CPF invalido -> 422
      assert.throws(
        () =>
          local.upsertFull('t_cpf', 'usr1', {
            activeNiches: ['REVENDA_USADOS'],
            profile: { legalRepCpf: '111.111.111-11' },
          }),
        (err) => err instanceof CompanyProfileError && err.statusCode === 422,
      );
      // CEP invalido -> 422
      assert.throws(
        () =>
          local.upsertFull('t_cep', 'usr1', {
            activeNiches: ['REVENDA_USADOS'],
            profile: { cep: '123' },
          }),
        (err) => err instanceof CompanyProfileError && err.statusCode === 422,
      );
      // CNAE 7490-1/04 -> 422
      assert.throws(
        () =>
          local.upsertFull('t_cnae', 'usr1', {
            activeNiches: ['REVENDA_USADOS'],
            profile: { primaryCnae: '7490-1/04' },
          }),
        (err) => err instanceof CompanyProfileError && err.statusCode === 422,
      );

      // Cadastro valido completo de Concessionaria
      const saved = local.upsertFull('t_conc', 'usr1', {
        activeNiches: ['CONCESSIONARIA'],
        primaryNiche: 'CONCESSIONARIA',
        profile: {
          legalName: 'Recife Motors Ltda',
          tradeName: 'Recife Motors',
          primaryCnae: '4511-1/01',
          uf: 'PE',
          cep: '50010-000',
          legalRepName: 'Carlos Silva',
          legalRepCpf: '529.982.247-25',
          representedBrands: ['Toyota'],
          credenciaStatus: 'HABILITADO',
        },
      });
      assert.equal(saved.businessProfile, 'GARAGEM_RENAVE');
      assert.equal(saved.dealerCnaePrincipal, '4511-1/01');
      assert.equal(saved.dealerUf, 'PE');
      // WORM nao contem o CPF do responsavel legal
      const wormJson = JSON.stringify(local.wormEvents);
      assert.equal(wormJson.includes('52998224725'), false);
      assert.equal(wormJson.includes('529.982.247-25'), false);
    });

    await t.test('T4 (D-21): Preview de troca de nicho e bloqueio 409 com operacao RENAVE pendente', () => {
      const local = new LocalCompanyProfileStore();
      local.upsertFull('t_d21', 'usr1', { activeNiches: ['REVENDA_USADOS'] });

      const prevBlocked = local.previewNicheChange('t_d21', ['FROTA'], 'FROTA', {
        pendingRenaveOps: 2,
        garageVehicles: 5,
      });
      assert.equal(prevBlocked.blocked, true);
      assert.equal(prevBlocked.hiddenRecords.garageVehicles, 5);

      assert.throws(
        () =>
          local.upsertFull(
            't_d21',
            'usr1',
            { activeNiches: ['FROTA'] },
            undefined,
            { pendingRenaveOps: 2, garageVehicles: 5 },
          ),
        (err) => err instanceof CompanyProfileError && err.statusCode === 409,
      );

      // Sem pendencia: troca permitida
      const switched = local.upsertFull(
        't_d21',
        'usr1',
        { activeNiches: ['FROTA'] },
        undefined,
        { pendingRenaveOps: 0, garageVehicles: 5 },
      );
      assert.equal(switched.businessProfile, 'FROTA');
    });

    await t.test('T5: Isolamento entre empresas, 403 por papel e 403 por modulo', async () => {
      const tokenA = makeToken('tenant_iso_a', 'ADMIN');
      const tokenB = makeToken('tenant_iso_b', 'ADMIN');
      const tokenOp = makeToken('tenant_iso_a', 'OPERATOR');

      // Operador recebe 403 no preview e no PUT
      const opPrev = await fetch(`${baseUrl}/api/v1/settings/company/preview-niche-change`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenOp}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeNiches: ['REVENDA_USADOS'] }),
      });
      assert.equal(opPrev.status, 403);

      // Empresa A vira Revenda; Empresa B continua Frota e recebe 403 em /renave-dealer/overview
      const putA = await fetch(`${baseUrl}/api/v1/settings/company`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeNiches: ['REVENDA_USADOS'], profile: { tradeName: 'Loja A' } }),
      });
      assert.equal(putA.status, 200);

      const getB = await fetch(`${baseUrl}/api/v1/settings/company`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      const dataB = await getB.json();
      assert.equal(dataB.businessProfile, 'FROTA');
      assert.notEqual(dataB.profile.tradeName, 'Loja A');

      const blockedB = await fetch(`${baseUrl}/api/v1/renave-dealer/overview`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(blockedB.status, 403);

      // AUD-N7-01: Empresa A (somente REVENDA_USADOS) recebe 403 em rotas exclusivas de Frota
      const blockedAFleetOverview = await fetch(`${baseUrl}/api/v1/control-tower/overview`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(blockedAFleetOverview.status, 403);

      const blockedAFleetVehicles = await fetch(`${baseUrl}/api/v1/vehicles`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(blockedAFleetVehicles.status, 403);
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
