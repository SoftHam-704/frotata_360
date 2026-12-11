# H2 - Auditoria adversarial do revisor (war game v6, adendo 01)

Data: 2026-12-11. Objeto: H2 implementada e NAO commitada (working tree: 25 arquivos modificados + 9 novos da H2).
Base lida: `outputs/fases/H2.md`, adendo 01 (§6.3 e §5-bis), `ledger-v6-addendum-01.md` (§2 D-82..D-87, §3 D-65r/66r/70r, §3.1 matriz), `outputs/fases/AUDITORIA-plano-v6.md` (achados 6 a 10 e 25), e o codigo ao redor (nao so o diff).
Modo: somente leitura. Nada de codigo, plano, banco ou commit foi alterado. `npm run test` rodado pelo revisor: 529/529, exit 0; `git status` igual antes e depois.

## Veredito

**APROVADO PARA CONSOLIDAR (commit) - nenhum achado CRITICO.** O criterio de saida da H2 ("revisor sem critico") esta cumprido.
**Bloco A: publicar so depois de corrigir I-1 e I-2 e de decidir I-3** (corrigir ou registrar o risco no ledger). As tres correcoes sao pequenas, nao pedem migration e cabem num "H2-bis" curto antes da H0-bis.

---

## IMPORTANTE

### I-1. Motivo com CPF ainda entra no WORM pelo Fiscal, e o WORM e servido em claro a qualquer papel
- Onde:
  - `apps/api/src/infra/fiscal-documents.ts:930-933` (correcao de direcao: so confere 10..500 caracteres) -> `:356` (PG) e `:549` (memoria) gravam `reason` no payload do WORM.
  - `apps/api/src/infra/fiscal-documents.ts:1028-1030` (revogacao de regra: so confere >= 5 caracteres) -> `:460-461` grava `revocation_reason`, devolvido em `GET /fiscal/rules` (`ruleFromRow`, `:166`).
  - `apps/api/src/server.ts:1923-1926`: `GET /api/v1/audit/events` sem papel, devolve `payload_json` dos ultimos 100 eventos (`apps/api/src/infra/demobilization-audit-pg.ts:341-375`).
  - A mascara do Fiscal para OPERATOR (`maskCpfDocumentFields`, `packages/shared-domain/src/personal-data.ts:68-83`) so olha chaves com "document|cpf": `reason` e `revocationReason` passam inteiros.
- Regra violada: D-66r ("o servidor recusa motivo com documento... **vale em toda rota com motivo**"), achado 10 da auditoria e D-70r ("documento nunca no WORM"). A H2 aplicou a recusa so a vinculado e preco anunciado.
- Cenario: o Dono faz `POST /api/v1/fiscal/documents/fd_x/direction {"direction":"SAIDA","reason":"NF da cliente 529.982.247-25 veio como entrada"}` -> 200; o CPF fica para sempre na trilha encadeada; um OPERATOR abre `GET /api/v1/audit/events` e le o CPF inteiro. Mesmo efeito com `POST /fiscal/rules/:id/revoke {"reason":"pedido do contador, CPF 52998224725"}` -> o OPERATOR ve em `GET /fiscal/rules` (`revocationReason`) sem mascara.
- Correcao exata:
  - `fiscal-documents.ts:930-932`: `const chk = checkReason(body.reason, 'Correção de direção', 10, 500); if (!chk.ok) throw new FiscalError(422, chk.error); const reason = chk.reason;`
  - `fiscal-documents.ts:1028-1029`: idem com `checkReason(body.reason, 'Revogação da regra', 5, 500)`.
  - Importar `checkReason` de `packages/shared-domain/src/personal-data.ts`.
  - Teste em `fase54-h2-dados-pessoais`: as duas rotas com CPF de DV valido e com 11 digitos pontuados -> 422 sem eco do numero; motivo limpo -> 200.

### I-2. A lista mascarada quebrou a busca por CPF na tela de pessoas e empurra o balcao a sobrescrever cadastro alheio
- Onde:
  - `apps/api/src/server.ts:1054`: `GET /people` devolve `***.***.247-25` para todos (correto pela D-70r).
  - `apps/web/src/components/renave/GaragePeopleCrud.tsx:117`: a busca continua comparando `p.document` com o texto digitado -> buscar "52998224725" nao acha mais ninguem.
  - `apps/web/src/components/renave/GaragePeopleCrud.tsx:131-137`: o OPERATOR nao pode abrir a ficha de PF ("peça ao gerente").
  - `apps/api/src/infra/renave-dealer-pg.ts:949-959`: `ON CONFLICT (empresa_id, document) DO UPDATE` de nome, telefone, e-mail, cidade, UF **e role_tags**; `POST /people` e permitido a todos (`garage-authz.ts:52`). O WORM so guarda `personType` e `roles` (`:978-981`), nao o valor anterior.
