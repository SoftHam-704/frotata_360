# WAR GAME v6 — Garagem de balcão (cadastro, entrada, preparação, venda, pós-venda, pessoas, permissões)

> Plano executável. O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para ao final.
> Versão `war-game-v6-garagem-balcao` (2026-12-11). Não sobrescreve v1–v5 nem adendos.
> Ledger: `../ledger-v6-garagem-balcao.md`. Success: `../success-v6-garagem-balcao.md`.
> Insumo principal: `../specs/G-parecer-sr-aurelio-garagem.md` (conferido por amostra no código; seção 1.1).

## 0. Resumo executivo (1 página, para a direção)

**Problema.** O painel da garagem é honesto, mas as telas de balcão são andaime: valores pré-preenchidos (R$ 85.000, 2024, Prata, 25.000 km, PE, Recife), moeda lida errado ("85.000" vira R$ 85,00), nada se corrige nem desfaz, carro sem CRV fica invendável, "estoque vinculado" sem saída, recompra de chassi vendido impossível pela tela, textos dizem que o RENAVE "roda nos bastidores" (é simulado), o código de segurança do CRV de todos os carros sai no `/overview` para qualquer usuário, e só "mudar preço" confere papel. O gerente de concessionária (parecer) **não compraria hoje**.

**O que o v6 faz.** Leva as telas de balcão a ferramenta de uso real em **7 blocos publicáveis em série**, cada um com auditoria do `revisor` e "pode" da direção, sem mexer no que já é bom (painel com fonte/fórmula, travas legais de aptidão/gravame, WORM, idempotência, RLS FORCE, Pgpool `/*NO LOAD BALANCE*/`). RENAVE real e emissão de NF-e continuam fora (D-09, D-33, G8).

| Bloco | Fases | Entrega | Schema |
|---|---|---|---|
| A | H1 + H2 | Verdade e higiene no balcão + permissões por papel + venda abaixo do custo só com gerente (servidor) | não |
| B | H3 | Corrigir e desfazer: editar veículo/custos com motivo, CRV na venda, sair do vinculado, estornar entrada, cancelar venda, confirmar transferência com data e comprovante, pessoa sem sobrescrita | não |
| C | H4 + H5 | Ciclos de estoque (recompra/troca honesta) + preço anunciado, datas na tela, importação do estoque inicial | 016 |
| D | H6 | Preparação por lançamentos (OS simples) somando ao custo | 017 |
| E | H7 | Venda completa: pagamento, financiamento, troca gerando entrada, vendedor/comissão, despesas, margem bruta e contribuição | 018 |
| F | H8 + H9 | Pós-venda com prazos legais (após fontes HF) + pessoas completas (endereço, IE, papéis) | não (usa 016) |
| G | H10 | Celular: cartões, chave NF-e assistida, entrada rápida | não |

Antes de tudo: **H0** (linha de base, só leitura) e **HF** (fontes jurídicas da garagem, em paralelo). No fim: **H11** (auditoria final e relatório) e **H12** (dados para o vídeo, dependente do TE/T10 do v5).

**Decisões para aprovar (recomendação sempre (a)).** Formato: `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`

| ID | Decisão | Recomendação (a) em uma linha | Libera |
|---|---|---|---|
| D-64 | Escopo e ordem | 7 blocos em série (tabela acima); fica fora: proposta/reserva/sinal, contrato com cláusulas, anúncio/leads, consignação, financeiro, garantia, contagem física, FIPE, margem mínima, RENAVE real, emissão NF-e | tudo |
| D-65 | Papéis | Usar ADMIN (dono), FLEET_MANAGER (rótulo "Gerente" na garagem) e OPERATOR (balcão/vendedor) com a matriz da H2 conferida no servidor; sem migration | H2 |
| D-66 | Venda abaixo do custo | Servidor calcula o custo; OPERATOR recebe 403 "peça ao gerente"; gerente/dono registram com motivo; evento WORM com custo e preço | H2 |
| D-67 | Ciclos de estoque | Tabela de ciclos (uma linha por entrada até a saída) na 016; painel passa a ler ciclos; recompra exige aptidão nova | H4 |
| D-68 | Corrigir e desfazer | Nada se apaga nem se reescreve: estorno/cancelamento é operação `CANCELAMENTO` nova que referencia a original; só ADMIN; texto "registro interno" | H3 |
| D-69 | Código de segurança do CRV | Só escrita: nunca volta em resposta, log, WORM ou exportação; tela mostra "informado: sim/não"; troca só gerente/dono com motivo | H1 |
| D-70 | Dados pessoais nas telas | CPF mascarado em listas, seletores e exportações para OPERATOR; completo só na ficha para gerente/dono; exportar pessoas só ADMIN; CPF nunca em WORM | H2 |
| D-71 | Pessoas | Criar e alterar viram rotas separadas (duplicado = 409 "abrir ficha"); vazio não apaga; DV de CPF/CNPJ; trocar documento só gerente/dono com motivo; endereço/CEP/IE na 016 | H3, H9 |
| D-72 | Preparação | Lançamentos simples (data, categoria, descrição, fornecedor, valor), só inclusão, correção por estorno; soma = custo de preparação do ciclo | H6 |
| D-73 | Comissão | Vendedor = usuário do sistema; comissão informada em reais por venda pelo gerente, sem regra automática; entra como despesa direta | H7 |
| D-74 | Pagamento, financiamento e troca | Linhas de pagamento que somam o preço (servidor confere); retorno da financeira separado; troca cria o veículo recebido em avaliação com o valor acordado | H7 |
| D-75 | Importação do estoque inicial | CSV com prévia e erros por linha; datas reais (INFORMADA); aptidão declarada por linha; sem chave NF-e entra com a divergência visível; só ADMIN; teto 500 linhas | H5 |
| D-76 | Pós-venda | Prazos de 30 e 60 dias só com a contagem confirmada na HF (até lá "prazo legal a confirmar"); comunicação de venda e transferência com data e comprovante; desfazer só ADMIN | H8 |
| D-77 | Consignação (R-82) | Continua fora do v6; war game próprio (contrato eletrônico registrado no RENAVE) | — |
| D-78 | Migrations | Três migrations aditivas (016, 017, 018), uma por bloco, sem DROP; números reservados no ledger; `--rehearse` e "pode aplicar" por migration | H4, H6, H7 |
| D-79 | Celular | Cartões abaixo de `md`, chave NF-e com colar/agrupamento/DV na hora, entrada rápida no fim; leitura por câmera fica fora | H10 |
| D-80 | Textos do RENAVE simulado | "Registro interno (RENAVE simulado, não enviado)"; números novos com prefixo `SIM-`; Livro mostra "Confirmada (simulada)"; selo verde "RENAVE ✓" sai | H1 |
| D-81 | Fontes jurídicas da garagem | Fase HF (como a TF do v5), Opus, fonte primária (Planalto, CONTRAN, gov.br) antes de qualquer prazo ou texto legal novo | HF, H8 |

**Três maiores riscos.** (1) R-126/R-127/R-128: ciclos de estoque mexem na fonte dos números do painel; erro aqui reabre o problema de "número sem verdade" que o v4 fechou. (2) R-124/R-147: estorno e cancelamento podem reescrever a história do Livro do art. 330 ou parecer ter efeito no RENAVE/SEFAZ. (3) R-119/R-123/R-134: dinheiro (parse de moeda, custo incompleto na trava de venda abaixo do custo, soma de pagamentos e troca superavaliada).

**Próxima ação humana.** Aprovar D-64 e D-81 (libera H0 e HF, só leitura) e D-69 e D-80 (libera H1). Pedir ao `revisor` a auditoria curta deste plano antes da H2 (auth e dinheiro).

---

## Preâmbulo

**"Não execute ainda. Primeiro simule como este projeto pode falhar."**
Nenhuma fase começa sem as `D-*` que ela exige aprovadas por escrito no ledger v6. Cada fase pode falhar; não há caminho feliz. Durante esta Metade 1 nenhum arquivo de código, banco, migration ou deploy foi alterado.

## 1. Contexto

O SoftHam Frotas 360 está em produção (`https://frotas360.softham.com.br`, SaveInCloud, PM2 `frota360`, banco `renave`, schema `frotas`, RLS+FORCE atrás de Pgpool-II, versão 1.1.0 publicada em 2026-12-11, ledger v5 §10). O módulo Garagem foi fechado no v4 com painel honesto (G1–G7) e o painel desenhado no Google AI Studio. As telas de balcão (`apps/web/src/components/renave/`) ficaram de fora do v4 e são o objeto deste plano.

Em produção, a última contagem conhecida da garagem (ledger v4, B-V4-10, 2026-12-10) era **uma empresa (135, homologação SoftHam), 4 veículos, 5 operações**, e um único usuário (o ADMIN da 135). A H0 recontará.

### 1.1 Diagnóstico confirmado no código (conferido nesta Metade 1)

Cada item abaixo foi lido no arquivo e linha citados. O que não foi conferido está marcado no fim.

**Valores inventados e moeda**
- Entrada nasce com compra `'85000'` e preparo `'1500'`: `apps/web/src/components/renave/GarageOperationsViews.tsx:110-111`.
- Moeda lida com `Number(v.replace(',', '.'))`: `GarageOperationsViews.tsx:136-137` (entrada), `:397` (venda), `:725-727` (taxas da UF; mesmo defeito, não citado no parecer).
- Venda sugere custo × 1,12: `GarageOperationsViews.tsx:474-479`. "Margem Líquida Estimada" é venda − compra − preparo: `:534-538`; o percentual é sobre o custo (`:399-400`).
- Cadastro nasce com 2024/2024, Prata, 25.000 km e UF PE: `GarageStockCrud.tsx:58-73`; ano vazio grava 2024, km vazio grava 0, cor vazia grava Prata: `:191-197`. O servidor também preenche Prata: `apps/api/src/infra/renave-dealer-pg.ts:790` e `:1510`; o banco tem `DEFAULT 'Prata'` e `DEFAULT 'PE'`: `database/migrations/009_frotas_renave_dealer_core.sql:40,45`.
- Pessoa nasce com cidade "Recife": `GaragePeopleCrud.tsx:48`.
- UF PE como reserva no servidor: `renave-dealer-pg.ts:254`, `:629`, `:769`, `:1264`, `:1452`; nas telas: `GarageOperationsViews.tsx:175,724,733,746,793,881`, `GarageStockCrud.tsx:104,158,197,202,373`, `GaragePeopleCrud.tsx:41,59,64,79`.
- Valor nulo vira "R$ 0,00": `GarageOperationsViews.tsx:37-40`, `GarageStockCrud.tsx:75-78`.
- **Achado novo N1:** o servidor **não valida dinheiro**. A venda aceita `saleValueCents` 0 e não confere inteiro (`renave-dealer-pg.ts:1071-1079`, gravação em `:1142`); a entrada grava `Number(input.purchaseValueCents ?? 0)` (`:998`). A recusa "valor > 0" existe só na tela (`GarageOperationsViews.tsx:411`). Venda abaixo do custo não é conferida em lugar nenhum.

