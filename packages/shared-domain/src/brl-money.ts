/**
 * Moeda brasileira: leitura de texto digitado em reais para CENTAVOS inteiros (H1 do v6, item 4).
 * Funcao pura e unica: a tela e o servidor leem dinheiro por aqui. A conta e feita com texto e inteiros,
 * nunca com Number() sobre o texto bruto ("85.000" viraria 85; "85,00" viraria NaN).
 */

/** Teto: 99.999.999,99 em centavos. */
export const BRL_MAX_CENTS = 9_999_999_999;

export type BrlParseResult =
  | { ok: true; vazio: true; cents: null }
  | { ok: true; vazio: false; cents: number }
  | { ok: false; error: string };

const fail = (error: string): BrlParseResult => ({ ok: false, error });

export function parseBrlToCents(raw: unknown): BrlParseResult {
  if (typeof raw !== 'string') return fail('Informe o valor em reais (texto).');
  // remove "R$" (qualquer caixa) e todo espaco, inclusive o nao separavel
  const text = raw.replace(/r\$/gi, '').replace(/[\s\u00a0\u202f]/g, '');
  if (text === '') return { ok: true, vazio: true, cents: null };
  if (text.includes('-')) return fail('Valor negativo não é aceito.');
  if (/[^0-9.,]/.test(text)) return fail('Use só números, ponto de milhar e vírgula para os centavos.');

  const commaCount = text.split(',').length - 1;
  if (commaCount > 1) return fail('Use uma única vírgula, antes dos centavos.');

  let intPart = text;
  let decText = '';
  if (commaCount === 1) {
    const idx = text.indexOf(',');
    intPart = text.slice(0, idx);
    decText = text.slice(idx + 1);
    if (decText.includes('.')) return fail('Ponto depois da vírgula: use ponto só no milhar (1.234,56).');
    if (decText.length === 0) return fail('Informe os centavos depois da vírgula.');
    if (decText.length > 2) return fail('No máximo 2 casas depois da vírgula.');
    if (intPart === '') return fail('Informe o valor antes da vírgula (ex.: 0,50).');
  }

  let intDigits: string;
  if (/^\d+$/.test(intPart)) {
    intDigits = intPart;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(intPart)) {
    intDigits = intPart.replace(/\./g, '');
  } else {
    return fail('Use vírgula para centavos (ex.: 1.500,50). Ponto só separa milhar (1.500).');
  }

  intDigits = intDigits.replace(/^0+(?=\d)/, '');
  if (intDigits.length > 8) return fail('Valor acima do teto de R$ 99.999.999,99.');
  const decCents = decText === '' ? 0 : Number(decText.padEnd(2, '0'));
  const cents = Number(intDigits) * 100 + decCents;
  if (!Number.isSafeInteger(cents) || cents > BRL_MAX_CENTS) return fail('Valor acima do teto de R$ 99.999.999,99.');
  return { ok: true, vazio: false, cents };
}

/** Centavos inteiros -> texto de campo ("1234,56"), sem usar ponto flutuante. */
export function centsToReaisText(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) return '';
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`;
}

/** Mascara de digitacao: deixa so digitos, ponto e uma virgula (o "R$" e o sinal saem). */
export function maskBrlInput(raw: string): string {
  const kept = String(raw ?? '').replace(/[^0-9.,]/g, '');
  const idx = kept.indexOf(',');
  if (idx === -1) return kept;
  return `${kept.slice(0, idx + 1)}${kept.slice(idx + 1).replace(/,/g, '')}`;
}
