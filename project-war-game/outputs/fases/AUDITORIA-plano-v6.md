# Auditoria adversarial do plano v6 (Garagem de balcão) — antes da execução

> Revisor (Opus, só leitura), 2026-12-11. Objeto: `war-games/war-game-v6-garagem-balcao.md`, `ledger-v6-garagem-balcao.md`, `success-v6-garagem-balcao.md`, com o parecer `specs/G-parecer-sr-aurelio-garagem.md` e o método (`SKILL.md`, `references/prompt-mestre.md` §19).
> Postura: refutar. Cada achado tem evidência com arquivo:linha, o cenário de falha e a correção sugerida **ao plano**. Nenhum código, banco ou documento do plano foi alterado.
> Gravidade: **BLOQUEIA** (a fase citada não pode começar) · **CORRIGIR ANTES DA FASE X** · **MENOR**.

## Veredito

- **H0 e HF podem começar como estão.** Uma é só leitura, a outra só documento. Recomendo acrescentar à H0, a custo baixo, as medições do achado 14 e a reserva do achado 18.
- **H1 não deve começar como está.** Os achados 3, 4, 5, 13, 20, 21 e 22 mudam o que a H1 entrega (dinheiro, código de segurança do CRV, critérios de saída). São ajustes de texto do plano. Só o achado 4 pede uma linha de decisão (D-66 ou H1).
- **H2 e H3 estão bloqueadas** até tratar os achados 1, 2, 6 a 12 e 23. Os achados 1 e 2 mudam o desenho do estorno e do cancelamento (D-68) e a ordem H3 × 016.

## Achados — BLOQUEIA

**1. BLOQUEIA H3 e H4 — O cancelamento deixa a original `CONFIRMADA`, e todo leitor da fila continua contando a operação cancelada.**
- Evidência: a conciliação fiscal gera um fato por operação com `status === 'CONFIRMADA'` (`apps/api/src/infra/fiscal-garage-adapter.ts:137`). A chave de idempotência da entrada conta todas as `ENTRADA_*` (`renave-dealer-pg.ts:931-936`). O preenchimento da 016 cria "um ciclo por operação de entrada confirmada" (H4 item 1). O Livro lista tudo (`renave-dealer-pg.ts:1348-1354`). A referência à original fica em `request_payload` (JSONB sem índice, `009:134`), que nenhum desses leitores lê.
- Cenário 1 (venda refeita com a mesma nota): a venda é gravada com o valor digitado errado e a NF-e certa; o ADMIN cancela (H3); a loja registra a venda de novo com a mesma chave. A chave de idempotência padrão é `sai_<veículo>_<8 últimos da chave>` (`:1079`). A venda no PG não procura chave já usada (`:1081-1153`), e o INSERT bate na unicidade `009:140`: erro 23505, resposta 409 "Registro duplicado (placa, RENAVAM, CPF ou AIT ja cadastrado)" (`server.ts:2571,2580-2581`). No modo memória a chave é `sai_<id>_<Date.now()>` (`:1703`): **o teste em memória passa e a produção falha**. Mesmo com outra chave de idempotência, o documento fiscal continua ligado à venda cancelada, porque o UPDATE só liga quando `stock_vehicle_id IS NULL AND operation_id IS NULL` (`fiscal-garage-adapter.ts:63-67`). A regra nova do H3 item 9 ("chave já ligada a outra operação → 409") recusa a venda legítima. A conciliação marca `CHAVE_REPETIDA` para sempre (`packages/shared-domain/src/fiscal-reconciliation.ts:157-160`).
- Cenário 2: um estorno de entrada é publicado no bloco B e depois a 016 é aplicada. O preenchimento cria um ciclo para a entrada estornada, que continua "confirmada". Resultado: ciclo fantasma no painel.
- Correção:
  - (a) Definir no plano **uma** regra de "operação efetiva": a operação que não tem `CANCELAMENTO` referenciando-a. Listar os leitores que passam a usá-la: conciliação, contagem de entradas, Livro, preenchimento da 016 e fila do painel.
  - (b) Guardar a referência numa coluna própria e indexada (`cancels_operation_id`, com FK composta e índice único parcial). Isso é schema: ou sobe numa migration pequena antes da H3, ou a H3 passa para depois da 016. A §7.1 ("H3 não precisa de schema") não se sustenta.
  - (c) Definir como a venda refeita reaproveita a chave da nota: desvincular o documento da operação cancelada na mesma transação do cancelamento, com trilha. Testar no pool simulado do PG.

