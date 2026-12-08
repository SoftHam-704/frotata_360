import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertValidSchemaName,
  withTenantSchema,
  type PgPoolLike,
} from './tenant-schema.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../database/migrations');

export function readMigrationSql(filename: string): string {
  const fullPath = path.join(MIGRATIONS_DIR, filename);
  return fs.readFileSync(fullPath, 'utf8');
}

async function isMigrationApplied(pool: PgPoolLike, versionKey: string): Promise<boolean> {
  try {
    const res = await pool.query<{ version: string }>(
      'SELECT version FROM public.schema_migrations WHERE version = $1 LIMIT 1',
      [versionKey],
    );
    return res.rows.length > 0;
  } catch {
    return false;
  }
}

export async function migratePublicReference(pool: PgPoolLike): Promise<{ applied: boolean; version: string }> {
  const version = 'public:000_public_reference';
  if (await isMigrationApplied(pool, version)) {
    return { applied: false, version };
  }

  const sql = readMigrationSql('000_public_reference.sql');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query(
      'INSERT INTO public.schema_migrations (version, scope) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
      [version, 'public'],
    );
    await client.query('COMMIT');
    return { applied: true, version };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function provisionTenantSchema(
  pool: PgPoolLike,
  schemaName: string,
): Promise<{ schemaName: string; applied: boolean; version: string }> {
  const validSchema = assertValidSchemaName(schemaName);
  const version = `${validSchema}:001_tenant_core`;

  await pool.query(`CREATE SCHEMA IF NOT EXISTS "${validSchema}"`);

  if (await isMigrationApplied(pool, version)) {
    return { schemaName: validSchema, applied: false, version };
  }

  const sql = readMigrationSql('001_tenant_core.sql');
  await withTenantSchema(pool, validSchema, async (client) => {
    await client.query(sql);
    await client.query(
      'INSERT INTO public.schema_migrations (version, scope) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
      [version, validSchema],
    );
  });

  return { schemaName: validSchema, applied: true, version };
}

export async function migrateAllTenants(
  pool: PgPoolLike,
  tenantSchemas: string[],
): Promise<{
  publicMigration: { applied: boolean; version: string };
  tenants: Array<{ schemaName: string; applied: boolean; version: string }>;
}> {
  const publicMigration = await migratePublicReference(pool);
  const tenants: Array<{ schemaName: string; applied: boolean; version: string }> = [];

  for (const schema of tenantSchemas) {
    tenants.push(await provisionTenantSchema(pool, schema));
  }

  return { publicMigration, tenants };
}
