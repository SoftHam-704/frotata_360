/**
 * Leitura da chave de acesso de NF-e (44 posicoes). Funcao PURA.
 * Layout: cUF(2) AAMM(4) emitente(14) modelo(2) serie(3) numero(9) tpEmis(1) cNF(8) DV(1).
 * B-V4-05: emitente aceita [0-9A-Z]. O calculo do DV para chave com letras NAO esta confirmado:
 * devolve 'NAO_VERIFICADO_ALFANUMERICO' (provisorio) em vez de aprovar ou reprovar.
 */

export type NfeKeyDvStatus = 'OK' | 'INVALIDO' | 'NAO_VERIFICADO_ALFANUMERICO';

export interface NfeKeyParts {
  ufCode: string;
  yearMonth: string; // AAMM
  issuerDocument: string;
  model: string;
  series: number;
  number: number;
  emissionType: string;
  randomCode: string; // cNF
  dv: string;
}

export interface NfeKeyIssue { code: string; message: string }

export interface NfeKeyReading {
  /** true quando nenhuma regra estrutural foi violada (nao diz nada sobre o DV alfanumerico). */
  structurallyValid: boolean;
  parts: NfeKeyParts | null;
  errors: NfeKeyIssue[];
  /** Situacao do DV; null quando a chave nem chegou a ser decomposta. */
  dv: NfeKeyDvStatus | null;
  dvExpected: string | null;
}

/** Codigos de UF do IBGE usados na chave. */
export const NFE_KEY_UF_CODES: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL', '28': 'SE', '29': 'BA',
  '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP',
  '41': 'PR', '42': 'SC', '43': 'RS',
  '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF',
};

export function normalizeNfeKey(raw: unknown): string {
  return String(raw ?? '').replace(/[\s.\-]/g, '').toUpperCase();
}

/** Modulo 11 com pesos 2..9 (da direita para a esquerda) sobre as 43 primeiras posicoes numericas. */
export function computeNfeKeyDvNumeric(first43: string): string {
  let weight = 2, sum = 0;
  for (let i = first43.length - 1; i >= 0; i--) {
    sum += Number(first43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return String(rest < 2 ? 0 : 11 - rest);
}

export function readNfeAccessKey(raw: unknown): NfeKeyReading {
  const key = normalizeNfeKey(raw);
  const errors: NfeKeyIssue[] = [];
  const fail = (code: string, message: string) => { errors.push({ code, message }); };

  if (key.length !== 44) {
    fail('CHAVE_TAMANHO', `A chave deve ter 44 posicoes; recebi ${key.length}.`);
    return { structurallyValid: false, parts: null, errors, dv: null, dvExpected: null };
  }
  if (!/^[0-9A-Z]{44}$/.test(key)) {
    fail('CHAVE_CARACTERES', 'A chave so pode ter digitos e letras maiusculas A-Z.');
    return { structurallyValid: false, parts: null, errors, dv: null, dvExpected: null };
  }

  const ufCode = key.slice(0, 2);
  const yearMonth = key.slice(2, 6);
  const issuerDocument = key.slice(6, 20);
  const model = key.slice(20, 22);
  const seriesTxt = key.slice(22, 25);
  const numberTxt = key.slice(25, 34);
  const emissionType = key.slice(34, 35);
  const randomCode = key.slice(35, 43);
  const dv = key.slice(43, 44);

  // Letras so sao aceitas no emitente (B-V4-05).
  const rest = key.slice(0, 6) + key.slice(20);
  if (/[A-Z]/.test(rest)) fail('CHAVE_LETRA_FORA_DO_EMITENTE', 'Letras so sao aceitas nas posicoes do emitente (CNPJ alfanumerico).');
  if (!NFE_KEY_UF_CODES[ufCode]) fail('CHAVE_UF_INEXISTENTE', `O codigo de UF "${ufCode}" nao existe.`);
  const month = Number(yearMonth.slice(2));
  if (!/^\d{4}$/.test(yearMonth) || month < 1 || month > 12) fail('CHAVE_MES_INVALIDO', `O mes "${yearMonth.slice(2)}" da chave deve ficar entre 01 e 12.`);
  if (model !== '55') fail('CHAVE_MODELO_NAO_55', `O modelo da chave e "${model}"; esperado 55 (NF-e).`);
  if (!/^\d{3}$/.test(seriesTxt)) fail('CHAVE_SERIE_INVALIDA', 'A serie da chave deve ter 3 digitos.');
  if (!/^\d{9}$/.test(numberTxt) || Number(numberTxt) < 1) fail('CHAVE_NUMERO_INVALIDO', 'O numero da nota na chave deve ter 9 digitos e ser maior que zero.');
  if (!/^[1-9]$/.test(emissionType)) fail('CHAVE_TIPO_EMISSAO_INVALIDO', `O tipo de emissao "${emissionType}" nao e valido (1 a 9).`);
  if (!/^\d{8}$/.test(randomCode)) fail('CHAVE_CNF_INVALIDO', 'O codigo numerico (cNF) deve ter 8 digitos.');

  const alphanumeric = /[A-Z]/.test(key);
  let dvStatus: NfeKeyDvStatus | null = null;
  let expected: string | null = null;
  if (alphanumeric) {
    dvStatus = 'NAO_VERIFICADO_ALFANUMERICO';
  } else {
    expected = computeNfeKeyDvNumeric(key.slice(0, 43));
    dvStatus = expected === dv ? 'OK' : 'INVALIDO';
    if (dvStatus === 'INVALIDO') fail('CHAVE_DV_INVALIDO', `O digito verificador da chave esta errado (esperado ${expected}, veio ${dv}).`);
  }

  const parts: NfeKeyParts = {
    ufCode, yearMonth, issuerDocument, model,
    series: Number(seriesTxt), number: Number(numberTxt),
    emissionType, randomCode, dv,
  };
  return { structurallyValid: errors.length === 0, parts, errors, dv: dvStatus, dvExpected: expected };
}