**Corrigir e desfazer**
- Não há rota de editar veículo nem custo: rotas da garagem em `apps/api/src/server.ts:992-1168`. A tela não salva quando há veículo em edição: `GarageStockCrud.tsx:181`.
- `CANCELAMENTO` existe só como tipo: `renave-dealer-pg.ts:41`, `009:119`. Nenhuma função grava cancelamento.
- "Bloquear venda" grava `has_open_debts = TRUE` qualquer que seja o motivo e sobrescreve `aptitude_notes`: `renave-dealer-pg.ts:1233-1241`. Nenhuma rota devolve o veículo; venda e nova entrada são recusadas: `:1090`, `:948`.
- Confirmar transferência é um UPDATE sem data informada, sem comprovante e sem operação na fila (o tipo `CONFIRMACAO_CRV` existe e não é usado): `renave-dealer-pg.ts:1189-1222`; clique único: `GarageStockCrud.tsx:457-461`, `GaragePanelContainer.tsx:206-217`, `ActionCockpit.tsx:813-820`.
- CRV e código de segurança "opcionais" no cadastro (`GarageStockCrud.tsx:747-762`), a venda não pede (`GarageOperationsViews.tsx:412-417`), o servidor recusa sem eles (`renave-dealer-pg.ts:1108-1115`) e não há edição: carro invendável.

**Recompra de chassi e ciclos (achados novos N2 e N3)**
- Chassi único por empresa: `009:95`. A tela de entrada só lista `EM_AVALIACAO` e `APTIDAO_CONSULTADA`: `GarageOperationsViews.tsx:132-134`. O servidor conhece "novo ciclo": `renave-dealer-pg.ts:358-360`.
- **N2:** a nova entrada só confere que o carro não está no pátio e que a aptidão é `APTO` (`renave-dealer-pg.ts:948-956`); a aptidão **não é zerada na venda** (`:1122-1137`). Uma recompra pela API reaproveita a aptidão do ciclo anterior.
- **N3:** a nova entrada apaga `sold_at` do ciclo anterior (`renave-dealer-pg.ts:988-989`) e o painel tira a venda do `soldAt` da linha do veículo (`renave-dealer-panel.ts:109-131`). Recomprar um carro faz a venda anterior **sumir das vendas e da margem do período**. A linha do veículo guarda um ciclo só (`009:77-91`); `sale_value_cents` do ciclo anterior não é limpo na nova entrada (`renave-dealer-pg.ts:971-990`).

**RENAVE simulado com texto de real**
- "a escrituração RENAVE (UF …) roda automaticamente nos bastidores": `GarageOperationsViews.tsx:175`; "operações enviadas à integradora": `:747`; "Entrada registrada com sucesso! (Protocolo …)": `:156-158`; "aguardando transferência (Protocolo …)": `:419`; saída e Livro "registrados automaticamente": `:586-589`; selo verde "RENAVE ✓": `GarageStockCrud.tsx:303-307`.
- Protocolo e código de estoque sorteados no servidor e gravados `CONFIRMADA`/200: `renave-dealer-pg.ts:958-959,1020`, `:1117,1160`; aptidão `:865-867`. O provedor gravado é `SERPRO_HOMOLOG` (`009:124`; memória `:1574`), o que permite rotular como simulado.

**Segurança e dados pessoais**
- `/overview` faz `SELECT *` dos veículos (`renave-dealer-pg.ts:633`) e devolve `crvSecurityCode` (`:554`) a qualquer usuário autenticado do módulo (`server.ts:992-1004`).
- Nenhuma checagem de papel em pessoas, veículo novo, aptidão, entrada, venda, confirmar CRV e vinculado (`server.ts:1006-1130`). Conferem papel só: taxas da UF (`server.ts:1157`), parâmetros do painel (`renave-dealer-panel.ts:927`) e preço anunciado (`renave-dealer-panel.ts:947`). Papéis existentes: `ADMIN`, `FLEET_MANAGER`, `OPERATOR` (`apps/api/src/infra/authz-roles.ts:1`; CHECK em `002_frotas_auth_usuarios.sql:21`).
- `/people` devolve CPF inteiro (`renave-dealer-pg.ts:524-537`, rota `server.ts:1006-1012`); seletores mostram `nome (documento)`: `GarageOperationsViews.tsx:262-264,514-517`. Já existe máscara: `maskCpfPrivacy` em `apps/web/src/components/crud/CrudFormSection.tsx:26`.

**Pessoas**
- CPF/CNPJ só por tamanho: `renave-dealer-pg.ts:689-692` (há `isValidCpf`/`isValidCnpj` com DV em `packages/shared-domain/src/value-objects/br-validators.ts:6,27`, não usados aqui).
- CPF repetido sobrescreve nome, telefone, e-mail, cidade, UF e papéis, e telefone vazio apaga: `renave-dealer-pg.ts:700-724`. Papel fixo `['VENDEDOR','COMPRADOR']`: `GaragePeopleCrud.tsx:155`.
- **Achado novo N7:** `isValidCnpj` e o cadastro de pessoa removem letras (`br-validators.ts:28`, `renave-dealer-pg.ts:689`): CNPJ alfanumérico (pendência herdada B-V4-05) não é aceito em pessoa PJ.

**Fiscal na venda (achado N6; detalha o parecer B10)**
- `recordGarageDocumentTx` faz `ON CONFLICT DO NOTHING` e, quando a chave já existe na mesma direção ligada a outro veículo, o `UPDATE … WHERE stock_vehicle_id IS NULL` não liga nada e a função devolve `{ linked: true }`: `apps/api/src/infra/fiscal-garage-adapter.ts:49-68,79`. A mesma chave de saída serve a duas vendas sem aviso. A "via RENAVE" da conciliação é o valor digitado na operação: `:156,168`.

**Fila, Livro, painel e textos**
- Aptidão com débito grava `REJEITADA_COM_CRITICA` (`renave-dealer-pg.ts:865`) e o painel conta como pendente sem fim (`renave-dealer-panel.ts:613-623`).
- Livro na tela usa o `/overview` com `LIMIT 100` (`renave-dealer-pg.ts:634`; tela `GarageOperationsViews.tsx:837`); a exportação usa o Livro completo (`:673`; `renave-dealer-pg.ts:1303-1319`). Cor compara `CONFIRMED`/`REJECTED` (`GarageOperationsViews.tsx:853-855`), mas o banco grava `CONFIRMADA`/`REJEITADA_COM_CRITICA` (`009:126`). Tipo e título crus: `:843-848`.
- "Registrar venda" do painel não leva o carro: `GaragePanelContainer.tsx:244`; o "Vender" da lista também não: `GarageStockCrud.tsx:487`.
- Margem negativa escondida na lista: `GarageStockCrud.tsx:358-363`.
- Erro de duplicidade fala em "AIT": `server.ts:2578-2581`.
- Datas e preço existem na API (`renave-dealer-pg.ts:899-900,1068`; `renave-dealer-panel.ts:945-958`), mas o cliente web não manda (`apps/web/src/lib/apiClient.ts:1809-1847`) e não há chamada de preço anunciado em `apps/web` (busca por `listed-price` vazia). Histórico de preço só tem leitura no modo memória (`renave-dealer-pg.ts:1756`).
- Jargão: `DATE_SOURCE_CHIP_META` mostra `INFORMADA`/`DERIVADA`/`NOTA_FISCAL` (`apps/web/src/components/garage/format.ts:155-159`); nome de tabela na fonte do "?" (`renave-dealer-panel.ts:219`); linha do tempo "1. Entrada" antes de "2. Aptidão" (`ActionCockpit.tsx:681,705`); preparo some se compra é zero (`ActionCockpit.tsx:613`); período sem "mês passado" (`GaragePanelView.tsx:50-54`).
- Celular: grade com `minWidth: '880px'` e rolagem lateral (`apps/web/src/components/crud/CrudTwoTabShell.tsx:504-507`).

**Modo memória diverge do PostgreSQL (achado N4)**
- A venda em memória não confere gravame nem débito (`renave-dealer-pg.ts:1675-1683`; PG confere em `:1102-1107`). A pessoa em memória não atualiza cidade, UF nem papéis (`:1473-1477`; PG atualiza em `:704-711`). Os testes rodam no modo memória: o que passa lá pode falhar no banco.

**Não conferido nesta Metade 1** (hipóteses no ledger): parecer A13 "lista de pessoas só carrega ao abrir a tela" e "entrada = 3 telas e ~25 interações"; comportamento real no navegador e no celular (o parecer também não rodou o app); a suíte não foi rodada.

### 1.2 O que é bom e não pode quebrar (a "versão boa")

Painel sem número inventado (`renave-dealer-panel.ts:109-131`, `packages/shared-domain/src/garage-indicators.ts`); trava de aptidão na entrada (`renave-dealer-pg.ts:951`) e de gravame/débito na saída (`:1102`); idempotência e trava de linha `FOR NO KEY UPDATE` (`:923-950,1083`); DV e modelo 55 da chave (`:206-241`); chassi de 17 sem I/O/Q (`:243-252`); WORM com hash encadeado (`control-tower-pg.ts:89-119`; `frotas_app` só SELECT/INSERT em `audit_events`, `001_frotas_schema_unico_rls.sql:339-340`); histórico de preço só inclusão (`011:125-156`); matriz fiscal só vale aprovada por contador (`011:310-453`); Livro completo em `/book`, `/book/export`, `/electronic-book` (`renave-dealer-panel.ts:908-920`); Pgpool com `/*NO LOAD BALANCE*/` e `rollbackToSavepointInTenant` (ledger v4, A-36). Tudo isso é regressão proibida.

## 2. Objetivo

Um dono de revenda consegue, sem planilha paralela: cadastrar o carro sem valor inventado; comprar (entrada) com moeda certa; lançar o que gastou na preparação; anunciar e remarcar preço; vender com pagamento, financiamento, troca e comissão, vendo margem bruta e contribuição com o nome certo; corrigir e desfazer com trilha; acompanhar a transferência com prazo legal de fonte; manter clientes sem perder dado; dar a cada funcionário só o que o papel dele permite; usar no celular. Tudo com o RENAVE declarado como simulado e sem emitir NF-e.

## 3. Público

- **Usuário:** dono de revenda de usados pequena ou média, gerente e vendedor de balcão (desktop no escritório, celular no pátio). Não técnicos. Exigentes com dinheiro e com documento.
- **Leitores do plano:** executor Sonnet sem contexto (Metade 2), batedor Haiku (leituras), arquiteto Opus (specs de schema), revisor Opus (auditoria), direção (Hamilton), que aprova as `D-*`.

## 4. Stack

Node 22 executando TypeScript direto; API HTTP própria (`apps/api/src/server.ts`, lógica em `apps/api/src/infra/`); React + Vite + Tailwind v4 sem roteador (`apps/web`); domínio puro em `packages/shared-domain/src`; PostgreSQL 16 (SaveInCloud) atrás de Pgpool-II, toda consulta com `/*NO LOAD BALANCE*/`; migrations por `scripts/run-migrations.mjs` (modos `--dry-run`, `--rehearse`, `--up`; os dois últimos exigem `--expect-pending`, `scripts/run-migrations.mjs:169-192,252-263`); última aplicada **015**, próxima livre **016** (conferido em `database/migrations/`); testes `node --test` listados explicitamente no `package.json` (55 arquivos hoje; 468 testes segundo o ledger v5 §10); próximo arquivo de teste: `fase53-*`. Modo memória (testes) e modo PostgreSQL (produção) coexistem.
`[INDEFINIDO]`: leitura do código de barras da DANFE por câmera (D-79 (b)); regra do CNPJ alfanumérico (B-V4-05, HF item 7).

## 5. Restrições (inegociáveis)

