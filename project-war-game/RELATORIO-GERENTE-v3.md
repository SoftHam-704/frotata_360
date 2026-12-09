# Relatório ao Gerente — Análise do aplicativo e plano do Cadastro da Empresa com Seletor de Nicho

- **Data:** 2026-12-09
- **Origem:** War Game v3, Metade 1 (planejamento). Nenhum código, banco, migration ou deploy foi alterado.
- **Documentos irmãos:** [war-game-v3](war-games/war-game-v3-cadastro-empresa-e-nichos.md) (plano por fases para o executor), [ledger-v3](ledger-v3-nichos.md) (decisões e pendências), [success-v3](success-v3-nichos.md) (critérios de pronto).
- **Versões anteriores preservadas:** `war-game-v1.md`, `war-game-v2-dual-profile-renave.md`, `ledger.md`, `ledger-v2-renave.md`.

---

## 1. Em uma página

**O pedido.** O sistema vai atender garagens de revenda, concessionárias e frotas de caminhões. É preciso um formulário de Configurações da Empresa em que o nicho de mercado escolhido de fato governe o sistema. A direção avaliou a tela atual como vaga: sem cadastro da empresa usuária, sem certificado digital, sem objetivo concreto.

**A avaliação está correta, e a causa é estrutural.** A tela atual tem 6 campos e só troca o menu. O cadastro da empresa não existe em lugar nenhum: a tabela `frotas.empresa` guarda apenas CNPJ e razão social. O certificado digital existe, mas em outra tela, sem ligação com as configurações.

**Três coisas precisam ser resolvidas antes de construir o formulário novo:**

1. **A versão boa não está protegida.** Não há nenhuma tag git e há cerca de 3.300 linhas de trabalho não commitado no módulo Garagem. A decisão D-12 do war game v2 (tag de baseline) nunca foi executada.
2. **Só uma rota do backend confere o papel do usuário.** Qualquer usuário logado, mesmo operador, consegue enviar ou revogar o certificado digital e criar ou editar usuários, inclusive administradores. O formulário novo concentra exatamente esses poderes; construí-lo sobre essa falha amplia o problema.
3. **A rede de testes tem furos.** Os testes de configurações e do módulo Garagem não estão na lista do `pnpm test`. Nenhum teste roda contra um PostgreSQL real, e o "26/26 RLS+FORCE" do último commit é uma contagem, não um teste.

**A proposta.** Transformar Configurações no cadastro real da empresa, em cinco abas: Empresa, Endereço e contatos, Certificado digital, Nicho de mercado e Parâmetros do nicho. O nicho passa a ter efeito em seis pontos concretos (módulos, tela inicial, rotas liberadas no servidor, CNAE aceito, lista de pré-requisitos e vocabulário). A regra de entrada no catálogo é: **um nicho só existe se mudar pelo menos uma dessas coisas**.

**O plano.** Oito fases (N0 a N7), todas aditivas, sem apagar nem renomear nada do que existe. As duas primeiras não constroem funcionalidade: protegem a versão atual e fecham a falha de papéis.

**Próxima ação humana.** Aprovar ou ajustar as 12 decisões D-13 a D-24 no [ledger-v3](ledger-v3-nichos.md). Sem isso, a execução não começa. A primeira a destravar é a D-22 (commit e tag do estado atual), que precisa do "pode" explícito.

---

## 2. O que foi analisado, e com que grau de certeza

