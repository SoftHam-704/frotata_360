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

export async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      checksum_sha256 TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      applied_by TEXT NOT NULL DEFAULT current_user
    )
  `);
}

export async function runMigrationsPlan({
  pool,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  mode = 'status',
  targetVersion = null,
  confirmApply = false,
}) {
  const migrations = listOrderedMigrations(migrationsDir);
  const client = await pool.connect();

  try {
    const whoRes = await client.query('SELECT current_user AS role_name, current_database() AS db_name');
    const roleName = String(whoRes.rows?.[0]?.role_name ?? '');
    if (roleName === 'frotas_app') {
      throw new Error(
        'Papel frotas_app nao pode executar migrations. Use credencial administrativa (owner do schema).',
      );
    }

    await ensureMigrationsTable(client);
    const appliedRes = await client.query(
      'SELECT version, filename, checksum_sha256, applied_at FROM public.schema_migrations ORDER BY version ASC',
    );
    const appliedSet = new Set((appliedRes.rows ?? []).map((r) => String(r.version)));
    const pending = migrations.filter((m) => !appliedSet.has(m.version));

    if (mode === 'status' || mode === 'dry-run') {
      return {
        mode,
        roleName,
        applied: appliedRes.rows ?? [],
        pending: pending.map((m) => ({
          version: m.version,
          filename: m.filename,
          checksumSha256: m.checksumSha256,
          hasDown: Boolean(m.downFile),
        })),
      };
    }

    if (!confirmApply) {
      throw new Error('Operacao bloqueada por seguranca: informe --confirm-apply para alterar o banco.');
    }

    if (mode === 'up') {
      const executed = [];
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
          await client.query('ROLLBACK');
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
        await client.query('ROLLBACK');
        throw err;
      }
      return { mode, roleName, reverted: target.downFile, version: target.version };
    }

    throw new Error(`Modo invalido: ${mode}`);
  } finally {
    client.release();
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
        : 'status';
  const confirmApply = args.includes('--confirm-apply');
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

  if (!connStr) {
    console.error(
      'Variavel administrativa ausente (defina FROTAS_ADMIN_DATABASE_URL ou DATABASE_ADMIN_URL).',
    );
    process.exit(1);
  }

  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: connStr, ssl: false });
  try {
    const out = await runMigrationsPlan({ pool, mode, targetVersion, confirmApply });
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
