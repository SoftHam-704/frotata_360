import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import {
  assertCanAssignRole,
  requireAdmin,
  requireRoles,
} from '../../apps/api/src/infra/authz-roles.ts';
import { getCompanySettingsPg } from '../../apps/api/src/infra/company-settings-pg.ts';
import { updateUserPg } from '../../apps/api/src/infra/auth-service.ts';

function makeAuthPoolsMock({ businessProfile = 'GARAGEM_RENAVE' } = {}) {
  const usuarios = [
    {
      id: 'usr-admin-1',
      empresa_id: 135,
      nome: 'Hamilton',
      sobrenome: 'Silva',
      nome_normalizado: 'hamilton',
      sobrenome_normalizado: 'silva',
      email: 'admin@softham.com.br',
      role: 'ADMIN',
      deve_trocar_senha: false,
      ativo: true,
    },
  ];

  const appPool = {
    async connect() {
      let currentEmpresaId = null;
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK' || q.startsWith('SET LOCAL')) {
            if (q === 'COMMIT' || q === 'ROLLBACK') currentEmpresaId = null;
            return { rows: [], rowCount: 0 };
          }
          if (q.startsWith("SELECT set_config('app.empresa_id'")) {
            currentEmpresaId = Number(params[0]);
            return { rows: [{ set_config: String(params[0]) }], rowCount: 1 };
          }
          if (q.includes('FROM frotas.company_settings')) {
            return {
              rows: [
                {
                  empresa_id: currentEmpresaId ?? 135,
                  business_profile: businessProfile,
                  brand_subtitle: 'Garagem Demo',
                  dealer_cnae_principal: '4511-1/02',
                  dealer_uf: 'PE',
                  renave_integrator_provider: 'SERPRO_HOMOLOG',
                  show_dealer_prep_costs: true,
                  updated_by_user_id: 'usr-admin-1',
                  updated_at: new Date().toISOString(),
                },
              ],
              rowCount: 1,
            };
          }
          if (q.startsWith('INSERT INTO frotas.company_settings')) {
            return {
              rows: [
                {
                  empresa_id: params[0],
                  business_profile: params[1],
                  brand_subtitle: params[2],
                  dealer_cnae_principal: params[3],
                  dealer_uf: params[4],
                  renave_integrator_provider: params[5],
                  show_dealer_prep_costs: params[6],
                  updated_by_user_id: params[7],
                  updated_at: new Date().toISOString(),
                },
              ],
              rowCount: 1,
            };
          }
          if (q.startsWith('INSERT INTO frotas.renave_uf_fee_configs')) {
            return {
              rows: [
                {
                  uf: params[1],
                  serpro_op_fee_cents: params[2],
                  integrator_fee_cents: params[3],
                  detran_transfer_fee_cents: params[4],
                  requires_local_inspection: params[5],
                  local_notes: params[6],
                  source_reference: params[7],
                  verified_at: params[8],
                },
              ],
              rowCount: 1,
            };
          }
          if (q.includes('SELECT id FROM frotas.usuarios')) {
            return { rows: [], rowCount: 0 };
          }
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) {
            const u = usuarios.find((x) => x.id === params[0]);
            return { rows: u ? [{ role: u.role, ativo: u.ativo }] : [], rowCount: u ? 1 : 0 };
          }
          if (q.includes('COUNT(*)::int AS cnt') && q.includes("role = 'ADMIN'")) {
            const cnt = usuarios.filter(
              (x) =>
                x.empresa_id === Number(params[0]) &&
                x.role === 'ADMIN' &&
                x.ativo &&
                x.id !== params[1],
            ).length;
            return { rows: [{ cnt }], rowCount: 1 };
          }
          if (q.startsWith('INSERT INTO frotas.usuarios')) {
            usuarios.push({
              id: params[0],
              empresa_id: params[1],
              nome: params[2],
              sobrenome: params[3],
              nome_normalizado: params[4],
              sobrenome_normalizado: params[5],
              email: params[6],
              role: params[8],
              deve_trocar_senha: params[9],
              ativo: true,
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('UPDATE frotas.usuarios')) {
            const u = usuarios.find((x) => x.id === params[0]);
            if (!u) return { rows: [], rowCount: 0 };
            u.nome = params[1];
            u.sobrenome = params[2];
            u.role = params[6];
            u.ativo = params[8];
            return { rows: [{ id: u.id }], rowCount: 1 };
          }
          if (q.includes('FROM frotas.alert_configs') || q.startsWith('INSERT INTO frotas.alert_configs')) {
            return {
              rows: [
                {
                  empresa_id: currentEmpresaId ?? 135,
                  enabled: true,
                  manager_whatsapp: null,
                  notify_drivers_whatsapp: true,
                  alert_days_tiers: [30, 15, 7],
                  nic_urgent_hours: 72,
                  check_interval_minutes: 15,
                  updated_at: new Date().toISOString(),
                },
              ],
              rowCount: 1,
            };
          }
          if (q.includes('FROM frotas.audit_events') || q.startsWith('INSERT INTO frotas.audit_events')) {
            return { rows: [], rowCount: 0 };
          }
          if (q.includes('FROM frotas.public_nomination_tokens') || q.includes('frotas.driver_nomination_terms')) {
            return { rows: [], rowCount: 0 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query() {
      return { rows: [], rowCount: 0 };
    },
  };

  return {
    masterPool: appPool,
    appPool,
    usuarios,
  };
}

test('Fase 17 (War Game v3 N1) — Autorizacao por papel (RBAC), A-03, A-08 e ultimo ADMIN', async (t) => {
  await t.test('T1: Helper authz-roles aplica matriz D-18(a)', () => {
    assert.equal(requireAdmin('ADMIN', 'testar').ok, true);
    const op = requireAdmin('OPERATOR', 'enviar certificado');
    assert.equal(op.ok, false);
    if (!op.ok) {
      assert.equal(op.statusCode, 403);
      assert.match(op.error, /somente administradores/i);
    }
    const fm = requireAdmin('FLEET_MANAGER', 'alterar taxas');
    assert.equal(fm.ok, false);
    assert.equal(requireRoles('FLEET_MANAGER', ['ADMIN', 'FLEET_MANAGER'], 'operar').ok, true);
    assert.equal(assertCanAssignRole('OPERATOR', 'ADMIN').ok, false);
    assert.equal(assertCanAssignRole('ADMIN', 'ADMIN').ok, true);
  });

  await t.test('T2 & T3: Todas as 8 rotas sensiveis retornam 403 para OPERATOR e FLEET_MANAGER, e liberam ADMIN', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-n1-'));
    const store = new FrotasStore(tmpDir);
    const authPools = makeAuthPoolsMock();
    const server = createFrotasServer(store, { authPools });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const makeToken = (role) =>
      signAuthToken({
        sub: `usr-${role.toLowerCase()}`,
        tenantId: '135',
        email: `${role.toLowerCase()}@softham.com.br`,
        name: `User ${role}`,
        role,
        cnpj: '55360360000196',
      });

    const sensitiveRoutes = [
      { method: 'PUT', path: '/api/v1/settings/company', body: { businessProfile: 'GARAGEM_RENAVE' } },
      { method: 'PUT', path: '/api/v1/renave-dealer/uf-fees', body: { uf: 'PE', serproOpFeeCents: 500 } },
      { method: 'POST', path: '/api/v1/users', body: { nome: 'Novo', sobrenome: 'User', senha: 'Senha#123', role: 'ADMIN' } },
      { method: 'PUT', path: '/api/v1/users/usr-admin-1', body: { nome: 'Hamilton', sobrenome: 'Silva', role: 'OPERATOR' } },
      { method: 'DELETE', path: '/api/v1/users/usr-other', body: null },
      { method: 'POST', path: '/api/v1/certificates', body: { pfxBase64: 'AA==', passphrase: '123' } },
      { method: 'POST', path: '/api/v1/certificates/cert-1/revoke', body: {} },
      { method: 'PUT', path: '/api/v1/alerts/config', body: { enabled: true } },
    ];

    try {
      for (const role of ['OPERATOR', 'FLEET_MANAGER']) {
        const token = makeToken(role);
        for (const route of sensitiveRoutes) {
          const res = await fetch(`${baseUrl}${route.path}`, {
            method: route.method,
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: route.body ? JSON.stringify(route.body) : undefined,
          });
          assert.equal(
            res.status,
            403,
            `Esperado 403 para ${role} em ${route.method} ${route.path}, recebido ${res.status}`,
          );
          const payload = await res.json();
          assert.match(String(payload.error), /acesso negado|somente administradores/i);
        }
      }

      // ADMIN nao recebe 403 em nenhuma das 8 rotas
      const adminToken = makeToken('ADMIN');
      for (const route of [
        { method: 'PUT', path: '/api/v1/settings/company', body: { businessProfile: 'GARAGEM_RENAVE' } },
        { method: 'PUT', path: '/api/v1/renave-dealer/uf-fees', body: { uf: 'PE', serproOpFeeCents: 500 } },
        { method: 'POST', path: '/api/v1/users', body: { nome: 'Maria', sobrenome: 'Souza', senha: 'Senha#123', role: 'OPERATOR' } },
        { method: 'PUT', path: '/api/v1/alerts/config', body: { enabled: true } },
        { method: 'POST', path: '/api/v1/certificates', body: {} },
      ]) {
        const res = await fetch(`${baseUrl}${route.path}`, {
          method: route.method,
          headers: {
            Authorization: `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(route.body),
        });
        assert.notEqual(
          res.status,
          403,
          `ADMIN nao deveria receber 403 em ${route.method} ${route.path}`,
        );
      }

      // T5 (A-03): Rota publica /api/v1/public/m/:token/decide nao dispara ReferenceError clientIp
      const pubRes = await fetch(`${baseUrl}/api/v1/public/m/token-invalido-n1/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision: 'ACCEPTED', cpfLast4: '1234' }),
      });
      assert.notEqual(pubRes.status, 500, 'Rota publica nao pode retornar 500 (ReferenceError clientIp)');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await t.test('T4 (A-08): getCompanySettingsPg propaga erro real do banco em vez de cair silenciosamente para FROTA', async () => {
    const emptyPool = {
      async connect() {
        return {
          async query() {
            return { rows: [], rowCount: 0 };
          },
          release() {},
        };
      },
      async query() {
        return { rows: [], rowCount: 0 };
      },
    };
    const def = await getCompanySettingsPg(emptyPool, 135);
    assert.equal(def.isDefault, true);
    assert.equal(def.businessProfile, 'FROTA');

    const failingPool = {
      async connect() {
        return {
          async query(sql) {
            if (sql.includes('FROM frotas.company_settings')) {
              throw new Error('PG_CONNECTION_LOST');
            }
            return { rows: [], rowCount: 0 };
          },
          release() {},
        };
      },
      async query() {
        throw new Error('PG_CONNECTION_LOST');
      },
    };
    await assert.rejects(() => getCompanySettingsPg(failingPool, 135), /PG_CONNECTION_LOST/);
  });

  await t.test('T6: updateUserPg bloqueia rebaixar ou inativar o ultimo ADMIN ativo da empresa', async () => {
    const { appPool, usuarios } = makeAuthPoolsMock();
    await assert.rejects(
      () =>
        updateUserPg(appPool, 135, 'usr-admin-1', {
          nome: 'Hamilton',
          sobrenome: 'Silva',
          role: 'OPERATOR',
          deveTrocarSenha: false,
          ativo: true,
        }),
      /ultimo administrador ativo/i,
    );

    // Ao adicionar um segundo ADMIN ativo, o rebaixamento passa a ser permitido
    usuarios.push({
      id: 'usr-admin-2',
      empresa_id: 135,
      nome: 'Segundo',
      sobrenome: 'Admin',
      nome_normalizado: 'segundo',
      sobrenome_normalizado: 'admin',
      email: 'admin2@softham.com.br',
      role: 'ADMIN',
      deve_trocar_senha: false,
      ativo: true,
    });
    const updated = await updateUserPg(appPool, 135, 'usr-admin-1', {
      nome: 'Hamilton',
      sobrenome: 'Silva',
      role: 'FLEET_MANAGER',
      deveTrocarSenha: false,
      ativo: true,
    });
    assert.equal(updated.role, 'FLEET_MANAGER');
  });
});
