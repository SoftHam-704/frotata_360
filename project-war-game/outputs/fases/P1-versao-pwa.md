# P1 — Controle de versão e app instalável (PWA)

Versão do pacote: **1.1.0** (primeira publicação com transportadora).

## O que mudou

**A) Versão**
- Fonte única: `version` do `package.json` da raiz (1.1.0; `apps/web/package.json` igual). O literal "1.0.0" saiu do `App.tsx`.
- `apps/web/vite.config.ts`: injeta `__APP_VERSION__`, `__BUILD_ID__` (hash curto do commit; "sem-git" se falhar) e `__BUILD_TIME__` (ISO) e grava `dist/version.json` `{ version, buildId, builtAt }` no `closeBundle`. Tipos em `apps/web/src/vite-env.d.ts`.
- API: `GET /api/v1/version`, público, sem login, só os 3 campos, lidos do `dist/version.json` no boot (sem o arquivo: `version` do package.json, `buildId` e `builtAt` nulos). Função `loadAppVersionInfo` em `apps/api/src/server.ts`.
- Rodapé: `v1.1.0 · build abc1234`; o `title` traz a data do build em dd/mm/aaaa HH:mm (America/Sao_Paulo). Aparece a partir de `sm`.
- Aviso de nova versão: `apps/web/src/lib/appUpdate.ts` + `components/pwa/AppUpdateBanner.tsx`. Consulta `/version.json` (`no-store`) a cada 10 min e ao voltar o foco. Se o `buildId` mudou, mostra "Nova versão do Frotas 360 disponível" + "Atualizar agora". Nunca recarrega sozinho; sem aviso em desenvolvimento.

**B) PWA**
- `public/manifest.webmanifest` (nome, short_name, pt-BR, standalone, escopo "/", cores `#0C1114` / `#010101` dos tokens escuros) + `<link rel="manifest">` e `theme-color` no `index.html`.
- `public/sw.js`: cache `frotas360-<buildId>` (buildId vem em `/sw.js?v=`). Nunca toca em `/api/*`, `/m/*`, `/version.json`, não-GET, `Authorization` ou outra origem. Navegação: rede primeiro, offline mostra só a página "Sem conexão — o Frotas 360 precisa de internet para mostrar dados atualizados". `/assets/*`: cache-first. Ao ativar apaga caches `frotas360-*` de outros builds. O worker novo espera em `waiting`; só `SKIP_WAITING` o ativa. A decisão de rota é a função pura `decideStrategy`.
- Fluxo único de atualização: "Atualizar agora" registra o worker do build novo, manda `SKIP_WAITING` e recarrega no `controllerchange` (se algo travar em 6 s, recarrega direto; sem SW, recarrega direto).
- Registro do SW só com `import.meta.env.PROD` e contexto seguro (`main.tsx`).
- Botão "Instalar app" (`components/pwa/InstallAppButton.tsx`, `lib/pwaInstall.ts`) no cabeçalho do app logado: captura `beforeinstallprompt`, some em `display-mode: standalone` e após `appinstalled`; no iPhone/iPad abre "Toque em Compartilhar e depois em Adicionar à Tela de Início". Não existe em `/m/:token` (a página pública retorna antes do cabeçalho e o botão também checa o caminho).
- Servidor Node (estático): `Cache-Control: no-cache` para `/`, `index.html` (inclui o fallback do SPA, ex.: `/m/token`), `sw.js`, `manifest.webmanifest`, `version.json`; `public, max-age=31536000, immutable` para `/assets/*`; `.webmanifest` como `application/manifest+json`.
- Ícone maskable: `scripts/gen-maskable-icon.mjs` gera `icon-maskable-256.png` a partir de `frotas360-icon.png` (logo reduzido a 70% sobre fundo `#0C1114`, só reduz, sem dependência nova).

## Como subir a versão a cada publicação
1. Na raiz: `npm version patch --no-git-tag-version` (ou `minor`); no web: `(cd apps/web && npm version patch --no-git-tag-version)` — mesma versão. Commite.
2. Faça o build **de um commit já feito** (o `buildId` é o hash do HEAD). O build grava `dist/version.json`.
3. Depois de publicar e reiniciar o PM2: `curl https://frotas360.softham.com.br/api/v1/version` — conferir `version` e `buildId`. A API lê o arquivo no boot, então é preciso reiniciar.
(Também está no passo 4 e no passo 9 do `DEPLOY-PASSO-A-PASSO.md`.)

## Nginx
`frotas360.conf` não define cache nem `proxy_cache`; só `proxy_pass` em `/`. O Nginx repassa o `Cache-Control` do Node, então **não precisa mudar nada**.

## Pendências
- **Ícone 512x512 não existe.** Em `T:\logotipos_oficiais_sistemas\processados` não há logo do Frotas 360 (só SoftHam e outros produtos), e os originais são 256 px. Sem upscale borrado, o manifest declara 192 (any), 256 (any) e 256 (maskable). Risco: o Chrome/Edge pode não considerar o app instalável (sem `beforeinstallprompt`, portanto sem o botão) enquanto não houver um 512. Para resolver: entregar o logo do Frotas 360 em 512 px ou mais, salvar como `apps/web/public/icon-512.png`, gerar o maskable em 512 e acrescentar as duas linhas no manifest. No iPhone o "Adicionar à Tela de Início" funciona sem isso.
- A versão do `buildId` depende do git: se o build sair de pasta sem `.git`, o id vira "sem-git" e o aviso de nova versão não detecta trocas. Construir sempre na estação, com o repositório.

## Teste manual no celular (você)
1. Publique, abra https://frotas360.softham.com.br no Chrome do Android: confira se aparece "Instalar app" no cabeçalho (ver risco do 512 acima). Instale e abra pelo ícone: deve abrir sem barra do navegador; o botão não aparece mais.
2. iPhone (Safari): botão "Instalar app" abre a instrução; faça Compartilhar > Adicionar à Tela de Início.
3. Abra um link de motorista `/m/<token>`: não pode haver botão de instalar.
4. Com o app aberto, publique uma versão nova (suba o patch): em até 10 min, ou ao voltar para a aba, deve aparecer "Nova versão... disponível". Preencha um campo de formulário e confirme que **nada recarrega sozinho**; clique "Atualizar agora": recarrega e o rodapé mostra a versão/build novos.
5. Modo avião, recarregue: só a página "Sem conexão", sem nenhum dado. Volte a rede e confirme que os dados vêm do servidor.
6. Passe o mouse (ou segure) sobre `v1.1.0 · build ...` no rodapé: o title mostra data/hora do build.
