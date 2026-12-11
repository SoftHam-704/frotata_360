# WAR GAME v5 — Adendo 01: auditoria do plano, "ajustar tudo agora" e dados de demonstração

> Complementa `war-game-v5-transportadora.md` (não o sobrescreve). Onde os dois divergirem, **vale este adendo**.
> Origem: (1) auditoria adversarial do revisor em 2026-12-11 — veredito **NÃO APTO** (3 críticos, 9 altos, 8 médios);
> (2) direção, 2026-12-11: "ainda estamos em fase de desenvolvimento, temos que ajustar tudo agora" e "no tenant de
> testes, insira muitos dados fictícios para o vídeo explicativo e as demonstrações".
> Nenhuma fase começa sem a reaprovação das decisões revisadas (§3).

## 1. Achados do revisor que mudam o plano

### Críticos (já em produção)
- **C1 — economia "auditada" sem auditoria.** O clique do gestor em "confirmar indicação" credita `NIC_AVOIDED_BY_NOMINATION` = 2× (`control-tower-pg.ts` L1180-1185), com CPF opcional (L1111) e reserva no primeiro motorista da empresa (L1092-1097). O aceite público credita 2× sem olhar o prazo de indicação (`public-zero-app-pg.ts` L219, L274).
- **C2 — condutor errado indicado e avisado.** `dispatch-link` usa o primeiro motorista quando a multa não tem condutor (L925-930), grava `nominated_driver_id` (L942-946) e envia WhatsApp real (L991-1016); na tela, a multa sem condutor aparece atribuída a `driversRes.rows[0]` (L291) e entra no ranking.
- **C3 — prazos e CRLV inventados já gravados.** A tela não envia o prazo (`FinesCrud.tsx` L337-345) e o servidor grava 48 h / 5 d e `sne_eligible = TRUE` (L825-830, L855); CRLV sem data vira +365 dias (L700-702, L1313) e `daysUntil(null)` = 365 (L60-61). `traffic_fines` não tem coluna de origem do prazo. O resgate SNE (≤ 7 dias) cai sempre dentro do prazo inventado de 5 dias: a economia SNE histórica pode estar inflada.

### Altos
- **A1** NIC só cabe com veículo de pessoa jurídica e infração de responsabilidade do condutor; hoje toda multa pendente entra no risco 2×.
- **A2** SNE ignora `sne_eligible` (valor e resgate).
- **A3** Pontos deduzidos do **valor** da multa (Leve = 4; art. 259 diz 3) e sem coluna de pontos/gravidade; limites do art. 261 dependem do prontuário inteiro.
- **A4** Redação antiga ("multiplica") no ar: WhatsApp (`control-tower-pg.ts` L1007), tela do motorista (`PublicDriverZeroAppView.tsx` L179), IRIS (`iris-phase-a.ts` L167) e docs (origem do 1×: `docs/04-compliance-regulatorio/plano_testes_validacao_contran_2026.md` CT-21).
- **A5** Valores inventados pela API: `serproAgreement 'SERPRO e-Frotas · SNE Ativo'` (L609), protocolo `SERPRO-IND-xxxx` (L359; `public-zero-app-pg.ts` L283), cartão CRLV montado (chassi `CONSULTA-SERPRO-E-FROTAS`, `Diesel S10`, RENAVAM zerado, L362-377), CPF zerado (L318), categoria `'B'` (L333), infração padrão `745-50` (L863), e-CNPJ 0 dias sem certificado (L280), saúde 100% sem dado (L482-487), `protectedNicPct` 100 com frota vazia.
- **A6** Webhook e-Frotas grava em arquivo JSON local (`FrotasStore`) no inquilino `tnt_softham_demo`, aceita sem HMAC se o cabeçalho faltar (`server.ts` L541), inventa valor (L605) e data (L602); `efrotas_webhook_inbox` não é usada.
- **A7** T0 como escrito não consegue listar empresas (RLS em `frotas.empresa`; lista no porteiro).
- **A8** WhatsApp sai por `dispatch-link`, `dispatch-batch`, `alerts/sweep` manual e `whatsapp/send-test`, sem depender de `ALERT_SCHEDULER_ENABLED`. Com prazo nulo, o motor de alertas para de avaliar a multa (omissão silenciosa).
- **A9** Link Zero-App vale 72 h fixas, sem relação com o prazo legal; aceite depois do prazo ainda credita.

