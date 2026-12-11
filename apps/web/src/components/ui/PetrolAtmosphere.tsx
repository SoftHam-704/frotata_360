import React from 'react';
import { motion } from 'motion/react';

interface PetrolAtmosphereProps {
  variant?: 'hero' | 'card' | 'orbit';
  className?: string;
}

/**
 * Architectural atmospheric Petrol silk & orbital dot-matrix accent
 * Inspired by SoftHam Frotas 360 Obsidian + Deep Petrol visual language.
 * Pure compositor transforms, ultra-restrained opacity for dark-mode legibility.
 */
export function PetrolAtmosphere({
  variant = 'hero',
  className = '',
}: PetrolAtmosphereProps) {
  if (variant === 'orbit') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none overflow-hidden ${className}`}
      >
        <svg
          viewBox="0 0 360 180"
          fill="none"
          className="w-full h-full opacity-75"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <radialGradient id="orbitGlow" cx="50%" cy="55%" r="52%">
              <stop offset="0%" stopColor="#68ACBF" stopOpacity="0.28" />
              <stop offset="48%" stopColor="#047C94" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#0C1114" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ringStroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#74A7AA" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#047C94" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#68ACBF" stopOpacity="0.7" />
            </linearGradient>
          </defs>
          <rect width="360" height="180" fill="url(#orbitGlow)" />
          <motion.ellipse
            cx="180"
            cy="96"
            rx="145"
            ry="38"
            stroke="url(#ringStroke)"
            strokeWidth="1"
            strokeDasharray="2 5"
            initial={{ opacity: 0.4 }}
            animate={{ opacity: [0.4, 0.8, 0.4] }}
            transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
            transform="rotate(-11 180 96)"
          />
          <motion.ellipse
            cx="180"
            cy="96"
            rx="116"
            ry="29"
            stroke="#9CB9C1"
            strokeOpacity="0.35"
            strokeWidth="1"
            strokeDasharray="1.5 4"
            initial={{ opacity: 0.3 }}
            animate={{ opacity: [0.3, 0.65, 0.3] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
            transform="rotate(-11 180 96)"
          />
          <circle
            cx="180"
            cy="94"
            r="52"
            stroke="#68ACBF"
            strokeOpacity="0.26"
            strokeWidth="1"
            strokeDasharray="2 4"
          />
          <circle
            cx="180"
            cy="94"
            r="36"
            stroke="#74A7AA"
            strokeOpacity="0.2"
            strokeWidth="1"
            strokeDasharray="1 5"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 800 220"
        fill="none"
        className="w-full h-full"
        preserveAspectRatio="xMaxYMid slice"
      >
        <defs>
          <linearGradient id="silkGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#74A7AA" stopOpacity="0" />
            <stop offset="45%" stopColor="#74A7AA" stopOpacity={variant === 'card' ? '0.26' : '0.22'} />
            <stop offset="78%" stopColor="#047C94" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#033744" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="silkGrad2" x1="15%" y1="100%" x2="95%" y2="0%">
            <stop offset="0%" stopColor="#033744" stopOpacity="0" />
            <stop offset="50%" stopColor="#68ACBF" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#FDFEFF" stopOpacity="0.16" />
          </linearGradient>
          <filter id="silkBlur" x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
        </defs>

        {/* Soft organic petrol mist ribbons */}
        <motion.path
          d="M120 210 C 260 110, 420 175, 590 78 C 675 30, 745 18, 820 42 L 820 220 Z"
          fill="url(#silkGrad1)"
          filter="url(#silkBlur)"
          animate={{ x: [0, -14, 0] }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
        />

        <motion.path
          d="M210 218 C 360 140, 505 135, 665 44 C 728 8, 785 12, 830 24"
          stroke="url(#silkGrad2)"
          strokeWidth="2.5"
          strokeLinecap="round"
          animate={{ opacity: [0.45, 0.85, 0.45] }}
          transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
        />

        <motion.path
          d="M260 224 C 405 152, 545 152, 700 62 C 752 32, 795 28, 832 38"
          stroke="#74A7AA"
          strokeOpacity="0.26"
          strokeWidth="1.2"
          strokeDasharray="3 6"
          animate={{ opacity: [0.25, 0.6, 0.25] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut', delay: 1 }}
        />

        <path
          d="M320 228 C 460 165, 590 170, 735 90 C 778 66, 805 64, 835 72"
          stroke="#68ACBF"
          strokeOpacity="0.18"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

/**
 * Minimal architectural crosshair mark (+) echoing the reference visual system
 */
export function ReticleMark({ className = '' }: { className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      className={`text-[#9CB9C1]/45 shrink-0 ${className}`}
    >
      <path d="M7 1V13M1 7H13" stroke="currentColor" strokeWidth="1.15" />
    </svg>
  );
}

