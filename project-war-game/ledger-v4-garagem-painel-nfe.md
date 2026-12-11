# Ledger de Decisões e Bloqueios — War Game v4 (Módulo Garagem: painel e NF-e)

- **Versão:** `v4` (2026-12-10). Preserva os ledgers v1, v2 e v3 intactos.
- **Regra de ouro:** nenhuma decisão `D-*` é tomada pela IA. A Metade 2 (fase G0 em diante) só começa com aprovação escrita da direção registrada abaixo.
- **Credenciais:** nenhuma credencial externa nova de G0 a G7 e na G9. A G0 precisa de consultas somente leitura no banco `renave`. A G8 (emissão) precisa de credenciais de homologação do provedor, entregues pelo cano opaco (PLY-006 §5), e só abre com decisão própria.

---

## 1. Decisões estratégicas abertas (`D-25` a `D-36`) — GATE HUMANO

A opção (a) é sempre a recomendada.

| ID | Decisão | (a) Recomendada | (b) | (c) | Status | Aprovação |
|---|---|---|---|---|---|---|
| D-25 | Proteção da versão antes da G0 | Commit de `docs/nfe-veiculos-novos-usados-app-renave.md` e tag `v1.2-baseline-pre-painel-nfe`, com testes, `tsc` e build verdes. **Exige "pode"** | Só a tag, deixando o doc fora do repositório | Seguir sem tag | aprovada (a) | Direção (2026-12-10) |
| D-26 | Gráfico de histórico do painel, hoje fabricado | Retirar já. Volta na G5 com série real, montada pelas datas de venda | Manter com o selo "ilustrativo" | Manter como está | aprovada (a) | Direção (2026-12-10) |
| D-27 | Nota de saúde (0–100) | Trocar por quadro de regularidade: contagem de pendências críticas, de avisos e do que falta para operar. Sem pesos, sem "ÓTIMO", sem meta fixa | Manter a nota, com a fórmula visível e "sem dados" quando a loja estiver vazia | Manter como está | aprovada (a) | Direção (2026-12-10) |
| D-28 | Regra de entrada de card no painel | Todo número com fonte, fórmula e período. Faixas de aging e metas são configuradas pela loja; sem configuração, o card pede a configuração. Nenhum benchmark no código | Aceitar faixas iniciais sugeridas pelo sistema, editáveis | | aprovada (a) | Direção (2026-12-10) |
| D-29 | Botão "Avaliar / Aptidão" do painel, que hoje grava "sem débitos, sem gravame" sem consulta | Retirar o atalho. A aptidão passa a ser declaração explícita na ficha, com origem da informação, autor e data, até existir integradora | Manter o atalho, com confirmação e aviso | | aprovada (a) | Direção (2026-12-10) |
| D-30 | Dados novos do veículo (migration 011) | Aprovar colunas opcionais de data de entrada, data de pronto para venda, data de venda e preço anunciado, mais o histórico de remarcação | Painel só com o que já existe, sem aging, giro nem período | | aprovada (a) | Direção (2026-12-10) |
| D-31 | Painel por tipo de loja | Mesmos cards-base para revenda e seminovos de concessionária; tipo declarado no cabeçalho; estoque próprio e consignado em linhas separadas; nenhum card de zero-quilômetro | Um painel distinto por nicho | Painel único, sem declarar o tipo | aprovada (a) | Direção (2026-12-10) |
| D-32 | Caminho da NF-e. **Fecha a D-10 do v2** | Agora: vincular a nota à operação, importar o XML autorizado e conciliar, **sem emitir**. A emissão fica para a fase G8, condicionada | Emitir já, pelo MeuDFe | Emitir já, direto na ACBr, pelo Frotas 360 | aprovada (a) | Direção (2026-12-10) |
| D-33 | Provedor de emissão. **Só precisa ser decidida antes da G8** | MeuDFe como serviço fiscal interno da casa, se ele puder expor emissão a partir de outro produto no prazo necessário (B-V4-03). Mantém um único núcleo fiscal, como pedem ADR-001 e ADR-006 | ACBr API direto pelo Frotas 360, reaproveitando o emissor de referência da casa e revisando ADR-001 e ADR-006 | Provedor de mercado | aprovada (b) | Direção (2026-12-10): "MeuDFe é referência; usar tudo que puder de lá" (interpretação; confirmar) |
| D-34 | Tela fiscal de demonstração (`GarageNfeFiscalView`) | Fica no ar com as correções da G1 e o selo "Demonstração — não emite nem valida nota fiscal", até a G7 substituí-la | Sai do menu até a tela real existir | Manter como está | aprovada (a) | Direção (2026-12-10) |
| D-35 | Aprovação da matriz fiscal | Nenhuma regra nasce aprovada. Aprovação por `ADMIN`, informando nome e registro profissional do contador e a data, com versão, vigência e evento WORM. Operação fiscal sem regra aprovada não segue | Novo papel `CONTADOR`, com login próprio, que aprova | | aprovada (a) | Direção (2026-12-10) |
| D-36 | Guarda do XML importado | No PostgreSQL, em tabela própria com RLS + FORCE, por cinco anos | Armazenamento de objetos da casa, com o banco guardando só a referência | | aprovada (a) | Direção (2026-12-10) |
| D-37 | Papel de migração do banco `renave` em lugar do `webadmin` (recado do Supervisor, 10/12; decisão do Hamilton). **Bloqueia a G2** | Criar um dono das migrações só do schema `frotas` (sem SUPERUSER, sem BYPASSRLS, sem acesso a outros bancos), transferir a posse das tabelas de `frotas` e de `public.schema_migrations`, e um leitor do porteiro só com `SELECT` em `public.empresas`. Criados uma vez com o `webadmin` e a direção presente, com teste de isolamento e rollback. Preenchimento da 011 por laço de empresa com `set_config`, com trava de contagem antes e depois | Manter o `webadmin` só para a 011 e criar os papéis depois da troca de senha | Não aplicar a 011 até a troca | aprovada (a) | Direção (2026-12-10) |

