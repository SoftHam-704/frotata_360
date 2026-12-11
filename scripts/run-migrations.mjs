import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../database/migrations');

// Migration legada pre-ADR-006 (schema por tenant) ignorada no schema unico `frotas`
const LEGACY_IGNORED_FILES = new Set(['001_tenant_core.sql']);

export function listOrderedMigrations(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const entries = fs.readdirSync(migrationsDir);
  const upFiles = entries
    .filter((name) => /^\d{3}_.+\.sql$/i.test(name) && !name.endsWith('.down.sql') && !LEGACY_IGNORED_FILES.has(name))
    .sort((a, b) => {
      const na = Number(a.slice(0, 3));
      const nb = Number(b.slice(0, 3));
      return na !== nb ? na - nb : a.localeCompare(b);
    });

  return upFiles.map((filename) => {
    const version = filename.slice(0, 3);
    const fullPath = path.join(migrationsDir, filename);
    const sql = fs.readFileSync(fullPath, 'utf8');
    const checksumSha256 = crypto.createHash('sha256').update(sql, 'utf8').digest('hex');
    const downCandidate = filename.replace(/\.sql$/i, '.down.sql');
    const downPath = path.join(migrationsDir, downCandidate);
    const hasDown = fs.existsSync(downPath);
    return {
      version,
      filename,
      fullPath,
      checksumSha256,
      downFile: hasDown ? downCandidate : null,
      downPath: hasDown ? downPath : null,
    };
  });
}

function extractVersionNumber(raw) {
  const s = String(raw ?? '').trim();
  const m = /(?:^|:)(\d{3})(?:_|$)/.exec(s);
  return m ? m[1] : s;
}

// Pgpool-II da SaveInCloud balanceia SELECTs para o standby, que pode estar atrasado: o runner le o
// registro de migrations e aplica DDL, e tudo precisa ir ao primario. A dica tem de ser a primeira
// coisa do texto da consulta.
export const PRIMARY_HINT = '/*NO LOAD BALANCE*/ ';

