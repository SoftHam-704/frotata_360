# H2-fix - correções da auditoria da H2 (relatório do executor)

Estado: implementado, SEM commit, SEM deploy, SEM migration, sem produção. Base: HEAD 0f216c2, suíte 529/529.

## Critérios (pelo código de saída)

| Critério | Resultado |
|---|---|
| Testes novos antes da correção | vermelhos: 12 falhas, 1 passa (guarda de não regressão do detector com CPF/CNPJ reais) |
| `npm run test` | exit 0; 542 pass / 0 fail (+13 em 3 arquivos `fase55-h2fix-*`) |
| tsc API `--noEmit` | exit 0 |
| tsc web `--noEmit` | exit 0 |
| `rm -rf apps/web/dist && npm run build:web` | exit 0 |

Baseline do `git status`: `H2fix-baseline-status.txt`. Recados, `frota360.conf.txt` e `logotipo/` seguem não rastreados e não foram tocados.

## O que foi feito

- **I-1** Correção de direção e revogação de regra do Fiscal passam por `checkReason` (mensagens de tamanho anteriores mantidas; o `fase41` exige o texto). Outras rotas com motivo livre que iam para a trilha sem conferência, também corrigidas: `POST /fines/:id/contest`, `POST /fines/:id/cancel` e a contestação pelo link público (`POST /public/m/:token/decide`). Nessas três só entrou a recusa de documento (422), sem mudar mínimo nem teto. Vinculado, preço anunciado e venda abaixo do custo já conferiam.
- **I-2** `POST /renave-dealer/people/lookup` `{documento}` na tabela de papéis (todos), só número inteiro, devolve `id, fullName, personType, document` mascarado; PG sob `withTenantContext` e memória. A tela usa a consulta na busca por documento e antes de salvar: documento de outra ficha não é gravado, avisa e abre a ficha (PF no balcão: só avisa). Sem 409 no servidor (D-71r).
- **I-3 (opção a, decidida pela direção)** O bloco do Fiscal chama `recheckUserAccess` em toda gravação e em todo GET de gerente/dono; 403 "Seu acesso mudou. Entre de novo."; erro na releitura derruba a requisição.
- **M-1** Rota do Fiscal fora da tabela: 404 antes do despachante.
- **M-2** Documento de 11 dígitos é mascarado qualquer que seja o tipo. A tela abre a ficha quando o documento da lista vem mascarado.
- **M-3** Traço solto entre espaços não junta números; CPF/CNPJ de DV válido é recusado com qualquer separação (por trechos de grupos vizinhos).
- M-4, M-5: só registro, não implementados.

## Decisões em lacunas de spec

1. Consulta por **POST** com corpo, não GET: em query string o CPF ficaria em log de acesso do proxy e histórico. Não grava nada (nem WORM), não exige o marcador de contrato (não é gravação) e não relê papel (devolve o mesmo que a lista já mostra).
2. GET do balcão no Fiscal fica fora da releitura: sai sempre mascarado. Consequência: OPERATOR inativado ainda lê o Fiscal mascarado (nomes, CNPJ) até o token vencer, como nas listas da garagem. Os GET de regras também releem para gerente/dono (mais simples e fechado por padrão).
3. Em edição, a consulta também impede trocar o documento para o de outra pessoa (o upsert sobrescreveria).
4. A regra "11 dígitos ignorando pontuação" deixa de juntar números separados por traço com espaços. "123.456.789 - 00" (DV inválido) passa a ser aceito; com DV válido segue recusado.

## Riscos

- O detector segue recusando telefone de 11 dígitos no motivo, agora também nas rotas de multa e no link público do condutor.
- "85.000 80.000 75.500" (sem traço) ou separado por "/" continua recusado. CNPJ alfanumérico escrito com espaços não é detectado (como antes).
- Motivos já gravados com documento (trilha e `revocation_reason`) continuam lá; contar na H0-bis.
- Releitura do Fiscal em transação própria (mesmo desvio M-4), +1 conexão por requisição.
- Pool simulado: não exercitado contra Pgpool real (o pool real já fixa no primário).
- Tela sem teste de navegador nem captura (só teste estático e build).
- Falta revisão adversarial deste lote.