**2. BLOQUEIA H3 — A integridade do Livro do art. 330 depende só de disciplina de código: `frotas_app` tem UPDATE e DELETE na fila.**
- Evidência: `GRANT SELECT, INSERT, UPDATE, DELETE` em `renave_operations_queue` (`009_frotas_renave_dealer_core.sql:183`, laço `:169-184`). Não há REVOKE posterior: nas migrations 010 a 015 só há REVOKE em `audited_savings` (015) e nas tabelas de preço e fiscal (011). Nenhum código faz UPDATE ou DELETE na fila hoje (busca vazia), então o REVOKE não quebra nada.
- Cenário: a R-124 manda detectar por "grant sem DELETE". Esse teste falha, ou é escrito sobre uma premissa falsa. Um bug numa rota nova (H3, H7) consegue reescrever o Livro sem que o banco recuse.
- Correção: `REVOKE UPDATE, DELETE ON frotas.renave_operations_queue FROM frotas_app` na mesma migration do achado 1 (ou na 016), com teste estático no padrão da 015 (`015_frotas_economia_so_inclusao.sql:40`). Corrigir o texto da R-124.

## Achados — CORRIGIR ANTES DA FASE H1

**3. A venda fura a D-69 (aprovada): o corpo da requisição sobrescreve o código de segurança gravado, sem motivo e sem trilha.**
- Evidência: `const crvSec = input.crvSecurityCode?.trim() || current.crvSecurityCode` (`renave-dealer-pg.ts:1109`) e `crv_security_code = $8` no UPDATE da venda (`:1130`). O modo memória faz o mesmo (`:1682,1691`). O plano diz "A venda segue usando o valor gravado (`:1109`)" (H1 item 7), mas a linha dá precedência ao valor enviado.
- Cenário: um OPERATOR (pode vender acima do custo) envia `crvSecurityCode: "X"` para um carro com "Y" gravado. "Y" vira "X" sem motivo e sem WORM, contra a D-69 ("troca só gerente/dono com motivo"). Vale também para `crvNumber` (`:1108,1129`).
- Correção: na H1, a venda só aceita CRV e código quando não há valor gravado (primeira informação). Se há valor gravado e o enviado é diferente: 409 "código já informado; a troca é pela ficha, com gerente". Registrar na D-69 que a primeira informação é livre (cadastro e venda) e a troca é restrita. O H3 item 1 deixa o OPERATOR editar o cadastro "antes da entrada" sem motivo, inclusive o código: aplicar a mesma regra.

**4. "Entrada exige inteiro > 0" obriga a inventar custo e contradiz a D-66 e o painel.**
- Evidência: H1 item 4. A D-66 e a H2 tratam "compra sem dado (0) → custo desconhecido". O painel trata 0 como "sem dado" (`renave-dealer-panel.ts:122-123,736-739`). Entrada de veículo próprio (`renave-dealer-pg.ts:906`) e estoque importado podem não ter custo conhecido.
- Cenário: a loja registra a entrada de um carro próprio, sem nota de compra, e precisa digitar um valor qualquer para passar. É número inventado (§5, restrição 1), e a trava da D-66 passa a usar esse número.
- Correção: decidir em uma linha (na D-66 ou na H1) que a compra é **opcional**: sem dado não é custo. A venda continua > 0 obrigatória. A coluna é `NOT NULL DEFAULT 0` (`009:77`): registrar que 0 segue sendo "sem dado" até haver schema, e que a trava da D-66 trata 0 como custo desconhecido.

