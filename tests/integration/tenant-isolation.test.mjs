import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidSchemaName,
  resolveTenantFromPorteiro,
  withTenantSchema,
  TenantAccessError,
} from '../../apps/api/src/infra/tenant-schema.ts';
import {
  migrateAllTenants,
  readMigrationSql,
} from '../../apps/api/src/infra/migrate-tenants.ts';

/**
 * Pool concorrente estrito de tamanho limitado (padrao: 2 conexoes)
 * que simula o comportamento real do PostgreSQL para SET LOCAL search_path:
 * - mantem conexoes reutilizaveis no pool;
 * - reverte search_path para 'public' no COMMIT ou ROLLBACK;
 * - isola dados por schema ativo na conexao.
 */
function createStrictConcurrentPgPool(maxConnections = 2) {
  const schemas = new Map([
    ['tenant_a', [{ plate: 'AAA1A11', owner: 'Transportadora A' }]],
    ['tenant_b', [{ plate: 'BBB2B22', owner: 'Transportadora B' }]],
  ]);
  const appliedMigrations = new Set();
  const createdSchemas = new Set(['public', 'tenant_a', 'tenant_b']);
  const empresas = new Map([
    [
      '12345678000195',
      {
        cnpj: '12345678000195',
        schema_name: 'tenant_a',
        status: 'ATIVO',
        bloqueio_ativo: false,
        razao_social: 'Transportadora A Ltda',
      },
    ],
    [
      '98765432000110',
      {
        cnpj: '98765432000110',
        schema_name: 'tenant_b',
        status: 'ATIVO',
        bloqueio_ativo: true,
        razao_social: 'Transportadora Bloqueada Ltda',
      },
    ],
    [
      '11122233000144',
      {
        cnpj: '11122233000144',
        schema_name: 'tenant_c',
        status: 'SUSPENSO',
        bloqueio_ativo: false,
        razao_social: 'Transportadora Suspensa Ltda',
      },
    ],
  ]);

  const connections = Array.from({ length: maxConnections }, (_, idx) => ({
    id: idx + 1,
    busy: false,
    inTx: false,
    searchPath: 'public',
  }));
  const waiters = [];
  const protocolLog = [];

  function acquire() {
    const free = connections.find((c) => !c.busy);
    if (free) {
      free.busy = true;
      return Promise.resolve(free);
    }
    return new Promise((resolve) => {
      waiters.push(resolve);
    });
  }

  function releaseConn(conn) {
    if (waiters.length > 0) {
      const next = waiters.shift();
      next(conn);
    } else {
      conn.busy = false;
    }
  }

  async function executeOnConn(conn, sql, params = []) {
    const trimmed = sql.trim();

    if (trimmed === 'BEGIN') {
      conn.inTx = true;
      protocolLog.push(`c${conn.id}:BEGIN`);
      return { rows: [], rowCount: 0 };
    }
    if (trimmed === 'COMMIT') {
      conn.inTx = false;
      conn.searchPath = 'public';
      protocolLog.push(`c${conn.id}:COMMIT`);
      return { rows: [], rowCount: 0 };
    }
    if (trimmed === 'ROLLBACK') {
      conn.inTx = false;
      conn.searchPath = 'public';
      protocolLog.push(`c${conn.id}:ROLLBACK`);
      return { rows: [], rowCount: 0 };
    }

    const setLocalMatch = /^SET LOCAL search_path TO "([^"]+)", public$/i.exec(trimmed);
    if (setLocalMatch) {
      assert.equal(conn.inTx, true, 'SET LOCAL search_path exige transacao ativa (BEGIN)');
      conn.searchPath = setLocalMatch[1];
      protocolLog.push(`c${conn.id}:SET_LOCAL:${conn.searchPath}`);
      return { rows: [], rowCount: 0 };
    }

    const createSchemaMatch = /^CREATE SCHEMA IF NOT EXISTS "([^"]+)"$/i.exec(trimmed);
    if (createSchemaMatch) {
      createdSchemas.add(createSchemaMatch[1]);
      return { rows: [], rowCount: 0 };
    }

    if (trimmed.includes('FROM salesmasters_master.empresas')) {
      const row = empresas.get(String(params[0]));
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }

    if (trimmed.startsWith('SELECT version FROM public.schema_migrations')) {
      const key = String(params[0]);
      return { rows: appliedMigrations.has(key) ? [{ version: key }] : [], rowCount: appliedMigrations.has(key) ? 1 : 0 };
    }

    if (trimmed.startsWith('INSERT INTO public.schema_migrations')) {
      appliedMigrations.add(String(params[0]));
      return { rows: [], rowCount: 1 };
    }

    if (trimmed === 'SELECT plate, owner FROM vehicles') {
      // Simula latencia aleatoria para forcar interleaving real entre corrotinas
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 8) + 1));
      const rows = schemas.get(conn.searchPath) ?? [];
      return { rows: [...rows], rowCount: rows.length };
    }

    // DDL de migracao
    return { rows: [], rowCount: 0 };
  }

  return {
    createdSchemas,
    appliedMigrations,
    protocolLog,
    connections,
    async connect() {
      const conn = await acquire();
      return {
        query: (sql, params) => executeOnConn(conn, sql, params),
        release: () => releaseConn(conn),
      };
    },
    async query(sql, params) {
      const conn = await acquire();
      try {
        return await executeOnConn(conn, sql, params);
      } finally {
        releaseConn(conn);
      }
    },
  };
}

