# ledger v6 — adendo 01 (auditoria do plano e HF)

> Complementa `ledger-v6-garagem-balcao.md`, sem substituí-lo. Onde divergirem, vale este. Plano: `war-games/war-game-v6-addendum-01-auditoria-e-hf.md`.
> Nada aqui vira código sem a direção responder. Nenhuma `D-*` é da IA. Formato: `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`
> Versão: adendo 01, 2026-12-11.

## 1. Status das decisões D-64 a D-81

| ID | Status | Observação do adendo |
|---|---|---|
| D-64 | **aprovada (a)** 2026-12-11 | Também cobre a consignação fora (absorve a D-77) |
| D-65 | pendente → **revisada** (D-65r, §3) | Matriz por rota, Livro aberto a todos, consequências da D-83 e da D-84 |
| D-66 | pendente → **revisada** (D-66r) | Compra 0 = custo desconhecido; motivo sem documento |
| D-67 | pendente → **revisada** (D-67r) | Migration 017; espelho obrigatório; só operações efetivas; eventos de pós-venda |
| D-68 | pendente → **revisada** (D-68r) | Operação efetiva; `cancels_operation_id` na 016; desvínculo fiscal; chave de venda por contagem |
| D-69 | **aprovada (a)** 2026-12-11 | Nota de aplicação (achado 3): primeira informação é livre (cadastro e venda); troca é restrita; venda com código diferente do gravado → 409. Não reabre |
| D-70 | pendente → **revisada** (D-70r) | Lista mascarada para todos; ficha; exportação no servidor; Fiscal pela D-87 |
| D-71 | pendente → **revisada** (D-71r) | Colunas de pessoa na 017; CNPJ alfanumérico já na H1 (P7) |
| D-72 | pendente | Migration passa a 018 (D-78r) |
| D-73 | pendente | — |
| D-74 | pendente | Migration passa a 019 (D-78r) |
| D-75 | pendente → **revisada** (D-75r) | Incorpora a P5 |
| D-76 | pendente → **revisada** (D-76r) | Incorpora P1, P2 e P3 |
| D-77 | **coberta pela D-64 aprovada** | Confirmação herdada da R-82 (achado 27); sai da lista de pendentes |
| D-78 | pendente → **revisada** (D-78r) | 016 fila; 017, 018, 019; `lock_timeout`; ensaio fora de horário |
| D-79 | pendente | — |
| D-80 | **aprovada (a)** 2026-12-11 | — |
| D-81 | **aprovada (a)** 2026-12-11 | HF concluída em 2026-12-11; P1–P7 aprovadas na recomendação (a) |

**Respostas da HF aprovadas (a):**
- P1: 30 dias da data da venda, corridos, "estimado — a confirmar".
- P2: venda + 60 "a confirmar", nunca "vencido" até confirmação do advogado ou despachante.
- P3: comunicação de venda = evento separado, com data e comprovante.
- P4: estorno com texto "registro interno" e pedido escrito à integradora.
- P5: importação art. 16 × art. 15 "a regularizar".
- P6: C2, C3, C5, C6 e C7 na H1.
- P7: CNPJ alfanumérico na H1, inclusive a chave NF-e "se aplicável" (aplicabilidade: D-89).

**Plano da H1:** aguardando o registro "Aprovo o adendo 01 do v6 como plano da H1. Não implemente além da H1." e a conferência curta do `revisor`.

## 2. Decisões novas (D-82 a D-91) — GATE

A opção (a) é sempre a recomendada. Status inicial de todas: **pendente**.

