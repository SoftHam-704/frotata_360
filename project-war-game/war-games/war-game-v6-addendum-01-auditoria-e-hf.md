# WAR GAME v6 — Adendo 01: auditoria do plano e fontes jurídicas (HF)

> Complementa `war-game-v6-garagem-balcao.md`, sem substituí-lo. Onde os dois divergirem, **vale este adendo**.
> Origem: (1) auditoria adversarial do `revisor` (`outputs/fases/AUDITORIA-plano-v6.md`, 30 achados, H2 e H3 bloqueadas); (2) H0 executada (`outputs/fases/H0.md`); (3) HF concluída (`specs/HF-fontes-juridicas-garagem.md`) e respostas P1–P7 aprovadas pela direção na recomendação (a).
> Ledger deste adendo: `../ledger-v6-addendum-01.md`. Success: `../success-v6-addendum-01.md`.
> Metade 1 (planejamento). Nada foi executado: nenhum código, migration, commit, deploy ou leitura de `.env`. Toda afirmação sobre código foi conferida por leitura em 2026-12-11, com arquivo:linha. O que não foi conferido está na §15.

---

## 0. Resumo executivo (1 página, para a direção)

**O que mudou.** A auditoria travou H2 e H3 por dois motivos, e os dois se resolvem com **uma migration pequena nova, antes da H3**:
1. o cancelamento deixava a operação original `CONFIRMADA` e os leitores da fila continuavam contando a operação cancelada. Agora há **uma regra única de "operação efetiva"**, uma coluna própria `cancels_operation_id` e a ordem **schema antes do estorno**;
2. `frotas_app` ainda podia alterar e apagar o Livro do art. 330. A mesma migration **revoga UPDATE e DELETE na fila**, no padrão da 015.

Essa migration passa a ser a **016**. Ciclos, preparação e venda passam a **017, 018 e 019** (D-90). Ela é compatível com o código que está no ar e pode ser aplicada antes da H3.

**H1 reescrita** (§5): entram os 7 ajustes pedidos pelo revisor, os textos C2, C3, C5, C6 e C7 (P6) e o CNPJ alfanumérico (P7). A H1 **não depende de nenhuma D-\* pendente**.

**Decisões novas: D-82 a D-91.** Seis vêm dos pontos que a auditoria disse estarem sem decisão. As outras quatro tratam do retrato do veículo no Livro, da chave NF-e com letras, da numeração de migrations e da D-37. Além delas, **9 D-\* pendentes foram revisadas** (D-65, D-66, D-67, D-68, D-70, D-71, D-75, D-76, D-78). A D-77 passa a ser coberta pela D-64, que já está aprovada.

**H1 pode começar?** **Sim, com três condições e nenhuma D-\* pendente:**
1. a direção registra que este adendo vale para a H1;
2. o `revisor` faz uma conferência curta só da §5;
3. a H1 não é publicada sozinha. Ela vai ao ar junto com a H2, no bloco A, e o bloco A precisa da D-86 (app antigo recusado).

O quadro completo está na §14.

| ID | Decisão | Recomendação (a) em uma linha | Libera |
|---|---|---|---|
| D-82 | Valor de compra na entrada | Obrigatório e > 0 nas entradas pela tela e pela API, porque os arts. 15, V e 16, IV exigem valor; 0 = "sem dado" só no legado e na importação | H2 (entra na H1 se aprovada antes do fim dela) |
| D-83 | Papel do login × papel atual | Gravação e leitura sensível da garagem releem `role` e `ativo` no banco; mudou → 403 "entre de novo" | H2 |
| D-84 | Papel em empresa com frota e garagem | Um papel vale para os dois módulos nesta versão, com aviso na tela de usuários; papel por módulo num war game futuro | H2 |
| D-85 | Corrigir editando × estornando | O que está na operação (valor, nota, partes, datas, título) só se corrige por estorno e novo registro; o resto se edita com motivo | H3 |
| D-86 | App antigo nas rotas de gravação | Padrão do v5: cabeçalho de versão + marcador `contratoGaragem` no corpo; sem eles → 409 `APP_DESATUALIZADO` | publicação do bloco A |
| D-87 | Fiscal dentro da D-70 | CPF de pessoa física mascarado para OPERATOR também em `GET /fiscal/documents` e na ficha do documento | H2 |
| D-88 | Identidade do veículo no Livro | Retrato (chassi, placa, marca, modelo) gravado em cada operação por gatilho na 016; o Livro lê o retrato | H3-M, H3 |
| D-89 | Chave NF-e com CNPJ alfanumérico | A H1 não muda a chave; a HF-bis confirma na fonte primária; a mudança vai para a H10, junto com o Fiscal | H10 |
| D-90 | Numeração de migrations entre frentes | 016–019 indicativas para o v6; só um arquivo pendente por vez; quem chegar antes pega o número | H3-M |
| D-91 | D-37 × migrations do v6 | Executar a D-37 (papel próprio no lugar do `webadmin`) antes de aplicar a 016; nunca publicar no dia da troca da senha | aplicar 016 |
| D-65r, D-66r, D-70r | Papéis, venda abaixo do custo, dados pessoais (revisadas) | Matriz por rota, Livro aberto a todos, lista de pessoas mascarada para todos, exportação no servidor, motivo sem documento | H2 |
| D-68r, D-78r | Corrigir e desfazer; migrations (revisadas) | Operação efetiva + `cancels_operation_id` + só inclusão na 016; 017/018/019 depois | H3-M, H3 |
| D-71r, D-67r, D-76r, D-75r | Pessoas, ciclos, pós-venda, importação (revisadas) | Incorporam P1–P5 e os achados 15 e 16 | H3, H4, H5, H8 |

O texto completo de cada D-\* (opções (a)(b)(c) e consequência) está no ledger do adendo, §2 e §3.

**Três maiores riscos novos.**
- R-159: venda refeita com a mesma NF-e falha depois de um cancelamento. Tratado pela chave de venda por contagem e pelo desvínculo fiscal.
- R-153: aba antiga do app grava moeda errada depois da publicação (D-86).
- R-151: a troca da senha do `webadmin` derruba produção no meio de um bloco (D-91).

**Próxima ação humana.**
1. "Aprovo o adendo 01 do v6 como plano da H1."
2. Pedir ao `revisor` a conferência curta da §5.
3. Mandar executar a H1.
4. Em paralelo, decidir o lote da H2 (§14).

---

## 1. Fatos novos que mudam o plano

**H0** (`outputs/fases/H0.md`):
- produção tem só a empresa 135, com 4 veículos e 5 operações simuladas (`:14-15`);
- nenhuma recompra (`:18`);
- 1 usuário ADMIN e nenhum OPERATOR (`:21`). H-V6-08 foi contradita;
- 3 pessoas com DV inválido (`:19`) e 4 de 4 veículos com código de segurança informado (`:17`);
- nenhuma operação `CANCELAMENTO` existe (`:15`), o que permite um CHECK novo na 016 sem violar linha antiga (§4);
- a H0 **não** fotografou o painel nem contou empresas sem `dealerUf` (achado 14). Isso passa para a H0-bis (§6.1).

**HF** (`specs/HF-fontes-juridicas-garagem.md`), respostas P1–P7 aprovadas na recomendação (a):
- P1: 30 dias contados da data da venda, em dias corridos, como "estimado — a confirmar".
- P2: venda + 60 "a confirmar". Nunca "vencido" até advogado ou despachante confirmar.
- P3: comunicação de venda é evento separado da saída, com data e comprovante.
- P4: estorno e cancelamento com texto "registro interno" e pedido por escrito à integradora.
- P5: importação separa art. 16 de art. 15 "a regularizar".
- P6: corrigir C2, C3, C5, C6 e C7 na H1.
- P7: CNPJ alfanumérico na H1, inclusive na chave da NF-e "se aplicável".
- Fato da HF que afeta a D-82: os dados mínimos do registro incluem **valor** na compra (art. 15, V) e no veículo próprio (art. 16, IV) (`HF-fontes-juridicas-garagem.md:100-101`).

**Código, conferido em 2026-12-11, que muda o desenho:**
- `fiscal_documents` já tem FK composta para a fila, e a fila já tem a âncora `UNIQUE (empresa_id, id)` criada pela 011 (`011_frotas_painel_fiscal.sql:118,202`). A FK de `cancels_operation_id` não precisa de índice único novo.
- `frotas_app` tem UPDATE em `fiscal_documents` (`011:269`). O gatilho de identidade não protege `operation_id` nem `stock_vehicle_id` (`011:228-245`; `013:36-60`). Dá para desvincular o documento no cancelamento sem mexer na chave.
- Nenhum UPDATE de `renave_stock_vehicles` mexe em chassi, placa, RENAVAM, marca ou modelo (`renave-dealer-pg.ts:836,972,1123,1197,1233,1403`). Por isso a identidade atual é a identidade de cada operação já gravada, e o retrato da D-88 pode ser preenchido sem inventar nada.
- O runner só ensaia com **exatamente uma** migration pendente e só aplica a lista exata esperada (`scripts/run-migrations.mjs:169-181`). Ele não confere ordem crescente em relação ao que já foi aplicado (`:150-207`). Isso fundamenta a D-90.
- O padrão do v5 para recusar app antigo é o cabeçalho `X-Frotas-App-Version` mais as chaves do contrato novo no corpo, com resposta 409 `APP_DESATUALIZADO` (`server.ts:395-409,1307-1309`). O cliente 1.1.0 já manda o cabeçalho em toda chamada (`apps/web/src/lib/apiClient.ts:33-41`). Logo, só o cabeçalho não distingue tela velha de tela nova (D-86).
- Há testes que **afirmam** a reentrada depois da venda, no serviço local e no pool simulado: `tests/integration/fase35-audit-fixes-garagem.test.mjs:104,173,308` e `fase37-reaudit-garagem.test.mjs:225-283`. Isso define como a H1 recusa a recompra (§5, item 16).

---