**5. A especificação do parser de moeda deixa aberto o caso que mais erra no celular: ponto usado como decimal.**
- Evidência: H1 item 3 aceita "85.000", "85.000,00", "85000", "85000,5" e recusa "85,000.00". Não diz o que fazer com "1500.50", "85.5", "1.50" ou "R$ 1.234,56". Os testes do item 15 também não cobrem esses casos.
- Cenário: o executor implementa "tirar todos os pontos". "1500.50" (teclado Android com ponto) vira 150050, ou seja, R$ 150.050,00. É a R-119 de novo.
- Correção:
  - Ponto só vale como separador de milhar, em grupos de exatamente 3 dígitos. Qualquer outro ponto é recusado com "use vírgula para centavos".
  - Remover "R$" e espaços antes de ler.
  - Definir o teto (o item 15 sugere 99.999.999,99) e dizer que acima dele é recusa.
  - Testar: "1500.50", "85.5", "1.50", "1.5000", "R$ 1.234,56", " 85 ", "-1", "0,001".

**13. Testes antigos omitem cor e km: com a H1 ficam vermelhos, e a regra do plano proíbe ajustá-los.**
- Evidência: a H1 torna ano, cor e km obrigatórios (422). Testes criam veículo sem cor ou km: `tests/integration/fase27-fiscal-api.test.mjs:236`, `fase30-precedencia-datas-garagem.test.mjs:56,75`, `fase35-audit-fixes-garagem.test.mjs:84,99`, `fase37-reaudit-garagem.test.mjs:118,134`, `fase25-garage-panel-api.test.mjs:49`. A contra-ação da H1 só permite ajustar teste "que afirmava o conteúdo retirado".
- Cenário: o executor frio fica entre afrouxar a regra (proibido) e editar o fixture (não autorizado). Resultado: loop até estourar o orçamento, ou violação da regra.
- Correção: autorizar na H1 que fixture que omite campo agora obrigatório recebe o campo, sem mudar o que o teste afirma, com lista no relatório.

**20. O critério "busca de literais vazia" não é verificável e induz a remover código legítimo.**
- Evidência:
  - `GarageHero.tsx:126` usa `maxPositive * 1.12` como folga do eixo do gráfico, não como preço.
  - `crudSeedData.ts:82` tem `'PE'` na lista das 27 UFs.
  - Há placeholders com número e cidade: `GarageOperationsViews.tsx:275,283,527` ("85000", "1500", "168000"), `GarageStockCrud.tsx:744` ("25000"), `GaragePeopleCrud.tsx:383` ("Recife").
  - Testes e `scripts/seed-renave-demo-pe.mjs` usam 'Prata' e 'PE'.
- Cenário: a busca pega o gráfico e o executor muda a escala do painel, que é regressão proibida (§1.2). Ou a busca nunca fica vazia.
- Correção: fixar o escopo (`apps/web/src/components/renave/` e funções nomeadas da API), uma lista de exceções justificadas (`GarageHero.tsx:126`, lista de UFs) e uma decisão sobre os placeholders.

**21. A lista de `'PE'` de reserva no servidor está incompleta.**
- Evidência: o §1.1 lista `renave-dealer-pg.ts:254,629,769,1264,1452`. Faltam `renave-dealer-pg.ts:1515` (criar veículo em memória) e `server.ts:754,803,857,997,1140` (`dealerUf || 'PE'` e `getOverview(tenantId, 'PE', ...)`).
- Cenário: o executor segue a lista e o PE sobrevive no `/overview` local e nas configurações.
- Correção: trocar a lista por uma busca de `'PE'` em `apps/api/src`, com as exceções nomeadas.

**22. N2 e N3 seguem abertos em produção durante os blocos A e B, e há um conserto barato.**
- Evidência: a entrada só recusa `EM_ESTOQUE` e `ESTOQUE_VINCULADO` (`renave-dealer-pg.ts:948-950`). Um carro vendido com aptidão `APTO` antiga entra de novo pela API, e o `sold_at` é apagado (`:988-989`). A correção só vem na H4 (bloco C).
- Cenário: até a H4, uma chamada `POST /vehicles/:id/entry` num carro vendido faz a venda sumir do painel (N3) e reaproveita a aptidão anterior (N2).
- Correção: na H1, sem schema e nos dois modos, recusar entrada em `VENDIDO_AGUARDANDO_CRV`, `BAIXADO_CRV_EMITIDO` e `DEVOLVIDO_PROPRIETARIO` com 409 ("recompra chega na próxima versão"). A H4 tira a recusa.

