export const frotas360Tokens = {
  brand: {
    navy: '#0F2537',
    blue: '#1E5A8A',
    teal: '#0E7C7B',
    slate: '#475569',
    surface: '#F8FAFC',
  },
  healthStatus: {
    healthy: '#15803D',     // Indice 80-100: frota regular
    attention: '#D97706',   // Indice 50-79: prazo SNE/NIC ou CNH proximo
    critical: '#B91C1C',    // Indice 0-49: CRLV vencido, gravame ou bloqueio Art. 30
  },
} as const;