> **Formato de aprovação:** `Aprovo D-25 a D-36 conforme recomendação (a). Registre no ledger. Não implemente ainda.`
> Para liberar só a fase G1: `Aprovo D-25, D-26, D-27, D-29 e D-34 conforme (a).`

### Decisões de versões anteriores que continuam abertas

| ID | Tema | Efeito no v4 |
|---|---|---|
| D-08 (v2) | Marca e domínio do perfil garagem | Nenhum |
| D-09 (v2) | Integradora RENAVE parceira | O RENAVE segue simulado. A conciliação declara essa via como simulada |
| D-10 (v2) | Origem da NF-e e emissor | **Substituída pela D-32** |
| D-11 (v2) | Custos de preparação em consignados | Nenhum; consignação está fora deste plano |

---

## 2. Bloqueios e indefinições

| ID | O que falta | Por que importa | Fase | Suposição temporária | Risco de assumir errado | Pergunta à direção |
|---|---|---|---|---|---|---|
| B-V4-01 | Contador da loja piloto | Só ele aprova a matriz fiscal. Sem contador, nenhuma regra vale | G6, G8 | A matriz fica em rascunho; nenhuma regra aprovada | Alto na G8; baixo até a G7 | Quem é o contador que vai validar a matriz, e a casa tem contador parceiro? |
| B-V4-02 | UF e regime tributário das primeiras lojas | Definem quais linhas da matriz vêm primeiro e quando IBS e CBS passam a valer | G6, G8 | Pernambuco e Simples Nacional, que são os padrões dos dados de demonstração | Alto na G8 | Em que UF e regime estão as lojas do piloto? |
| B-V4-03 | O MeuDFe pode expor emissão para outro produto? | Define a D-33. Pelo contexto do Corpus, hoje ele não emite a partir de vendas de outro sistema | G8 | Não pode, por enquanto | Alto na G8 | Quem decide pelo MeuDFe, e em que prazo ele teria uma interface de emissão? |
| B-V4-04 | A conta da casa na ACBr pode ser usada por este produto? | Alternativa da D-33: créditos, CNPJs cadastrados, contrato | G8 | Não verificado | Médio | A conta ACBr cobre outro produto e outros CNPJs? |
| B-V4-05 | CNPJ alfanumérico: já vale para emitentes? Qual nota técnica rege a chave? | A validação atual descarta letras e recusaria uma chave válida | G3 | A leitura da chave aceita letras nas posições do emitente; o cálculo do dígito segue a nota técnica quando confirmada | Médio | Alguém confere a nota técnica vigente antes da G3? | **Atualização G3 (2026-12-10):** a leitura da chave aceita `[0-9A-Z]` no emitente; para chave com letra o DV devolve `NAO_VERIFICADO_ALFANUMERICO` (nem aprova, nem reprova). **PROVISÓRIO: DV alfanumérico NÃO verificado**; falta confirmar a nota técnica vigente.
| B-V4-06 | Marco de "entrada no estoque" | Compra, chegada física ou fim da preparação mudam o aging. O especialista manda declarar | G2, G3 | Dois campos: data de entrada e data de pronto para venda. A loja escolhe qual o painel usa | Baixo | Qual marco as lojas usam hoje? |
| B-V4-07 | Faixas de aging | O especialista proíbe faixa "de mercado" | G5 | Nenhuma faixa padrão; o card pede a configuração (D-28) | Baixo | Confirmada pela D-28 |
| B-V4-08 | Contagem física do pátio | É a quarta via da conciliação. Sem ela, são três | G6 | Via "não informada"; a tela declara três vias | Baixo | As lojas fazem contagem física? Entra em fase futura? |
| B-V4-09 | A migration 010 foi aplicada na nuvem? | A 011 depende dela. O relatório da N7 dizia que ainda não | G0, G2 | Não aplicada | Alto | A 010 já foi aplicada? Se não, aplica-se junto com a 011? **RESOLVIDO (2026-12-10, consulta somente leitura com autorização da direção):** a migration `010` está aplicada no banco `renave` (consta em `public.schema_migrations`; colunas `email_fiscal` e `nfe_issuer_provider` existem em `legal_entities`). A 011 pode partir dela. Não bloqueia mais a G2 |
| B-V4-10 | Há loja real usando o módulo garagem? | Se houver loja com mais de 100 operações, o Livro já está cortado para ela | G0 | Só a empresa 135 e as demonstrações 9001 a 9003 | Alto | Alguma loja real já opera o módulo? **RESOLVIDO (2026-12-10, consulta somente leitura):** existe uma única empresa no banco, a 135 (SoftHam Frotas 360 Homologacao Ltda), com 4 veículos e 5 operações. Nenhuma loja real e nenhuma operação acima de 100: o Livro do art. 330 não está cortado para ninguém hoje. As demonstrações 9001 a 9003 não estão no banco (seeds não aplicados na nuvem) |
| B-V4-11 | Série histórica começa vazia | Sem datas de venda antigas, o gráfico só mostra o que for registrado daqui em diante, mais o que for derivável das operações gravadas | G5 | Aceito: meses sem dado não aparecem | Baixo | Tudo bem o histórico começar curto? |
| B-V4-12 | CFOPs divergentes entre as fontes internas | Devolução (5.202 nos docs, 1.202 na tela e na base da casa); zero-quilômetro (5.101 nos docs); transferência (5.151 nos docs) | G6, G8 | Nenhum CFOP vale antes da matriz aprovada | Alto na G8 | O contador confirma os três casos para a UF do piloto? |
| B-V4-13 | Validação do especialista de revenda | O pacote se declara conteúdo E1 e encanamento E0 | Todas | Usado como método; nenhum parâmetro dele vira código | Médio | Quem faz o gate do pacote (Guardião, direção ou parceiro do ramo)? |
| B-V4-14 | Expectativa criada pela tela de demonstração | Se já foi mostrada a clientes, retirar itens na G1 exige comunicação | G1 | Não foi mostrada fora da casa | Médio | A tela fiscal ou o painel já foram apresentados a algum cliente? **RESPONDIDA pela direção (2026-12-10): o sistema nunca foi apresentado a ninguém.** A G1 não exige comunicação a clientes |
| B-V4-15 | Origem da aptidão | Hoje é declaração. Rede de vistoria, DETRAN ou integradora podem fornecer o dado | G1 | Declaração manual com origem, autor e data (D-29) | Baixo | Há previsão de fonte automática? |
| B-V4-16 | Leitor de XML | O Node não traz um. A regra do v3 veda dependência nova sem decisão | G6 | Uma biblioteca de leitura de XML, com entidades externas desligadas, aprovada junto com a D-32 | Médio | Aprova uma dependência para ler XML? A alternativa é extração própria, mais frágil **RESOLVIDO (2026-12-10):** `fast-xml-parser` 5.9.3, mesma versão do MeuDFe, leitura reforçada (adendo 02 §4). |
| B-V4-17 | Tamanho e retenção do XML no banco | Cinco anos de XML por loja | G2 | **PROPOSTA (G2, pendente de confirmação da direção):** limite de 1 MiB por arquivo (restrição `chk_fdx_size` na 011; a SEFAZ limita a mensagem de envio a 500 KB). Estimativa: 20 KB × 100 notas/mês × 60 meses ≈ 120 MB por loja antes da compressão TOAST | Baixo | Confirma 1 MiB e o volume de 100 notas por loja por mês? |