- Cenario: o cliente "Joao da Silva" (CPF 529.982.247-25, marcado VENDEDOR) ja existe. No balcao, o vendedor digita o CPF na busca -> lista vazia (antes da H2 achava). Ele clica "Novo", digita o CPF, "J. Silva" e telefone novo -> `POST /people` 201 -> o cadastro existente tem nome, telefone, e-mail e papeis (VENDEDOR vira COMPRADOR) trocados, sem rastro do valor anterior. O aviso da tela ("peça ao gerente") promete uma trava que o servidor nao tem.
- Observacao: o upsert e pre-existente e esta na D-71r (H3), mas a H2 tirou a unica defesa pratica (achar pelo CPF) e o bloco A vai ao ar antes da H3.
- Correcao exata (minima, sem decidir a D-71r): busca pelo numero inteiro no servidor, que devolve so o mascarado.
  - Tabela: `r('people/lookup', 'procurar pessoa pelo documento', ALL)` em `garage-authz.ts`.
  - `server.ts`, antes do `personMatch`: `GET /api/v1/renave-dealer/people/lookup?documento=...` normaliza (mesma regra de `checkPersonDocument`, sem exigir DV), consulta por `empresa_id + document` e responde `{ encontrada: true, pessoa: {...documento mascarado} }` ou `{ encontrada: false }`.
  - `GaragePeopleCrud.tsx`: busca com 11 ou 14 caracteres de documento chama essa rota; no "Novo", consultar antes de salvar e, se existir, avisar "Já cadastrado: abra a ficha (ou peça ao gerente)" em vez de gravar.
  - Alternativa mais forte (depende da D-71r, so com "pode" da direcao): `POST /people` com documento existente e papel OPERATOR -> 409 "Já cadastrado: abra a ficha".

### I-3. Fiscal fora da D-83: gerente rebaixado ou inativado le CPF inteiro e grava no Fiscal por ate 8 h
- Onde: `apps/api/src/server.ts:898-969` (bloco do Fiscal nao chama `recheckUserAccess`); `apps/api/src/infra/fiscal-documents.ts:835-838` (mascara decidida pelo papel do TOKEN).
- Cenario: as 9 h o Dono inativa o gerente. Ate as 17 h, com o token antigo, ele faz `GET /api/v1/fiscal/documents?pageSize=100` e recebe todos os `recipientDocument` (CPF dos compradores) em claro, e ainda faz `PUT /fiscal/documents/:id/link` e `POST /fiscal/rules`. Na garagem a mesma pessoa ja leva 403 "Seu acesso mudou" na ficha (`server.ts:1010-1016`). O objetivo da D-83 (achado 6) fica pela metade justamente na leitura com CPF inteiro.
- Correcao exata: em `server.ts`, no bloco do Fiscal, logo depois do `checkModuleAccess` (`:903-907`): `if (usePg && (method !== 'GET' || auth.role !== 'OPERATOR')) { const fresh = await recheckUserAccess(appPool!, pgEmpresaId!, auth.sub, auth.role); if (!fresh.ok) { sendJson(res, fresh.statusCode, { error: fresh.error }); return; } }`, com um caso no `fase54-h2-contrato-e-papel-atual` (pool simulado). Se a direcao preferir nao mexer: registrar no ledger "D-83 nao cobre o Fiscal; gerente desligado mantem leitura de CPF ate 8 h" como risco aceito.

---

## MENOR

### M-1. Fiscal nao e "negado por padrao" em execucao
- Onde: `apps/api/src/infra/fiscal-documents.ts:828` (`if (policy) {...}`): rota sem linha na tabela segue para o despachante.
- Cenario: a H3 cria `POST documents/:id/unlink` escrita com `startsWith`/`includes` (formato que o leitor do `fase54-h2-matriz` nao extrai) e esquece o `deny(...)`; o OPERATOR desvincula. Na garagem a mesma rota daria 404 (`server.ts:990-994`).
- Correcao: `if (!policy) { rawCtx.send(404, { error: 'Rota nao encontrada.' }); return true; }` antes do `authorizePolicy`.

