# H2-fix - Conferência adversarial do revisor

Data: 2026-12-12. Objeto: lote H2-fix implementado e NÃO commitado (8 arquivos modificados + 3 testes `fase55-h2fix-*`).
Base lida: `H2fix.md`, `H2-auditoria-revisor.md` (I-1, I-2, I-3, M-1, M-2, M-3), `git diff` completo e o código ao redor (porteiro da garagem, bloco do Fiscal, upsert de pessoas, link público, rotas de multa, cliente web).
Modo: somente leitura. Rodado: `node --test` em fase55 (3 arquivos), fase54-h2-matriz, fase41, fase27 -> 42/42, exit 0; o detector foi rodado com exemplos reais num script fora do repositório. `git status` igual antes e depois.

## Veredito

**APTO para commitar.** Nenhum achado bloqueia o commit.
**Não publicar (bloco A) antes de corrigir I-A e I-B.** São correções pequenas e não pedem migration.

---

## IMPORTANTE

### I-A. A consulta por documento permite ao balcão descobrir o CPF inteiro (oráculo sem limite e sem releitura do papel)
- Onde: `apps/api/src/infra/garage-authz.ts:55` (`q('people/lookup', ..., ALL)`: sem `freshRead`); `apps/api/src/server.ts:1121-1134` (sem limite de chamadas); `packages/shared-domain/src/personal-data.ts:11` (a máscara mostra 5 dos 11 dígitos: `***.***.247-25`). Não existe limitador de taxa na API (só no login, `server.ts:560`).
- Cenário: a lista `GET /people` mostra ao OPERATOR o nome e `***.***.247-25`. Faltam os 6 primeiros dígitos (10^6 combinações), e os dois DV visíveis deixam cerca de 10^6/121 ≈ 8.300 candidatas. Um script com o token do balcão manda `POST /people/lookup {"documento": candidata}` até receber `encontrada: true` com o id daquela pessoa. A 50 req/s, são uns 3 minutos por cliente, sem rastro (a rota não grava nada, de propósito). Como a rota não relê o papel (`write: false`, sem `freshRead`), o vendedor desligado também consegue fazer isso durante as 8 h de validade do token. Com isso, a D-70r/D-87 ("o balcão nunca vê o CPF inteiro") deixa de valer para quem tiver um script.
- Gravidade real: precisa de script e de acesso legítimo ao balcão, e o balcão muitas vezes já tem o CPF do cliente em mãos. Não bloqueia o commit, mas reabre o que a H2 fechou. Corrigir antes de publicar.
- Correção:
  1. `garage-authz.ts:55`: incluir `freshRead: true` na linha (o helper `q` aceita só `roles`; acrescentar o parâmetro, ou montar a linha à mão) para o vendedor desligado levar 403.
  2. `server.ts:1121`: limite por `auth.sub` em memória (ex.: 20 consultas/min e 200/dia, 429 "Muitas consultas seguidas; tente em instantes"). O uso legítimo é 1 consulta por busca ou por cadastro.
  3. Opcional: contar as consultas por usuário/dia na trilha, sem o documento, para o dono ver abuso.
  4. Teste: a 21ª consulta no mesmo minuto -> 429; usuário inativado (pool simulado) -> 403.

### I-B. O detector, agora aplicado à frota e ao link do motorista, recusa contestações legítimas, inclusive o número de auto no formato do próprio produto
- Onde: `apps/api/src/server.ts:706` (link público `decide`), `:1508` (`/fines/:id/contest`), `:1531` (`/fines/:id/cancel`) -> `packages/shared-domain/src/personal-data.ts:30-32` (regra "11 dígitos ignorando ponto/traço/barra/espaço").
- Cenários (rodados contra `reasonContainsPersonalDocument`):
  - `POST /fines/fin_x/cancel {"reason":"Auto em duplicidade com o AIT PRF-2026-8841209"}` -> 422 "O motivo não pode conter CPF ou CNPJ". O AIT `PRF-2026-8841209` é o do seed da empresa 135 (`scripts/seed-homolog-tenant-135.mjs:147`): "2026" + "8841209" viram 11 dígitos. `DNIT-2026-5920144` e `PRF-2026-0098412` (fixtures do web) também são recusados. Já `DER-SP-2026-441092` e `CET-SP-2026-773219` passam (10 dígitos). Cancelar por duplicidade citando o outro auto é justamente o uso principal do cancelamento.
  - Também são recusados: telefone com DDD (`"Não era eu, liguem 81 99999-0000"`, um caso comum do motorista no link público), RENAVAM (`"veículo RENAVAM 01234567890 vendido"`), protocolo do DETRAN com 11 ou mais dígitos, linha digitável de boleto ("já paguei") e duas datas separadas por espaço (`"10/11/2026 11/11/2026"`).
  - A mensagem fala em "CPF ou CNPJ (nem números de documento)", e o motorista que escreveu um telefone não entende o que precisa tirar.
  - Até o H2-fix essas três rotas da frota não tinham detector nenhum. A mudança de comportamento cai sobre a frota, que é o módulo em uso.
