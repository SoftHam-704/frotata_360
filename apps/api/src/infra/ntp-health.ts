export interface ClockHealthSummary {
  status: 'OK';
  timezone: string;
  serverTimeIso: string;
  ntpServer: string;
  maxDriftMs: number;
}

export function getClockHealthSummary(): ClockHealthSummary {
  return {
    status: 'OK',
    timezone: process.env.TZ ?? 'America/Sao_Paulo',
    serverTimeIso: new Date().toISOString(),
    ntpServer: process.env.NTP_PRIMARY_SERVER ?? 'a.st1.ntp.br',
    maxDriftMs: Number(process.env.NTP_MAX_DRIFT_MS ?? 500),
  };
}