### Médios / baixos
M1 prazo em data `YYYY-MM-DD` lido como meia-noite UTC (cai 21 h do dia anterior em SP); M2 `/drivers` devolve **CPF inteiro**, listas recalculam o overview inteiro, front recalcula KPIs; M3 prazo vencido aparece como "urgente 00:00"; M4 T3 e T4 dividem `App.tsx`; M5 T2 exige banco real que só existe em T5; M6 T1 aborta sem etapa de fontes; M7 dados de teste em produção sem limpeza (auditoria só aceita inclusão); M8 consumidores do 1× fora da lista (`compliance-contran-2026.test.mjs` L172-173, `forensic-reporting.ts` L112, `server.ts` L2042/L2363); B1 carregamento do Maps JS também é cobrado; B2 `PERIOD_CONFIG.factor` 0,36/3,45.

## 2. Fases revisadas (substituem as do v5 onde indicado)

| Fase | Mudança |
|---|---|
| **TF — Fontes jurídicas (nova, antes de T1)** | Opus + leitura da fonte primária (Planalto/CONTRAN), registrando artigo, redação vigente e data: art. 257 §§2º, 3º, 7º e 8º (cabimento e prazo de indicação; NIC 2×); norma do CONTRAN que regulamenta o §8º; art. 284 caput e §1º (20%/40%, SNE); art. 259 (pontos por gravidade); art. 261 (limites). Saída: tabela "regra → artigo → redação → data" no ledger. Aborto: redação ambígua → volta à direção. Orçamento: 80k tokens, 2 h. |
| **T0** | Método refeito: lista de IDs de empresa lida no **porteiro** (leitura, credencial da estação, sem gravar) + contagens por ID com `frotas_app` e `set_config('app.empresa_id')`; "zero por RLS" nos modos de falha; critério por contagem de linhas, não por nicho. Mede também: multas com prazo = criação + 48 h / + 5 d; CRLV = criação + 365 d; `audited_savings` por origem (gestor × aceite público) e por prazo padrão. |
| **TE — Empresa de teste/demonstração (nova, logo após T0)** | Executa D-59: empresa híbrida criada com o Hamilton (porteiro) + `onboard-tenant`, marcada como **demonstração** (D-58), com seed mínimo para verificação. O seed volumoso fica para T10. Precisa de "pode" próprio. |
| **T1** | Inclui: cabimento da NIC (D-56), elegibilidade SNE, prazos com origem (D-44 revisada), pontos (D-45 revisada), economia (D-52 revisada); consumidores do 1× da M8 e o teste contratual que fixa 1×. |
| **T2** | Inclui C2 (sem condutor = "sem condutor", envio bloqueado, nenhuma reserva em motorista), A5 (todos os valores inventados saem ou viram "sem dado"), A9 (link vale até o prazo legal; aceite fora do prazo não credita), M1 (data civil SP), M2 (CPF mascarado; listas sem recalcular o overview), M3 ("vencido" separado de "urgente"), A8 ("sem prazo" vira lista visível, nunca omissão), migration 014 (D-54) e revisão das economias antigas (D-55). **Webhook e-Frotas sai de T2** (D-57). Verificação no banco real usa a empresa de TE. |
| **T3 → T4 em série** | T3 é dona de `App.tsx` e `apiClient.ts`; T4 começa depois (M4). T4 inclui os textos da A4 (WhatsApp, tela do motorista, IRIS) e a varredura de texto passa a cobrir `apps/api`, `apps/web` e `docs`. |
| **T5** | Inclui revisão da economia histórica (D-55) e a troca da chave do cofre de produção (D-60). |
| **T10 — Dados de demonstração (nova, no fim)** | Seed volumoso na empresa de demonstração: frota (veículos, motoristas, multas em 12 meses em todos os estados, prazos perto de vencer, CRLV/CNH vencendo, economia acumulada) e garagem (estoque, vendas no ano, margens, pós-venda, notas fiscais). Nomes claramente fictícios; documentos com dígito válido; telefones e e-mails nulos ou não roteáveis; **nenhum envio externo** (D-58). Script versionado, idempotente, rodado só com "pode". Saída: conferência visual de todas as telas para gravação. |

