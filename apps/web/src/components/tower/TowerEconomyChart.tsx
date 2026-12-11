import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3 } from 'lucide-react';
import type { TowerSeriesPoint } from '../../lib/apiClient';
import { formatCents, formatCompactCents } from '../garage/format';
import { TowerEmptyState } from './TowerPrimitives';

/**
 * Economia auditada por mês (série real do servidor, T2). Padrão da garagem:
 * o gráfico é desenhado na largura real da caixa (texto no tamanho natural), cada mês tem largura mínima,
 * se não couberem ele ROLA na horizontal (abrindo no fim) em vez de encolher, e o eixo Y fica fixo à esquerda.
 */

const MIN_GROUP_W = 56; // largura mínima de um mês no gráfico
const AXIS_W = 64; // coluna fixa do eixo Y
const HEIGHT = 156;
const PAD_TOP = 18;
const PAD_BOTTOM = 26;
const HEADROOM = 1.12; // folga acima do maior valor, só para a linha não encostar no topo

function buildSmoothSvgPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

interface TowerEconomyChartProps {
  itens: TowerSeriesPoint[];
}

export function TowerEconomyChart({ itens }: TowerEconomyChartProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [boxW, setBoxW] = useState(0);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [showNicExposure, setShowNicExposure] = useState(true);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && Math.abs(w - boxW) > 1) setBoxW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [boxW, itens]);

  const spec = useMemo(() => {
    const n = itens.length;
    if (n === 0) return null;
    const rows = itens.map((m) => ({
      ...m,
      totalCents: m.economiaSneCents + m.economiaNicCents,
    }));
    const maxVal = rows.reduce((acc, m) => Math.max(acc, m.totalCents, m.exposicaoNicCents), 0);
    const hasScale = maxVal > 0;
    const hasAnything = hasScale || rows.some((m) => m.exposicaoNicSemDado > 0);
    const topMax = hasScale ? maxVal * HEADROOM : 1;
    const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
    const width = Math.max(Math.round(boxW), n * MIN_GROUP_W);
    const groupW = width / n;
    const getX = (i: number) => groupW * i + groupW / 2;
    const getY = (v: number) => PAD_TOP + plotH - (v / topMax) * plotH;
    const baselineY = PAD_TOP + plotH;
    const totalPts = rows.map((m, i) => ({ x: getX(i), y: getY(m.totalCents) }));
    const sneLine = rows.map((m, i) => ({ x: getX(i), y: getY(m.economiaSneCents) }));
    const expPts = rows.map((m, i) => ({ x: getX(i), y: getY(m.exposicaoNicCents) }));
    return { rows, hasScale, hasAnything, topMax, plotH, width, groupW, getY, baselineY, totalPts, sneLine, expPts };
  }, [itens, boxW]);

  // Rolando, o gráfico abre mostrando os meses mais recentes (à direita).
  useEffect(() => {
    const el = boxRef.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth;
  }, [spec?.width]);

  if (!spec) {
    return (
      <TowerEmptyState
        darkSurface
        compact
        icon={<BarChart3 className="w-6 h-6" aria-hidden="true" />}
        title="Sem meses no período"
        description="O servidor não devolveu nenhum mês para este período."
      />
    );
  }

  if (!spec.hasAnything) {
    return (
      <TowerEmptyState
        darkSurface
        compact
        icon={<BarChart3 className="w-6 h-6" aria-hidden="true" />}
        title="Nenhuma economia auditada nem exposição NIC no período"
        description="Os meses aparecem aqui quando houver aceite do condutor dentro do prazo ou multas abertas com cabimento confirmado. Nenhum valor é estimado."
      />
    );
  }

  const idx = activeIdx ?? spec.rows.length - 1;
  const selected = spec.rows[idx] ?? spec.rows[spec.rows.length - 1];
  const selectedPt = spec.totalPts[idx] ?? spec.totalPts[spec.totalPts.length - 1];
  const scrolls = spec.width > boxW + 1;

  const totalLine = buildSmoothSvgPath(spec.totalPts);
  const sneLine = buildSmoothSvgPath(spec.sneLine);
  const exposureLine = buildSmoothSvgPath(spec.expPts);
  const canDrawLines = spec.rows.length > 1;
  const first = spec.totalPts[0];
  const last = spec.totalPts[spec.totalPts.length - 1];
  const totalArea = `${totalLine} L ${last.x.toFixed(1)} ${spec.baselineY} L ${first.x.toFixed(1)} ${spec.baselineY} Z`;
  const ticks = spec.hasScale ? [0.5, 1] : [];
  const summary = spec.rows
    .map(
      (m) =>
        `${m.rotulo}: economia ${formatCents(m.totalCents)}, exposição NIC ${formatCents(m.exposicaoNicCents)}`,
    )
    .join('; ');

  return (
    <div className="flex flex-col gap-3 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span className="font-data font-bold text-[#68ACBF]">{selected.rotulo}</span>
          <span className="text-[#9CB9C1]">
            Auditado{' '}
            <strong className="font-data text-[#FDFEFF]">{formatCents(selected.totalCents)}</strong>
          </span>
          <span className="text-[#78959D]" aria-hidden="true">·</span>
          <span className="text-[#9CB9C1]">
            SNE resgatado{' '}
            <strong className="font-data text-[#68ACBF]">{formatCents(selected.economiaSneCents)}</strong>
          </span>
          <span className="text-[#78959D]" aria-hidden="true">·</span>
          <span className="text-[#9CB9C1]">
            NIC evitada{' '}
            <strong className="font-data text-[#10B981]">{formatCents(selected.economiaNicCents)}</strong>
          </span>
          {selected.exposicaoNicSemDado > 0 && (
            <span className="font-data text-[11px] text-[#F59E0B]">
              {selected.exposicaoNicSemDado} multa(s) sem dado de cabimento fora da exposição
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowNicExposure((prev) => !prev)}
          className={`px-2 py-0.5 rounded-md font-data text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
            showNicExposure
              ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35'
              : 'bg-[#033744]/50 text-[#78959D] border-[#9CB9C1]/20 hover:text-[#FDFEFF]'
          }`}
        >
          Exposição NIC: {showNicExposure ? 'Visível' : 'Oculta'}
        </button>
      </div>

      <div className="flex min-w-0">
        {/* Eixo Y fixo: não rola junto com os meses */}
        <svg
          width={AXIS_W}
          height={HEIGHT}
          viewBox={`0 0 ${AXIS_W} ${HEIGHT}`}
          className="shrink-0 select-none"
          aria-hidden="true"
        >
          {ticks.map((ratio) => (
            <text
              key={ratio}
              x={AXIS_W - 8}
              y={spec.getY(spec.topMax * ratio) + 3}
              textAnchor="end"
              fill="#78959D"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatCompactCents(Math.round(spec.topMax * ratio))}
            </text>
          ))}
          <text
            x={AXIS_W - 8}
            y={spec.baselineY + 3}
            textAnchor="end"
            fill="#9CB9C1"
            fontSize="9.5"
            fontFamily="JetBrains Mono, monospace"
          >
            R$ 0
          </text>
        </svg>

        <div
          ref={boxRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain"
          tabIndex={scrolls ? 0 : -1}
          aria-label={scrolls ? 'Gráfico de economia por mês: role para o lado para ver os meses anteriores' : undefined}
        >
          <svg
            viewBox={`0 0 ${spec.width} ${HEIGHT}`}
            width={spec.width}
            height={HEIGHT}
            role="img"
            aria-label={`Economia auditada e exposição NIC por mês: ${summary}`}
            className="block select-none max-w-none"
          >
            <defs>
              <linearGradient id="tower-eco-total-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                <stop offset="65%" stopColor="#047C94" stopOpacity="0.08" />
                <stop offset="100%" stopColor="#047C94" stopOpacity="0" />
              </linearGradient>
            </defs>

            {ticks.map((ratio) => {
              const y = spec.getY(spec.topMax * ratio);
              return (
                <line
                  key={ratio}
                  x1={0}
                  y1={y}
                  x2={spec.width}
                  y2={y}
                  stroke="rgba(156, 185, 193, 0.12)"
                  strokeDasharray="3 4"
                />
              );
            })}
            <line x1={0} y1={spec.baselineY} x2={spec.width} y2={spec.baselineY} stroke="rgba(156, 185, 193, 0.22)" />

            {canDrawLines && (
              <motion.path
                d={totalArea}
                fill="url(#tower-eco-total-grad)"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.55 }}
              />
            )}

            <line
              x1={selectedPt.x}
              y1={PAD_TOP}
              x2={selectedPt.x}
              y2={spec.baselineY}
              stroke="rgba(104, 172, 191, 0.45)"
              strokeWidth="1"
              strokeDasharray="2 3"
            />

            {canDrawLines && (
              <>
                <path d={sneLine} fill="none" stroke="#68ACBF" strokeWidth="1.6" strokeOpacity="0.85" />
                <path
                  d={totalLine}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  style={{ filter: 'drop-shadow(0 0 8px rgba(16, 185, 129, 0.4))' }}
                />
                {showNicExposure && (
                  <path
                    d={exposureLine}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="1.6"
                    strokeDasharray="4 4"
                    strokeOpacity="0.9"
                  />
                )}
              </>
            )}

            {spec.rows.map((m, i) => {
              const pt = spec.totalPts[i];
              const expPt = spec.expPts[i];
              const isSelected = i === idx;
              return (
                <g
                  key={m.mes}
                  onMouseEnter={() => setActiveIdx(i)}
                  onClick={() => setActiveIdx(i)}
                  className="cursor-pointer"
                >
                  <rect
                    x={spec.groupW * i}
                    y={PAD_TOP}
                    width={spec.groupW}
                    height={spec.plotH + PAD_BOTTOM}
                    fill="transparent"
                  />
                  {isSelected && <circle cx={pt.x} cy={pt.y} r="8" fill="#10B981" fillOpacity="0.2" />}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 4 : 2.6}
                    fill={isSelected ? '#FDFEFF' : '#10B981'}
                    stroke="#10B981"
                    strokeWidth={isSelected ? 2 : 1}
                  />
                  {showNicExposure && (
                    <circle
                      cx={expPt.x}
                      cy={expPt.y}
                      r={isSelected ? 3.2 : 2}
                      fill="#F59E0B"
                      stroke="#0C1114"
                      strokeWidth="1"
                    />
                  )}
                  <text
                    x={pt.x}
                    y={HEIGHT - 6}
                    textAnchor="middle"
                    className="font-data"
                    fontSize="10.5"
                    fontWeight={isSelected ? '700' : '500'}
                    fill={isSelected ? '#FDFEFF' : '#78959D'}
                  >
                    {m.rotulo}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#78959D]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#10B981]" aria-hidden="true" />
            Economia total auditada
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#68ACBF]" aria-hidden="true" />
            Parcela SNE
          </span>
          {showNicExposure && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#F59E0B]" aria-hidden="true" />
              Exposição NIC no mês
            </span>
          )}
        </div>
        <span className="font-data text-[10px] text-[#9CB9C1]">
          {scrolls ? 'Role para o lado para ver os outros meses' : 'Passe o cursor nos meses para auditar'}
        </span>
      </div>
    </div>
  );
}
