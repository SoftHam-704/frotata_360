/**
 * Dado pessoal em texto livre e mascaras de CPF (H2 do v6: D-70r, D-66r e achado 10 da auditoria).
 * Funcoes puras: o servidor decide o que sai nas respostas e o que entra em motivos; a tela so reaproveita a mascara.
 */
import { isValidCnpj, isValidCpf } from './value-objects/br-validators.ts';

/** CPF mascarado para quem nao pode ver o numero inteiro: `***.***.789-01`. Texto curto demais volta como veio. */
export function maskCpfPrivacy(cpf: string): string {
  const digits = cpf.replace(/\D/g, '');
  if (digits.length < 11) return cpf;
  return `***.***.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

/**
 * Documento de pessoa para a resposta da API: CPF mascarado; CNPJ e publico e segue inteiro. Quem decide e o NUMERO: 11
 * digitos e CPF mesmo em cadastro antigo marcado como PJ.
 */
export function maskPersonDocument(personType: 'PF' | 'PJ' | string, document: string): string {
  return personType === 'PF' || /^\d{11}$/.test(document.replace(/[.\-/\s]/g, '')) ? maskCpfPrivacy(document) : document;
}

/** Numero de auto de infracao no formato ORGAO-AAAA-NNNNNNN (PRF-2026-8841209, DER-SP-2026-0441092). */
const INFRACTION_NOTICE = /\b[A-Z]{2,}(?:-[A-Z]{2})?-\d{4}-\d{7}\b/gi;

/** Tira os numeros de auto; o "|" no lugar impede que os digitos vizinhos se juntem. */
function withoutInfractionNotices(text: string): string {
  return text.replace(INFRACTION_NOTICE, ' | ');
}

/** CPF ou CNPJ (inclusive alfanumerico) de DV valido no texto, com ou sem pontuacao. */
function containsValidDocument(raw: string): boolean {
  // CNPJ alfanumerico de DV valido, escrito como palavra de 14 caracteres
  for (const word of raw.toUpperCase().match(/[0-9A-Z][0-9A-Z./-]{12,17}[0-9A-Z]/g) ?? []) {
    if (isValidCnpj(word)) return true;
  }
  // CPF/CNPJ de DV valido com QUALQUER separacao (inclusive traco solto): testa cada trecho de grupos vizinhos
  for (const chain of raw.match(/\d+(?:[.\-–—/\s]+\d+)*/g) ?? []) {
    const groups = chain.split(/\D+/);
    for (let i = 0; i < groups.length; i++) {
      let digits = '';
      for (let j = i; j < groups.length && digits.length < 14; j++) {
        digits += groups[j];
        if (isValidCpf(digits) || isValidCnpj(digits)) return true;
      }
    }
  }
  return false;
}

/**
 * Motivo (texto livre) nao pode carregar documento de pessoa: o motivo vai para a trilha de auditoria, que nao se apaga.
 * Recusa 11 ou 14 digitos seguidos (ignorando pontuacao e espaco entre eles) e qualquer sequencia que seja CPF/CNPJ de DV valido.
 * Numero de auto de infracao nao conta na regra dos 11 digitos; o DV e conferido no texto original.
 */
export function reasonContainsPersonalDocument(text: string): boolean {
  const raw = String(text ?? '');
  // 11 ou 14 digitos em sequencia, com pontos, tracos, barras ou espacos entre eles. Traco SOLTO entre espacos separa
  // valores ("85.000 - 80.000 - 75.500") e nao junta os numeros
  for (const part of withoutInfractionNotices(raw).split(/\s+[-–—]\s+/)) {
    if (/\d{11}/.test(part.replace(/(?<=\d)[.\-/\s]+(?=\d)/g, ''))) return true;
  }
  return containsValidDocument(raw);
}

/**
 * Link publico do motorista (decisao da direcao, opcao a): SOMENTE CPF/CNPJ de DV valido. Telefone, RENAVAM, protocolo
 * e numero de auto passam.
 */
export function publicReasonContainsPersonalDocument(text: string): boolean {
  return containsValidDocument(withoutInfractionNotices(String(text ?? '')));
}

export const REASON_WITH_DOCUMENT_MESSAGE =
  'O motivo não pode conter CPF, CNPJ, telefone ou outro número longo. Descreva a situação sem o número.';
export const PUBLIC_REASON_WITH_DOCUMENT_MESSAGE =
  'O motivo não pode conter CPF ou CNPJ. Descreva a situação sem esse número.';

export type ReasonCheck = { ok: true; reason: string } | { ok: false; error: string };

/** Motivo obrigatorio: texto, de `min` a `max` caracteres (apos aparar), sem documento de pessoa. */
export function checkReason(raw: unknown, label: string, min = 10, max = 500): ReasonCheck {
  if (typeof raw !== 'string') return { ok: false, error: `${label}: informe o motivo (de ${min} a ${max} caracteres).` };
  const reason = raw.trim();
  if (reason.length < min) return { ok: false, error: `${label}: o motivo precisa ter pelo menos ${min} caracteres.` };
  if (reason.length > max) return { ok: false, error: `${label}: o motivo pode ter no máximo ${max} caracteres.` };
  if (reasonContainsPersonalDocument(reason)) return { ok: false, error: REASON_WITH_DOCUMENT_MESSAGE };
  return { ok: true, reason };
}

/** Motivo opcional ja informado: so confere o teto e a ausencia de documento (vazio passa). */
export function checkOptionalReason(raw: unknown, label: string, max = 500): ReasonCheck {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) return { ok: true, reason: '' };
  if (typeof raw !== 'string') return { ok: false, error: `${label}: o motivo deve ser um texto.` };
  const reason = raw.trim();
  if (reason.length > max) return { ok: false, error: `${label}: o motivo pode ter no máximo ${max} caracteres.` };
  if (reasonContainsPersonalDocument(reason)) return { ok: false, error: REASON_WITH_DOCUMENT_MESSAGE };
  return { ok: true, reason };
}

/**
 * D-87: percorre a resposta e mascara, nos campos de DOCUMENTO (chave com "document" ou "cpf"), todo valor que seja um CPF
 * (11 digitos). CNPJ (14) e publico e segue inteiro. Devolve copia; nao muda o objeto de entrada.
 */
export function maskCpfDocumentFields<T>(value: T): T {
  const walk = (v: unknown, keyIsDoc: boolean): unknown => {
    if (typeof v === 'string') {
      return keyIsDoc && /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(v.trim()) ? maskCpfPrivacy(v) : v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, keyIsDoc));
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x, /document|cpf/i.test(k))]),
      );
    }
    return v;
  };
  return walk(value, false) as T;
}