---

## 2b. Adendo 01 (auditoria do `revisor` antes da G2)

Parecer: **reprovado para a G2** até D-37 e a estratégia de preenchimento sob FORCE. Instruções em `war-games/war-game-v4-addendum-01-auditoria-pre-G2.md`. Pendências novas: três consultas somente leitura com "pode" (duplicidade de chaves; `schema_migrations` com `scope`; `rolsuper`/`rolbypassrls` do papel aplicador); D-31 passa a gate da G5; B-V4-16 passa a gate da G6.

### Consultas somente leitura do adendo 01 (2026-12-10, com "pode" da direção)

- **Chaves de NF-e repetidas:** nenhuma (4 chaves de entrada e 2 de saída em veículos; 4 em operações; nenhuma repete, nem entre entrada e saída). **Unicidade total `(empresa_id, chave)` pode ser aplicada.**
- **`schema_migrations`:** 11 linhas; só a 010 usa o formato novo (`version='010'`, com `filename`); as anteriores têm nomes variados e `filename` nulo. Nenhuma linha casa com `011`: a 011 entrará como pendente e se registrará como `'011'`.
- **Papel aplicador atual:** `webadmin`, superusuário com `BYPASSRLS`. Dono das 26 tabelas de `frotas`, do schema `frotas` e de `public.schema_migrations`.
- **Papéis existentes:** `frotas_app` (sem privilégio), `masterfisher_app` e `masterfisher_migracao` (modelo da casa, de outro produto). **Não existe papel de migração do Frotas 360**: a D-37 o cria.
- Tudo lido em transação `READ ONLY`, sem impressão de credenciais.