| Fonte | Como foi lida | Grau |
|---|---|---|
| Docs de `docs/` (visão, arquitetura, 6 ADRs, modelo de dados, compliance, roadmap, alinhamento com o Corpus) | Leitura direta | Verificado |
| `docs/renave-revendas-concessionarias-aplicativo.md` (guia de 598 linhas) | Leitura integral | Verificado |
| `manual-renave.txt`, war games v1/v2, ledgers e success | Leitura direta | Verificado |
| Migrations `001_frotas`, `002`, `008`, `009` | Leitura direta do DDL | Verificado |
| `CompanySettingsView.tsx`, `company-settings-pg.ts`, trechos de `server.ts` (rotas de configurações, certificado, guarda RENAVE) | Leitura direta | Verificado |
| Inventário amplo de backend, banco e frontend | Dois agentes de varredura, com arquivo e linha | Relatado; os 4 achados mais graves foram conferidos à mão |
| Execução de testes, `tsc`, build, consulta ao banco `renave` | **Não feito** (war game não executa nada) | Não verificado |
| `estudos-e-levantamentos/` (2 estudos de 30 KB) | Só busca por termos de público-alvo | Parcial |

Tudo o que este relatório afirma sobre o comportamento do sistema em execução é inferência de leitura de código. O que precisa de execução para ser confirmado está no ledger como pendência da Fase N0.

---

## 3. Retrato do aplicativo hoje

**O que é.** Monorepo TypeScript (pnpm + turbo): API Node 22 sem framework (`apps/api`), portal React + Vite + Tailwind (`apps/web`), PostgreSQL 16 na SaveInCloud (banco `renave`, schema único `frotas`) com isolamento por empresa via RLS + FORCE. 17 commits, fases 0 a 16 mais o bloco 1 do módulo RENAVE de garagens.

**Números (contagem estática, não execução):**

| Item | Valor | Observação |
|---|---|---|
| Tabelas no schema `frotas` | 26 | Todas com `ENABLE` + `FORCE ROW LEVEL SECURITY` no DDL |
| Casos de teste | 89 | 86 na lista do `pnpm test`; os 3 de configurações e garagem ficam fora |
| `apps/api/src/server.ts` | 2.118 linhas | Todas as rotas em um único arquivo |
| `apps/web/src/App.tsx` | 1.234 linhas | 22 telas, sem roteador; navegação por estado local |
| Papéis de usuário | 3 | `ADMIN`, `FLEET_MANAGER`, `OPERATOR` |
| Trabalho não commitado | ~3.300 linhas | 5 arquivos alterados, 5 novos |
| Tags git | 0 | |

**Estado por módulo:**

| Módulo | Estado | Nota |
|---|---|---|
| Login por CNPJ + nome + senha (padrão Alvenar) | Funcional | Empresa resolvida pelo porteiro `salesmasters_master`, banco compartilhado com outros produtos da casa |
| Torre de Controle, multas SNE/NIC, escala, TCO, alertas | Funcional | Núcleo do perfil Frota |
| Link público do motorista (`/m/:token`) | Com defeito provável | Ver achado A-03 |
| Cofre e-CNPJ A1 | Funcional | AES-256-GCM, vinculado a `legal_entities` |
| Auditoria WORM (hash encadeado) | Funcional | |
| Desmobilização 27 UFs | Funcional | Usa o motor de UF e CNAE |
| Garagem: painel, estoque, entrada, venda, pessoas, livro Art. 330 | Funcional, **simulado** | Os protocolos RENAVE são gerados localmente; nenhum adaptador de integradora existe |
| Configurações da empresa | Mínimo | Objeto deste relatório |
| Fluxo de veículo zero-quilômetro | Não existe | A entrada só aceita usado de terceiro e veículo próprio |
| Consignação eletrônica | Não existe | Prevista no v2 (fase R2), não construída |
| Financeiro, emissão de NF-e | Não existe | Fronteira com o MeuDFe (ADR-006); decisão D-10 do v2 aberta |
| App mobile | Só esqueleto | Pastas vazias |
| Cadastro de novas empresas (`scripts/onboard-tenant.mjs`) | Quebrado | Ver achado A-07 |

**Pontos fortes a preservar.** Isolamento por empresa no motor do banco, com quatro trancas (ADR-006). Trilha de auditoria imutável. Cofre de certificado bem construído. Catálogo de componentes de formulário e máscaras já existente (`CrudFormSection`). Motor de UF como dado em tabela, não em código.