## 2. Os 30 achados: o que foi feito com cada um

Legenda: **Acata** (muda fase, critério ou risco) · **Refuta** (com evidência) · **D-\*** (vira decisão da direção).

| # | Gravidade | Decisão | Como muda o plano |
|---|---|---|---|
| 1 | BLOQUEIA H3/H4 | **Acata** (com uma exceção refutada) → D-68r, D-78r | Regra única de operação efetiva (§3); `cancels_operation_id` na 016 (§4); fase H3-M antes da H3; desvínculo fiscal e chave de venda por contagem na H3. **Refutado em parte:** a contagem que gera a chave padrão da entrada (`renave-dealer-pg.ts:931-936`) deve continuar contando **todas** as entradas. Se contasse só as efetivas, regeraria uma chave já usada e bateria na unicidade (`009:140`) |
| 2 | BLOQUEIA H3 | **Acata** → D-78r | REVOKE UPDATE, DELETE na 016, com pós-checagem `has_table_privilege` como a 015 (`015_frotas_economia_so_inclusao.sql:40,52-63`). Conferido: GRANT em `009:183` (laço `:169-184`); a busca por UPDATE, DELETE ou TRUNCATE na fila em `apps/`, `scripts/`, `database/` e `tests/` só achou texto de teste (`fase23-migration-011-painel-fiscal.test.mjs:247,254`). R-124 corrigida (§11) |
| 3 | H1 | **Acata** | H1 item 6b: a venda só aceita CRV e código sem valor gravado; diferente do gravado → 409. Nota de aplicação na D-69, que não é reaberta: a primeira informação não é "troca". H3 item 1 usa a mesma regra |
| 4 | H1 | **D-82** (refuta a premissa) | A premissa "obriga a inventar" não se sustenta: o registro exige valor (arts. 15, V e 16, IV; HF:100-101). A H1 fica neutra: valida o que vier e trata ausente = 0 = "sem dado", como hoje (`renave-dealer-pg.ts:998`). A D-82 decide se passa a ser obrigatório |
| 5 | H1 | **Acata** | Especificação completa do parser (§5, item 4) |
| 6 | H2 | **D-83** | — |
| 7 | H2 | **Acata** → D-65r, D-70r, **D-87** | Uma linha por rota, inclusive GET e Fiscal; lista de pessoas mascarada para todos; CPF completo só na ficha; exportação de pessoas como rota do servidor, só ADMIN |
| 8 | H2 | **Acata** | Tabela única ação → papéis no código; teste falha se houver rota `/api/v1/renave-dealer/` fora dela; "matriz estendida" vira critério de saída de H3 a H10 |
| 9 | H2 | **D-84** | — |
| 10 | H2 | **Acata** | O servidor recusa (422) motivo com 11 ou 14 dígitos seguidos, ignorando pontuação, ou com CPF/CNPJ de DV válido. Vale para toda rota com motivo, inclusive as que já existem: vinculado (`renave-dealer-pg.ts:1247-1253`) e preço anunciado (`renave-dealer-panel.ts:945-958`) |
| 11 | H3 | **D-85** | — |
| 12 | H3 | **D-88** | — |
| 13 | H1 | **Acata** | Regra de fixture na H1 (§5). Lista conferida: `fase27-fiscal-api.test.mjs:236`, `fase30-precedencia-datas-garagem.test.mjs:56,75`, `fase35-audit-fixes-garagem.test.mjs:84,99`, `fase37-reaudit-garagem.test.mjs:118,134`, `fase25-garage-panel-api.test.mjs:49` |
| 14 | H0 | **Acata em parte** | A H0 já rodou sem a foto do painel. A foto e as contagens passam para a H0-bis (antes de publicar o bloco A) e para a H4 (logo antes de aplicar a 017), mais a comparação pela função pura com fixtures |
| 15 | H4 | **Acata** → D-67r, D-76r | A HF está concluída. O pós-venda vira **tabela de eventos só de inclusão** na 017, com colunas que a P3 fixou; o gate da H4 inclui D-71r e D-76r; o preenchimento lê o contrato do `request_payload` gravado pela H3 |
| 16 | H4 | **Acata** → D-67r | Espelho com escrita dupla obrigatório até o fim do v6; script de reparo idempotente é entregável da H4 e cobre a janela de aplicação e a de rollback |
| 17 | MENOR | **Acata** | H2: o servidor reserva os prefixos `cnc_`, `ent_`, `sai_`, `apt_`, `est_` e recusa chave de cliente que comece com eles (a entrada aceita chave do corpo, `renave-dealer-pg.ts:936`) |
| 18 | H0 | **Acata** → **D-90**, **D-91** | B-V6-02 inclui o TyresControl (`docs/RECADO-DO-TYRESCONTROL-ao-FROTAS360-2026-12-10-migracao.md:16,20`); B-V6-03 passa a "a D-37 está aprovada (`ledger-v4-garagem-painel-nfe.md:27`) e foi adiada (`:146`); o adiamento cobre 016–019?"; risco R-151 |
| 19 | MENOR | **Acata** | H3 e H6: "teste da ordem do SQL no pool simulado (trava antes do UPDATE, predicado de estado, `rowCount` 0 → 409)". A corrida real com duas conexões fica declarada como **não coberta** (R-125) |
| 20 | H1 | **Acata** | O critério vira um teste com escopo fixo e exceções nomeadas: `GarageHero.tsx:126` (folga do eixo) e `apps/web/src/data/crudSeedData.ts:80-83` (lista de UFs). Placeholders passam a ser neutros (§5, item 1) |
| 21 | H1 | **Acata** | Lista completa conferida (§5, item 3) e teste de varredura |
| 22 | H1 | **Acata** (forma de implementar ajustada) | Recusa pela **rota**, com a opção `allowRepurchase` passada pelo `server.ts`, dentro da transação travada. Os testes de serviço que afirmam a reentrada continuam valendo até a H4 (§5, item 16) |
| 23 | H3 | **Acata** | Editar chassi, placa ou RENAVAM antes da entrada zera a aptidão (`NAO_CONSULTADA`; estado `EM_AVALIACAO`) na mesma transação, com WORM |
| 24 | MENOR | **Acata** | Varredura do WORM: sequência isolada de 11 dígitos com DV de CPF válido (`isValidCpf`), excluindo campos de chave NF-e e de RENAVAM |
| 25 | MENOR | **D-86** (refuta o 426) | A casa usa 409 `APP_DESATUALIZADO` (`server.ts:400,1307-1309`), não 426. O cabeçalho sozinho não basta porque o 1.1.0 já o manda (`apiClient.ts:38-41`) |
| 26 | MENOR | **Acata** | Correções na §12 |
| 27 | MENOR | **Acata** | A D-77 sai da lista de pendentes: o conteúdo já está na D-64 aprovada ("fora: … consignação") |
| 28 | MENOR | **Acata** → D-65r | O Livro (tela, `/book`, `/book/export`, `/electronic-book`) fica visível e exportável a todos os papéis, porque não tem CPF nem código (`renave-dealer-pg.ts:1348-1373`). Se a B-V6-06 decidir que o vendedor não vê custo, `/book` e `/book/export` fecham **juntos** |
| 29 | MENOR | **Acata** | Ensaio fora do horário de uso; `SET LOCAL lock_timeout = '10s'` já é o padrão da casa (`015:22`) e passa a ser exigência de toda spec de migration do v6 |
| 30 | MENOR | **Acata** (P7) → **D-89** | CNPJ alfanumérico entra na H1 (§5, item 13). A chave NF-e fica para a D-89 |

Os seis "itens que deveriam ser D-\*" da auditoria viraram D-82 a D-87. Os achados 1, 2, 6, 7, 9, 11, 12, 18 e 25, que a auditoria disse estarem fora da tabela de riscos, entraram como R-151 a R-162 (§11).

---

## 3. Bloqueio 1 — regra única de "operação efetiva"

**Definição (vale para os dois modos).** Uma operação `o` da fila `frotas.renave_operations_queue` é **efetiva** se, e somente se, todas as condições valem:
- `o.status = 'CONFIRMADA'`;
- `o.operation_type <> 'CANCELAMENTO'`;
- não existe `c` na mesma empresa com `c.operation_type = 'CANCELAMENTO'`, `c.status = 'CONFIRMADA'` e `c.cancels_operation_id = o.id`.

Cancelamento não se cancela: o servidor recusa `CANCELAMENTO` de `CANCELAMENTO`, e a 016 impede dois cancelamentos da mesma operação (índice único parcial, §4).

**Implementação única** (H3):
- função pura `isEffectiveOperation` / `effectiveOperations` em `packages/shared-domain/src/garage-operations.ts` (arquivo novo), usada pelo modo memória;
- um fragmento SQL único exportado de `renave-dealer-pg.ts` (ex.: `EFFECTIVE_OP_PREDICATE`), usado por todo leitor PG;
- teste estático que falha se um SELECT da fila fora da lista de exceções abaixo não usar o fragmento.

**Leitores e o que muda:**