| ID | Decisão | (a) Recomendada | (b) | (c) | Consequência de (a) | Libera | Status |
|---|---|---|---|---|---|---|---|
| D-82 | Valor de compra na entrada (achado 4) | Obrigatório e > 0 nas entradas pela tela e pela API, nos dois títulos, porque o registro exige valor (Res. 1.026 art. 15, V "valor da compra"; art. 16, IV "valor do veículo"; `specs/HF-fontes-juridicas-garagem.md:100-101`). No veículo próprio, rótulo "valor do veículo declarado pela loja (art. 16, IV)". 0 continua "sem dado" só no legado e na importação (H5). A trava da D-66 trata 0 como custo desconhecido | Opcional em toda entrada (vazio = sem dado) | Obrigatório só na compra de terceiro (art. 15) | Nenhum número é inventado: é o valor que a norma manda declarar. Fixtures sem valor recebem valor (regra de fixture). (b) descartada: a entrada sem valor não passaria no registro real e o "sem dado" ficaria permanente | H2 (ou H1, se aprovada durante a H1) | pendente |
| D-83 | Papel do login × papel atual (achado 6; token de 8 h, `apps/api/src/infra/security.ts:88`; rotas usam `auth.role`, `server.ts:983`) | Gravação e leitura sensível (ficha com CPF completo, exportações) da garagem releem `role` e `ativo` em `frotas.usuarios` (mesma consulta de `auth-service.ts:329,439`), dentro do `withTenantContext` da rota. Diferente do token ou inativo → 403 "Seu acesso mudou. Entre de novo." Demais leituras seguem o token | Escrever na D-65: vale no próximo login, até 8 h de atraso | Lista de revogação de token ou TTL menor (afeta frota e login) | 1 SELECT a mais por gravação. Rebaixar ou inativar vale na próxima gravação. A frota continua só com o token (pendência herdada, fora do v6) | H2 | pendente |
| D-84 | Papel em empresa com frota e garagem (achado 9; um papel por usuário, `002_frotas_auth_usuarios.sql:21`; módulo por empresa, `server.ts:968`) | Um papel vale para os dois módulos nesta versão. A tela de usuários de empresa com os dois nichos avisa "o papel vale para frota e garagem" e mostra o rótulo duplo ("Encarregado da frota / Gerente da garagem"). Papel por módulo vira war game próprio na primeira empresa híbrida real | Papel por módulo agora (tabela nova usuário × módulo × papel; muda login) | Em empresa híbrida, garagem só para ADMIN | O FLEET_MANAGER da frota é Gerente na garagem e vende abaixo do custo com motivo. Aceito conscientemente: hoje só a 135, com 1 ADMIN (`outputs/fases/H0.md:21`) | H2 | pendente |
| D-85 | Corrigir editando × estornando (achado 11; conciliação compara a linha do veículo com a operação, `fiscal-garage-adapter.ts:154-156`) | O que está gravado na operação (título, valor de compra ou venda, nota nº e chave, vendedor ou comprador, data de entrada ou venda) só se corrige por estorno ou cancelamento + novo registro; o Livro mostra os três. Editável com motivo e trilha: cadastro técnico (versão, anos, cor, km), identidade (placa, RENAVAM, marca, modelo; protegida pela D-88), CRV e código (regra da D-69), preparação (até a H6; depois por lançamentos), preço anunciado. Chassi só antes da entrada (zera a aptidão) | Tudo editável com motivo; conciliação usa o último valor corrigido | Nada editável depois da entrada | Corrigir compra digitada errada exige estorno (ADMIN) e nova entrada; se já vendeu, cancelar a venda antes. O "editar custos" da H3 vira "editar preparação". R-119 recupera por estorno. (b) descartada: o Livro exportado continuaria com o valor errado | H3 | pendente |
| D-86 | App antigo nas rotas de gravação (achado 25) | Padrão do v5 (`server.ts:395-409,1307-1309`): toda rota de gravação da garagem exige o cabeçalho `X-Frotas-App-Version` (já enviado, `apps/web/src/lib/apiClient.ts:33-41`) e o marcador `contratoGaragem` no corpo, com o número do contrato (2 = bloco A). Sem eles → 409 `{ code: 'APP_DESATUALIZADO' }` com `STALE_APP_VERSION_MESSAGE` (`server.ts:400`). O marcador sobe em cada bloco que muda o contrato; a versão do pacote sobe a cada publicação | Comparar a versão do cabeçalho com uma mínima (semver) no servidor | Não tratar (só o aviso de nova versão) | Quem estiver com a aba antiga não grava até atualizar. Testes HTTP recebem o marcador (regra de fixture). Só o cabeçalho não basta: o 1.1.0 já o manda em toda chamada. O 426 da auditoria foi trocado pelo 409 da casa | publicação do bloco A (feito na H2) | pendente |
| D-87 | Fiscal dentro da D-70 (achado 7; `recipientDocument` em `apps/api/src/infra/fiscal-documents.ts:143`, rotas `:844-858` sem conferir papel) | A D-70 cobre o Fiscal: `GET /fiscal/documents` e `GET /fiscal/documents/:id` devolvem documento de pessoa física mascarado para OPERATOR (CNPJ inteiro), em todos os nichos. Entra na H2 com teste e conferência das telas do Fiscal | Fiscal fora da D-70, com o risco aceito e registrado | Fiscal só para ADMIN e FLEET_MANAGER (OPERATOR perde a leitura) | A H2 toca `fiscal-documents.ts` (exceção nomeada à instrução 8 do executor). OPERATOR de frota também passa a ver CPF mascarado no Fiscal | H2 | pendente |
| D-88 | Identidade do veículo no Livro (achado 12; o Livro faz JOIN com a linha atual, `renave-dealer-pg.ts:1348-1352`) | Retrato (chassi, placa, marca, modelo) em cada operação, gravado por gatilho `BEFORE INSERT` na 016 a partir da linha do veículo (autoritativo). As operações existentes são preenchidas com a identidade atual, o que é exato porque nenhum UPDATE altera identidade hoje (`renave-dealer-pg.ts:836,972,1123,1197,1233,1403`). O Livro lê o retrato | Proibir editar identidade depois da primeira entrada (só por estorno) | Aceitar o Livro com a identidade atual | +4 colunas e 1 gatilho na 016. Troca de placa depois da venda não reescreve o passado. Modo memória guarda o retrato no registro da operação | H3-M, H3 | pendente |
| D-89 | Chave NF-e com CNPJ alfanumérico (aplicação da P7 "se aplicável") | A H1 não muda a chave. A HF-bis (Opus, só documento) lê no Portal da NF-e a NT Conjunta 2025.001 e a NT 2026.004. Confirmada a regra, a mudança entra na H10 numa função única do `shared-domain`, usada pela garagem e pelo Fiscal: `validateNfeAccessKey44` (`renave-dealer-pg.ts:217-224`), `computeNfeCheckDigit` (`:206-215`), `computeNfeKeyDvNumeric` (`packages/shared-domain/src/nfe-access-key.ts:48`), `readFiscalAccessKey` (`fiscal-access-key.ts:52`) e as máscaras da tela (`GarageOperationsViews.tsx:322,581`) | Mudar já na H1, só na garagem, com base em fonte secundária | Não tratar no v6 | Até a H10, nota cuja chave tenha letras não é aceita na entrada nem na venda. O erro é a mensagem de tamanho atual. Garagem e Fiscal mudam juntos | H10 | pendente |
| D-90 | Numeração de migrations entre frentes (achado 18; B-V6-02) | Reserva indicativa v6: 016 (fila, H3-M), 017 (ciclos, pessoas, pós-venda, H4), 018 (preparação, H6), 019 (venda, H7). Outras frentes (v5 TE/T6, migração do TyresControl, D-37 se virar arquivo numerado) usam o próximo número livre **ao criar o arquivo**. Regra dura: no máximo **um** arquivo de migration pendente no repositório por vez (o ensaio exige exatamente 1 pendente e o `--up` a lista exata, `scripts/run-migrations.mjs:169-181`). Se outra frente aplicar antes, o v6 renumera o arquivo ainda não aplicado e o teste estático que lê o nome | Faixas fixas por frente (v6 016–019; v5 020–029; TyresControl 030+), aceitando aplicar fora da ordem numérica | Sem reserva | Nenhum número aplicado muda nunca. (b) descartada: o runner não confere ordem (`:150-207`), e uma base nova aplicaria em ordem diferente da produção | H3-M | pendente |
| D-91 | D-37 × migrations do v6 (achado 18; B-V6-03; R-146, R-151) | A D-37 (aprovada no v4, `ledger-v4-garagem-painel-nfe.md:27`; adiada, `:146`) é executada antes de aplicar a 016. Nenhum bloco é publicado nem migration aplicada no dia agendado para a troca da senha do `webadmin`. O bloco A (sem migration) não depende disso | Aplicar a 016 com o papel atual, como a 015; D-37 antes da 017 | Manter o adiamento até o fim do v6 | O bloco B espera a sessão de segredos do Hamilton (recado do Supervisor, seção 1). A troca derruba também o TyresControl (`docs/RECADO-DO-TYRESCONTROL-ao-FROTAS360-2026-12-10-migracao.md:16`) | aplicar 016 | pendente |

