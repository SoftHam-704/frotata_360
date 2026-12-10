import React from 'react';

export interface MonthlySalesPoint {
  mes: string; // 'YYYY-MM' (mes civil de Sao Paulo, calculado pelo servidor)
  unidades: number;
  unidadesComDado: number;
  valorVendaCents: number | null;
  margemBrutaCents: number | null;
}

const MONTH_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** 'YYYY-MM' -> 'mar/26' (so formata o texto do servidor; nenhum calculo de data aqui). */
export function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  const idx = Number(m) - 1;
  return MONTH_ABBR[idx] ? `${MONTH_ABBR[idx]}/${y.slice(2)}` : key;
}

function brl(cents: number | null): string {
  if (cents === null) return '—';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const W = 320;
const H = 140;
const PAD_X = 4;
const PAD_TOP = 8;
const PAD_BOTTOM = 18;

/** Barras por mes (valor de venda e margem bruta). Mes sem venda = marca no eixo, nunca barra de valor inventado. */
export function MonthlySalesChart({ months }: { months: MonthlySalesPoint[] }) {
  const totalUnits = months.reduce((s, m) => s + m.unidades, 0);
  if (!months.length || totalUnits === 0) {
    return (
      <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-muted)]">
        Sem vendas no período.
      </p>
    );
  }
  const values = months.flatMap((m) => [m.valorVendaCents, m.margemBrutaCents]).filter((v): v is number => v !== null);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const span = max - min || 1;
  const plotH = H - PAD_TOP - PAD_BOTTOM;
  const y = (v: number) => PAD_TOP + ((max - v) / span) * plotH;
  const zeroY = y(0);
  const slot = (W - PAD_X * 2) / months.length;
  const barW = Math.max(1, Math.min(14, slot * 0.38));
  const labelEvery = Math.max(1, Math.ceil(months.length / 6));
  const withData = months.filter((m) => m.valorVendaCents !== null);
  const summary =
    `Vendas por mês: ${months.length} mês(es), ${totalUnits} unidade(s) vendida(s). ` +
    months
      .map((m) =>
        m.unidades === 0
          ? `${monthLabel(m.mes)}: sem vendas`
          : `${monthLabel(m.mes)}: ${m.unidades} unidade(s), venda ${brl(m.valorVendaCents)}, margem ${brl(m.margemBrutaCents)}`,
      )
      .join('; ');

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={summary} preserveAspectRatio="xMidYMid meet">
        <line x1={PAD_X} x2={W - PAD_X} y1={zeroY} y2={zeroY} stroke="var(--border-subtle)" strokeWidth="1" />
        {months.map((m, i) => {
          const cx = PAD_X + slot * i + slot / 2;
          const sale = m.valorVendaCents;
          const margin = m.margemBrutaCents;
          return (
            <g key={m.mes}>
              <title>{m.unidades === 0 ? `${monthLabel(m.mes)}: sem vendas` : `${monthLabel(m.mes)}: ${m.unidades} unidade(s)`}</title>
              {sale !== null && (
                <rect x={cx - barW - 0.5} width={barW} y={Math.min(y(sale), zeroY)} height={Math.max(1, Math.abs(zeroY - y(sale)))} fill="#68ACBF" rx="1" />
              )}
              {margin !== null && (
                <rect
                  x={cx + 0.5}
                  width={barW}
                  y={Math.min(y(margin), zeroY)}
                  height={Math.max(1, Math.abs(zeroY - y(margin)))}
                  fill={margin < 0 ? 'var(--status-critical)' : 'var(--status-regular)'}
                  rx="1"
                />
              )}
              {m.unidades === 0 && <circle cx={cx} cy={zeroY} r="1.5" fill="var(--text-muted)" />}
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 4} textAnchor="middle" fontSize="8" fill="var(--text-muted)">
                  {monthLabel(m.mes)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[var(--text-muted)]" aria-hidden="true">
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: '#68ACBF' }} />valor de venda</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm" style={{ background: 'var(--status-regular)' }} />margem bruta</span>
      </div>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-[11px] text-[var(--text-secondary)]">
        {months.map((m) => (
          <li key={m.mes} className="flex items-baseline justify-between gap-2 border-b border-[var(--border-subtle)] pb-1 last:border-b-0">
            <span className="font-data">{monthLabel(m.mes)}</span>
            {m.unidades === 0 ? (
              <span className="text-[var(--text-muted)]">sem vendas</span>
            ) : (
              <span className="font-data tabular-nums text-right">
                {m.unidades} un. · {brl(m.valorVendaCents)} · margem {brl(m.margemBrutaCents)}
              </span>
            )}
          </li>
        ))}
      </ul>
      {withData.length < months.filter((m) => m.unidades > 0).length && (
        <p className="mt-1 text-[10px] text-[var(--text-muted)]">Meses sem valor: vendas sem valor de venda ou custo informado.</p>
      )}
    </div>
  );
}