---

## 4. O que os docs pedem e o que o código tem

| O que os docs definem | Onde | O que existe no código |
|---|---|---|
| Estabelecimento com CNPJ, razão social, CNAE, objeto social, UF, endereço, status no Credencia, integradora, validade do e-CNPJ | Guia RENAVE, modelo conceitual | `legal_entities` tem só CNPJ, razão, UF, CNAE principal e secundários. Sem endereço, sem Credencia, sem tela |
| "Configurações por estabelecimento: adesão, certificado e validade, integradora, emissor de NF-e, parâmetros por UF e usuários" | Guia RENAVE, telas | Seis campos por empresa; certificado, taxas por UF e usuários em três telas separadas |
| Cada filial é um CNPJ com adesão, certificado e integradora próprios | Guia RENAVE, componentes | O banco suporta vários CNPJs por conta; a configuração guarda um único CNAE e uma única UF |
| Três públicos: transportadoras e frotas, locadoras, lojas multimarcas | Visão de produto | Dois perfis reais (`FROTA`, `GARAGEM_RENAVE`) e um combinado (`HIBRIDO`) |
| Revenda de usados e concessionária de novos têm fluxos diferentes (aptidão e ATPV-e contra pré-cadastro da montadora) | Guia RENAVE, fluxos | Um perfil só para os dois; sem fluxo de zero-quilômetro |
| CNAE principal compatível, com lista específica; secundário não habilita | Manual RENAVE, Res. 1.026 art. 7º | A tela só barra o código `7490-1/04`; qualquer outro texto é aceito |
| Assistente de adesão: checklist de documentos, leitura do certificado, status no Credencia | Guia RENAVE, recomendação | O painel da garagem tem um checklist de 4 itens; nada disso está em Configurações |
| Middleware `requireBusinessProfile` e perfil no JWT | War game v2, fase R0 | Checagem inline em uma rota; o JWT não leva o perfil |

Há também **docs desatualizados** que podem induzir um executor a erro: `arquitetura_sistema_softham_frotas_360.md` descreve AWS, Next.js e Redis; `modelo_dados_e_multitenancy.md` descreve `tenants` com UUID. A fonte válida para banco é o ADR-006 revisão 3.

---

## 5. Diagnóstico da tela de Configurações atual

Arquivo: [CompanySettingsView.tsx](../apps/web/src/components/CompanySettingsView.tsx), 429 linhas. Tabela: `frotas.company_settings` (migration 008).

| Campo na tela | Efeito real |
|---|---|
| Três cartões de perfil | Trocam o menu e a tela inicial. No servidor, o perfil `FROTA` bloqueia as rotas de garagem |
| Subtítulo do cabeçalho | **Nenhum.** É salvo e não é exibido em tela alguma |
| CNAE principal | Alimenta um item do checklist do painel da garagem. Só o código `7490-1/04` é recusado |
| UF da loja | Escolhe a linha de taxas no painel da garagem. Se vazio, o sistema assume `PE` |
| Integradora RENAVE | Aparece no checklist; nenhuma integração real depende dela |
| Exibir custos de preparação | **Nenhum** efeito encontrado em tela |

**Problemas de desenho:**