## 2c. Adendo 02 (emissão própria, MeuDFe como referência)

Instrução da direção em 2026-12-10: *"nossa missão é entregar o pacote completo ao cliente; o MeuDFe é só referência; use tudo que puder de lá"*. Detalhe em `war-games/war-game-v4-addendum-02-emissao-propria.md`.

- **D-32 (alterada):** de "vincular, importar e conciliar agora; emitir depois" para **emitir no Frotas 360** (homologação até o "pode"). Importar XML segue existindo.
- **D-33:** aprovada **(b)**, ACBr direto reaproveitando o MeuDFe. Fica descartado o MeuDFe como serviço (não tem acesso entre sistemas).
- **Princípio (2026-12-10): o fiscal serve a TODOS os nichos** — módulo próprio `FISCAL`, rotas em `/api/v1/fiscal/`, núcleo neutro (adendo 02 §0).
- **G8 promovida** de condicional a compromisso, dividida em G8a (infraestrutura ACBr), G8b (builder e três cenários) e G8c (eventos).

| ID | Decisão | Recomendação | Status |
|---|---|---|---|
| D-38 | Onde mora o certificado quando a emissão passa por ACBr | Cofre A1 atual guarda o `.pfx` cifrado; envio à ACBr na hora do cadastro, senha só em memória, nunca gravada | aprovada (a) — Direção (2026-12-10) |
| D-39 | Trava de produção | Ambiente por empresa em tabela, padrão homologação, produção só com `NFE_ALLOW_PRODUCTION` ligada, só ADMIN, confirmação em duas etapas, evento WORM; ignora `ACBR_AMBIENTE` do `.env` | aprovada (a) — Direção (2026-12-10) |
| D-40 | Série da NF-e | Série própria por empresa, configurável (evita a 539 de sistema legado); valor da loja e do contador | aprovada (a) — Direção (2026-12-10) |
| D-41 | Quando a nota é emitida no fluxo da garagem | Operação gera a prévia; transmissão é ato explícito; RENAVE só depois da autorização | aprovada (a) — Direção (2026-12-10) |

