/**
 * Papeis da garagem e do Fiscal (H2 do v6: D-65r, D-83, D-84, D-86, D-87).
 *
 * UMA tabela por modulo: rota -> acao -> papeis. O servidor confere o papel aqui, antes de qualquer handler; a tela
 * escondendo botao nunca e a trava. Rota nova sem linha na tabela nao responde (404), e o teste `fase54-h2-matriz`
 * falha se o codigo declarar uma rota que a tabela nao conhece. Toda fase de H3 a H10 acrescenta suas linhas aqui.
 *
 * Papel unico por usuario: vale para frota e garagem (D-84). Rotulos na garagem: ADMIN = Dono, FLEET_MANAGER = Gerente,
 * OPERATOR = Balcao/Vendedor.
 */
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';
import type { AuthzResult } from './authz-roles.ts';

export type GarageRole = 'OPERATOR' | 'FLEET_MANAGER' | 'ADMIN';

const ALL: readonly GarageRole[] = ['OPERATOR', 'FLEET_MANAGER', 'ADMIN'];
const MANAGERS: readonly GarageRole[] = ['FLEET_MANAGER', 'ADMIN'];
const OWNER: readonly GarageRole[] = ['ADMIN'];

/** Contrato minimo do corpo das gravacoes da garagem (D-86): sobe a cada bloco que muda o contrato. 3 = bloco B (H3). */
export const GARAGE_CONTRACT_VERSION = 3;
export const GARAGE_STALE_MESSAGE = 'Versão do app desatualizada: atualize a página';
export const GARAGE_ACCESS_CHANGED_MESSAGE = 'Seu acesso mudou. Entre de novo.';

export interface RoutePolicy {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Caminho depois do prefixo do modulo; `:id` e um segmento qualquer. */
  template: string;
  action: string;
  roles: readonly GarageRole[];
  /** Grava dado: exige o marcador de contrato (D-86) no corpo e a releitura do papel no banco (D-83). */
  write: boolean;
  /** Leitura sensivel (CPF inteiro, exportacao): relê papel e situacao no banco (D-83) mesmo sem gravar. */
  freshRead?: boolean;
}

const w = (method: RoutePolicy['method'], template: string, action: string, roles: readonly GarageRole[]): RoutePolicy => ({
  method, template, action, roles, write: true,
});
const r = (template: string, action: string, roles: readonly GarageRole[], freshRead = false): RoutePolicy => ({
  method: 'GET', template, action, roles, write: false, ...(freshRead ? { freshRead: true } : {}),
});

/**
 * Consulta que vai por POST (dado pessoal no corpo, fora da URL): le o corpo, nao grava e nao exige o marcador (D-86).
 * Rele papel e situacao no banco: confirma a quem pertence um documento, entao e leitura sensivel.
 */
const q = (template: string, action: string, roles: readonly GarageRole[]): RoutePolicy => ({
  method: 'POST', template, action, roles, write: false, freshRead: true,
});

/** `/api/v1/renave-dealer/<template>` */
export const GARAGE_ROUTE_POLICIES: readonly RoutePolicy[] = [
  r('overview', 'ver o painel e o estoque', ALL),
  r('people', 'ver a lista de pessoas (documento mascarado)', ALL),
  r('people/export', 'exportar a lista de pessoas', OWNER, true),
  r('people/:id', 'abrir a ficha da pessoa (CPF inteiro só para gerente e dono)', ALL, true),
  q('people/lookup', 'procurar pessoa pelo documento (devolve só o documento mascarado)', ALL),
  w('POST', 'people', 'cadastrar pessoa', ALL),
  w('POST', 'vehicles', 'cadastrar veículo em avaliação', ALL),
  w('POST', 'vehicles/:id/aptitude', 'declarar a aptidão do veículo', ALL),
  w('POST', 'vehicles/:id/entry', 'registrar a entrada (compra) no estoque', MANAGERS),
  w('POST', 'vehicles/:id/sale-exit', 'registrar a venda', ALL),
  w('POST', 'vehicles/:id/confirm-crv', 'confirmar o novo CRV (CRLV-e)', ALL),
  w('POST', 'vehicles/:id/flag-linked', 'marcar estoque vinculado', MANAGERS),
  // H3 (D-68r, D-85): editar, regularizar, estornar, cancelar e desfazer
  w('PATCH', 'people/:id', 'alterar a ficha da pessoa (CPF/CNPJ só gerente e dono)', ALL),
  w('PATCH', 'vehicles/:id', 'editar o cadastro do veículo (depois da entrada só gerente e dono)', ALL),
  w('PATCH', 'vehicles/:id/costs', 'editar o custo de preparação', MANAGERS),
  w('POST', 'vehicles/:id/regularize-linked', 'regularizar estoque vinculado', MANAGERS),
  w('POST', 'vehicles/:id/cancel-entry', 'estornar a entrada', OWNER),
  w('POST', 'vehicles/:id/cancel-sale', 'cancelar a venda', OWNER),
  w('POST', 'vehicles/:id/undo-crv', 'desfazer a confirmação de transferência', OWNER),
  r('electronic-book', 'ver o Livro eletrônico (art. 330)', ALL),
  r('book', 'ver o Livro', ALL),
  r('book/export', 'exportar o Livro', ALL),
  r('panel', 'ver o painel', ALL),
  r('panel/vehicles', 'ver a lista de veículos do painel', ALL),
  r('panel-settings', 'ver os parâmetros do painel', ALL),
  w('PUT', 'panel-settings', 'alterar os parâmetros do painel da garagem', OWNER),
  w('PUT', 'vehicles/:id/listed-price', 'definir ou remarcar o preço anunciado', MANAGERS),
  w('PUT', 'uf-fees', 'alterar taxas e regras por UF', OWNER),
];