1. **Não é um cadastro.** Não há nome fantasia, inscrição estadual, endereço, telefone, e-mail, responsável legal nem regime tributário. A própria tela informa que trocar o ramo "apenas altera o menu e a tela de boot".
2. **Certificado fora do lugar.** O envio do e-CNPJ A1 está no menu "Cofre e-CNPJ A1". Quem configura a empresa não encontra o certificado ali.
3. **Duas fontes para CNAE e UF.** O valor digitado em Configurações vai para `company_settings`; o cofre e o motor de desmobilização usam `legal_entities`. Nada sincroniza os dois.
4. **Revenda e concessionária fundidas** em um cartão único, embora o fluxo regulatório e o CNAE sejam diferentes.
5. **"Híbrido" como terceira opção** em vez de combinação. Cada novo nicho exigiria novas opções combinadas.
6. **Regra do perfil repetida** em quatro pontos do `App.tsx`. A gaveta de menu do celular ignora o perfil e mostra sempre o menu de frota.
7. **Falha silenciosa.** Se a leitura das configurações der erro no banco, o sistema devolve o padrão `FROTA` sem avisar. Uma garagem abriria como transportadora.
8. **Não usa os componentes da casa.** A tela foi escrita com campos crus, fora do padrão `CrudFormSection` usado nos demais cadastros.

---

## 6. Achados que pedem ação antes da construção

Gravidade: **Crítica** = segurança ou perda de trabalho; **Alta** = quebra funcional ou risco regulatório; **Média** = qualidade.

| ID | Achado | Gravidade | Evidência | Conferido |
|---|---|---|---|---|
| A-01 | Só `PUT /api/v1/settings/company` confere papel. Envio e revogação de certificado, CRUD de usuários (o corpo aceita o campo `role`), taxas por UF e configuração de alertas aceitam qualquer usuário logado | Crítica | `server.ts:620` é a única checagem; rotas em `:1163-1226`, `:1282`, `:1306`, `:853`, `:1619` | Sim, por busca. Não li `certificate-vault.ts` por dentro |
| A-02 | Versão boa sem proteção: zero tags, ~3.300 linhas fora do git | Crítica | `git tag -l` vazio; `git status` | Sim |
| A-03 | A rota pública de decisão do motorista usa `clientIp` na linha 561, mas a variável só é declarada na linha 584, em outro bloco. Em modo PostgreSQL a chamada deve falhar | Alta | `server.ts:561` e `:584` | Sim, por leitura. Não executado |
| A-04 | `pnpm test` não inclui `fase15` (configurações) nem `fase16` (garagem) | Alta | `package.json`, script `test` | Sim |
| A-05 | Nenhum teste roda contra PostgreSQL real. O RLS é testado procurando o texto `FORCE ROW LEVEL SECURITY` nos arquivos SQL | Alta | `tenant-isolation.test.mjs:279-291` | Relatado |
| A-06 | Não há executor para as migrations `001_frotas` a `009`, nem script de reversão. O estado real do banco `renave` não está registrado no repositório | Alta | Único executor: `migrate-tenants.ts`, que aplica só o modelo legado | Sim, por busca |
| A-07 | `scripts/onboard-tenant.mjs` não bate com o banco atual: nomes de coluna errados, `uf` obrigatória ausente, variável de ambiente diferente da usada pela API | Alta | Linhas 58, 105, 115 do script | Sim |
| A-08 | Erro de leitura de configurações vira perfil `FROTA` em silêncio | Alta | `company-settings-pg.ts:166` | Sim |
| A-09 | CNAE e UF com duas fontes sem sincronia | Alta | `company_settings` contra `legal_entities` | Sim |
| A-10 | Garagem em um único inquilino de demonstração (empresa 135), que também guarda a frota. Não há como testar nichos isolados | Média | Seeds | Relatado |
| A-11 | Protocolos RENAVE simulados sem aviso visível de homologação | Alta | `renave-dealer-pg.ts:793`, `:921` | Relatado |
| A-12 | Testes de frontend leem os `.tsx` como texto e conferem trechos. Refatorar `App.tsx` quebra testes sem que haja defeito | Média | `fase5…:450-457` e outros | Relatado |
| A-13 | O envio de certificado aceita `subjectCnpjOverride`. A finalidade não foi verificada; pode permitir vincular certificado de outro CNPJ | A apurar | `server.ts:1286` | Não |
| A-14 | Gaveta de menu do celular mostra menu de frota em qualquer perfil | Média | `App.tsx:777-781` | Relatado |

