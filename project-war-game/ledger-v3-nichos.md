# Ledger de Decisões e Bloqueios — War Game v3 (Cadastro da Empresa e Seletor de Nicho)

- **Versão:** `v3` (2026-12-09). Preserva `ledger.md` (v1) e `ledger-v2-renave.md` (v2) intactos.
- **Regra de ouro:** nenhuma decisão `D-*` é tomada pela IA. A Metade 2 (fase N0 em diante) só começa com aprovação escrita da direção registrada abaixo.
- **Credenciais:** nenhuma credencial externa nova é necessária de N0 a N7. A N0 precisa de consultas somente leitura no banco `renave`, feitas pela direção ou com acesso entregue pelo cano opaco (PLY-006 §5).

---

## 1. Decisões estratégicas abertas (`D-13` a `D-24`) — GATE HUMANO

A opção (a) é sempre a recomendada.

| ID | Decisão | (a) Recomendada | (b) | (c) | Status | Aprovação |
|---|---|---|---|---|---|---|
| D-13 | Onde mora o cadastro da empresa | Estender `frotas.legal_entities` com colunas opcionais e marcar um estabelecimento como principal. É onde o cofre e o motor de UF já leem CNAE e UF | Tabela nova `company_profile`, uma linha por empresa | Acrescentar colunas em `frotas.empresa` | aprovada (a) | Direção (2026-12-09) |
| D-14 | Catálogo inicial e forma de seleção | Três nichos (Revenda de usados, Concessionária, Frota e transportadora); seleção múltipla com um principal; `HIBRIDO` vira resultado calculado | Os mesmos três, seleção única, mantendo `HIBRIDO` como quarta opção | Catálogo maior já agora (locadora, frota leve, motos) | aprovada (a) | Direção (2026-12-09) |
| D-15 | Concessionária sem fluxo de zero-quilômetro | Oferecer agora, operando só seminovos, com o limite escrito na tela e vedada a promessa comercial de 0 km | Esconder o nicho até o fluxo de 0 km existir | Construir o fluxo de 0 km antes (outro war game) | aprovada (a) | Direção (2026-12-09) |
| D-16 | Lugar do certificado digital | Aba dentro de Configurações reaproveitando o cofre; o item de menu "Cofre e-CNPJ A1" passa a abrir essa aba | Manter a tela separada e pôr só um resumo com atalho em Configurações | | aprovada (a) | Direção (2026-12-09) |
| D-17 | Corrigir a checagem de papel antes do formulário | Sim, como fase N1, antes de qualquer tela nova | Corrigir em paralelo à construção | Tratar depois, como projeto separado | aprovada (a) | Direção (2026-12-09) |
| D-18 | Matriz de permissões | `ADMIN` edita cadastro, certificado, nicho, usuários, taxas e alertas. `FLEET_MANAGER` e `OPERATOR` só leem Configurações. Ninguém abaixo de `ADMIN` cria ou promove `ADMIN` | `FLEET_MANAGER` também edita endereço, contatos e alertas | Papel novo para o despachante | aprovada (a) | Direção (2026-12-09) |
| D-19 | Preenchimento automático por CNPJ e CEP | CEP e CNPJ por serviço público gratuito, sempre editável, nunca bloqueante, sem sobrescrever campo já preenchido | Só CEP | Nenhuma consulta externa; tudo digitado | aprovada (a) | Direção (2026-12-09) |
| D-20 | Um estabelecimento ou vários | Um estabelecimento principal editável agora; o banco já suporta vários; CRUD de filiais em fase posterior | CRUD completo de filiais já nesta entrega | | aprovada (a) | Direção (2026-12-09) |
| D-21 | Troca de nicho com dados existentes | Permitir; oculta módulos e nunca apaga; exige confirmação com prévia de impacto; bloqueia enquanto houver operação RENAVE pendente | Permitir sempre, só com confirmação | Só o suporte da SoftHam troca o nicho | aprovada (a) | Direção (2026-12-09) |
| D-22 | Proteção da versão boa (retoma a D-12 do v2, nunca executada) | Commit do estado atual e tag `v1.1-baseline-pre-nichos` antes da N0, depois de `tsc`, build e testes verdes. **Exige "pode"** | Só tag do último commit, com o trabalho não commitado em branch separada | Seguir sem tag | aprovada (a) | Direção (2026-12-09) |
| D-23 | Como aplicar migrations no banco `renave` | Executor versionado no repositório, com registro em `public.schema_migrations` e arquivo de reversão; a aplicação na nuvem é ato da direção | Aplicação manual por `psql`, com roteiro escrito e registro à mão | | aprovada (a) | Direção (2026-12-09) |
| D-24 | Relação com o porteiro compartilhado | CNPJ e situação da empresa são somente leitura no Frotas 360. O cadastro local nunca escreve em `salesmasters_master` | Sincronizar a razão social de volta ao porteiro | | aprovada (a) | Direção (2026-12-09) |

