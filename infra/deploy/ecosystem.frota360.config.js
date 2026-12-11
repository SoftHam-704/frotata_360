// PM2 — SoftHam Frotas 360 (SaveInCloud / Jelastic). Porta 8110 (proxy Nginx: frota360.conf).
// Uso no servidor, dentro de /home/jelastic/ROOT/frota360:
//   pm2 start ecosystem.frota360.config.js && pm2 save
//
// Segredos NAO ficam aqui: o app le o .env do diretorio de trabalho (criado so no servidor).
// Aqui ficam apenas os valores nao secretos de rede e de ambiente.
module.exports = {
  apps: [
    {
      name: 'frota360',
      cwd: '/home/jelastic/ROOT/frota360',
      // O app executa TypeScript direto (Node >= 22.18, sem etapa de build da API).
      // start.mjs (e nao o main.ts): pelo PM2 o main.ts so seria importado e nada escutaria na porta.
      script: 'start.mjs',
      // Se o Node global do servidor for anterior a 22.18, aponte para um Node proprio deste processo
      // (NAO atualize o Node global: ele serve os outros apps). Ex.: '/home/jelastic/node-22.18/bin/node'
      // Node proprio deste processo (o global do servidor e 22.11; o app precisa de 22.18+). Instalado em 11/12/2026,
      // com SHA-256 oficial conferido. Atualizar = baixar outra versao ao lado e trocar so esta linha.
      interpreter: '/home/jelastic/ROOT/frota360-runtime/node-v22.19.0-linux-x64/bin/node',
      node_args: '--experimental-strip-types --no-warnings', // o servidor esta no Node 22.11
      env: {
        NODE_ENV: 'production',
        API_HOST: '0.0.0.0', // o Nginx esta em outro no: nao pode ser 127.0.0.1
        API_PORT: '8110',
        TZ: 'America/Sao_Paulo',
      },
      max_memory_restart: '512M', // o servidor e compartilhado por varios sistemas
      autorestart: true,
      // Reinicio em laco esgota o Pgpool de TODA a frota (ja derrubou 10 sistemas): no maximo 5 tentativas,
      // 10 s entre elas, e so conta como subida estavel depois de 30 s no ar. Parou? 'pm2 stop frota360'.
      max_restarts: 5,
      restart_delay: 10000,
      min_uptime: '30s',
      time: true,
    },
  ],
};