A-01, A-02 e A-04 viram as fases N0 e N1 do plano. Nenhum deles foi corrigido neste war game.

---

## 7. Proposta: o novo formulário de Configurações da Empresa

Um formulário único, em abas, no padrão visual da casa (`CrudFormSection`, máscaras existentes). No topo, uma **barra de prontidão** mostra quantos itens obrigatórios do nicho escolhido estão atendidos e qual falta.

### Aba 1 — Empresa

| Campo | Regra | Para que serve |
|---|---|---|
| CNPJ | Somente leitura; vem do login | Identidade da empresa. Trocar CNPJ não é edição, é outra empresa |
| Razão social | Obrigatório | Documentos, relatórios, livro eletrônico |
| Nome fantasia | Opcional | Cabeçalho do sistema e mensagens ao cliente |
| Inscrição estadual + "Isento" | Obrigatório para nicho de comércio | Pré-requisito de emissão de NF-e |
| Inscrição municipal | Opcional | |
| Regime tributário | Lista fechada | Emissão fiscal futura |
| CNAE principal (código e descrição) | Obrigatório; validado contra a lista do nicho | Habilitação no RENAVE |
| CNAEs secundários | Opcional | Exceção ITE |
| Encarroçador ou transformador (ITE) | Sim/não | Já existe no banco (`is_ite_bodybuilder`) |
| Marca(s) representada(s) | Só no nicho Concessionária | Identifica a concessão |

### Aba 2 — Endereço e contatos

CEP com preenchimento automático, logradouro, número, complemento, bairro, município, código IBGE, UF. Telefone, WhatsApp, e-mail geral, e-mail fiscal. Responsável legal: nome, CPF, cargo, e-mail, telefone.

A UF passa a ter **uma fonte só** (o estabelecimento) e alimenta o motor de UF, as taxas e o checklist.

### Aba 3 — Certificado digital (e-CNPJ A1)

Reaproveita o cofre existente; não cria armazenamento novo.

- Situação atual: titular, CNPJ do certificado, validade, dias restantes, semáforo.
- Envio de `.pfx`/`.p12` com senha.
- Conferência: o CNPJ do certificado tem de ser o do estabelecimento. Divergência bloqueia.
- Revogação com confirmação em dois passos.
- Aviso do efeito: sem certificado válido, operações externas ficam bloqueadas (art. 30 da Res. 1.026).
- Restrito a administrador, no servidor.

### Aba 4 — Nicho de mercado

Seleção de um ou mais nichos, com um marcado como principal. Ver seção 8.

Ao trocar, a tela mostra **o que muda antes de salvar**: módulos que aparecem e somem, pré-requisitos novos e quantos registros existentes ficam ocultos (nunca apagados).

### Aba 5 — Parâmetros do nicho

Aparece conforme o nicho.

- **Comércio de veículos:** integradora RENAVE indicada, situação no Credencia (lista fechada, atualizada à mão), emissor de NF-e, exibição de custos de preparação, atalho para as taxas por UF.
- **Frota:** atalhos para regras de alerta e canal WhatsApp, que já têm telas próprias.

### O que fica fora desta entrega

Fluxo de zero-quilômetro, consignação eletrônica, emissão de NF-e, integração real com integradora, CRUD completo de filiais, logotipo por empresa, planos e cobrança. O formulário deixa o lugar pronto, sem tela e sem promessa.

---

## 8. O seletor de nicho: catálogo e efeito concreto

**Regra de entrada:** um nicho só entra no catálogo se mudar pelo menos um destes seis pontos. Sem isso, é rótulo, e repete o problema atual.

| Ponto | Onde se aplica |
|---|---|
| 1. Módulos visíveis | Menu do desktop e do celular |
| 2. Tela inicial | Primeira tela após o login |
| 3. Rotas liberadas | Servidor responde 403 a módulo não habilitado |
| 4. CNAE aceito | Validação do cadastro |
| 5. Pré-requisitos | Barra de prontidão |
| 6. Vocabulário | Rótulos (estoque e pátio contra frota e veículo) |