1. **Honestidade:** nenhum número fixo nem inventado; nulo = "—" / "sem dado"; dinheiro em centavos inteiros no servidor e no banco; dia civil America/Sao_Paulo; cada indicador com fonte e fórmula; texto de RENAVE diz "simulado/interno".
2. **Segurança e multiempresa:** RLS FORCE em toda tabela nova; `withTenantContext`; `/*NO LOAD BALANCE*/`; volta de savepoint só por `rollbackToSavepointInTenant`; papéis conferidos **no servidor**; dado pessoal mascarado; WORM só inclusão e **sem** CPF, código de segurança ou segredo no payload; venda abaixo do custo só com aprovação conferida no servidor.
3. **Migrations:** só ensaio (`--rehearse`) durante a execução; aplicar só com "pode aplicar" da direção; aditivas; arquivo `.down.sql`; números reservados (D-78).
4. **Críticos** (dinheiro, permissões, schema, estorno/cancelamento, fiscal, pós-venda legal): auditoria do `revisor` antes de consolidar cada bloco.
5. **Fora do v6:** integração RENAVE real (D-09), emissão de NF-e (D-33/G8), consignação (R-82 / D-77) e o que a D-64 deixar fora.
6. **Decidido antes, não reabrir:** modelo barato executa e Opus audita o crítico; deploy só com "pode"; vídeo de demonstração no fim, com empresa de teste fictícia; consignação adiada.
7. **Produção no ar:** nada de commit, push, migration aplicada ou deploy sem "pode"; reiniciar só `frota360`; Pgpool compartilhado (pool de 1 a 2 conexões em scripts).
8. **Sem dependência nova** sem decisão registrada.

## 6. O que NÃO pode acontecer

1. Gravar valor em dinheiro errado (parse de moeda, centavos, soma de pagamentos).
2. Uma venda abaixo do custo passar sem gerente, ou o servidor confiar no custo mandado pela tela.
3. Estorno ou cancelamento apagar, reescrever ou esconder operação do Livro do art. 330.
4. Tela ou texto sugerir que o estorno/cancelamento teve efeito no RENAVE ou na SEFAZ.
5. Código de segurança do CRV ou CPF completo chegar a quem não precisa, a log, a exportação aberta ou ao WORM.
6. O painel voltar a mostrar número sem fonte depois dos ciclos (regressão do v4).
7. Prazo legal (30/60 dias) contado sem fonte, gerando alerta falso ou omissão.
8. Recompra entrar com a aptidão do ciclo anterior.
9. Quebrar frota, fiscal ou painel (mesmo `server.ts`, `App.tsx`, `CrudTwoTabShell`).
10. Executor construir proposta, contrato, consignação, financeiro, leads ou emissão "aproveitando a viagem".

## 7. Caminho crítico

```text
[D-64, D-81] -> H0 (baseline) --+-- HF (fontes jurídicas, paralela, só documento)
[D-69, D-80] -> H1 --+
[D-65,66,70] -> H2 --+-> revisor -> "pode" -> PUBLICA BLOCO A
[D-68, D-71] -> H3 -> revisor -> "pode" -> PUBLICA BLOCO B
[D-67, D-78] -> H4 (016: spec do arquiteto -> rehearse) -> [D-75] H5 -> revisor -> "pode aplicar 016" + "pode" -> BLOCO C
[D-72]       -> H6 (017) -> revisor -> "pode aplicar 017" + "pode" -> BLOCO D
[D-73, D-74] -> H7 (018) -> revisor -> "pode aplicar 018" + "pode" -> BLOCO E
[D-76 + HF pronta] -> H8 --+
[D-71]             -> H9 --+-> revisor -> "pode" -> BLOCO F
[D-79]       -> H10 -> revisor curto -> "pode" -> BLOCO G
H11 (auditoria final + relatório do gerente v6) -> H12 (dados do vídeo; depende do TE/T10 do v5)
```

O bloco A sozinho já tira os bloqueios de segurança e de honestidade (parecer B1, B2, B7, B8, B9) e pode ir ao ar sem os demais. Fases do mesmo bloco não rodam em paralelo (dividem `App.tsx`, `apiClient.ts` e `server.ts`).

### 7.1 Ordem: por que esta e não exatamente a da missão

Mantida a ordem pedida, com três ajustes: (1) **H3 antes dos ciclos**: corrigir/desfazer de um ciclo só não precisa de schema (a idempotência `cnc_<operação>` sobre a unicidade `009:140` já garante um único estorno) e entrega valor cedo; a recompra fica para H4 porque, sem ciclos, ela apaga a venda anterior do painel (N3). (2) **Datas e preço (H5) depois dos ciclos (H4)**: preço anunciado e datas pertencem ao ciclo; fazer antes obrigaria refazer. (3) **Pessoas divididas**: o que é defeito (DV, sobrescrita, CPF mascarado) vai cedo (H1–H3); endereço/IE (dado novo) vai na H9, usando colunas criadas na 016 para não exigir migration própria.

---

## 8. Fases

### Fase H0 — Linha de base e contagens (só leitura)

- **Objetivo:** saber o estado real antes de mexer.
- **Depende de:** D-64.
- **O que será feito:** `tsc --noEmit` (API e web), build do web e suíte completa (anotar a contagem; esperado 468); contagens por empresa com `frotas_app`, `set_config('app.empresa_id', …, true)` e `/*NO LOAD BALANCE*/`, em transação `READ ONLY` desfeita: veículos por `stock_state`; operações por `operation_type` × `status` × `provider_id`; veículos com `purchase_value_cents = 0`; com `crv_security_code` não nulo; com mais de uma entrada (recompra); pessoas por `person_type`; pessoas com CPF/CNPJ de DV inválido (só contagem); chaves de saída repetidas entre veículos (N6); `public.schema_migrations` (última = 015, nada pendente); usuários por papel na empresa 135. Conferir se outra frente (mapa do v5, T6) já reservou 016–018 e registrar a reserva no ledger.
- **O que NÃO será feito:** escrever no banco; imprimir CPF, código de segurança, chave ou credencial; ler `.env`.
- **Otimista:** só a 135, poucos veículos, nada inconsistente. **Pessimista:** cliente real já usando a garagem; CPF inválido gravado; chave de saída repetida já em produção.
- **Ação:** script de leitura com a dica do Pgpool. **Reação:** zero linhas em tudo. **Contra-ação:** repetir com a dica e com `set_config`; zero por RLS sem contexto é falso negativo (v5 adendo 01, A7: listar empresas pelo porteiro, credencial de leitura, sem gravar).
- **Modos de falha:** consulta na réplica; papel errado; dado pessoal no relatório.
- **Detectar:** contagem diferente com e sem a dica; relatório varrido por 11 dígitos seguidos.
- **Recuperar:** refazer; apagar o relatório e regerar.
- **Saída:** `outputs/fases/H0.md` com contagens, linha de base de testes e `tsc`, estado das migrations e números reservados; ledger atualizado (B-V6-01, B-V6-02, H-V6-01).
- **Aborto:** qualquer escrita; empresa real com dado incoerente (volta à direção antes da H1).
- **Orçamento:** 40k tokens · 20 chamadas · 30 min · 2 tentativas.
- **Despacho:** `{o_que: baseline e contagens, pior_passo: leitura sem dica do Pgpool, modelo: haiku (batedor), esforco: low, risco: partir de estado falso}`

### Fase HF — Fontes jurídicas da garagem (paralela; bloqueia H8 e todo texto legal novo)

- **Objetivo:** toda regra legal que vira prazo, bloqueio ou texto tem artigo, redação vigente e data de consulta (mesmo método de `specs/TF-fontes-juridicas.md`).
- **Depende de:** D-81.
- **O que será feito:** baixar da fonte primária (Planalto, gov.br/CONTRAN, DOU) e registrar em `specs/HF-fontes-juridicas-garagem.md`:
  1. CTB art. 123, I e §1º (30 dias para o novo CRV): **de quando conta** (venda? comprovante/ATPV-e assinado?) e se são dias corridos.
  2. CTB art. 134 (60 dias da comunicação pelo antigo proprietário): conta **da venda** ou **depois de expirados os 30 dias**? O corpus (`09-documentacao-transferencia.md`, seção "Prazos do CTB") transcreve "expirado o prazo do art. 123 §1º … no prazo de 60 dias" e não fixa o termo inicial.
  3. Res. CONTRAN 1.026/2026: arts. 11 (aptidão), 15 (compra), 16 (próprio), 18 (venda: dados mínimos, CRV e código de segurança; §4º novo CRV informado ao vendedor). Conferir se os artigos citados nas telas batem com o texto oficial.
  4. Se a Res. 1.026/2026 ou ato da SENATRAN prevê **cancelamento ou retificação** de registro de entrada/saída, por quem e em que prazo.
  5. Se o registro de saída por venda no RENAVE **supre** a comunicação de venda do art. 134 ou se a loja ainda comunica ao DETRAN.
  6. Como o estoque **pré-existente** à adesão entra no RENAVE (transição), para a importação (D-75).
  7. CNPJ alfanumérico: ato da Receita, vigência e regra do DV (B-V4-05), para pessoas PJ.
- **O que NÃO será feito:** código; interpretação além da letra (dúvida vira pergunta à direção ou advogado); NF-e (prazo de cancelamento e devolução é do contador; fica `[INDEFINIDO]`).
- **Otimista:** tudo na letra. **Pessimista:** a Res. 1.026 silencia sobre cancelamento e estoque pré-existente; termo inicial do art. 134 ambíguo.
- **Ação/Reação/Contra-ação:** fonte ambígua → registrar as leituras possíveis, recomendar a mais conservadora para a tela (as duas datas como "a confirmar") e abrir pergunta à direção; nunca escolher sozinho.
- **Falhas:** citar página secundária; citar redação revogada (armadilha do v5, B-V5-03).
- **Detectar:** cada trecho com URL, data/hora e marca de redação vigente.
- **Recuperar:** fase só de documento; refazer a consulta.
- **Saída:** arquivo HF com tabela "regra → artigo → redação → data → efeito no sistema"; ledger com `INDEF-V6-*` respondidos ou reabertos.
- **Aborto:** fonte primária inacessível (registrar e parar); conflito entre normas.
- **Orçamento:** 90k tokens · 40 chamadas (web) · 2 h · 2 tentativas.
- **Despacho:** `{o_que: levantamento de fonte primária, pior_passo: termo inicial dos 30/60 dias, modelo: opus, esforco: high, risco: prazo legal errado na tela}`

### Fase H1 — Verdade e higiene no balcão (bloco A, sem schema)

