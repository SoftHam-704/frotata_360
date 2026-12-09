export type AppUserRole = 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';

export type AuthzResult =
  | { ok: true }
  | { ok: false; statusCode: 403; error: string };

export function requireRoles(
  actorRole: string | undefined | null,
  allowedRoles: readonly AppUserRole[],
  actionDescription: string,
): AuthzResult {
  if (actorRole && allowedRoles.includes(actorRole as AppUserRole)) {
    return { ok: true };
  }
  const roleHint =
    allowedRoles.length === 1 && allowedRoles[0] === 'ADMIN'
      ? 'somente administradores'
      : `somente perfis autorizados (${allowedRoles.join(', ')})`;
  return {
    ok: false,
    statusCode: 403,
    error: `Acesso negado: ${roleHint} podem ${actionDescription}.`,
  };
}

export function requireAdmin(
  actorRole: string | undefined | null,
  actionDescription: string,
): AuthzResult {
  return requireRoles(actorRole, ['ADMIN'], actionDescription);
}

export function assertCanAssignRole(
  actorRole: string | undefined | null,
  targetRole: string | undefined | null,
): AuthzResult {
  if (targetRole === 'ADMIN' && actorRole !== 'ADMIN') {
    return {
      ok: false,
      statusCode: 403,
      error: 'Acesso negado: somente administradores podem criar ou promover usuarios para ADMIN.',
    };
  }
  return { ok: true };
}