## Achados — CORRIGIR ANTES DA FASE H2

**6. O papel vem do token (8 h) e não é relido: rebaixar ou inativar alguém não tem efeito imediato.**
- Evidência: o token dura 8 horas (`signAuthToken(..., ttlSeconds = 8 * 3600)`, `apps/api/src/infra/security.ts:88`). As rotas usam `auth.role` do token (`server.ts:707,983`). `role` e `ativo` só são lidos no cadastro de usuários (`auth-service.ts:329,439`).
- Cenário: o dono rebaixa um gerente para OPERATOR (ou o inativa) às 9 h. Até as 17 h ele ainda vende abaixo do custo e confirma transferência. A D-65, e a H7 com "vendedor é usuário ativo", pressupõem o papel atual.
- Correção: escrever na D-65 a consequência ("vale no próximo login; até 8 h de atraso"). Ou a H2 relê `role` e `ativo` por requisição nas rotas de escrita da garagem, dentro da transação que já existe.

**7. A matriz não cobre todas as rotas, a exportação de pessoas é feita no navegador e o CPF chega ao OPERATOR pelo Fiscal.**
- Evidência:
  - A matriz não tem linha para criar ou alterar pessoa (`server.ts:1014`), listar pessoas, `GET /panel-settings`, `/electronic-book` (`server.ts:1132`) nem para a leitura do Fiscal.
  - O CSV de pessoas é montado no cliente com o que o `/people` devolveu (`CrudTwoTabShell.tsx:244-267`); a coluna exportada inclui o documento (`GaragePeopleCrud.tsx:209`).
  - O Fiscal devolve `recipientDocument`, o CPF do comprador lido do XML (`fiscal-documents.ts:143`), em `GET /fiscal/documents` e `/documents/:id`, sem conferir papel (`:844-858`). A H2 exclui mexer no Fiscal.
- Cenário:
  - (a) O executor precisa decidir sozinho se o OPERATOR cria pessoa. Isso é "`D-*` no colo do executor", critério de aborto da §13.
  - (b) O gerente recebe CPF inteiro no `/people` e exporta pelo botão do CSV, contra "exportar pessoas só ADMIN".
  - (c) O OPERATOR abre Fiscal → Documentos e vê o CPF do comprador, contra a D-70. O critério do bloco A fica falso.
- Correção:
  - Uma linha da matriz por rota, inclusive GET e as rotas do Fiscal que expõem documento.
  - A lista de pessoas sai mascarada para todos; o CPF completo sai só numa rota de ficha (`GET /people/:id`), para gerente e dono.
  - A exportação de pessoas vira rota do servidor, só ADMIN.
  - Ou a D-70 declara o Fiscal fora, com o risco aceito.

**8. O teste da matriz é uma foto da H2: as rotas criadas da H3 à H10 podem nascer sem checagem.**
- Evidência: a H2 testa "todas as rotas" que existem nela. Os testes da H3 (item 11), H6 e H7 não pedem extensão da matriz.
- Cenário: a H3 cria `PATCH /vehicles/:id/costs` sem `requireGarageAction`. O teste da H2 continua verde e o OPERATOR edita custo.
- Correção: a matriz vira uma tabela única no código (ação → papéis), com registro obrigatório de cada rota da garagem. Um teste falha se houver rota de `/api/v1/renave-dealer/` fora da tabela. "Matriz estendida" entra no critério de saída de H3 a H10.

**9. A D-65 não diz que, em empresa híbrida, o mesmo papel vale para a frota e para a garagem.**
- Evidência: um papel por usuário (`002_frotas_auth_usuarios.sql:21`). O acesso ao módulo é por empresa, não por usuário (`server.ts:968`). A 135 já tem dados de frota e de garagem (`outputs/fases/T0.md`), e o v5 prevê empresa híbrida (D-59).
- Cenário: o encarregado da frota (FLEET_MANAGER) vira "Gerente" da garagem e vende abaixo do custo. O OPERATOR da frota vira vendedor.
- Correção: escrever a consequência na D-65 (a) e perguntar à direção. Ou acrescentar "papel por módulo" à opção (c).