- **Objetivo:** tirar tudo que é inventado ou engana, sem funcionalidade nova.
- **Depende de:** D-64, D-69, D-80.
- **O que será feito:**
  1. **Sem valor pré-preenchido:** compra e preparo vazios (`GarageOperationsViews.tsx:110-111`); sem ×1,12 (`:474-479`; campo de venda começa vazio e mostra o preço anunciado só como referência, quando existir); cadastro sem ano, cor, km e UF padrão (`GarageStockCrud.tsx:58-73`); anos, cor e km **obrigatórios** na tela e no servidor (422 se ausentes; nada de `|| 2024`, `|| 0`, `|| 'Prata'`: `GarageStockCrud.tsx:191-197`, `renave-dealer-pg.ts:790,1510`); pessoa sem "Recife".
  2. **UF:** sem `'PE'` de reserva (servidor e telas listados em 1.1). Sem UF da loja configurada, a tela diz "UF da loja não configurada" e exige escolha; `buildDefaultUfFeeConfig` não escreve nota de PE. Os `DEFAULT` do banco (`009:40,45`) ficam (D-78); um teste garante que todo INSERT manda valor explícito.
  3. **Moeda BR:** função pura única em `packages/shared-domain` (ex.: `parseBrlToCents`): aceita "85.000", "85.000,00", "85000", "85000,5"; recusa "85,000.00", vazio, negativo, mais de 2 casas; devolve inteiro ou erro. Campo com máscara em entrada, venda e taxas da UF (`GarageOperationsViews.tsx:136-137,397,725-727`).
  4. **Dinheiro no servidor (N1):** entrada e venda exigem inteiro seguro > 0; preparo inteiro ≥ 0; mensagens em português.
  5. **Textos do RENAVE (D-80):** trocar `GarageOperationsViews.tsx:156-158,175,419,438,586-589,747` e `GarageStockCrud.tsx:303-312,330-332,543-548`; "Protocolo" vira "Registro interno nº … (RENAVE simulado, não enviado)"; números novos com prefixo `SIM-` (ajustar `tests/integration/fase16-renave-dealer-bloco1.test.mjs:164`, que exige `RENAVE-ENT-`, explicando a mudança); Livro mostra "Confirmada (simulada)" quando `provider_id = 'SERPRO_HOMOLOG'`.
  6. **Livro na tela:** aba usa `/book` paginado (não o `/overview` com `LIMIT 100`); cor pelo status gravado (`CONFIRMADA`, `REJEITADA_COM_CRITICA`, `CANCELADA`, `PENDENTE`, `ENVIADA`); tipo e título traduzidos por mapa único no `format.ts` da garagem; rótulos de origem de data em português.
  7. **Código de segurança do CRV (D-69):** sai de toda resposta, exportação e WORM; resposta traz `crvSecurityCodeInformed: boolean`; campo de tela só escrita. A venda segue usando o valor gravado (`renave-dealer-pg.ts:1109`).
  8. **Margem com nome certo:** "Margem bruta estimada (venda − compra − preparação)", percentual **sobre o preço de venda** (corpus `13-gestao-indicadores.md:37-38`), com "?" de fórmula; negativa em vermelho, na venda e na lista (`GarageStockCrud.tsx:358-363`).
  9. **Nulo = "—"** nos dois `fmtBrl`.
  10. **"Registrar venda" leva o carro** (`GaragePanelContainer.tsx:244`, `GarageStockCrud.tsx:487,584`).
  11. **Duplicidade da garagem** em português de garagem ("chassi já cadastrado nesta loja: abra a ficha"), tratada no `catch` da garagem (`server.ts:1169-1175`) sem mudar a mensagem genérica (`:2578-2581`).
  12. **CPF/CNPJ com DV** em pessoa nova ou alterada (reuso de `br-validators.ts`); pessoa antiga inválida continua legível (R-149).
  13. **Fila que limpa (parecer A3):** aptidão rejeitada deixa de contar como pendente quando há declaração posterior do mesmo veículo ou ele saiu da avaliação (`renave-dealer-panel.ts:613-623`; memória `:653-672`).
  14. **Paridade memória × PG (N4):** venda em memória confere gravame e débito.
  15. Testes `fase53-h1-*.test.mjs` registrados no `package.json`: ausência dos literais (85000, 1500, 1.12, 'Prata', 25000, 'Recife', `'PE'` de reserva), ausência de `crvSecurityCode` em toda resposta, parser de moeda (1 centavo, 99.999.999,99, "1.500" = mil e quinhentos), dinheiro recusado no servidor, termos proibidos ("bastidores", "enviadas à integradora", "RENAVE ✓", "Margem Líquida").
- **O que NÃO será feito:** schema; rota nova; permissões (H2); editar/desfazer (H3).
- **Otimista:** edições locais. **Pessimista:** testes antigos afirmam textos e prefixos removidos; outra tela lê `crvSecurityCode` (busca: só `apiClient.ts:1453` e o rascunho do cadastro; H-V6-11).
- **Ação:** blocos pequenos; Chrome em 390 e 1600 px, claro e escuro. **Reação:** teste vermelho por texto retirado. **Contra-ação:** ajustar o teste só se ele afirmava o conteúdo retirado, registrando no relatório; nunca enfraquecer teste de regra.
- **Falhas:** trocar número inventado por outro; ponto de milhar lido como decimal; esquecer o modo memória.
- **Detectar:** busca dos literais; teste de ida e volta do parser; varredura do JSON por `crvSecurityCode`.
- **Recuperar:** reverter o commit da fase; nenhum dado muda.
- **Saída:** `tsc` 0/0, build limpo, suíte verde (468 + novos), busca de literais vazia, conferência visual em `outputs/fases/H1.md`.
- **Aborto:** precisar de migration; regressão no painel ou na frota.
- **Orçamento:** 150k tokens · 70 chamadas · 2 h 30 · 2 tentativas.
- **Despacho:** `{o_que: higiene de balcão, pior_passo: parser de moeda e payload sem código de segurança, modelo: sonnet (executor), esforco: medium, risco: dinheiro errado gravado}`

### Fase H2 — Permissões por papel, dados pessoais e venda abaixo do custo (bloco A, sem schema)

- **Objetivo:** cada papel faz só o que pode, conferido no servidor; nenhum dado pessoal sobrando.
- **Depende de:** D-65, D-66, D-70.
- **Matriz proposta (D-65 (a)).** Rótulos na garagem: ADMIN = "Dono/Administrador", FLEET_MANAGER = "Gerente", OPERATOR = "Balcão/Vendedor".

| Ação | OPERATOR | FLEET_MANAGER | ADMIN |
|---|---|---|---|
| Ver painel, estoque e Livro na tela | sim | sim | sim |
| Cadastrar veículo em avaliação; declarar aptidão (origem e autor gravados) | sim | sim | sim |
| Registrar entrada (compra) | não | sim | sim |
| Editar cadastro do veículo (H3) | só antes da entrada | sim, com motivo | sim, com motivo |
| Editar custos (H3); lançar e estornar preparação (H6) | não | sim, com motivo | sim, com motivo |
| Definir/remarcar preço anunciado (já existe) | não | sim | sim |
| Registrar venda com preço ≥ custo conhecido | sim | sim | sim |
| Registrar venda abaixo do custo (D-66) | não (403) | sim, com motivo | sim, com motivo |
| Marcar e regularizar estoque vinculado | não | sim | sim |
| Estornar entrada; cancelar venda (H3) | não | não | sim, com motivo |
| Registrar comunicação de venda; confirmar transferência (H3/H8) | sim, com comprovante | sim | sim |
| Desfazer confirmação de transferência | não | não | sim, com motivo |
| Informar comissão (H7) | não | sim | sim |
| Ver CPF completo (ficha da pessoa) | não (mascarado) | sim | sim |
| Trocar CPF/CNPJ de pessoa; trocar código de segurança do CRV | não | sim, com motivo | sim, com motivo |
| Exportar Livro | não | sim | sim |
| Exportar pessoas; importar estoque (H5); parâmetros do painel; taxas da UF | não | não | sim |

- **O que será feito:** função única de autorização da garagem (ex.: `requireGarageAction(role, action)`) chamada em **toda** rota de `server.ts:1006-1168` e de `renave-dealer-panel.ts`, nos dois modos; 403 em português; telas escondem ou desabilitam o que o papel não pode (a tela nunca é a trava). `/people` devolve CPF mascarado para OPERATOR (reuso de `maskCpfPrivacy`); CNPJ de PJ inteiro (é público); seletores com documento mascarado; exportação de pessoas só ADMIN. **Venda abaixo do custo (D-66):** o servidor calcula custo = compra + preparo gravados (nunca o valor da tela) e, abaixo: OPERATOR → 403 "venda abaixo do custo: peça ao gerente"; gerente/dono → exige `belowCostReason` (10 a 500 caracteres; aviso para não escrever nome nem documento) e grava WORM `RENAVE_SALE_BELOW_COST_APPROVED` com custo, preço e autor; compra sem dado (0) → custo desconhecido, exige o mesmo motivo. Rótulos de papel por nicho na tela de usuários.
- **O que NÃO será feito:** papel novo; migration; mudar papéis da frota ou do fiscal (`fiscal-documents.ts:673` já restringe escrita a ADMIN e FLEET_MANAGER).
- **Otimista:** uma função e chamadas pontuais. **Pessimista:** rota compartilhada com a frota depende de OPERATOR; testes antigos fazem entrada e venda com OPERATOR.
- **Ação/Reação/Contra-ação:** teste antigo usa OPERATOR para entrada → trocar o ator do teste para FLEET_MANAGER explicando a matriz; nunca afrouxar a matriz para o teste passar.
- **Falhas:** rota esquecida; checagem só na tela; custo lido do corpo da requisição; motivo com CPF indo ao WORM.
- **Detectar:** teste que percorre **todas** as rotas da garagem com os 3 papéis e confere 200/403 pela tabela; teste que manda custo falso no corpo e é ignorado; varredura do WORM por 11 dígitos.
- **Recuperar:** reverter; nenhuma mudança de dado.
- **Saída:** suíte verde; matriz provada nos dois modos; conferência visual com os 3 papéis; auditoria do `revisor` (auth e dinheiro) sem crítico; `outputs/fases/H2.md`.
- **Aborto:** precisar de papel novo; mudança na frota; vazamento entre empresas.
- **Orçamento:** 140k tokens · 60 chamadas · 2 h · 2 tentativas.
- **Despacho:** `{o_que: autorização por papel e trava de custo, pior_passo: cobrir todas as rotas nos dois modos, modelo: sonnet (executor) + opus (revisor), esforco: high, risco: funcionário fazendo o que não pode; venda no prejuízo sem gerente}`

**Publicação do bloco A:** com "pode" da direção, pelo `DEPLOY-PASSO-A-PASSO.md` (backup, build limpo, só `frota360`). Sem migration.

### Fase H3 — Corrigir e desfazer (bloco B, sem schema)

- **Objetivo:** errar deixa de ser definitivo, sem perder a história.
- **Depende de:** D-68, D-71 (parte "criar ≠ alterar"), D-69.
- **O que será feito:**
  1. **Editar cadastro do veículo** (rota nova, ex.: `PATCH .../vehicles/:id`): placa, RENAVAM, marca, modelo, **versão em campo próprio** (coluna existe, `009:37`), anos, cor, km, CRV nº, código de segurança (só escrita), UF; motivo obrigatório (exceto OPERATOR antes da entrada); WORM `RENAVE_VEHICLE_EDITED` com antes/depois **sem** o código de segurança (só "alterado: sim"). Chassi editável só em `EM_AVALIACAO`/`APTIDAO_CONSULTADA`; depois da entrada, chassi errado = estorno da entrada.
  2. **Editar custos** (`PATCH .../vehicles/:id/costs`): compra e preparo inteiros, motivo, WORM antes/depois; depois da venda, aviso "muda a margem da venda já registrada".
  3. **CRV e código de segurança na venda:** a venda pede os dois quando não estão gravados (a API já aceita, `renave-dealer-pg.ts:1065-1066,1108-1109`); a tela mostra o que falta antes de enviar.
  4. **Sair do vinculado** (`POST .../vehicles/:id/regularize-linked`, gerente/dono): origem, data e descrição do comprovante; volta a `EM_ESTOQUE`; débito e gravame passam a ser o **declarado** na regularização (com origem, como na aptidão), nunca `false` automático; WORM. "Marcar vinculado" deixa de apagar `aptitude_notes` e pede o tipo (débito, restrição, outra) em vez de gravar débito sempre (`:1236-1237`).
  5. **Estornar entrada** (ADMIN): só se o ciclo não tem venda; nova operação `CANCELAMENTO` com `idempotency_key = cnc_<id da entrada>` (a unicidade `009:140` impede estorno duplo) e referência à original em `request_payload` (`009:134`); a original **não** é alterada; veículo volta a `APTIDAO_CONSULTADA` (ou `EM_AVALIACAO` se a aptidão foi revogada); custos e datas do ciclo saem da linha (valores antigos ficam na operação e no WORM). **Recusa** estorno de entrada de recompra até a H4.
  6. **Cancelar venda** (ADMIN): só antes de confirmar a transferência; `CANCELAMENTO` `cnc_<id da venda>`; veículo volta a `EM_ESTOQUE`; comprador, valor, nota e data de venda saem da linha; aviso fixo: "A NF-e de saída continua registrada no módulo Fiscal. Cancelamento ou devolução fiscal é com o contador, fora do sistema. No RENAVE real, o cancelamento segue o procedimento da integradora (a confirmar)."
  7. **Confirmar transferência com data e comprovante:** grava operação `CONFIRMACAO_CRV` (tipo existe, `009:120`) com data do novo CRV (não futura), descrição do comprovante e confirmação em duas etapas; `new_crv_issued_at` = data informada. **Desfazer** (ADMIN, motivo) = `CANCELAMENTO` dessa operação; volta a `VENDIDO_AGUARDANDO_CRV`.
  8. **Livro** mostra a original e o cancelamento lado a lado ("cancelada por … em …").
  9. **Fiscal na venda (N6, parecer B10):** chave de saída já ligada a outro veículo/operação → 409; emitente da chave fora dos CNPJs da loja (lista montada em `server.ts:909-912`) → 422; `recordGarageDocumentTx` devolve o estado real.
  10. **Pessoa sem sobrescrita (D-71):** `POST /people` só cria (documento existente → 409 "já cadastrado, abra a ficha"); `PATCH /people/:id` altera só os campos enviados; vazio só apaga com "remover" explícito; troca de CPF/CNPJ por gerente/dono com motivo e WORM sem o documento no payload; colisão → 409. Paridade no modo memória.
  11. Testes `fase54-h3-*`: cada desfazer nos dois modos; duplo clique no estorno = um estorno; Livro com original + cancelamento; recusa de estorno com venda; venda cancelada fora do período do painel; chave repetida = 409; pessoa duplicada = 409.
