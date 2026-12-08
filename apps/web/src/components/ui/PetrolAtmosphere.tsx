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
