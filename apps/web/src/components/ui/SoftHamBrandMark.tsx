import React, { useId } from 'react';

export type EmblemVariant = 'sculpted' | 'wireframe' | 'mono';

interface SoftHamEmblemProps {
  size?: number;
  variant?: EmblemVariant;
  className?: string;
}

/**
 * SoftHam Frotas 360 — Official Sculpted S-360 Orbital Ribbon Mark
 * Interlocking continuous highway / 360° radar loop forming a stylized "S"
 * inside an unbroken circular orbital ring.
 */
export function SoftHamEmblem({
  size = 36,
  variant = 'sculpted',
  className = '',
}: SoftHamEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const upperGrad = `sh-upper-${uid}`;
  const lowerGrad = `sh-lower-${uid}`;
  const rimGrad = `sh-rim-${uid}`;

  if (variant === 'wireframe') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={rimGrad} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDFEFF" />
            <stop offset="55%" stopColor="#68ACBF" />
            <stop offset="100%" stopColor="#047C94" />
          </linearGradient>
        </defs>
        {/* Outer continuous 360 orbital loop */}
        <path
          d="M44.5 11.5C39.2 7.8 32.3 6.8 25.6 9.1C15.1 12.7 9.5 24.1 13.1 34.6C15.5 41.6 21.8 46.2 28.8 47"
          stroke={`url(#${rimGrad})`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M19.5 52.5C24.8 56.2 31.7 57.2 38.4 54.9C48.9 51.3 54.5 39.9 50.9 29.4C48.5 22.4 42.2 17.8 35.2 17"
          stroke={`url(#${rimGrad})`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Sculptural interlocking S-curve core */}
        <path
          d="M43 19.5C39.5 16.5 33.4 15.8 27.6 18.2C21.2 20.8 18.8 27.2 24.5 30.8C29.4 33.9 37.8 33.4 41.8 37.2C45.8 41 42.9 47.6 35.6 49.4C29.6 50.9 23.4 49.4 20 45.8"
          stroke="#FDFEFF"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        {/* Precision telemetry node */}
        <circle cx="45.5" cy="18.5" r="2.6" fill="#68ACBF" />
      </svg>
    );
  }

  if (variant === 'mono') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M46.2 13.8C40.1 7.6 29.8 6.4 21.8 11.4C13.6 16.5 10.6 26.8 14.8 35.4C17.4 40.7 22.8 44.1 28.7 44.6C25.5 41.5 23.8 37.2 24.4 32.7C25.1 27.5 29.5 23.8 34.9 23.8C39.5 23.8 43.3 25.9 46.2 29.2C49.6 24.4 49.8 17.5 46.2 13.8Z"
          fill="currentColor"
        />
        <path
          d="M17.8 50.2C23.9 56.4 34.2 57.6 42.2 52.6C50.4 47.5 53.4 37.2 49.2 28.6C46.6 23.3 41.2 19.9 35.3 19.4C38.5 22.5 40.2 26.8 39.6 31.3C38.9 36.5 34.5 40.2 29.1 40.2C24.5 40.2 20.7 38.1 17.8 34.8C14.4 39.6 14.2 46.5 17.8 50.2Z"
          fill="currentColor"
          fillOpacity="0.72"
        />
      </svg>
    );
  }

  // Default: Sculpted Dimensional Obsidian-Petrol-PureWhite Ribbon Emblem
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={upperGrad} x1="12" y1="10" x2="50" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDFEFF" />
          <stop offset="48%" stopColor="#9CB9C1" />
          <stop offset="85%" stopColor="#047C94" />
          <stop offset="100%" stopColor="#033744" />
        </linearGradient>
        <linearGradient id={lowerGrad} x1="52" y1="54" x2="14" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#033744" />
          <stop offset="38%" stopColor="#047C94" />
          <stop offset="76%" stopColor="#68ACBF" />
          <stop offset="100%" stopColor="#FDFEFF" />
        </linearGradient>
        <linearGradient id={rimGrad} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDFEFF" stopOpacity="0.65" />
          <stop offset="50%" stopColor="#68ACBF" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#047C94" stopOpacity="0.55" />
        </linearGradient>
      </defs>

      {/* Subtle 360 precision orbital hairline */}
      <circle
        cx="32"
        cy="32"
        r="27.5"
        stroke={`url(#${rimGrad})`}
        strokeWidth="1"
        strokeDasharray="2 3.5"
      />

      {/* Lower interlocking Petrol-to-Cyan ribbon */}
      <path
        d="M17.2 49.4C23.6 56.1 34.4 57.5 42.9 52.3C51.6 47 54.8 36 50.3 26.8C47.5 21.1 41.8 17.5 35.4 17C38.9 20.3 40.7 25 40 29.8C39.2 35.4 34.5 39.4 28.7 39.4C23.8 39.4 19.8 37.2 16.8 33.7C13.3 38.7 13.4 45.4 17.2 49.4Z"
        fill={`url(#${lowerGrad})`}
      />

      {/* Upper interlocking PureWhite-to-Teal ribbon */}
      <path
        d="M46.8 14.6C40.4 7.9 29.6 6.5 21.1 11.7C12.4 17 9.2 28 13.7 37.2C16.5 42.9 22.2 46.5 28.6 47C25.1 43.7 23.3 39 24 34.2C24.8 28.6 29.5 24.6 35.3 24.6C40.2 24.6 44.2 26.8 47.2 30.3C50.7 25.3 50.6 18.6 46.8 14.6Z"
        fill={`url(#${upperGrad})`}
      />

      {/* Crisp center specular separation highlight */}
      <path
        d="M24.2 33.6C25.2 28.2 29.8 24.6 35.3 24.6C39.2 24.6 42.6 26.1 45.2 28.5"
        stroke="#FDFEFF"
        strokeOpacity="0.65"
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Active compliance beacon point on outer orbit */}
      <circle cx="51.2" cy="13.2" r="2.4" fill="#68ACBF" />
      <circle cx="51.2" cy="13.2" r="1.1" fill="#FDFEFF" />
    </svg>
  );
}

