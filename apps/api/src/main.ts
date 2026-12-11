import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FrotasStore } from './infra/store.ts';
import {
  assertNonPrivilegedDbRole,
  createAppPgPoolFromEnv,
  createMasterPgPoolFromEnv,
  type PgPoolLike,
} from './infra/tenant-schema.ts';
import { createFrotasServer, type FrotasServerOptions } from './server.ts';
import { startAlertScheduler } from './infra/alert-engine-pg.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../.env');

if (fs.existsSync(ROOT_ENV_PATH) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(ROOT_ENV_PATH);
}

const PORT = Number(process.env.API_PORT ?? 4000);
const HOST = process.env.API_HOST ?? '127.0.0.1';

export async function startFrotasApi() {
  const store = new FrotasStore();
  let serverOptions: FrotasServerOptions | undefined;
  let appPool: PgPoolLike | undefined;
  let masterPool: PgPoolLike | undefined;

  if (process.env.STORAGE_MODE === 'postgres') {
    appPool = await createAppPgPoolFromEnv();
    masterPool = await createMasterPgPoolFromEnv();

    // Guarda de boot obrigatoria (ADR-006 rev. 3): recusa subir com superuser/bypassrls (webadmin)
    const { rolname } = await assertNonPrivilegedDbRole(appPool);
    await masterPool.query('SELECT 1');

    serverOptions = {
      authPools: {
        masterPool,
        appPool,
        dbRoleName: rolname,
      },
    };
  }

  const server = createFrotasServer(store, serverOptions);

  const shutdown = async () => {
    server.close();
    await Promise.allSettled([appPool?.end?.(), masterPool?.end?.()]);
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  server.listen(PORT, HOST, () => {
    console.log(`[SoftHam Frotas 360] Servidor no ar em http://${HOST}:${PORT}`);
    console.log(
      `[SoftHam Frotas 360] Hospedagem alvo: ${process.env.HOSTING_PROVIDER ?? 'hostinger-nuvion'} (${process.env.APP_REGION ?? 'br-sp'})`,
    );
    if (serverOptions?.authPools) {
      console.log(
        `[SoftHam Frotas 360] Auth Postgres RLS+FORCE ativo (role: ${serverOptions.authPools.dbRoleName}, banco: ${process.env.DB_NAME ?? 'renave'}, schema: frotas)`,
      );
      if (process.env.ALERT_SCHEDULER_ENABLED !== 'false') {
        startAlertScheduler({
          masterPool: serverOptions.authPools.masterPool,
          appPool: serverOptions.authPools.appPool,
        });
        console.log('[SoftHam Frotas 360] Motor de Alertas Automaticos ligado (ciclo 15 min, anti-spam RLS).');
      }
    } else {
      console.log(`[SoftHam Frotas 360] Persistencia local: ${store.getDataFilePath()}`);
    }
  });

  return server;
}

const entryArg = process.argv[1];
const isDirectExecution =
  entryArg !== undefined &&
  entryArg !== '' &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    path.resolve(entryArg).toLowerCase();

if (isDirectExecution) {
  startFrotasApi().catch((err) => {
    console.error('[SoftHam Frotas 360] Falha critica no boot:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