## 3. Decisões pendentes revisadas (texto proposto para aprovação)

Substituem a coluna "(a) Recomendada" do ledger v6. As alternativas (b) e (c) originais continuam valendo como alternativas.

- **D-65r — Papéis.** ADMIN "Dono", FLEET_MANAGER "Gerente", OPERATOR "Balcão/Vendedor".
  - Matriz **por rota**, numa tabela única no código. Um teste falha se houver rota da garagem fora dela, e toda fase de H3 a H10 estende a tabela.
  - Livro (tela, `/book`, `/book/export`, `/electronic-book`) visível e exportável a todos, porque não tem CPF nem código (`renave-dealer-pg.ts:1348-1373`). Se a B-V6-06 decidir esconder custo do vendedor, `/book` e `/book/export` fecham juntos.
  - Consequências escritas: a D-83 (papel relido na gravação) e a D-84 (um papel para frota e garagem).
  - Matriz abaixo.
- **D-66r — Venda abaixo do custo.**
  - Servidor calcula custo = compra + preparo gravados, nunca o valor da tela.
  - Compra 0 = custo desconhecido, que exige motivo do gerente.
  - OPERATOR → 403 "peça ao gerente"; gerente ou dono → motivo de 10 a 500 caracteres.
  - O servidor **recusa motivo com documento**: 11 ou 14 dígitos seguidos ignorando pontuação, ou CPF/CNPJ de DV válido. Vale em toda rota com motivo.
  - WORM com custo, preço e autor.
