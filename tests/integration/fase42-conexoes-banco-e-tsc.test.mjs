import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appendWormEventTx } from '../../apps/api/src/infra/control-tower-pg.ts';
import { upsertFullCompanySettingsPg } from '../../apps/api/src/infra/company-profile-service.ts';
import { PRIMARY_HINT, runMigrationsPlan } from '../../scripts/run-migrations.mjs';

// O Pgpool compartilhado por ~12 produtos aceita 80 conexoes no total: o Frotas 360 usa pools pequenos
// e identificaveis. Estes testes travam os padroes (5 / 2), o application_name e o idle timeout.

const tenantSchema = readFileSync('apps/api/src/infra/tenant-schema.ts', 'utf8');

test('Fase 42 (conexoes): padrao de pool da aplicacao e 5 e do porteiro e 2, ainda configuraveis', () => {
  const app = tenantSchema.match(/process\.env\.DATABASE_POOL_MAX \?\? (\d+)/g) ?? [];
  assert.equal(app.length, 3, 'tres fabricas de pool de aplicacao');
  for (const m of app) assert.match(m, /\?\? 5$/);
  const master = tenantSchema.match(/process\.env\.MASTER_DB_POOL_MAX \?\? (\d+)/g) ?? [];
  assert.equal(master.length, 1);
  assert.match(master[0], /\?\? 2$/);
});

test('Fase 42 (conexoes): as 4 fabricas definem idleTimeoutMillis 30000 e application_name, e seguem pinadas ao primario', () => {
  assert.equal((tenantSchema.match(/idleTimeoutMillis: 30000,/g) ?? []).length, 4);
  assert.equal((tenantSchema.match(/application_name: 'frotas360',/g) ?? []).length, 3);
  assert.equal((tenantSchema.match(/application_name: 'frotas360-master',/g) ?? []).length, 1);
  assert.equal((tenantSchema.match(/return pinPoolToPrimary\(new pgModule\.Pool\(/g) ?? []).length, 4);
});

test('Fase 42 (conexoes): LEIA-PRIMEIRO documenta os numeros e como medir antes de aumentar', () => {
  const doc = readFileSync('infra/deploy/LEIA-PRIMEIRO.md', 'utf8');
  assert.match(doc, /Conexões com o banco/);
  assert.match(doc, /num_init_children/);
  assert.match(doc, /pg_stat_activity/);
});

test('Fase 42 (runner): toda consulta do runner de migrations leva a dica de primario como primeira coisa', async () => {
  const seen = [];
  const pool = {
    async connect() {
      return {
        on() {},
        release() {},
        async query(sql) {
          seen.push(sql);
          if (sql.includes('SELECT current_user')) return { rows: [{ role_name: 'webadmin', db_name: 'renave' }], rowCount: 1 };
          return { rows: [], rowCount: 0 };
        },
      };
    },
  };
  await runMigrationsPlan({ pool, mode: 'status' });
  assert.ok(seen.length >= 2);
  for (const sql of seen) assert.ok(sql.startsWith(PRIMARY_HINT), `sem dica: ${sql.slice(0, 50)}`);
  assert.equal(PRIMARY_HINT, '/*NO LOAD BALANCE*/ ');
});

// Bug real achado pelo tsc: appendWormEventTx(client, evento) sem empresaId. Em execucao, o objeto virava
// "empresaId" e `input` ficava undefined: o evento WORM estourava TypeError e a transacao inteira
// (perfil da empresa) era revertida, entao salvar o perfil completo da empresa falhava sempre.
test('Fase 42 (bug real): appendWormEventTx recebe empresaId e o evento COMPANY_PROFILE_UPDATED e gravado', async () => {
  const log = [];
  const client = {
    async query(sql, params = []) {
      log.push({ sql, params });
      return { rows: [], rowCount: 0 };
    },
  };
  await appendWormEventTx(client, 77, {
    actorUserId: 'u1', action: 'X', entityType: 'e', entityId: '1', payload: {},
  });
  assert.ok(log.some((l) => /INSERT INTO frotas\.audit_events/i.test(l.sql)), 'gravou o evento');
  const lock = log.find((l) => /pg_advisory_xact_lock/.test(l.sql));
  assert.ok(lock, 'lock por empresa');
  await assert.rejects(() => appendWormEventTx(client, { actorUserId: 'u1' }), TypeError);
});

test('Fase 42 (bug real): upsertFullCompanySettingsPg conclui e grava o evento de auditoria do perfil', async () => {
  const log = [];
  const client = {
    async query(sql, params = []) {
      log.push({ sql, params });
      if (/RETURNING/i.test(sql) && /company_settings/i.test(sql)) {
        return {
          rows: [{
            empresa_id: 5, business_profile: 'FROTA', brand_subtitle: null, dealer_cnae_principal: null,
            dealer_uf: null, renave_integrator_provider: null, show_dealer_prep_costs: false,
            updated_by_user_id: 'u1', updated_at: new Date().toISOString(),
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  const pool = { async connect() { return client; }, async query(sql, params) { return client.query(sql, params); } };
  let result;
  try {
    result = await upsertFullCompanySettingsPg(pool, 5, 'u1', { businessProfile: 'FROTA' });
  } catch (err) {
    assert.fail(`nao deveria estourar: ${err?.message}`);
  }
  assert.ok(result);
  const actions = log
    .filter((l) => /INSERT INTO frotas\.audit_events/i.test(l.sql))
    .map((l) => l.params[2]);
  assert.ok(actions.includes('COMPANY_PROFILE_UPDATED'), `eventos gravados: ${actions.join(', ')}`);
});
