# H2-fix2 - I-A, I-B e link público (relatório do executor)

Estado: implementado, SEM commit, SEM deploy, SEM migration, sem produção. Base: HEAD ada3a8a, suíte 542/542.

## Critérios (pelo código de saída)

| Critério | Resultado |
|---|---|
| Testes novos antes da correção | vermelhos: 12 de 12 |
| `npm run test` | exit 0; 554 pass / 0 fail (+12 em 2 arquivos `fase56-h2fix2-*`) |
| tsc API `--noEmit` (`node node_modules/typescript/bin/tsc`) | exit 0 |
| tsc web `--noEmit` | exit 0 |
| `rm -rf apps/web/dist && npm run build:web` | exit 0 (só o aviso de chunk > 500 kB) |

Baseline: `H2fix2-baseline-status.txt`. Recados, `frota360.conf.txt` e `logotipo/` não foram tocados.

## O que foi feito

- **I-A** `POST /renave-dealer/people/lookup` relê papel e situação no banco (`freshRead`), 403 "Seu acesso mudou. Entre de novo."; falha na releitura responde 500 sem consultar. Limite de 20 consultas por minuto por usuário, 429 com mensagem em português, em `apps/api/src/infra/rate-limit.ts`. Em memória do processo: vale para um único processo PM2; reiniciar zera; com cluster ou segunda instância cada uma conta à parte. Tentativa recusada não conta. Nada gravado em log nem na trilha. Na tela, consulta que falha avisa "Nada foi gravado. ..." e não chega ao upsert.
- **I-B** `ORGAO-AAAA-NNNNNNN` (com UF opcional, 7 dígitos) sai do texto antes da regra dos 11 dígitos; o DV de CPF/CNPJ continua conferido no texto original. Mensagem 422 nova.
- **Link público (decisão da direção, opção a)** `POST /public/m/:token/decide` recusa só CPF/CNPJ de DV válido (com ou sem pontuação, inclusive CNPJ alfanumérico), com mensagem própria que fala só de CPF/CNPJ.
- **Cosméticos** aviso do balcão sem "pessoa física"; `maxLength={500}` e dica no motivo da revogação.

## M-A (publicação)

**Tela e API do bloco A sobem e voltam juntas.** Tela nova com API anterior ao H2-fix recebe 404 na consulta e nenhum cadastro de pessoa é salvo (falha fechada).

## Testes existentes alterados

- `fase54-h2-dados-pessoais` e `fase55-h2fix-motivo`: asserção atualizada para o texto novo da mensagem (no link público, para a mensagem de CPF/CNPJ).
- `fase55-h2fix-pessoas`: o pool simulado passou a responder a releitura do papel. Nenhuma asserção saiu.

## Decisões em lacunas de spec

1. Formato de auto exige exatamente 7 dígitos no número e aceita minúsculas.
2. No link público os formatos de auto saem do texto também antes do DV ("números de auto passam"). Nas demais rotas o DV olha o texto original, como pedido.
3. O limite é por empresa e usuário, só na consulta.

## Riscos

- **O limite por minuto retarda, não impede, a descoberta do CPF.** As cerca de 8.300 candidatas da auditoria levam cerca de 7 h a 20/min (metade em média), dentro da validade de 8 h do token. Um teto diário (a auditoria sugeriu 200) fecharia; não implementado, precisa de decisão.
- A busca da tela consulta ao completar 11 dígitos e de novo aos 14 (CNPJ): conta duas vezes no limite.
- Nas rotas do gestor, cerca de 1 a 2 em cada 100 números de auto ainda podem ser recusados, quando ano + número fecham por acaso um DV de CPF/CNPJ.
- No link público, telefone, RENAVAM ou protocolo que por acaso fecham o DV são recusados (ex.: o RENAVAM `01234567890` do exemplo da auditoria é um CPF de DV válido).
- No link público, CPF com DV errado (digitado errado) passa a ser aceito e vai para a trilha.
- Pool simulado, não exercitado contra Pgpool real; tela sem teste de navegador (teste estático e build).
- Falta revisão adversarial deste lote.

- Teto diario acrescentado pelo orquestrador: 200 consultas por usuario a cada 24 h (429), alem das 20 por minuto. Suite 555/555, tsc 0/0.
