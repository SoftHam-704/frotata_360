export const WORKER_QUEUES = [
  'efrotas-webhooks',
  'sne-nic-deadlines',
  'cert-expiry-watchdog',
  'renave-sync',
  'fiscal-nfe-sync',
  'audit-worm-export',
] as const;

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('[SoftHam Frotas 360 Worker] Filas registradas:', WORKER_QUEUES.join(', '));
}
