# Publicar o Frotas 360 (SaveInCloud / Jelastic) — porta 8110

> **Atualizado em 11/12/2026:** o roteiro de publicacao valido e o [DEPLOY-PASSO-A-PASSO.md](../../DEPLOY-PASSO-A-PASSO.md). Onde os dois divergirem, vale ele. Em especial: o PM2 sobe o `start.mjs` (nao o `main.ts`), com limite de reinicios.

Preparado em 2026-12-10. **Nada foi enviado ao servidor**: estes são os arquivos para você enviar.

## 1. Nginx

Arquivo: `frota360.conf` (raiz do projeto), derivado do `odontoon.conf`.

| Item | Valor | Observação |
|---|---|---|
| Upstream | `10.100.53.245:8110` | **Confirme o IP.** Copiei o do OdontoON; se o Frotas 360 rodar em outro nó, troque só o IP |
| Domínio | `frotas360.softham.com.br` | O que consta no D-08 e nos links do motorista |
| Corpo máximo | `30M` | A importação em lote de XML fiscal vai a 25 MB; o resto é limitado a 5 MB pela API |
| Timeout de leitura | `120s` | Cobre o polling de autorização da NF-e (até ~60 s) |
| Certificado | `/var/lib/jelastic/SSL/jelastic.*` | Igual ao OdontoON |

Depois de enviar: `nginx -t` e recarregar. O DNS de `frotas360.softham.com.br` precisa apontar para o gateway.

## 2. O app precisa escutar em 0.0.0.0:8110

Por padrão o app escuta em `127.0.0.1:4000` (`API_HOST` e `API_PORT`). Como o Nginx está em outro nó e fala com `10.100.53.245:8110`, o processo no servidor precisa de:

```
API_HOST=0.0.0.0
API_PORT=8110
NODE_ENV=production
TZ=America/Sao_Paulo
```

Use `infra/deploy/ecosystem.frota360.config.js` (PM2) para fixar isso sem mexer no `.env`.

## 3. Pasta no servidor

`/home/jelastic/ROOT/frota360/` já existe com `backend/` e `dist/` vazias (criadas em 10/12). O PM2 abaixo assume o código em `ROOT/frota360/` (raiz do repositório compilada, com `apps/api/src`, `packages/`, `node_modules/` e `apps/web/dist`).

## 4. Antes de ligar em produção (checklist)

- [ ] Node no servidor **≥ 22.18** (o app executa TypeScript direto, sem `tsc`). Conferir com `node -v`.
- [ ] `.env` de produção **criado no servidor** (nunca no Git), com chaves próprias: `JWT_ACCESS_SECRET`, `VAULT_MASTER_KEY_HEX` e as variáveis do banco. **Sem `webadmin`**: o app recusa subir como superusuário, e o recado do Supervisor pede papéis próprios (D-37).
- [ ] `ACBR_AMBIENTE` e a trava de produção (D-39): o código da emissão ignorará esse valor; mesmo assim deixe `homologacao` no servidor.
- [ ] Banco `renave`: a migration 011 já está aplicada.
- [ ] Build do portal (`node node_modules/vite/bin/vite.js build apps/web --emptyOutDir=false`) enviado junto com `apps/web/dist`.
- [ ] CORS: o código responde `Access-Control-Allow-Origin: *`. Como o front e a API ficam no mesmo host, não é necessário; vale restringir antes de abrir ao público (decisão sua).

## 5. Teste depois de subir

```
curl -I https://frotas360.softham.com.br/
curl -s https://frotas360.softham.com.br/health
```

## 6. Conexões com o banco

O Pgpool compartilhado por ~12 produtos aceita **80 conexões no total** (`num_init_children=80`) e o Postgres já está perto do limite. Por isso o padrão do Frotas 360 é pequeno:

- `DATABASE_POOL_MAX=5` por pool de aplicação (padrão do código, antes 20);
- `MASTER_DB_POOL_MAX=2` para o banco porteiro (padrão do código, antes 10);
- conexão ociosa é fechada em 30 s (`idleTimeoutMillis`) e aparece no banco como `application_name = 'frotas360'` (porteiro: `'frotas360-master'`), para identificar de quem é cada conexão.

As duas variáveis continuam configuráveis no `.env`, mas **não aumente sem medir**. Antes, conferir o teto e o uso real:

```
PGPOOL SHOW num_init_children;
select application_name, count(*) from pg_stat_activity group by 1 order by 2 desc;
select count(*) from pg_stat_activity;
```

Se a soma de todos os produtos já está perto de 80, subir o pool aqui derruba os outros produtos (e este) com "too many clients".