- **D-67r — Ciclos (migration 017).**
  - Tabela de ciclos; painel lê ciclos de operações **efetivas**; recompra exige aptidão do ciclo.
  - **Espelho com escrita dupla obrigatório** até o fim do v6.
  - Script de reparo idempotente como entregável, cobrindo a janela de aplicação e a de rollback.
  - Preenchimento: só entradas efetivas abrem ciclo vivo; entrada estornada → ciclo `ESTORNADO`; comprovantes da H3 lidos do contrato do `request_payload`.
  - Pós-venda como **tabela de eventos só de inclusão** (P3).
- **D-68r — Corrigir e desfazer.**
  - `CANCELAMENTO` novo com `cancels_operation_id` (FK composta, CHECK, índice único parcial; migration 016), chave `cnc_<id>`. A original nunca é alterada.
  - Regra única de operação efetiva (plano do adendo, §3) em todo leitor, exceto a contagem da chave de entrada.
  - Desvínculo do documento fiscal na mesma transação, com WORM. Chave padrão da venda por contagem.
  - Só ADMIN. Estorno só sem venda no ciclo. Cancelamento só antes de confirmar a transferência.
  - Texto da P4.
- **D-70r — Dados pessoais.**
  - `GET /people` mascarado para **todos** os papéis.
  - CPF completo só na ficha (`GET /people/:id`), para gerente e dono.
  - CNPJ inteiro.
  - Exportar pessoas: rota do servidor, só ADMIN. O CSV de pessoas da garagem deixa de ser montado no cliente.
  - Documento nunca no WORM. Fiscal pela D-87.
- **D-71r — Pessoas.**
  - Criar ≠ alterar (duplicado = 409 "abra a ficha"); vazio não apaga sem "remover".
  - DV de CPF/CNPJ, com CNPJ alfanumérico já na H1 (P7).
  - Legado inválido gravável quando o documento já existe, com aviso.
  - Trocar documento só gerente ou dono com motivo.
  - Endereço, CEP e IE na **017**.
- **D-75r — Importação.** D-75 original mais a P5:
  - cada linha "já em nome da loja (art. 16)" ou "comprado de terceiro antes da adesão (art. 15, a regularizar)";
  - registro interno;
  - o Livro mostra a data real do lançamento ao lado da data informada;
  - compra pode ficar "sem dado" (D-82).
- **D-76r — Pós-venda.** D-76 original mais P1, P2 e P3:
  - prazo do comprador = venda + 30 corridos, "estimado — termo inicial a confirmar";
  - prazo da comunicação = venda + 60 corridos, "a confirmar";
  - **nunca "vencido"** até a direção registrar a confirmação do advogado ou despachante;
  - comunicação de venda como evento separado, com data e comprovante; a saída no RENAVE nunca a marca;
  - desfazer só ADMIN.
