import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRIMARY_HINT, listOrderedMigrations, runMigrationsPlan } from '../../scripts/run-migrations.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../../database/migrations');

function createMockMigrationPool({ roleName = 'webadmin' } = {}) {
  const applied = new Map();
  const executedSqls = [];
  return {
    executedSqls,
    applied,
    async connect() {
      return {
        async query(sql, params = []) {
          const raw = sql.trim();
          assert.ok(raw.startsWith(PRIMARY_HINT), `consulta sem a dica de primario: ${raw.slice(0, 40)}`);
          const q = raw.slice(PRIMARY_HINT.length);
          if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') {
            return { rows: [], rowCount: 0 };
          }
          if (q.includes('SELECT current_user')) {
            return { rows: [{ role_name: roleName, db_name: 'renave' }], rowCount: 1 };
          }
          if (q.startsWith('CREATE TABLE IF NOT EXISTS public.schema_migrations')) {
            return { rows: [], rowCount: 0 };
          }
          if (q.startsWith('SELECT') && q.includes('FROM public.schema_migrations')) {
            return { rows: [...applied.values()], rowCount: applied.size };
          }
          if (q.startsWith('INSERT INTO public.schema_migrations')) {
            applied.set(params[0], {
              version: params[0],
              filename: params[1],
              checksum_sha256: params[2],
              applied_at: new Date().toISOString(),
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('DELETE FROM public.schema_migrations')) {
            applied.delete(params[0]);
            return { rows: [], rowCount: 1 };
          }
          executedSqls.push(q);
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
  };
}

test('Fase 18 (War Game v3 N2) — Migration 010 aditiva, reversao e executor versionado', async (t) => {
  const upPath = path.join(MIGRATIONS_DIR, '010_frotas_company_profile_niches.sql');
  const downPath = path.join(MIGRATIONS_DIR, '010_frotas_company_profile_niches.down.sql');
  const upSql = fs.readFileSync(upPath, 'utf8');
  const downSql = fs.readFileSync(downPath, 'utf8');

  await t.test('T1: Migration 010 UP e 100% aditiva, faz backfill antes das constraints e mantem grants', () => {
    assert.doesNotMatch(upSql, /\bDROP\s+TABLE\b/i);
    assert.doesNotMatch(upSql, /\bDROP\s+COLUMN\b/i);
    assert.doesNotMatch(upSql, /\bRENAME\s+(COLUMN|TO)\b/i);

    for (const col of [
      'trade_name',
      'state_registration',
      'state_registration_exempt',
      'municipal_registration',
      'tax_regime',
      'represented_brands',
      'cep',
      'address_street',
      'address_city',
      'address_ibge_code',
      'legal_rep_name',
      'legal_rep_cpf',
      'credencia_status',
      'nfe_issuer_provider',
      'uf_pending',
      'is_primary',
      'active_niches',
      'primary_niche',
    ]) {
      assert.ok(upSql.includes(col), `Coluna esperada ausente na migration 010: ${col}`);
    }

    const backfillIdx = upSql.indexOf('UPDATE frotas.company_settings');
    const uniqueIdx = upSql.indexOf('uq_legal_entities_primary_per_empresa');
    const constraintIdx = upSql.indexOf('chk_company_settings_profile_consistent');
    assert.ok(backfillIdx > 0 && uniqueIdx > backfillIdx && constraintIdx > backfillIdx);
    assert.ok(upSql.includes('chk_company_settings_niches_valid'));
    assert.ok(upSql.includes('chk_company_settings_primary_in_active'));
    assert.ok(upSql.includes('GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.legal_entities, frotas.company_settings TO frotas_app'));
  });

  await t.test('T2: Migration 010 DOWN reverte apenas o que a 010 criou com IF EXISTS', () => {
    assert.ok(downSql.includes('DROP CONSTRAINT IF EXISTS chk_company_settings_profile_consistent'));
    assert.ok(downSql.includes('DROP INDEX IF EXISTS frotas.uq_legal_entities_primary_per_empresa'));
    assert.ok(downSql.includes('DROP COLUMN IF EXISTS active_niches'));
    assert.ok(downSql.includes('DROP COLUMN IF EXISTS primary_niche'));
    assert.ok(downSql.includes('DROP COLUMN IF EXISTS is_primary'));
    assert.ok(downSql.includes('DROP COLUMN IF EXISTS trade_name'));
    assert.doesNotMatch(downSql, /DROP COLUMN IF EXISTS\s+business_profile\b/i);
    assert.doesNotMatch(downSql, /DROP COLUMN IF EXISTS\s+dealer_uf\b/i);
    assert.doesNotMatch(downSql, /DROP COLUMN IF EXISTS\s+dealer_cnae_principal\b/i);
  });

  await t.test('T3: Executor versionado (D-23) ordena migrations, bloqueia frotas_app e exige --confirm-apply', async () => {
    const list = listOrderedMigrations(MIGRATIONS_DIR);
    assert.ok(list.length >= 10);
    const m010 = list.find((m) => m.version === '010');
    assert.equal(m010.downFile, '010_frotas_company_profile_niches.down.sql');
    assert.equal(m010.checksumSha256.length, 64);

    // Bloqueia papel frotas_app
    const appRolePool = createMockMigrationPool({ roleName: 'frotas_app' });
    await assert.rejects(
      () => runMigrationsPlan({ pool: appRolePool, migrationsDir: MIGRATIONS_DIR, mode: 'status' }),
      /frotas_app nao pode executar migrations/i,
    );

    // Bloqueia --up sem --confirm-apply
    const adminPool = createMockMigrationPool({ roleName: 'webadmin' });
    await assert.rejects(
      () => runMigrationsPlan({ pool: adminPool, migrationsDir: MIGRATIONS_DIR, mode: 'up', confirmApply: false }),
      /--confirm-apply/i,
    );

    // Ciclo completo: status -> dry-run -> up -> status -> down 010 -> status
    const st0 = await runMigrationsPlan({ pool: adminPool, migrationsDir: MIGRATIONS_DIR, mode: 'status' });
    assert.equal(st0.applied.length, 0);
    assert.ok(st0.pending.some((m) => m.version === '010'));

    const upOut = await runMigrationsPlan({
      pool: adminPool,
      migrationsDir: MIGRATIONS_DIR,
      mode: 'up',
      confirmApply: true,
    });
    assert.ok(upOut.executed.includes('010_frotas_company_profile_niches.sql'));

    const st1 = await runMigrationsPlan({ pool: adminPool, migrationsDir: MIGRATIONS_DIR, mode: 'status' });
    assert.equal(st1.pending.length, 0);

    const downOut = await runMigrationsPlan({
      pool: adminPool,
      migrationsDir: MIGRATIONS_DIR,
      mode: 'down',
      targetVersion: '010',
      confirmApply: true,
    });
    assert.equal(downOut.version, '010');

    const st2 = await runMigrationsPlan({ pool: adminPool, migrationsDir: MIGRATIONS_DIR, mode: 'status' });
    assert.deepEqual(st2.pending.map((m) => m.version), ['010']);
  });
});
