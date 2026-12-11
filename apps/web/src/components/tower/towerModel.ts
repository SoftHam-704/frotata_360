/**
 * Torre de Controle (fase T3) — funcoes puras da tela. Nada aqui inventa numero:
 * o servidor (periodReport, T2) calcula; o front so formata, ordena e conta linhas que a API entregou.
 * Sem importar de React nem de arquivos com extensao implicita, para o teste carregar este modulo direto.
 */
import type { InfractionItem } from '../../data/fleetData';
import type { TowerBlockBase, TowerBlockPeriod, TowerHealthComponent, TowerHealthComponents, TowerPeriodKey } from '../../lib/apiClient';

// ---------------------------------------------------------------------------
// Textos juridicos fixos (CTB 257 par. 8o, Lei 14.229/2021; fonte: specs/TF-fontes-juridicas.md)
// ---------------------------------------------------------------------------

/** A multa NIC e 2x a multa original. Cada multa tem a sua NIC, sem fator extra. */
export const NIC_RULE_TEXT = 'multa NIC = 2× a multa original';
/** Onde se mostra a exposicao total (multa + NIC). */
export const NIC_TOTAL_EXPOSURE_TEXT = 'exposição total (multa + NIC) = 3×';

// ---------------------------------------------------------------------------
// Faixas de urgencia: as mesmas de deadlineStatus (packages/shared-domain/src/fine-rules.ts).
// So valem para prazo com fonte (NOTIFICACAO ou INFORMADO); sem fonte nao ha faixa.
// ---------------------------------------------------------------------------

export const URGENCY_BAND_HOURS = [12, 24, 72] as const;
export type UrgencyBand = (typeof URGENCY_BAND_HOURS)[number];
const HOUR_SECONDS = 3600;
const [BAND_CRITICAL_H, BAND_MID_H, BAND_MAX_H] = URGENCY_BAND_HOURS;

export const BAND_CRITICAL_SECONDS = BAND_CRITICAL_H * HOUR_SECONDS;
export const BAND_MAX_SECONDS = BAND_MAX_H * HOUR_SECONDS;

/** Menor faixa que contem o restante; null fora delas. */
export function urgencyBand(remainingSeconds: number | null): UrgencyBand | null {
  if (remainingSeconds === null) return null;
  if (remainingSeconds <= BAND_CRITICAL_H * HOUR_SECONDS) return BAND_CRITICAL_H;
  if (remainingSeconds <= BAND_MID_H * HOUR_SECONDS) return BAND_MID_H;
  if (remainingSeconds <= BAND_MAX_H * HOUR_SECONDS) return BAND_MAX_H;
  return null;
}

// ---------------------------------------------------------------------------
// Periodo
// ---------------------------------------------------------------------------

export const PERIOD_OPTIONS: ReadonlyArray<{ id: TowerPeriodKey }> = [{ id: '30d' }, { id: '90d' }, { id: 'year' }];

/** AAAA-MM-DD (dia civil) -> dd/mm/aaaa, sem passar por Date (nao desloca o dia). */
export function formatCivilDay(day: string | null | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '—';
  return `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
}

const SP_TZ = 'America/Sao_Paulo';

export function formatInstantSP(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.valueOf())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: SP_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function describeTowerPeriod(periodo: TowerBlockPeriod): string {
  if (periodo.tipo === 'janela') {
    return `de ${formatCivilDay(periodo.from)} a ${formatCivilDay(periodo.to)} (dia civil de São Paulo, extremos incluídos)`;
  }
  return `posição de ${formatInstantSP(periodo.em)} (horário de São Paulo)`;
}

/** Rotulo do periodo escolhido; o ano vem do proprio periodo devolvido pela API. */
export function periodLabel(key: TowerPeriodKey, periodo: TowerBlockPeriod): string {
  if (key === '30d') return 'Últimos 30 dias';
  if (key === '90d') return 'Últimos 90 dias';
  const year = (periodo.to ?? periodo.from ?? '').slice(0, 4);
  return year ? `Acumulado ${year}` : 'Acumulado do ano';
}

export function periodButtonLabel(key: TowerPeriodKey, periodo: TowerBlockPeriod): string {
  if (key === 'year') return (periodo.to ?? periodo.from ?? '').slice(0, 4) || 'Ano';
  return key;
}

// ---------------------------------------------------------------------------
// Blocos de transparencia ("?") dos cards que o servidor nao devolve como bloco
// ---------------------------------------------------------------------------

export function localBlock(
  fonte: string,
  formula: string,
  nowIso: string | undefined,
  semDado?: number,
): TowerBlockBase {
  return {
    fonte,
    formula,
    periodo: { tipo: 'instantaneo', em: nowIso },
    semDado: semDado ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Formatadores (null = "—", nunca 0)
// ---------------------------------------------------------------------------

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('pt-BR');
}

export function formatReais(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
}

/** Contagem regressiva legivel (hh mm ss); so para prazo com fonte. */
export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(clamped / HOUR_SECONDS))}h ${pad(Math.floor((clamped % HOUR_SECONDS) / 60))}m ${pad(clamped % 60)}s`;
}

