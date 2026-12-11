# Fase T5 - correcoes da reauditoria (achados I1..I6 e C1..C4)

Status: implementada, sem commit, sem migration nova, sem banco real, sem servidor, sem `.env`.

## Resultado

- `npm run test`: codigo de saida 0, tests 468, pass 468, fail 0 (base 446; +22 do `fase52`).
- `tsc -p apps/api/tsconfig.json --noEmit`: exit 0, 0 erros. `tsc -p apps/web/tsconfig.json --noEmit`: exit 0, 0 erros.
- Teste novo: `tests/integration/fase52-t5-reauditoria.test.mjs` (22 testes, registrado no `package.json`). Pool falso no estilo do fase51: filtra termos por SQL (condutor, PENDING, validade), devolve 0 linhas afetadas sob demanda e so exclui multa cancelada se o SQL declarar isso.

## Itens

| Item | O que virou | Onde |
|---|---|---|
| I1 | `paidAtIso` informado e anterior ao servidor em mais de 10 min: `paid_at` = informado, elegibilidade avaliada com ele, mas a economia nasce `NAO_AUDITADA` com `audit_status_reason` ("... data de pagamento informada pelo gestor ..."). Sem `paidAtIso` (ou dentro dos 10 min) segue `AUDITADA` pelo instante do servidor. WORM `FINE_SETTLED` guarda `paidAtIso`, `registeredAtIso`, `paidAtInformedByManager` e `auditStatus`. Retorno ganhou `savingAuditStatus`. Confirmado por teste: `NAO_AUDITADA` fica fora de `totalAuditedEconomy` e de `blocos.economia.totalCents`. | `fleet-operations-pg.ts` (`settleFinePg`) |
| I2 | Aceite/contestacao publicos: `SELECT ... FOR NO KEY UPDATE OF t, f`; UPDATE do termo com `AND decision='PENDING' AND expires_at > NOW()`; 0 linhas no UPDATE do termo ou da multa = `PublicZeroAppError NOT_AVAILABLE` (a excecao desfaz a transacao: sem economia, sem WORM, sem COMMIT). | `public-zero-app-pg.ts` |
| I3 | `updateFinePg`: data da infracao mudou + corpo sem `driverId` + multa OPEN + sem termo ACCEPTED = recalcula o condutor com `DRIVER_AT_INFRACTION_SQL` (pode virar null) e recolhe (`expires_at = NOW()`) os PENDING da multa. Com `driverId` no corpo vale o escolhido. | `control-tower-pg.ts` |
| I4 | `confirmDriverNominationPg`: busca `fine_id=$1 AND driver_id=$2 AND decision='PENDING' AND expires_at > NOW()`; sem termo = `FineFlowBlockedError SEM_LINK_VALIDO` (409, "nao ha link valido para o condutor atual; reenvie ...") antes de gravar qualquer coisa. O ramo que criava termo ACCEPTED do nada foi removido. `cpf_last4_verified` = TRUE so se `cpfLast4` informado (e conferido; divergencia ja lancava erro). | `control-tower-pg.ts` |
| I5 | `querySavings` faz JOIN e exclui `f.status <> 'CANCELLED'`; mais filtro em JS na Torre (`savingsRows`) e em `buildPeriodReport` (defesa independente do SQL). Nenhuma linha alterada/apagada. | `control-tower-pg.ts`, `control-tower-domain.ts` |
| I6 | UPDATE da edicao: `driver_id_pending = CASE WHEN $25 IS NULL THEN driver_id_pending ELSE $25 IN ('OPEN','UNMATCHED_PLATE') END`. As outras transicoes que nao baixavam o pendente agora baixam: contestar (gestor e link publico) e liquidar. Motor de alertas usa `isOpenNicRiskStatus(status)` (bloco "sem prazo/a confirmar" e alerta NIC 72h) e a consulta passou a trazer `UNMATCHED_PLATE`. | `control-tower-pg.ts`, `public-zero-app-pg.ts`, `fleet-operations-pg.ts`, `alert-engine-pg.ts` |
| C1 | `hasAppVersionHeader` (exportada; `hasFineContractV2` a reutiliza) e portao 409 `APP_DESATUALIZADO` em `PUT /drivers/:id` e `PUT /vehicles/:id`. | `server.ts` |
| C2 | Novo motivo `LINK_EXPIRADO` + mensagem propria. "Substituido" = existe termo PENDING mais novo da multa (ou o condutor mudou); "prazo encerrado" = prazo da multa vencido; "link expirado" = so a validade do link passou. Mesma distincao no aceite (`NOT_AVAILABLE` substituido; `EXPIRED` com mensagem de prazo ou de link expirado). Tipo do front atualizado. | `public-zero-app-pg.ts`, `apiClient.ts` |
| C3 | `isSerproSimulatorAllowed(NODE_ENV)`: so `development` ou `test`; ausente/outro valor = 404. | `server.ts` |
| C4 | `apps/web/build-id.ts` (`resolveBuildId`): hash curto; `git status --porcelain --untracked-files=no` nao vazio = sufixo `-dirty`; sem git = `build-AAAAMMDDTHHMMSSZ` (nunca `sem-git`). `vite.config.ts` usa a funcao. | `apps/web/build-id.ts`, `apps/web/vite.config.ts` |