**Catálogo inicial proposto (decisão D-14):**

| | Revenda de usados | Concessionária | Frota e transportadora |
|---|---|---|---|
| Quem é | Garagem, loja multimarcas, seminovos | Concessionária de marca, com novos e seminovos | Transportadora, frota de caminhões, frota corporativa |
| Módulos | Garagem & Vendas; Documentação & RENAVE | Os mesmos; zero-quilômetro sinalizado como indisponível | Operação Executiva; Cadastros de frota; Desmobilização |
| Tela inicial | Painel da Garagem | Painel da Garagem | Torre de Controle 360° |
| Rotas | `/renave-dealer/*` | `/renave-dealer/*` | Rotas de frota |
| CNAE principal | Lista de usados e consignação | Lista de novos | Sem exigência |
| Pré-requisitos | CNAE, e-CNPJ A1 válido, UF, integradora, Credencia | Os mesmos, mais marca representada | e-CNPJ A1 válido, canal WhatsApp, ao menos 1 veículo e 1 motorista |
| Vocabulário | Estoque, pátio, cliente | Estoque, pátio, cliente | Frota, veículo, motorista |
| Diferença para o vizinho | Base | CNAE aceito, campo de marca, zero-quilômetro reservado | Base |

- **Seleção múltipla substitui o "Híbrido".** Um grupo frotista com loja de seminovos marca Frota e Revenda. O valor `HIBRIDO` continua existindo no banco como resultado calculado, para não quebrar o que está pronto.
- **Listas de CNAE por nicho** dependem de conferência na fonte primária (pendência B-V3-03, que vem do diagnóstico de alinhamento de 08/12). Até lá, vale o conjunto que já está em `packages/shared-domain/src/uf-capabilities.ts`.
- **"Etc."** Locadora, frota leve, loja de motos e desmanche não entram agora: nenhum deles tem hoje uma diferença concreta nos seis pontos. A pergunta está no ledger (B-V3-04).
- **Concessionária sem zero-quilômetro** é a decisão D-15: oferecer agora, operando só seminovos e com o limite escrito na tela, ou esconder até o fluxo existir.

**Onde o catálogo mora:** em um único arquivo de domínio (`packages/shared-domain`), lido pela API e pelo portal. Hoje a regra está repetida em quatro pontos do `App.tsx` e em um do `server.ts`.

---

## 9. Modelo de dados proposto

Tudo aditivo: nenhuma tabela ou coluna existente é apagada ou renomeada. É proposta para a especificação da fase N2, não DDL final.

- **Cadastro no estabelecimento.** Estender `frotas.legal_entities` com colunas opcionais (nome fantasia, inscrições, regime, endereço, contatos, responsável legal, situação no Credencia, marcas) e uma marcação de estabelecimento principal. É onde o cofre de certificados e o motor de UF já buscam CNAE e UF (decisão D-13).
- **Nichos na configuração.** Acrescentar a `frotas.company_settings` a lista de nichos ativos e o nicho principal. A coluna `business_profile` é mantida e passa a ser calculada a partir dos nichos, com uma restrição no banco que impede divergência.
- **Fonte única.** `dealer_cnae_principal` e `dealer_uf` deixam de ser digitados; passam a ser lidos do estabelecimento principal e ficam como colunas de compatibilidade.
- **Sem tabela nova**, salvo decisão em contrário. Se houver, segue o padrão de RLS + FORCE das 26 existentes.

---

## 10. Plano em fases

Detalhe completo (ação, reação, contra-ação, critérios de saída e de aborto, orçamento, despacho) no [war-game-v3](war-games/war-game-v3-cadastro-empresa-e-nichos.md).

