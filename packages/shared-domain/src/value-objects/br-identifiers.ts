const PLATE_REGEX = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
const RENAVAM_REGEX = /^[0-9]{11}$/;
const CNPJ_REGEX = /^[0-9]{14}$/;
const CPF_REGEX = /^[0-9]{11}$/;

export function normalizePlate(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!PLATE_REGEX.test(cleaned)) {
    throw new Error(`Placa invalida: "${raw}". Esperado formato brasileiro ou Mercosul (ex.: ABC1D23).`);
  }
  return cleaned;
}

export function normalizeRenavam(raw: string): string {
  const digits = raw.replace(/\D/g, '').padStart(11, '0');
  if (!RENAVAM_REGEX.test(digits)) {
    throw new Error(`RENAVAM invalido: "${raw}".`);
  }
  return digits;
}

export function normalizeCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!CNPJ_REGEX.test(digits)) {
    throw new Error(`CNPJ invalido: "${raw}".`);
  }
  return digits;
}

export function normalizeCpf(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!CPF_REGEX.test(digits)) {
    throw new Error(`CPF invalido: "${raw}".`);
  }
  return digits;
}
