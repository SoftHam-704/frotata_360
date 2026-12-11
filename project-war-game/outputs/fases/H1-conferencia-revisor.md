# Conferência curta do revisor — §5 do adendo 01 (H1) × achados 3, 4, 5, 13, 20, 21, 22 e 30

> Revisor (Opus, somente leitura), 2026-12-11. Objeto: `war-games/war-game-v6-addendum-01-auditoria-e-hf.md` §5 (e §9 para os critérios C1–C8), contra `outputs/fases/AUDITORIA-plano-v6.md`.
> Nada foi editado no código nem no plano. Sem commit, sem `.env`, sem banco. A suíte **não** foi rodada; tudo abaixo vem da leitura do código com arquivo:linha.

## Veredito: **NÃO APTO** para a H1 como está

São três defeitos de plano que travam um executor frio, todos corrigíveis só com texto na §5/§9 (nenhum pede D-\* nova):
1. a lista "Pode tocar" não inclui arquivos que a própria §5 manda editar, e o C8 manda abortar quando isso acontece (B1);
2. o C8 falha de forma determinística já no estado atual do repositório e com o próprio `H1.md` (B2);
3. um teste antigo (`fase16`) fica vermelho pela validação de DV do item 13, e a regra de fixture não autoriza o ajuste (B3).

Com as correções da §4 aplicadas ao texto da §5/§9, a H1 fica **APTA**. Não é preciso nova conferência completa: basta o orquestrador conferir que as 3 correções B e as 5 I entraram.

---

## 1. Achado por achado