| Leitor | Onde (conferido) | Hoje | Passa a |
|---|---|---|---|
| Conciliação fiscal (sementes) | `apps/api/src/infra/fiscal-garage-adapter.ts:137` | toda operação `CONFIRMADA` de entrada ou venda | só efetivas. Original cancelada e cancelamento não geram fato |
| Chave repetida na conciliação | `packages/shared-domain/src/fiscal-reconciliation.ts:113,157-160` | conta as sementes | herda a linha anterior; a venda refeita com a mesma nota deixa de virar `CHAVE_REPETIDA` |
| Vínculo do documento fiscal | `fiscal-garage-adapter.ts:63-67`; H3 item 9 | liga só se vazio; devolve `linked: true` mesmo sem ligar | 409 só se a chave está ligada a operação **efetiva**. O cancelamento desvincula na mesma transação (abaixo) |
| Livro (tela, `/book`, `/book/export`, `/electronic-book`) | `renave-dealer-pg.ts:1348-1354`; `renave-dealer-panel.ts:908-920`; `server.ts:1132` | lista tudo | **continua listando tudo** (art. 330: nada some), com a situação ao lado: "cancelada por … em …" / "cancela a operação …". Totais por tipo contam só efetivas. Identidade pelo retrato (D-88) |
| `/overview` (últimas 100) | `renave-dealer-pg.ts:634` | lista | igual ao Livro (marca a situação) |
| Pendências do painel | `renave-dealer-panel.ts:613-623` | `PENDENTE`/`REJEITADA_COM_CRITICA` | exclui as canceladas (defensivo) |
| Chave padrão da **entrada** | `renave-dealer-pg.ts:931-936` | conta todas as `ENTRADA_*` | **sem mudança** (exceção justificada: unicidade `009:140`) |
| Chave padrão da **venda** | `renave-dealer-pg.ts:1079` (PG); `:1703` (memória, `Date.now()`) | `sai_<veículo>_<8 últimos da chave>` sem contagem | conta **todas** as `SAIDA_VENDA` do veículo, no padrão da entrada (`_n<k>`), nos dois modos; antes do INSERT, procura a chave como a entrada faz (`:937-946`) |
| Preenchimento dos ciclos | spec da 017 (H4) | "um ciclo por entrada confirmada" | só entradas efetivas abrem ciclo vivo; entrada estornada vira ciclo `ESTORNADO`, fora do painel; venda cancelada não fecha ciclo |
| Painel (fatos) | `renave-dealer-panel.ts:109-131` | lê a linha do veículo | sem mudança na H3 (a transição limpa a linha); na H4 lê ciclos de operações efetivas |
| Modo memória | `renave-dealer-pg.ts:1438-1787` | — | mesma função pura; o registro de operação em memória ganha `cancelsOperationId` e o retrato |

**Coluna própria.** `cancels_operation_id`, na 016 (§4). O `request_payload` continua guardando motivo e comprovante descritos, mas nenhum leitor depende dele para saber o que foi cancelado.

**Venda refeita com a mesma NF-e** (cenário 1 do achado). Na **mesma transação do cancelamento**:
1. `fiscal_documents` ligado à operação cancelada recebe `operation_id = NULL` e `stock_vehicle_id = NULL`. Permitido: `frotas_app` tem UPDATE (`011:269`) e o gatilho de identidade não cobre essas colunas (`013:36-60`).
2. Grava WORM `FISCAL_DOCUMENT_UNLINKED_BY_CANCEL` com os ids do documento, da operação e do cancelamento, sem documento de pessoa.
3. A nova venda usa a chave por contagem e encontra o documento vazio. O UPDATE existente o liga (`fiscal-garage-adapter.ts:63-67`).

Teste ponta a ponta no pool simulado e em memória: vender, cancelar, vender de novo com a mesma chave → 200; documento ligado à operação nova; conciliação sem `CHAVE_REPETIDA`.

**Ordem.** A §7.1 do plano ("H3 não precisa de schema") **está revogada**. H3 só é publicada com a 016 aplicada. A H3 pode ser desenvolvida assim que a spec da 016 for aprovada pelo `revisor`, porque o nome das colunas fica fixo.

---

## 4. Bloqueio 2 — migration 016 (fila só inclusão, referência de cancelamento, retrato)

Fase nova **H3-M** (§6.2). A spec é do `arquiteto`, em `specs/H3M-spec-migration-016.md`, nos moldes de `specs/G2-spec-migration-011.md` e da 015. Conteúdo **exigido** (descrito, não escrito aqui):

- **Cabeçalho e transação:** sem controle de transação no arquivo (o runner abre e fecha); `SET LOCAL search_path = frotas, public`; `SET LOCAL lock_timeout = '10s'` (`015:21-22`).
- **Pré-checagens** (abortam sem alterar nada):
  - fila existe;
  - papel `frotas_app` existe;
  - a âncora `uq_renave_ops_empresa_id` existe (`011:118`);
  - não há nenhuma linha `CANCELAMENTO` (H0: nenhuma).
- **1. Só inclusão:** `REVOKE UPDATE, DELETE ON frotas.renave_operations_queue FROM frotas_app`. SELECT e INSERT continuam.
- **2. Referência de cancelamento:**
  - coluna `cancels_operation_id TEXT NULL`;
  - FK composta `(empresa_id, cancels_operation_id) → renave_operations_queue (empresa_id, id)`;
  - CHECK "`CANCELAMENTO` ⇔ referência preenchida";
  - CHECK "não referencia a si mesma";
  - índice único parcial `(empresa_id, cancels_operation_id) WHERE cancels_operation_id IS NOT NULL` (um só cancelamento por operação; também serve de índice para a regra da §3).
- **3. Retrato (D-88 (a)):**
  - colunas `vehicle_vin_snapshot`, `vehicle_plate_snapshot`, `vehicle_brand_snapshot`, `vehicle_model_snapshot`;
  - preenchidas nas linhas existentes com a identidade atual, o que é exato pela §1;
  - para o preenchimento, `NO FORCE ROW LEVEL SECURITY` temporário e volta a FORCE, no padrão da 011 (`011:541` e pós-checagem);
  - depois `NOT NULL`;
  - gatilho `BEFORE INSERT` **autoritativo**, que preenche o retrato a partir da linha do veículo da mesma empresa, com `SET search_path = pg_catalog`, como os gatilhos da 011 (`011:228-231`). A FK `fk_renave_op_vehicle` (`009:141-143`) garante que a linha existe.
- **Pós-checagem:**
  - `has_table_privilege('frotas_app', …, 'UPDATE'/'DELETE') = false`;
  - SELECT e INSERT preservados;
  - RLS ENABLE + FORCE intactos;
  - zero linhas com retrato nulo;
  - índice, FK e CHECKs presentes.
- **`.down.sql`:**
  - aborta se existir qualquer `CANCELAMENTO` (a referência se perderia);
  - devolve UPDATE e DELETE;
  - remove gatilho, índice, CHECKs, FK e colunas;
  - pós-checagem de RLS/FORCE.
- **Compatibilidade com o código no ar:**
  - nenhum código atualiza nem apaga a fila (busca vazia, §2 achado 2);
  - nenhum código insere `CANCELAMENTO` (o tipo só existe na lista, `renave-dealer-pg.ts:41`);
  - o gatilho preenche o retrato sem depender do código.

  Por isso a 016 **pode ser aplicada antes da H3** e fecha a R-124 cedo.
- **Teste estático** `tests/integration/fase55-h3m-migration-016.test.mjs`, no padrão de `fase51-t5-correcoes.test.mjs:762-`: REVOKE presente; sem DELETE de dados; sem controle de transação; `lock_timeout`; pré e pós-checagens; `.down` devolve os grants e aborta com `CANCELAMENTO`.

**Trade-off desta escolha.** Uma janela de aplicação a mais (016) antes dos ciclos. Em troca, o Livro fica só inclusão já no bloco B, o estorno nasce com referência indexada e a H3 entrega valor sem esperar a spec grande dos ciclos. Isso fecha uma porta: corrigir operação gravada passa a ser impossível pelo app, e qualquer correção futura é por nova linha. Isso já era a regra da D-68.

**Descartado:**
- H3 depois da 017 (ciclos): adia corrigir e desfazer em dois blocos e acopla a spec mais arriscada do v6 ao estorno;
- referência só no `request_payload`: nenhum leitor a vê e não há índice (`009:134`).

---

## 5. Fase H1 (versão final) — Verdade e higiene no balcão (bloco A, sem schema)

- **Objetivo:** tirar tudo que é inventado ou engana, fechar o vazamento do código de segurança e ler dinheiro certo, sem funcionalidade nova.
- **Depende de:**
  - D-64, D-69, D-80 (aprovadas);
  - P6 e P7 (aprovadas);
  - registro da direção de que este adendo vale para a H1;
  - conferência curta do `revisor` desta seção.

  **Nenhuma D-\* pendente.** Item condicional: 5b (D-82).
- **Pode tocar:**
  - `apps/web/src/components/renave/*.tsx`;
  - `apps/web/src/components/garage/format.ts`;
  - `apps/web/src/lib/apiClient.ts` (só tipos e chamadas da garagem);
  - `packages/shared-domain/src/` (arquivo novo de moeda; `value-objects/br-validators.ts`);
  - `apps/api/src/infra/renave-dealer-pg.ts` e `renave-dealer-panel.ts`;
  - `apps/api/src/server.ts`: só o bloco da garagem `:964-1176` e as linhas `:754,803,857`;
  - testes novos `fase53-h1-*`, os fixtures listados e `package.json` (lista de testes).
- **Não pode tocar:**
  - Fiscal (`components/fiscal/**`, `fiscal-documents.ts`, `fiscal-garage-adapter.ts`);
  - frota;
  - `CrudTwoTabShell.tsx`;
  - `CrudFormSection.tsx` (o `maskCnpj` de `:32` é da frota);
  - `GarageHero.tsx`;
  - migrations.

**O que será feito:**

1. **Sem valor pré-preenchido.**
   - Compra e preparo começam vazios (`GarageOperationsViews.tsx:110-111`).
   - Sai o ×1,12 (`:474-479`). O campo de venda começa vazio e mostra o preço anunciado só como referência, quando o veículo o tiver gravado.
   - Cadastro sem ano, cor, km ou UF padrão (`GarageStockCrud.tsx:58-73`) e sem `|| 2024`, `|| 0`, `|| 'Prata'`, `|| 'PE'` (`:191-197`).
   - Pessoa sem `'PE'` e sem `'Recife'` (`GaragePeopleCrud.tsx:41,48,59,64,79`).
   - **Placeholders** deixam de parecer dado: campos de dinheiro mostram "0,00" (`GarageOperationsViews.tsx:275,283,527`); cor, km e cidade mostram texto neutro ("cor do documento", "km do painel", "cidade") em `GarageStockCrud.tsx:734,744` e `GaragePeopleCrud.tsx:383`.
