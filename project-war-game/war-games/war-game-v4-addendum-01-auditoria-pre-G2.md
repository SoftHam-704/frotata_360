# Adendo 01 ao War Game v4 — auditoria do plano antes da G2

- **Data:** 2026-12-10. **Não substitui** o `war-game-v4-garagem-painel-e-nfe.md`: onde houver conflito, **este adendo vale**.
- **Origem:** parecer do `revisor` (somente leitura) sobre o plano, mais o recado do Supervisor da Frota de 2026-12-10 sobre o `webadmin`. Veredito do revisor: **reprovado para a G2** até C1, A7 e A8 serem resolvidos e A1 a A6 entrarem na especificação.
- **Regra:** o executor lê este adendo junto com o plano. Nada aqui é decisão do executor; os pontos que dependem da direção estão marcados `[D-37]` ou `[DIREÇÃO]`.

---

## 1. Decisão nova que bloqueia a G2: D-37 (papel de migração)

**Fato (recado do Supervisor, §1; decisão do Hamilton em 10/12):** o `DB_USER` do `.env` é o `webadmin`, administrador do servidor de produção compartilhado por cerca de 28 sistemas, com senha que vazou em 27/11 e vai ser trocada. Quando trocar, o Frotas 360 cai. O pedido é: um **dono das migrações** do banco `renave` (cria e altera só o schema `frotas`, sem `SUPERUSER`, sem `BYPASSRLS`, sem acesso a outros bancos) e um **leitor do porteiro** (`SELECT` só em `public.empresas` do `salesmasters_master`). Depois da troca, o `webadmin` não fica em nenhum arquivo do projeto.

**Por que bloqueia a G2 (achado C1):** o preenchimento inicial da 010 funcionou porque o `webadmin` é superusuário e atravessa a RLS. Com um papel sem `BYPASSRLS` e com `FORCE ROW LEVEL SECURITY` em todas as tabelas, o `INSERT ... SELECT` e o `UPDATE ... FROM` da 011 afetam **zero linhas, sem erro**. Datas ficam nulas, nenhum documento fiscal é criado, e a checagem de chave repetida "passa" sobre conjunto vazio. Além disso, `ALTER TABLE ... ADD COLUMN` exige que o papel seja dono da tabela.

**O que a G2 precisa, e é decisão da direção/arquiteto, não do executor:**
1. Quem cria os papéis (precisa do `webadmin` uma vez, com a direção presente), a transferência de posse das tabelas de `frotas` e de `public.schema_migrations`, o teste de que o papel novo não enxerga outro banco ou schema, e o rollback.
2. Como o preenchimento funciona sob FORCE: laço por empresa com `set_config('app.empresa_id', ...)` dentro da transação **(recomendado)**, ou `NO FORCE`/`FORCE` temporário dentro da própria transação.
3. **Trava de contagem:** no início da 011, contar as linhas por empresa antes e depois do preenchimento; se o preenchimento não enxergar as linhas esperadas, a migration **aborta com erro**.
4. `run-migrations.mjs` chama `ensureMigrationsTable` até no modo `--status` (faz `ALTER TABLE public.schema_migrations`); com papel que não é dono, falha. Ajustar para que `--status` só leia.

## 2. Instruções obrigatórias para a especificação da G2 (achados A1 a A6, M1 a M7)