| # | Situação | Evidência (código conferido) |
|---|---|---|
| 3 | **Resolvido** | §5 item 6b cobre PG (`renave-dealer-pg.ts:1108-1109` lê o corpo antes do gravado; `:1129-1130` grava) e memória (`:1681-1682`, `:1690-1691`). 409 só quando o corpo difere do gravado; sem gravado, aceita (art. 18, II). Nenhum teste manda CRV no corpo da venda (busca em `tests/`: só fixtures de cadastro). O item 6a (serializador) cobre todas as rotas que devolvem veículo (`server.ts:992-1130`); `/panel/vehicles` já usa colunas explícitas sem o código (`renave-dealer-panel.ts:461-463,701-724,760-769`). Payloads de WORM listados em 6d conferidos: nenhum leva o código. |
| 4 | **Parcial** (I1) | Servidor neutro: ausente = 0 = "sem dado" (`renave-dealer-pg.ts:998`; painel `renave-dealer-panel.ts:122-123`). Mas a tela continua mandando `purchaseValueCents: 0` quando o campo está vazio (`GarageOperationsViews.tsx:136,151`: `Number(...) \|\| 0`), e o item 5b recusa compra ≤ 0 "se vier". A §5 diz "quem chama decide (preparo pode; venda não)" e não diz nada da compra. Resultado: a loja que não sabe o custo de um carro próprio é obrigada a digitar um valor, que é exatamente o que o achado 4 queria impedir. |
| 5 | **Resolvido** | A especificação do item 4 fecha todos os casos pedidos ("1500.50", "85.5", "1.50", "1.5000", "R$ 1.234,56", " 85 ", "-1", "0,001") e o teto. Conferi a tabela de casos obrigatórios contra as regras: as saídas esperadas são consistentes entre si. As colunas de valor do veículo são `BIGINT` (`009:77-79,127`), e o teto 9.999.999.999 cabe nelas. Exceção: taxas da UF (ver I5). |
| 13 | **Parcial** (B3, C4) | A regra de fixture resolve "campo agora obrigatório omitido". Não cobre "valor de fixture agora inválido": `fase16-renave-dealer-bloco1.test.mjs:83` cria pessoa com o CPF `12345678901` (o DV correto seria `12345678909`). Com o item 13(b) isso vira 422, `seller.id` fica `undefined`, a entrada das `:149-161` cai em 422 "exige informar o vendedor" (`renave-dealer-pg.ts:910-911`) e o `assert.equal(entryRes.status, 200)` falha. A lista "já conhecida" também omite `fase16:105-119` e `fase29-012-capital-parado-e-ativo-generico.test.mjs:34-37`, que criam veículo sem cor e sem km. A regra autoriza esses ajustes, mas a lista não está completa. Os demais documentos de pessoa nos testes têm DV válido: `98765432100` (`fase16:96`, `fase25:142`, `fase27:255`), `52998224725` e `11144477735` (`fase32:46-47,86`). |
| 20 | **Resolvido no escopo; parcial na verificação** (I3, I4, C1) | O escopo está fixo. `GarageHero.tsx` e `crudSeedData.ts` ficam **fora** dele (`components/garage/`, `data/`), então não precisam de exceção. Os placeholders foram decididos (item 1). Mas o teste `textos-literais` fica vermelho por "e-CNPJ A1" em `renave-dealer-pg.ts:496-497` (nome do cofre), que o item 7/C7 não manda mudar (só `:493`). E o literal proibido "detectável no SPED", com acento, nunca casa com o código, que está sem acento (`:396`). |
| 21 | **Resolvido na lista; parcial na guarda** (I3) | A busca de `'PE'` em `apps/api/src` confere com a lista do item 3: `renave-dealer-pg.ts:254,262,629,769,1264,1452,1515` e `server.ts:754,803,857,997,1140`. Fora disso há só o comentário `:425` e o catálogo de demonstração (`demo-niches-catalog.ts:158,229`), que é legítimo e fica fora do escopo. Na tela falta `GarageStockCrud.tsx:373` (`data?.pilotUf ?? 'PE'`), mas o padrão `?? 'PE'` do teste pega essa linha. O teste **não** pega `useState('PE')` (`GaragePeopleCrud.tsx:59`), `emptyPersonDraft('PE')` (`:64`), `emptyDraft('PE')` (`GarageStockCrud.tsx:104`) nem `getOverview(tenantId, 'PE', …)` (`server.ts:754,803,857`, que ainda ficam fora do escopo "bloco da garagem"). |
| 22 | **Resolvido** (C5) | `startsNewStockCycle` (`renave-dealer-pg.ts:358-360`) cobre os três estados pedidos (`:347-351`) e também `sold_at` preenchido. A trava fica em `:923-927` e a chamada da rota em `server.ts:1088-1089` (PG e memória). Os testes que afirmam a reentrada chamam o serviço direto e continuam verdes com o padrão `true`: `fase35:104,173,308`, `fase37:225-283` e também `fase37:146-186`, que a lista não cita. Nenhum teste HTTP faz reentrada depois da venda (busca por `/entry` e `sale-exit` em `tests/`). |
| 30 | **Resolvido no validador e no servidor; parcial na tela** (I2) | O exemplo oficial `12.ABC.345/01DE-35` foi conferido à mão, com valor = ASCII − 48 e os pesos atuais (`br-validators.ts:31-32`): soma 459, DV1 = 3; soma 424, DV2 = 5. É válido. `fase19:174-176` e `fase21:158` (CNPJ numérico) continuam verdes. `onboard-tenant.mjs:67-68` tira as letras antes de validar, então a frota não muda (R-162). A conciliação fiscal já aceita alfanumérico (`fiscal-reconciliation.ts:85-88`). Na tela, porém, `GaragePeopleCrud.tsx:149` manda `document: draft.document.replace(/\D/g, '')`, e essa linha não está no item 13(d), que só cita `:54` e `:129`. Limite aceito pela D-89: entrada de vendedor PJ com CNPJ alfanumérico que emite NF-e continua recusada por `validateNfeAccessKey44`, que aceita só dígitos. |

## 2. Critérios de saída (§9) para um executor frio

- C1 a C6: verificáveis. Os arquivos existem (`apps/api/tsconfig.json`, `apps/web/tsconfig.json`, `node_modules/typescript/bin/tsc`, `scripts.build:web`), `scripts.test` lista os 55 `.test.mjs` e `dist/` está no `.gitignore`.
- **C8: não verificável como está escrito** (B2).
- O item 5b depende de um evento externo no meio da fase ("se a D-82 for aprovada antes do fim da H1"). Isso é aceitável se o `H1.md` registrar qual ramo foi executado, mas hoje a §5 não exige esse registro (cosmético).

## 3. Achados novos

### BLOQUEIA