- **D-78r — Migrations.**
  - 016 (fila só inclusão + referência de cancelamento + retrato; antes da H3), 017 (ciclos + pessoas + pós-venda), 018 (preparação), 019 (venda).
  - Todas aditivas, com `.down.sql`, `SET LOCAL lock_timeout`, pré e pós-checagens no padrão da 015.
  - Ensaio fora do horário de uso; "pode aplicar" por migration.
  - Defaults da 009 intocados. Numeração sob a D-90.

### 3.1 Matriz por rota proposta (D-65r, D-70r, D-87)

Rotas conferidas em 2026-12-11: `server.ts:985-1168` e `renave-dealer-panel.ts:864-958`. "Todos" = OPERATOR, FLEET_MANAGER e ADMIN.

| Rota | Hoje | Proposta |
|---|---|---|
| `GET /renave-dealer/overview` | sem papel (`server.ts:992`) | Todos; sem código de segurança (H1) |
| `GET /renave-dealer/people` | sem papel (`:1006`) | Todos; documento de PF mascarado para todos |
| `GET /renave-dealer/people/:id` (nova, H2) | — | Todos; CPF completo só para FLEET_MANAGER e ADMIN |
| `GET /renave-dealer/people/export` (nova, H2) | CSV no cliente | ADMIN |
| `POST /renave-dealer/people` | sem papel (`:1014`) | Todos criam; a troca de documento (H3) só FLEET_MANAGER e ADMIN com motivo |
| `POST /renave-dealer/vehicles` | sem papel (`:1032`) | Todos; sem campos de custo |
| `POST /vehicles/:id/aptitude` | sem papel (`server.ts:1059`) | Todos (origem e autor gravados) |
| `POST /vehicles/:id/entry` | sem papel (`:1074`) | FLEET_MANAGER, ADMIN |
| `POST /vehicles/:id/sale-exit` | sem papel (`:1095`) | Todos; abaixo do custo pela D-66r |
| `POST /vehicles/:id/confirm-crv` | sem papel (`:1114`) | Todos (com comprovante na H3) |
| `POST /vehicles/:id/flag-linked` | sem papel (`:1123`) | FLEET_MANAGER, ADMIN |
| `GET /renave-dealer/electronic-book` | sem papel (`server.ts:1132`) | Todos (ressalva da B-V6-06) |
| `GET /renave-dealer/book`, `/book/export` | sem papel (`renave-dealer-panel.ts:908`) | Todos (ressalva da B-V6-06) |
| `GET /renave-dealer/panel`, `/panel/vehicles` | sem papel (`:864,871`) | Todos |
| `GET /renave-dealer/panel-settings` | sem papel (`:922-923`) | Todos |
| `PUT /renave-dealer/panel-settings` | ADMIN (`:927`) | ADMIN |
| `PUT /vehicles/:id/listed-price` | ADMIN, FLEET_MANAGER (`:947`) | FLEET_MANAGER, ADMIN |
| `PUT /renave-dealer/uf-fees` | ADMIN (`server.ts:1157`) | ADMIN |
| `GET /fiscal/documents`, `/fiscal/documents/:id` | sem papel (`fiscal-documents.ts:844-858`) | Todos; PF mascarada para OPERATOR (D-87) |
| Rotas novas da H3 (editar, preparação, estornar, cancelar, regularizar vinculado, confirmar e desfazer) | — | Conforme a matriz da H2 do plano, ajustada pela D-85; cada uma registrada na tabela |

## 4. Gates por fase (substitui o §1.1 do ledger v6)

| Fase | Exige |
|---|---|
| H0, HF | D-64, D-81 (**feitas**) |
| H0-bis | D-64 |
| H1 | D-64, D-69, D-80 (aprovadas) + P6/P7 (aprovadas) + "Aprovo o adendo 01 do v6 como plano da H1" + conferência curta do `revisor` (APTO). Item 5b só com D-82 |
| H2 | D-65r, D-66r, D-70r, D-82, D-83, D-84, D-86, D-87 |
| Publicação do bloco A | H2 com `revisor` sem crítico + H0-bis + UF configurada (B-V6-04) + "pode" |
| H3-M (spec e ensaio) | D-68r, D-78r, D-88, D-90 |
| Aplicar 016 | D-91 resolvida + "pode aplicar 016" |
| H3 | D-68r, D-71r, D-85, D-88 + spec 016 aprovada; publicar só com 016 aplicada |
| H4 | D-67r, D-71r, D-76r, D-78r + H3 publicada (+ D-91) |
| H5 | D-75r |
| H6 | D-72 |
| H7 | D-73, D-74 |
| H8 | D-76r (HF concluída) |
| H9 | D-70r, D-71r |
| HF-bis | nenhuma (só documento) |
| H10 | D-79, D-89 + HF-bis |
| H12 | TE e T10 do v5 executados + "pode" próprio |

