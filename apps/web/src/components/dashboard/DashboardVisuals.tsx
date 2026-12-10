import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { MonthlyEconomyPoint, formatBRL } from '../../data/fleetData';

/* ============================================================================
 * 1. Calibrated 220° Cockpit Arc Gauge — Índice de Saúde da Frota (0–100)
 * ============================================================================ */
export function CockpitArcGauge({
  score,
  subtitle = 'Regular · /100',
}: {
  score: number;
  subtitle?: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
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
    const active = pct * 100 <= clamped;
    return { inner, outer, isMajor, active };
  });

  const accentHex =
    clamped >= 80 ? '#10B981' : clamped >= 60 ? '#F59E0B' : '#EF4444';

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
        <motion.path
          d={progressPath}
          fill="none"
          stroke="url(#softham-cockpit-arc)"
          strokeWidth="7"
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0.4 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: 'drop-shadow(0 0 8px rgba(16, 185, 129, 0.36))' }}
        />

        {/* Active Tip Halo */}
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
      </svg>

      {/* Center Readout */}
      <div className="absolute inset-x-0 bottom-2 flex flex-col items-center leading-none">
        <span className="font-data text-[28px] font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
          {clamped}
        </span>
        <span className="mt-1 font-data text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--status-regular)]">
          {subtitle}
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. Smooth Cubic Bezier Executive Spline Chart (Hero Audited Economy)
 * ============================================================================ */
export interface ExecutiveSplineLabels {
  totalLabel?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  toggleLabel?: string;
  legendTotal?: string;
  legendPrimary?: string;
  legendOverlay?: string;
  hint?: string;
  ariaLabel?: string;
}

interface ExecutiveSplineChartProps {
  data: MonthlyEconomyPoint[];
  periodMultiplier?: number;
  labels?: ExecutiveSplineLabels;
}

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