**10. Motivo em texto livre vai para o WORM, que não se apaga: o plano detecta o CPF depois, em vez de impedir antes.**
- Evidência: `belowCostReason` com WORM (H2) e os motivos da H3, H6 e H7. O "marcar vinculado" já grava `reason` livre no WORM (`renave-dealer-pg.ts:1247-1253`). A própria R-139 diz "Não há apagar no WORM".
- Cenário: o gerente escreve "cliente João 123.456.789-09 pediu desconto". O CPF fica para sempre na trilha encadeada.
- Correção: o servidor recusa motivo com 11 ou 14 dígitos seguidos (ignorando pontuação) ou com CPF ou CNPJ de DV válido: 422 "não escreva documento no motivo". Vale para todas as rotas com motivo.

## Achados — CORRIGIR ANTES DA FASE H3

**11. Editar o custo depois da entrada cria divergência fiscal permanente, e o Livro continua com o valor errado.**
- Evidência: a conciliação compara o VALOR da operação (linha do veículo, `fiscal-garage-adapter.ts:154`) com a "via RENAVE" (valor gravado na operação, `:156`; `fiscal-reconciliation.ts:100-102,141-148`). A D-68 proíbe alterar a operação.
- Cenário: a entrada foi gravada com R$ 85,00 por causa do defeito B2. O gerente corrige para R$ 85.000,00 pela H3. A conciliação acusa "valor difere entre OPERACAO e RENAVE" para sempre, e o Livro exportado continua com R$ 85,00. A R-119 dá essa edição como recuperação, e ela não recupera o Livro.
- Correção: separar (a) dado interno editável (preparo, custo gerencial) de (b) dado registrado na operação (valor de compra e de venda, nota, partes), que só se corrige por estorno e novo registro. Ou definir que a conciliação usa o último valor corrigido, com trilha.

**12. Editar placa, marca ou modelo reescreve o Livro passado, porque o Livro é um JOIN com a linha atual do veículo.**
- Evidência: `listBookArt330Pg` imprime `v.vin_chassi, v.plate, v.brand, v.model` atuais (`renave-dealer-pg.ts:1348-1352,1369-1371`). A H3 item 1 permite editar esses campos depois da entrada.
- Cenário: carro vendido em março; em junho a placa muda para o padrão Mercosul. A reexportação do Livro mostra a placa nova na operação de março, contra a D-68 ("nada se reescreve").
- Correção: gravar um retrato da identidade do veículo em cada operação, no momento da gravação, e o Livro lê o retrato. Ou proibir editar identidade depois da primeira entrada (só por estorno).

**23. Editar o chassi em `APTIDAO_CONSULTADA` mantém a aptidão `APTO` do veículo anterior.**
- Evidência: H3 item 1 permite editar o chassi nesse estado. A entrada só confere `aptitude_status = 'APTO'` (`renave-dealer-pg.ts:951`).
- Cenário: a aptidão foi declarada para o chassi A; o chassi é corrigido para B; a entrada de B é aceita com a declaração de A (mesma classe do N2).
- Correção: editar chassi, placa ou RENAVAM antes da entrada zera a aptidão (`NAO_CONSULTADA`, `EM_AVALIACAO`) na mesma transação, com WORM.

## Achados — CORRIGIR ANTES DA FASE H0 (baratos; não impedem começar)

**14. A H4 compara o painel com a saída da H0, mas a H0 não fotografa o painel, e os blocos A e B mudam os números de forma legítima.**
- Evidência: H4 item 5 e R-128 ("H0 × H4"). As contagens da H0 não incluem o payload do painel. Cancelamentos e edições da H3 mudam vendas e margens antes da H4.
- Cenário: na H4 não há base, ou a base é de antes da H3. Toda diferença vira "regressão", ou passa a ser ignorada. O critério de saída da H4 deixa de ser verificável.
- Correção:
  - A H0 grava o painel (30 dias, 90 dias, ano) da 135.
  - A H4 tira outra foto logo antes de aplicar a 016 e compara contra ela, além da função pura com fixtures.
  - A H0 também conta: empresas com `dealerUf` nulo (sem UF configurada, a H1 impede o cadastro, B-V6-04) e veículos com 'Prata', km 0 ou ano 2024/2024 (prováveis padrões gravados, que hoje não têm plano de sinalização).