export function withPrimaryHint(client) {
  return new Proxy(client, {
    get(target, prop) {
      if (prop === 'query') {
        return (text, ...rest) =>
          target.query(typeof text === 'string' ? PRIMARY_HINT + text : text, ...rest);
      }
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export function buildPoolSslOption(env = process.env) {
  return env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false;
}

// Leitura pura do registro de migrations; tabela ausente (42P01) = nada aplicado.
export async function readAppliedMigrations(client) {
  try {
    const res = await client.query(
      'SELECT version, filename, checksum_sha256, applied_at FROM public.schema_migrations ORDER BY version ASC',
    );
    return res.rows ?? [];
  } catch (err) {
    if (err && err.code === '42P01') return [];
    throw err;
  }
}

export async function ensureMigrationsTable(client) {
  // CREATE TABLE IF NOT EXISTS exige CREATE em public mesmo com a tabela ja existente
  const regRes = await client.query(`SELECT to_regclass('public.schema_migrations') AS reg`);
  if (!regRes.rows?.[0]?.reg) {
    await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version TEXT PRIMARY KEY,
      filename TEXT,
      checksum_sha256 TEXT,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      applied_by TEXT NOT NULL DEFAULT current_user
    )
  `);
  }
  await client.query(`
    DO $$
    BEGIN
      ALTER TABLE public.schema_migrations
        ADD COLUMN IF NOT EXISTS filename TEXT,
        ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT,
        ADD COLUMN IF NOT EXISTS applied_by TEXT DEFAULT current_user;
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'schema_migrations' AND column_name = 'scope'
      ) THEN
        ALTER TABLE public.schema_migrations ALTER COLUMN scope SET DEFAULT 'frotas';
      END IF;
    END $$;
  `);
}

// Se o proprio ROLLBACK falhar, o erro original e o que importa: nao o esconder.
async function rollbackQuietly(client) {
  try {
    await client.query('ROLLBACK');
  } catch (rollbackErr) {
    console.error('[ROLLBACK FALHOU] ' + (rollbackErr?.message ?? rollbackErr));
  }
}

export async function runMigrationsPlan({
  pool,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  mode = 'status',
  targetVersion = null,
  confirmApply = false,
  expectPending = null,
}) {
  const migrations = listOrderedMigrations(migrationsDir);
  const rawClient = await pool.connect();
  const client = withPrimaryHint(rawClient);

  try {
    const whoRes = await client.query('SELECT current_user AS role_name, current_database() AS db_name');
    const roleName = String(whoRes.rows?.[0]?.role_name ?? '');
    if (roleName === 'frotas_app') {
      throw new Error(
        'Papel frotas_app nao pode executar migrations. Use credencial administrativa (owner do schema).',
      );
    }

    const readOnly = mode === 'status' || mode === 'dry-run';
    if (!readOnly) {
      if (!confirmApply) {
        throw new Error('Operacao bloqueada por seguranca: informe --confirm-apply para alterar o banco.');
      }
      if (mode === 'up' || mode === 'down') await ensureMigrationsTable(client);
    }
    const appliedRows = await readAppliedMigrations(client);
    const appliedSet = new Set(appliedRows.map((r) => extractVersionNumber(r.version)));
    const pending = migrations.filter((m) => !appliedSet.has(m.version));

    if (readOnly) {
      return {
        mode,
        roleName,
        applied: appliedRows,
        pending: pending.map((m) => ({
          version: m.version,
          filename: m.filename,
          checksumSha256: m.checksumSha256,
          hasDown: Boolean(m.downFile),
        })),
      };
    }

    if ((mode === 'up' || mode === 'rehearse') && Array.isArray(expectPending)) {
      const found = pending.map((m) => m.version);
      const expected = expectPending.map((v) => String(v).padStart(3, '0'));
      if (found.length !== expected.length || found.some((v, i) => v !== expected[i])) {
        throw new Error(
          `Pendentes divergentes: esperado [${expected.join(', ')}], encontrado [${found.join(', ')}]. Nada foi aplicado.`,
        );
      }
    }

    if (mode === 'rehearse') {
      if (pending.length !== 1 || !Array.isArray(expectPending)) {
        throw new Error('Ensaio exige exatamente 1 migration pendente e --expect-pending.');
      }
      const m = pending[0];
      const sql = fs.readFileSync(m.fullPath, 'utf8');
      if (typeof client.on === 'function') client.on('notice', (n) => console.error('[NOTICE] ' + n.message));
      await client.query('BEGIN');
      try {
        await client.query(sql);
      } finally {
        await rollbackQuietly(client);
      }
      return { mode, roleName, rehearsed: m.filename, committed: false };
    }

    if (mode === 'up') {
      const executed = [];
      if (typeof client.on === 'function') client.on('notice', (n) => console.error('[NOTICE] ' + n.message));
      for (const m of pending) {
        const sql = fs.readFileSync(m.fullPath, 'utf8');
        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            `INSERT INTO public.schema_migrations (version, filename, checksum_sha256)
             VALUES ($1, $2, $3)
             ON CONFLICT (version) DO NOTHING`,
            [m.version, m.filename, m.checksumSha256],
          );
          await client.query('COMMIT');
          executed.push(m.filename);
        } catch (err) {
          await rollbackQuietly(client);
          throw err;
        }
      }
      return { mode, roleName, executed };
    }

    if (mode === 'down') {
      if (!targetVersion) {
        throw new Error('Informe a versao para reversao (ex.: --down 010).');
      }
      const target = migrations.find((m) => m.version === String(targetVersion).padStart(3, '0'));
      if (!target || !target.downPath) {
        throw new Error(`Arquivo de reversao (.down.sql) nao encontrado para versao ${targetVersion}.`);
      }
      const downSql = fs.readFileSync(target.downPath, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(downSql);
        await client.query('DELETE FROM public.schema_migrations WHERE version = $1', [target.version]);
        await client.query('COMMIT');
      } catch (err) {
        await rollbackQuietly(client);
        throw err;
      }
      return { mode, roleName, reverted: target.downFile, version: target.version };
    }

    throw new Error(`Modo invalido: ${mode}`);
  } finally {
    rawClient.release();
  }
}

async function runCli() {
  const args = process.argv.slice(2);
  const mode = args.includes('--up')
    ? 'up'
    : args.includes('--down')
      ? 'down'
      : args.includes('--dry-run')
        ? 'dry-run'
        : args.includes('--rehearse')
          ? 'rehearse'
          : 'status';
  const confirmApply = args.includes('--confirm-apply');
  const expIdx = args.indexOf('--expect-pending');
  const expectPending = expIdx >= 0 && args[expIdx + 1]
    ? args[expIdx + 1].split(',').map((v) => v.trim()).filter(Boolean)
    : null;
  if ((mode === 'up' || mode === 'rehearse') && !expectPending) {
    console.error('--up e --rehearse exigem --expect-pending <versoes> (ex.: --expect-pending 011).');
    process.exit(1);
  }
  const downIdx = args.indexOf('--down');
  const targetVersion = downIdx >= 0 ? args[downIdx + 1] ?? null : null;

  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }

  const connStr =
    process.env.FROTAS_ADMIN_DATABASE_URL ||
    process.env.DATABASE_ADMIN_URL ||
    process.env.POSTGRES_ADMIN_URL;

  const { Pool } = await import('pg');
  let pool;
  if (connStr) {
    pool = new Pool({ connectionString: connStr, ssl: buildPoolSslOption() });
  } else if (process.env.DB_HOST && process.env.DB_USER && process.env.DB_PASSWORD) {
    pool = new Pool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME || 'renave',
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl: buildPoolSslOption(),
    });
  } else {
    console.error(
      'Credenciais administrativas ausentes (defina FROTAS_ADMIN_DATABASE_URL ou DB_HOST/DB_USER/DB_PASSWORD).',
    );
    process.exit(1);
  }
  try {
    const out = await runMigrationsPlan({ pool, mode, targetVersion, confirmApply, expectPending });
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runCli().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
