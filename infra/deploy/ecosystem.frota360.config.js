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
      script: 'apps/api/src/main.ts',
      interpreter: 'node',
      env: {
        NODE_ENV: 'production',
        API_HOST: '0.0.0.0', // o Nginx esta em outro no: nao pode ser 127.0.0.1
        API_PORT: '8110',
        TZ: 'America/Sao_Paulo',
      },
      max_memory_restart: '512M', // o servidor e compartilhado por varios sistemas
      autorestart: true,
      time: true,
    },
  ],
};
