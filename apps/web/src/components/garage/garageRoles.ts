/**
 * Papeis na tela da garagem (H2 do v6, D-65r). A tela SO esconde ou desabilita o que o papel nao pode: a trava e o servidor
 * (`apps/api/src/infra/garage-authz.ts`, tabela rota -> papeis). O teste `fase54-h2-matriz` confere que esta tabela nao
 * se afasta da do servidor. Rotulos: ADMIN = Dono, FLEET_MANAGER = Gerente, OPERATOR = Balcao/Vendedor.
 */
export type GarageUiAction =
  | 'registrarEntrada'
  | 'marcarVinculado'
  | 'definirPrecoAnunciado'
  | 'aprovarVendaAbaixoDoCusto'
  | 'verCpfInteiro'
  | 'exportarPessoas'
  | 'alterarTaxasUf'
  | 'alterarParametrosPainel'
  | 'editarAposEntrada'
  | 'editarPreparacao'
  | 'regularizarVinculado'
  | 'trocarDocumento'
  | 'estornarEntrada'
  | 'cancelarVenda'
  | 'desfazerConfirmacao';

const MANAGERS = ['FLEET_MANAGER', 'ADMIN'] as const;
const OWNER = ['ADMIN'] as const;

export const GARAGE_UI_ROLES: Record<GarageUiAction, readonly string[]> = {
  registrarEntrada: MANAGERS,
  marcarVinculado: MANAGERS,
  definirPrecoAnunciado: MANAGERS,
  aprovarVendaAbaixoDoCusto: MANAGERS,
  verCpfInteiro: MANAGERS,
  exportarPessoas: OWNER,
  alterarTaxasUf: OWNER,
  alterarParametrosPainel: OWNER,
  editarAposEntrada: MANAGERS,
  editarPreparacao: MANAGERS,
  regularizarVinculado: MANAGERS,
  trocarDocumento: MANAGERS,
  estornarEntrada: OWNER,
  cancelarVenda: OWNER,
  desfazerConfirmacao: OWNER,
};

export function canGarage(role: string | undefined | null, action: GarageUiAction): boolean {
  return GARAGE_UI_ROLES[action].includes((role ?? '').toUpperCase());
}

export function garageRoleLabel(role: string | undefined | null): string {
  switch ((role ?? '').toUpperCase()) {
    case 'ADMIN':
      return 'Dono';
    case 'FLEET_MANAGER':
      return 'Gerente';
    case 'OPERATOR':
      return 'Balcão/Vendedor';
    default:
      return 'sem papel';
  }
}
