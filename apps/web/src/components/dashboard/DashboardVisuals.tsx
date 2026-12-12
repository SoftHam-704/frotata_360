import React, { useState } from 'react';
import { motion } from 'motion/react';
import { formatBRL } from '../../data/fleetData';
import { CockpitArcGauge } from '../ui/CockpitArcGauge';

// O mostrador mora em ui/CockpitArcGauge (compartilhado com o Painel da Garagem); reexportado aqui para a Torre.
export { CockpitArcGauge };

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