Ordem: `TF → T0 → TE → T1 → T2 → T3 → T4 → T5 → T6 → T7 → (T8) → T10 → T9`.

## 3. Decisões revisadas e novas

| ID | Mudança | Recomendação |
|---|---|---|
| **D-44 (revisada)** | Opção nova (c): prazo obrigatório informado pelo gestor (o formulário já valida) **ou** calculado da data da notificação + prazo legal (TF), sempre com origem gravada; sem nenhum dos dois = "prazo desconhecido", em lista própria e visível (nunca fora dos alertas em silêncio) | **(c)** |
| **D-45 (revisada)** | (a) sem limites e com pontos de uma tabela de códigos com fonte (nunca do valor); (b) remover os pontos e mostrar por motorista nº de multas e custo | **(b)** — não temos a tabela de códigos nem o prontuário |
| **D-52 (revisada)** | (a) creditar NIC evitada **só** com aceite do próprio condutor (link com CPF) **dentro do prazo de fonte** e multa que admite indicação; o clique do gestor registra a indicação mas não credita; SNE só com `sne_eligible` e pagamento com desconto até o vencimento de fonte; (b) crédito só com protocolo no órgão autuador (quando houver integração SERPRO); (c) manter como está | **(a)** agora, **(b)** quando o SERPRO real existir |
| **D-53 (substituída por D-59)** | — | — |
| **D-54 (nova)** | Migration 014: origem do prazo de indicação, do prazo SNE e da validade do CRLV (`NOTIFICACAO` / `INFORMADO` / `LEGADO_PADRAO`); registros antigos com o padrão inventado marcados `LEGADO_PADRAO` e mostrados como "prazo a confirmar" | **(a)** |
| **D-55 (nova)** | Economias antigas que não passam no critério novo: (a) recalcular e marcar como "não auditada" (sem apagar, a trilha é só inclusão); (b) deixar como estão | **(a)** |
| **D-56 (nova)** | Cabimento da NIC: (a) campo "admite indicação" por multa, vindo da notificação ou informado; sem dado = fora do risco de NIC, com aviso; (b) inferir pelo código da infração com tabela de fonte | **(a)** |
| **D-57 (nova)** | Webhook e-Frotas: (a) HMAC obrigatório (sem cabeçalho = 401) e rota marcada "não integrada" até a fase SERPRO real, que grava em `efrotas_webhook_inbox`; (b) ligar já ao Postgres | **(a)** |
| **D-58 (nova)** | Trava de envio externo: (a) toda saída (WhatsApp, e-mail, SERPRO) passa por um só portão que confere `empresa.modo_demonstracao` e uma chave global `OUTBOUND_ENABLED`; demonstração nunca envia, só registra "envio simulado"; (b) depender só de `ALERT_SCHEDULER_ENABLED` | **(a)** |
| **D-59 (nova)** | Empresa de teste/demonstração: (a) **híbrida** (frota + garagem), marcada demonstração, criada com o Hamilton, usada na verificação (TE) e no vídeo (T10); (b) só frota | **(a)** |
| **D-60 (nova)** | Itens "para depois" trazidos para agora: troca da `VAULT_MASTER_KEY_HEX` de produção (antes do primeiro certificado); "Toxicológico" sai da tela (sem dado) — se for produto, vira cadastro próprio num war game à parte | **(a)** |

D-42, D-43 (acrescida da condição de cabimento via D-56), D-46, D-47, D-48 (acrescida da lista A5), D-49, D-50 (acrescido o custo de carregamento do Maps JS) e D-51 seguem aprovadas.

## 4. Riscos novos

| Código | Descrição | Impacto | Quem decide |
|---|---|---|---|
| R-112 | Indicar e avisar o condutor errado (reserva em motorista) | Crítico (jurídico) | Direção (C2) |
| R-113 | Economia histórica inflada exibida como "auditada" | Crítico (dinheiro) | Direção (D-55) |
| R-114 | CPF completo exposto na lista de motoristas (LGPD) | Alto | Executor (T2) |
| R-115 | Dado de demonstração com telefone real recebe mensagem | Alto | Direção (D-58) |
| R-116 | Dados de demonstração misturados a dados de cliente | Médio | Direção (D-59) |
| R-117 | Webhook aceito sem assinatura grava dado falso | Alto | Direção (D-57) |
| R-118 | Prazo nulo some dos alertas em silêncio | Alto | Executor (T2) |

