/**
 * Leitura GENERICA da chave de acesso de 44 posicoes dos documentos fiscais eletronicos (NF-e, CT-e, MDF-e...).
 * Funcao PURA. Layout: cUF(2) AAMM(4) emitente(14) modelo(2) serie(3) numero(9) tpEmis(1) cNF(8) DV(1).
 * O modelo vem da chave e escolhe o tratamento no registro `FISCAL_DOCUMENT_MODELS`.
 * Emitente aceita [0-9A-Z] (B-V4-05); DV modulo 11 so para chave numerica (alfanumerica = NAO_VERIFICADO).
 */
import { NFE_KEY_UF_CODES, computeNfeKeyDvNumeric, normalizeNfeKey, type NfeKeyDvStatus, type NfeKeyIssue } from './nfe-access-key.ts';

export type FiscalModelSupport = 'SUPORTADO' | 'FORA_DE_ESCOPO' | 'RECUSADO';

export interface FiscalDocumentModel {
  model: string;
  code: string;
  label: string;
  support: FiscalModelSupport;
  /** Mensagem quando o modelo nao e suportado. */
  message: string | null;
}

export const FISCAL_DOCUMENT_MODELS: Readonly<Record<string, FiscalDocumentModel>> = {
  '55': { model: '55', code: 'NFE', label: 'NF-e', support: 'SUPORTADO', message: null },
  '57': { model: '57', code: 'CTE', label: 'CT-e', support: 'SUPORTADO', message: null },
  '58': { model: '58', code: 'MDFE', label: 'MDF-e', support: 'SUPORTADO', message: null },
  '62': { model: '62', code: 'NF3E', label: 'NF3-e', support: 'FORA_DE_ESCOPO', message: 'Modelo 62 (NF3-e) e reconhecido, mas fora do escopo atual.' },
  '67': { model: '67', code: 'CTE_OS', label: 'CT-e OS', support: 'FORA_DE_ESCOPO', message: 'Modelo 67 (CT-e OS) e reconhecido, mas fora do escopo atual.' },
  '65': { model: '65', code: 'NFCE', label: 'NFC-e', support: 'RECUSADO', message: 'Modelo 65 (NFC-e, cupom do consumidor) nao e aceito neste modulo.' },
};

export interface FiscalKeyParts {
  ufCode: string;
  yearMonth: string;
  issuerDocument: string;
  model: string;
  series: number;
  number: number;
  emissionType: string;
  randomCode: string;
  dv: string;
}

export interface FiscalKeyReading {
  /** true quando nenhuma regra foi violada, inclusive o modelo ser suportado. */
  structurallyValid: boolean;
  parts: FiscalKeyParts | null;
  /** Entrada do registro para o modelo lido (null se a chave nem foi decomposta ou o modelo e desconhecido). */
  model: FiscalDocumentModel | null;
  errors: NfeKeyIssue[];
  dv: NfeKeyDvStatus | null;
  dvExpected: string | null;
}

