# Fase T5 - correcoes da auditoria (achado, correcao, teste, arquivo:linha)

Status: implementada, sem commit, sem migration aplicada, sem banco real, sem servidor. Producao continua no codigo anterior a T1.

## Resultado

- `npm run test`: codigo de saida 0, tests 446, pass 446, fail 0 (base antes: 412; +34 do `fase51`).
- tsc api: 0 erros. tsc web: 0 erros.
- Teste novo: `tests/integration/fase51-t5-correcoes.test.mjs` (34 testes, registrado no `package.json`). O pool falso VERIFICA o SQL/parametros (a consulta de atribuicao so devolve a linha se o SQL filtra por `started_at <= $2` e `ended_at IS NULL OR ended_at > $2`; os UPDATEs sao conferidos por texto e por parametro; o aceite publico recebe a linha com `fine_status`/`nominated_driver_id`).
- Testes antigos ajustados (so fixtures, nenhuma asserção enfraquecida): fase10, fase11-scale-settle (fixtures com `fine_status`, `nominated_driver_id`, `sne_eligible_source`, `infraction_date`), fase47 (`FINE_ROW`/`publicPool`), fase49 (`previewPool`), fase6 (cabecalho `X-Frotas-App-Version`), fase3 (removidos os 4 subtestes do codigo morto, ver B1).

## ALTOS

| Achado | Correcao | Teste (fase51) | Onde |
|---|---|---|---|
| A1 condutor pela data da infracao | `assignmentAtInfractionDate` (tela/lista, `started_at <= data AND (ended_at nulo OR ended_at > data)`) e `DRIVER_AT_INFRACTION_SQL` (criacao e confirmacao). `queryAssignments` traz tambem as encerradas; as listas de veiculos/motoristas filtram "vigente hoje" em JS. Ranking por motorista (legado e do periodo) usa `driverIdRecorded` (indicado ou do termo), nunca a sugestao. `dispatch-link` exige `nominated_driver_id` ja gravado (senao 409 `SEM_CONDUTOR`), nao consulta a escala e nao grava condutor. | 4 testes A1 (criacao, borda de data, lista/ranking, dispatch, confirmacao) | `control-tower-pg.ts:262,280,378,1084,1398`, dispatch ~1150-1185 |
| A2 simulador SERPRO | Botao so em `import.meta.env.DEV`; rota 404 com `NODE_ENV==='production'`; `simulateSerproWebhookPg` cria a multa PRIMEIRO (com `infractionDateIso`, que faltava e quebrava o simulador) e so depois grava inbox + WORM. | multa falha = nenhuma inbox/WORM; ordem das escritas; estatico botao/rota | `certificate-vault.ts:~790`, `server.ts:1739`, `CertificateVaultView.tsx:~458` |
| A3 codigo | `effectiveSneEligible`: TRUE so com origem INFORMADO (TRUE sem origem/LEGADO = sem dado) na tela, no periodo, na liquidacao e no preview publico. Todo INSERT em `audited_savings` grava `audit_status` explicito `'AUDITADA'` (so depois de `evaluateSneCredit`/`evaluateNicAvoidedCredit`). | unitario + liquidacao com/sem origem + varredura estatica dos INSERTs | `control-tower-domain.ts:100`, `fleet-operations-pg.ts`, `public-zero-app-pg.ts` |
| A4 edicao nao inventa | `updateDriverPg`: categoria, telefone, status, CNH ausentes ou mascarados = preserva (antes: categoria virava 'B', telefone virava nulo); validade da CNH preserva se for o mesmo dia civil SP. `updateFinePg`: condutor e status ausentes = preserva (antes: condutor virava nulo e status virava OPEN). Upload de CRLV pelo usuario grava origem INFORMADO. Front: `civilDayOfIsoSP` (o `slice(0,10)` em UTC deslocava a validade +1 dia a cada salvar sem mexer), CRLV/CNH/telefone em branco na edicao = manter, FinesCrud so envia condutor/status/prazo SNE se o gestor mudou. | 4 testes A4 | `control-tower-pg.ts` (`updateDriverPg`, `updateFinePg`), `crudSeedData.ts:civilDayOfIsoSP`, CRUDs |
| A5 aba antiga | `hasFineContractV2` + 409 "Versão do app desatualizada: atualize a página" em `POST` e `PUT /api/v1/fines/:id`; CORS libera `X-Frotas-App-Version`; `apiFetch` envia o cabecalho em todas as chamadas de `apiClient.ts`; `createFineApi`/`updateFineApi` sempre mandam `admiteIndicacao` e `notificationDate` (null se vazio). `/m/` e webhooks nao passam pelo gate. | unitario do contrato + estatico dos 2 handlers | `server.ts:401,1299,1502`, `apiClient.ts` |

## MEDIOS