| Fase | Entrega | Risco | Executor |
|---|---|---|---|
| N0 | Baseline: commit e tag, testes de configurações e garagem na lista, conferência do banco e do build | Baixo | `executor`; checagens no `batedor` |
| N1 | Checagem de papel nas rotas sensíveis; correções A-03 e A-08 | Crítico | `executor`, auditado pelo `revisor` |
| N2 | Migration 010 aditiva, com reversão e primeiro teste em PostgreSQL real | Crítico | `arquiteto` especifica; `executor` escreve; `revisor` audita |
| N3 | Catálogo de nichos e validações como funções puras, com testes | Baixo | `executor` |
| N4 | API de cadastro, nichos e prontidão; guarda por módulo | Alto | `executor`, auditado pelo `revisor` |
| N5 | Novo formulário em 5 abas; menu derivado do catálogo | Médio | `executor` |
| N6 | Migração das empresas existentes, três inquilinos de demonstração, conserto do script de novas empresas | Alto | `executor` |
| N7 | Auditoria adversarial final, verificação visual nos três nichos, atualização dos docs | Crítico | `revisor` |

Cada fase termina com relatório, ledger atualizado e parada. Nenhuma avança sem autorização.

**Custo de modelo.** A varredura fica no `batedor` (Haiku) e a implementação no `executor` (Sonnet). O modelo forte entra em dois pontos: a especificação do schema (N2) e as auditorias do que é crítico (N1, N2, N4, N7).

---

## 11. Decisões que são da direção

Resumo; opções completas no [ledger-v3](ledger-v3-nichos.md).

| ID | Decisão | Recomendação |
|---|---|---|
| D-13 | Onde mora o cadastro da empresa | Estender `legal_entities`, com um estabelecimento principal |
| D-14 | Catálogo inicial e forma de seleção | Três nichos, seleção múltipla com um principal |
| D-15 | Concessionária sem fluxo de zero-quilômetro | Oferecer agora para seminovos, com o limite escrito na tela |
| D-16 | Lugar do certificado digital | Aba dentro de Configurações, reaproveitando o cofre |
| D-17 | Corrigir papéis antes do formulário | Sim, como fase N1 |
| D-18 | Quem pode editar o quê | Só administrador edita cadastro, certificado e nicho |
| D-19 | Preenchimento automático por CNPJ e CEP | Sim, sempre editável e nunca bloqueante |
| D-20 | Um estabelecimento ou vários | Um principal editável agora; filiais em fase posterior |
| D-21 | Troca de nicho com dados existentes | Permitir, ocultar sem apagar, bloquear com operação RENAVE pendente |
| D-22 | Commit e tag do estado atual | Sim, antes de qualquer fase. Exige "pode" |
| D-23 | Como aplicar migrations no banco `renave` | Executor versionado com registro e reversão |
| D-24 | Relação com o porteiro compartilhado | CNPJ e situação somente leitura; o cadastro local não escreve no porteiro |

Do war game v2 continuam abertas D-08 (marca do perfil garagem), D-09 (integradora), D-10 (origem da NF-e) e D-11 (custos em consignados). Não bloqueiam este plano; a D-10 define se o campo "emissor de NF-e" é informativo ou funcional.

---

## 12. O que ainda não se sabe

1. Quais migrations estão de fato aplicadas no banco `renave`.
2. Se toda empresa existente tem uma linha em `legal_entities`. Sem isso, a migração de dados falha.
3. A lista oficial de CNAEs por tipo de estabelecimento, na fonte primária.
4. O que "etc." inclui nos nichos.
5. A estrutura e o dono do porteiro `salesmasters_master.public.empresas`, que não está neste repositório.
6. Se `tsc --noEmit` e o build passam com o trabalho não commitado.
7. A finalidade de `subjectCnpjOverride` no envio do certificado.
8. Quais campos fiscais são obrigatórios, o que depende da D-10.

Cada item está no ledger com a suposição temporária e a pergunta a responder.