test('Fase 0 — Isolamento Multi-Tenant Schema-per-Tenant e Migracoes (ADR-006 rev. 2)', async (t) => {
  await t.test('assertValidSchemaName aceita nomes validos e bloqueia SQL injection / schemas reservados', () => {
    assert.equal(assertValidSchemaName('tenant_transp_01'), 'tenant_transp_01');
    assert.equal(assertValidSchemaName('  tenant_a  '), 'tenant_a');

    const invalidInputs = [
      'public',
      'pg_catalog',
      'pg_temp_1',
      'information_schema',
      'tenant_a; DROP TABLE vehicles;--',
      'TenantUpper',
      'tenant-hifen',
      '123_comeca_numero',
      '',
    ];

    for (const bad of invalidInputs) {
      assert.throws(
        () => assertValidSchemaName(bad),
        (err) => err instanceof TenantAccessError && err.code === 'INVALID_SCHEMA',
        `Deveria rejeitar schema "${bad}"`,
      );
    }
  });

  await t.test('resolveTenantFromPorteiro aplica status ATIVO e bloqueio_ativo = false (cicatriz E3)', async () => {
    const pool = createStrictConcurrentPgPool(2);

    const ok = await resolveTenantFromPorteiro(pool, '12.345.678/0001-95');
    assert.equal(ok.schemaName, 'tenant_a');
    assert.equal(ok.cnpj, '12345678000195');

    await assert.rejects(
      () => resolveTenantFromPorteiro(pool, '98.765.432/0001-10'),
      (err) => err instanceof TenantAccessError && err.code === 'TENANT_BLOCKED',
    );

    await assert.rejects(
      () => resolveTenantFromPorteiro(pool, '11.122.233/0001-44'),
      (err) => err instanceof TenantAccessError && err.code === 'TENANT_INACTIVE',
    );

    await assert.rejects(
      () => resolveTenantFromPorteiro(pool, '00.000.000/0001-99'),
      (err) => err instanceof TenantAccessError && err.code === 'TENANT_NOT_FOUND',
    );
  });

  await t.test('withTenantSchema garante isolamento total em 20 operacoes concorrentes (pool tamanho 2) e rollback em erro', async () => {
    const pool = createStrictConcurrentPgPool(2);

    const tasks = Array.from({ length: 20 }, (_, i) => {
      const isA = i % 2 === 0;
      const schema = isA ? 'tenant_a' : 'tenant_b';
      const expectedPlate = isA ? 'AAA1A11' : 'BBB2B22';

      return withTenantSchema(pool, schema, async (client) => {
        const res = await client.query('SELECT plate, owner FROM vehicles');
        assert.equal(res.rows.length, 1);
        assert.equal(res.rows[0].plate, expectedPlate);
        return res.rows[0].plate;
      });
    });

    const results = await Promise.all(tasks);
    assert.equal(results.length, 20);
    assert.equal(results.filter((p) => p === 'AAA1A11').length, 10);
    assert.equal(results.filter((p) => p === 'BBB2B22').length, 10);

    // Simula erro dentro da transacao e verifica ROLLBACK + reset de search_path
    await assert.rejects(
      () =>
        withTenantSchema(pool, 'tenant_a', async () => {
          throw new Error('Falha simulada de negocio');
        }),
      /Falha simulada de negocio/,
    );

    for (const conn of pool.connections) {
      assert.equal(conn.busy, false, 'Conexao deve ser devolvida ao pool');
      assert.equal(conn.inTx, false, 'Transacao deve estar encerrada');
      assert.equal(conn.searchPath, 'public', 'search_path deve voltar para public apos COMMIT/ROLLBACK');
    }
  });

  await t.test('Runner de migracoes multi-schema e idempotente e SQLs contem constraints criticas da Fase 1', async () => {
    const pool = createStrictConcurrentPgPool(2);

    const firstRun = await migrateAllTenants(pool, ['tenant_a', 'tenant_b']);
    assert.equal(firstRun.publicMigration.applied, true);
    assert.equal(firstRun.tenants.every((item) => item.applied), true);

    // Segunda execucao deve ser 100% idempotente (nenhuma migracao reaplicada)
    const secondRun = await migrateAllTenants(pool, ['tenant_a', 'tenant_b']);
    assert.equal(secondRun.publicMigration.applied, false);
    assert.equal(secondRun.tenants.every((item) => !item.applied), true);

    const publicSql = readMigrationSql('000_public_reference.sql');
    const tenantSql = readMigrationSql('001_tenant_core.sql');

    assert.match(publicSql, /CREATE TABLE IF NOT EXISTS public\.uf_capabilities/);
    assert.match(publicSql, /'SP'.*'ACTIVE'/);
    assert.match(publicSql, /'BA'.*'HOMOLOGATION'/);
    assert.match(publicSql, /'RJ'.*'NOT_ADHERED'/);

    assert.match(tenantSql, /efrotas_webhook_inbox/);
    assert.match(tenantSql, /external_event_id TEXT NOT NULL UNIQUE/);
    assert.match(tenantSql, /WHERE status = 'RECEIVED'/);
    assert.match(tenantSql, /uq_nomination_accepted_fine/);
    assert.match(tenantSql, /UNIQUE \(fine_id, event_type\)/);
    assert.match(tenantSql, /CREATE TABLE IF NOT EXISTS audit_events/);
  });
});