## 5. `[INDEFINIDO]` depois da HF (status proposto)

| ID | Status | Efeito |
|---|---|---|
| INDEF-V6-01 | Respondido por decisão (P1): venda + 30 corridos, "estimado — a confirmar" | H8 |
| INDEF-V6-02 | Respondido por decisão (P2): venda + 60, "a confirmar", nunca "vencido"; **pergunta ao advogado ou despachante segue aberta** | H8 |
| INDEF-V6-03 | Respondido (P3): a saída não supre a comunicação | H4 (eventos), H8 |
| INDEF-V6-04 | Respondido (P4): a norma silencia; texto de registro interno; **pedido escrito à integradora pendente** (B-V6-11) | H3 |
| INDEF-V6-05 | Respondido (P5): art. 16 × art. 15 "a regularizar"; obrigação de adesão de loja só de usados segue ambígua (B-V6-04) | H5 |
| INDEF-V6-06 | Respondido (P6) | H1 |
| INDEF-V6-07 | Respondido (P7) para pessoa PJ; a chave NF-e com letras é a INDEF-V6-10 | H1 |
| INDEF-V6-08 | Continua `[INDEFINIDO]` (contador) | só aviso |
| INDEF-V6-09 | Fora da HF (aparelho) | H10 |
| **INDEF-V6-10** (novo) | Chave de acesso NF-e com CNPJ alfanumérico: posições, regex e DV. Fonte: NT Conjunta 2025.001 e NT 2026.004 (Portal da NF-e). Só há fontes secundárias | HF-bis → H10 (D-89) |

## 6. Bloqueios (`B-V6-*`) atualizados

| ID | Situação | Pergunta à direção |
|---|---|---|
| B-V6-01 | **Respondido** pela H0: só a 135 tem dado no banco `renave` (`H0.md:11`) | — |
| B-V6-02 | → **D-90**. Inclui a frente TyresControl (`docs/RECADO-DO-TYRESCONTROL-ao-FROTAS360-2026-12-10-migracao.md:20`) e o TE do v5 (`modo_demonstracao` ainda sem migration) | Aprova a D-90? |
| B-V6-03 | → **D-91**. Reformulado: "a D-37 está aprovada (`ledger-v4-garagem-painel-nfe.md:27`) e foi adiada (`:146`); o adiamento cobre 016–019?" | Aprova a D-91? |
| B-V6-04 | Aberto. A H1 tira a UF de reserva; a H0-bis conta empresas sem `dealerUf` antes de publicar o bloco A | Qual UF da loja piloto? A loja é aderida ou obrigada pelo DETRAN da UF (P5, pergunta 1)? |
| B-V6-05 | Aberto (TE/T10 do v5) | Quando roda o TE? |
| B-V6-06 | Aberto. Agora também decide se `/book` e `/book/export` fecham para o vendedor (D-65r) | O vendedor vê custo e margem? |
| B-V6-07 | Aberto | Política de retenção? |
| B-V6-08 | Aberto | Base de comissão? |
| **B-V6-09** (novo) | Migração do TyresControl para o Frotas 360 (recado de 10/12) disputa migrations, `server.ts` e `App.tsx`, e o próprio recado aponta conflito com o ADR-001 (`:20`) | Ela entra antes, depois ou em paralelo ao v6? Se em paralelo, nunca dentro de um bloco aberto do v6 |
| **B-V6-10** (novo) | Advogado ou despachante da loja piloto para confirmar o termo inicial dos 60 dias (P2) e quem é o "antigo proprietário" na venda pela loja (HF, "Não verificado" 6) | Quem consulta e quando? |
| **B-V6-11** (novo) | Pedido por escrito à integradora candidata sobre cancelamento e retificação (P4; H-V6-07) | Quem envia, e a que integradora (D-09)? |