2. **Ano, cor e km obrigatórios** na tela e no servidor, nos dois modos.
   - `POST /vehicles` responde 422 se `yearFab`/`yearModel` estiverem ausentes ou não forem inteiros, se a cor vier vazia, ou se `odometerKm` estiver ausente ou não for inteiro ≥ 0.
   - Sai o `|| 'Prata'` e o `?? 0` do servidor (`renave-dealer-pg.ts:790-791`; memória `:1510` e vizinhas).
   - Os `DEFAULT` do banco (`009:40-41,45`) ficam. Um teste garante que todo INSERT de veículo manda cor, km e UF explícitos.
3. **UF sem reserva `'PE'`.**
   - Servidor: `renave-dealer-pg.ts:254` (parâmetro padrão), `:262` (nota específica de PE em `buildDefaultUfFeeConfig`), `:629`, `:769`, `:1264`, `:1452`, `:1515`; `server.ts:754,803,857` (modo memória das configurações), `:997`, `:1140`.
   - Telas: `GarageOperationsViews.tsx:175,724,733,746,793,881`; `GarageStockCrud.tsx:58,104,158,197,202`; `GaragePeopleCrud.tsx:41,59,64,79`.
   - Sem `dealerUf`, o `/overview` devolve `pilotUf: null` e não consulta taxas.
   - A tela diz "UF da loja não configurada" e aponta para as configurações.
   - Cadastrar veículo exige `uf` no corpo (422 "informe a UF do veículo").
4. **Moeda BR por função pura única** em `packages/shared-domain`. Especificação fechada:
   - remove "R$" (sem diferenciar maiúsculas) e todo espaço, inclusive o não separável, antes de ler;
   - qualquer "-" → recusa ("valor negativo não é aceito");
   - qualquer caractere fora de dígito, "." e "," → recusa;
   - no máximo uma vírgula. Com vírgula, a parte decimal tem 1 ou 2 dígitos ("85000,5" = 8.500.050 centavos; "0,001" → recusa "no máximo 2 casas");
   - a parte inteira é só dígitos ou grupos de milhar `^\d{1,3}(\.\d{3})+$`. Ponto fora desse padrão é recusado com "use vírgula para centavos": "1500.50", "85.5", "1.50", "1.5000" → recusa; "85.000" = 8.500.000; "1.500" = 150.000;
   - ponto depois de vírgula ("85,000.00") → recusa;
   - teto 99.999.999,99 (9.999.999.999 centavos); acima → recusa;
   - vazio → `{ vazio: true }`. Quem chama decide se pode (preparo pode; venda não);
   - conta feita com texto e inteiros, nunca com `Number()` sobre o texto bruto (armadilha 10 do plano);
   - campo com máscara em entrada, venda e taxas da UF (`GarageOperationsViews.tsx:136-137,397,725-727`).

   **Casos obrigatórios no teste:** "1500.50", "85.5", "1.50", "1.5000", "R$ 1.234,56" (123456), " 85 " (8500), "-1", "0,001", "85.000", "85.000,00", "85000", "85000,5", "85,000.00", "", "0,01" (1), "99.999.999,99", "100.000.000,00", "1,5" (150), e entrada com espaço não separável.
5. **Dinheiro no servidor (N1), nos dois modos e no pool simulado:**
   - (a) Venda: `saleValueCents` precisa ser `number`, `Number.isSafeInteger` e > 0 (`renave-dealer-pg.ts:1071-1079,1142`; memória `:1687`).
   - (b) Entrada: `purchaseValueCents` e `prepCostCents`, **se vierem**, inteiros seguros; compra > 0, preparo ≥ 0. Ausentes = 0, como hoje (`:998`), o que o painel já trata como "sem dado" (`renave-dealer-panel.ts:122-123`). Se a **D-82** for aprovada antes do fim da H1, a compra passa a ser obrigatória na tela e no servidor, com rótulo "valor do veículo declarado pela loja (art. 16, IV)" no veículo próprio. Senão, isso vai para a H2.
   - (c) `POST /vehicles`: se vierem custos (`server.ts:1048-1049`; `renave-dealer-pg.ts:796-797`), mesma validação. Quem pode mandar é da H2.
   - (d) Taxas da UF: inteiro ≥ 0 ou nulo.
   - Mensagens em português; texto (string) no lugar de número → 422.
6. **Código de segurança do CRV (D-69 e achado 3):**
   - (a) Um serializador único de veículo para resposta, nos dois modos, tira `crvSecurityCode` e acrescenta `crvSecurityCodeInformed`. Aplicado a toda resposta da garagem que leva veículo: `/overview` (`renave-dealer-pg.ts:554,633`), criar, aptidão, entrada, venda, confirmar CRV, vinculado e preço anunciado. O `mapVehicleRow` continua interno, porque a venda precisa do valor (`:1109`). O painel já não lê o código (`renave-dealer-panel.ts:461-463`).
   - (b) Venda: com código gravado, a venda usa o gravado. Se o corpo mandar código ou número de CRV **diferente** do gravado → 409 "código de segurança já informado; a troca é pela ficha do veículo, com gerente". Igual ou ausente → segue. Sem gravado → aceita o do corpo, porque o art. 18, II o exige. Vale para PG (`:1108-1109,1129-1130`) e memória (`:1681-1682,1690-1691`).
   - (c) Criar veículo: primeira informação livre.
   - (d) Nenhum payload de WORM leva o código. Hoje não leva: payloads em `:732,806,879,1046,1183,1218,1252,1297,1419`; o teste trava isso.
   - (e) Tela: `apiClient.ts:1453` troca o campo por `crvSecurityCodeInformed`. O campo de `GarageStockCrud.tsx:758-759` passa a ser só escrita, nunca preenchido, e mostra "informado: sim/não".
   - H-V6-09 confirmada por busca em 2026-12-11: os únicos usos no front são `apiClient.ts:1453,1785,1838` e `GarageStockCrud.tsx:54,70,196,758-759`.
7. **Textos (D-80 e P6).**
   - D-80: `GarageOperationsViews.tsx:156-158,175,419,438,586-589,747`; `GarageStockCrud.tsx:303-312,330-332,543-548`. "Protocolo" vira "Registro interno nº … (RENAVE simulado, não enviado)".
   - Números novos com prefixo `SIM-`: `RENAVE-ENT-` (`renave-dealer-pg.ts:958`) → `SIM-ENT-`; `RENAVE-SAI-` (`:1117`) → `SIM-SAI-`; código de estoque `EST-` (`:959`) → `SIM-EST-`; protocolo de aptidão (`:865-867`) e equivalentes do modo memória, achados por busca de `RENAVE-` no arquivo. Registros antigos mantêm o número (nada de UPDATE). Ajustar `tests/integration/fase16-renave-dealer-bloco1.test.mjs:164` para `SIM-ENT-`, explicando no relatório. Livro: "Confirmada (simulada)" quando `provider_id = 'SERPRO_HOMOLOG'`.
   - **P6:**
     - C2: `GarageOperationsViews.tsx:253` → "Veículo próprio da loja (art. 16: o registro não pede chave de NF-e)"; `:330` → "Art. 16: o registro não pede chave de NF-e; obrigação fiscal a confirmar com o contador".
     - C3: `GarageStockCrud.tsx:476` → "Consulta de débitos e restrições (art. 11, § 2º)".
     - C5: `renave-dealer-pg.ts:1209` → registro interno do novo CRV (CRLV-e), "no RENAVE real a informação vem do sistema (art. 18, § 4º)"; nos botões de confirmar transferência (`GarageStockCrud.tsx:457-461`, `ActionCockpit.tsx:813-820`, `GaragePanelContainer.tsx:206-217`), "novo CRV (CRLV-e)".
     - C6: `renave-dealer-pg.ts:396` → citar "art. 5º, VI (NF-e correspondente ao registro)" e tirar "detectável no SPED".
     - C7: `renave-dealer-pg.ts:493` → "Certificado digital e-CNPJ ICP-Brasil válido (arts. 10 e 30)".
     - **Não** mexer em `'e-CNPJ A1'` da Torre (frota), que `fase47-t2-torre-api.test.mjs:541` afirma.
   - **HF item 5 (C10):** nenhum texto de venda diz "comunicado", "comunicação de venda feita" ou "transferido".
8. **Livro na tela:**
   - aba usa `/book` paginado, não o `/overview` com `LIMIT 100`;
   - cor pelo status gravado (`CONFIRMADA`, `REJEITADA_COM_CRITICA`, `CANCELADA`, `PENDENTE`, `ENVIADA`; hoje compara `CONFIRMED`/`REJECTED`, `GarageOperationsViews.tsx:853-855`);
   - tipo e título por mapa único no `format.ts` da garagem;
   - origem de data em português (`format.ts:155-159`).
9. **Margem com nome certo:** "Margem bruta estimada (venda − compra − preparação)"; percentual **sobre o preço de venda**; "?" com a fórmula; negativa em vermelho na venda e na lista (`GarageStockCrud.tsx:358-363`).
10. **Nulo = "—"** nos dois `fmtBrl` (`GarageOperationsViews.tsx:37-40`, `GarageStockCrud.tsx:75-78`).
11. **"Registrar venda" leva o carro** (`GaragePanelContainer.tsx:244`; `GarageStockCrud.tsx:487,584`).
12. **Duplicidade em português de garagem:** o `catch` da garagem (`server.ts:1169-1175`) trata o 23505 das rotas da garagem ("chassi já cadastrado nesta loja: abra a ficha"; "documento já cadastrado: abra a ficha"), sem mudar a mensagem global (`:2578-2581`).
13. **CPF/CNPJ com DV e CNPJ alfanumérico (P7):**
    - (a) `isValidCnpj` (`br-validators.ts:27-45`):
      - normaliza: maiúsculas e retirada de `.`, `/`, `-` e espaços;
      - aceita `^[0-9A-Z]{12}[0-9]{2}$`;
      - recusa 14 caracteres iguais;
      - valor do caractere = código ASCII − 48, com os mesmos pesos (`:31-32`).

      Testes: exemplo oficial `12.ABC.345/01DE-35` válido (HF:191); `11.222.333/0001-81` válido; `11222333000182` e `00.000.000/0000-00` inválidos (mantém `tests/contract/fase19-niches-catalog-and-validators.test.mjs:174-176`). `isValidCpf` não muda.
    - (b) Pessoa (`renave-dealer-pg.ts:689-690`; memória `:1467`): PF valida com `isValidCpf`, PJ com `isValidCnpj`; grava normalizado (cabe em `VARCHAR(14)`, `009:15`).
    - (c) Legado com DV inválido (H0: 3 pessoas): se o documento normalizado **já existe** na empresa, a gravação segue e devolve aviso "documento com dígito verificador inválido: corrija na ficha". Ler e vender para essa pessoa nunca trava (R-149). Documento novo inválido → 422.
    - (d) Tela de pessoas: máscara alfanumérica **própria da garagem** no lugar de `maskCnpj` e do `replace(/\D/g, '')` (`GaragePeopleCrud.tsx:54,129`).
    - (e) **Chave NF-e: não muda na H1** (D-89).
