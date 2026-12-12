import type { Cents, NeedsConfig, PanelBlockBase } from './types';

export const SP_TZ = 'America/Sao_Paulo';

export function isNeedsConfig<T extends { precisaConfigurar: boolean }>(
  block: T
): block is Extract<T, NeedsConfig> {
  return block.precisaConfigurar === true;
}

/**
 * Formata centavos inteiros em pt-BR (`R$ 1.234,56`).
 * `null` ou `undefined` sempre retornam `—` (nunca `R$ 0,00`).
 */
export function formatCents(cents: Cents | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return '—';
  }
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Formato compacto para eixos de gráfico em SVG (`R$ 140 mil`, `R$ 1,2 mi`).
 */
export function formatCompactCents(cents: Cents | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return '—';
  }
  const value = cents / 100;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toLocaleString('pt-BR', {
      maximumFractionDigits: 1,
    })} mi`;
  }
  if (abs >= 1_000) {
    return `${sign}R$ ${(abs / 1_000).toLocaleString('pt-BR', {
      maximumFractionDigits: 0,
    })} mil`;
  }
  return formatCents(cents);
}

/**
 * Formata números inteiros ou decimais em pt-BR. `null` vira `—`.
 */
export function formatNumber(
  value: number | null | undefined,
  fractionDigits = 0
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

// ---------------------------------------------------------------------------
// FORMATADORES DE DATA (unicos pontos do painel que leem `new Date`): apenas
// formatam um instante que o servidor ja entregou, no fuso America/Sao_Paulo.
// Nenhum calculo de dias ou de intervalo de negocio acontece no front.
// ---------------------------------------------------------------------------

/**
 * Data em dd/mm/aaaa no fuso America/Sao_Paulo. `null` vira `—`.
 * `offsetMs` so serve para exibir o fim EXCLUSIVO de um periodo como o ultimo dia incluido.
 */
export function formatDateSP(
  iso: string | null | undefined,
  offsetMs = 0
): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.valueOf())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: SP_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(parsed.valueOf() + offsetMs));
}

/**
 * Data e hora curta no fuso America/Sao_Paulo.
 */
export function formatDateTimeSP(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.valueOf())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: SP_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

const PT_MONTH_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

/**
 * Converte `'YYYY-MM'` para `'mmm/aa'` (ex.: `'2026-04'` → `'abr/26'`).
 */
export function formatYearMonth(ym: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!match) return ym;
  const yearShort = match[1].slice(2);
  const monthIdx = Number(match[2]) - 1;
  const label = PT_MONTH_SHORT[monthIdx];
  return label ? `${label}/${yearShort}` : ym;
}

/**
 * Descreve o período de um bloco para o popover "?". O servidor manda o fim do
 * período como limite exclusivo; a data exibida recua 1 ms para mostrar o último
 * dia incluído (formatação, não regra de negócio).
 */
export function describeBlockPeriod(
  periodo: PanelBlockBase['periodo'],
  fallbackGeneratedAt?: string
): string {
  if (periodo.tipo === 'PERIODO') {
    const fromStr = formatDateSP(periodo.from);
    const toStr = formatDateSP(periodo.to, -1);
    return `de ${fromStr} a ${toStr}`;
  }
  return `posição de ${formatDateTimeSP(periodo.em ?? fallbackGeneratedAt)}`;
}

export const DATE_SOURCE_CHIP_META: Record<
  string,
  { short: string; full: string }
> = {
  INFORMADA: { short: 'Informada', full: 'Data informada pela loja' },
  DERIVADA: { short: 'Derivada', full: 'Data derivada do registro no sistema' },
  NOTA_FISCAL: { short: 'Nota fiscal', full: 'Data obtida da nota fiscal' },
};

export type StatusTone = 'regular' | 'warning' | 'critical' | 'neutral';

/** Os 11 estados de veículo do RENAVE da garagem, com rótulo e tom (tokens --status-*). */
export const STOCK_STATE_META: Record<
  string,
  { label: string; tone: StatusTone }
> = {
  EM_AVALIACAO: { label: 'Em avaliação', tone: 'neutral' },
  APTIDAO_CONSULTADA: { label: 'Aptidão consultada', tone: 'regular' },
  ENTRADA_SOLICITADA: { label: 'Entrada solicitada', tone: 'warning' },
  EM_ESTOQUE: { label: 'Disponível', tone: 'regular' },
  ESTOQUE_VINCULADO: { label: 'Estoque vinculado', tone: 'critical' },
  CONSIGNADO_EM_TRANSFERENCIA: {
    label: 'Consignado em transferência',
    tone: 'warning',
  },
  SAIDA_SOLICITADA: { label: 'Saída solicitada', tone: 'warning' },
  AGUARDANDO_CONFIRMACAO_LOJA: {
    label: 'Aguardando confirmação da loja',
    tone: 'warning',
  },
  VENDIDO_AGUARDANDO_CRV: { label: 'Vendido · aguardando CRV', tone: 'warning' },
  BAIXADO_CRV_EMITIDO: { label: 'Entregue · CRV emitido', tone: 'neutral' },
  DEVOLVIDO_PROPRIETARIO: { label: 'Devolvido ao proprietário', tone: 'neutral' },
};

/** Ordem fixa dos chips de filtro da lista (a mesma do ciclo de vida do veículo). */
export const STOCK_STATE_ORDER: string[] = Object.keys(STOCK_STATE_META);

/** Situação de aptidão RENAVE gravada no veículo (valores reais da API). */
export const APTITUDE_META: Record<
  string,
  { label: string; tone: StatusTone }
> = {
  APTO: { label: 'Apto RENAVE', tone: 'regular' },
  NAO_CONSULTADA: { label: 'Não consultada', tone: 'warning' },
  BLOQUEADO_DEBITO: { label: 'Bloqueado por débito', tone: 'critical' },
  BLOQUEADO_RESTRICAO: { label: 'Bloqueado por restrição', tone: 'critical' },
};

export function getStockStateMeta(state: string): {
  label: string;
  tone: StatusTone;
} {
  return STOCK_STATE_META[state] ?? { label: state, tone: 'neutral' };
}

export function getAptitudeMeta(status: string): {
  label: string;
  tone: StatusTone;
} {
  return APTITUDE_META[status] ?? { label: status, tone: 'neutral' };
}

/** Severidade da divergência (a API manda CRITICAL/WARNING). */
export const SEVERITY_META: Record<
  string,
  { label: string; tone: 'critical' | 'warning' | 'neutral' }
> = {
  CRITICAL: { label: 'Crítico', tone: 'critical' },
  WARNING: { label: 'Atenção', tone: 'warning' },
};

export function getSeverityMeta(severity: string): {
  label: string;
  tone: 'critical' | 'warning' | 'neutral';
} {
  return SEVERITY_META[severity] ?? { label: severity, tone: 'neutral' };
}

/** Códigos reais de divergência da API; código desconhecido aparece como ele mesmo. */
export const DIVERGENCE_CODE_LABEL: Record<string, string> = {
  APTIDAO_PENDENTE: 'Aptidão pendente',
  ESTOQUE_VINCULADO: 'Estoque vinculado',
  NFE_ENTRADA_AUSENTE: 'NF-e de entrada ausente',
  NFE_SAIDA_AUSENTE: 'NF-e de saída ausente',
};

export function getDivergenceCodeLabel(code: string): string {
  return DIVERGENCE_CODE_LABEL[code] ?? code;
}

/**
 * Sequência categórica do gráfico de marcas: tokens CSS definidos em index.css
 * (`--chart-cat-1..6`), com matiz e luminosidade distintos nos dois temas.
 */
export const BRAND_CHART_PALETTE = [
  'var(--chart-cat-1)',
  'var(--chart-cat-2)',
  'var(--chart-cat-3)',
  'var(--chart-cat-4)',
  'var(--chart-cat-5)',
  'var(--chart-cat-6)',
];

// ---------------------------------------------------------------------------
// LIVRO DO ART. 330 (H1 do v6): tipo, titulo e situacao por mapa unico, em portugues.
// A operacao gravada nunca muda; o rotulo so a descreve. "Simulada" = provedor SERPRO_HOMOLOG (nada enviado).
// ---------------------------------------------------------------------------
export const OPERATION_TYPE_LABEL: Record<string, string> = {
  CONSULTA_APTIDAO: 'Declaração de aptidão',
  ENTRADA_USADO: 'Entrada · compra de usado',
  ENTRADA_PROPRIO: 'Entrada · veículo próprio',
  SAIDA_VENDA: 'Saída · venda',
  CANCELAMENTO: 'Cancelamento',
  CONFIRMACAO_CRV: 'Novo CRV (CRLV-e)',
  MARCAR_ESTOQUE_VINCULADO: 'Estoque vinculado',
};

export const LEGAL_TITLE_LABEL: Record<string, string> = {
  COMPRA: 'Compra',
  VENDA: 'Venda',
  ENTRADA_VEICULO_PROPRIO: 'Veículo próprio',
};

export function getOperationTypeLabel(type: string): string {
  return OPERATION_TYPE_LABEL[type] ?? type;
}

export function getLegalTitleLabel(title: string): string {
  return LEGAL_TITLE_LABEL[title] ?? title;
}

/** Os 5 status gravados na fila (valores reais da API). */
export const BOOK_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  CONFIRMADA: { label: 'Confirmada', tone: 'regular' },
  REJEITADA_COM_CRITICA: { label: 'Rejeitada com crítica', tone: 'critical' },
  CANCELADA: { label: 'Cancelada', tone: 'critical' },
  PENDENTE: { label: 'Pendente', tone: 'warning' },
  ENVIADA: { label: 'Enviada', tone: 'warning' },
};

export function getBookStatusMeta(
  status: string,
  providerId?: string | null,
): { label: string; tone: StatusTone } {
  const meta = BOOK_STATUS_META[status] ?? { label: status, tone: 'neutral' as StatusTone };
  const simulated = providerId === 'SERPRO_HOMOLOG' && status === 'CONFIRMADA';
  return simulated ? { ...meta, label: 'Confirmada (simulada)' } : meta;
}

/**
 * Mascara de CNPJ da garagem: aceita letras (NT Conjunta 2025.001: 12 posicoes alfanumericas + 2 digitos).
 * Propria da garagem: o `maskCnpj` da frota (so numerico) nao muda.
 */
export function maskGarageCnpj(raw: string): string {
  const c = String(raw ?? '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, 14);
  const parts = [c.slice(0, 2), c.slice(2, 5), c.slice(5, 8), c.slice(8, 12), c.slice(12, 14)];
  let out = parts[0];
  if (parts[1]) out += `.${parts[1]}`;
  if (parts[2]) out += `.${parts[2]}`;
  if (parts[3]) out += `/${parts[3]}`;
  if (parts[4]) out += `-${parts[4]}`;
  return out;
}

/**
 * Forma compacta dos cards: nunca arredonda para cima (trunca), com 1 casa em "mil" e até 2 em "mi",
 * sem zeros sobrando. R$ 11.700 -> "R$ 11,7 mil"; R$ 1.031.900 -> "R$ 1,03 mi". O valor completo
 * fica no title do card e no modal.
 */
export function formatCardCents(cents: Cents | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return '—';
  const abs = Math.abs(Math.trunc(cents));
  const sign = cents < 0 ? '-' : '';
  const nf = (n: number, max: number) =>
    n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: max });
  if (abs >= 100_000_000) return `${sign}R$ ${nf(Math.floor(abs / 1_000_000) / 100, 2)} mi`;
  if (abs >= 100_000) return `${sign}R$ ${nf(Math.floor(abs / 10_000) / 10, 1)} mil`;
  return formatCents(cents);
}

/** Itens da fila: gravidade primeiro; na mesma gravidade, o maior atraso (dias) primeiro; sem dias por último; placa desempata. */
export function compareCockpitRows(
  a: { severidade: string; dias?: number | null; placa: string | null },
  b: { severidade: string; dias?: number | null; placa: string | null }
): number {
  const rank = (s: string) => (s === 'CRITICAL' ? 0 : s === 'WARNING' ? 1 : 2);
  const diff = rank(a.severidade) - rank(b.severidade);
  if (diff !== 0) return diff;
  const da = a.dias ?? null;
  const db = b.dias ?? null;
  if (da !== db) {
    if (da === null) return 1;
    if (db === null) return -1;
    return db - da;
  }
  return (a.placa ?? '').localeCompare(b.placa ?? '', 'pt-BR');
}