## 7. Hipóteses (`H-V6-*`)

| ID | Situação |
|---|---|
| H-V6-01 | **Confirmada** (`H0.md:28`) |
| H-V6-04 | **Confirmada em parte**: só `fase16-renave-dealer-bloco1.test.mjs:164` afirma `RENAVE-ENT-` (busca em `tests/`). `fase26-g5-painel-novo.test.mjs:23` lista "Margem Líquida" como termo **proibido** no painel (não quebra) |
| H-V6-08 | **Contradita** (`H0.md:29`): só 1 ADMIN |
| H-V6-09 | **Confirmada** por busca: `apiClient.ts:1453,1785,1838`; `GarageStockCrud.tsx:54,70,196,758-759` |
| **H-V6-11** (nova) | Nenhuma resposta da garagem, além de `/people`, leva CPF completo. Confirmar na H2 pela varredura do JSON |
| **H-V6-12** (nova) | O repositório de usuários do modo memória permite reler papel e situação (D-83). Confirmar na H2 |
| **H-V6-13** (nova) | O gatilho de retrato da 016 funciona sob RLS FORCE com o contexto de empresa de `withTenantContext`. Confirmar no ensaio (R-160) |
| **H-V6-14** (nova) | Nenhum teste HTTP da garagem faz recompra pela rota (a recusa da H1 não quebra teste). Confirmar ao rodar a suíte na H1 |

## 8. Reserva de numeração (substitui o §7 do ledger v6)

| Recurso | Faixa reservada | Observação |
|---|---|---|
| Decisões | D-82 a D-91 (adendo 01) | Próxima livre: D-92 |
| Riscos | R-151 a R-162 (adendo 01) | Próximo livre: R-163 |
| Migrations | 016 fila (H3-M) · 017 ciclos + pessoas + pós-venda (H4) · 018 preparação (H6) · 019 venda (H7) | Indicativas, sob a D-90. Só 1 pendente no disco por vez (`scripts/run-migrations.mjs:179-181`). Última aplicada: 015 (`H0.md:24`) |
| Specs | `specs/H3M-spec-migration-016.md`, `H4-spec-migration-017.md`, `H6-spec-migration-018.md`, `H7-spec-migration-019.md` | — |
| Testes | `fase53` H1 · `fase54` H2 · `fase55` H3-M · `fase56` H3 · `fase57` H4 · `fase58` H5 · `fase59` H6 · `fase60` H7 · `fase61` H8 · `fase62` H9 · `fase63` H10 · `fase64` reserva | Outras frentes (v5, TyresControl): `fase65+`. Último existente: `fase52-t5-reauditoria.test.mjs`; 55 arquivos listados no `npm test` |
| Fases | H0-bis, HF-bis, H3-M (novas) | v4 usou G, v5 usou T |
| Relatórios | `outputs/fases/H0-bis.md`, `H1-conferencia-revisor.md`, `H1.md` … `H3M.md` … | — |

## 9. Log

| Data | O que mudou | Motivo |
|---|---|---|
| 2026-12-11 | Adendo 01: D-82 a D-91 (pendentes); 9 D-\* pendentes revisadas; D-77 coberta pela D-64; H1 reescrita (sem D-\* pendente); fases novas H0-bis, H3-M e HF-bis; migration 016 da fila antes da H3; ciclos, preparação e venda passam a 017, 018 e 019; R-151 a R-162; gates refeitos | Auditoria do `revisor` (30 achados, H2 e H3 bloqueadas), H0 executada e HF concluída com P1–P7 aprovadas (a) |

- 2026-12-11: Aprovo o adendo 01 do v6 como plano da H1. Nao implemente alem da H1. (direcao, "pode seguir"). Liberada a conferencia curta do revisor; a H1 comeca apos o APTO.

- 2026-12-11: conferencia do revisor (H1-conferencia-revisor.md): NAO APTO -> correcoes aplicadas na secao 5-bis do adendo 01 (B1, B2, B3, I1-I5 e cosmeticos). H1 liberada para o executor.

