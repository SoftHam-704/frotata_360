export const frotas360Tokens = {
  canvas: {
    obsidianFrame: '#010101',
    obsidianSurface: '#0C1114',
    lightSurface: '#FDFEFF',
    lightCanvas: '#F4F7F8',
  },
  brand: {
    deepPetrol: '#033744',
    cyanTeal: '#047C94',
    pureWhite: '#FDFEFF',
    petrolMid: '#184C59',
    luminousCyan: '#68ACBF',
    // Aliases mantidos para retrocompatibilidade
    navy: '#0C1114',
    blue: '#033744',
    teal: '#047C94',
    slate: '#78959D',
    surface: '#FDFEFF',
  },
  mist: {
    mistTeal: '#74A7AA',
    slateMist: '#78959D',
    softIce: '#9CB9C1',
  },
  gradients: {
    heroAmbient: 'linear-gradient(135deg, #0C1114 0%, #033744 55%, #047C94 100%)',
    petrolTile: 'linear-gradient(180deg, #74A7AA 0%, #184C59 100%)',
    pillGlow: 'linear-gradient(90deg, #033744 0%, #047C94 100%)',
  },
  typography: {
    display: "'Satoshi', 'Inter', system-ui, -apple-system, sans-serif",
    body: "'Satoshi', 'Inter', system-ui, -apple-system, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
    weights: {
      medium: 500,
      bold: 700,
    },
  },
  healthStatus: {
    healthy: '#10B981',     // Dark mode — Indice 80-100: frota regular / economia auditada
    healthyLight: '#0F8A5F',
    attention: '#F59E0B',   // Dark mode — Indice 50-79: prazo SNE <= 7d ou CNH <= 30d
    attentionLight: '#D97706',
    critical: '#EF4444',    // Dark mode — Indice 0-49: NIC, CRLV-e vencido ou bloqueio Art. 30
    criticalLight: '#DC2626',
  },
} as const;