/** `/api/v1/fiscal/<template>` (D-87: leitura de todos; CPF de pessoa física mascarado para OPERATOR). */
export const FISCAL_ROUTE_POLICIES: readonly RoutePolicy[] = [
  r('documents', 'ver os documentos fiscais', ALL),
  r('documents/:id', 'abrir um documento fiscal', ALL),
  w('POST', 'documents', 'cadastrar documentos fiscais', MANAGERS),
  w('POST', 'documents/import-xml', 'importar XML de documento fiscal', MANAGERS),
  w('POST', 'documents/:id/direction', 'corrigir a direção de documentos fiscais', OWNER),
  w('PUT', 'documents/:id/link', 'vincular documentos fiscais', MANAGERS),
  r('rules', 'ver as regras da matriz fiscal', ALL),
  r('rules/resolve', 'consultar a regra fiscal de uma combinação', ALL),
  w('POST', 'rules', 'criar regras da matriz fiscal', MANAGERS),
  w('PUT', 'rules/:id', 'alterar regras da matriz fiscal', MANAGERS),
  w('POST', 'rules/:id/approve', 'aprovar regras da matriz fiscal', OWNER),
  w('POST', 'rules/:id/revoke', 'revogar regras da matriz fiscal', OWNER),
  w('POST', 'rules/:id/new-version', 'criar nova versão de regra fiscal', MANAGERS),
  r('reconciliation', 'ver a conciliação fiscal', ALL),
];

function templateToRegExp(template: string): RegExp {
  return new RegExp(`^${template.split('/').map((s) => (s.startsWith(':') ? '[^/]+' : s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`);
}

/** Acha a linha da tabela: o caminho literal vence o caminho com `:id` (`people/export` antes de `people/:id`). */
export function findRoutePolicy(
  policies: readonly RoutePolicy[],
  method: string,
  route: string,
): RoutePolicy | null {
  const candidates = policies.filter((p) => p.method === method.toUpperCase() && templateToRegExp(p.template).test(route));
  return candidates.find((p) => !p.template.includes(':')) ?? candidates[0] ?? null;
}

export function garageRoleLabel(role: string | undefined | null): string {
  if (role === 'ADMIN') return 'Dono';
  if (role === 'FLEET_MANAGER') return 'Gerente';
  if (role === 'OPERATOR') return 'Balcão/Vendedor';
  return 'sem papel';
}

/** Papel do TOKEN contra a linha da tabela. 403 em portugues, sem dado pessoal. */
export function authorizePolicy(policy: RoutePolicy, tokenRole: string | undefined | null): AuthzResult {
  if (tokenRole && (policy.roles as readonly string[]).includes(tokenRole)) return { ok: true };
  const who = policy.roles.map(garageRoleLabel).join(' ou ');
  return {
    ok: false,
    statusCode: 403,
    error: `Acesso negado: ${policy.action} é permitido só a ${who}. Peça ao gerente da loja.`,
  };
}

/** D-86: o corpo da gravacao traz o marcador do contrato da garagem na versao atual ou mais nova. */
export function hasGarageContract(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false;
  const v = (body as Record<string, unknown>).contratoGaragem;
  return typeof v === 'number' && Number.isInteger(v) && v >= GARAGE_CONTRACT_VERSION;
}

/**
 * D-83: papel e situacao relidos no banco (mesma consulta de `auth-service.ts`), dentro do `withTenantContext` da propria
 * rota. O pool do app ja vai ao primario (pinPoolToPrimary: `/*NO LOAD BALANCE*\/` em toda consulta). Mudou o papel,
 * inativou ou apagou → 403 "entre de novo". Modo memoria nao tem tabela de usuarios: vale so o token (H-V6-12).
 */
export async function recheckUserAccess(
  pool: PgPoolLike,
  empresaId: number,
  userId: string,
  tokenRole: string | undefined | null,
): Promise<AuthzResult> {
  const rows = await withTenantContext(pool, empresaId, async (client) =>
    (await client.query<{ role: string; ativo: boolean }>('SELECT role, ativo FROM frotas.usuarios WHERE id = $1 LIMIT 1', [userId])).rows,
  );
  const current = rows[0];
  if (!current || current.ativo !== true || current.role !== tokenRole) {
    return { ok: false, statusCode: 403, error: GARAGE_ACCESS_CHANGED_MESSAGE };
  }
  return { ok: true };
}