**B1. A lista "Pode tocar" contradiz os itens 7 (C5) e 11, e o C8 manda abortar.**
- A §5 só libera `components/renave/*.tsx` e `components/garage/format.ts`.
- O item 7/C5 manda editar `apps/web/src/components/garage/ActionCockpit.tsx:813-820` ("Confirmar transferência" está em `:821`) e `components/garage/GaragePanelContainer.tsx:206-217`.
- O item 11 manda editar `GaragePanelContainer.tsx:244` (`onNewSale={(_vehicle) => onNavigate('dealer-sale')}`). Levar o carro até a tela de venda também exige `apps/web/src/App.tsx`: o `onNavigate` de `App.tsx:1400,1412` descarta qualquer argumento além do destino, e `RenaveDealerOperationsView.tsx:31-32` não recebe veículo.
- Cenário: o executor faz os itens 7 e 11, `git status` mostra arquivos fora da lista, e o C8 manda abortar. Se ele não fizer, entrega a H1 incompleta.
- Armadilha extra: `tests/integration/fase40-painel-garagem-google.test.mjs:39` afirma o literal `onNavigate('dealer-sale')` no container. Se o executor trocar por `onNavigate('dealer-sale', veh.id)`, esse teste fica vermelho, e a contra-ação "texto retirado" é ambígua para esse caso.

**B2. O C8 falha hoje, antes de qualquer edição.**
- `git status --porcelain` já lista 6 arquivos não rastreados fora da lista: `RECADO-DO-SUPERVISOR-…md`, `docs/RECADO-DO-TYRESCONTROL-…md`, `frota360.conf.txt` e 3 arquivos em `logotipo/`.
- A H1 precisa criar `project-war-game/outputs/fases/H1.md`, que não está em "Pode tocar". Esta conferência também aparece como não rastreada.
- Cenário: o executor termina tudo, roda o C8, vê arquivos fora da lista e aborta pela regra ("arquivo fora = aborto").

**B3. O fixture com CPF de DV inválido (`fase16:83`) fica vermelho pelo item 13(b), e a regra de fixture não autoriza o ajuste.**
- Detalhe na linha do achado 13, na tabela da §1. A contra-ação da §5 tem duas saídas: "teste vermelho por regra → parar" e "ajustar só se afirmava o conteúdo retirado". Nenhuma das duas cobre este caso.
- Cenário: o C1 nunca chega a `fail 0` sem improviso. Pela regra, o executor frio para.

### IMPORTANTE

**I1. Compra vazia na tela vira 0 e é recusada (o achado 4 volta pela tela).**
- `GarageOperationsViews.tsx:136,151` combinado com o item 5b.
- Cenário: entrada de veículo próprio com a compra em branco → corpo com `purchaseValueCents: 0` → 422 "compra > 0" → o usuário digita um número qualquer.

**I2. CNPJ alfanumérico continua recusado pela tela.**
- `GaragePeopleCrud.tsx:149` tira as letras antes do envio, e o item 13(d) não cita essa linha.
- Cenário: o executor corrige `:54` e `:129` como mandado; a validação da tela passa; o envio manda `123450135` (9 dígitos); o servidor devolve 422.
- Nenhum teste do item 17 pega isso, porque todos são de servidor.

**I3. A guarda de `'PE'` não cobre todas as formas (achados 20 e 21).**
- Os padrões `|| 'PE'`, `?? 'PE'` e `= 'PE'` não casam com `('PE'` nem com `, 'PE'`. O escopo também exclui `server.ts:754,803,857`.
- Cenário: o executor esquece `GaragePeopleCrud.tsx:59` e `:64`, `GarageStockCrud.tsx:104` ou `server.ts:754`, `:803` e `:857`, e de C1 a C8 fica tudo verde.

**I4. "e-CNPJ A1" em `renave-dealer-pg.ts:496-497` não tem destino.**
- O teste `textos-literais` proíbe o texto no arquivo, e o C7 só troca a `:493`.
- Cenário: o teste novo nasce vermelho e o executor inventa o texto do cofre. O menu chama o cofre de "Cofre e-CNPJ A1" (`App.tsx:523`).

**I5. Taxa da UF acima de R$ 21.474.836,47 vira erro 500.**
- As colunas de taxa são `INTEGER` (`009:153-155`). O parser aceita até 9.999.999.999 centavos, e o item 5d só exige "inteiro ≥ 0 ou nulo".
- Cenário: alguém digita "30.000.000,00" numa taxa → 3.000.000.000 centavos → PG 22003 "integer out of range". O `catch` da garagem não trata esse erro (`server.ts:1169-1175`) e o global devolve 500 (`server.ts:2566-2577`), porque a mensagem não casa com a regex de 422.