> **Formato de aprovação:** `Aprovo D-13 a D-24 conforme recomendação (a). Registre no ledger. Não implemente ainda.`
> Ou por código: `Aprovo D-14 conforme (b)`, `D-19: só CEP`.

### Decisões do v2 que continuam abertas

| ID | Tema | Efeito no v3 |
|---|---|---|
| D-08 | Marca e domínio do perfil garagem | Nenhum bloqueio. O campo "subtítulo do cabeçalho", hoje sem efeito, deixa de existir ou passa a ser exibido conforme essa decisão |
| D-09 | Integradora RENAVE parceira | Nenhum bloqueio. O campo continua informativo |
| D-10 | Origem da chave de NF-e e emissor | Define se "emissor de NF-e" e os campos fiscais (inscrição estadual, regime) são informativos ou obrigatórios (ver B-V3-07) |
| D-11 | Custos de preparação em consignados | O checkbox existente hoje não tem efeito em tela. Fica na aba de parâmetros; ligar o efeito depende dessa decisão |

---

## 2. Bloqueios e indefinições

| ID | O que falta | Por que importa | Fase | Suposição temporária | Risco de assumir errado | Pergunta à direção |
|---|---|---|---|---|---|---|
| B-V3-01 | Estado real do banco `renave`: quais migrations estão aplicadas | A migration 010 parte da 009. Se o banco estiver atrás ou diferente, ela falha ou esconde divergência | N0, N2 | **Verificado na N0 (2026-12-09):** `public.schema_migrations` existe (`frotas_app` recebe `permission denied`, como esperado); `pg_class` confirma **26/26 tabelas** em `frotas` com `RLS + FORCE` (inclui 008 e 009). Leitura da tabela `schema_migrations` exige papel admin na N2. | Baixo | Na N2, confirmar versões em `public.schema_migrations` com papel admin |
| B-V3-02 | Toda empresa tem linha em `frotas.legal_entities`? | O cadastro passa a morar ali (D-13). Empresa sem estabelecimento quebra o preenchimento inicial | N0, N2, N6 | **Verificado na N0 (tenant 135):** `empresa = 1`, `legal_entities = 1`, `company_settings = 1`; `frotas_app` tem `SELECT` em `empresa` e `SELECT/INSERT/UPDATE/DELETE` em `legal_entities` e `company_settings`. Na N2, a migration 010 fará backfill defensivo para qualquer empresa sem estabelecimento. | Baixo | Resolvido para tenant 135; backfill defensivo garantido na N2 |
| B-V3-03 | Lista oficial de CNAEs por tipo de estabelecimento (usados, novos, consignação, caminhões, motos), na fonte primária | O nicho valida o CNAE principal. Lista errada recusa cliente válido ou aceita inválido. Pendência aberta desde o diagnóstico de 08/12 (§4) | N3 | O conjunto já existente em `packages/shared-domain/src/uf-capabilities.ts`, marcado como provisório | Médio | Quem confere a lista no Credencia ou no texto da Res. 1.026/2026? |
| B-V3-04 | O que "etc." inclui nos nichos | Define o catálogo (D-14). Nicho sem diferença concreta repete o problema da tela atual | N3 | Só os três nichos propostos | Baixo | Além de revenda, concessionária e frota de caminhões, quais públicos precisam de tratamento próprio já? Locadora, frota leve, motos, desmanche? E o que muda para cada um? |
| B-V3-05 | Estrutura e dono do porteiro `salesmasters_master.public.empresas` | O onboarding de empresa nova escreve ali. O DDL não está neste repositório | N6 | O script de onboarding não escreve no porteiro; a empresa é criada lá pelo procedimento atual da casa | Alto | Como uma empresa nova é criada hoje no porteiro, e quem faz? |
| B-V3-06 | Quem é o administrador no primeiro acesso de uma empresa nova | O formulário só é editável por administrador. O script de onboarding está quebrado (achado A-07) | N6 | O onboarding cria um administrador com troca de senha obrigatória | Médio | O primeiro administrador é criado pela SoftHam ou pelo próprio cliente? |
| B-V3-07 | Quais campos fiscais são obrigatórios | Inscrição estadual e regime tributário só importam se houver emissão de NF-e | N3, N5 | Opcionais em todos os nichos; a prontidão avisa, não bloqueia | Baixo | Depende da D-10 do v2. Há previsão? |
| B-V3-08 | Finalidade de `subjectCnpjOverride` no envio do certificado | Pode permitir vincular certificado de outro CNPJ (achado A-13) | N4 | O campo é resquício de teste e será recusado fora do modo local | Alto | Esse campo tem uso legítimo em produção? |
| B-V3-09 | O trabalho não commitado compila e passa nos testes? | A D-22 commita esse estado como versão boa | N0 | **RESOLVIDO na N0 (2026-12-09):** `tsc --noEmit` = 0 erros; `vite build` = 0 erros (`index-C5f5e606.js`, 848.71 kB); `npm run test` = **89/89** passando (incluindo `fase15` e `fase16`). | Resolvido | Resolvido |
| B-V3-10 | Logotipo por empresa | Pedido comum em cadastro de empresa. Não há armazenamento de arquivos definido | Fora do escopo | Não entra nesta entrega | Baixo | Entra agora ou depois? Se agora, onde os arquivos ficam? |
| B-V3-11 | Faixa de identificadores das empresas de demonstração | Evitar colisão com identificadores reais do porteiro | N6 | **Definida na N6:** faixa alta reservada `9001..9003` (`demo-niches-catalog.ts` + `seed-demo-niches.mjs` com `--cleanup`) | Baixo | Confirmar se `9001..9003` segue livre no porteiro |
| B-V3-12 | Padrão de cadastro de empresa já existente em outro produto da casa | Evitar reconstruir o que RepOne ou QuickCash já têm (Constituição, art. 5 e 9) | N5 | Não há componente pronto reaproveitável; usa-se `CrudFormSection` | Baixo | Existe uma tela de cadastro de empresa de referência na casa que este formulário deva seguir? |