**18. Há uma frente concorrente de migrations não considerada, e uma decisão aprovada foi reaberta como opcional.**
- Evidência:
  - `docs/RECADO-DO-TYRESCONTROL-ao-FROTAS360-2026-12-10-migracao.md:20` pede para migrar pneus, diesel e viagens para o Frotas 360 e para "avisar o war game em andamento". A linha `:16` diz que a senha do `webadmin` é a mesma e que, na troca, o TyresControl para.
  - A D-37 foi aprovada (a) com "Bloqueia a G2" (`ledger-v4-garagem-painel-nfe.md:27`) e depois adiada (`:146`). O v6 a trata como "se a direção quiser" (R-146, B-V6-03).
  - A H0 repete o método do T0, que usa a credencial da estação (`webadmin`) com `SET LOCAL ROLE` (`outputs/fases/T0.md:3`).
- Cenário: a frente TyresControl pega a 016 primeiro. Ou a senha do `webadmin` é trocada (decisão já tomada) no meio de um bloco, a leitura do porteiro (`MASTER_DB_USER`) para e o login de produção cai durante uma publicação.
- Correção:
  - A B-V6-02 inclui a frente TyresControl na reserva de números.
  - A B-V6-03 vira: "a D-37 está aprovada; o adiamento cobre 016–018?".
  - Novo risco: corte não planejado pela troca da senha. Contra-ação: não publicar bloco com a troca agendada.

## Achados — CORRIGIR ANTES DA FASE H4

**15. As colunas do pós-venda são fixadas na 016 antes de a HF dizer o que a lei exige, e faltam gates.**
- Evidência:
  - A H4 item 1 cria as colunas do pós-venda para a H8. A H8 é "sem migration" e aborta se precisar de schema.
  - A H4 não depende da HF.
  - O gate da H4 no ledger (§1.1: D-67, D-78) não tem a D-71, que o plano exige.
  - Os comprovantes gravados pela H3 ficam em `request_payload` e não entram no preenchimento da 016.
- Cenário: a HF conclui que o termo inicial do prazo é a assinatura do ATPV-e ou a data da comunicação. Falta coluna, e a H8 aborta ou pede uma 019 fora da reserva. Outro caminho: a H4 começa com a D-71 pendente, porque o gate do ledger deixa.
- Correção: a H4 passa a depender de "HF concluída" e da D-71 (corrigir o ledger §1.1). O preenchimento da 016 lê as confirmações e os cancelamentos da H3.

**16. O rollback de código depois da 016 só funciona se a linha do veículo continuar espelhando o ciclo, e o plano deixa essa escolha para a spec.**
- Evidência: a H4 item 2 aceita "espelho com escrita dupla" ou "leitura só do ciclo". A seção "Recuperar" diz que a 016 é compatível com o código antigo. A mesma questão vale para o cache do preparo na H6.
- Cenário: a spec escolhe "leitura só do ciclo". Um defeito leva a voltar o código (sem `.down`). O código antigo lê `purchase_value_cents`, `prep_cost_cents` e `sold_at` desatualizados, e painel e venda ficam errados. Ao republicar, faltam ciclos para o que foi feito durante a volta.
- Correção: espelho com escrita dupla obrigatório até o fim do v6. O script de reparo idempotente vira entregável da H4, com contagem antes e depois, e cobre também a janela de rollback, não só a de aplicação (R-129).

## Achados — MENOR

**17. A chave de idempotência do estorno (`cnc_<id>`) pode ser ocupada antes pelo cliente.** A chave da entrada é aceita do corpo da requisição (`renave-dealer-pg.ts:936`; cliente em `apiClient.ts:1818`). Uma entrada enviada com `idempotencyKey: "cnc_rop_x"` faz o estorno futuro de `rop_x` falhar com 23505. Correção: reservar no servidor os prefixos `cnc_`, `ent_`, `sai_`, `apt_` e `est_` e recusar chave de cliente que comece com eles.