| ID | O que falta | Fase | Observação |
|---|---|---|---|
| B-V4-20 | Vínculo genérico do documento fiscal a bens de outros nichos (ex.: `frotas.vehicles` da transportadora). A 011 só tem FK composta com `renave_stock_vehicles` e `renave_operations_queue` | G7 | Documento sem vínculo para nichos que não sejam garagem; migration 012 com `subject_type`/`subject_id` | Médio | Aprova a 012 quando a transportadora precisar vincular nota a veículo? |
| B-V4-21 | Emissão de **CT-e (57) e MDF-e (58)** para o nicho transportadora: está dentro do pacote entregue ao cliente? A transportadora dificilmente emite NF-e (direção, 2026-12-10). Hoje o plano emite só NF-e (garagem); a G6 reconhece, importa e concilia os três modelos | Fora do v4 atual | Não está no plano; o MeuDFe tem CT-e e MDF-e em produção (CT-e OS travado por credenciamento) | Alto para o cliente transportadora | Emitir CT-e e MDF-e entra no pacote, e em que prazo? Seria um war game próprio, reaproveitando o MeuDFe |
| CRED-F01 | Credenciais de **homologação** da ACBr com escopo `nfe` | G8a | Pelo cano opaco. Histórico do MeuDFe: 403 em 20/09, depois atribuído à credencial local; NF-e em homologação autorizada em 27/07 |
| CRED-F02 | Certificado A1 **de teste** de CNPJ credenciado como emissor de NF-e na SEFAZ da UF da loja | G8a | O da M&M no MeuDFe venceu em 05/08/2026 |
| CRED-F03 | CNPJ de homologação com inscrição estadual ativa | G8a | Emitente de teste |
| B-V4-18 | Série inicial da NF-e e quem a define | G8a | Contador da loja |
| B-V4-19 | CNAE `4511-1/01` (varejo de automóveis novos) não está na lista aceita pelo RENAVE segundo o manual do concorrente; cada loja confere o cartão CNPJ | G9 | Herdado da nota do Supervisor no MeuDFe |

## 3. Achados registrados (não corrigidos neste war game)

Detalhe e evidência na seção 6 do [RELATORIO-GERENTE-v4.md](RELATORIO-GERENTE-v4.md). Numeração continua a do v3.

