/**
 * Catalogo de operacoes fiscais TIPIFICADAS da revenda (War Game v4, G3).
 * Diz o que a operacao e: quem emite, papel, se referencia outra nota.
 * Nao contem codigos fiscais, tributos nem classificacao: isso e do contador (matriz aprovada).
 */

export type FiscalOperationIssuer = 'LOJA' | 'CONTRAPARTE' | 'MONTADORA' | 'DEPENDE_DO_CASO' | 'NENHUM';
export type FiscalOperationRole = 'ENTRADA' | 'SAIDA';

export interface FiscalOperationType {
  id: string;
  label: string;
  issuer: FiscalOperationIssuer;
  role: FiscalOperationRole;
  /** A nota precisa referenciar (chave) outra nota. */
  referencesOtherNote: boolean;
  /** true / false; null = depende do caso (nao presumir). */
  storeIsIssuer: boolean | null;
  /** false = operacao sem NF-e de compra/emissao. */
  requiresNfe: boolean;
  /** Troca: id da operacao par (a troca sao DUAS operacoes). */
  pairedWith?: string;
  /** Fora do escopo deste produto: so marcado, sem regra. */
  foraDoEscopo?: boolean;
}

export const FISCAL_OPERATION_TYPES: readonly FiscalOperationType[] = [
  { id: 'COMPRA_PF', label: 'Compra de pessoa fisica', issuer: 'LOJA', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: true, requiresNfe: true },
  { id: 'COMPRA_PJ', label: 'Compra de pessoa juridica', issuer: 'CONTRAPARTE', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: false, requiresNfe: true },
  { id: 'VENDA_USADO', label: 'Venda de veiculo usado do estoque proprio', issuer: 'LOJA', role: 'SAIDA', referencesOtherNote: false, storeIsIssuer: true, requiresNfe: true },
  { id: 'TROCA_ENTRADA', label: 'Troca: compra do veiculo que entra', issuer: 'DEPENDE_DO_CASO', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: null, requiresNfe: true, pairedWith: 'TROCA_SAIDA' },
  { id: 'TROCA_SAIDA', label: 'Troca: venda do veiculo que sai', issuer: 'LOJA', role: 'SAIDA', referencesOtherNote: false, storeIsIssuer: true, requiresNfe: true, pairedWith: 'TROCA_ENTRADA' },
  { id: 'CONSIGNACAO_ENTRADA', label: 'Consignacao: entrada do veiculo consignado', issuer: 'LOJA', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: true, requiresNfe: true },
  { id: 'CONSIGNACAO_VENDA', label: 'Consignacao: venda do veiculo consignado', issuer: 'LOJA', role: 'SAIDA', referencesOtherNote: false, storeIsIssuer: true, requiresNfe: true },
  { id: 'CONSIGNACAO_DEVOLUCAO', label: 'Consignacao: devolucao ao consignante', issuer: 'LOJA', role: 'SAIDA', referencesOtherNote: true, storeIsIssuer: true, requiresNfe: true },
  { id: 'VEICULO_PROPRIO', label: 'Veiculo proprio (sem NF-e de compra)', issuer: 'NENHUM', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: false, requiresNfe: false },
  { id: 'TRANSFERENCIA_SAIDA', label: 'Transferencia entre estabelecimentos: saida', issuer: 'LOJA', role: 'SAIDA', referencesOtherNote: false, storeIsIssuer: true, requiresNfe: true },
  { id: 'TRANSFERENCIA_ENTRADA', label: 'Transferencia entre estabelecimentos: entrada', issuer: 'CONTRAPARTE', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: false, requiresNfe: true },
  { id: 'DEVOLUCAO', label: 'Devolucao (referencia a nota original)', issuer: 'DEPENDE_DO_CASO', role: 'ENTRADA', referencesOtherNote: true, storeIsIssuer: null, requiresNfe: true },
  { id: 'ZERO_KM', label: 'Zero-quilometro', issuer: 'MONTADORA', role: 'ENTRADA', referencesOtherNote: false, storeIsIssuer: false, requiresNfe: true, foraDoEscopo: true },
  { id: 'FATURAMENTO_DIRETO', label: 'Faturamento direto', issuer: 'MONTADORA', role: 'SAIDA', referencesOtherNote: false, storeIsIssuer: false, requiresNfe: true, foraDoEscopo: true },
];

export function getFiscalOperationType(id: string | null | undefined): FiscalOperationType | null {
  return FISCAL_OPERATION_TYPES.find((t) => t.id === id) ?? null;
}

/** Operacoes que o produto cobre (exclui as marcadas fora do escopo). */
export function listInScopeFiscalOperationTypes(): FiscalOperationType[] {
  return FISCAL_OPERATION_TYPES.filter((t) => !t.foraDoEscopo);
}
