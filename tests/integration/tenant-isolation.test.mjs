import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertNonPrivilegedDbRole,
  assertValidEmpresaId,
  assertValidSchemaName,
  isPorteiroBlocked,
  resolveTenantFromPorteiro,
  withTenantContext,
  withTenantSchema,
  TenantAccessError,
} from '../../apps/api/src/infra/tenant-schema.ts';
import {
  migrateAllTenants,
  readMigrationSql,
} from '../../apps/api/src/infra/migrate-tenants.ts';

function createStrictConcurrentRlsPool(maxConnections = 2, roleInfo = { rolname: 'frotas_app', rolsuper: false, rolbypassrls: false }) {
  const vehiclesByEmpresa = new Map([
    [104, [{ plate: 'AAA1A11', owner: 'Transportadora A' }]],
    [108, [{ plate: 'BBB2B22', owner: 'Transportadora B' }]],
  ]);
  const vehiclesBySchema = new Map([
    ['tenant_a', [{ plate: 'AAA1A11', owner: 'Transportadora A' }]],
    ['tenant_b', [{ plate: 'BBB2B22', owner: 'Transportadora B' }]],
  ]);
  const appliedMigrations = new Set();
  const empresasMaster = new Map([
    [
      '12345678000195',
      {
        id: 104,
        cnpj: '12345678000195',
        razao_social: 'Transportadora A Ltda',
        status: 'ATIVO',
        bloqueio_ativo: 'N',
        db_nome: 'renave',
        db_schema: 'frotas',
      },
    ],
    [
      '98765432000110',
      {
        id: 108,
        cnpj: '98765432000110',
        razao_social: 'Transportadora Bloqueada Ltda',
        status: 'ATIVO',
        bloqueio_ativo: 'S',
        db_nome: 'renave',
        db_schema: 'frotas',
      },
    ],
    [
      '11122233000144',
      {
        id: 112,
        cnpj: '11122233000144',
        razao_social: 'Transportadora Suspensa Ltda',
        status: 'SUSPENSO',
        bloqueio_ativo: 'N',
        db_nome: 'renave',
        db_schema: 'frotas',
      },
    ],
  ]);

  const connections = Array.from({ length: maxConnections }, (_, idx) => ({
    id: idx + 1,
    busy: false,
    inTx: false,
    searchPath: 'public',
    appEmpresaId: null,
  }));
  const waiters = [];

  function acquire() {
    const free = connections.find((c) => !c.busy);
    if (free) {
      free.busy = true;
      return Promise.resolve(free);
    }
    return new Promise((resolve) => waiters.push(resolve));
  }

  function releaseConn(conn) {
    if (waiters.length > 0) waiters.shift()(conn);
    else conn.busy = false;
  }

  async function executeOnConn(conn, sql, params = []) {
    const trimmed = sql.trim();

    if (trimmed === 'BEGIN') {
      conn.inTx = true;
      return { rows: [], rowCount: 0 };
    }
    if (trimmed === 'COMMIT' || trimmed === 'ROLLBACK') {
      conn.inTx = false;
      conn.searchPath = 'public';
      conn.appEmpresaId = null;
      return { rows: [], rowCount: 0 };
    }

    if (trimmed === 'SET LOCAL search_path TO frotas, public') {
      assert.equal(conn.inTx, true);
      conn.searchPath = 'frotas';
      return { rows: [], rowCount: 0 };
    }

    const setLocalMatch = /^SET LOCAL search_path TO "([^"]+)", public$/i.exec(trimmed);
    if (setLocalMatch) {
      assert.equal(conn.inTx, true);
      conn.searchPath = setLocalMatch[1];
      return { rows: [], rowCount: 0 };
    }

    if (trimmed.startsWith("SELECT set_config('app.empresa_id', $1, true)")) {
      assert.equal(conn.inTx, true);
      conn.appEmpresaId = Number(params[0]);
      return { rows: [{ set_config: String(params[0]) }], rowCount: 1 };
    }

    if (trimmed.includes('FROM pg_roles') && trimmed.includes('rolbypassrls')) {
      return { rows: [roleInfo], rowCount: 1 };
    }

    if (trimmed.includes('FROM public.empresas')) {
      const row = empresasMaster.get(String(params[0]));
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
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 6) + 1));
      if (conn.searchPath === 'frotas') {
        const rows = conn.appEmpresaId ? (vehiclesByEmpresa.get(conn.appEmpresaId) ?? []) : [];
        return { rows: [...rows], rowCount: rows.length };
      }
      const rows = vehiclesBySchema.get(conn.searchPath) ?? [];
      return { rows: [...rows], rowCount: rows.length };
    }

    return { rows: [], rowCount: 0 };
  }

  return {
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

test('Fase 0 / ADR-006 rev. 3 — Schema Unico RLS+FORCE (Padrao QuickCash/RepGo) e Porteiro Real', async (t) => {
  await t.test('assertValidSchemaName e assertValidEmpresaId bloqueiam entradas invalidas / SQL injection', () => {
    assert.equal(assertValidSchemaName('frotas'), 'frotas');
    assert.equal(assertValidEmpresaId(104), 104);

    for (const bad of ['public', 'pg_catalog', 'frotas; DROP TABLE', 'TenantUpper', '']) {
      assert.throws(
        () => assertValidSchemaName(bad),
        (err) => err instanceof TenantAccessError && err.code === 'INVALID_SCHEMA',
      );
    }

    for (const badId of [0, -1, 1.5, NaN]) {
      assert.throws(
        () => assertValidEmpresaId(badId),
        (err) => err instanceof TenantAccessError && err.code === 'INVALID_EMPRESA_ID',
      );
    }
  });

  await t.test('resolveTenantFromPorteiro respeita public.empresas com bloqueio_ativo char(1) N/S (cicatriz E3)', async () => {
    assert.equal(isPorteiroBlocked('N'), false);
    assert.equal(isPorteiroBlocked('n'), false);
    assert.equal(isPorteiroBlocked('S'), true);
    assert.equal(isPorteiroBlocked(null), true);

    const pool = createStrictConcurrentRlsPool(2);

    const ok = await resolveTenantFromPorteiro(pool, '12.345.678/0001-95');
    assert.equal(ok.empresaId, 104);
    assert.equal(ok.dbNome, 'renave');
    assert.equal(ok.schemaName, 'frotas');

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

  await t.test('assertNonPrivilegedDbRole (guarda de boot) bloqueia webadmin e libera frotas_app', async () => {
    const webadminPool = createStrictConcurrentRlsPool(1, {
      rolname: 'webadmin',
      rolsuper: true,
      rolbypassrls: true,
    });
    await assert.rejects(
      () => assertNonPrivilegedDbRole(webadminPool),
      (err) => err instanceof TenantAccessError && err.code === 'PRIVILEGED_DB_ROLE',
    );

    const appPool = createStrictConcurrentRlsPool(1, {
      rolname: 'frotas_app',
      rolsuper: false,
      rolbypassrls: false,
    });
    const role = await assertNonPrivilegedDbRole(appPool);
    assert.equal(role.rolname, 'frotas_app');
  });

  await t.test('withTenantContext garante isolamento RLS em 20 operacoes concorrentes (pool tamanho 2) e rollback limpo', async () => {
    const pool = createStrictConcurrentRlsPool(2);

    const tasks = Array.from({ length: 20 }, (_, i) => {
      const isA = i % 2 === 0;
      const empresaId = isA ? 104 : 108;
      const expectedPlate = isA ? 'AAA1A11' : 'BBB2B22';

      return withTenantContext(pool, empresaId, async (client) => {
        const res = await client.query('SELECT plate, owner FROM vehicles');
        assert.equal(res.rows.length, 1);
        assert.equal(res.rows[0].plate, expectedPlate);
        return res.rows[0].plate;
      });
    });

    const results = await Promise.all(tasks);
    assert.equal(results.filter((p) => p === 'AAA1A11').length, 10);
    assert.equal(results.filter((p) => p === 'BBB2B22').length, 10);

    await assert.rejects(
      () =>
        withTenantContext(pool, 104, async () => {
          throw new Error('Falha simulada');
        }),
      /Falha simulada/,
    );

    for (const conn of pool.connections) {
      assert.equal(conn.busy, false);
      assert.equal(conn.inTx, false);
      assert.equal(conn.appEmpresaId, null);
    }
  });

  await t.test('Migration 001_frotas_schema_unico_rls.sql contem RLS+FORCE, FKs compostas e WORM append-only', async () => {
    const pool = createStrictConcurrentRlsPool(2);
    const first = await migrateAllTenants(pool, ['tenant_a']);
    assert.equal(first.publicMigration.applied, true);

    // Retrocompatibilidade withTenantSchema intacta
    const res = await withTenantSchema(pool, 'tenant_a', (c) => c.query('SELECT plate, owner FROM vehicles'));
    assert.equal(res.rows[0].plate, 'AAA1A11');

    const rlsSql = readMigrationSql('001_frotas_schema_unico_rls.sql');
    assert.match(rlsSql, /CREATE ROLE frotas_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS/);
    assert.match(rlsSql, /CREATE OR REPLACE FUNCTION frotas\.app_empresa_id\(\)/);
    assert.match(rlsSql, /FORCE ROW LEVEL SECURITY/);
    assert.match(rlsSql, /FOREIGN KEY \(empresa_id, legal_entity_id\)/);
    assert.match(rlsSql, /GRANT SELECT, INSERT ON frotas\.audit_events TO frotas_app/);
  });
});
