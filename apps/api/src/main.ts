import { FrotasStore } from './infra/store.ts';
import { createFrotasServer } from './server.ts';

const PORT = Number(process.env.API_PORT ?? 4000);
const HOST = process.env.API_HOST ?? '127.0.0.1';

export function startFrotasApi() {
  const store = new FrotasStore();
  const server = createFrotasServer(store);

  server.listen(PORT, HOST, () => {
    console.log(`[SoftHam Frotas 360] Servidor no ar em http://${HOST}:${PORT}`);
    console.log(
      `[SoftHam Frotas 360] Hospedagem alvo: ${process.env.HOSTING_PROVIDER ?? 'hostinger-nuvion'} (${process.env.APP_REGION ?? 'br-sp'})`,
    );
    console.log(`[SoftHam Frotas 360] Persistencia local: ${store.getDataFilePath()}`);
    console.log('[SoftHam Frotas 360] Login demo: admin@frotas360.local / Frotas@2026');
  });

  return server;
}

const isDirectExecution =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isDirectExecution) {
  startFrotasApi();
}