/**
 * Clean downloadable standalone SVG string for brand kit export
 */
export const SOFTHAM_LOGO_SVG_EXPORT = `<svg width="320" height="80" viewBox="0 0 320 80" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="320" height="80" rx="16" fill="#0C1114"/>
  <defs>
    <linearGradient id="u" x1="20" y1="16" x2="58" y2="50" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FDFEFF"/>
      <stop offset="48%" stop-color="#9CB9C1"/>
      <stop offset="85%" stop-color="#047C94"/>
      <stop offset="100%" stop-color="#033744"/>
    </linearGradient>
    <linearGradient id="l" x1="60" y1="62" x2="22" y2="30" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#033744"/>
      <stop offset="38%" stop-color="#047C94"/>
      <stop offset="76%" stop-color="#68ACBF"/>
      <stop offset="100%" stop-color="#FDFEFF"/>
    </linearGradient>
  </defs>
  <g transform="translate(14,8)">
    <circle cx="32" cy="32" r="27.5" stroke="#68ACBF" stroke-opacity="0.4" stroke-width="1" stroke-dasharray="2 3.5"/>
    <path d="M17.2 49.4C23.6 56.1 34.4 57.5 42.9 52.3C51.6 47 54.8 36 50.3 26.8C47.5 21.1 41.8 17.5 35.4 17C38.9 20.3 40.7 25 40 29.8C39.2 35.4 34.5 39.4 28.7 39.4C23.8 39.4 19.8 37.2 16.8 33.7C13.3 38.7 13.4 45.4 17.2 49.4Z" fill="url(#l)"/>
    <path d="M46.8 14.6C40.4 7.9 29.6 6.5 21.1 11.7C12.4 17 9.2 28 13.7 37.2C16.5 42.9 22.2 46.5 28.6 47C25.1 43.7 23.3 39 24 34.2C24.8 28.6 29.5 24.6 35.3 24.6C40.2 24.6 44.2 26.8 47.2 30.3C50.7 25.3 50.6 18.6 46.8 14.6Z" fill="url(#u)"/>
    <circle cx="51.2" cy="13.2" r="2.4" fill="#68ACBF"/>
  </g>
  <text x="90" y="39" fill="#FDFEFF" font-family="Satoshi, Plus Jakarta Sans, sans-serif" font-weight="700" font-size="22" letter-spacing="-0.6">SoftHam</text>
  <text x="90" y="57" fill="#68ACBF" font-family="JetBrains Mono, monospace" font-weight="700" font-size="11.5" letter-spacing="2.4">FROTAS 360°</text>
</svg>`;