R-95 passa a cobrir todos os caminhos de envio da A8.

## 5. Gate

Reaprovar D-44, D-45 e D-52 revisadas e aprovar D-54 a D-60. Depois disso, o revisor não precisa auditar de novo o plano inteiro: confere só este adendo contra os seus achados (rodada curta).

## 6. Conferência curta do revisor (2026-12-11): APTO COM AJUSTES

Nenhum achado volta a ser crítico. Os ajustes abaixo passam a fazer parte das fases e decisões indicadas. **TE e T10 só rodam com os ajustes 1 a 4 feitos.**

| # | Ajuste | Onde entra |
|---|---|---|
| 1 | O portão de envio (D-58) é o **primeiro passo de TE**, antes de qualquer seed, com teste provando que a empresa de demonstração não envia nada pelos 4 caminhos de hoje: `dispatch-link`, `dispatch-batch`, `alerts/sweep`, `whatsapp/send-test` | TE, D-58 |
| 2 | O T10 não tem limpeza pela aplicação (`audit_events` é WORM com FK sem ON DELETE; `fiscal_documents`, `fiscal_document_xml` e `renave_stock_price_history` sem DELETE para `frotas_app`). Por isso: (a) o script aborta se a empresa-alvo não tiver `modo_demonstracao = true` lido no banco e confere o CNPJ esperado antes de gravar; (b) fica escrito que só uma purga por owner limpa esses dados, como decisão própria se um dia for preciso; (c) o seed roda primeiro num banco descartável | T10, TE |
| 3 | Seed com Pgpool e RLS: lotes em transação curta, `set_config(..., true)`, sem savepoint (ou com `rollbackToSavepointInTenant`), toda consulta com `/*NO LOAD BALANCE*/`, pool de 1 a 2 conexões, teto de linhas por lote, fora do horário de uso | T10 |
| 4 | Documentos fictícios: a empresa de demonstração usa um **CNPJ controlado pela SoftHam** (filial ou raiz própria), porque `frotas.empresa.cnpj` é único global; CPF, placa, RENAVAM e chassi aparecem **mascarados** na empresa em modo demonstração (M2 estendida); a lista de documentos usados fica no ledger | TE, T10, T2 |
| 5 | O formulário de multa **não** valida o prazo hoje: `createEmptyFineDraft` vem preenchido (`nicDeadline '2026-12-18'`, `sneEligible true`, `originalValue '195.23'`, `ctbCode 'Art. 218, II'`, data fixa) e há fallback `'745-50'` (`FinesCrud.tsx` L91-99, L325, L341). Rascunho vazio, sem fallback; `daysUntil(null) = 365` corrigido nominalmente | T2 (lista A5), D-44 |
| 6 | A migration 014 marca também `sne_eligible` de legado como desconhecido (nulo ou origem `LEGADO_PADRAO`), para o filtro do D-52(a) não aceitar o TRUE fixo antigo | T2, D-54 |
| 7 | Webhook e-Frotas até a fase SERPRO: responde **501** e não grava nada. `tnt_softham_demo` (legado em memória) e a nova empresa de demonstração são coisas distintas | D-57 |
| 8 | A "economia acumulada" do T10 é gerada pelo fluxo do D-52(a) em modo simulado, nunca inserida direto; telas e relatórios forenses da empresa de demonstração levam o selo "demonstração" | T10, D-52 |
| 9 | `modo_demonstracao` só é alterável pelo owner (porteiro), nunca pelo ADMIN da empresa; banner permanente quando ligado; `OUTBOUND_ENABLED` com padrão explícito em produção, documentado | D-58, TE |
| 10 | Tabela do ledger §6 com o status das três decisões revisadas | ledger |

Cobertura que faltava: **M7** (limpeza) fica resolvida pelo ajuste 2; **B2** (`PERIOD_CONFIG.factor` 0,36/3,45) entra em **T2**, junto com o período real (D-47).