// ---------------------------------------------------------------------------
// Saude da frota (D-46): tres componentes, sem nota unica nem meta
// ---------------------------------------------------------------------------

export const HEALTH_COMPONENTS: ReadonlyArray<{
  key: keyof TowerHealthComponents;
  label: string;
  unit: string;
}> = [
  { key: 'crlvEmDia', label: 'CRLV em dia', unit: 'veículos' },
  { key: 'cnhEmDia', label: 'CNH em dia', unit: 'motoristas' },
  { key: 'indicacoesNoPrazo', label: 'Indicações no prazo', unit: 'multas abertas' },
];

export function describeHealthComponent(c: TowerHealthComponent, unit: string): string {
  if (c.denominator === 0) {
    return c.semDado > 0 ? `sem dado (${c.semDado} ${unit})` : `nenhum item (${unit})`;
  }
  return `${c.numerator} de ${c.denominator} ${unit}`;
}

// ---------------------------------------------------------------------------
// Prazo ao vivo (o contador local so corre sobre prazo de fonte)
// ---------------------------------------------------------------------------

export type LiveDeadlineState = 'DESCONHECIDO' | 'A_CONFIRMAR' | 'VENCIDO' | 'URGENTE' | 'NO_PRAZO';

export interface LiveDeadline {
  state: LiveDeadlineState;
  /** Segundos restantes; so existe em URGENTE e NO_PRAZO. */
  remainingSeconds: number | null;
}

export function isOpenInfraction(item: Pick<InfractionItem, 'status'>): boolean {
  return item.status === 'pending_driver' || item.status === 'link_sent';
}

export function liveDeadline(item: InfractionItem, elapsedSeconds: number): LiveDeadline {
  const d = item.nominationDeadline;
  // Sem o objeto de prazo (servidor antigo) = desconhecido; nunca um prazo padrao.
  if (!d) return { state: 'DESCONHECIDO', remainingSeconds: null };
  if (d.state === 'URGENTE' || d.state === 'NO_PRAZO') {
    const remaining = Math.max(0, item.initialSecondsRemaining - elapsedSeconds);
    if (remaining <= 0) return { state: 'VENCIDO', remainingSeconds: null };
    return { state: remaining <= BAND_MAX_SECONDS ? 'URGENTE' : 'NO_PRAZO', remainingSeconds: remaining };
  }
  return { state: d.state, remainingSeconds: null };
}

export const DEADLINE_STATE_LABEL: Record<LiveDeadlineState, string> = {
  DESCONHECIDO: 'Prazo desconhecido',
  A_CONFIRMAR: 'Prazo a confirmar',
  VENCIDO: 'Vencido',
  URGENTE: 'Urgente',
  NO_PRAZO: 'No prazo',
};

/** Ordem da fila por prazo: vencido, depois prazo de fonte (menor primeiro), a confirmar, desconhecido. */
export function deadlineQueueRank(live: LiveDeadline): number {
  if (live.state === 'VENCIDO') return 0;
  if (live.state === 'URGENTE' || live.state === 'NO_PRAZO') return 1;
  if (live.state === 'A_CONFIRMAR') return 2;
  return 3;
}

/** Motivo pelo qual o envio do link esta bloqueado (a API tambem bloqueia: 409). null = pode enviar. */
export function dispatchBlockReason(item: InfractionItem, live: LiveDeadline): string | null {
  if (item.semCondutor || item.driverId === null) {
    return 'Sem condutor identificado: cadastre ou atribua o condutor antes de enviar o link.';
  }
  if (live.state === 'VENCIDO') return 'Prazo de indicação vencido: o link não pode mais ser enviado.';
  if (live.state === 'A_CONFIRMAR') return 'Prazo a confirmar: confira a data na notificação antes de enviar o link.';
  if (live.state === 'DESCONHECIDO') return 'Prazo desconhecido: informe o prazo da notificação antes de enviar o link.';
  return null;
}

// ---------------------------------------------------------------------------
// NIC / SNE por multa
// ---------------------------------------------------------------------------

export type NicStatus = 'RISCO' | 'NAO_CABE' | 'SEM_DADO';

/** Sem o campo (servidor antigo) = sem dado de cabimento, nunca risco zero. */
export function nicStatusOf(item: InfractionItem): NicStatus {
  return item.nicRiskStatus ?? 'SEM_DADO';
}

export const NIC_STATUS_LABEL: Record<NicStatus, string> = {
  RISCO: 'NIC com risco',
  NAO_CABE: 'Não cabe indicação',
  SEM_DADO: 'Sem dado de cabimento',
};

/** SNE so aparece para multa com elegibilidade confirmada. */
export function sneStatusOf(item: InfractionItem): 'ELEGIVEL' | 'NAO_ELEGIVEL' | 'SEM_DADO' {
  if (item.sneEligible === true) return 'ELEGIVEL';
  if (item.sneEligible === false) return 'NAO_ELEGIVEL';
  return 'SEM_DADO';
}

/** Nome do filial/unidade: o servidor entrega "Sem dado" quando nao ha veiculo. */
export function isSemDado(value: string | null | undefined): boolean {
  return !value || value.trim().toLowerCase() === 'sem dado';
}