- **O que NÃO será feito:** schema; recompra (H4); chamada a RENAVE ou SEFAZ; apagar ou alterar operação existente.
- **Otimista:** estados voltam limpos. **Pessimista:** a linha do veículo guarda um ciclo só e a volta deixa campo velho (ex.: `sale_value_cents`, não limpo numa nova entrada, `renave-dealer-pg.ts:971-990`).
- **Ação/Reação/Contra-ação:** campo velho após a volta → lista explícita de colunas por transição, com teste que compara a linha inteira antes/depois; dúvida de regra → para e pergunta.
- **Falhas:** cancelar venda com transferência confirmada; estorno sem trava de linha (corrida com venda); motivo com dado pessoal no WORM; painel contando venda cancelada.
- **Detectar:** testes de corrida com `FOR NO KEY UPDATE`; varredura do WORM; teste de painel após cancelamento.
- **Recuperar:** operações são só inclusão; reverter o código não apaga nada; erro gravado se corrige com outra operação, nunca com UPDATE na fila.
- **Saída:** suíte verde; auditoria do `revisor` (estorno/cancelamento, Livro, fiscal) sem crítico; conferência visual; `outputs/fases/H3.md`.
- **Aborto:** precisar alterar ou apagar operação gravada; precisar de schema; texto que prometa efeito externo.
- **Orçamento:** 200k tokens · 90 chamadas · 3 h · 2 tentativas.
- **Despacho:** `{o_que: editar, estornar, cancelar, regularizar, confirmar com comprovante, pessoa sem sobrescrita, pior_passo: transições sem resto de ciclo, modelo: sonnet (executor) + opus (revisor), esforco: high, risco: Livro adulterado; dinheiro}`

**Publicação do bloco B:** com "pode".

### Fase H4 — Ciclos de estoque e recompra de chassi (bloco C, migration 016)

- **Objetivo:** o mesmo chassi pode entrar e sair várias vezes (troca, recompra) sem apagar a história nem os números do painel.
- **Depende de:** D-67, D-78, D-71 (colunas de pessoa entram na 016).
- **O que será feito:**
  1. **Spec do `arquiteto` (Opus)** em `specs/H4-spec-migration-016.md`, nos moldes de `specs/G2-spec-migration-011.md`, antes de qualquer SQL:
     - Tabela `frotas.renave_stock_cycles`: um ciclo por entrada até a saída. Campos mínimos: veículo, número do ciclo, operação de entrada, título, vendedor (pessoa), compra (nulo = sem dado), preparo (cache da soma da H6; até lá o valor da entrada), datas de entrada e de pronto com origem, preço anunciado do ciclo, operação de venda, comprador, valor de venda, data da venda com origem, chaves de nota de entrada e saída, situação (`ABERTO`, `VENDIDO`, `TRANSFERIDO`, `ESTORNADO`, `CANCELADO`), retrato da aptidão do ciclo (situação, origem, autor, data), e colunas do pós-venda já previstas para a H8 (comunicação de venda: data, canal, comprovante; transferência: data, comprovante). `UNIQUE (empresa_id, stock_vehicle_id, cycle_no)`; índice único parcial "um ciclo aberto por veículo"; FKs compostas; RLS ENABLE + FORCE; política `empresa_id = frotas.app_empresa_id()`; GRANT só do necessário (SELECT, INSERT, UPDATE; sem DELETE).
     - Coluna opcional `cycle_id` em `renave_stock_price_history` e `renave_operations_queue` (aditiva).
     - Pessoas: colunas opcionais de endereço (logradouro, número, complemento, bairro, cidade, UF, CEP) e IE em `renave_dealer_people` (usadas na H9).
     - **Preenchimento inicial** por empresa (laço com `set_config`, contagem antes/depois, trava de aborto se divergir): um ciclo por operação de entrada confirmada, em ordem; o ciclo atual recebe os valores da linha do veículo; ciclos anteriores recebem compra e venda só do `operation_value_cents` das operações (fonte: operação gravada), preparo **nulo** (sem dado), datas da operação com origem `DERIVADA`. Nada inventado (R-127).
     - `.down.sql`; nenhum DROP, RENAME ou troca de tipo; `DEFAULT`s da 009 intocados (D-78).
  2. **Código:** entrada abre ciclo (e exige **aptidão declarada no próprio ciclo**: corrige N2); venda fecha o ciclo; estorno/cancelamento (H3) passam a agir no ciclo; a linha do veículo vira cadastro + espelho do ciclo atual (decisão fina no spec: espelho com escrita dupla na mesma transação e teste de igualdade, ou leitura só do ciclo).
  3. **Painel e indicadores** leem ciclos: `toFact` (`renave-dealer-panel.ts:109-131`) por ciclo, não por veículo; a venda anterior de um carro recomprado volta a contar no período (corrige N3); conciliação fiscal por ciclo (`fiscal-garage-adapter.ts:126-176` já separa por operação).
  4. **Recompra pela tela:** no "Novo veículo", chassi conhecido em `VENDIDO_AGUARDANDO_CRV`, `BAIXADO_CRV_EMITIDO` ou `DEVOLVIDO_PROPRIETARIO` oferece "abrir novo ciclo deste veículo" (com aviso se a transferência do ciclo anterior não foi confirmada); a lista de entrada inclui o veículo depois da aptidão nova. Estorno de entrada de recompra liberado.
  5. Testes `fase55-h4-*`: painel com e sem recompra (mesmos números de antes para quem não recomprou: comparação com a saída da H0); preenchimento inicial sobre dados de teste com 0, 1 e 3 ciclos; aptidão antiga recusada na recompra; RLS (outra empresa vê 0); paridade memória × PG; teste estático da migration (padrão da `fase18`).
  6. **Ensaio** `node scripts/run-migrations.mjs --rehearse --expect-pending 016` (com "pode" de ensaio, conforme D-78) e relatório.
- **O que NÃO será feito:** aplicar a 016 (só com "pode aplicar"); lançamentos de preparação (H6); venda completa (H7).
- **Otimista:** 4 veículos, nenhum recomprado; preenchimento trivial. **Pessimista:** painel muda de número para loja sem recompra (regressão); espelho diverge do ciclo; consulta do painel fica lenta.
- **Ação:** spec → revisão do `revisor` sobre a spec → SQL → ensaio → código. **Reação:** número do painel muda sem recompra. **Contra-ação:** parar; o painel volta a ler a linha do veículo até achar a diferença; nunca "ajustar" a conta para bater.
- **Falhas:** esquecer FORCE; FK simples; ciclo aberto duplicado; preparo antigo inventado; janela entre aplicar a 016 e publicar o código (código antigo não escreve ciclo).
- **Detectar:** `pg_class.relforcerowsecurity`; teste de índice único parcial; comparação de painel antes/depois; contagem de veículos sem ciclo aberto.
- **Recuperar:** `.down.sql`; a 016 é compatível com o código antigo (colunas e tabela novas, nada removido); aplicar imediatamente antes da troca do código (mesmo padrão da 015, ledger v5 §10), com contagem de ciclos ausentes depois e reparo por script idempotente.
- **Saída:** spec aprovada pelo revisor; migration e `.down` no repositório; ensaio sem erro; suíte verde; painel idêntico para lojas sem recompra; `outputs/fases/H4.md`.
- **Aborto:** precisar de mudança destrutiva; painel diferente sem explicação; vazamento entre empresas.
- **Orçamento:** 260k tokens · 110 chamadas · 4 h · 2 tentativas (spec conta à parte: 80k tokens, Opus).
- **Despacho:** `{o_que: ciclos de estoque, migration 016, painel por ciclo, recompra, pior_passo: painel igual antes e depois para quem não recomprou, modelo: opus (arquiteto, spec) + sonnet (executor) + opus (revisor), esforco: high, risco: schema e números do painel em produção}`

### Fase H5 — Preço anunciado, datas na tela e importação do estoque inicial (bloco C)

- **Objetivo:** o painel deixa de nascer com "0 dias" e "anúncio × fechamento" vazio (parecer A1; prometido na G4 do v4).
- **Depende de:** H4, D-75.
- **O que será feito:**
  1. **Preço anunciado na tela:** definir e remarcar com motivo (rota existe, `renave-dealer-panel.ts:945-958`, gerente/dono); rota nova de leitura do histórico do ciclo (no PG; hoje só memória, `renave-dealer-pg.ts:1756`); lista e ficha mostram preço, margem bruta sobre o anunciado e "sem preço" como pendência na fila (parecer A4).
  2. **Datas na tela:** entrada manda `stockEntryAt` e `readyForSaleAt`; venda manda `soldAt` (API pronta, `renave-dealer-pg.ts:899-900,1068`; cliente sem os campos, `apiClient.ts:1809-1847`); ação "marcar pronto para venda" com data (origem `INFORMADA`, precedência `resolveGarageDate`); rótulos de origem em português.
  3. **Importação do estoque inicial (D-75):** modelo CSV baixável (separador `;`, moeda e data no formato brasileiro, sem dependência nova: leitor puro em `shared-domain` com testes); prévia linha a linha (erros por linha, nada gravado); confirmação grava em lotes curtos (uma transação por linha ou lote de até 25), `/*NO LOAD BALANCE*/`, pool de 1 a 2; cada linha cria veículo + aptidão declarada com origem "Importação: declaração da loja" + entrada com datas `INFORMADA`, compra, preparo e preço; operação marcada `origem = IMPORTACAO` em `request_payload`; sem chave NF-e de compra, entra com a divergência "NF-e de entrada ausente" visível (regra já existente, `renave-dealer-pg.ts:385-398`); chassi já cadastrado → linha recusada com "abra a ficha"; só ADMIN; teto de 500 linhas; relatório final (gravadas, recusadas, com divergência). O texto da importação cita o resultado da HF item 6 ou diz "tratamento legal do estoque pré-existente a confirmar".
  4. Período "mês passado" no seletor do painel (`GaragePanelView.tsx:50-54`), com dia civil SP.
  5. Testes `fase56-h5-*`: CSV com aspas, acento, linha vazia, moeda "1.234,56", data inválida, chassi repetido no arquivo e no banco; idempotência por linha (reimportar o mesmo arquivo não duplica); painel com estoque importado mostra dias reais.