---

## 3. Achados registrados (não corrigidos neste war game)

Detalhe e evidência na seção 6 do [RELATORIO-GERENTE-v3.md](RELATORIO-GERENTE-v3.md).

| ID | Achado | Tratado na fase |
|---|---|---|
| A-01 | Só uma rota confere papel | **Resolvido na N1** (`authz-roles.ts`, 8 rotas sensíveis + `fase17`) |
| A-02 | Sem tag; ~3.300 linhas não commitadas | **Resolvido na N0** (`1500510` + tag `v1.1-baseline-pre-nichos` no `origin`) |
| A-03 | `clientIp` fora de escopo em `server.ts:561` | **Resolvido na N1** (`publicClientIp` em `/api/v1/public/m/:token/decide` + `fase17`) |
| A-04 | `fase15` e `fase16` fora do `pnpm test` | **Resolvido na N0** (`package.json`) |
| A-05 | Nenhum teste em PostgreSQL real | Parcial na N2 (estação Windows sem Docker/Postgres local; runner + `pg_class` RLS+FORCE verificados na N0 em `renave`) |
| A-06 | Sem executor nem reversão de migrations | **Resolvido na N2** (`scripts/run-migrations.mjs` + `010...down.sql` + `fase18`) |
| A-07 | `onboard-tenant.mjs` quebrado | **Resolvido na N6** (`scripts/onboard-tenant.mjs` exige `--uf`, valida CNPJ/CNAE/nicho, nunca escreve em `salesmasters_master`, exige `--confirm-apply`, cria `deve_trocar_senha=TRUE` + `fase21`) |
| A-08 | Erro de leitura vira `FROTA` | **Resolvido na N1** (`getCompanySettingsPg` propaga erro + `fase17`) |
| A-09 | CNAE e UF com duas fontes | **Resolvido na N4** (`company-profile-service.ts` sincroniza `dealer_cnae_principal` e `dealer_uf` com `legal_entities`) |
| A-10 | Um único inquilino de demonstração | **Resolvido na N6** (catálogo de 3 empresas demo `9001..9003` em `demo-niches-catalog.ts` + `scripts/seed-demo-niches.mjs` com `--cleanup` + `fase21`) |
| A-11 | Protocolos RENAVE simulados sem aviso | **Resolvido na N5** (selo `RENAVE · Homologação (Simulado)` em `RenaveDealerDashboardView.tsx`, `GarageStockCrud.tsx` e `GarageOperationsViews.tsx`) |
| A-12 | Testes de frontend por texto | Convivência; ver armadilha 7 do war game |
| A-13 | `subjectCnpjOverride` | **Resolvido na N4** (bloqueado fora de `NODE_ENV=test` + validação `CNPJ_MISMATCH` em `certificate-vault.ts`) |
| A-14 | Gaveta do celular ignora o perfil | **Resolvido na N5** (`renderSidebarContent()` em `App.tsx` derivado de `repOneCategories` / `enabledModules`, verificado em 390×844) |

---

## 4. Log de mudanças de versão

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v1 | 2026-12-08 | Plano da Fase 1 (multas e compliance da frota) | Plano inicial |
| v2 | 2026-12-09 | Perfil duplo `FROTA` + `GARAGEM_RENAVE`; D-07 aprovada | Entrada do público de garagens |
| v3 | 2026-12-09 | Cadastro da empresa, certificado em Configurações, catálogo de nichos com efeito concreto; D-13 a D-24 abertas | A direção avaliou o seletor do v2 como vago e pediu cadastro completo; a análise encontrou falhas de papel e de proteção de versão |
