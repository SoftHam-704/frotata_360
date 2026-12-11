import crypto from 'node:crypto';
import type { UserRole } from '../domain/types.ts';
import { hashPassword, signAuthToken, verifyPassword } from './security.ts';
import {
  resolveTenantFromPorteiro,
  withTenantContext,
  type PgPoolLike,
  type ResolvedTenant,
} from './tenant-schema.ts';

export type AuthServiceErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'DUPLICATE_USER_NAME'
  | 'TOO_MANY_ATTEMPTS'
  | 'USER_INACTIVE';

export class AuthServiceError extends Error {
  readonly code: AuthServiceErrorCode;

  constructor(code: AuthServiceErrorCode, message: string) {
    super(message);
    this.name = 'AuthServiceError';
    this.code = code;
  }
}

/**
 * Missao 131 (Alvenar): normaliza nome/sobrenome sem acento, sem espacos extras e em minusculas.
 * "  José  " -> "jose" | "VALADARÉS" -> "valadares"
 */
export function normalizeLoginPart(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function buildLoginKey(nome: string, sobrenome: string): string {
  return `${normalizeLoginPart(nome)}|${normalizeLoginPart(sobrenome)}`;
}

export interface CreateUserInput {
  id?: string | undefined;
  nome: string;
  sobrenome: string;
  email?: string | null | undefined;
  senha: string;
  role?: UserRole | undefined;
  deveTrocarSenha?: boolean | undefined;
}

export interface AuthenticatedUserSummary {
  id: string;
  nome: string;
  sobrenome: string;
  email: string | null;
  role: UserRole;
  deveTrocarSenha: boolean;
}

export async function createUserPg(
  pool: PgPoolLike,
  empresaId: number,
  input: CreateUserInput,
): Promise<AuthenticatedUserSummary> {
  const nome = input.nome.trim();
  const sobrenome = input.sobrenome.trim();
  const nomeNorm = normalizeLoginPart(nome);
  const sobrenomeNorm = normalizeLoginPart(sobrenome);

  if (!nomeNorm || !sobrenomeNorm || !input.senha) {
    throw new AuthServiceError('INVALID_CREDENTIALS', 'Informe nome, sobrenome e senha.');
  }

  const id = input.id ?? `usr_${crypto.randomUUID()}`;
  const role: UserRole = input.role ?? 'OPERATOR';
  const deveTrocarSenha = input.deveTrocarSenha ?? true;
  const senhaHash = hashPassword(input.senha);

  return withTenantContext(pool, empresaId, async (client) => {
    const dup = await client.query<{ id: string }>(
      `SELECT id FROM frotas.usuarios
        WHERE empresa_id = $1
          AND nome_normalizado = $2
          AND sobrenome_normalizado = $3
        LIMIT 1`,
      [empresaId, nomeNorm, sobrenomeNorm],
    );

    if (dup.rows.length > 0) {
      throw new AuthServiceError(
        'DUPLICATE_USER_NAME',
        `Ja existe usuario cadastrado com nome "${nome} ${sobrenome}" (ignorando acentos e maiusculas).`,
      );
    }

    await client.query(
      `INSERT INTO frotas.usuarios (
         id, empresa_id, nome, sobrenome, nome_normalizado, sobrenome_normalizado,
         email, senha_hash, role, deve_trocar_senha, ativo
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)`,
      [
        id,
        empresaId,
        nome,
        sobrenome,
        nomeNorm,
        sobrenomeNorm,
        input.email?.trim() || null,
        senhaHash,
        role,
        deveTrocarSenha,
      ],
    );

    return {
      id,
      nome,
      sobrenome,
      email: input.email?.trim() || null,
      role,
      deveTrocarSenha,
    };
  });
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;

export async function loginByCnpjAndNamePg(params: {
  masterPool: PgPoolLike;
  appPool: PgPoolLike;
  cnpj: string;
  nome: string;
  sobrenome: string;
  senha: string;
  ipAddress: string;
  nowMs?: number;
}): Promise<{
  accessToken: string;
  tenant: ResolvedTenant;
  user: AuthenticatedUserSummary;
}> {
  const nowMs = params.nowMs ?? Date.now();
  const windowStartIso = new Date(nowMs - LOCKOUT_WINDOW_MS).toISOString();
  const tenant = await resolveTenantFromPorteiro(params.masterPool, params.cnpj);
  const nomeNorm = normalizeLoginPart(params.nome);
  const sobrenomeNorm = normalizeLoginPart(params.sobrenome);
  const loginKey = `${nomeNorm}|${sobrenomeNorm}`;

  const result = await withTenantContext(params.appPool, tenant.empresaId, async (client) => {
    const attemptsRes = await client.query<{ failed_count: number }>(
      `SELECT count(*)::int AS failed_count
         FROM frotas.login_attempts
        WHERE empresa_id = $1
          AND login_key = $2
          AND success = FALSE
          AND attempted_at >= $3`,
      [tenant.empresaId, loginKey, windowStartIso],
    );

    const failedCount = Number(attemptsRes.rows[0]?.failed_count ?? 0);
    if (failedCount >= MAX_FAILED_ATTEMPTS) {
      throw new AuthServiceError(
        'TOO_MANY_ATTEMPTS',
        'Muitas tentativas incorretas. Aguarde 15 minutos ou fale com o administrador.',
      );
    }

    const userRes = await client.query<{
      id: string;
      nome: string;
      sobrenome: string;
      email: string | null;
      senha_hash: string;
      role: UserRole;
      deve_trocar_senha: boolean;
      ativo: boolean;
    }>(
      `SELECT id, nome, sobrenome, email, senha_hash, role, deve_trocar_senha, ativo
         FROM frotas.usuarios
        WHERE empresa_id = $1
          AND nome_normalizado = $2
          AND sobrenome_normalizado = $3
        LIMIT 1`,
      [tenant.empresaId, nomeNorm, sobrenomeNorm],
    );

    const user = userRes.rows[0];
    if (!user || !user.ativo || !verifyPassword(params.senha, user.senha_hash)) {
      await client.query(
        `INSERT INTO frotas.login_attempts (empresa_id, login_key, ip_address, success, attempted_at)
         VALUES ($1, $2, $3, FALSE, $4)`,
        [tenant.empresaId, loginKey, params.ipAddress, new Date(nowMs).toISOString()],
      );
      return null;
    }

    await client.query(
      `INSERT INTO frotas.login_attempts (empresa_id, login_key, ip_address, success, attempted_at)
       VALUES ($1, $2, $3, TRUE, $4)`,
      [tenant.empresaId, loginKey, params.ipAddress, new Date(nowMs).toISOString()],
    );

    await client.query(
      `UPDATE frotas.usuarios SET ultimo_login_em = $2 WHERE id = $1`,
      [user.id, new Date(nowMs).toISOString()],
    );

    return {
      id: user.id,
      nome: user.nome,
      sobrenome: user.sobrenome,
      email: user.email,
      role: user.role,
      deveTrocarSenha: user.deve_trocar_senha,
    };
  });

  if (!result) {
    throw new AuthServiceError('INVALID_CREDENTIALS', 'CNPJ, nome, sobrenome ou senha invalidos.');
  }

  const accessToken = signAuthToken({
    sub: result.id,
    tenantId: String(tenant.empresaId),
    tenantName: tenant.razaoSocial,
    cnpj: tenant.cnpj,
    role: result.role,
    email: result.email ?? `${nomeNorm}.${sobrenomeNorm}@tenant.local`,
    name: `${result.nome} ${result.sobrenome}`,
  });

  return {
    accessToken,
    tenant,
    user: result,
  };
}

export interface CompanyUserListItem {
  id: string;
  nome: string;
  sobrenome: string;
  email: string | null;
  role: UserRole;
  deveTrocarSenha: boolean;
  ativo: boolean;
  ultimoLoginEm: string | null;
  createdAt: string;
}

export async function listUsersPg(
  pool: PgPoolLike,
  empresaId: number,
): Promise<CompanyUserListItem[]> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      id: string;
      nome: string;
      sobrenome: string;
      email: string | null;
      role: UserRole;
      deve_trocar_senha: boolean;
      ativo: boolean;
      ultimo_login_em: string | null;
      created_at: string;
    }>(
      `SELECT id, nome, sobrenome, email, role, deve_trocar_senha, ativo, ultimo_login_em, created_at
         FROM frotas.usuarios
        ORDER BY created_at ASC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      nome: r.nome,
      sobrenome: r.sobrenome,
      email: r.email,
      role: r.role,
      deveTrocarSenha: r.deve_trocar_senha,
      ativo: r.ativo,
      ultimoLoginEm: r.ultimo_login_em,
      createdAt: r.created_at,
    }));
  });
}

export async function updateUserPg(
  pool: PgPoolLike,
  empresaId: number,
  userId: string,
  input: {
    nome: string;
    sobrenome: string;
    email?: string | null | undefined;
    role: UserRole;
    deveTrocarSenha: boolean;
    ativo: boolean;
    senha?: string | undefined;
  },
): Promise<AuthenticatedUserSummary> {
  const nome = input.nome.trim();
  const sobrenome = input.sobrenome.trim();
  const nomeNorm = normalizeLoginPart(nome);
  const sobrenomeNorm = normalizeLoginPart(sobrenome);
  if (!nomeNorm || !sobrenomeNorm) {
    throw new AuthServiceError('INVALID_CREDENTIALS', 'Informe nome e sobrenome.');
  }

  return withTenantContext(pool, empresaId, async (client) => {
    const dup = await client.query<{ id: string }>(
      `SELECT id FROM frotas.usuarios
        WHERE empresa_id = $1
          AND nome_normalizado = $2
          AND sobrenome_normalizado = $3
          AND id <> $4
        LIMIT 1`,
      [empresaId, nomeNorm, sobrenomeNorm, userId],
    );
    if (dup.rows.length > 0) {
      throw new AuthServiceError(
        'DUPLICATE_USER_NAME',
        `Ja existe outro usuario com nome "${nome} ${sobrenome}" (ignorando acentos e maiusculas).`,
      );
    }

    const currentRes = await client.query<{ role: UserRole; ativo: boolean }>(
      'SELECT role, ativo FROM frotas.usuarios WHERE id = $1 LIMIT 1',
      [userId],
    );
    if (currentRes.rows.length === 0) {
      throw new Error('Usuario nao encontrado.');
    }
    const current = currentRes.rows[0];
    if (!current) {
      throw new Error('Usuario nao encontrado.');
    }
    if (current.role === 'ADMIN' && current.ativo && (input.role !== 'ADMIN' || !input.ativo)) {
      const otherAdmins = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
           FROM frotas.usuarios
          WHERE empresa_id = $1
            AND role = 'ADMIN'
            AND ativo = TRUE
            AND id <> $2`,
        [empresaId, userId],
      );
      if ((otherAdmins.rows[0]?.cnt ?? 0) === 0) {
        throw new Error('Nao e permitido rebaixar ou inativar o ultimo administrador ativo da empresa.');
      }
    }

    if (input.senha && input.senha.trim()) {
      const senhaHash = hashPassword(input.senha);
      const res = await client.query<{ id: string }>(
        `UPDATE frotas.usuarios
            SET nome = $2,
                sobrenome = $3,
                nome_normalizado = $4,
                sobrenome_normalizado = $5,
                email = $6,
                role = $7,
                deve_trocar_senha = $8,
                ativo = $9,
                senha_hash = $10,
                updated_at = NOW()
          WHERE id = $1
          RETURNING id`,
        [
          userId,
          nome,
          sobrenome,
          nomeNorm,
          sobrenomeNorm,
          input.email?.trim() || null,
          input.role,
          input.deveTrocarSenha,
          input.ativo,
          senhaHash,
        ],
      );
      if (res.rows.length === 0) {
        throw new Error('Usuario nao encontrado.');
      }
    } else {
      const res = await client.query<{ id: string }>(
        `UPDATE frotas.usuarios
            SET nome = $2,
                sobrenome = $3,
                nome_normalizado = $4,
                sobrenome_normalizado = $5,
                email = $6,
                role = $7,
                deve_trocar_senha = $8,
                ativo = $9,
                updated_at = NOW()
          WHERE id = $1
          RETURNING id`,
        [
          userId,
          nome,
          sobrenome,
          nomeNorm,
          sobrenomeNorm,
          input.email?.trim() || null,
          input.role,
          input.deveTrocarSenha,
          input.ativo,
        ],
      );
      if (res.rows.length === 0) {
        throw new Error('Usuario nao encontrado.');
      }
    }

    return {
      id: userId,
      nome,
      sobrenome,
      email: input.email?.trim() || null,
      role: input.role,
      deveTrocarSenha: input.deveTrocarSenha,
    };
  });
}

