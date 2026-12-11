// Ponto de partida para o PM2 (e qualquer lancador que nao execute o main.ts diretamente).
// O main.ts so liga o servidor quando e o arquivo executado; pelo PM2 ele seria apenas importado
// e nada escutaria na porta (Nginx = 502). Ver DEPLOY-PASSO-A-PASSO.md, item 2a.
import { startFrotasApi } from './apps/api/src/main.ts';

startFrotasApi().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
