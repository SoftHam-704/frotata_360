import React, { useId } from 'react';

export type EmblemVariant = 'sculpted' | 'wireframe' | 'mono';

interface SoftHamEmblemProps {
  size?: number;
  variant?: EmblemVariant;
  className?: string;
}

/**
 * Frotas 360 — Emblema Oficial (Opção B aprovada)
 * Anel orbital 360° com arcos externos opostos em branco puro (#FDFEFF),
 * fita escultural em azul petróleo/ciano (#033744 / #047C94) e letra "F"
 * geométrica integrada em ciano luminoso (#68ACBF).
 */
export function SoftHamEmblem({
  size = 36,
  variant = 'sculpted',
  className = '',
}: SoftHamEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const cyanRibbonGrad = `f360-cyan-${uid}`;
  const darkRibbonGrad = `f360-dark-${uid}`;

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
        <circle cx="32" cy="32" r="26" stroke="#FDFEFF" strokeWidth="2.2" strokeOpacity="0.9" />
        <circle cx="32" cy="32" r="19" stroke="#68ACBF" strokeWidth="1.8" strokeDasharray="34 14" />
        <path
          d="M24 47V22L29 17H45L41 24H30V30H41L38 36H30V47H24Z"
          stroke="#68ACBF"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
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
          fillRule="evenodd"
          clipRule="evenodd"
          d="M32 5C17.088 5 5 17.088 5 32C5 46.912 17.088 59 32 59C46.912 59 59 46.912 59 32C59 17.088 46.912 5 32 5ZM32 13C21.507 13 13 21.507 13 32C13 42.493 21.507 51 32 51C42.493 51 51 42.493 51 32C51 21.507 42.493 13 32 13Z"
          fill="currentColor"
          fillOpacity="0.88"
        />
        <path d="M23 48V22.5L29 17H45.5L41.5 24.5H30.5V30H41L38 36.5H30.5V48H23Z" fill="currentColor" />
      </svg>
    );
  }

  // Default: Emblema Oficial Frotas 360 (Opção B)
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
        <linearGradient id={cyanRibbonGrad} x1="10" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#033744" />
          <stop offset="48%" stopColor="#047C94" />
          <stop offset="100%" stopColor="#0693B0" />
        </linearGradient>
        <linearGradient id={darkRibbonGrad} x1="8" y1="12" x2="56" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#047C94" />
          <stop offset="100%" stopColor="#033744" />
        </linearGradient>
      </defs>

      {/* Base orbital petrol/cyan ring */}
      <path
        d="M32 5.5C46.636 5.5 58.5 17.364 58.5 32C58.5 46.636 46.636 58.5 32 58.5C17.364 58.5 5.5 46.636 5.5 32C5.5 17.364 17.364 5.5 32 5.5ZM32 14.5C22.335 14.5 14.5 22.335 14.5 32C14.5 41.665 22.335 49.5 32 49.5C41.665 49.5 49.5 41.665 49.5 32C49.5 22.335 41.665 14.5 32 14.5Z"
        fill={`url(#${cyanRibbonGrad})`}
      />

      {/* Deep petrol inner shadow sweep for dimensional ribbon fold */}
      <path
        d="M14.5 32C14.5 22.335 22.335 14.5 32 14.5C36.8 14.5 41.1 16.4 44.3 19.5L49.8 14C45.2 9.4 38.9 6.5 32 6.5C17.9 6.5 6.5 17.9 6.5 32H14.5Z"
        fill={`url(#${darkRibbonGrad})`}
        fillOpacity="0.65"
      />

      {/* Opposing Pure White (#FDFEFF) Outer Crescent Arc — Top-Left */}
      <path
        d="M6.2 35.5C5.2 21.8 15.2 8.8 29.4 5.8C35.2 4.6 41.2 5.9 45.8 9.1C39.2 7.8 31.6 9.3 24.4 13.7C15.8 19.0 9.6 27.2 6.2 35.5Z"
        fill="#FDFEFF"
      />

      {/* Opposing Pure White (#FDFEFF) Outer Crescent Arc — Bottom-Right */}
      <path
        d="M57.8 28.5C58.8 42.2 48.8 55.2 34.6 58.2C28.8 59.4 22.8 58.1 18.2 54.9C24.8 56.2 32.4 54.7 39.6 50.3C48.2 45.0 54.4 36.8 57.8 28.5Z"
        fill="#FDFEFF"
      />

      {/* Stylized Geometric "F" — Vertical Stem seamlessly anchored into lower ribbon */}
      <path d="M23.5 55.5V27.5L30.8 27.5V57.5C28.2 57.2 25.8 56.5 23.5 55.5Z" fill="#047C94" />
      <path d="M23.5 38.5V27.5H30.8V38.5H23.5Z" fill="#033744" fillOpacity="0.45" />

      {/* Stylized Geometric "F" — Upper Slanted Bar (#68ACBF) */}
      <path d="M23.5 27.5L30.2 19.5H47.2L43.2 27.5H23.5Z" fill="#68ACBF" />

      {/* Stylized Geometric "F" — Middle Bar (#68ACBF) */}
      <path d="M23.5 39.2L29.6 32.2H42.4L39.0 39.2H23.5Z" fill="#68ACBF" />
    </svg>
  );
}

/**
 * Clean downloadable standalone SVG string for brand kit export (Opção B — Frotas 360)
 */
export const SOFTHAM_LOGO_SVG_EXPORT = `<svg width="300" height="80" viewBox="0 0 300 80" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="300" height="80" rx="16" fill="#0C1114"/>
  <g transform="translate(14,8)">
    <path d="M32 5.5C46.636 5.5 58.5 17.364 58.5 32C58.5 46.636 46.636 58.5 32 58.5C17.364 58.5 5.5 46.636 5.5 32C5.5 17.364 17.364 5.5 32 5.5ZM32 14.5C22.335 14.5 14.5 22.335 14.5 32C14.5 41.665 22.335 49.5 32 49.5C41.665 49.5 49.5 41.665 49.5 32C49.5 22.335 41.665 14.5 32 14.5Z" fill="#047C94"/>
    <path d="M6.2 35.5C5.2 21.8 15.2 8.8 29.4 5.8C35.2 4.6 41.2 5.9 45.8 9.1C39.2 7.8 31.6 9.3 24.4 13.7C15.8 19.0 9.6 27.2 6.2 35.5Z" fill="#FDFEFF"/>
    <path d="M57.8 28.5C58.8 42.2 48.8 55.2 34.6 58.2C28.8 59.4 22.8 58.1 18.2 54.9C24.8 56.2 32.4 54.7 39.6 50.3C48.2 45.0 54.4 36.8 57.8 28.5Z" fill="#FDFEFF"/>
    <path d="M23.5 55.5V27.5H30.8V57.5C28.2 57.2 25.8 56.5 23.5 55.5Z" fill="#047C94"/>
    <path d="M23.5 27.5L30.2 19.5H47.2L43.2 27.5H23.5Z" fill="#68ACBF"/>
    <path d="M23.5 39.2L29.6 32.2H42.4L39.0 39.2H23.5Z" fill="#68ACBF"/>
  </g>
  <text x="92" y="49" fill="#FDFEFF" font-family="Satoshi, Plus Jakarta Sans, sans-serif" font-weight="700" font-size="28" letter-spacing="-0.6">Frotas <tspan fill="#68ACBF">360</tspan></text>
</svg>`;
