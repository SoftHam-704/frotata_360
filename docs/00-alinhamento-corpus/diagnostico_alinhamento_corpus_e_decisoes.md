# Alinhamento do SoftHam Frotas 360 ao Corpus, IRIS Global e Manual RENAVE

> **Atualização de Status (2026-12-08):**
> - **Decisões `D-01` a `D-06` APROVADAS pelo Hamilton em 2026-12-08**, seguindo integralmente as recomendações da gerência de projeto.
> - **Baseline Git criada e publicada:** commit `c5acb58` na branch `main` de `https://github.com/SoftHam-704/frotata_360.git` (134 arquivos, zero segredos, `.data/` ignorado).
> - **Evolução do repositório desde o diagnóstico inicial:** já existe um protótipo local executável em Node 22 puro (`apps/api/src/server.ts` + `apps/web/public/`), motor financeiro honesto (`packages/shared-domain/src/roi-engine.ts`), CNAEs `4512-9/02`, `7490-1/04` e exceção ITE (`packages/shared-domain/src/uf-capabilities.ts`) e **15/15 testes passando** (`compliance-contran-2026.test.mjs` + `api-mvp.test.mjs`).
> - **Próximo marco ativo:** ADRs `001`, `002`, `003` e `006` atualizadas, rascunho de `contexto.md` preparado para revisão e **War Game v1 da Fase 1** pronto em `project-war-game/war-games/war-game-v1.md` antes de iniciar a implementação de produção (Fase 0).

> Evidência: E2 — verificação direta em `s:\18-Sistemas\01-SoftHam Frotas 360` e leitura integral de `T:\IRIS Global\softham-corpus` e `T:\IRIS Global\estudos\war-game-pa-chat\README.md` em 2026-12-08.

---

## 1. Leitura concluída no Corpus e na documentação da casa

Todos os documentos obrigatórios listados na seção 2 do recado foram lidos na origem em `T:\IRIS Global\softham-corpus`, além do guia de leitura do kit de War Game em `T:\IRIS Global\estudos\war-game-pa-chat\README.md`.

| Fonte lida | Caminho | Impacto direto no Frotas 360 | Evidência |
|---|---|---|---|
| Constituição SoftHam (17 artigos) | `constitution/000-CONSTITUICAO.md` | Artigos 2, 3, 5, 7, 8, 9, 10, 16 e 17 regem Corpus antes de código, compartilhamento entre produtos, simplicidade e escala de evidência. | E2 |
| Manual do Engenheiro | `CODEX.md` | Exige grounding antes de código, parada obrigatória diante de conflito, mudança cirúrgica e aprovação explícita ("pode") antes de Git ou produção. | E2 |
| Padrão de Evidência | `standards/STD-001-Evidence-Standard.md` | Nível `E0` a `E4` pertence à afirmação, não ao documento. Padrão só nasce em `E3`. Risco não ocorrido é `RO (E0)`. | E2 |
| Playbook da IRIS | `playbooks/PLY-006-Dar-IRIS-a-um-Produto.md` | Fase A (conhecimento puro via Corpus) sempre vem antes da Fase B (autoatendimento read-only, que exige War Game, views `v_iris_*` e escopo só por JWT). | E2 |
| Doutrina da IRIS | `CODEX-DA-IRIS.md` | Lei Zero (o banco calcula, a IA não chuta), separação entre contar e enxergar, data em toda negativa e confirmação explícita em ações. | E2 |
| Gabarito de Contexto | `products/_GABARITO.md` | Define a estrutura de `products/frotas360/contexto.md`, incluindo a regra das 4 partes na seção 7 (Fronteiras) e a proibição de repetir padrões universais. | E2 |
| Contexto TyresControl | `products/tyrescontrol/contexto.md` | Em produção (`tcontrol.softham.com.br`, `basetyres`), já opera caminhões, motoristas com CNH, pneus, viagens, abastecimentos e tanque próprio. IRIS ainda não ligada. | E2 (código) / E3 (produção) |
| Contexto MeuDFe | `products/meudfe/contexto.md` | Em produção (`meudfe.softham.com.br`, `base_dfe`), emite NF-e, MDF-e, CT-e e NF-Com via ACBr API REST e já opera IRIS em Fase A. Hoje não emite a partir de vendas de outro sistema (§7). | E2 (código) / E3 (produção) |
| Kit de War Game | `estudos/war-game-pa-chat/README.md` | Método em 21 seções (`06-ORDEM-war-game-v2-completa.md`) que gera `WAR-GAME.md`, `ledger.md`, `success.md` e tabela de riscos antes de qualquer código de produção. | E2 |

---

## 2. Sobreposições reais descobertas nos produtos vizinhos