| Achado | Correcao | Onde |
|---|---|---|
| M1 risco NIC unico | `isOpenNicRiskStatus` (status OPEN ou UNMATCHED_PLATE, estado atual) e a unica definicao: card (`kpis`), bloco `riscoNic`, `prazos`, ranking por placa, exposicao da serie. O periodo filtra so contagem/serie de multas e economia. Tela: "em aberto agora" no subtitulo do card e no radar (layout igual). | `control-tower-domain.ts:228` e `buildPeriodReport`; `control-tower-pg.ts:628`; `ControlTower.tsx` |
| M2 | `updateFinePg` nao deriva `driver_id_pending`; `status = COALESCE(...)`; status encerrado nao e regredido por edicao (409 `MULTA_ENCERRADA`); PAID_*/CANCELLED nao se gravam por edicao (acao propria). | `control-tower-pg.ts:1837` |
| M3 | NIC vencido = "VENCIDO NIC ... VENCEU" (chave `EXPIRED`), urgente = "Nh restantes"; CRLV so com origem NOTIFICACAO/INFORMADO gera vencimento; LEGADO/nulo = aviso unico "a confirmar" (chave `A_CONFIRMAR`). | `alert-engine-pg.ts:~322-345, ~395-415` |
| M4 | Aceite/contestacao exigem `term.driver_id = nominated_driver_id` e multa OPEN (409 `NOT_AVAILABLE`); `UPDATE ... AND status='OPEN'`. O schema nao tem estado "revogado" (CHECK so PENDING/ACCEPTED/CONTESTED e outra migration e proibida): cada novo envio faz `UPDATE ... SET expires_at = NOW()` nos PENDING anteriores (sem apagar); o link velho responde "substituido" (prazo legal ainda vivo) e nao "prazo encerrado". | `public-zero-app-pg.ts`, `control-tower-pg.ts` (dispatch) |
| M5 | `dispatch-link`: 409 `MULTA_ENCERRADA` se status != OPEN, 409 `NAO_ADMITE_INDICACAO` se `admite_indicacao = false` (nulo nao bloqueia). | `control-tower-pg.ts:1179` |
| M6 | FinesCrud: campo "Prazo do desconto SNE" (sem prazo / informado) e `sneDeadlineIso`. `settleFinePg`: `paidAtIso` informado deve ser valido, nao futuro e nao anterior a infracao (422); sem `paidAtIso` vale o instante do servidor (inclusive para o credito); o WORM guarda `paidAtIso` e `registeredAtIso`. **Regra documentada:** data de pagamento retroativa e aceita (entre a infracao e agora) porque o gestor pode registrar depois; o credito do SNE e avaliado nessa data informada. | `fleet-operations-pg.ts:248,292`, `FinesCrud.tsx` |

## BAIXOS

- B1: removidos `zero-app-nic.ts` e `forensic-reporting.ts` (so o `fase3` os usava). Do `fase3` sairam T1/T2/T3 (Zero-App NIC por tenant_schema) e T6 (extrato forense legado), com comentario no lugar; o fluxo vivo e coberto por fase10, fase47 e fase51. Teste estatico garante que ninguem os importa.
- B3: `cancelFinePg` + `POST /api/v1/fines/:id/cancel` (motivo obrigatorio, CANCELLED, recolhe links, evento WORM `FINE_CANCELLED`); status `cancelled` sai de risco e fila (`ControlTower` filtra), fica na lista de Multas/AITs; botao "Cancelar auto" no formulario de edicao.
- B4: `maskPhone` `(**) *****-8885` e `maskCnh` `*******3847` em `/overview`, `/fines`, `/drivers` e no texto do alerta de CNH. Edicao: telefone/CNH com `*` ou ausentes preservam o gravado; as telas de motoristas mostram "atual: ..." e "em branco = manter". O envio do WhatsApp continua lendo o telefone inteiro no servidor.
- B5: `DEPLOY-PASSO-A-PASSO.md` (secao 9): trocar `dist` e reiniciar a API no MESMO passo; explica o 409 e o cabecalho.
- B6: sem `'B'` padrao (PG e `store` em memoria): categoria ausente = '' ("sem dado"; a coluna e NOT NULL).
- B7: FinesCrud usa `nicExposureCents` e `sneAmountToPayCents` do shared-domain (sem `* 2`, `* 0.6`, `* 0.4`).
- B8: edicao de multa com origem NOTIFICACAO abre em "notificacao"; mudar a data de notificacao recalcula o prazo no servidor (`nominationDeadlineFromNotification`), conferido no teste.

## Migration 015 (D-61)

`database/migrations/015_frotas_economia_so_inclusao.sql` e `.down.sql`: pre-checagens, `REVOKE UPDATE, DELETE ON frotas.audited_savings FROM frotas_app`, `audit_status` DEFAULT `'NAO_AUDITADA'`, pos-checagem (`has_table_privilege` UPDATE/DELETE = false, SELECT/INSERT = true, default, RLS/FORCE), sem DELETE e sem controle de transacao. Down devolve o GRANT e o default `'AUDITADA'`. Antes confirmado: o app so faz `INSERT ... ON CONFLICT DO NOTHING` e SELECT em `audited_savings` (teste estatico). NAO aplicada.

## Nao feito / decisoes e duvidas

1. Portao D-58 / modo demonstracao: nao implementado (fase TE).
2. "Revogar" termo: sem estado novo no schema; usado `expires_at = NOW()` (M4). Se a direcao quiser um estado `REVOKED` visivel, exige migration 016.
3. `dispatch-link`: a multa so recebe link com condutor JA gravado. A criacao da multa continua gravando em `nominated_driver_id` a sugestao da data da infracao (comportamento anterior, agora pela data certa) e o clique "confirmar" tambem usa a sugestao da data. Multas antigas sem condutor gravado precisam de "escolher/confirmar" antes do envio (antes o envio pegava a atribuicao de hoje).
4. Alem do pedido: `confirmDriverNominationPg` recusa multa PAID_*/CANCELLED (409), para o clique do gestor nao regredir status.
5. `status OPEN/UNMATCHED_PLATE` e a definicao de "aberta" (M1/M4): multa contestada sai do risco e nao aceita link.
6. Fora do escopo, so sinalizado: `efrotas-worker.ts` (legado, `vehicles` sem `frotas.`) atualiza `crlv_expires_at` sem origem; `scripts/seed-homolog-tenant-135.mjs` insere economia sem `audit_status` (apos a 015 nasceria `NAO_AUDITADA`); alerta SNE 7 dias continua (L367 antigo).
7. Telefone mascarado em edicao: nao ha como apagar o telefone pela tela (em branco = manter).