| ID | Achado | Tratado na fase |
|---|---|---|
| A-15 | Gráfico de histórico fabricado | G1 (D-26) — **resolvido na G1 (2026-12-10)** |
| A-16 | Seletor de período decorativo | G1; volta funcional na G5 — **resolvido na G1 (2026-12-10)** ; **G5 (2026-12-10): seletor real** (30 dias, 90 dias, ano corrente; America/Sao_Paulo), refaz `GET /panel?from&to`; nao verificado no navegador |
| A-17 | Nota de saúde premia loja vazia; checklist com itens sempre verdes | G1 (D-27) — **resolvido na G1 (2026-12-10)** |
| A-18 | Aptidão em um clique, sem consulta | G1 (D-29) — **parcial na G4 (2026-12-10)**: API exige origem, autor do token e data do servidor, grava nas colunas de aptidão da 011 (sem padrão APTO); clique da UI pede a origem por caixa de seleção provisória; ficha de aptidão completa na G5/G7 ; **G5 (2026-12-10): ficha** troca o `window.prompt` por SELECT real de origem + debitos e gravame explicitos + confirmacao e erro tratado; rotulo "Declarar aptidao"; painel sem atalho; nao verificado no navegador |
| A-19 | "RENAVE Integrado · Regular" com protocolos simulados | G1 — **resolvido na G1 (2026-12-10)** |
| A-20 | Margem bruta sem período rotulada como líquida; "giro" sem cálculo | G1; cálculo real na G4 e G5 — **parte da G1 resolvida (2026-12-10)**; o restante segue na fase indicada ; **G5 (2026-12-10): painel sobre a API da G4** (margem do periodo, giro, rotulos sem "Margem Liquida"/"Giro Extra"); grafico mensal NAO implementado (payload sem serie) |
| A-21 | Rosca mistura custo e preço de venda | G1 — **resolvido na G1 (2026-12-10)** ; **G5 (2026-12-10): Composicao do patio** so patio, so custo, por marca (payload), rotulos por props do `OrganDonutChart` |
| A-22 | Lista de pessoas enviada ao painel | G4 — **painel novo (/panel) sem pessoas; PENDENTE**: /overview ainda traz people porque GaragePeopleCrud.tsx e GarageOperationsViews.tsx dependem dele; retirar na G5 junto com a migração dessas telas |
| A-23 | Livro do art. 330 cortado em 100 operações | G4 — API nova completa; rota antiga (`/electronic-book`) corrigida na G4-fix (2026-12-10): /book, /book/export e /electronic-book devolvem todas as operações, consulta sem LIMIT |
| A-24 | Duas fontes de prontidão | G4 ; **G5 (2026-12-10): card Regularidade de hoje** usa so `prontidao.resumo` da API (sem nota/escore); `/overview` deixou de alimentar o painel; A-22 segue pendente (telas de pessoas) |
| A-25 | Regras fiscais pré-aprovadas; aprovação sem gravação | G1 (retira); G6 e G7 (constrói) — **parte da G1 resolvida (2026-12-10)**; **G6 (2026-12-10): API da matriz com rascunho, aprovação só ADMIN com contador e CRC, versionamento, imutável depois de aprovada, revogação com motivo e WORM; sem regra aprovada a resposta é `semRegraAprovada`**; a tela fica na G7 |
| A-26 | "XSD 4.00 OK" e "Pronto MeuDFe" por clique | G1 — **resolvido na G1 (2026-12-10)** |
| A-27 | "Conciliado ✓" sem comparação | G1 (rótulo); G6 (conciliação real) — **parte da G1 resolvida (2026-12-10)**; **G6 (2026-12-10): `GET /api/v1/fiscal/reconciliation` compara operação x documento x registro declarado, mostra os dois valores da divergência e declara as vias sem dado; a tela fica na G7** |
| A-28 | CFOP e CST fixos no código da tela | G1 (rótulo de referência); G6 (matriz) — **parte da G1 resolvida (2026-12-10)**; o restante segue na fase indicada |
| A-29 | IBS e CBS a taxa fixa para qualquer regime | G1 — **resolvido na G1 (2026-12-10)** |
| A-30 | "Exportação Contábil & SPED" é CSV do estoque | G1 — **resolvido na G1 (2026-12-10)** |
| A-31 | Chave sem unicidade e sem conferência de emitente, número e data | G2, G3, G6 — **G6 (2026-12-10): chave genérica (55/57/58) com DV, unicidade por empresa (409), número e série conferidos contra a chave (422), pertinência do emitente/partes por modelo** |
| A-32 | NF-e em veículo próprio descartada em silêncio | G6 — **G6 (2026-12-10): a entrada devolve `avisos` e o vínculo de nota de entrada a veículo próprio avisa; a nota não é gravada na entrada própria (decisão conservadora)** |
| A-33 | Modo local diverge do PostgreSQL na venda | G4 e G6 — **G6 (2026-12-10): entrada e venda gravam o documento declarado nos dois modos (PG no mesmo commit, com SAVEPOINT; local por gancho); paridade local x PG provada por pool simulado (sem banco real)** |
| A-34 | CFOPs divergentes entre fontes internas | G6 (matriz); G9 (devolutiva) |
| A-35 | Ações rápidas do painel sem tratamento de erro | G1 — **resolvido na G1 (2026-12-10)** |

---