- **O que NÃO será feito:** FIPE; margem mínima; anúncio em portal; importação de vendas antigas (só estoque atual).
- **Otimista:** a loja tem planilha limpa. **Pessimista:** planilha com chassi errado, datas em formato americano, valores com "R$".
- **Ação/Reação/Contra-ação:** linha ruim → recusada com motivo claro, as boas seguem; nunca "corrigir" dado do cliente sozinho (sem adivinhar data nem valor).
- **Falhas:** importação vira porta para pular aptidão (R-132); pool esgotado; data `DD/MM` lida como `MM/DD`.
- **Detectar:** teste com data 03/04 (ambígua só no formato americano); contagem de conexões no ensaio; varredura de operações importadas sem aptidão.
- **Recuperar:** cada linha importada se estorna pela H3 (estorno de entrada) com motivo "importação errada".
- **Saída:** suíte verde; conferência visual (loja com estoque importado: idade, capital parado, anúncio × fechamento com dado); auditoria do `revisor` do bloco C (H4 + H5); "pode aplicar 016" e "pode" de publicação; `outputs/fases/H5.md`.
- **Aborto:** precisar pular aptidão ou NF-e sem a divergência visível; estouro de conexões.
- **Orçamento:** 180k tokens · 80 chamadas · 3 h · 2 tentativas.
- **Despacho:** `{o_que: preço, datas, importação, pior_passo: importação em lote com Pgpool e sem inventar dado, modelo: sonnet (executor) + opus (revisor), esforco: high, risco: estoque regular falso; pool compartilhado}`

**Publicação do bloco C:** "pode aplicar 016" imediatamente antes da troca do código, depois "pode" de publicação; contagem de ciclos ausentes depois de publicar.

### Fase H6 — Preparação por lançamentos (bloco D, migration 017)

- **Objetivo:** o custo de preparação vem do que foi gasto, lançamento a lançamento (parecer A2).
- **Depende de:** D-72, D-78, H4.
- **O que será feito:** spec curta do `arquiteto` para a 017: tabela de lançamentos de preparação (ciclo, data do gasto, categoria fixa simples: mecânica, funilaria e pintura, estética, pneus, documentação e despachante, outra; descrição; fornecedor em texto ou pessoa PJ; valor inteiro; autor; lançamento de estorno que referencia o original), RLS FORCE, só SELECT e INSERT para `frotas_app` (correção por estorno, igual ao histórico de preço); soma por ciclo atualizada na mesma transação, sob trava da linha do ciclo, como cache; preenchimento inicial: o preparo atual de cada ciclo vira um lançamento "saldo inicial informado na entrada" (fonte: valor gravado). Tela: lista de lançamentos na ficha do veículo, total, "pronto para venda"; lançamento depois da venda permitido com aviso "muda a margem desta venda". A trava de venda abaixo do custo (H2) e as margens passam a usar a soma.
- **O que NÃO será feito:** OS com etapas, oficina, prazo ou checklist (D-72 (b)); contas a pagar ao fornecedor (financeiro, fora).
- **Otimista:** soma simples. **Pessimista:** cache diverge da soma; lançamento concorrente perde valor.
- **Ação/Reação/Contra-ação:** cache diverge → teste que recalcula a soma e compara em toda escrita; divergência em produção = parar e reparar por script idempotente, nunca editar à mão.
- **Falhas:** estorno duplo; centavos; categoria livre virando lixo.
- **Detectar:** teste de concorrência (dois lançamentos simultâneos); teste de estorno único (idempotência `est_<id>`).
- **Recuperar:** `.down.sql` da 017; lançamentos são só inclusão.
- **Saída:** spec revisada; 017 ensaiada; suíte verde; auditoria do `revisor` (dinheiro) sem crítico; "pode aplicar 017" e "pode"; `outputs/fases/H6.md`.
- **Aborto:** precisar de UPDATE/DELETE em lançamento; cache sem trava.
- **Orçamento:** 170k tokens · 75 chamadas · 3 h · 2 tentativas.
- **Despacho:** `{o_que: lançamentos de preparação e migration 017, pior_passo: soma consistente sob concorrência, modelo: opus (spec) + sonnet (executor) + opus (revisor), esforco: high, risco: custo errado e margem errada}`

### Fase H7 — Venda completa (bloco E, migration 018)

- **Objetivo:** fechar a venda como o balcão fecha: preço, troca, entrada, financiamento, quem vendeu, quanto custou vender e quanto sobrou (corpus `07-negociacao-fechamento.md`, "três linhas independentes"; `13-gestao-indicadores.md:37-39`).
- **Depende de:** D-73, D-74, D-78, H4, H6.
- **O que será feito:**
  1. **Spec do `arquiteto` para a 018:** linhas de pagamento da venda (forma: dinheiro, PIX, transferência, cartão, financiamento, consórcio, troca, outra; valor; data; instituição em texto; situação recebido/a receber); despesas diretas da venda (comissão, despachante/transferência, entrega, outra; valor; descrição); vendedor da venda (usuário do sistema) e comissão informada (valor, autor, data); retorno da financeira informado (receita separada, não entra no preço); tudo por ciclo, RLS FORCE, só inclusão com correção por estorno (como H6), `.down.sql`.
  2. **Regras no servidor:** soma das linhas de pagamento = preço de venda, em centavos (diferença → 422 mostrando a diferença); troca é uma linha cujo valor é o "valor da troca acordado" e que **cria o veículo recebido** em avaliação (ou novo ciclo de chassi conhecido, H4) com esse valor como compra prevista; a entrada da troca só se completa com aptidão e NF-e, como qualquer compra (não pula a trava); financiamento exige instituição; vendedor é um usuário ativo da mesma empresa.
  3. **Margens na tela, com nome e fórmula:** margem bruta = venda − (compra + preparação); contribuição = margem bruta − despesas diretas (inclui comissão); retorno da financeira mostrado à parte ("informado pela loja"); nenhuma chamada de "lucro" ou "líquida".
  4. **Venda abaixo do custo** (H2) passa a considerar a preparação lançada (H6); a troca superavaliada aparece como alerta quando o valor da troca supera o preço anunciado do veículo recebido, se houver (corpus `07-negociacao-fechamento.md`, armadilha da troca superavaliada); sem preço anunciado, sem alerta (nada inventado).
  5. **Cancelamento de venda** (H3) passa a desfazer também pagamentos, despesas e o vínculo da troca (o veículo recebido não some: fica em avaliação com aviso "troca de venda cancelada").
  6. Painel: card de vendas ganha contribuição do período quando houver despesas (com "sem dado" para vendas sem despesas lançadas, contadas à parte).
  7. Testes `fase57-h7-*`: soma ≠ preço; troca cria veículo; troca de chassi já em estoque recusada; comissão por OPERATOR recusada; cancelamento desfaz tudo; margem e contribuição com centavos; paridade memória × PG.
- **O que NÃO será feito:** proposta, reserva e sinal antes da venda; contrato com cláusulas e recibo jurídico (só "resumo da venda" imprimível, sem cláusulas); cálculo automático de comissão (D-73 (b)); contas a receber; simulação de financiamento.
- **Otimista:** a maioria das vendas tem 1 a 3 linhas. **Pessimista:** troca com gravame (saldo devedor) muda a conta da diferença (corpus `08-financiamento-consorcio-credito.md`, "troca com saldo").
- **Ação/Reação/Contra-ação:** troca com gravame → a linha de troca guarda valor acordado e "quitação de gravame a cargo de" em texto; a trava de gravame da **entrada** da troca continua valendo; nunca considerar a troca livre sem declaração.
- **Falhas:** arredondamento; troca contada duas vezes (como pagamento e como desconto); comissão duplicada na margem e no fixo (corpus `13-gestao-indicadores.md`, "não duplicar comissão").
- **Detectar:** testes de soma; teste que proíbe comissão fora das despesas diretas; revisor procura dupla contagem.
- **Recuperar:** `.down.sql` da 018; linhas só inclusão.
- **Saída:** spec revisada; 018 ensaiada; suíte verde; auditoria do `revisor` (dinheiro) sem crítico; conferência visual de uma venda com troca + financiamento + comissão; "pode aplicar 018" e "pode"; `outputs/fases/H7.md`.
- **Aborto:** precisar de proposta/contrato para fechar; regra de comissão pedida sem decisão; troca que pula aptidão ou NF-e.
- **Orçamento:** 280k tokens · 120 chamadas · 4 h 30 · 2 tentativas (spec: 70k tokens, Opus).
- **Despacho:** `{o_que: venda completa e migration 018, pior_passo: soma e troca sem dupla contagem, modelo: opus (spec) + sonnet (executor) + opus (revisor), esforco: high, risco: dinheiro da venda errado}`

### Fase H8 — Pós-venda com prazos legais e comunicação de venda (bloco F, sem migration)

- **Objetivo:** a loja sabe, por carro vendido, em que dia está do prazo legal e o que já comunicou (parecer A6).
- **Depende de:** D-76, HF concluída, H4 (colunas de pós-venda no ciclo), H3 (confirmação com comprovante).
- **O que será feito:** função pura de prazos em `shared-domain` com a regra **exatamente** como a HF registrar (termo inicial, dias corridos, dia civil SP), com o artigo no comentário e no "?"; fila "Pós-venda" com: dias desde a venda, prazo do comprador (art. 123 §1º) e prazo da comunicação (art. 134), situação (no prazo, vence em N dias, vencido), comunicação de venda registrada (data, canal, comprovante descrito) ou não; ação "registrar comunicação de venda" (todos os papéis, com comprovante) e "desfazer" (ADMIN, motivo); se a HF não fechar o termo inicial, a tela mostra as duas leituras como "a confirmar" e **não** pinta de vencido; nada de envio externo (o portão do v5, D-58, se já existir, vale; se não, nada sai). Linha do tempo da ficha na ordem certa (aptidão antes de entrada, `ActionCockpit.tsx:681,705`).
- **O que NÃO será feito:** comunicação automática ao DETRAN; alerta por WhatsApp ao comprador; despachante integrado.
- **Otimista:** HF fecha os termos. **Pessimista:** termo do art. 134 ambíguo; RENAVE real supre a comunicação (então a ação muda de sentido).
- **Ação/Reação/Contra-ação:** HF ambígua → tela "a confirmar" e pergunta à direção; HF diz que a saída no RENAVE supre a comunicação → no modo simulado a tela diz "no RENAVE real a saída comunica; aqui é simulado, comunique pelo DETRAN".
- **Falhas:** fuso (venda às 22 h de SP caindo no dia seguinte em UTC); prazo sem fonte; vencido falso.
- **Detectar:** testes de fronteira (meia-noite SP, mês de 28/31 dias, venda no último dia do mês).
- **Recuperar:** função pura; reverter.
- **Saída:** suíte verde; revisor (pós-venda legal) sem crítico; `outputs/fases/H8.md`.
- **Aborto:** HF não concluída; regra sem artigo.
- **Orçamento:** 130k tokens · 55 chamadas · 2 h · 2 tentativas.
- **Despacho:** `{o_que: prazos de pós-venda e comunicação, pior_passo: termo inicial e fuso, modelo: sonnet (executor) + opus (revisor), esforco: high, risco: prazo legal errado}`

### Fase H9 — Pessoas completas (bloco F, usa colunas da 016)

