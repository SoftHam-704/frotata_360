/**
 * Infraestrutura Multi-Tenant — Padrao E3 SoftHam (QuickCash v2 / RepGo — ADR-006 rev. 3)
 * - Schema Unico `frotas` + RLS + FORCE no banco `renave` (SaveInCloud)
 * - Porteiro em banco separado: MASTER_DB_DATABASE (salesmasters_master), tabela `public.empresas`
 * - Isolamento por transacao: BEGIN -> SET LOCAL search_path TO frotas, public -> set_config('app.empresa_id', $1, true)
 * - Guarda de boot: recusa subir o app como papel superuser/bypassrls (webadmin)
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
  id: number;
  cnpj: string;
  razao_social?: string;
  status: string;
  bloqueio_ativo: string | boolean | null;
  db_nome?: string | null;
  db_schema?: string | null;
}

export interface ResolvedTenant {
  empresaId: number;
  cnpj: string;
  razaoSocial: string;
  dbNome: string;
  schemaName: string;
}

export type TenantAccessErrorCode =
  | 'INVALID_SCHEMA'
  | 'INVALID_EMPRESA_ID'
  | 'INVALID_CNPJ'
  | 'TENANT_NOT_FOUND'
  | 'TENANT_INACTIVE'
  | 'TENANT_BLOCKED'
  | 'PRIVILEGED_DB_ROLE'
  | 'INVALID_SAVEPOINT';

export class TenantAccessError extends Error {
  readonly code: TenantAccessErrorCode;

  constructor(code: TenantAccessErrorCode, message: string) {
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

export function assertValidEmpresaId(empresaId: number): number {
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    throw new TenantAccessError(
      'INVALID_EMPRESA_ID',
      `empresa_id invalido (esperado inteiro positivo): "${String(empresaId)}".`,
    );
  }
  return empresaId;
}

/**
 * Trata a coluna real `public.empresas.bloqueio_ativo` (char(1) no Postgres: 'S'/'N').
 * Fail-closed: somente 'N'/'n'/false libera; 'S'/null/desconhecido bloqueia.
 */
export function isPorteiroBlocked(value: unknown): boolean {
  if (value === false) return false;
  if (typeof value === 'string' && value.trim().toUpperCase() === 'N') return false;
  return true;
}

/**
 * Guarda de boot (portada do QuickCash/RepGo):
 * Recusa iniciar o servidor HTTP se o papel do banco for superuser ou bypassrls (ex.: webadmin).
 */
export async function assertNonPrivilegedDbRole(pool: PgPoolLike): Promise<{ rolname: string }> {
  const res = await pool.query<{
    rolname: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>(
    `SELECT current_user AS rolname, rolsuper, rolbypassrls
       FROM pg_roles
      WHERE rolname = current_user`,
  );

  const row = res.rows[0];
  if (!row || row.rolsuper || row.rolbypassrls) {
    throw new TenantAccessError(
      'PRIVILEGED_DB_ROLE',
      `Papel "${row?.rolname ?? 'desconhecido'}" possui superuser/bypassrls e e PROIBIDO para servir requisicoes HTTP. Use frotas_app.`,
    );
  }
  return { rolname: row.rolname };
}

/**
 * Executor oficial QuickCash/RepGo (ADR-006 rev. 3):
 * Isola cada transacao em schema unico `frotas` via `set_config('app.empresa_id', $1, true)` (SET LOCAL).
 * Ao encerrar (COMMIT/ROLLBACK), o GUC morre automaticamente — zero vazamento no pool.
 */
export async function withTenantContext<T>(
  pool: PgPoolLike,
  empresaId: number,
  fn: (client: PgClientLike) => Promise<T>,
): Promise<T> {
  const validId = assertValidEmpresaId(empresaId);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL search_path TO frotas, public');
    await client.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(validId)]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserva erro original
    }
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Volta de SAVEPOINT dentro de uma transacao de tenant (unico jeito permitido no app).
 *
 * O banco da SaveInCloud fica atras de um Pgpool-II com balanceamento de leitura (load_balance_mode on,
 * disable_load_balance_on_write = transaction, primario + standby). O `set_config` do withTenantContext conta
 * como escrita e prende a transacao no primario; mas depois de um ROLLBACK TO SAVEPOINT o Pgpool volta a mandar
 * SELECTs ao standby, onde `app.empresa_id` nao existe: o RLS devolve ZERO linhas, sem erro (verificado no
 * banco real em 2026-12-10, em sessao balanceada para o standby: 4 veiculos antes, 0 depois).
 * Refazer o `set_config` logo apos a volta prende a transacao de novo no primario.
 */
