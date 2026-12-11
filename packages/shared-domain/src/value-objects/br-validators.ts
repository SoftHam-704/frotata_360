/**
 * Validadores puros brasileiros com digito verificador (CPF, CNPJ, CEP, CNAE).
 * Sem dependencias externas — reutilizado por API e Portal.
 */

export function isValidCpf(raw: string): boolean {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === Number(digits[10]);
}

/** CNPJ alfanumerico (NT Conjunta 2025.001): maiusculas, sem `.`, `/`, `-` e espacos. Nao valida o digito. */
export function normalizeCnpjAlfanumerico(raw: string): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[.\-/\s]/g, '');
}

/**
 * CNPJ numerico ou alfanumerico: 12 posicoes [0-9A-Z] + 2 digitos verificadores numericos.
 * Valor do caractere = codigo ASCII - 48 (0-9 -> 0-9; A-Z -> 17-42); mesmos pesos e modulo 11 do CNPJ numerico.
 */
export function isValidCnpj(raw: string): boolean {
  const cnpj = normalizeCnpjAlfanumerico(raw);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj) || /^(.)\1{13}$/.test(cnpj)) return false;
  const value = (ch: string | undefined) => (ch ?? '0').charCodeAt(0) - 48;

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum = 0;
  for (const [i, weight] of w1.entries()) sum += value(cnpj[i]) * weight;
  let rem = sum % 11;
  const d1 = rem < 2 ? 0 : 11 - rem;
  if (d1 !== Number(cnpj[12])) return false;

  sum = 0;
  for (const [i, weight] of w2.entries()) sum += value(cnpj[i]) * weight;
  rem = sum % 11;
  const d2 = rem < 2 ? 0 : 11 - rem;
  return d2 === Number(cnpj[13]);
}

export function isValidCep(raw: string): boolean {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return /^\d{8}$/.test(digits);
}

export function normalizeCep(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!/^\d{8}$/.test(digits)) {
    throw new Error(`CEP invalido: "${raw}". Esperado 8 digitos numericos.`);
  }
  return digits;
}

export function formatCnaeCode(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length !== 7) return raw.trim();
  return `${digits.slice(0, 4)}-${digits.slice(4, 5)}/${digits.slice(5, 7)}`;
}