**19. Os testes de corrida e de concorrência pedidos na H3 e na H6 não rodam com a infraestrutura atual.** Os testes usam memória ou um pool simulado que só registra a ordem do SQL (`fase35-audit-fixes-garagem.test.mjs:204-216`). O ledger v4 já registra "concorrência real com duas conexões não testada" (`ledger-v4...md:148`). Correção: escrever na H3 e na H6 "teste da ordem do SQL no pool simulado: trava antes do UPDATE, predicado de estado, `rowCount` 0 → 409" e declarar que a corrida real não é coberta.

**24. A varredura do WORM por 11 dígitos dá falso positivo.** Os payloads trazem chave NF-e de 44 dígitos (`renave-dealer-pg.ts:1046,1183`), e a H3 grava o RENAVAM (11 dígitos) no antes e depois. Correção: procurar sequência isolada de 11 dígitos com DV de CPF válido (`isValidCpf`), excluindo os campos de chave e de RENAVAM.

**25. A troca de versão do app não é tratada.** O app só troca de versão quando a pessoa clica em "Atualizar agora" (`outputs/fases/P1-versao-pwa.md`, seção B). Depois do bloco A, quem não atualizar continua com "85.000" virando R$ 85,00 (`GarageOperationsViews.tsx:136`), e o servidor não tem como perceber. Correção: no bloco A, as rotas de escrita da garagem exigem o `buildId` mínimo num cabeçalho (ou um campo de versão do formato) e respondem 426 "atualize o app" ao cliente antigo. Subir a versão em cada bloco.

**26. Imprecisões do diagnóstico.** Não mudam o mérito, mas o plano afirma ter conferido cada linha.
- `/electronic-book` está em `server.ts:1132-1154`, não em `renave-dealer-panel.ts:908-920` (§1.2).
- O §0 diz "só 'mudar preço' confere papel". As taxas da UF e os parâmetros do painel também conferem (`server.ts:1157`, `renave-dealer-panel.ts:927`), como o próprio §1.1 diz.
- A H1 cita "H-V6-11", que não existe; o certo é H-V6-09.
- O N1 omite que `POST /vehicles` aceita custo sem validar (`server.ts:1048-1049`, `renave-dealer-pg.ts:796-797`). Com isso o OPERATOR grava custo no cadastro, contra a linha "Editar custos: não" da matriz.
- O N4 subestima a divergência entre os modos: a memória não grava WORM (o serviço em `:1438-1787` não chama `appendWormEventTx`), a chave padrão da venda difere (`:1703` × `:1079`) e a aptidão bloqueada não volta o estado a `EM_AVALIACAO` (`:1567` × `:845`). Os testes de WORM só valem no pool simulado do PG.
- `maskCpfPrivacy` está num `.tsx` do front (`CrudFormSection.tsx:26`) e a API não consegue importá-lo. É preciso movê-lo para `packages/shared-domain`.
- A H10 manda "mover ou espelhar" `computeNfeCheckDigit`, mas o `shared-domain` já tem `computeNfeKeyDvNumeric` (`nfe-access-key.ts:48`). Reusar a função existente.

**27. A D-77 reabre um item que o §5.6 diz estar decidido** ("consignação adiada; não reabrir"). Registrar como confirmação herdada da R-82, não como decisão pendente.

**28. "Exportar Livro: OPERATOR não" é cosmético.** O `/book` paginado fica aberto (até 200 por página, `renave-dealer-panel.ts:910`) e o Livro inteiro se remonta página por página. Aceitar isso de forma explícita (o Livro não tem CPF), ou restringir também o `/book`.

**29. O ensaio da 016 roda na produção e trava tabelas vivas.** O `--rehearse` executa o SQL em `BEGIN`…`ROLLBACK` no banco real (`scripts/run-migrations.mjs:179-192`); `ALTER TABLE` e o preenchimento seguram ACCESS EXCLUSIVE nas tabelas da garagem enquanto rodam. Correção: ensaiar fora de horário, com `SET lock_timeout` no início.

**30. O CNPJ alfanumérico fica adiado para a H9.** O DV novo da H1 (`isValidCnpj` remove letras, `br-validators.ts:28`) mantém recusada a PJ com CNPJ alfanumérico durante os blocos A a E. Não é regressão: hoje já recusa (`renave-dealer-pg.ts:689-690`). Recomendo que a HF trate o item 7 primeiro, para a H1 item 12 já aceitar se a regra fechar.