- **Objetivo:** cadastro de cliente que serve à NF-e e ao pós-venda, sem vazar dado (parecer A7).
- **Depende de:** D-71, D-70, H4 (colunas), HF item 7 (CNPJ alfanumérico).
- **O que será feito:** endereço completo com CEP (validação de formato, `isValidCep` já existe em `br-validators.ts`; sem consulta externa de CEP, que seria envio externo e dependência), IE para PJ, papéis escolhidos (vendedor do veículo, comprador; consignante fica para o war game da consignação); CNPJ alfanumérico aceito conforme a HF (ou recusado com mensagem clara se a HF não fechar a regra do DV, registrando a pendência); histórico de compras e vendas da pessoa (ciclos ligados), com CPF mascarado para OPERATOR; exclusão: não existe (vínculos com operações e WORM); "inativar" fica fora sem pedido.
- **O que NÃO será feito:** consulta de CEP em serviço externo; enriquecimento de cadastro; envio de mensagem.
- **Otimista:** colunas prontas da 016. **Pessimista:** pessoas antigas sem DV válido não podem ser editadas.
- **Ação/Reação/Contra-ação:** pessoa antiga inválida → edição permite corrigir o documento (gerente/dono, motivo); não bloqueia ver nem vender para ela, mas avisa.
- **Falhas:** CPF no WORM; CEP inventado; letra do CNPJ removida.
- **Detectar:** varredura do WORM; testes com CNPJ alfanumérico de exemplo da norma (se a HF trouxer).
- **Recuperar:** reverter código; colunas são opcionais.
- **Saída:** suíte verde; revisor (LGPD) sem crítico; `outputs/fases/H9.md`. Publicação do bloco F (H8 + H9) com "pode".
- **Aborto:** precisar de migration nova; regra do CNPJ alfanumérico sem fonte.
- **Orçamento:** 120k tokens · 50 chamadas · 2 h · 2 tentativas.
- **Despacho:** `{o_que: pessoas completas, pior_passo: documento e dado pessoal, modelo: sonnet (executor) + opus (revisor), esforco: medium, risco: LGPD}`

### Fase H10 — Celular (bloco G, sem schema)

- **Objetivo:** usar no pátio sem rolagem lateral (parecer A13).
- **Depende de:** D-79; blocos anteriores publicados (as telas mudam até H9).
- **O que será feito:** listas de estoque e pessoas viram cartões abaixo de `md` com as ações visíveis (mesmo padrão da G7 fiscal, ledger v4 "G7"), sem tocar a grade de desktop do `CrudTwoTabShell` usada pela frota (variante por propriedade, não mudança global); chave de 44 dígitos com botão colar, exibição em grupos de 4 e DV conferido na hora (função existente `computeNfeCheckDigit`, `renave-dealer-pg.ts:206-215`, movida ou espelhada no `shared-domain`); "Entrada rápida": um fluxo que encadeia cadastro, aptidão e entrada para gerente/dono (as mesmas rotas e travas, só a tela muda); alvos de toque ≥ 40 px.
- **O que NÃO será feito:** leitura por câmera (D-79 (b)); modo offline; app nativo.
- **Otimista:** padrão da G7 reaproveitado. **Pessimista:** o `CrudTwoTabShell` é compartilhado e a mudança vaza para a frota.
- **Ação/Reação/Contra-ação:** vazou para a frota → variante só por propriedade e conferência visual da frota no mesmo roteiro.
- **Saída:** Chrome 390/414/768/1600 px, claro e escuro, garagem **e** frota sem rolagem lateral; revisor curto; `outputs/fases/H10.md`. Publicação do bloco G com "pode".
- **Aborto:** regressão visual na frota.
- **Orçamento:** 140k tokens · 60 chamadas · 2 h 30 · 2 tentativas.
- **Despacho:** `{o_que: telas de celular, pior_passo: não vazar para a frota, modelo: sonnet (executor), esforco: medium, risco: regressão visual}`

### Fase H11 — Auditoria final, relatório e fechamento

- **Objetivo:** tentar refutar o v6 inteiro e devolver ao gerente da concessionária.
- **O que será feito:** `revisor` (Opus, só leitura) audita H1–H10 juntos: número sem fonte, rota sem papel, dado pessoal sobrando, código de segurança em qualquer resposta, operação reescrita, prazo sem artigo, texto prometendo RENAVE ou SEFAZ, divergência memória × PG; reavaliação com a persona do parecer (notas 0–10 por área) em `RELATORIO-GERENTE-v6.md`; ledger, README e memória atualizados.
- **Saída:** zero crítico aberto; notas registradas. **Aborto:** crítico não resolvido em 2 ciclos.
- **Orçamento:** 120k tokens · 45 chamadas · 2 h · 2 rodadas.
- **Despacho:** `{auditoria: opus high; documentos: sonnet medium}`

### Fase H12 — Dados de demonstração da garagem (condicional ao TE/T10 do v5)

- **Objetivo:** cenários de garagem para o vídeo, com empresa fictícia (decidido; não reabrir).
- **Depende de:** TE do v5 executada (empresa de demonstração com `modo_demonstracao`, D-58/D-59/D-62; **não encontrei `modo_demonstracao` em nenhuma migration**, então o TE ainda não rodou) e "pode" próprio.
- **O que será feito:** entregar ao T10 do v5 a lista de cenários da garagem v6 (recompra, troca, preparação com lançamentos, venda com financiamento e comissão, venda cancelada, pós-venda no prazo e vencido, estoque importado), gerados **pelos fluxos da aplicação** e não por INSERT direto, com documentos fictícios de DV válido e nomes claramente fictícios.
- **Aborto:** empresa sem `modo_demonstracao = true` lido no banco; qualquer envio externo.
- **Orçamento:** definido no T10 do v5.

---

## 9. Tabela mestra de riscos (`R-119` a `R-150`)

Continua a numeração do v5 (R-92 a R-118), que segue válida. R-82 (escopo) continua valendo.

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-119 | Parser de moeda lê "1.500" como 1,5 ou perde centavos | Média | Crítico | Testes de fronteira e ida e volta (H1) | Reverter H1; corrigir valor por edição com motivo (H3) | Qualquer valor gravado diferente do digitado | Executor; revisor confirma |
| R-120 | Tirar `crvSecurityCode` da resposta quebra a venda ou outra tela | Baixa | Alto | Busca no `apps/web`; teste de venda com código gravado | Reverter só o mapeamento | Venda recusada por "CRV ausente" com código gravado | Executor |
| R-121 | Matriz de papéis só na tela, rota esquecida no servidor | Média | Crítico | Teste que percorre todas as rotas com 3 papéis | Adicionar a checagem; reverter publicação | Qualquer 200 fora da matriz | Revisor |
| R-122 | Usuário OPERATOR perde ação que usava | Baixa (1 usuário ADMIN em produção) | Médio | H0 conta usuários por papel | Ajustar papel do usuário (ADMIN da empresa) | Reclamação de cliente real | Direção (D-65) |
| R-123 | Trava abaixo do custo passa com custo incompleto (preparo não lançado) | Alta até H6 | Alto | Teste com compra sem preparo; rótulo "custo conhecido" | Custo desconhecido exige motivo; H6 completa | Venda no prejuízo sem motivo | Direção (D-66) |
| R-124 | Estorno/cancelamento apaga ou reescreve operação do Livro | Baixa | Crítico | Teste: original intacta + cancelamento; grant sem DELETE | Restaurar pelo WORM e backup; nunca UPDATE manual | Qualquer UPDATE/DELETE em operação existente | Direção (D-68) |
| R-125 | Duplo estorno ou corrida estorno × venda | Média | Alto | Idempotência `cnc_<id>`; teste de corrida com trava de linha | Segundo registro recusado (409) | Dois cancelamentos da mesma operação | Executor |
| R-126 | Recompra reaproveita aptidão do ciclo anterior (N2, confirmado) | Alta hoje | Crítico | Teste de recompra sem aptidão nova | Exigir aptidão por ciclo (H4) | Entrada de recompra sem aptidão do ciclo | Revisor |
| R-127 | Preenchimento inicial dos ciclos inventa custo ou data | Média | Alto | Ciclos antigos com preparo não nulo ou data sem operação | Nulo = sem dado; refazer preenchimento | Valor sem operação de origem | Direção (D-67) |
| R-128 | Painel muda de número para loja sem recompra depois dos ciclos | Média | Crítico | Comparação do painel antes/depois (H0 × H4) | Voltar o painel para a linha do veículo | Qualquer diferença sem recompra | Revisor; direção |
| R-129 | Janela entre aplicar a 016/017/018 e publicar o código | Média | Alto | Contagem de ciclos/linhas ausentes depois | Aplicar logo antes da troca; script de reparo idempotente | Escrita do código antigo sem ciclo | Orquestrador |
| R-130 | Número de migration colide com outra frente (mapa do v5, T6, previa "014", que foi usado nos prazos) | Média | Alto | Reserva no ledger (H0); `schema_migrations` | Renumerar antes de aplicar | Dois arquivos com o mesmo número | Direção (D-78) |
| R-131 | Importação em lote esgota o Pgpool compartilhado | Média | Crítico (frota toda) | Pool de 1 a 2; lotes curtos; ensaio | Parar a importação; reiniciar só `frota360` | Erro de conexão em outro sistema | Orquestrador |
| R-132 | Importação vira atalho para estoque "regular" sem aptidão ou nota | Média | Alto | Divergência "NF-e de entrada ausente" visível; aptidão por linha | Estorno das linhas (H3) | Linha sem aptidão | Direção (D-75) |
| R-133 | Lançamento de preparação depois da venda muda margem e comissão já combinadas | Alta | Médio | Aviso na tela; WORM | Lançamento de estorno | — | Direção (D-72, D-73) |
| R-134 | Soma de pagamentos ≠ preço; troca contada duas vezes | Média | Crítico | Regra de soma no servidor; teste de dupla contagem | 422; estorno de linha | Venda gravada com soma diferente | Revisor |
| R-135 | Troca cria veículo duplicado ou entra sem aptidão/NF-e | Média | Alto | Teste de chassi conhecido; travas da entrada | Usar novo ciclo do chassi conhecido | Entrada da troca sem trava | Executor |
| R-136 | Comissão calculada por regra que ninguém aprovou | Baixa | Alto | Busca por percentual fixo no código | Remover; valor informado (D-73) | Qualquer percentual em código | Direção (D-73) |
| R-137 | Prazo de 30/60 dias contado errado (termo inicial, fuso) | Alta sem HF | Alto | Testes de fronteira; HF com artigo | "Prazo a confirmar"; reverter função | Prazo sem artigo | Direção (D-76, D-81) |
| R-138 | Texto de RENAVE volta a enganar em fase posterior | Média | Alto | Teste de termos proibidos em toda fase | Trocar texto | Termo proibido encontrado | Executor |
| R-139 | CPF, código de segurança ou motivo com dado pessoal entra no WORM (irremovível) ou em log | Média | Crítico (LGPD) | Varredura do WORM e dos logs por 11 dígitos; testes de payload | Não há apagar no WORM: registrar incidente, corrigir código | Qualquer ocorrência | Direção |
| R-140 | Modo memória e PostgreSQL divergem (já há 2 casos, N4) | Alta | Alto | Mesma suíte nos dois modos; pool simulado | Corrigir o modo divergente | Teste verde só em memória numa regra de dinheiro ou trava | Revisor |
| R-141 | Cartões no celular escondem ação ou a rolagem lateral volta | Média | Médio | Roteiro visual 390–1600 px | Ajustar componente | — | Executor |
| R-142 | Regressão na frota ou no fiscal por `server.ts`, `App.tsx`, `CrudTwoTabShell` compartilhados | Média | Alto | Suíte inteira; conferência da Torre e do Fiscal | Reverter a fase | Teste de frota ou fiscal vermelho | Orquestrador |
| R-143 | Executor amplia escopo (proposta, contrato, consignação, financeiro, leads) | Média | Alto | Diff fora dos arquivos da fase | Reverter o excedente | Arquivo fora do escopo | Gerência (D-64) |
| R-144 | Limite semanal de uso estoura no meio de um bloco crítico | Média | Médio | Orçamento por fase | Parar ao fim da fase; nunca publicar meio bloco | Orçamento estourado | Direção |
| R-145 | Publicação ou migration sem "pode" | Baixa | Crítico | Guia de deploy; classificador de ações | Restaurar backup; `.down.sql` | Sempre perguntar | Direção |
| R-146 | Migrations ainda aplicadas com `webadmin` (D-37 não executada; recado do Supervisor de 10/12) | Alta | Alto | Papel aplicador no relatório de cada migration | Executar D-37 antes da 016, se a direção quiser | Credencial vazada ainda ativa | Direção |
| R-147 | Cancelamento interno parece ter efeito no RENAVE ou na SEFAZ | Média | Alto | Teste de texto fixo do aviso; revisor | Trocar texto | Texto sem "interno/simulado" | Direção (D-68, D-80) |
| R-148 | Edição de cadastro ou custo sem motivo ou sem antes/depois na trilha | Média | Alto | Teste de WORM por edição | Exigir motivo; reverter | Edição sem evento | Revisor |
| R-149 | DV novo de CPF/CNPJ trava pessoas antigas inválidas | Média | Médio | H0 conta inválidos | Permitir ver/vender e corrigir com motivo | Venda travada por cadastro antigo | Executor |
| R-150 | Chave de saída usada em duas vendas sem aviso (N6) | Média hoje | Alto | H0 conta repetidas; teste 409 | Vínculo manual no Fiscal; cancelamento da venda errada | Repetida encontrada em produção | Direção |