| # | Instrução | Origem |
|---|---|---|
| 1 | O documento fiscal preenchido a partir das chaves já digitadas recebe **só** o que vem da própria chave (UF, ano/mês, emitente, modelo, série, número), origem "digitada". **Valor, partes e data de emissão ficam nulos.** A G6 trata nulo como "via sem dado". Proibido copiar `operation_value_cents` ou as pessoas da operação para o documento | A1 (R-71) |
| 2 | Antes de escrever a unicidade, a direção roda a consulta somente leitura de duplicidade de chaves (veículos e operações, entrada e saída). Se der zero: unicidade **total** `(empresa_id, chave)` e a 011 **aborta com erro** se achar duplicata. Se não der zero: o índice deve bloquear qualquer chave já presente, inclusive as marcadas "em conflito", e a G6 checa o mesmo no código. Fica **sem** o modo "só para as não conflitantes" | A2 |
| 3 | Incluir `UNIQUE (empresa_id, id)` aditivo em `frotas.renave_operations_queue` (a 009 só tem `UNIQUE (empresa_id, idempotency_key)`), para a FK composta ter o que referenciar. A reversão também o remove | A3 |
| 4 | **Sem `CHECK` de lista fixa que trave fase futura.** A chave aceita `[0-9A-Z]{44}` (CNPJ alfanumérico, B-V4-05). "Tipo de operação" e "situação" sem lista fixa no banco (validados no domínio), **ou** já nascem com todos os estados da G8 (rascunho, validada, transmitida, em processamento, autorizada, rejeitada, denegada, cancelada). Relaxar uma restrição de valores é permitido; a restrição 1 do plano vale para tabela e coluna, não para `CHECK` | A4 |
| 5 | **Reversão:** `--down 011` **aborta se houver linhas** nas tabelas novas. A reversão só vale antes da primeira gravação real; depois, a correção é a migration 012. O XML guardado por 5 anos (D-36) não pode ser apagado por reversão | A5 |
| 6 | Datas com origem e fuso: colunas `*_source` (derivada da operação / informada / nota fiscal); precedência registrada no ledger; datas em `TIMESTAMPTZ` ou convertidas com fuso declarado (`America/Sao_Paulo`, enquanto não houver fuso por empresa). Proibido usar `occurred_at` de operação RENAVE simulada como "data de venda" sem marcar a origem `derivada` | A6 |
| 7 | **Origem da aptidão (D-29):** colunas para origem da informação, autor e data da declaração em `renave_stock_vehicles`. A G4 exige esses campos na API | A7 |
| 8 | **XML em tabela separada**, permissões só `SELECT, INSERT` (sem `UPDATE` nem `DELETE`, no padrão de `audit_events`), e a listagem de documentos nunca usa `SELECT *` (o XML tem CPF e endereço) | M2 |
| 9 | **Matriz fiscal:** regra aprovada é imutável no banco; `CHECK` que exige contador, registro profissional, quem aprovou e início da vigência quando a situação for "aprovada"; índice único parcial impedindo duas regras aprovadas com vigência aberta na mesma combinação | M2 |
| 10 | Vínculos do documento fiscal com veículo e com operação aceitam **nulo** (a nota pode vir antes da operação). Nenhuma checagem na G2 amarra `nfe_entry_number` (texto livre) ao número embutido na chave | M7 |
| 11 | Para cada `CREATE TABLE` da 011: `ENABLE` + `FORCE` + política por empresa + permissões para `frotas_app` + FKs compostas, conferidos por **teste estático**. Se usar identificadores por sequência, conceder uso das sequências novas a `frotas_app` | M1, B3 |
| 12 | A instrução de aplicação inclui consultas pós-aplicação: `relrowsecurity`, `relforcerowsecurity`, `pg_policies`, `has_table_privilege('frotas_app', ...)` e as contagens do preenchimento | M1 |
| 13 | Antes de aplicar: `SELECT version, scope, filename FROM public.schema_migrations` em modo somente leitura; a 011 deve estar "pending" antes e com o nome do arquivo em "executed" depois. Depois de aplicada, a 011 **fica congelada**; qualquer correção vira 012 | M3, M5 |
| 14 | **Ordem de entrega** (M4): o gate final define janela única (migration e código juntos), ou o preenchimento é reexecutável sem efeito duplicado | M4 |
| 15 | Mudar a 011 depois de auditada só **voltando à G2**, com `arquiteto` e `revisor`. G4 e G6 não editam a 011 | M5 |
| 16 | Limite de tamanho do XML fixado na especificação (B-V4-17); nenhum valor padrão de faixa de aging nem de marco de entrada na tabela de parâmetros do painel (D-28), com teste que confere | B3 |