A leitura dos arquivos `contexto.md` revelou três fatos de arquitetura que precisam entrar nas decisões antes de mexer nas ADRs.

1. **Multi-tenant da casa é schema-per-tenant, não RLS em schema único.** Tanto o TyresControl (`basetyres`) quanto o MeuDFe (`base_dfe`) seguem o padrão do RepOne: roteamento por CNPJ na tabela compartilhada `salesmasters_master.empresas` ("porteiro") e `SET search_path` por requisição. O `ADR-006` e o `database/schema/001_initial_schema.sql` desenharam schema único com Row-Level Security (`app.current_tenant_id`).
   > Evidência: E2 — `products/tyrescontrol/contexto.md:67–69,136–137`, `products/meudfe/contexto.md:54,106–108` e `docs/03-adrs/ADR-006-modelo-dados-postgresql-rls-e-emissao-fiscal-propria.md:12`.
2. **TyresControl já cobre o núcleo operacional de transportadoras.** Ele já implementa cadastro de caminhões, motoristas com alerta de CNH vencendo em 30 dias, pneus em ledger imutável, viagens com frete e margem, abastecimentos e tanque próprio. Por outro lado, o TyresControl não faz multas (e-Frotas/SNE/NIC), licenciamento CRLV-e, desmobilização RENAVE/ATPV-e, telemetria GPS nem emissão fiscal.
   > Evidência: E2 — `products/tyrescontrol/contexto.md:33–38,132–134,141–158`.
3. **MeuDFe usa ACBr API REST, mas hoje não expõe emissão via API para outro aplicativo.** O MeuDFe autoriza NF-e, MDF-e e CT-e em produção usando a conta compartilhada SoftHam na ACBr API REST. Sua seção 7 declara que ele não emite a partir de vendas de outro sistema e opera sobre cadastros próprios ou importação de XML. Integrar o Frotas 360 ao MeuDFe exigirá decidir entre fluxo de encaminhamento/importação ou abertura de contrato interno no MeuDFe.
   > Evidência: E2 — `products/meudfe/contexto.md:40–41,69,210` e `docs/03-adrs/ADR-006-modelo-dados-postgresql-rls-e-emissao-fiscal-propria.md:13`.

---

## 3. Auditoria E2 dos sete pontos da seção 8 do Recado

Cada item apontado no recado foi verificado diretamente nos arquivos do repositório local.

| # | Ponto auditado | Estado confirmado no repositório | Evidência |
|---|---|---|---|
| 1 | `ADR-001` isola o produto da frota | `ADR-001` (linhas 13–20) proíbe vínculo com outros produtos e cria módulos próprios de frota, fiscal e cobrança. Isso reflete instrução anterior no chat, mas conflita com os Artigos 5 e 9 da Constituição e com a seção 6 do Recado. | E2 (`ADR-001-produto-independente-sem-acoplamento.md:13–20`) |
| 2 | Infraestrutura desenhada para AWS | Há referências a AWS (`sa-east-1`, ECS, RDS, KMS, S3) em 20 arquivos, incluindo `arquitetura_sistema_softham_frotas_360.md`, `ADR-005`, `README.md`, `docker-compose.dev.yml`, `.env.example`, `apps/api/src/main.ts:12` e diagramas PNG/MMD. A infraestrutura real da SoftHam é Hostinger migrando para Nuvion, com Express + `pg` + PostgreSQL + React/Next.js. | E2 (varredura em `docs/`, `infra/`, `apps/api/src/main.ts`) |
| 3 | Motor de ROI com dupla contagem e crédito indevido do SNE | `calculateMoneyOnTable()` soma integralmente 40% de SNE (`originalAmountCents * 0.4`) e 100% de NIC (`originalAmountCents`) na mesma multa em aberto. Ele atribui ao software o desconto de 40% que o governo já oferece no SNE e não distingue o que o cliente já teria sem o app nem o que o sistema realmente mede. | E2 (`packages/shared-domain/src/roi-engine.ts:36–51`) |
| 4 | Probabilidades Monte Carlo sobre premissas E0 | `estudo_caso_monetizacao_renave_frota_softham.md` e `probabilidade_sucesso_opcoes_softham.png` exibem probabilidades estatísticas precisas calculadas sobre hipóteses comerciais e de conversão não medidas em campo (`E0`). | E2 (`estudos-e-levantamentos/viabilidade-e-monetizacao/`) |
| 5 | Porta RENAVE modelada como concessionária | `RenavePartnerPort` exige `dealerCnpj` em entrada, saída e cancelamento de estoque. Falta confirmar na redação oficial do Anexo 1.3.2 da Resolução CONTRAN 1.026/2026 se o Frotas 360 atende apenas frota circulante (`e-Frotas`/ATPV-e) ou também revendas/consignação. | E2 (`packages/renave-contract/src/port.ts:16,28,59`) |
| 6 | Links de imagens temporários ou quebrados | Subiu de E1 para E2. `estudo_caso_monetizacao_renave_frota_softham.md` (linhas 27, 59 e 69) usa 3 URLs assinadas de `private-us-east-1.manuscdn.com`, embora os 3 PNGs já existam na mesma pasta local. `relatorio_renave_app_frota_softham.md` usa 2 caminhos absolutos `/home/ubuntu/renave_softham/...` (linhas 29 e 104); `ciclo_vida_veiculo_frota_renave.png` existe na pasta local, mas `arquitetura_app_frota_renave.png` não foi transferido para a pasta. | E2 (`estudos-e-levantamentos/`) |
| 7 | Ausência de Git, dependências e runtime real | `.git` não existe (`False`). Não há `node_modules`. `apps/api/src/main.ts` (20 linhas) e `apps/worker/src/main.ts` (12 linhas) apenas executam `console.log`. Existe 1 suíte executável em Node 22 puro (`tests/contract/compliance-contran-2026.test.mjs`, 9 testes de domínio puro). Não existe servidor HTTP, banco ativo, fila nem interface rodando. | E2 (`apps/api/src/main.ts`, `apps/worker/src/main.ts`, `tests/contract/`) |