14. **Fila que limpa (parecer A3):** aptidão rejeitada deixa de contar como pendente quando há declaração posterior do mesmo veículo ou ele saiu da avaliação (`renave-dealer-panel.ts:613-623`; memória `:653-672`).
15. **Paridade memória × PG (N4):** a venda em memória confere gravame e débito (`renave-dealer-pg.ts:1675-1683` × `:1102-1107`).
16. **Recompra recusada pela rota até a H4 (achado 22, N2/N3):**
    - a função de entrada ganha a opção `allowRepurchase`, com padrão `true` para não mudar os testes de serviço;
    - a rota (`server.ts:1088-1089`) passa `false`;
    - **dentro** da transação, depois da trava (`renave-dealer-pg.ts:923-927`), se `!allowRepurchase && startsNewStockCycle(current)` (`:358-360`; estados `:347-351`) → 409 "A recompra deste chassi chega na próxima versão. Fale com o suporte.";
    - vale nos dois modos;
    - os testes que afirmam a reentrada no serviço (`fase35-audit-fixes-garagem.test.mjs:104,173,308`; `fase37-reaudit-garagem.test.mjs:225-283`) continuam como estão;
    - teste HTTP novo prova a recusa;
    - a H4 remove a opção.
17. **Testes `fase53-h1-*.test.mjs`, registrados no `package.json`:**
    - `moeda`: tabela do item 4;
    - `servidor-dinheiro`: item 5, nos dois modos e no pool simulado;
    - `crv`: varre o JSON de **todas** as rotas da garagem nos dois modos e acha zero `crvSecurityCode`; venda com código diferente → 409; WORM sem código;
    - `textos-literais`: escopo `apps/web/src/components/renave/`, `renave-dealer-pg.ts`, `renave-dealer-panel.ts` e o bloco da garagem do `server.ts`. Proíbe: `useState('<número>')` em dinheiro, `1.12`, `'Prata'`, `25000`, `'Recife'`, `|| 'PE'`, `?? 'PE'`, `= 'PE'`, "bastidores", "enviadas à integradora", "RENAVE ✓", "Margem Líquida", "detectável no SPED", "e-CNPJ A1", "aptidão prévia". Exceções nomeadas pelo **conteúdo da linha**, não pelo número. Confere a presença dos textos novos de P6;
    - `uf-cadastro`: itens 2 e 3;
    - `pessoas-dv`: item 13;
    - `recompra-rota`: item 16;
    - `livro-fila`: itens 8 e 14;
    - `registro`: todo `tests/**/*.test.mjs` está listado em `scripts.test` do `package.json`.

**Regra de fixture (achado 13).** Fica autorizado acrescentar a fixture que omite campo agora obrigatório (ano, cor, km, UF, marcador de contrato quando a D-86 entrar), **sem mudar o que o teste afirma**. Cada arquivo tocado vai listado no `H1.md`. Lista já conhecida: `fase27-fiscal-api.test.mjs:236`, `fase30-precedencia-datas-garagem.test.mjs:56,75`, `fase35-audit-fixes-garagem.test.mjs:84,99`, `fase37-reaudit-garagem.test.mjs:118,134`, `fase25-garage-panel-api.test.mjs:49`. Teste que **afirma regra** (dinheiro, trava, papel, WORM) nunca é afrouxado: se ficar vermelho, a H1 para e consulta a tabela de riscos.

- **O que NÃO será feito:** schema; rota nova; permissões (H2); editar e desfazer (H3); chave NF-e com letras (D-89); Fiscal; frota.
- **Otimista:** edições locais e fixtures curtos. **Pessimista:** outro teste afirma texto ou prefixo retirado; uma resposta não mapeada ainda leva o código.
- **Ação → reação → contra-ação:**
  - teste vermelho por texto retirado → ajustar só se ele afirmava o conteúdo retirado, registrando no relatório;
  - teste vermelho por regra → parar;
  - resposta com código achada pelo teste `crv` → passar pelo serializador, nunca apagar o campo do tipo interno.
- **Detectar:** os testes do item 17; `tsc` e build; busca de `crvSecurityCode` no front.
- **Recuperar:** reverter a fase; nenhum dado muda.
- **Saída (por código de saída):** C1, C2, C3, C4, C5, C6 e C8 da §9 com exit 0; `outputs/fases/H1.md` com contagem de testes antes e depois, fixtures tocados e capturas 390 e 1600 px (evidência, não critério).
- **Aborto:** precisar de migration; precisar tocar Fiscal, frota ou `CrudTwoTabShell`; teste de regra vermelho sem saída em 2 tentativas; orçamento estourado.
- **Orçamento:** 190k tokens · 85 chamadas · 3 h · 2 tentativas.
- **Despacho:** `{o_que: higiene de balcão + textos P6 + CNPJ alfanumérico, pior_passo: parser de moeda e serializador sem código de segurança, modelo: sonnet (executor), esforco: medium, risco: dinheiro errado gravado}`

---

## 6. Mudanças nas demais fases

### 6.1 H0-bis — contagens que faltaram (nova; só leitura; antes de publicar o bloco A)
Mesmo método da H0 (`frotas_app`, `set_config`, `/*NO LOAD BALANCE*/`, READ ONLY + ROLLBACK). Conta:
- empresas com o nicho da garagem e `dealerUf` nulo. Se houver alguma, a publicação do bloco A depende de configurar a UF, senão a loja para de cadastrar (B-V6-04);
- veículos com cor 'Prata', km 0 ou ano 2024/2024, só para registro.

Grava a resposta do painel da 135 (30 dias, 90 dias, ano), sem documento de pessoa.
- **Saída:** `outputs/fases/H0-bis.md`. **Orçamento:** 15k tokens · 10 chamadas · 15 min · 2 tentativas. **Modelo:** haiku (batedor).

### 6.2 H3-M — migration 016 (nova; entre o bloco A e a H3)
- **Depende de:** D-68r, D-78r, D-88, D-90 (spec e ensaio); D-91 e "pode aplicar 016" (aplicação).
- **O que será feito:**
  1. spec do `arquiteto` (§4);
  2. revisão do `revisor` sobre a spec;
  3. SQL e `.down` pelo executor;
  4. teste estático `fase55-h3m-*`;
  5. `--dry-run` mostrando só a 016 pendente;
  6. ensaio `--rehearse --expect-pending 016` **fora do horário de uso**, com "pode de ensaio".
- **Não será feito:** aplicar sem "pode aplicar 016"; qualquer código de aplicação.
- **Otimista:** 5 linhas na fila, preenchimento trivial. **Pessimista:** o gatilho recusa INSERT por falta de contexto de empresa. A FK garante a linha do veículo, mas a RLS exige `app.empresa_id`, que todo INSERT do app já define via `withTenantContext`; o ensaio confirma.
- **Detectar:** pós-checagem da migration; teste estático; contagem de retratos nulos = 0 no ensaio.
- **Recuperar:** `.down` (aborta se houver `CANCELAMENTO`).
- **Saída:** C1, C2, C7 e C8 com exit 0; spec com "APTO" do `revisor`; `outputs/fases/H3M.md`.
- **Aborto:** precisar de mudança destrutiva; ensaio com erro duas vezes; outra migration pendente no disco (D-90).
- **Orçamento:** spec 50k (Opus) · SQL, teste e ensaio 60k (Sonnet) · 30 chamadas · 2 h · 2 tentativas.

### 6.3 H2 (deltas; substituem o que divergir)
- **Matriz por rota (D-65r):** tabela única `rota → ação → papéis` no código. Teste que extrai as rotas de `server.ts:985-1168` e `renave-dealer-panel.ts:864-958` e falha se alguma faltar na tabela. As rotas, conferidas em 2026-12-11, estão no ledger do adendo, §3.
- **D-83:** gravação e leitura sensível releem `role` e `ativo` (`frotas.usuarios`, mesma consulta de `auth-service.ts:329,439`) dentro do `withTenantContext` da própria rota.
- **D-70r:**
  - `GET /people` mascarado para **todos**;
  - `GET /people/:id` (nova) com CPF completo para gerente e dono;
  - exportação de pessoas como rota do servidor, só ADMIN. O CSV deixa de ser montado no cliente **só na tela de pessoas da garagem**, por propriedade do `CrudTwoTabShell`, sem mudar a frota (`CrudTwoTabShell.tsx:244-267`; coluna `GaragePeopleCrud.tsx:209`);
  - `maskCpfPrivacy` vai para `packages/shared-domain` e o front passa a importar de lá (`CrudFormSection.tsx:26`).
- **D-87:** `fiscal-documents.ts` (`:143` e rotas `:844-858`) mascara documento de PF para OPERATOR, em todos os nichos. Exceção nomeada à instrução 8 do executor, com conferência das telas do Fiscal.
- **D-66r:**
  - custo = compra + preparo gravados;
  - compra 0 = custo desconhecido → exige motivo do gerente;
  - motivo sem documento (achado 10).