### COSMÉTICO

- **C1.** O literal proibido "detectável no SPED", com acento, nunca casa com o código (`renave-dealer-pg.ts:396` diz "detectavel", sem acento). A checagem de presença do texto novo de C6 compensa.
- **C2.** A "busca de `RENAVE-`" do item 7 não acha `APT-` nem `EST-` do modo memória (`renave-dealer-pg.ts:1579`, `:1622`), e o prefixo novo da aptidão não está definido.
- **C3.** O item 12 promete "documento já cadastrado: abra a ficha", mas pessoa é upsert e nunca gera 23505 (`renave-dealer-pg.ts:704`; memória `:1472-1477`). Além disso, o 23505 da garagem também pode vir de `idempotency_key` (`009:140`), e cairia na mensagem "chassi já cadastrado", que estaria errada.
- **C4.** A lista de fixtures da regra não tem `fase16:105-119` nem `fase29:34-37`.
- **C5.** O teste `recompra-rota` só prova a rota HTTP, que roda no modo memória. Falta o pool simulado do PG com `allowRepurchase: false`, mostrando que a recusa vem depois da trava (no padrão de `fase37:248-254`). A lista do item 16 também não tem `fase37:146-186`.
- **C6.** O item 6e põe "informado: sim/não" no formulário de **criação** (`GarageStockCrud.tsx:755-761`), onde ainda não há veículo. O lugar certo é a ficha (`:498-549`).
- **C7.** A coluna "Protocolo" do Livro (`GarageOperationsViews.tsx:824`) e o cabeçalho do CSV (`:680`) não estão na lista D-80 do item 7.

## 4. Correções exatas (texto a aplicar na §5/§9 para virar APTO)

1. **(B1)** Acrescentar em "Pode tocar":
   - `apps/web/src/components/garage/ActionCockpit.tsx` (só os textos C5, `:813-821`);
   - `apps/web/src/components/garage/GaragePanelContainer.tsx` (só `:206-217` e `:244`);
   - `apps/web/src/App.tsx` (só a ligação `onNavigate`/`openViewTab` de `dealer-sale` que leva o id do veículo, `:1394-1425`).

   Acrescentar à regra de fixture: "manter o literal `onNavigate('dealer-sale')` no container; se não for possível, ajustar só `fase40-painel-garagem-google.test.mjs:39` para o literal novo, registrando no `H1.md`". Alternativa: tirar o item 11 da H1 (vai para a H2) e manter o C5 só nos arquivos de `renave/`.
2. **(B2)** Trocar o C8 por: "No início da fase, grave `git status --porcelain` em `outputs/fases/H1-baseline-status.txt`. No fim, todo caminho que aparece em `git status --porcelain` e não está na linha de base deve pertencer a 'Pode tocar' ∪ {`project-war-game/outputs/fases/H1.md`, `project-war-game/outputs/fases/H1-baseline-status.txt`}. Vale o mesmo para os caminhos modificados em `git diff --name-only`".
3. **(B3)** Acrescentar à regra de fixture: "documento de pessoa com DV inválido em fixture pode ser trocado por um de DV válido, sem mudar o que o teste afirma (ex.: `12345678901` → `12345678909` em `fase16-renave-dealer-bloco1.test.mjs:83`)". Incluir `fase16:83,105-119` e `fase29:34-37` na lista conhecida (resolve também o C4).
4. **(I1)** No item 4/5b, fixar uma de duas regras, sem deixar a escolha ao executor:
   - "Compra vazia na tela → o campo `purchaseValueCents` é **omitido** do corpo (sem dado); o tipo em `apiClient.ts` passa a opcional; `0` explícito → 422"; ou
   - "`0` explícito é aceito como sem dado".
5. **(I2)** No item 13(d), trocar "`:54,129`" por "`:54,129-135,149,160`". No teste `pessoas-dv`, acrescentar uma checagem estática: `GaragePeopleCrud.tsx` não aplica `replace(/\D/g` ao `document`.
6. **(I3)** No teste `textos-literais`:
   - trocar `|| 'PE'`, `?? 'PE'` e `= 'PE'` por "o literal `'PE'` em qualquer contexto";
   - incluir no escopo `server.ts:740-880` (rotas de configurações), além do bloco da garagem. Dentro do escopo não há exceção necessária.

   Acrescentar `GarageStockCrud.tsx:373` à lista de telas do item 3.
