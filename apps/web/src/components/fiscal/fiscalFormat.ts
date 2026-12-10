import { FiscalApiError, type FiscalDocumentApi } from '../../lib/apiClient';

const SAO_PAULO = 'America/Sao_Paulo';

/** Chave de acesso em grupos de 4 digitos (so apresentacao; o valor enviado e sempre so os 44 caracteres). */
export function groupAccessKey(raw: string): string {
  return cleanAccessKey(raw).replace(/(.{4})(?=.)/g, '$1 ');
}

/** Mantem so letras e numeros, em maiusculas, no maximo 44 caracteres. */
export function cleanAccessKey(raw: string): string {
  return raw.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 44);
}

/** R$ a partir de centavos; sem dado nunca vira zero. */
export function formatCents(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return '—';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Instante ISO -> dia civil de Sao Paulo (dd/mm/aaaa). Sem dado ou invalido = traco. */
export function formatCivilDaySp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: SAO_PAULO,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(t));
}

/** Data pura AAAA-MM-DD -> dd/mm/aaaa, sem converter fuso. */
export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}

/** Hoje (AAAA-MM-DD) no calendario de Sao Paulo: a API valida a vigencia nesse fuso. */
export function todaySaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SAO_PAULO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Vigencia para a tela: regra revogada nunca aparece como "em aberto"; so APROVADA sem fim e aberta. */
export function ruleValidityText(r: {
  status: string;
  validFrom: string | null;
  validTo: string | null;
  revokedAt?: string | null;
}): string {
  if (r.status === 'REVOGADA') {
    const day = formatCivilDaySp(r.revokedAt);
    return day === '—' ? 'Revogada' : `Revogada em ${day}`;
  }
  if (!r.validFrom) return '—';
  const from = formatDateOnly(r.validFrom);
  if (r.validTo) return `${from} a ${formatDateOnly(r.validTo)}`;
  return r.status === 'APROVADA' ? `A partir de ${from} (em aberto)` : `A partir de ${from}, sem data final`;
}

export const MODEL_LABELS: Record<string, string> = {
  '55': 'NF-e (55)',
  '57': 'CT-e (57)',
  '58': 'MDF-e (58)',
};

export function modelLabel(model: string | null | undefined): string {
  if (!model) return '—';
  return MODEL_LABELS[model] ?? `Modelo ${model}`;
}

/** Rotulo honesto: so e "autorizada" quando a API devolve esse status. */
export function documentStatusLabel(doc: Pick<FiscalDocumentApi, 'status' | 'origin'>): string {
  if (doc.status === 'AUTORIZADA') return 'Autorizada (conforme o XML)';
  if (doc.status === 'RECEBIDA_NAO_AUTORIZADA') return 'Recebida, não autorizada';
  if (!doc.status) return doc.origin === 'DIGITADA' ? 'Só a chave, sem XML' : 'Sem situação informada';
  return doc.status;
}

export type FiscalTone = 'regular' | 'warning' | 'critical' | 'neutral';

export function documentStatusTone(doc: Pick<FiscalDocumentApi, 'status'>): FiscalTone {
  if (doc.status === 'AUTORIZADA') return 'regular';
  if (doc.status === 'RECEBIDA_NAO_AUTORIZADA') return 'warning';
  return 'neutral';
}

/** Mensagem em portugues para qualquer falha da API fiscal; 403 e 401 tem texto proprio. */
export function fiscalErrorMessage(err: unknown, fallback = 'Não foi possível concluir a operação fiscal.'): string {
  if (err instanceof FiscalApiError) {
    if (err.status === 403) {
      return 'Acesso negado: seu perfil não tem permissão para esta ação. Peça a um administrador.';
    }
    if (err.status === 401) return 'Sessão expirada. Entre novamente.';
    if (err.status === 413) return 'O envio é maior do que o limite aceito. Envie menos arquivos por vez.';
    if (err.status === 503) return err.message || 'Módulo fiscal indisponível nesta base.';
    return err.message || fallback;
  }
  if (err instanceof TypeError) return 'Sem conexão com o servidor. Tente de novo.';
  return err instanceof Error && err.message ? err.message : fallback;
}

export function errorStatus(err: unknown): number | null {
  return err instanceof FiscalApiError ? err.status : null;
}

/** Perfis que gravam na API fiscal (a API e a autoridade; isto so esconde botoes). */
export function canWriteFiscal(role: string | undefined): boolean {
  const r = (role ?? '').toUpperCase();
  return r === 'ADMIN' || r === 'FLEET_MANAGER';
}

export function isFiscalAdmin(role: string | undefined): boolean {
  return (role ?? '').toUpperCase() === 'ADMIN';
}