- 2026-12-11: H1 consolidada (commit 7379d8d, 503/503, tsc 0/0). Direcao aprovou D-65r, D-66r, D-70r, D-82, D-83, D-84, D-86 e D-87 conforme recomendacao (a) ("aprovo todas, pode seguir"). Liberada a H2. Nao publicar o bloco A sem: H2 auditada pelo revisor sem critico, H0-bis, UF configurada (B-V6-04) e "pode".

- 2026-12-11: H2 consolidada (commit 0cd307c, 529/529). Auditoria do revisor sem critico; I-1, I-2 e I-3 a corrigir antes de publicar o bloco A (ver RETOMADA-v6-2026-12-11.md).

- 2026-12-12: I-3 decidido pela direcao: (a) corrigir agora. Lote H2-fix implementado (I-1, I-2, I-3, M-1, M-2, M-3; 542/542, tsc 0/0) e conferido pelo revisor: apto para commit. Antes de publicar o bloco A: I-A (consulta por documento permite descobrir CPF por tentativa: reler papel e limitar chamadas) e I-B (detector recusa contestacao legitima com auto PRF-AAAA-NNNNNNN e telefone). M-A: tela e API sobem e voltam juntas.

- 2026-12-12: I-A e I-B corrigidos. Direcao decidiu o link publico do motorista: (a) recusar so CPF/CNPJ de DV valido. Consulta por documento: 20/min e 200/24h por usuario, papel relido. 555/555.

- 2026-12-12: versao 1.2.0 (commit 1dc4113). H0-bis feita: dealerUf=PE na 135 (B-V6-04), sem documento em motivo na trilha. Publicacao do bloco A aguarda o "pode" da direcao.

- 2026-12-12: bloco A (H1+H2) publicado como 1.2.0 (build 6e000f7) com o "pode fazer o deploy agora" da direcao. Sem migration, sem backup de pasta no servidor (decisao da direcao: rollback pelo git, build 5e25097). Reiniciado so o frota360; instaveis 0. Telas novas NAO conferidas em navegador antes da publicacao.

- 2026-12-12: Painel da Garagem em uma tela publicado (build 89de1dd, versao 1.2.0), com o "pode publicar" da direcao. Sem backup no servidor; pacote 18.483.200 bytes, sha256 b423ca84... igual nos dois lados, tar removido apos extrair. Reiniciado so o frota360: online, 0 instaveis, log de erros vazio. Dominio: version.json e /api/v1/version = 1.2.0/89de1dd, site 200, garagem sem login 401. Volta: build anterior 6e000f7.

- 2026-12-12: Painel da Garagem no padrao da Torre + correcao do icone iOS publicados (build 5071983, versao 1.2.0), com o "pode publicar" da direcao. Sem backup no servidor; pacote 18.595.840 bytes, sha256 7604b37e... igual nos dois lados, tar removido. So o frota360 reiniciado: online, 0 instaveis, log de erros vazio. Dominio: /api/v1/version = 1.2.0/5071983; apple-touch-icon e -precomposed servem image/png; icones inexistentes respondem 404 (antes index.html 200); garagem sem login 401. Volta: build anterior 89de1dd.

- 2026-12-12: "Aprovo D-68, D-71, D-78, D-85, D-88 e D-90, e na D-91 (b)" (direcao). Valem as revisoes D-68r, D-71r, D-78r. D-91 = opcao (b): a 016 pode ser aplicada com o usuario de banco atual, como a 015; a D-37 segue pendente, sem travar o v6. Aplicar a 016 continua exigindo "pode aplicar 016". Proximo: spec da 016 (arquiteto), revisor da spec, ensaio.

- 2026-12-12: "pode aplicar" - migration 016 aplicada no renave (H3-M encerrada; outputs/fases/H3M.md). Reserva de testes: fase58 = H3-M, H3 = fase59-h3-*.

- 2026-12-12: H3 publicada como 1.3.0 (build f6de7e2), com o "pode publicar" da direcao. Sem backup no servidor; pacote 18.882.560 bytes, sha256 82adbc18... igual nos dois lados, tar removido. So o frota360 reiniciado: online, 0 instaveis, log de erros vazio. Dominio: version 1.3.0/f6de7e2, site 200, garagem sem login 401. 016 ja aplicada. Volta: build 5071983 - mas o codigo anterior nao entende CANCELAMENTO; havendo cancelamento gravado, corrigir para frente. Pendente: D.7 da 016 depois da primeira operacao real; PAUSA.