export function ExecutiveSplineChart({
  data,
  periodMultiplier = 1,
  labels,
}: ExecutiveSplineChartProps) {
  const lbl = {
    totalLabel: labels?.totalLabel ?? 'Auditado',
    primaryLabel: labels?.primaryLabel ?? 'SNE ≤7d',
    secondaryLabel: labels?.secondaryLabel ?? 'NIC evitada',
    toggleLabel: labels?.toggleLabel ?? 'Exposição NIC',
    legendTotal: labels?.legendTotal ?? 'Economia Total Auditada',
    legendPrimary: labels?.legendPrimary ?? 'Parcela SNE ≤7d',
    legendOverlay: labels?.legendOverlay ?? 'Exposição NIC no mês',
    hint: labels?.hint ?? 'Passe o cursor nos meses para auditar',
    ariaLabel: labels?.ariaLabel ?? 'Evolução da economia real auditada nos últimos 6 meses',
  };
  const [activeIdx, setActiveIdx] = useState<number>(data.length - 1);
  const [showNicExposure, setShowNicExposure] = useState<boolean>(true);

  const scaled = useMemo(
    () =>
      data.map((d) => {
        const sneSaved = Math.round(d.sneSaved * periodMultiplier);
        const nicAvoided = Math.round(d.nicAvoided * periodMultiplier);
        const nicExposure = Math.round(d.nicExposure * periodMultiplier);
        return {
          month: d.month,
          sneSaved,
          nicAvoided,
          nicExposure,
          total: sneSaved + nicAvoided,
        };
      }),
    [data, periodMultiplier]
  );

  const width = 540;
  const height = 156;
  const padX = 24;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(1, ...scaled.map((d) => Math.max(d.total, d.nicExposure))) * 1.12;

  const getX = (i: number) =>
    padX + (scaled.length > 1 ? (i / (scaled.length - 1)) * plotW : plotW / 2);
  const getY = (val: number) => padTop + plotH - (val / maxVal) * plotH;

  const totalPoints = scaled.map((d, i) => ({ x: getX(i), y: getY(d.total) }));
  const snePoints = scaled.map((d, i) => ({ x: getX(i), y: getY(d.sneSaved) }));
  const exposurePoints = scaled.map((d, i) => ({ x: getX(i), y: getY(d.nicExposure) }));

  const totalLine = buildSmoothSvgPath(totalPoints);
  const sneLine = buildSmoothSvgPath(snePoints);
  const exposureLine = buildSmoothSvgPath(exposurePoints);

  const baselineY = padTop + plotH;
  const totalArea = `${totalLine} L ${totalPoints[totalPoints.length - 1].x.toFixed(1)} ${baselineY} L ${totalPoints[0].x.toFixed(1)} ${baselineY} Z`;
  const sneArea = `${sneLine} L ${snePoints[snePoints.length - 1].x.toFixed(1)} ${baselineY} L ${snePoints[0].x.toFixed(1)} ${baselineY} Z`;

  const selected = scaled[activeIdx] ?? scaled[scaled.length - 1];
  const selectedPt = totalPoints[activeIdx] ?? totalPoints[totalPoints.length - 1];

  return (
    <div className="flex flex-col gap-3">
      {/* Selected Month Interactive Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-data font-bold text-[#68ACBF]">
            {selected.month}/2026
          </span>
          <span className="text-[#9CB9C1]">
            {lbl.totalLabel}{' '}
            <strong className="font-data text-[#FDFEFF]">{formatBRL(selected.total)}</strong>
          </span>
          <span className="text-[#78959D]" aria-hidden="true">
            ·
          </span>
          <span className="text-[#9CB9C1]">
            {lbl.primaryLabel}{' '}
            <strong className="font-data text-[#68ACBF]">{formatBRL(selected.sneSaved)}</strong>
          </span>
          <span className="text-[#78959D]" aria-hidden="true">
            ·
          </span>
          <span className="text-[#9CB9C1]">
            {lbl.secondaryLabel}{' '}
            <strong className="font-data text-[#10B981]">{formatBRL(selected.nicAvoided)}</strong>
          </span>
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
          {lbl.toggleLabel}: {showNicExposure ? 'Visível' : 'Oculta'}
        </button>
      </div>

      {/* Precision SVG Dual-Layer Area Spline */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[156px] overflow-visible"
          role="img"
          aria-label={lbl.ariaLabel}
        >
          <defs>
            <linearGradient id="softham-hero-total-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
              <stop offset="65%" stopColor="#047C94" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#047C94" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="softham-hero-sne-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#047C94" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#047C94" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Horizontal subtle measurement gridlines */}
          {[0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padTop + plotH * (1 - ratio);
            return (
              <line
                key={ratio}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="rgba(156, 185, 193, 0.12)"
                strokeDasharray="3 4"
              />
            );
          })}
          <line
            x1={padX}
            y1={baselineY}
            x2={width - padX}
            y2={baselineY}
            stroke="rgba(156, 185, 193, 0.22)"
          />

          {/* Area Fills */}
          <motion.path
            d={totalArea}
            fill="url(#softham-hero-total-grad)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.55 }}
          />
          <motion.path
            d={sneArea}
            fill="url(#softham-hero-sne-grad)"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.55, delay: 0.08 }}
          />

          {/* Active Vertical Crosshair */}
          <line
            x1={selectedPt.x}
            y1={padTop}
            x2={selectedPt.x}
            y2={baselineY}
            stroke="rgba(104, 172, 191, 0.45)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Smooth Cubic Curves */}
          <motion.path
            d={sneLine}
            fill="none"
            stroke="#68ACBF"
            strokeWidth="1.6"
            strokeOpacity="0.85"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.path
            d={totalLine}
            fill="none"
            stroke="#10B981"
            strokeWidth="2.4"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            style={{ filter: 'drop-shadow(0 0 8px rgba(16, 185, 129, 0.4))' }}
          />

          {showNicExposure && (
            <motion.path
              d={exposureLine}
              fill="none"
              stroke="#F59E0B"
              strokeWidth="1.6"
              strokeDasharray="4 4"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 0.9 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            />
          )}

          {/* Interactive Hit Zones + Nodes + X-Axis Labels */}
          {scaled.map((point, idx) => {
            const pt = totalPoints[idx];
            const expPt = exposurePoints[idx];
            const isSelected = idx === activeIdx;
            const slotW = plotW / Math.max(1, scaled.length - 1);

            return (
              <g
                key={point.month}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(idx)}
                className="cursor-pointer"
              >
                {/* Invisible generous hit target */}
                <rect
                  x={pt.x - slotW / 2}
                  y={padTop}
                  width={slotW}
                  height={plotH + padBottom}
                  fill="transparent"
                />

                {/* Active ring */}
                {isSelected && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="8"
                    fill="#10B981"
                    fillOpacity="0.2"
                  />
                )}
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
                  y={height - 6}
                  textAnchor="middle"
                  className="font-data"
                  fontSize="10.5"
                  fontWeight={isSelected ? '700' : '500'}
                  fill={isSelected ? '#FDFEFF' : '#78959D'}
                >
                  {point.month}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#78959D]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#10B981]" aria-hidden="true" />
            {lbl.legendTotal}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#68ACBF]" aria-hidden="true" />
            {lbl.legendPrimary}
          </span>
          {showNicExposure && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-0.5 bg-[#F59E0B]" aria-hidden="true" />
              {lbl.legendOverlay}
            </span>
          )}
        </div>
        <span className="font-data text-[10px] text-[#9CB9C1]">
          {lbl.hint}
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. Interactive Autuador Organ Ring Chart (PRF, DER-SP, DNIT, CET-SP, ARTESP)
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
}: {
  slices: OrganSlice[];
  centerLabel?: string;
  unitSingular?: string;
  unitPlural?: string;
}) {
  const [hoveredOrgan, setHoveredOrgan] = useState<string | null>(null);
  const totalExposure = Math.max(
    1,
    slices.reduce((acc, s) => acc + s.exposure, 0)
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
              const fraction = slice.exposure / totalExposure;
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
            const pct = Math.round((slice.exposure / totalExposure) * 100);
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
                  <span className="font-bold text-[var(--text-primary)]">
                    {formatBRL(slice.exposure)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