---

## 4. Achados do `manual-renave.txt` frente ao domínio atual

O arquivo `manual-renave.txt` (Manual Operacional RENAVE v1.0 da AutoCerto com integradora Datastock/Trillia B3, setembro/2026) é material comercial e operacional de mercado (fonte secundária). Seu cruzamento com `packages/shared-domain/src/uf-capabilities.ts` (linhas 28–37) apontou quatro lacunas concretas.

| Regra observada no `manual-renave.txt` | Estado em `uf-capabilities.ts` | Ação técnica necessária | Evidência |
|---|---|---|---|
| CNAE `4512-9/02` (comércio sob consignação de veículos automotores) é aceito como principal. | Ausente em `RENAVE_ELIGIBLE_PRIMARY_CNAES`. | Incluir após validação na tabela oficial da SENATRAN/CREDENCIA. | E2 (`manual-renave.txt:7` vs `uf-capabilities.ts:28–37`) |
| CNAE `7490-1/04` (intermediação e agenciamento em geral) é explicitamente recusado. | Rejeitado por omissão, sem caso de teste dedicado. | Adicionar caso de teste explícito de bloqueio em `compliance-contran-2026.test.mjs`. | E2 (`manual-renave.txt:7`) |
| Exceção ITE (implementadoras, transformadoras e encarroçadoras): CNAE compatível pode ser principal ou secundário. | A função só recebe `sellerPrimaryCnae` e não contempla ITE nem CNAEs secundários. | Definir se ITE entra no escopo do Frotas 360 e modelar a exceção somente se confirmado. | E2 (`manual-renave.txt:7` vs `uf-capabilities.ts:80`) |
| Divergência de códigos de veículos novos (`4511-1/01` e `4541-2/03` no código; `4541-2/01` e `4541-2/02` no relatório inicial; omitidos na lista de usados do manual). | `uf-capabilities.ts` inclui `4511101` e `4541203`. | Conferir a relação completa na fonte primária (Resolução CONTRAN 1.026/2026 e CREDENCIA). | E2 (`manual-renave.txt:7`, `uf-capabilities.ts:29,35`, `relatorio_renave_app_frota_softham.md:43`) |

O manual também reforça o prazo geral de 30 dias para notificação de venda (sujeito a variação por Detran estadual) e confirma na prática que o público-alvo do RENAVE são lojistas, concessionárias e operações de consignação, usando uma integradora credenciada (Datastock/Trillia) como ponte técnica.

> Evidência: E2 — `manual-renave.txt:2,3,6,10,12`.

---

## 5. Decisões estratégicas abertas para aprovação do Hamilton (`D-01` a `D-06`)

Pelo `CODEX.md` e pela seção 7 do Recado, decisões de fronteira de produto, infraestrutura, escopo jurídico e versionamento exigem aprovação explícita antes de qualquer edição ou execução.

### D-01 — Conflito principal: produto independente ou integrado à frota SoftHam

Existe conflito direto entre a instrução inicial desta conversa ("app independente e único, sem vínculo com outros apps da frota") e o `RECADO-PARA-MANUS-IRIS-GLOBAL-E-CORPUS.md` (seção 6, baseado nos Artigos 5, 9 e 16 da Constituição).

