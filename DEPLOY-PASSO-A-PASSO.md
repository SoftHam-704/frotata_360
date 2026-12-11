# Frotas 360 — publicar sem susto (SaveInCloud)

Escrito em 11/12/2026 a partir do que já foi publicado em outros produtos da casa e da leitura deste projeto.
Complementa `infra/deploy/LEIA-PRIMEIRO.md`; **onde os dois divergirem, vale este** (ver o item 2).

## 1. O que é risco de verdade

É um app novo, com pasta, porta e processo próprios. Se ele não subir, basta pará-lo. O que pode atingir **outros** sistemas são três coisas:

| Risco | Como evitar |
|---|---|
| App reiniciando em laço esgota o Pgpool, que é de toda a frota (já aconteceu: 10 sistemas sem conexão) | Ensaio antes do PM2 (passo 6) e limite de reinícios (passo 7). Se ficar reiniciando: `pm2 stop frota360` |
| Pool grande demais (o padrão do código é 20 + 10 conexões) | `DATABASE_POOL_MAX=5` e `MASTER_DB_POOL_MAX=3` |
| Mexer em processo ou Nginx alheio | **Nunca** `pm2 restart all` nem `pm2 kill`. No Nginx, só recarregar com `nginx -t` aprovado |

## 2. Duas armadilhas deste projeto

**a) Iniciado pelo PM2, o `main.ts` não liga o servidor.** Ele só liga quando é o arquivo executado diretamente, e o PM2 executa o próprio arquivo dele. Resultado: nada escuta na porta e o Nginx responde 502. Simulado em 11/12 com o lançador do PM2 6.0.14: `main.ts` direto não respondeu; pelo `start.mjs` abaixo, `/health` e a tela responderam (modo local, sem banco).

Crie `start.mjs` na raiz do projeto:

```js
import { startFrotasApi } from './apps/api/src/main.ts';

startFrotasApi().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
```

**b) Sem `STORAGE_MODE=postgres`, o app sobe em modo de demonstração** (login local, sem banco) e parece funcionar. Confira sempre o `/health` (passo 8).

## 3. Antes de começar (precisa do Hamilton)

- [ ] **Senha do papel `frotas_app`** no `.env` do servidor. O app recusa superusuário.
- [ ] **Leitor próprio do porteiro** (`SELECT` só em `public.empresas`). Não usar `webadmin` em nenhuma variável do servidor; `DB_USER`/`DB_PASSWORD` nem precisam ir.
- [ ] **Chaves novas**, diferentes das da sua estação e dos outros produtos.
- [ ] **Node no servidor** (`node -v`). O app precisa de **22.18 ou mais**. Em 25/11 o servidor do RepOne estava em **22.11**. Se for o mesmo, instale um Node mais novo só para este processo (`interpreter` no passo 7). **Não atualize o Node global**, que serve os outros apps.
- [ ] **Porta 8110 livre:** `ss -ltnp | grep 8110` não deve mostrar nada.
- [ ] **IP do nó** igual ao do `frota360.conf` (`ip addr`).
- [ ] **Migrations** em dia: na estação, `node scripts/run-migrations.mjs --status`. Aplique o que faltar **antes** de subir o código.

## 4. Montar o pacote (na estação)

**Antes do build, suba a versão** (a mesma na raiz e no web; é ela que aparece no rodapé e em `/api/v1/version`). Faça isso e commite antes de montar o pacote:

```bash
npm version patch --no-git-tag-version                         # ou: minor (funcionalidade nova)
(cd apps/web && npm version patch --no-git-tag-version)       # mesma versão no web (minor, se a raiz foi minor)
```

O build grava `dist/version.json` com a versão, o hash do commit e a hora do build; por isso o build tem de sair de um commit já feito.

```bash
# Git Bash, na raiz do projeto, com tudo commitado
node node_modules/vite/bin/vite.js build apps/web --emptyOutDir=false
git archive HEAD package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json .npmrc apps packages database scripts infra/deploy -o frota360.tar
tar -rf frota360.tar apps/web/dist     # o dist está no .gitignore: vai à parte
```

Acrescente o `start.mjs` (commite-o e inclua no `git archive`, ou envie junto).

**Não envie:** `.env`, `node_modules` do Windows, `.data`.

## 5. No servidor: pasta, `.env` e dependências

```bash
cd /home/jelastic/ROOT/frota360
tar -xf frota360.tar
pnpm --filter "@frotas360/api..." --filter softham-frotas-360 install --prod --frozen-lockfile
# sem pnpm: npx pnpm@10.17.1 ... (mesmos argumentos)
```

Gerar cada chave (rode duas vezes; uma para o JWT, outra para o cofre):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`.env` em `/home/jelastic/ROOT/frota360/.env`, com `chmod 600`:

```
STORAGE_MODE=postgres
DB_HOST=            # Pgpool
DB_PORT=5432
DB_NAME=renave
APP_DB_USER=frotas_app
APP_DB_PASSWORD=
DATABASE_POOL_MAX=5
MASTER_DB_HOST=
MASTER_DB_PORT=5432
MASTER_DB_DATABASE=salesmasters_master
MASTER_DB_USER=     # leitor próprio
MASTER_DB_PASSWORD=
MASTER_DB_POOL_MAX=3
JWT_ACCESS_SECRET=  # 64 caracteres
VAULT_MASTER_KEY_HEX=  # 64 caracteres hexadecimais
APP_PUBLIC_URL=https://frotas360.softham.com.br
ALERT_SCHEDULER_ENABLED=false
ACBR_AMBIENTE=homologacao
```