## 3. Correções ao plano e ao gate

- **§14.1 do plano** passa a listar as decisões exigidas **por fase**, em vez de "D-25 a D-36 aprovadas":
  - G0, G1: D-25, D-26, D-27, D-29, D-34.
  - G2, G3, G4: as anteriores + D-28, D-30, **D-37**.
  - G5: + **D-31**.
  - G6, G7: + D-32, D-35, D-36 e **B-V4-16** (leitor de XML).
  - G8: + D-33 e as condições da própria fase.
- **Gate da G2 no success** fica: D-28, D-30, D-37 aprovadas; estratégia de preenchimento sob FORCE definida; consultas somente leitura feitas (duplicidade de chaves; `schema_migrations` com `scope`; `rolsuper`/`rolbypassrls` do papel que vai aplicar); este adendo sem crítico aberto.
- **D-35 ("sem regra aprovada não segue"):** vale **só para a emissão (G8)**. Na G6 gera apenas alerta, para não travar a empresa 135 sem contador (B-V4-01).
- **G6, testes:** acrescentar 403 para nicho sem o módulo; rotas fiscais devem ficar sob o prefixo guardado ou ter guarda própria (rotas fora de `/api/v1/renave-dealer/` escapam hoje da guarda de módulo).
- **G4:** no modo local, o filtro de operações pendentes usa `PENDING/QUEUED/SENT`, mas o tipo real é `PENDENTE/ENVIADA` (contagem sempre 0): cobrir a divergência entre modos.
- **G4/G5:** nenhuma fase migrava as telas que ainda usam `overview.people` (`GarageOperationsViews.tsx`, `GaragePeopleCrud.tsx`). Incluir rota própria de pessoas e a migração dessas telas, ou aceitar `people` no `/overview` como pendência registrada (A-22 não fecha antes disso).
- **A-18 reaberto:** `GarageStockCrud.tsx:437-440` e `:532-535` ainda gravam "Aptidão limpa (APTO)" com um clique, e `renave-dealer-pg.ts:681-693` trata corpo vazio como APTO. A G1 só tratou o painel. Tratar na G4 (API exige origem, autor e data) e na G5/G7 (ficha). Até lá o achado fica **aberto**.

## 4. Itens do recado do Supervisor que entram no plano

| Item | Ação |
|---|---|
| `ACBR_AMBIENTE=producao` no `.env` | Nenhum código nesta entrega chama a ACBr. A G8 só roda em homologação; a trava "ambiente diferente de homologação bloqueia" já está na G8. A direção ajusta o valor do `.env` |
| Chaves de IA e do Guardião compartilhadas; `DB_SCHEMA=colorado` (nome de cliente real) | Fora do escopo do código. Registrado no ledger; nome de cliente não entra em código, doc nem commit |
| `infra/terraform` (AWS) no repositório | Marcar "não adotado" na G9 (ADR-008), por decisão da direção |
| Pasta do projeto com permissão ampla e `.env` legível pela rede | Registrado; decisão da direção (conta e permissão) |
| Especialista de revenda mudou de pasta | Nova pasta: `T:\IRIS Global\softham-corpus\especialistas\revenda-veiculos\`. Referências do plano a `especialistas/frota_360` passam a apontar para a nova |
| `products/frotas360/contexto.md` inexistente no Corpus | O rascunho local (`docs/00-alinhamento-corpus/`) vai ao Supervisor por recado quando estiver pronto (G9) |

## 5. O que muda no gate de entrada da G2

A G2 **não está liberada**. Falta, nesta ordem: (1) decisão D-37 e estratégia de preenchimento; (2) as três consultas somente leitura, com "pode"; (3) revisão rápida deste adendo pelo `revisor`, só no que for crítico.
