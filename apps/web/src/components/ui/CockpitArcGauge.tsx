import React from 'react';
import { motion } from 'motion/react';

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