### M-2. A mascara decide pelo tipo da pessoa, nao pelo numero
- Onde: `packages/shared-domain/src/personal-data.ts:15-17`; usos em `server.ts:1054,1071,1096,1114`.
- Cenario: linha antiga com `person_type = 'PJ'` e documento de 11 digitos (o banco aceita: `document VARCHAR(14)` sem CHECK em `009_frotas_renave_dealer_core.sql`; os seeds inserem direto) -> `maskPersonDocument('PJ', '52998224725')` devolve o CPF inteiro na lista, na exportacao e na ficha do balcao (rodado).
- Correcao: mascarar sempre que o documento limpo tiver 11 digitos, qualquer que seja o tipo; na H0-bis contar `SELECT count(*) FROM frotas.renave_dealer_people WHERE person_type='PJ' AND length(regexp_replace(document,'\D','','g')) = 11`.

### M-3. Falso positivo do detector de documento em motivo com varios valores
- Onde: `packages/shared-domain/src/personal-data.ts:25-27` (junta digitos separados por espaco, ponto, traco e barra).
- Cenario (rodado): `reasonContainsPersonalDocument('Tabela 85.000 - 80.000 - 75.500 negociado')` -> `true`; o gerente recebe "O motivo não pode conter CPF ou CNPJ" sem ter escrito documento.
- Correcao: so juntar separadores sem espaco (`[.\-/]`), ou exigir o formato de CPF/CNPJ quando houver espaco; ou ajustar a mensagem para "números longos (CPF, CNPJ, telefone)". Cosmetico.

### M-4. Releitura da D-83 numa transacao propria, nao "dentro do withTenantContext da propria rota"
- Onde: `apps/api/src/infra/garage-authz.ts:130-143`, chamada em `server.ts:1010-1016`, antes da transacao da rota (o §6.3 e a D-83 pedem dentro).
- Cenario: o Dono rebaixa o gerente entre o COMMIT da releitura e o BEGIN da venda (milissegundos) -> a venda abaixo do custo passa. Custo: +1 conexao e 5 idas ao banco por gravacao. Pgpool sem problema: o pool ja vai ao primario (`pinPoolToPrimary`, `tenant-schema.ts:295`).
- Correcao: registrar o desvio no `H2.md` (risco desprezivel) ou, na H3, levar a releitura para dentro da transacao de cada gravacao.

### M-5. Custo da venda tambem sai por `/api/v1/audit/events` (amarrar a B-V6-06)
- Onde: WORM `RENAVE_SALE_BELOW_COST_APPROVED` com `costCents`, `saleValueCents` e `reason` (`renave-dealer-pg.ts:1463-1476`); `/api/v1/audit/events` aberto a todos (`server.ts:1923`).
- Cenario: se a B-V6-06 decidir "vendedor nao ve custo" e a fase fechar so `/book` e `/book/export` (como diz a D-65r), o OPERATOR continua lendo o custo na trilha.
- Correcao: acrescentar na B-V6-06 do ledger "fechar ou filtrar tambem `/api/v1/audit/events`".

---

## O que foi verificado e NAO tem defeito

