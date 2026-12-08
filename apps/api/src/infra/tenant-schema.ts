/**
 * Infraestrutura Multi-Tenant Schema-per-Tenant (ADR-006 rev. 2)
 * Padrao SoftHam (RepOne / TyresControl / MeuDFe):
 * - Porteiro compartilhado: salesmasters_master.empresas
 * - Isolamento por transacao: BEGIN -> SET LOCAL search_path TO "<schema>", public -> COMMIT/ROLLBACK
 */

export interface PgQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount?: number | null;
}

export interface PgClientLike {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<PgQueryResult<T>>;
  release(): void;
}

export interface PgPoolLike {
  connect(): Promise<PgClientLike>;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<PgQueryResult<T>>;
  end?(): Promise<void>;
}

export interface PorteiroEmpresaRow {
  cnpj: string;
  schema_name: string;
  status: string;
  bloqueio_ativo: boolean;
  razao_social?: string;
}

export interface ResolvedTenant {
  cnpj: string;
  schemaName: string;
  razaoSocial: string;
}

export class TenantAccessError extends Error {
  readonly code: 'INVALID_SCHEMA' | 'INVALID_CNPJ' | 'TENANT_NOT_FOUND' | 'TENANT_INACTIVE' | 'TENANT_BLOCKED';

  constructor(
    code: 'INVALID_SCHEMA' | 'INVALID_CNPJ' | 'TENANT_NOT_FOUND' | 'TENANT_INACTIVE' | 'TENANT_BLOCKED',
    message: string,
  ) {
    super(message);
    this.name = 'TenantAccessError';
    this.code = code;
  }
}

export const SCHEMA_NAME_REGEX = /^[a-z][a-z0-9_]{1,62}$/;
const RESERVED_SCHEMAS = new Set(['public', 'information_schema', 'pg_catalog', 'pg_toast']);

export function assertValidSchemaName(schemaName: string): string {
  const trimmed = schemaName.trim();
  if (
    !SCHEMA_NAME_REGEX.test(trimmed) ||
    RESERVED_SCHEMAS.has(trimmed) ||
    trimmed.startsWith('pg_')
  ) {
    throw new TenantAccessError(
      'INVALID_SCHEMA',
      `Nome de schema invalido ou reservado: "${schemaName}".`,
    );
  }
  return trimmed;
}

/**
 * Executa operacoes de negocio dentro de uma transacao isolada no schema do tenant.
 * Usa SET LOCAL search_path (reverte automaticamente no COMMIT ou ROLLBACK),
 * impedindo vazamento de schema entre requisicoes no pool pg (risco R-01).
 */
export async function withTenantSchema<T>(
  pool: PgPoolLike,
  schemaName: string,
  fn: (client: PgClientLike) => Promise<T>,
): Promise<T> {
  const validSchema = assertValidSchemaName(schemaName);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO "${validSchema}", public`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserva o erro original caso o rollback tambem falhe
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Resolve CNPJ -> schema do tenant consultando o porteiro salesmasters_master.empresas.
 * Respeita a cicatriz E3 da casa: empresas.status = 'ATIVO' e bloqueio_ativo = false.
 */
export async function resolveTenantFromPorteiro(
  pool: PgPoolLike,
  rawCnpj: string,
): Promise<ResolvedTenant> {
  const cnpj = rawCnpj.replace(/\D/g, '');
  if (cnpj.length !== 14) {
    throw new TenantAccessError('INVALID_CNPJ', 'CNPJ deve conter exatamente 14 digitos.');
  }

  const res = await pool.query<PorteiroEmpresaRow>(
    `SELECT cnpj, schema_name, status, bloqueio_ativo, razao_social
       FROM salesmasters_master.empresas
      WHERE cnpj = $1
      LIMIT 1`,
    [cnpj],
  );

  const row = res.rows[0];
  if (!row) {
    throw new TenantAccessError('TENANT_NOT_FOUND', `Empresa CNPJ ${cnpj} nao encontrada no porteiro.`);
  }
  if (row.status !== 'ATIVO') {
    throw new TenantAccessError(
      'TENANT_INACTIVE',
      `Empresa CNPJ ${cnpj} esta com status "${row.status}" (esperado ATIVO).`,
    );
  }
  if (row.bloqueio_ativo) {
    throw new TenantAccessError(
      'TENANT_BLOCKED',
      `Empresa CNPJ ${cnpj} esta com bloqueio_ativo = true no porteiro.`,
    );
  }

  return {
    cnpj,
    schemaName: assertValidSchemaName(row.schema_name),
    razaoSocial: row.razao_social ?? cnpj,
  };
}

/**
 * Carrega dinamicamente o Pool real do pacote 'pg' quando DATABASE_URL estiver configurado.
 */
export async function createPgPoolFromEnv(
  connectionString = process.env.DATABASE_URL,
): Promise<PgPoolLike> {
  if (!connectionString) {
    throw new Error('DATABASE_URL nao definida para conexao PostgreSQL.');
  }
  const pgModule = (await import('pg')) as { Pool: new (cfg: { connectionString: string; max: number }) => PgPoolLike };
  return new pgModule.Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 20),
  });
}