/**
 * Executive clockwise radar sweep backdrop for the Torre de Controle 360° focal dark card.
 * Decorativo (aria-hidden): nao representa veiculo, posicao nem dado. Sem "blips" de proposito: pontos
 * piscando sugeririam rastreamento que o sistema nao faz. Para sob prefers-reduced-motion (index.css).
 */
export function ControlTowerRadar({ className = '' }: { className?: string }) {
  const degreeTicks = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      {/* Square radar stage sized to cover the full diagonal of the card  */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[max(135%,580px)] aspect-square">
        {/* Soft full-card petrol core glow */}
        <div
          className="absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(4, 124, 148, 0.14) 0%, rgba(3, 55, 68, 0.08) 42%, transparent 74%)',
          }}
        />

        {/* Full-bleed clockwise radar sweep reaching all four corners (dark burnt orange) */}
        <div className="absolute inset-0 rounded-full softham-radar-sweep">
          <div
            className="w-full h-full rounded-full"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(154, 52, 18, 0) 0deg, rgba(154, 52, 18, 0) 288deg, rgba(154, 52, 18, 0.1) 330deg, rgba(194, 65, 12, 0.22) 356.5deg, rgba(217, 119, 6, 0.34) 359.4deg, rgba(154, 52, 18, 0) 360deg)',
            }}
          />
          {/* Leading 1.5px dark-orange radar ray from center to full edge */}
          <div
            className="absolute left-1/2 top-0 h-1/2 w-[1.5px] -translate-x-1/2 origin-bottom"
            style={{
              background:
                'linear-gradient(to top, rgba(217, 119, 6, 0.78) 0%, rgba(194, 65, 12, 0.62) 55%, rgba(154, 52, 18, 0.16) 100%)',
            }}
          />
        </div>

        {/* Concentric telemetry rings & axes spanning the full card */}
        <svg
          viewBox="0 0 600 600"
          fill="none"
          className="absolute inset-0 w-full h-full"
        >
          <circle
            cx="300"
            cy="300"
            r="285"
            stroke="#68ACBF"
            strokeOpacity="0.11"
            strokeWidth="1"
          />
          <circle
            cx="300"
            cy="300"
            r="225"
            stroke="#9CB9C1"
            strokeOpacity="0.11"
            strokeWidth="1"
            strokeDasharray="3 6"
          />
          <circle
            cx="300"
            cy="300"
            r="165"
            stroke="#68ACBF"
            strokeOpacity="0.14"
            strokeWidth="1"
          />
          <circle
            cx="300"
            cy="300"
            r="105"
            stroke="#9CB9C1"
            strokeOpacity="0.13"
            strokeWidth="1"
            strokeDasharray="2 5"
          />
          <circle
            cx="300"
            cy="300"
            r="48"
            stroke="#68ACBF"
            strokeOpacity="0.18"
            strokeWidth="1"
          />

          {/* Edge-to-edge orthogonal crosshairs */}
          <line
            x1="300"
            y1="0"
            x2="300"
            y2="600"
            stroke="#9CB9C1"
            strokeOpacity="0.09"
            strokeWidth="1"
          />
          <line
            x1="0"
            y1="300"
            x2="600"
            y2="300"
            stroke="#9CB9C1"
            strokeOpacity="0.09"
            strokeWidth="1"
          />

          {/* Precision degree ticks on mid ring (visible across the card) */}
          {degreeTicks.map((deg) => (
            <line
              key={deg}
              x1="300"
              y1="135"
              x2="300"
              y2={deg % 90 === 0 ? '145' : '141'}
              stroke="#68ACBF"
              strokeOpacity={deg % 90 === 0 ? '0.26' : '0.15'}
              strokeWidth="1"
              transform={`rotate(${deg} 300 300)`}
            />
          ))}

          {/* Center hub aligned with dark-orange radar line */}
          <circle cx="300" cy="300" r="8" fill="#9A3412" fillOpacity="0.28" />
          <circle cx="300" cy="300" r="2.5" fill="#C2410C" fillOpacity="0.9" />
        </svg>
      </div>
    </div>
  );
}