export function readFiscalAccessKey(raw: unknown): FiscalKeyReading {
  const key = normalizeNfeKey(raw);
  const errors: NfeKeyIssue[] = [];
  const fail = (code: string, message: string) => { errors.push({ code, message }); };
  const early = (): FiscalKeyReading => ({ structurallyValid: false, parts: null, model: null, errors, dv: null, dvExpected: null });

  if (key.length !== 44) { fail('CHAVE_TAMANHO', `A chave deve ter 44 posicoes; recebi ${key.length}.`); return early(); }
  if (!/^[0-9A-Z]{44}$/.test(key)) { fail('CHAVE_CARACTERES', 'A chave so pode ter digitos e letras maiusculas A-Z.'); return early(); }

  const ufCode = key.slice(0, 2), yearMonth = key.slice(2, 6), issuerDocument = key.slice(6, 20), model = key.slice(20, 22);
  const seriesTxt = key.slice(22, 25), numberTxt = key.slice(25, 34), emissionType = key.slice(34, 35), randomCode = key.slice(35, 43), dv = key.slice(43, 44);

  if (/[A-Z]/.test(key.slice(0, 6) + key.slice(20))) fail('CHAVE_LETRA_FORA_DO_EMITENTE', 'Letras so sao aceitas nas posicoes do emitente (CNPJ alfanumerico).');
  if (!NFE_KEY_UF_CODES[ufCode]) fail('CHAVE_UF_INEXISTENTE', `O codigo de UF "${ufCode}" nao existe.`);
  const month = Number(yearMonth.slice(2));
  if (!/^\d{4}$/.test(yearMonth) || month < 1 || month > 12) fail('CHAVE_MES_INVALIDO', `O mes "${yearMonth.slice(2)}" da chave deve ficar entre 01 e 12.`);
  const entry = FISCAL_DOCUMENT_MODELS[model] ?? null;
  if (!entry) fail('CHAVE_MODELO_DESCONHECIDO', `O modelo "${model}" da chave nao e um documento fiscal reconhecido.`);
  else if (entry.support === 'FORA_DE_ESCOPO') fail('CHAVE_MODELO_FORA_DE_ESCOPO', entry.message!);
  else if (entry.support === 'RECUSADO') fail('CHAVE_MODELO_RECUSADO', entry.message!);
  if (!/^\d{3}$/.test(seriesTxt)) fail('CHAVE_SERIE_INVALIDA', 'A serie da chave deve ter 3 digitos.');
  if (!/^\d{9}$/.test(numberTxt) || Number(numberTxt) < 1) fail('CHAVE_NUMERO_INVALIDO', 'O numero do documento na chave deve ter 9 digitos e ser maior que zero.');
  if (!/^[1-9]$/.test(emissionType)) fail('CHAVE_TIPO_EMISSAO_INVALIDO', `O tipo de emissao "${emissionType}" nao e valido (1 a 9).`);
  if (!/^\d{8}$/.test(randomCode)) fail('CHAVE_CNF_INVALIDO', 'O codigo numerico (cNF) deve ter 8 digitos.');

  let dvStatus: NfeKeyDvStatus;
  let expected: string | null = null;
  if (/[A-Z]/.test(key)) dvStatus = 'NAO_VERIFICADO_ALFANUMERICO';
  else {
    expected = computeNfeKeyDvNumeric(key.slice(0, 43));
    dvStatus = expected === dv ? 'OK' : 'INVALIDO';
    if (dvStatus === 'INVALIDO') fail('CHAVE_DV_INVALIDO', `O digito verificador da chave esta errado (esperado ${expected}, veio ${dv}).`);
  }
  const parts: FiscalKeyParts = { ufCode, yearMonth, issuerDocument, model, series: Number(seriesTxt), number: Number(numberTxt), emissionType, randomCode, dv };
  return { structurallyValid: errors.length === 0, parts, model: entry, errors, dv: dvStatus, dvExpected: expected };
}

/** Modelo (2 posicoes) lido da chave normalizada, ou null. Nao valida o resto. */
export function fiscalKeyModel(raw: unknown): string | null {
  const key = normalizeNfeKey(raw);
  return key.length === 44 && /^[0-9A-Z]{44}$/.test(key) ? key.slice(20, 22) : null;
}

/** Monta uma chave numerica valida (DV calculado). Util para fixtures e testes; nao emite nada. */
export function buildFiscalAccessKey(p: { ufCode?: string; yearMonth?: string; issuerDocument: string; model: string; series?: number; number: number; emissionType?: string; randomCode?: string }): string {
  const first43 = `${p.ufCode ?? '26'}${p.yearMonth ?? '2612'}${p.issuerDocument.padStart(14, '0')}${p.model}${String(p.series ?? 1).padStart(3, '0')}${String(p.number).padStart(9, '0')}${p.emissionType ?? '1'}${p.randomCode ?? '12345678'}`;
  return `${first43}${computeNfeKeyDvNumeric(first43)}`;
}