export async function rollbackToSavepointInTenant(client: PgClientLike, savepoint: string, empresaId: number): Promise<void> {
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(savepoint)) {
    throw new TenantAccessError('INVALID_SAVEPOINT', `Nome de savepoint invalido: ${savepoint}`);
  }
  const validId = assertValidEmpresaId(empresaId);
  await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
  await client.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(validId)]);
}

/**
 * Retrocompatibilidade (Fases 0-3): isolamento via SET LOCAL search_path por schema.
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
 * Resolve CNPJ -> empresaId consultando `public.empresas` no banco master (`salesmasters_master`).
 * Contrato real verificado na SaveInCloud: status = 'ATIVO' e bloqueio_ativo = 'N' (char(1)).
 */
export async function resolveTenantFromPorteiro(
  masterPool: PgPoolLike,
  rawCnpj: string,
): Promise<ResolvedTenant> {
  const cnpj = rawCnpj.replace(/\D/g, '');
  if (cnpj.length !== 14) {
    throw new TenantAccessError('INVALID_CNPJ', 'CNPJ deve conter exatamente 14 digitos.');
  }

  const res = await masterPool.query<PorteiroEmpresaRow>(
    `SELECT id, cnpj, razao_social, status, bloqueio_ativo, db_nome, db_schema
       FROM public.empresas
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
  if (isPorteiroBlocked(row.bloqueio_ativo)) {
    throw new TenantAccessError(
      'TENANT_BLOCKED',
      `Empresa CNPJ ${cnpj} esta bloqueada no porteiro (bloqueio_ativo != 'N').`,
    );
  }

  return {
    empresaId: assertValidEmpresaId(Number(row.id)),
    cnpj,
    razaoSocial: row.razao_social ?? cnpj,
    dbNome: row.db_nome ?? 'renave',
    schemaName: row.db_schema ? assertValidSchemaName(row.db_schema) : 'frotas',
  };
}

function parsePgSsl(raw?: string): { rejectUnauthorized: false } | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'require' || normalized === 'yes') {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

/**
 * LEITURA SEMPRE NO PRIMARIO (mesma decisao do RepGo/Smallrep, backend/src/lib/pgpool.ts, medida em 2026-08-14).
 * O banco da SaveInCloud e um par primario + replica atras de um Pgpool-II com load_balance_mode ligado (peso 50/50).
 * O no de leitura e sorteado por sessao: uma conexao que nasce apontada para a replica le dado atrasado — ou, sem o
 * app.empresa_id, ZERO linhas sob RLS — sem erro nenhum. A dica do Pgpool abaixo, como PRIMEIRA coisa do texto,
 * manda a consulta ao primario; para o Postgres ela e so um comentario. Vale para TODA consulta, dentro ou fora de
 * transacao. Custo aceito: o app nao escala leitura na replica.
 */
export const PGPOOL_PRIMARY_HINT = '/*NO LOAD BALANCE*/ ';

export function withPrimaryHint(sql: string): string {
  return sql.startsWith(PGPOOL_PRIMARY_HINT) ? sql : PGPOOL_PRIMARY_HINT + sql;
}

function hintQueryArgs(args: unknown[]): unknown[] {
  const [first, ...rest] = args;
  if (typeof first === 'string') return [withPrimaryHint(first), ...rest];
  if (first && typeof first === 'object' && typeof (first as { text?: unknown }).text === 'string') {
    const cfg = first as { text: string };
    return [{ ...cfg, text: withPrimaryHint(cfg.text) }, ...rest];
  }
  return args;
}

type RawPgClient = { query: (...a: unknown[]) => Promise<unknown>; release: (...a: unknown[]) => void };
type RawPgPool = {
  query: (...a: unknown[]) => Promise<unknown>;
  connect: () => Promise<RawPgClient>;
  end?: () => Promise<void>;
  on?: (...a: unknown[]) => unknown;
};

/** Embrulha um Pool do 'pg' para que todas as consultas (do pool e dos clientes do pool) levem a dica do primario. */
export function pinPoolToPrimary<P extends PgPoolLike>(pool: P): P {
  const raw = pool as unknown as RawPgPool;
  const wrapped = {
    query: (...a: unknown[]) => raw.query(...hintQueryArgs(a)),
    connect: async () => {
      const client = await raw.connect();
      return new Proxy(client, {
        get(target, prop, receiver) {
          if (prop === 'query') return (...a: unknown[]) => target.query(...hintQueryArgs(a));
          const v = Reflect.get(target, prop, receiver);
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
    },
  };
  return new Proxy(raw, {
    get(target, prop, receiver) {
      if (prop === 'query') return wrapped.query;
      if (prop === 'connect') return wrapped.connect;
      const v = Reflect.get(target, prop, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  }) as unknown as P;
}

/**
 * Carrega dinamicamente o Pool real do pacote 'pg' a partir de DATABASE_URL ou DB_* do .env.
 */
export async function createPgPoolFromEnv(
  connectionString = process.env.DATABASE_URL,
): Promise<PgPoolLike> {
  const pgModule = (await import('pg')) as {
    Pool: new (cfg: Record<string, unknown>) => PgPoolLike;
  };
  if (connectionString) {
    return pinPoolToPrimary(new pgModule.Pool({
      connectionString,
      max: Number(process.env.DATABASE_POOL_MAX ?? 5),
      idleTimeoutMillis: 30000,
      application_name: 'frotas360',
    }));
  }
  if (!process.env.DB_HOST || !process.env.DB_NAME || !process.env.DB_USER) {
    throw new Error('Configure DATABASE_URL ou DB_HOST/DB_NAME/DB_USER no .env.');
  }
  return pinPoolToPrimary(new pgModule.Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: parsePgSsl(process.env.DB_SSL),
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idleTimeoutMillis: 30000,
    application_name: 'frotas360',
  }));
}

/**
 * Pool de aplicacao no banco `renave` (schema `frotas` com RLS+FORCE).
 * Usa APP_DB_USER (frotas_app) por padrao — nunca papel superuser/bypassrls.
 */
export async function createAppPgPoolFromEnv(): Promise<PgPoolLike> {
  const pgModule = (await import('pg')) as {
    Pool: new (cfg: Record<string, unknown>) => PgPoolLike;
  };
  const user = process.env.APP_DB_USER || process.env.DB_USER;
  const password = process.env.APP_DB_PASSWORD || process.env.DB_PASSWORD;
  if (!process.env.DB_HOST || !process.env.DB_NAME || !user) {
    throw new Error('Configure DB_HOST, DB_NAME e APP_DB_USER/APP_DB_PASSWORD no .env.');
  }
  return pinPoolToPrimary(new pgModule.Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME,
    user,
    password,
    ssl: parsePgSsl(process.env.DB_SSL),
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idleTimeoutMillis: 30000,
    application_name: 'frotas360',
  }));
}

/**
 * Pool do banco porteiro (`salesmasters_master`, tabela `public.empresas`).
 */
export async function createMasterPgPoolFromEnv(): Promise<PgPoolLike> {
  const pgModule = (await import('pg')) as {
    Pool: new (cfg: Record<string, unknown>) => PgPoolLike;
  };
  if (
    !process.env.MASTER_DB_HOST ||
    !process.env.MASTER_DB_DATABASE ||
    !process.env.MASTER_DB_USER
  ) {
    throw new Error(
      'Configure MASTER_DB_HOST, MASTER_DB_DATABASE e MASTER_DB_USER/MASTER_DB_PASSWORD no .env.',
    );
  }
  return pinPoolToPrimary(new pgModule.Pool({
    host: process.env.MASTER_DB_HOST,
    port: Number(process.env.MASTER_DB_PORT ?? 5432),
    database: process.env.MASTER_DB_DATABASE,
    user: process.env.MASTER_DB_USER,
    password: process.env.MASTER_DB_PASSWORD,
    ssl: parsePgSsl(process.env.MASTER_DB_SSL),
    max: Number(process.env.MASTER_DB_POOL_MAX ?? 2),
    idleTimeoutMillis: 30000,
    application_name: 'frotas360-master',
  }));
}