- **Guarde a `VAULT_MASTER_KEY_HEX` em local seguro.** Sem ela os certificados guardados não abrem. Certificado salvo com outra chave (a da estação) precisa ser reenviado.
- Os alertas automáticos começam **desligados**, para nada ser disparado antes de você conferir. Ligue depois.
- Integrações (WhatsApp, IA, SERPRO) entram depois, uma de cada vez.

## 6. Ensaio antes do PM2

```bash
node -e "import('./apps/api/src/server.ts').then(()=>console.log('OK')).catch(e=>{console.error(e.message);process.exit(1)})"
NODE_ENV=production API_HOST=127.0.0.1 API_PORT=8110 node start.mjs
# em outro terminal:
curl -s http://127.0.0.1:8110/health
```

Se falhar aqui, nada foi afetado: leia a mensagem, corrija e repita. Depois encerre com Ctrl+C.

## 7. Subir com o PM2

Em `ecosystem.frota360.config.js` (copie de `infra/deploy` para a raiz), troque o `script` e limite os reinícios:

```js
script: 'start.mjs',
// interpreter: '/caminho/do/node-22.18/bin/node',   // só se o Node global for antigo
max_restarts: 5,
restart_delay: 10000,
min_uptime: '30s',
```

```bash
pm2 start ecosystem.frota360.config.js
pm2 logs frota360 --lines 30 --nostream
pm2 list                       # status online e a coluna de reinícios parada
```

## 8. Conferir (só continue se tudo bater)

`curl -s http://127.0.0.1:8110/health` precisa mostrar:

- `"storageMode":"postgres"`
- `"authBackend":"postgres-rls"`
- `"dbRole":"frotas_app"`

Então `pm2 save`.

## 9. Nginx e teste pela internet

O domínio responde **502** hoje, o que é esperado enquanto nada escuta na porta.

1. Se já existir um `.conf` deste domínio no gateway, copie-o antes de trocar.
2. Envie o `frota360.conf`, rode `nginx -t` e **só recarregue se passar**.
3. `curl -s https://frotas360.softham.com.br/health`
4. No navegador: login real, painel, uma consulta e um cadastro de teste.
5. Dez minutos depois: `pm2 list` (reinícios parados) e `pm2 logs frota360`.
6. Conferir a versão publicada: `curl https://frotas360.softham.com.br/api/v1/version` deve mostrar `version` e `buildId` (hash do commit) iguais aos do pacote. Quem estiver com o app aberto vê o aviso "Nova versão do Frotas 360 disponível" em até 10 minutos (ou ao voltar para a aba).

### Atenção: o front novo exige API nova (trocar o `dist` e reiniciar a API no MESMO passo)

O front a partir da T5 envia o cabeçalho `X-Frotas-App-Version` em todas as chamadas, e a API nova **recusa com 409** ("Versão do app desatualizada: atualize a página") gravar multa (`POST` e `PUT /api/v1/fines`) vinda de uma aba antiga, sem o cabeçalho e sem as chaves `admiteIndicacao` e `notificationDate`. O contrário também vale: o front novo contra a API antiga grava multa sem origem de prazo. Por isso:

1. Troque a pasta `apps/web/dist` **e** reinicie a API (`pm2 restart frota360`) **no mesmo passo**, sem deixar um dos dois para depois.
2. Quem estiver com o app aberto verá o aviso de nova versão; pedir "atualize a página" resolve. O link público `/m/` e os webhooks não passam por essa regra.
3. A migration 015 (economia só por inclusão) é aplicada antes de reiniciar, com a decisão do Hamilton, como as demais.

## 10. Voltar atrás

- Primeira publicação: `pm2 stop frota360` (e `pm2 delete frota360` se desistir). Nenhum outro sistema é afetado.
- Atualizações: antes, `cp -a frota360 frota360.bak-AAAAMMDD`; se falhar, volte a pasta e `pm2 restart frota360`. **Preserve `.env` e `.data/`.**
- Banco: não rode os arquivos `.down.sql` sem decidir com o Hamilton; voltar o código costuma bastar.

## Para depois de estar no ar

- ~~O `/health` é público e mostra o nome do banco e do papel~~ — feito em 11/12: pelo domínio ele mostra só `status`, `service` e a hora; o detalhe do passo 8 continua em `curl http://127.0.0.1:8110/health`, de dentro do servidor.
- ~~A API responde `Access-Control-Allow-Origin: *`~~ — feito em 11/12: CORS só para a origem do `APP_PUBLIC_URL` (mais `CORS_ALLOWED_ORIGINS`, se precisar).

## O que foi e o que não foi testado

Testado em 11/12, em pasta temporária e **modo local**: o pacote, a partida pelo `start.mjs` simulando o PM2, `/health` e a tela.
**Não testado:** a instalação com `pnpm` do passo 5 (as dependências foram copiadas da estação), o Node 22.11, o modo Postgres e qualquer coisa no servidor.

## Publicado em 11/12/2026

- No ar em https://frotas360.softham.com.br, PM2 `frota360`, pasta `/home/jelastic/ROOT/frota360`.
- Node do servidor: 22.11, com `--experimental-strip-types` (já no arquivo do PM2). Não precisou de outro Node.
- Dependências: copiadas da estação (`pg`, `fast-xml-parser` e o que eles usam); o servidor não tem `pnpm`.
- No `.env` do servidor foram corrigidos `ALERT_SCHEDULER_ENABLED` (tinha `;` e ligaria os alertas) e `ACBR_AMBIENTE` (`homologacao`). Cópia anterior em `.env.bak-20261211`.
- **Pendente:** o porteiro usa `webadmin`; trocar por um usuário só de leitura. Trocar as chaves de IA copiadas da estação.