export async function deleteUserPg(
  pool: PgPoolLike,
  empresaId: number,
  userId: string,
  actorUserId: string,
): Promise<{ deleted: true; id: string }> {
  if (userId === actorUserId) {
    throw new Error('Nao e permitido excluir o proprio usuario autenticado.');
  }
  return withTenantContext(pool, empresaId, async (client) => {
    const targetRes = await client.query<{ role: UserRole; ativo: boolean }>(
      'SELECT role, ativo FROM frotas.usuarios WHERE id = $1 LIMIT 1',
      [userId],
    );
    if (targetRes.rows.length === 0) {
      throw new Error('Usuario nao encontrado.');
    }
    const target = targetRes.rows[0];
    if (!target) {
      throw new Error('Usuario nao encontrado.');
    }
    if (target.role === 'ADMIN' && target.ativo) {
      const otherAdmins = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
           FROM frotas.usuarios
          WHERE empresa_id = $1
            AND role = 'ADMIN'
            AND ativo = TRUE
            AND id <> $2`,
        [empresaId, userId],
      );
      if ((otherAdmins.rows[0]?.cnt ?? 0) === 0) {
        throw new Error('Nao e permitido excluir o ultimo administrador ativo da empresa.');
      }
    }
    await client.query('DELETE FROM frotas.refresh_tokens WHERE usuario_id = $1', [userId]);
    const res = await client.query<{ id: string }>(
      'DELETE FROM frotas.usuarios WHERE id = $1 RETURNING id',
      [userId],
    );
    if (res.rows.length === 0) {
      throw new Error('Usuario nao encontrado.');
    }
    return { deleted: true, id: userId };
  });
}

export async function changePasswordPg(
  pool: PgPoolLike,
  empresaId: number,
  userId: string,
  newPassword: string,
): Promise<{ updated: true }> {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('A nova senha deve conter pelo menos 6 caracteres.');
  }
  const senhaHash = hashPassword(newPassword);
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.usuarios
          SET senha_hash = $2,
              deve_trocar_senha = FALSE,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [userId, senhaHash],
    );
    if (res.rows.length === 0) {
      throw new Error('Usuario nao encontrado.');
    }
    return { updated: true };
  });
}