- Passam (conferido): AIT com letra na frente (`E001234567`, `1E1234567`, `S0123456789`), placas, valores `R$ 293,47`, listas `85.000 - 80.000 - 75.500`, data e hora `10/11/2026 14:35` e chassi.
- Correção mínima:
  1. Em `personal-data.ts`, antes da regra dos 11 dígitos, tirar do texto os tokens de auto no formato `\b[A-Z]{2,}(?:-[A-Z]{2})?-\d{4}-\d+\b`. A regra de DV válido continua rodando sobre o texto original, então CPF real continua recusado.
  2. Trocar `REASON_WITH_DOCUMENT_MESSAGE` por "O motivo não pode conter CPF, CNPJ nem números longos (telefone, RENAVAM, CNH, protocolo). Descreva a situação sem esses números."
  3. Teste: o cancelamento com `PRF-2026-8841209` passa e `PRF-2026-8841209 CPF 529.982.247-25` é recusado.
  4. Se a direção quiser ser mais leniente com o motorista: no link público, usar só a regra de DV válido. Isso é decisão da direção (D-66r diz "toda rota com motivo").

---

## MENOR

### M-A. Front novo com servidor antigo trava todo cadastro de pessoa
- Onde: `apps/web/src/components/renave/GaragePeopleCrud.tsx:208`.
- Cenário: se o servidor voltar para antes do H2-fix (rollback) com o PWA novo no ar, a consulta devolve 404 "Rota nao encontrada" e o `catch` impede o upsert. Ninguém cadastra cliente. Isso é falha fechada, e está correto, mas contradiz a nota de rollback da auditoria da H2 ("degrada, não grava errado"), porque aqui o cadastro para inteiro.
- Correção: registrar no plano de publicação que front e API do bloco A sobem e voltam juntos. Se não for possível, tratar só o 404 da consulta como "servidor antigo" e seguir com o aviso. Isso reabre o I-2 durante o rollback, então é decisão da direção.

## COSMÉTICO
- `GaragePeopleCrud.tsx:163`: o balcão que abre um cadastro PJ antigo com documento de 11 dígitos (agora mascarado pela M-2) vê "pessoa física" no aviso. Melhor: "Para alterar este cadastro, peça ao gerente da loja."
- `apps/web/src/components/fiscal/FiscalRulesTab.tsx:352`: a revogação ganhou um teto de 500 caracteres no servidor, mas o campo não tem `maxLength` e a dica fala só do mínimo. O 422 é claro, então o impacto é pequeno.
- `tests/integration/fase55-h2fix-pessoas.test.mjs` (último teste): a prova de "consulta antes de salvar" é estática (posição no texto). Não prova que um erro na consulta impede o upsert. Pela leitura do código, impede: a consulta fica dentro do mesmo `try`, e o `catch` só mostra o aviso.
- `tests/integration/fase55-h2fix-fiscal.test.mjs` (falha na releitura): `status >= 400` é frouxo. O que ocorre hoje é 500, e daria para afirmar `500`.

---

## O que foi verificado e NÃO tem defeito

