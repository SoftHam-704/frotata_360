export interface SerproRenave422Payload {
  codigo?: string;
  mensagem?: string;
  mensagemParaUsuarioFinal?: string;
  detalhes?: Array<{ campo?: string; mensagem?: string }>;
}

export interface NormalizedRenaveError {
  code: string;
  userMessage: string;
  actionHint: string;
  retryable: boolean;
}

/**
 * Normaliza respostas HTTP 422 do ecossistema SERPRO Renave-WS priorizando
 * `mensagemParaUsuarioFinal` e adicionando acao pratica ao operador de frota.
 */
export function mapRenave422Error(payload: SerproRenave422Payload): NormalizedRenaveError {
  const rawMessage =
    payload.mensagemParaUsuarioFinal?.trim() ||
    payload.mensagem?.trim() ||
    'O RENAVE recusou a operacao por inconsistencia cadastral ou documental.';

  const lower = rawMessage.toLowerCase();

  if (lower.includes('gravame') || lower.includes('aliena')) {
    return {
      code: payload.codigo ?? 'RENAVE_GRAVAME_BLOCKER',
      userMessage: rawMessage,
      actionHint: 'Solicite a baixa do gravame financeiro junto a instituicao credora antes de prosseguir (Circular SENATRAN 2/2026).',
      retryable: false,
    };
  }

  if (lower.includes('certificado') || lower.includes('e-cnpj')) {
    return {
      code: payload.codigo ?? 'RENAVE_CERT_INVALID',
      userMessage: rawMessage,
      actionHint: 'Atualize o certificado digital e-CNPJ A1 no cofre do sistema (Res. CONTRAN 1.026/2026 Art. 30).',
      retryable: false,
    };
  }

  if (lower.includes('nota fiscal') || lower.includes('nf-e') || lower.includes('chave')) {
    return {
      code: payload.codigo ?? 'RENAVE_NFE_MISMATCH',
      userMessage: rawMessage,
      actionHint: 'Confira a chave de 44 digitos da NF-e emitida no modulo fiscal, CFOP e dados de chassi/placa.',
      retryable: false,
    };
  }

  return {
    code: payload.codigo ?? 'RENAVE_BUSINESS_422',
    userMessage: rawMessage,
    actionHint: 'Revise os dados do veiculo e do comprador no dossie de desmobilizacao antes de reenviar.',
    retryable: false,
  };
}