7. **(I4)** No item 7/C7, acrescentar: "`renave-dealer-pg.ts:496-497` → 'Certificado ativo no cofre de certificados' / 'Envie o arquivo .pfx/.p12 válido no cofre de certificados'". A outra opção é nomear as duas linhas como exceção pelo conteúdo.
8. **(I5)** No item 5d: "taxa da UF ≤ 2.147.483.647 centavos (coluna `INTEGER`, `009:153-155`); acima → 422". Acrescentar ao teste `servidor-dinheiro` o caso "30.000.000,00 numa taxa → 422".
9. **(cosméticos, opcionais)**
   - Incluir "detectavel no SPED" (sem acento) na lista proibida.
   - Item 7: "`:866` e `:1579` → `SIM-APT-`; `:959` e `:1622` → `SIM-EST-`".
   - Item 12: mapear o 23505 pelo nome da restrição (chassi → mensagem do chassi; `idempotency_key` → "operação já registrada") e retirar a mensagem de documento.
   - Item 16: teste no pool simulado com `allowRepurchase: false`, com a recusa depois da trava.
   - Item 6e: "informado: sim/não" na ficha (`GarageStockCrud.tsx:498-549`).
   - Item 7: incluir `GarageOperationsViews.tsx:680` e `:824`.
   - O `H1.md` registra qual ramo do 5b foi executado.

## 5. O que foi verificado

- **Adendo:** a §5 inteira (`war-game-v6-addendum-01-auditoria-e-hf.md:224-360`) e as §9 (`:524-549`), §13 (`:620-632`) e §14 (`:636-670`).
- **Auditoria:** os achados 3, 4, 5, 13, 20, 21, 22 e 30.
- **API:**
  - `renave-dealer-pg.ts:240-1787`, nos trechos de validação, pessoa, veículo, aptidão, entrada, venda, CRV, vinculado, taxas, Livro e modo memória;
  - `renave-dealer-panel.ts:105-131,455-480,640-962`;
  - `server.ts:740-880,900-1176,2560-2588`;
  - restrições da `009` (`:24-25,94-95,140`) e tipos das colunas (`:77-79,127,153-155`).
- **Validadores:**
  - `br-validators.ts` inteiro, com o DV do exemplo oficial calculado à mão;
  - todos os usos de `isValidCnpj` e `isValidCpf` (`onboard-tenant.mjs:67-68`, `company-profile-service.ts:351`, `fase19`, `fase21`);
  - `fiscal-reconciliation.ts:85-102`.
- **Telas:**
  - `GarageOperationsViews.tsx`: `:30-180`, `:380-400`, `:470-482`, `:720-730` e os placeholders;
  - `GarageStockCrud.tsx`: `:40-220`, `:296-600`, `:720-780`;
  - `GaragePeopleCrud.tsx`: `:1-220`;
  - `RenaveDealerOperationsView.tsx`, `App.tsx:1394-1425`, `GaragePanelContainer.tsx:204-248` e `ActionCockpit.tsx:810-822`;
  - `apiClient.ts:1449-1455,1778-1790`.
- **Testes:**
  - todos os que criam veículo, pessoa, entrada ou venda da garagem (`fase16`, `fase25`, `fase27`, `fase29`, `fase30`, `fase32`, `fase35`, `fase37`);
  - os que leem a fonte da garagem (`fase22`, `fase26`, `fase40`) e `fase17:216-271`;
  - buscas em `tests/` por `crvSecurityCode`, `RENAVE-`/`EST-`/`APT-`, `pilotUf`, `ufFeeConfig`, `e-CNPJ`, "Cofre" e "par. 4o";
  - DV de todos os CPFs dos fixtures.
- **Literais proibidos:** cada literal do item 17 foi buscado em `apps/` com o escopo do teste aplicado.
- **Repositório:**
  - `package.json` (`scripts.test` com 55 arquivos; `build:web`);
  - `.gitignore` (`dist/`);
  - `git status --porcelain` atual.
- **Não verificado:** a execução da suíte, o `tsc` e o build. Nada foi rodado.
