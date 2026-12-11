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

export function isValidCnpj(raw: string): boolean {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum = 0;
  for (const [i, weight] of w1.entries()) sum += Number(digits[i]) * weight;
  let rem = sum % 11;
  const d1 = rem < 2 ? 0 : 11 - rem;
  if (d1 !== Number(digits[12])) return false;

  sum = 0;
  for (const [i, weight] of w2.entries()) sum += Number(digits[i]) * weight;
  rem = sum % 11;
  const d2 = rem < 2 ? 0 : 11 - rem;
  return d2 === Number(digits[13]);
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