1. **Consulta (I-2), servidor.** A linha está na tabela (POST, ALL, `write: false`). `GET people/lookup` cai em `people/:id` e responde 404, então o documento nunca vai na URL. A consulta PG roda sob `withTenantContext` com `empresa_id = $1 AND document = $2`. O modo memória filtra por `tenantId`, e o teste mostra que outra empresa recebe `encontrada: false`. A resposta traz só `id, fullName, personType, document` mascarado (CPF) ou o CNPJ inteiro (público). O 422 tem texto fixo, sem eco. Não há INSERT, UPDATE nem trilha. A API não loga corpo. A normalização da consulta (`[.\-/\s]` + maiúsculas) produz a mesma chave do upsert (`\D` para PF, `normalizeCnpjAlfanumerico` para PJ), porque a tela manda à consulta e ao upsert o mesmo `documentForApi`. Assim, "não achou na consulta, mas o upsert sobrescreveu" não acontece. Com o pool simulado, nenhum INSERT/UPDATE/DELETE nem `audit_events` aparece.
2. **D-86.** A consulta não exige cabeçalho nem marcador (o teste com `rawFetch` sem os dois dá 200). Quando o cliente manda o marcador, o porteiro o apaga. As gravações continuam exigindo os dois (`garagePolicy.write && ...`). Ler o corpo em todo POST não muda nada nas gravações. Isso está coerente com o que o `H2fix.md` declara.
3. **Tela (I-2).** A consulta antes de salvar fica dentro do `try`: erro, 422 ou 404 vão para o `catch`, e o upsert não roda (falha fechada). Com documento de outra ficha, nada é gravado. O gerente recebe a ficha aberta (o CPF inteiro vem da ficha, que relê o papel). O balcão recebe "peça ao gerente". PJ abre a ficha. Na edição, trocar para o documento de outra pessoa é barrado (`found.id !== editingId`). CNPJ alfanumérico continua funcionando: `fullDocument`, `normalizeLookupDocument` e `validate` aceitam `[0-9A-Z]{12}\d{2}`, `documentForApi` preserva as letras, e o teste mostra `11.222.333/0001-81` achado. A busca só chama a consulta com documento inteiro e descarta respostas atrasadas (`stale`).
4. **Fiscal relendo papel (I-3).** A releitura acontece em `server.ts:922-929`, antes do `handleFiscalRoute`. Ela vale para toda requisição do Fiscal, exceto GET do OPERATOR (que já sai mascarado): as 9 gravações e os 5 GET de gerente/dono, conferidos um a um no teste, e também rotas desconhecidas. Erro na releitura derruba a requisição (500 sem CPF, sem tocar `fiscal_*`). O modo memória não relê (H-V6-12, como na garagem). Os emissores de token usam `sub` = id do usuário. Nenhum teste antigo do Fiscal usa pool simulado por HTTP, então nada quebrou nem ficou trivialmente verde por causa de um 403.
5. **M-1.** As rotas reais do despachante (`fiscal-documents.ts:858-1050`) e as do cliente web (`apiClient.ts:2151-2249`) conferem com as 14 linhas de `FISCAL_ROUTE_POLICIES`. Nenhuma rota legítima fica de fora. Fora da tabela, a resposta é 404 sem ler o corpo.
6. **I-1 no Fiscal.** `checkReason` roda depois das checagens antigas, então as mensagens do `fase41` se mantêm (o teste passa). A direção e a revogação recusam CPF pontuado e cru sem ecoar o número, sem mudar o documento nem a regra e sem gravar na trilha. Motivo limpo passa.
7. **Rotas de frota e link público.** A recusa vem antes de qualquer consulta ao banco (teste). No link público a recusa só vale para `CONTESTED`, e `ACCEPTED` não é afetado. Um `contestReason` não textual é convertido com `String()` e conferido assim mesmo. A tela pública mostra a mensagem do servidor (`PublicDriverZeroAppView.tsx:96`).
8. **M-2.** `maskPersonDocument` mascara qualquer documento de 11 dígitos, inclusive formatado. CNPJ de 14 dígitos e CNPJ alfanumérico seguem inteiros e não têm como ficar com 11 dígitos. A ficha do gerente não passa pela máscara (`server.ts:1116`). A tela trata o mascarado (`displayDoc` e `handleEditRow` com `includes('*')`).
9. **M-3.** Conferido com exemplos: CPF e CNPJ reais continuam recusados em todas as formas testadas (pontuado, cru, com espaços, com traço solto, dentro de lista, CNPJ alfanumérico em maiúsculas e minúsculas). Listas de valores `xx.xxx - xx.xxx - ...` têm 0 falso positivo em 20 mil casos aleatórios; listas de notas de 5 dígitos, 0. Um intervalo de datas `dd/mm/aaaa - dd/mm/aaaa` dá cerca de 0,5% de falso positivo pela regra de DV, contra 100% antes do lote. Isso é melhora.
10. **Testes.** Nenhum teste existente foi alterado (o diff só acrescenta 3 arquivos ao `package.json`). Os testes novos provam o que dizem, com as ressalvas cosméticas acima.