## Itens que deveriam ser D-* e não são

- Compra "sem dado" na entrada (achado 4).
- Papel do token × papel atual (achado 6).
- Papel por módulo em empresa híbrida (achado 9).
- O que se corrige por edição e o que se corrige por estorno (achado 11).
- Exigir versão mínima do app nas rotas de escrita (achado 25).
- Escopo do Fiscal na D-70 (achado 7).

## Os 15 NÃOs do método (prompt-mestre §19) e a doutrina de honestidade

Não há violação de execução: o plano não executa, não escreve código, não aplica migration e não publica.

Dois NÃOs ficam arranhados:
- "Inventar fatos ausentes": as imprecisões do achado 26 aparecem como conferidas.
- "Pular riscos": os achados 1, 2, 6, 7, 9, 11, 12, 18 e 25 não estão na tabela R-119–R-150.

Não encontrei número inventado no plano. Os tetos (500 linhas; 10 a 500 caracteres) estão propostos como decisão. Exceção: o "> 0" da entrada (achado 4) induz número inventado na tela.

## O que foi verificado e se confirmou

- **Diagnóstico §1.1.** Conferido no código:
  - `GarageOperationsViews.tsx:37-40,110-111,132-137,156-158,175,262-264,397-400,411-419,438,474-479,514-517,534-538,586-589,673,725-727,746-747,837-858`
  - `GarageStockCrud.tsx:58-78,181-197,303-312,358-363,457-461,487,543-548,584,747-762`
  - `GaragePeopleCrud.tsx:41-79,155`
  - `GaragePanelContainer.tsx:206-217,244`
  - `ActionCockpit.tsx:250-256,613,681,705,813-821`
  - `format.ts:155-159`, `GaragePanelView.tsx:50-54`, `CrudTwoTabShell.tsx:504-507`
  - `renave-dealer-pg.ts:41,206-268,358-360,524-599,624-672,689-724,769-797,836-881,923-1053,1071-1187,1189-1256,1303-1380,1466-1787`
  - `renave-dealer-panel.ts:109-131,219,613-672,908-958`
  - `server.ts:992-1175,2566-2585`
  - `fiscal-garage-adapter.ts:38-80,126-176`, `br-validators.ts:6-50`, `authz-roles.ts`
  - Migrations: `009:37-185`, `002:21`, `001:339-340`
- **Resultado:** os achados N1, N2, N3, N5, N6, N7, N8 e N9 procedem; o N4 procede, mas está incompleto (achado 26). Os itens B1 a B10 do parecer procedem.
- **Papéis:** `ADMIN`, `FLEET_MANAGER` e `OPERATOR` (`authz-roles.ts:1`; CHECK em `002:21`). A D-18 do v3 (`ledger-v3-nichos.md:20`) é compatível com a D-65 nas configurações.
- **Migrations:** a última é a 015; há `.down.sql` de 010 a 015; a próxima livre é a 016. O runner exige `--expect-pending`, e o ensaio aceita só uma migration pendente.
- **Testes:** 55 arquivos listados no `npm test`, todos os `.test.mjs` em disco estão na lista, e o último é `fase52-*`. A linha `fase16...:164` exige o prefixo `RENAVE-ENT-`. A contagem de 468 testes **não** foi verificada: a suíte não foi rodada.
- **Pgpool:** `pinPoolToPrimary` prefixa a dica em todo pool da aplicação (`tenant-schema.ts:270-295`), e o código que usa `withTenantContext` herda a dica. Scripts com `pg` cru continuam precisando dela, como o plano diz.
- **WORM:** `audit_events` e o histórico de preço são só SELECT e INSERT (`001:339-340`, `011:154-156`). A fila de operações **não** é (achado 2).
- **Corpus:** a margem bruta em % sobre o preço de venda (`13-gestao-indicadores.md`) e os prazos de 30 e 60 dias (`09-documentacao-transferencia.md:81-93`, com o termo inicial dos 60 ambíguo) conferem com o plano.
