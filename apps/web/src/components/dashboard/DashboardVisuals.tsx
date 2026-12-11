import React, { useState } from 'react';
import { motion } from 'motion/react';
import { formatBRL } from '../../data/fleetData';

/* ============================================================================
 * 1. Calibrated 220° Cockpit Arc Gauge — um componente da saúde da frota (0–100 %)
 *    Sem nota única, sem meta e sem faixa de cor: o mostrador só desenha o percentual recebido.
 *    score = null (sem dado) mostra "—" e nenhum arco; nunca vira 0.
 * ============================================================================ */
export function CockpitArcGauge({
  score,
  subtitle = '',
}: {
  score: number | null;
  subtitle?: string;
}) {
  const hasScore = score !== null && Number.isFinite(score);
  const clamped = hasScore ? Math.max(0, Math.min(100, score as number)) : 0;
  const size = 148;
  const cx = size / 2;
  const cy = size / 2 + 6;
  const r = 56;
  const startAngle = -200; // degrees
  const endAngle = 20; // 220° total sweep
  const totalSweep = endAngle - startAngle;

  const polarToCartesian = (angleDeg: number, radius: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const describeArc = (fromDeg: number, toDeg: number, radius: number) => {
    const start = polarToCartesian(fromDeg, radius);
    const end = polarToCartesian(toDeg, radius);
    const largeArc = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const activeEndAngle = startAngle + (clamped / 100) * totalSweep;
  const tipPoint = polarToCartesian(activeEndAngle, r);
  const trackPath = describeArc(startAngle, endAngle, r);
  const progressPath = describeArc(startAngle, activeEndAngle, r);

  // Calibrated tick marks (21 ticks across 220°)
  const ticks = Array.from({ length: 21 }, (_, idx) => {
    const pct = idx / 20;
    const angle = startAngle + pct * totalSweep;
    const isMajor = idx % 5 === 0;
    const inner = polarToCartesian(angle, r - (isMajor ? 11 : 7));
    const outer = polarToCartesian(angle, r - 4);
    const active = hasScore && pct * 100 <= clamped;
    return { inner, outer, isMajor, active };
  });

  const accentHex = '#68ACBF';

  return (
    <div className="relative w-[148px] h-[116px] shrink-0 flex items-center justify-center select-none">
      <svg
        width={size}
        height={116}
        viewBox={`0 0 ${size} 116`}
        className="overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="softham-cockpit-arc" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#047C94" />
            <stop offset="55%" stopColor="#68ACBF" />
            <stop offset="100%" stopColor={accentHex} />
          </linearGradient>
        </defs>

        {/* Calibrated Inner Tick Dial */}
        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.inner.x}
            y1={t.inner.y}
            x2={t.outer.x}
            y2={t.outer.y}
            stroke={t.active ? '#68ACBF' : 'var(--border-subtle)'}
            strokeWidth={t.isMajor ? 1.5 : 1}
            strokeOpacity={t.active ? 0.72 : 0.55}
            strokeLinecap="round"
          />
        ))}

        {/* Background Track */}
        <path
          d={trackPath}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="7"
          strokeLinecap="round"
        />

        {/* Animated Luminous Progress Arc */}
        {hasScore && clamped > 0 && (
        <motion.path
          d={progressPath}
          fill="none"
          stroke="url(#softham-cockpit-arc)"
          strokeWidth="7"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: 'drop-shadow(0 0 8px rgba(104, 172, 191, 0.36))' }}
        />
        )}

        {/* Active Tip Halo */}
        {hasScore && (
        <>
        <motion.circle
          cx={tipPoint.x}
          cy={tipPoint.y}
          r="5"
          fill={accentHex}
          fillOpacity="0.28"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.5, delay: 0.45 }}
        />
        <motion.circle
          cx={tipPoint.x}
          cy={tipPoint.y}
          r="2.8"
          fill="#FDFEFF"
          stroke={accentHex}
          strokeWidth="1.5"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ duration: 0.5, delay: 0.45 }}
        />
        </>
        )}
      </svg>

      {/* Center Readout */}
      <div className="absolute inset-x-0 bottom-2 flex flex-col items-center leading-none">
        <span className="font-data text-[28px] font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
          {hasScore ? clamped.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '—'}
        </span>
        {subtitle && (
          <span className="mt-1 max-w-[110px] text-center font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. Interactive Autuador Organ Ring Chart (PRF, DER-SP, DNIT, CET-SP, ARTESP)
 * ============================================================================ */
export interface OrganSlice {
  organ: string;
  count: number;
  exposure: number;
  color: string;
}

export function OrganDonutChart({
  slices,
  centerLabel = 'Órgãos',
  unitSingular = 'AIT',
  unitPlural = 'AITs',
  basis = 'exposure',
}: {
  slices: OrganSlice[];
  centerLabel?: string;
  unitSingular?: string;
  unitPlural?: string;
  /** exposure = fatia pela exposição em R$; count = pela quantidade (quando não há exposição calculável). */
  basis?: 'exposure' | 'count';
}) {
  const [hoveredOrgan, setHoveredOrgan] = useState<string | null>(null);
  const weightOf = (s: OrganSlice) => (basis === 'count' ? s.count : s.exposure);
  const totalExposure = Math.max(
    1,
    slices.reduce((acc, s) => acc + weightOf(s), 0)
  );
  const totalCount = slices.reduce((acc, s) => acc + s.count, 0);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;

  const activeSlice = slices.find((s) => s.organ === hoveredOrgan) ?? null;

  return (
    <div className="@container w-full min-w-0">
      <div className="flex flex-col @[430px]:flex-row items-center gap-4 min-w-0">
        <div className="relative w-[116px] h-[116px] shrink-0 flex items-center justify-center">
          <svg
            width="116"
            height="116"
            viewBox="0 0 116 116"
            className="-rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="58"
              cy="58"
              r={radius}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth="10"
            />
            {slices.map((slice) => {
              const fraction = weightOf(slice) / totalExposure;
              // fatia sem peso nao e desenhada (nada de risco de enfeite)
              if (fraction <= 0) return null;
              const segLen = Math.max(4, fraction * circumference - 2.5);
              const dashOffset = -runningOffset;
              runningOffset += fraction * circumference;
              const isHovered = hoveredOrgan === slice.organ;

              return (
                <circle
                  key={slice.organ}
                  cx="58"
                  cy="58"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={isHovered ? 12.5 : 10}
                  strokeDasharray={`${segLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  onMouseEnter={() => setHoveredOrgan(slice.organ)}
                  onMouseLeave={() => setHoveredOrgan(null)}
                  className="transition-all duration-150 cursor-pointer"
                  opacity={hoveredOrgan && !isHovered ? 0.35 : 1}
                />
              );
            })}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
            <span className="font-data text-[10px] font-bold uppercase text-[var(--text-muted)]">
              {activeSlice ? activeSlice.organ : centerLabel}
            </span>
            <span className="font-data text-sm font-bold text-[var(--text-primary)] leading-tight mt-0.5">
              {activeSlice ? `${activeSlice.count} ${unitSingular}` : `${totalCount} ${unitPlural}`}
            </span>
          </div>
        </div>

        {/* Interactive Breakdown Legend */}
        <div className="flex-1 w-full min-w-0 flex flex-col gap-1.5">
          {slices.map((slice) => {
            const pct = Math.round((weightOf(slice) / totalExposure) * 100);
            const isHovered = hoveredOrgan === slice.organ;
            return (
              <div
                key={slice.organ}
                onMouseEnter={() => setHoveredOrgan(slice.organ)}
                onMouseLeave={() => setHoveredOrgan(null)}
                className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-2 py-1 rounded-md text-xs transition-colors cursor-default ${
                  isHovered ? 'bg-[var(--bg-surface-elevated)]' : ''
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                    style={{ backgroundColor: slice.color }}
                    aria-hidden="true"
                  />
                  <span className="font-data font-bold text-[var(--text-primary)] truncate">
                    {slice.organ}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                    ({slice.count})
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-data tabular-nums whitespace-nowrap">
                  <span className="text-[11px] text-[var(--text-muted)]">{pct}%</span>
                  {basis === 'exposure' && (
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatBRL(slice.exposure)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