- **D-82**, se aprovada e ainda não feita na H1.
- **Achado 17:** prefixos de chave reservados.
- **D-86:** marcador `contratoGaragem: 2` exigido em toda gravação da garagem; o front manda; 409 `APP_DESATUALIZADO` para quem não manda. Fixtures de teste HTTP recebem o marcador (regra de fixture).
- **`POST /vehicles`:** deixa de aceitar custos (422 "o custo é informado na entrada").
- **D-84:** aviso na tela de usuários de empresa com os dois nichos.
- **Saída:** C1–C6 e C8; teste de registro de rotas; varredura do JSON de todas as rotas da garagem e do Fiscal com OPERATOR, com zero CPF de DV válido completo; `revisor` sem crítico.
- **Orçamento:** 200k tokens · 90 chamadas · 3 h 30 · 2 tentativas, mais o revisor (60k, Opus).
- **Publicação do bloco A** (H1 + H2): H0-bis feita; marcador D-86 no ar; versão do pacote sobe (`outputs/fases/P1-versao-pwa.md`, "Como subir a versão"); "pode".

### 6.4 H3 (deltas)
- **Depende de:** D-68r, D-71r, D-85, D-88; spec da 016 aprovada (para desenvolver); 016 **aplicada** (para publicar).
- **Item 1 (editar cadastro):**
  - identidade editável com motivo; o Livro fica protegido pelo retrato;
  - chassi só antes da entrada;
  - editar chassi, placa ou RENAVAM antes da entrada zera a aptidão (achado 23);
  - CRV e código pela regra da D-69: OPERATOR só preenche o que está vazio e só antes da entrada; troca, só gerente ou dono com motivo, e o WORM registra "alterado: sim".
- **Item 2:** vira **"editar preparação"** (com motivo; aviso depois da venda). Compra, venda, nota, partes, datas e título se corrigem só por estorno ou cancelamento (D-85).
- **Itens 5 e 6:**
  - `CANCELAMENTO` com `cancels_operation_id`, chave `cnc_<id>`;
  - regra da §3 nos leitores listados;
  - desvínculo fiscal na mesma transação;
  - chave de venda por contagem;
  - texto da P4: "Registro interno. No RENAVE real, o cancelamento depende de procedimento da SENATRAN e da integradora, não previsto na Res. CONTRAN 1.026/2026. A ATPV-e já assinada só se cancela nos casos do art. 29 da Res. 1.027/2026. NF-e: com o contador.";
  - o cancelamento não apaga a data e a hora originais (HF §4).
- **Item 7 (confirmar transferência):** `CONFIRMACAO_CRV` com `request_payload` em **contrato fixo** (`newCrvIssuedAt`, `evidenceNote`), lido pelo preenchimento da 017.
- **Item 8 (Livro):** lê o retrato; mostra a situação; modo memória com retrato no registro da operação.
- **Item 9 (fiscal):** "chave ligada a outra operação **efetiva** → 409".
- **Testes `fase56-h3-*`:**
  - cenário ponta a ponta "vender → cancelar → vender com a mesma nota";
  - estorno antes da 017 não deixa operação contando;
  - ordem do SQL no pool simulado;
  - matriz estendida;
  - varredura do WORM (achado 24).
- **Orçamento:** 240k tokens · 100 chamadas · 4 h · 2 tentativas.

### 6.5 H4 (deltas)
- **Migration 017**, não 016. **Depende de:** D-67r, D-71r, D-76r, D-78r, H3 publicada e D-91 resolvida. A HF já está concluída.
- **Pós-venda como tabela de eventos só de inclusão** (`renave_post_sale_events`):
  - tipo `COMUNICACAO_VENDA` com data informada, comprovante descrito, autor e data real do lançamento;
  - desfazer = evento que referencia o anterior, só ADMIN;
  - nada de colunas mutáveis no ciclo para isso (P3).
- **Preenchimento:**
  - só operações efetivas;
  - entrada estornada → ciclo `ESTORNADO` fora do painel;
  - comprovantes da H3 lidos do contrato do `request_payload`.
- **Espelho com escrita dupla obrigatório** (D-67r). O script de reparo idempotente é entregável, com contagem antes e depois.
- **Foto do painel** da 135 logo antes de aplicar a 017, comparada depois; mais a comparação pela função pura com fixtures (achado 14).
- **Recompra:** remove a opção `allowRepurchase`; aptidão do próprio ciclo.
- **Ensaio** fora do horário, com `lock_timeout`.
- **Testes:** `fase57-h4-*`.
- **Orçamento:** spec 80k (Opus) · 280k tokens · 115 chamadas · 4 h 30 · 2 tentativas.

### 6.6 H5 a H11 (deltas)
- **H5:**
  - D-75r com a P5: cada linha marcada "já em nome da loja (art. 16)" ou "comprado de terceiro antes da adesão (art. 15, a regularizar)";
  - tudo como registro interno;
  - o Livro mostra a **data real do lançamento** ao lado da data informada, nunca uma no lugar da outra (CTB 330 § 3º; Res. 1.026 art. 25; HF §6);
  - compra pode ficar "sem dado" só aqui (D-82);
  - testes `fase58-h5-*`.
- **H6:** migration **018**; testes `fase59-h6-*`; concorrência descrita como ordem do SQL no pool simulado (achado 19).
- **H7:** migration **019**; testes `fase60-h7-*`; o cancelamento desfaz pagamentos e despesas pela regra da §3.
- **H8:**
  - regras fechadas pela P1–P3: prazo do comprador = venda + 30 dias corridos, "estimado — termo inicial a confirmar"; prazo da comunicação = venda + 60 corridos, "a confirmar";
  - **nenhuma tela mostra "vencido"** até a direção registrar a confirmação do advogado ou despachante. "Situação: vencido" do plano original sai;
  - a contagem regressiva só aparece enquanto não houver evento `COMUNICACAO_VENDA`; a saída no RENAVE nunca marca a comunicação;
  - testes `fase61-h8-*`, inclusive "a palavra 'vencido' não aparece".
  - **Orçamento:** 120k · 50 chamadas · 2 h.
- **H9:**
  - o CNPJ alfanumérico já entrou na H1. Fica endereço, IE e papéis;
  - conferir na tela de compra os incisos II e VIII do art. 15 (HF C1: identificação prévia e data da assinatura do vendedor) e registrar a lacuna como pendência, sem construir;
  - testes `fase62-h9-*`.
  - **Orçamento:** 100k · 45 chamadas · 1 h 45.
- **H10:**
  - D-89: se a HF-bis confirmar a regra, a chave com letras entra numa função única do `shared-domain`, usada pela garagem e pelo Fiscal, reaproveitando `computeNfeKeyDvNumeric` (`nfe-access-key.ts:48`) em vez de mover `computeNfeCheckDigit`;
  - testes `fase63-h10-*`.
  - **Orçamento:** 160k · 70 chamadas · 3 h.
- **HF-bis (nova, só documento, Opus, a qualquer momento antes da H10):** ler no Portal da NF-e a NT Conjunta 2025.001 e a NT 2026.004 (chave de acesso com CNPJ alfanumérico: posições, regex e DV). Fontes secundárias indicam letras nas 12 primeiras posições do CNPJ e DV pela tabela ASCII; **não confirmado** em fonte primária. **Orçamento:** 30k tokens · 15 chamadas · 45 min.
- **H11:** acrescentar à auditoria final:
  - todo leitor da fila usa a regra da §3;
  - toda rota está na tabela da matriz;
  - nenhum texto mostra "vencido".

  **Orçamento:** 130k.

---

## 7. Ordem e dependências revisadas (substitui a §7 do plano)

```text
[feito] H0, HF                                    P1–P7 aprovadas
[D-64,69,80 + P6,P7 + adendo + revisor curto] -> H1
[D-65r,66r,70r,82,83,84,86,87]                 -> H2 -> revisor -> H0-bis -> "pode" -> PUBLICA BLOCO A
(em paralelo a H1/H2, só documento) [D-68r,78r,88,90] -> spec 016 (arquiteto) -> revisor da spec
H3-M: SQL 016 + teste estático + ensaio fora de horário -> [D-91 + "pode aplicar 016"] -> APLICA 016
[D-71r, D-85 + spec 016 aprovada] -> H3 -> revisor -> [016 aplicada] -> "pode" -> PUBLICA BLOCO B
[D-67r,71r,76r,78r] -> spec 017 -> revisor -> H4 -> [D-75r] H5 -> revisor -> "pode aplicar 017" + "pode" -> BLOCO C
[D-72] H6 (018) -> BLOCO D      [D-73, D-74] H7 (019) -> BLOCO E
[D-76r] H8 + [D-70r, D-71r] H9 -> BLOCO F
HF-bis (documento, qualquer momento) -> [D-79, D-89] H10 -> BLOCO G -> H11 -> H12 (TE/T10 do v5)
```

Notas de dependência:
- **H2** depende da H1 (mesmos arquivos: `server.ts`, `apiClient.ts`, telas da garagem) e das D-\* do lote H2. Não depende da 016.
- **H3** só depois do schema: desenvolve com a spec da 016 aprovada e publica com a 016 aplicada. A 016 é compatível com o código do bloco A e deve ser aplicada **assim que aprovada**, para fechar a R-124 cedo.
- **H4** depende de: D-71r (colunas de pessoa na 017); HF (feita) e D-76r, porque o pós-venda entra na 017; H3, porque o preenchimento lê cancelamentos e comprovantes.
- **Frentes concorrentes** (D-90, D-91):
  - nenhuma fase de outra frente que crie migration roda **dentro** de um bloco do v6 aberto;
  - o TE do v5 (`modo_demonstracao`, ainda sem migration: busca vazia em `database/migrations/`) e a migração do TyresControl pegam o próximo número livre quando criarem o arquivo;
  - a D-37 roda antes da 016 (D-91 (a)).