## Asserts/fixtures de testes antigos alterados (nenhum enfraquecido)

- `fase51` M2: `assert.equal(/driver_id_pending\s*=/.test(q), false)` trocado por assert que o `CASE ... IS NULL THEN driver_id_pending` preserva o valor e `params[24] === null`. Motivo: I6 manda o UPDATE conter `driver_id_pending` acompanhando o status; o intento (sem status, nada muda) continua testado.
- `fase51` A2 (estatico do simulador): regex `NODE_ENV === 'production'` trocada por `!isSerproSimulatorAllowed(process.env.NODE_ENV)` (C3, allowlist e mais restritiva).
- `fase51` A1 (confirmar indicacao) e `fase47` C1: fixture ganhou termo PENDING valido (`terms`), exigencia nova do I4.
- `fase51` M4 ("substituido"): fixture ganhou termo PENDING mais novo; antes a regra era proxy (expires_at vencido + prazo vivo), agora e "existe termo mais novo" (C2). O caso "expirou sem substituto" ganhou teste proprio no fase52.
- `fase10` (fluxo publico): o pool falso devolve `rowCount: 1` nos UPDATEs (I2 confere linhas afetadas, como o pg real faz).
- `fase50`: asserts `git rev-parse` e `sem-git` apontam para `build-id.ts` (`-dirty`) e `resolveBuildId` no vite (C4).

## Decisoes em lacunas / desvios

1. Ordem "teste primeiro": os testes foram escritos antes da correcao, mas eu nao rodei cada um em vermelho isoladamente antes de corrigir (so a suite completa depois). Sem evidencia de falha previa por item.
2. I3: o recolhimento dos links so ocorre quando o condutor e recalculado pela data (nao quando o corpo traz `driverId`); dentro do M4 o termo de outro condutor ja e recusado no aceite.
3. I4: o condutor usado na busca do termo e o resolvido pela confirmacao (`nominated_driver_id` atual; se nulo, a sugestao da data da infracao, como antes). Com `nominated_driver_id` nulo nao existe link emitido (o dispatch recusa), entao na pratica a confirmacao exige antes escolher o condutor e enviar o link.
4. I1: o motivo grava o texto "DATA_DE_PAGAMENTO_RETROATIVA: data de pagamento informada pelo gestor, anterior ao registro no servidor em mais de 10 minutos". Se a data retroativa nao for elegivel (prazo vencido na data informada), nao ha economia nem linha, como antes.
5. I5: a exclusao vale para economias `NAO_AUDITADA` tambem (contagem "nao auditadas" some para multa cancelada).
6. I6: incluir `UNMATCHED_PLATE` na consulta do motor tambem passa a gerar o alerta SNE 7 dias dessas multas (efeito colateral pequeno).
7. C4: arquivos nao rastreados (ex.: `RECADO-*.md`, `frota360.conf.txt`) NAO marcam `-dirty` (`--untracked-files=no`); se a direcao quiser contar arquivo novo nao adicionado, e trocar o comando.
8. C2: o aceite so consulta "termo mais novo" quando o link ja expirou; no preview a consulta roda para todo termo PENDING.

## Nao verificado

- Nada contra banco real: `FOR NO KEY UPDATE`, JOIN de `querySavings` e `rowCount` do pg real so foram verificados por texto/pool falso. A corrida real (duas transacoes) nao foi exercitada.
- `vite build` nao foi executado (so tsc e testes); `vite.config.ts` importa `./build-id` (resolvido pelo bundler do Vite).
- `scripts/seed-homolog-tenant-135.mjs` (insere economia sem `audit_status`) segue como sinalizado no T5 anterior.