- **Opção A (recomendada, aderente à Constituição):** reescrever `ADR-001` e `ADR-006` como propostas integradas à frota. O Frotas 360 foca no que nenhum produto da casa faz hoje (multas via e-Frotas/SNE/NIC, licenciamento CRLV-e, vencimentos regulatórios e desmobilização), conversa com o TyresControl sobre pneus/caminhões/motoristas, encaminha ou integra a emissão fiscal com o MeuDFe, adota o padrão multi-tenant e login do RepOne (`salesmasters_master.empresas` + schema-per-tenant) e recebe o módulo compartilhado da IRIS (Fase A).
- **Opção B:** manter o Frotas 360 isolado como exceção formal à Constituição, registrando a justificativa de desvio no Corpus e aceitando não reutilizar MeuDFe, TyresControl nem o porteiro do RepOne.

### D-02 — Infraestrutura real e simplificação pré-primeiro cliente

A especificação atual assume AWS (`sa-east-1`, ECS, RDS, KMS, S3) e um monorepo com Turbo, 4 apps, 5 pacotes e 26 tabelas antes do primeiro cliente, colidindo com a infra real da casa e o Artigo 10 (Simplicidade).

- **Recomendação:** substituir AWS pela stack real da SoftHam (Hostinger com migração planejada para Nuvion, Node.js + TypeScript + Express + `pg` + PostgreSQL + React/Next.js) e enxugar o escopo inicial para um backend e um frontend focados apenas no primeiro módulo validado (multas da frota), reescrevendo os ADRs como proposta.

### D-03 — Correção do motor de ROI, evidências `STD-001` e revisão dos estudos

O motor `roi-engine.ts` credita ao software o desconto SNE de 40% do governo e soma SNE + NIC na mesma multa. Os estudos misturam fatos regulatórios `E2` com projeções `E0` e contêm links de imagem quebrados ou em `manuscdn`.

- **Recomendação:** (a) refatorar `roi-engine.ts` para medir apenas eventos causados e auditados pelo sistema (ex.: alertas cumpridos antes do vencimento que preservaram o prazo do SNE ou evitaram perda de prazo de indicação de condutor), sem dupla contagem; (b) marcar `Evidência: E0–E2` nas afirmações de `docs/` e `estudos-e-levantamentos/`; (c) substituir probabilidades Monte Carlo por faixas de cenário marcadas `E0`; (d) trocar os 3 links `manuscdn` e o link `/home/ubuntu` pelos caminhos relativos locais dos PNGs já existentes na pasta e registrar a ausência de `arquitetura_app_frota_renave.png`.

### D-04 — Papel jurídico do Frotas 360 frente ao RENAVE e CNAEs

A porta `RenavePartnerPort` modela revenda (`dealerCnpj`), enquanto o ponto de entrada mais forte validado no recado é gestão de multas para frota circulante.

- **Recomendação:** definir na Fase 1 que o Frotas 360 atende **frotas circulantes** (gestão de multas e-Frotas/SNE/NIC, CNH/condutor e trilha ATPV-e Digital), deixando o conector RENAVE para revendas/consignação como Fase 2 opcional. Antes de modelar a Fase 2, conferir o texto primário do Anexo 1.3.2 da Resolução CONTRAN 1.026/2026 e a lista oficial de CNAEs no CREDENCIA (incluindo `4512-9/02`, rejeição de `7490-1/04` e eventual exceção ITE).

### D-05 — Autorização para `git init`, primeiro commit e organização de arquivos

O repositório ainda não tem `.git`. `manual-renave.txt` e `RECADO-PARA-MANUS-IRIS-GLOBAL-E-CORPUS.md` estão na raiz do projeto.

- **Recomendação:** com seu "pode", executar `git init`, conferir `.gitignore` e ausência total de segredos, fazer o primeiro commit do estado atual como linha de base, e mover `manual-renave.txt` para `estudos-e-levantamentos/regulatorio-renave/` (mantendo o Recado ou arquivando-o em `docs/00-alinhamento-corpus/`).

### D-06 — Sequência oficial de entrega após aprovação (Seção 9 do Recado)

Nenhuma linha de código de produção deve ser escrita antes do fechamento do conhecimento e do War Game.

- **Recomendação:** após sua resposta sobre `D-01` a `D-05`, executar estritamente nesta ordem:
  1. `git init` e commit inicial limpo;
  2. limpeza dos links de imagem, marcação de evidências `STD-001` e ajuste do `roi-engine.ts`;
  3. rascunho de `products/frotas360/contexto.md` (entregue aqui para sua revisão — nada gravado direto em `T:\IRIS Global\softham-corpus` sem seu "pode");
  4. reescrita das ADRs de integração e infraestrutura como proposta;
  5. War Game do módulo **multas da frota** seguindo `T:\IRIS Global\estudos\war-game-pa-chat\06-ORDEM-war-game-v2-completa.md` (`WAR-GAME.md`, `ledger.md`, `success.md` e matriz de riscos), sem escrever código de produção durante o War Game.