---

## 8. Migrations e testes: numeração reservada

Detalhe no ledger do adendo, §8. Em resumo:
- **Migrations, indicativas (D-90):** 016 fila (H3-M) · 017 ciclos, pessoas e pós-venda (H4) · 018 preparação (H6) · 019 venda (H7). Só uma pendente no disco por vez.
- **Testes:** `fase53` H1 · `fase54` H2 · `fase55` H3-M · `fase56` H3 · `fase57` H4 · `fase58` H5 · `fase59` H6 · `fase60` H7 · `fase61` H8 · `fase62` H9 · `fase63` H10 · `fase64` reserva. Outras frentes: `fase65+`. Substitui a numeração de testes do plano original (`fase55-h4`, `fase56-h5`, `fase57-h7`).

---

## 9. Critérios de saída verificáveis por código de saída

Comandos (rodar na raiz do repositório):

| # | Comando | Passa quando |
|---|---|---|
| C1 | `npm test` | exit 0 e resumo com `fail 0` (linha de base H0: 468 pass, `outputs/fases/H0.md:6`) |
| C2 | `node node_modules/typescript/bin/tsc --noEmit -p apps/api/tsconfig.json` | exit 0 |
| C3 | `node node_modules/typescript/bin/tsc --noEmit -p apps/web/tsconfig.json` | exit 0 |
| C4 | `npm run build:web` | exit 0 |
| C5 | `node --test` com os arquivos `faseNN-*` da fase | exit 0 (retorno rápido; os mesmos já estão em C1) |
| C6 | teste `registro` (H1) dentro de C1 | todo `.test.mjs` em disco listado em `scripts.test` |
| C7 | `node scripts/run-migrations.mjs --dry-run` e, com "pode de ensaio", `--rehearse --expect-pending <NNN>` | exit 0; exatamente 1 pendente, a da fase |
| C8 | `git status --porcelain` comparado com a lista "pode tocar" da fase | nenhum arquivo fora da lista (determinístico; arquivo fora = aborto) |

| Fase | Critério de saída |
|---|---|
| H0-bis | relatório gravado; nenhuma escrita (transação READ ONLY) |
| H1 | C1, C2, C3, C4, C5, C6, C8 |
| H2 | C1–C6, C8 + teste de registro de rotas dentro de C1 + veredito do `revisor` sem crítico |
| H3-M | C1, C2, C7, C8 + spec "APTO" do `revisor` |
| H3 | C1–C6, C8 + 016 aplicada (`--dry-run` sem pendente) + `revisor` sem crítico |
| H4 | C1–C8 + comparação do painel (antes × depois da 017) sem diferença sem recompra + `revisor` sem crítico |
| H5–H10 | C1–C6, C8 (C7 em H6 e H7) + matriz estendida dentro de C1 + `revisor` sem crítico |

Conferência visual (390/1600 px, claro e escuro) continua obrigatória como **evidência** no relatório, mas não é critério de saída.

---

## 10. Orçamento revisado para executor frio

Inclui ~40k tokens de leitura obrigatória (plano + adendo + ledgers + success).

| Fase | Modelo | Tokens | Chamadas | Tempo | Tentativas |
|---|---|---|---|---|---|
| Conferência curta do adendo (revisor) | opus | 40k | 20 | 40 min | 1 |
| H0-bis | haiku | 15k | 10 | 15 min | 2 |
| H1 | sonnet | 190k | 85 | 3 h | 2 |
| H2 | sonnet + opus (revisor 60k) | 200k + 60k | 90 | 3 h 30 | 2 |
| H3-M | opus (spec 50k) + sonnet (60k) | 110k | 30 | 2 h | 2 |
| H3 | sonnet + opus | 240k | 100 | 4 h | 2 |
| H4 | opus (spec 80k) + sonnet | 280k + 80k | 115 | 4 h 30 | 2 |
| H5 | sonnet + opus | 180k | 80 | 3 h | 2 |
| H6 | opus (spec) + sonnet | 170k | 75 | 3 h | 2 |
| H7 | opus (spec 70k) + sonnet | 280k + 70k | 120 | 4 h 30 | 2 |
| H8 | sonnet + opus | 120k | 50 | 2 h | 2 |
| H9 | sonnet + opus | 100k | 45 | 1 h 45 | 2 |
| HF-bis | opus | 30k | 15 | 45 min | 2 |
| H10 | sonnet | 160k | 70 | 3 h | 2 |
| H11 | opus + sonnet | 130k | 50 | 2 h | 2 |

Estourou: para ao fim do passo em curso, relatório, nenhuma publicação de meio bloco (R-144).

---

## 11. Riscos novos e revisados

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-151 | Troca da senha do `webadmin` derruba Frotas 360 e TyresControl no meio de um bloco ou migration (`docs/RECADO-DO-TYRESCONTROL-ao-FROTAS360-2026-12-10-migracao.md:16`) | Média | Crítico | Agenda da sessão de segredos conhecida antes de cada publicação | Não publicar nem aplicar no dia; D-37 antes da 016 | Troca agendada no dia | Direção (D-91) |
| R-152 | Leitor novo da fila ignora a regra de operação efetiva | Média | Alto | Teste estático do fragmento SQL (§3) | Corrigir o leitor | Teste vermelho | Revisor |
| R-153 | Aba antiga grava moeda errada depois da publicação | Alta sem D-86 | Alto | 409 `APP_DESATUALIZADO` registrado; teste de rota sem marcador | Estorno e nova entrada (D-85) | Gravação sem marcador aceita | Direção (D-86) |
| R-154 | Usuário rebaixado ou inativado grava por até 8 h | Média | Alto | Teste com token antigo e papel trocado | Releitura por gravação (D-83) | 200 com papel mudado | Direção (D-83) |
| R-155 | Papel único vale para frota e garagem em empresa híbrida | Baixa hoje (só a 135) | Médio | Contagem de empresas com os dois nichos | War game de papel por módulo | Primeira empresa híbrida real | Direção (D-84) |
| R-156 | CPF do comprador visível ao OPERATOR pelo Fiscal (`fiscal-documents.ts:143,844-858`) | Alta hoje | Alto (LGPD) | Varredura do JSON do Fiscal com OPERATOR | Máscara (D-87) | CPF de DV válido na resposta | Direção (D-87) |
| R-157 | Edição de custo ou identidade cria divergência fiscal permanente ou reescreve o Livro | Média | Alto | Teste de conciliação após edição; Livro com retrato | Estorno (D-85); retrato (D-88) | Livro passado mudou | Direção |
| R-158 | Dois arquivos de migration pendentes, ou número repetido entre frentes | Média | Alto | C7 (`--dry-run` com mais de 1 pendente) | Renumerar o não aplicado | Ensaio recusado | Direção (D-90) |
| R-159 | Venda refeita com a mesma NF-e falha (23505) ou fica sem vínculo depois do cancelamento | Alta sem a §3 | Alto | Teste ponta a ponta no pool simulado e em memória | Chave por contagem e desvínculo | Teste vermelho | Revisor |
| R-160 | Gatilho do retrato recusa INSERT e para entrada e venda | Baixa | Crítico | Ensaio; teste de INSERT no pool simulado | `.down` da 016 (sem `CANCELAMENTO`) | Erro de INSERT na fila em produção | Orquestrador; direção |
| R-161 | Recusa de recompra ficar só no serviço ou não sair na H4 | Baixa | Médio | Teste HTTP da H1; critério da H4 | Ajustar a rota | — | Executor |
| R-162 | CNPJ alfanumérico vaza para a frota (`maskCnpj` compartilhado, `CrudFormSection.tsx:32`; validador usado em `fase21-onboarding-and-demo-seeds.test.mjs:158`) | Baixa | Médio | C1; C8 (arquivo da frota fora da lista) | Máscara própria da garagem | Teste da frota vermelho | Executor |

**Revisados:**
- R-119: recuperar = estorno + nova entrada (D-85), não edição.
- R-124: detectar = pós-checagem `has_table_privilege` da 016 + teste estático. Antes da 016, a premissa "grant sem DELETE" é falsa (`009:183`).
- R-125: detectar = ordem do SQL no pool simulado + índice único parcial; corrida real não coberta.
- R-128: base = foto do painel logo antes da 017.
- R-130: → D-90.
- R-146: → D-91.

---

## 12. Correções de imprecisões do plano (achado 26)

1. `/electronic-book` está em `server.ts:1132-1154`. Em `renave-dealer-panel.ts:908-920` ficam `/book` e `/book/export`.
2. Hoje conferem papel: taxas da UF (`server.ts:1157`), parâmetros do painel (`renave-dealer-panel.ts:927`) e preço anunciado (`:947`). Não é só "mudar preço" (corrige o §0 do plano).
3. A H1 do plano citava "H-V6-11"; o certo é H-V6-09 (`war-game-v6-garagem-balcao.md:252`). Agora confirmada (§5, item 6).
4. N1 completo: `POST /vehicles` aceita custo sem validar (`server.ts:1048-1049`; `renave-dealer-pg.ts:796-797`). A web não manda custo no cadastro (`GarageStockCrud.tsx:185-197`).
5. N4 completo: o modo memória não grava WORM (nenhuma chamada de `appendWorm` em `renave-dealer-pg.ts:1438-1787`); a chave padrão da venda difere (`:1703` × `:1079`); a aptidão bloqueada em memória não volta o estado (`:1567` × `:845`). Testes de WORM só valem no pool simulado.
6. `maskCpfPrivacy` está no front (`CrudFormSection.tsx:26`) e vai para `packages/shared-domain` na H2.
7. H10: reaproveitar `computeNfeKeyDvNumeric` (`packages/shared-domain/src/nfe-access-key.ts:48`).
8. A §1.1 do plano listava 5 linhas de `'PE'` no servidor; a lista completa está na §5, item 3.
9. A §7.1 ("H3 não precisa de schema") fica revogada pela §3.

---

## 13. Instruções ao executor frio (acréscimos à §14 do plano)