## 4. Log de mudanças de versão

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v1 | 2026-12-08 | Plano da Fase 1 (multas e compliance da frota) | Plano inicial |
| v2 | 2026-12-09 | Perfil duplo `FROTA` + `GARAGEM_RENAVE` | Entrada do público de garagens |
| v3 | 2026-12-09 | Cadastro da empresa e catálogo de nichos; executado de N0 a N7 | Seletor do v2 avaliado como vago |
| v4 | 2026-12-10 | Painel da garagem e módulo de NF-e; D-25 a D-36 abertas | Pedido da direção de análise do painel, dos cards e das regras de NF-e; a análise encontrou conteúdo fabricado nas duas telas |
| v4 (G3) | 2026-12-10 | G3 domínio puro entregue (5 módulos em `packages/shared-domain/src/`); B-V4-05 segue provisório | Execução da fase G3; relatório em `outputs/fases/G3.md` |
| v4 (G4) | 2026-12-10 | G4 API do painel entregue (renave-dealer-panel.ts); B2 (filtro local PENDING/QUEUED/SENT) corrigido para PENDENTE/ENVIADA; A-18 parcial, A-22 pendente, A-23 resolvido; "retido" = ESTOQUE_VINCULADO segue provisório | Execução da fase G4; relatório em outputs/fases/G4.md |
| v4 (G4-fix) | 2026-12-10 | Correções do parecer do revisor: Livro completo na rota antiga, B2 no PG (PENDENTE/ENVIADA), aptidão com booleanos obrigatórios e origens declarativas, datas estritas, custo de compra 0 = sem dado, 153 testes verdes. Capital parado: **pendente de decisão da direção — parâmetro próprio exige migration 012** (hoje `precisaConfigurar: true`) | Execução da G4-fix; relatório em outputs/fases/G4.md |
| v4 (RENAVE-fechamento) | 2026-12-10 | Direcao aprovou: (1) migration 012 (vinculo generico documento fiscal x ativo + limite de capital parado), aplicada; (2) precedencia das datas INFORMADA > NOTA_FISCAL > DERIVADA (Q1 resolvida; funcao pura resolveGarageDate nos 4 pontos de escrita; nenhum codigo escreve NOTA_FISCAL ainda); (3) grafico mensal (serieMensal, mes civil de Sao Paulo, sem dado nao vira zero); (4) A-22 resolvido: GET /renave-dealer/people e /overview sem people. Conferencia visual feita em 2026-12-10 (servidor em memoria, Chrome, 390 px emulado): grafico com 4 meses e valores conferidos contra o seed, sem rolagem horizontal, tema escuro ok, loja vazia mostra Sem vendas no periodo. CT-e/MDF-e e emissao (G8), troca da senha do webadmin/papeis (D-37) e migracao TyresControl ficam para depois do RENAVE 100% | Pedido da direcao: "sigo sua recomendacao"; verificado no banco real (empresa 135, frotas_app, transacao desfeita) |
| v4 (G7) | 2026-12-10 | G7 telas do modulo Fiscal para todos os nichos (Documentos, Regras fiscais, Conciliacao) entregues e conferidas no navegador a 390 px (servidor em memoria; ADMIN, OPERATOR e empresa de frota): sem rolagem lateral da pagina, tabelas viram cartoes abaixo de md com as acoes sempre visiveis, matriz sem nenhum CFOP/CST sugerido, aprovacao exige contador e vigencia nao retroativa, operador sem acoes de aprovar/revogar. Pendente: decidir o destino da GarageNfeFiscalView (G1), que ainda tem constantes de CFOP/CST de demonstracao e duplica o item Fiscal no menu da garagem; emissao e previa ficam na G8 | Execucao da fase G7; conferencia visual feita pelo orquestrador |
| v4 (reauditoria) | 2026-12-10 | Revisor: APTO COM RESSALVAS; ressalvas tratadas: (N1) direcao divergente nao bloqueia mais a operacao do RENAVE (aviso + vinculo nao feito), cadastro manual recusa nota de terceiro como SAIDA, rota ADMIN de correcao de direcao com migration 013 (gatilho so permite com 5 travas) APLICADA; (N2) conciliacao por operacao (factId op:<id>), ciclos antigos com sem dado; (N3/N6) chave padrao da entrada por contagem (_n<k>), chave de outro veiculo = 409; (N4) FOR NO KEY UPDATE; (N5) promocao de XML atualiza campos nao-identidade e trava a linha; (N8/N9) mensagens e corpo nao-objeto = 400. ACHADO DE INFRA (A-36): o banco fica atras de Pgpool-II com balanceamento de leitura (primario + standby, peso 0,5, disable_load_balance_on_write=transaction); depois de ROLLBACK TO SAVEPOINT os SELECTs voltam ao standby sem app.empresa_id e o RLS devolve 0 linhas sem erro (provado: 4 -> 0); corrigido com rollbackToSavepointInTenant (refaz o set_config) e teste que proibe ROLLBACK TO SAVEPOINT solto. Pendentes: motivo da correcao de direcao nao e gravado (decisao da direcao), modo local nao devolve o aviso de direcao, custo de CPU do XML grande, concorrencia real com duas conexoes nao testada, leituras fora de transacao podem ir ao standby (atraso de replicacao) — recomendacao a infra: app_name_redirect_preference_list para o Frotas 360 ler do primario | Verificado no banco real (empresa 135, frotas_app, transacao desfeita): 24/24 |
| v4 (painel Google) | 2026-12-11 | Painel da garagem desenhado no Google AI Studio integrado ao apps/web (components/garage), substituindo o painel reprovado: sem mocks, paginacao no servidor, 11 estados e 4 codigos reais em portugues, selo RENAVE simulado, formulario de parametros portado, 6 defeitos de acabamento corrigidos. API ganhou itens de aptidao pendente e transferencias em aberto (com dias), custoTotalCents, diasNoPatio e contagemPorEstado (servidor calcula). Conferido no Chrome (loja completa, vazia e sem parametros; 1600 px e 390 px; escuro e claro): sem rolagem lateral, sem R$ 0,00, sem valor quebrado; a conferencia achou e corrigiu o donut (pathLength do motion apagava as fatias) e o cockpit abrindo em aba vazia. Dias contam blocos de 24 h (mesma conta do painel), nao dia civil | Pedido da direcao: siga em frente |
| v4 (decisoes 11/12) | 2026-12-11 | Direcao aprovou: (1) o motivo da correcao de direcao vai para a trilha de auditoria (10 a 500 caracteres), com botao Corrigir direcao na aba Documentos so para ADMIN e so em nota digitada sem XML e sem vinculo, e aviso na tela para nao escrever nomes, CPF ou CNPJ; (2) recado a infra sobre o Pgpool fica com o Supervisor da frota SoftHam. A-36 ampliado: adotada a solucao do RepGo/Smallrep (backend/src/lib/pgpool.ts, medida em 2026-08-14) — toda consulta do app leva a dica /*NO LOAD BALANCE*/ (pinPoolToPrimary nas 4 fabricas de pool), cobrindo tambem leituras fora de transacao; provado no banco real em sessao balanceada para a copia: 0 veiculos sem a dica, 4 com. Teste instavel da fase36 (sorteio de numero de nota) tornado deterministico | Verificado no Chrome (modal e correcao de ponta a ponta) e no banco real |
| v4 (publicacao) | 2026-12-11 | Frotas 360 publicado em https://frotas360.softham.com.br (SaveInCloud, no 10.100.53.245, porta 8110, PM2 frota360 com start.mjs e limite de reinicios) seguindo DEPLOY-PASSO-A-PASSO.md. Pacote do commit af66831 (checksum conferido); depois: Node proprio 22.19.0 (SHA-256 oficial; o global segue 22.11), JWT novo gerado no servidor (diferente do da estacao), atalhos de login de demonstracao escondidos em producao (eles preenchiam um CNPJ ficticio inexistente no porteiro), dist limpo (2 MB). /health publico: postgres, postgres-rls, frotas_app; zero reinicios; pm2 save feito. Backups no servidor: frota360.bak-20261211-1025, apps/web/dist.antigo, ecosystem .antigo, .env.bak-*. Pendentes: MASTER_DB_USER ainda webadmin (D-37), VAULT_MASTER_KEY_HEX igual ao da estacao, /health publico expoe banco e papel, CORS *, unico usuario em producao e o ADMIN da empresa 135 | Publicacao conferida pelo orquestrador (leitura no servidor e no dominio) |