## 10. Unknown unknowns

- **Known knowns:** os defeitos da seção 1.1 com arquivo e linha; os papéis do sistema (3) e o CHECK do banco; a migration livre é a 016; a produção tinha 4 veículos e 1 usuário em 10/12; o corpus define margem bruta e contribuição (`13-gestao-indicadores.md:37-39`) e manda declarar a base da comissão (`:87-89`); o corpus traz 30 e 60 dias como fato oficial do CTB (`09-documentacao-transferencia.md`, "Prazos do CTB").
- **Known unknowns:** termo inicial dos 60 dias (HF 2); se a saída no RENAVE supre a comunicação (HF 5); existência de cancelamento/retificação no RENAVE (HF 4); estoque pré-existente (HF 6); CNPJ alfanumérico (HF 7); UF e regime da primeira loja (B-V4-02, ainda aberta); se há cliente real na garagem hoje (H0); estado do TE/T10 do v5; comportamento real no celular (nada foi rodado).
- **Unknown knowns (tácito da direção):** como a loja-alvo paga comissão (preço, margem ou fixo); quem na loja faz a documentação (dono, gerente, despachante); se trocas com gravame são comuns no público; se o dono aceita que o vendedor veja o custo do carro (a matriz da H2 deixa o custo visível a todos; pode ser pedido para esconder do OPERATOR).
- **Unknown unknowns:** a integradora real pode exigir dados que o ciclo não guarda (ex.: assinatura do ATPV-e, código de estoque devolvido); pedido de exclusão de dado pessoal (LGPD) contra o WORM só inclusão; uma loja pode operar vários CNPJs (filiais) e querer estoque por filial; mudança de norma do CONTRAN durante a execução; o painel pode ser a fonte de respostas da IRIS (fase B): definição de "venda" passar de veículo para ciclo muda respostas.

## 11. Armadilhas de ferramentas e ambiente

1. **Pgpool:** toda consulta com `/*NO LOAD BALANCE*/`; volta de savepoint só por `rollbackToSavepointInTenant`; scripts com `pg` cru precisam da dica à mão; leitura sem contexto devolve zero sem erro.
2. **`npm test` lista arquivos:** teste novo não roda até entrar no `package.json`.
3. **Dois modos:** testes rodam em memória; regras de dinheiro e travas precisam de teste com pool simulado do PG (padrão da G6).
4. **TypeScript direto no Node:** `tsc --noEmit` ao fim de toda fase.
5. **Testes que leem `.tsx` como texto:** trocar texto quebra teste; ajustar só quando ele afirmava o conteúdo retirado.
6. **WORM e grants:** `audit_events`, histórico de preço e documentos fiscais não têm DELETE para `frotas_app`; dado errado não se apaga, se compensa.
7. **Build:** publicar sempre build limpo (bundles acumulam com `--emptyOutDir=false`).
8. **PowerShell 5.1:** sem `&&`; usar `;` ou scripts `.mjs`.
9. **CSV do Excel brasileiro:** separador `;`, decimal `,`, BOM UTF-8, datas `DD/MM/AAAA`.
10. **`Number()` em JavaScript:** "85.000" vira 85; "85,00" vira NaN; nunca usar para dinheiro.

## 12. Critérios de saída globais

1. Nenhum valor pré-preenchido, nenhum `'PE'`/`'Prata'`/2024 de reserva, nenhum ×1,12; moeda lida por uma função só, com testes.
2. Toda rota da garagem confere papel no servidor pela matriz aprovada; CPF mascarado para OPERATOR; código de segurança nunca sai do servidor.
3. Tudo se corrige ou se desfaz com motivo, autor, data e trilha; nenhuma operação apagada ou reescrita; Livro mostra original e cancelamento.
4. Recompra abre ciclo novo com aptidão nova; venda anterior continua no período; painel igual para loja sem recompra.
5. Preço anunciado, datas, preparação por lançamentos e venda completa na tela; margem bruta e contribuição com nome e fórmula.
6. Pós-venda com prazos de artigo conferido na HF, ou "a confirmar".
7. Celular sem rolagem lateral, garagem e frota.
8. Suíte verde nos dois modos, `tsc` e build limpos; zero crítico do `revisor`; migrations aplicadas só com "pode aplicar".

## 13. Critérios de aborto globais

Leitura ou gravação cruzada entre empresas; dado pessoal ou código de segurança em log, WORM ou resposta indevida; operação gravada alterada ou apagada; mudança destrutiva de schema necessária; regra legal sem fonte virando prazo ou bloqueio; NÃO APTO do revisor duas vezes seguidas na mesma fase; duas fases seguidas estourando orçamento; efeito em outro sistema do nó; `D-*` caindo no colo do executor.

## 14. Instruções para o executor frio

1. Confirme no `ledger-v6-garagem-balcao.md` que as `D-*` da fase estão aprovadas. Pendente: pare.
2. Leia este arquivo, o ledger v6 e o success v6 inteiros. Para schema, leia também `specs/G2-spec-migration-011.md` (padrão) e a spec da fase.
3. Execute **só** a fase autorizada. H12 nunca está autorizada por omissão.
4. Não leia nem imprima `.env`. Não faça commit, push, deploy nem aplique migration; ensaio (`--rehearse`) só quando a fase disser.
5. Toda consulta com `/*NO LOAD BALANCE*/`; savepoint só com `rollbackToSavepointInTenant`; tabela nova com RLS ENABLE + FORCE.
6. Nunca escreva valor padrão para dinheiro, data, UF, cor, ano ou km. Sem dado = nulo ou recusa.
7. Nunca `UPDATE`/`DELETE` em operação existente da fila, em WORM, em histórico de preço ou em lançamento: corrija com nova linha.
8. Arquivos de frota (`ControlTower.tsx`, `crud/modules/*` de frota, `control-tower-pg.ts`) e do fiscal (`components/fiscal/**`, `fiscal-documents.ts`) só se a fase mandar, e com conferência deles.
9. Ao fim: `tsc --noEmit`, suíte completa, relatório em `project-war-game/outputs/fases/H<n>.md`, ledger e README atualizados. **Pare.**

## 15. Comandos

- **Iniciar:** "Leia `project-war-game/war-games/war-game-v6-garagem-balcao.md`, `ledger-v6-garagem-balcao.md` e `success-v6-garagem-balcao.md` completos. Não replaneje. Execute somente a Fase H0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a fase H<n> do war-game-v6, já aprovada no ledger. Não pule critérios de saída. Não altere decisões sem aprovação. Não escreva valor padrão nem altere operação gravada. Pare ao final."
- **Travamento:** "A execução travou. Consulte o war-game-v6, a tabela de riscos e o ledger v6. Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar, abortar ou voltar ao estrategista."
- **Spec de schema (`arquiteto`, Opus):** "Leia o war-game-v6 (fase H4, H6 ou H7), o ledger v6 e `specs/G2-spec-migration-011.md`. Escreva só a spec da migration (DDL comentado, preenchimento inicial, reversão, testes estáticos). Não aplique nada. Pare."
- **Auditoria do plano (`revisor`):** "Audite o war-game-v6. Não reescreva tudo. Procure riscos faltantes, fases fracas, critérios ruins, pontos de loop e qualquer afirmação sobre o código sem arquivo:linha. Proponha ajustes pontuais."
- **Auditoria adversarial de bloco (`revisor`, só leitura):** "Audite a fase H<n> do war-game-v6 com postura de refutação. Não edite arquivos. Procure: rota da garagem sem checagem de papel; dinheiro lido com `Number()` ou sem inteiro; custo vindo do corpo da requisição; operação da fila alterada ou apagada; CPF, código de segurança ou motivo com dado pessoal em resposta, log ou WORM; valor padrão inventado; texto prometendo RENAVE ou SEFAZ; prazo sem artigo; divergência entre modo memória e PostgreSQL; consulta sem `/*NO LOAD BALANCE*/`; tabela sem FORCE. Entregue achados com arquivo, linha e cenário de falha, e a lista do que tentou sem achar."
- **Rollback de publicação:** pasta `frota360.bak-*` e `apps/web/dist.antigo` no servidor (ver `DEPLOY-PASSO-A-PASSO.md`, item 10); `pm2 restart frota360`.
- **Rollback de migration:** entregar à direção o `.down.sql` da migration e a instrução; não aplicar sem "pode".

## 16. Próxima ação recomendada (HUMANA)

1. Aprovar **D-64** e **D-81**: libera H0 (só leitura) e HF (só documento), que não mexem em nada.
2. Aprovar **D-69** e **D-80**: libera H1.
3. Pedir ao `revisor` a auditoria curta deste plano (auth, dinheiro, estorno) **antes** de aprovar D-65, D-66, D-70 (H2) e D-68 (H3).
4. Decidir se a D-37 (papéis próprios no lugar do `webadmin`) roda antes da migration 016 (R-146).

## 17. Arquivos e pastas deste war game

```text
project-war-game/
  war-games/war-game-v6-garagem-balcao.md   (este plano; v1–v5 intactos)
  ledger-v6-garagem-balcao.md               (D-64 a D-81, bloqueios, hipóteses, [INDEFINIDO])
  success-v6-garagem-balcao.md              (o que faz o plano e cada bloco estarem prontos)
  specs/G-parecer-sr-aurelio-garagem.md     (insumo)
  specs/HF-fontes-juridicas-garagem.md      (a criar na HF)
  specs/H4-spec-migration-016.md            (a criar na H4; H6 e H7 idem para 017 e 018)
  outputs/fases/H0.md ... H12.md            (relatórios da Metade 2)
  RELATORIO-GERENTE-v6.md                   (a criar na H11)
```

HTML visual não gerado nesta versão (prioridade ao conteúdo, conforme a missão).