1. Leia o plano v6, **este adendo** e os dois ledgers (v6 e adendo 01). Onde divergirem, vale este adendo.
2. Gates por fase: ledger do adendo, §4. Pendente → pare.
3. A H1 executa só a §5. Regra de fixture: §5. Nunca afrouxe teste de regra.
4. Toda leitura da fila usa a regra da §3, exceto a contagem da chave de entrada.
5. Nenhuma migration nova sem número confirmado no ledger (D-90) e sem conferir com `--dry-run` que só ela está pendente.
6. Fiscal só na H2 (D-87) e na H3 (vínculo e desvínculo), nos arquivos citados.
7. Nunca mostre "vencido" em prazo legal (P2).

**Comando de início da H1:** "Leia `project-war-game/war-games/war-game-v6-garagem-balcao.md`, `war-game-v6-addendum-01-auditoria-e-hf.md`, `ledger-v6-garagem-balcao.md`, `ledger-v6-addendum-01.md`, `success-v6-garagem-balcao.md` e `success-v6-addendum-01.md` completos. Não replaneje. Execute somente a Fase H1 conforme a §5 do adendo 01. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao final e entregue relatório curto em `outputs/fases/H1.md`."

**Comando da conferência curta (`revisor`):** "Confira só a §5 do `war-game-v6-addendum-01-auditoria-e-hf.md` contra os achados 3, 4, 5, 13, 20, 21, 22 e 30 de `outputs/fases/AUDITORIA-plano-v6.md`. Não edite arquivos. Entregue: cada achado resolvido ou não, com arquivo:linha, e o veredito APTO ou NÃO APTO para a H1."

---

## 14. Quadro: H1 pode começar?

**Sim**, e sem nenhuma D-\* pendente:

| Condição | Quem | Como verificar |
|---|---|---|
| D-64, D-69, D-80 e P6/P7 aprovadas | já feito | ledger v6, linha de 2026-12-11; ledger do adendo, §1 |
| A direção registra que o adendo 01 vale para a H1 | direção | frase no ledger do adendo: "Aprovo o adendo 01 do v6 como plano da H1. Não implemente além da H1." |
| Conferência curta do `revisor` da §5 contra os achados 3, 4, 5, 13, 20, 21, 22 e 30 | revisor (40k) | `outputs/fases/H1-conferencia-revisor.md` com APTO |

**Itens da H1 que dependem de D pendente:** só o 5b (D-82). Se a D-82 não estiver aprovada ao fim da H1, ele vai para a H2.

**Não publicar a H1 sozinha:**
- o vazamento do código de segurança não tem hoje quem o veja (1 usuário ADMIN, `H0.md:21`);
- sem a D-86, o app antigo continuaria gravando "85.000" como R$ 85,00.

**Antes de cada etapa:**

| Etapa | D-\* e condições |
|---|---|
| H2 | D-65r, D-66r, D-70r, D-82, D-83, D-84, D-86, D-87 |
| Publicar bloco A | H2 com `revisor` sem crítico; H0-bis; UF configurada nas empresas com garagem (B-V6-04); "pode" |
| Spec e ensaio da 016 (H3-M) | D-68r, D-78r, D-88, D-90 |
| Aplicar a 016 | D-91 resolvida; "pode aplicar 016" |
| H3 | D-71r, D-85 + spec 016 aprovada; publicar só com a 016 aplicada |
| H4 | D-67r, D-71r, D-76r, D-78r; H3 publicada |
| H5 | D-75r |
| H6 / H7 | D-72 / D-73, D-74 |
| H8 / H9 | D-76r / D-70r, D-71r |
| H10 | D-79, D-89 + HF-bis |

**Lotes sugeridos de aprovação:**
- **Lote H2:** "Aprovo D-65, D-66 e D-70 revisadas no adendo 01 e D-82, D-83, D-84, D-86 e D-87 conforme recomendação (a). Registre no ledger. Não implemente ainda."
- **Lote B:** "Aprovo D-68, D-71 e D-78 revisadas no adendo 01 e D-85, D-88, D-90 e D-91 conforme recomendação (a). Registre no ledger. Não implemente ainda."
- **Lote C em diante:** D-67r, D-75r, D-76r; depois D-72, D-73, D-74, D-79, D-89.

---

## 15. Não verificado neste adendo

- A suíte **não** foi rodada nesta Metade 1. A contagem 468 é da H0 (`H0.md:6`).
- Quais testes HTTP da garagem quebram com o marcador da D-86 e com a recusa de recompra pela rota. A lista sai da execução (regra de fixture).
- Se alguma resposta da garagem além das listadas leva CPF completo (H-V6-11). Verificar na H2 pela varredura do JSON.
- O comportamento do repositório de usuários do modo memória para a releitura da D-83 (H-V6-12).
- A forma exata da chave NF-e com CNPJ alfanumérico (D-89). Só há fontes secundárias, por exemplo o [blog TecnoSpeed sobre a NT Conjunta 2025.001](https://blog.tecnospeed.com.br/novo-cnpj-nota-tecnica/) e a [página da Senior sobre a NT 2026.004](https://documentacao.senior.com.br/exigenciaslegais/noticias/federal/2026/2026-05-04-nf-e-nfc-e-nota-tecnica-no-2026-004-v-1-00-atualizacao-do-schema-da-nf-e-nfc-e-para-adequacao-ao-cnpj-alfanumerico). Não servem de fonte para a regra.
- Se a D-37 será um arquivo numerado de migration ou um script à parte. A D-90 cobre os dois casos.
- O conteúdo do estudo de auditoria do Supervisor fora deste repositório (`IRIS Global/estudos/frotas360-auditoria-2026-12-10/README.md`).
- Os números de linha do `request_payload` e do gatilho da 011 citados para o desenho da 016 foram lidos; o comportamento do gatilho de retrato sob RLS só será provado no ensaio (R-160).

---

## 5-bis. Correções da conferência do revisor (2026-12-11) — VALEM SOBRE A §5 E O C8

Origem: `outputs/fases/H1-conferencia-revisor.md` (NÃO APTO → APTO com estas correções). Onde divergirem da §5 ou do C8 da §9, vale esta seção.

1. **(B1) "Pode tocar" ampliado:** além da lista da §5, `apps/web/src/components/garage/ActionCockpit.tsx` (só os textos C5, `:813-821`), `apps/web/src/components/garage/GaragePanelContainer.tsx` (só `:206-217` e `:244`) e `apps/web/src/App.tsx` (só a ligação `onNavigate`/`openViewTab` de `dealer-sale` que leva o id do veículo, `:1394-1425`). Manter o literal `onNavigate('dealer-sale')` no container; se não for possível, ajustar só `fase40-painel-garagem-google.test.mjs:39` para o literal novo, registrando no `H1.md`. Se o item 11 se mostrar maior que isso, o executor o tira da H1 (vai para a H2) e registra.
2. **(B2) C8 substituído:** no início da fase gravar `git status --porcelain` em `project-war-game/outputs/fases/H1-baseline-status.txt`. No fim, todo caminho de `git status --porcelain` e de `git diff --name-only` que não estiver na linha de base deve pertencer a "Pode tocar" ∪ {`project-war-game/outputs/fases/H1.md`, `project-war-game/outputs/fases/H1-baseline-status.txt`}. Nunca `git add` de arquivo da linha de base (recados, `frota360.conf.txt`, `logotipo/`).
3. **(B3) Regra de fixture ampliada:** documento de pessoa com DV inválido em fixture pode ser trocado por um de DV válido sem mudar o que o teste afirma (ex.: `12345678901` → `12345678909` em `fase16-renave-dealer-bloco1.test.mjs:83`). Lista conhecida acrescida de `fase16:83,105-119`, `fase29-012-capital-parado-e-ativo-generico.test.mjs:34-37` e `fase37:146-186`.
4. **(I1) Compra vazia:** a tela **omite** `purchaseValueCents` do corpo quando o campo está vazio (sem dado); o tipo em `apiClient.ts` passa a opcional; o servidor trata ausente como "sem dado" (como hoje) e **`0` explícito → 422**. A D-82 só muda isso depois.
5. **(I2) CNPJ alfanumérico na tela:** item 13(d) passa a cobrir `GaragePeopleCrud.tsx:54,129-135,149,160`; o teste `pessoas-dv` ganha checagem estática: `GaragePeopleCrud.tsx` não aplica `replace(/\D/g` ao `document`.
6. **(I3) Guarda de `'PE'`:** o teste proíbe o literal `'PE'` em qualquer contexto no escopo; escopo inclui `server.ts:740-880` além do bloco da garagem; telas: acrescentar `GarageStockCrud.tsx:373`, `GaragePeopleCrud.tsx:59,64` e `GarageStockCrud.tsx:104`.
7. **(I4) Cofre:** `renave-dealer-pg.ts:496-497` → "Certificado ativo no cofre de certificados" / "Envie o arquivo .pfx/.p12 válido no cofre de certificados".
8. **(I5) Taxa da UF:** ≤ 2.147.483.647 centavos (coluna INTEGER, `009:153-155`); acima → 422; teste `servidor-dinheiro` ganha o caso "30.000.000,00 numa taxa → 422".
9. **Cosméticos acatados:** incluir "detectavel no SPED" (sem acento) na lista proibida; prefixos `SIM-APT-` (`:866`, `:1579`) e `SIM-EST-` (`:959`, `:1622`); item 12 mapeia o 23505 pelo nome da restrição (chassi → mensagem do chassi; `idempotency_key` → "operação já registrada") e **sem** mensagem de documento (pessoa é upsert); teste de recompra também no pool simulado do PG com `allowRepurchase: false`; "informado: sim/não" na ficha (`GarageStockCrud.tsx:498-549`), não no formulário de criação; incluir `GarageOperationsViews.tsx:680` e `:824` (coluna/cabeçalho "Protocolo") nos textos D-80; o `H1.md` registra qual ramo do 5b foi executado e os desvios.