1. **Tabela x rotas (D-65r).** Todas as rotas de `server.ts:1035-1257` (overview, people, people/export, people/:id, POST people, POST vehicles, aptitude, entry, sale-exit, confirm-crv, flag-linked, electronic-book, uf-fees) e de `renave-dealer-panel.ts:879-962` (panel, panel/vehicles, book, book/export, panel-settings GET/PUT, listed-price) tem linha em `garage-authz.ts`, com os papeis do ledger §3.1. Fiscal: as 14 rotas do despachante (`fiscal-documents.ts:859-1036`) conferem com `FISCAL_ROUTE_POLICIES` e com os `deny(...)` internos (WRITERS = ADMIN e FLEET_MANAGER, `:675`). Variacoes: barra final, barra dupla, `%2F`, `..` (normalizado antes de casar), HEAD/OPTIONS e metodo errado -> 404. Literal vence `:id` (`people/export`). O modo memoria passa pelo mesmo porteiro (o gate vem antes do `usePg`).
2. **OPERATOR:** 403 em entry, flag-linked, listed-price, people/export, PUT panel-settings, uf-fees; venda abaixo do custo ou com custo desconhecido -> 403 dentro da transacao, antes de qualquer UPDATE (`renave-dealer-pg.ts:1393`; memoria `:1993`). Custo lido da linha travada `FOR NO KEY UPDATE`; o corpo nao forca custo, papel nem aprovacao (`saleOpts` montado com `auth.role`, `server.ts:1194`). Unico gravador de custo: a entrada (MANAGERS). Codigo de seguranca do CRV: `toPublicVehicle` em todas as respostas de veiculo; a porta do Fiscal usa colunas sem `crv_security_code`. Confirmar transferencia e "Todos" pela matriz aprovada (nao e defeito).
3. **CPF:** lista, criacao, exportacao e ficha do balcao mascaradas; Fiscal mascara para OPERATOR em lista, ficha, conciliacao e erros (o `send` embrulhado cobre o `catch`); Livro, painel, overview e WORM da garagem sem documento (payloads conferidos um a um). Mensagens de erro nao ecoam documento. A API nao loga corpo.
4. **D-83:** `SELECT role, ativo FROM frotas.usuarios WHERE id = $1` sob RLS+FORCE (`002_frotas_auth_usuarios.sql`, policy por `app_empresa_id()`, GRANT SELECT a `frotas_app`); usuario de outra empresa -> 0 linhas -> 403. Erro na releitura cai fora do `try` -> 500 (falha fechada). Pool fixado no primario. Os dois emissores de token (`auth-service.ts:226`, `server.ts:606`) usam `sub` = id do usuario. Memoria nao rele (H-V6-12, registrado).
5. **D-86:** as 11 gravacoes da garagem exigem cabecalho + `contratoGaragem >= 2`, lido uma vez no porteiro e apagado antes do handler; o teste garante um unico `readJsonBody` no bloco. Front: todas as gravacoes da garagem passam por `renaveDealerRequest` -> `withGarageContract` (`apiClient.ts:1568-1604`); `apiFetch` manda o cabecalho em toda chamada. Nenhum outro cliente grava na garagem (`apps/mobile`, `apps/worker` e `scripts/` nao chamam a rota; seeds usam SQL). `sw.js` nao guarda `/api/*` nem `/m/*`; `/m/:token` nao passa pelo porteiro. Leituras seguem livres (a aba antiga le a lista mascarada e recebe 409 ao gravar).
6. **D-66r/D-82:** compra obrigatoria > 0 nos dois titulos (`validateEntryCosts`), 0 explicito -> 422; `POST /vehicles` recusa custo; legado com 0 = custo desconhecido -> so gerente/dono com motivo. H0: nenhum veiculo com compra 0 na 135 e so 1 ADMIN, sem impacto operacional hoje. Prefixos reservados (`cnc_`, `ent_`, `sai_`, `apt_`, `est_`) cobrem todas as chaves geradas pelo servidor (`apt_`, `ent_`, `sai_`); checagem sem diferenciar maiusculas e depois do `trim`.
7. **Testes alterados:** fase16/25/27/29/32/35 e helpers so trocaram `fetch` por `garageFetch`; linha-base `purchase_value_cents: 1000` nos pools simulados; `belowCostReason` nas vendas de teste. fase37 B3: a colisao com `ent_` virou impossivel (422) e a regra "chave de outro veiculo = 409" continua afirmada com chave livre. fase53 servidor-dinheiro: "ausente = 0" virou 422 pela D-82 aprovada. Nenhuma assercao de regra (dinheiro, trava, papel, WORM) foi afrouxada; fase17 (papeis) intocada.
8. **Frota e perfis:** o porteiro so age em `/api/v1/renave-dealer/`; o Fiscal ja exigia ADMIN/FLEET_MANAGER para gravar (OPERATOR da frota passa a ver CPF mascarado no Fiscal, como a D-87 decidiu). `CrudTwoTabShell` mantem a exportacao no navegador para a frota (props opcionais). O aviso da D-84 usa os ids reais de nicho (`FROTA`, `REVENDA_USADOS`, `CONCESSIONARIA`).
9. **Migration e rollback:** nenhuma migration; `audit_events.action` e texto livre (as acoes novas gravam sem DDL). Voltar o servidor para antes da H2 com o front novo: marcador e `belowCostReason` sao ignorados; ficha e exportacao dao 404 (degrada, nao grava errado); a lista volta a vir inteira.
10. **Honestidade de texto:** rotulos Dono/Gerente/Balcao, aviso de papel unico, "valor do veículo declarado pela loja (art. 16, IV)", "atualize a página" e "peça ao gerente" correspondem ao que o servidor faz, exceto o aviso de PF tratado em I-2.

## Pendencias de publicacao (nao sao defeito da H2; ja listadas pelo executor)
- Subir a versao do pacote PWA (`P1-versao-pwa.md`) no bloco A; sem isso a aba antiga so descobre a troca pelo 409.
- H0-bis, UF configurada (B-V6-04), capturas 390/1600 px e o "pode" da direcao.
