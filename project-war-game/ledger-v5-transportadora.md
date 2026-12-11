# ledger v5 — Transportadora / Frota

> Bloqueios, indefinições e decisões humanas do `war-games/war-game-v5-transportadora.md`.
> Nada aqui vira código sem a direção responder. Formato de aprovação:
> `Aprovo D-XX conforme recomendação (a). Registre no ledger. Não implemente ainda.`

## 1. Bloqueios e indefinições (`B-V5-*`)

| ID | O que falta | Por que importa | Fase | Suposição temporária | Risco de assumir errado | Pergunta ao humano |
|---|---|---|---|---|---|---|
| B-V5-01 | Especialista de multas de trânsito no corpus (`especialistas/frota_360` não existe mais) | Toda regra jurídica que vira cálculo precisa de fonte | T1 | Fonte primária (Planalto/CONTRAN) registrada aqui, artigo + redação + data | Regra revogada vira código | Existe outro lugar no corpus com o ofício de multas, ou seguimos com fonte primária por regra? |
| B-V5-02 | Empresa de frota com dados em produção para verificar | Sem ela, a Torre só é testada em memória | T0, T5 | Servidor em memória + seed até T5 | Publicar com consulta SQL nunca exercitada | Ver D-53 |
| B-V5-03 | Armadilha: redação antiga do art. 257 §8º ("multa × nº de infrações iguais em 12 meses") ainda aparece em Res. CONTRAN 151 e pareceres | Executor pode "corrigir" o 2× | T1 | **Vigente: 2× a multa originária** (Planalto, CTB compilado, consulta 2026-12-11) | NIC errado em dinheiro | — (fato registrado; teste fixa) |
| B-V5-04 | O e-Frotas/SERPRO entrega a data limite de indicação e de SNE em todo evento? | Sem data, o prazo não pode ser calculado | T2 | Sem data = "prazo desconhecido" | Esconder prazo real ou inventar prazo | Confirmar com a documentação/contrato SERPRO quando houver acesso |
| B-V5-05 | Desconto SNE de 40%: vale para todas as infrações e situações? (conferir CTB art. 284 e normas do SNE na fonte) | O valor "com SNE" aparece em reais | T1 | 40% como hoje, com fonte a conferir | Valor errado na tela | Conferir na fonte antes de T1 fechar |
| B-V5-06 | Qualidade do endereço do AIT para geocodificar | Pin no lugar errado | T6 | Sem coordenada = sem pin | Pin errado vira "prova" | Decidir após medir em T6 |
| B-V5-07 | Prazo legal de indicação do condutor (art. 257 §7º, redação vigente) | Só como validação; o prazo usado vem da notificação | T1 | 30 dias (a conferir) | Validar errado | Conferir na fonte |
| B-V5-08 | Dois `001_*.sql` (`001_tenant_core.sql` legado e `001_frotas_schema_unico_rls.sql`) | Executor pode ler a errada | T0 | Vigente = schema `frotas` (RLS+FORCE) | Coluna inexistente | — (anotar em T0) |
| B-V5-09 | Pilar "Toxicológico" não tem dado nenhum | Pilar no protótipo e na Torre | T3 | Sai até existir dado | Inventar | Entra no produto? Se sim, vira cadastro próprio |

## 2. Evidências do diagnóstico (2026-12-11, batedor; arquivo:linha)

- Literais na Torre real `apps/web/src/components/ControlTower.tsx`: deltas L.70-72; multiplicador do gráfico por período L.662; pilares L.413-416; `meta CONTRAN ≥ 80` L.684; `99,1% regular` L.1297; `342 veículos` L.1325; CNH 25/18 L.1514-1516.
- Regras na API `apps/api/src/infra/control-tower-pg.ts`: NIC 2× L.296-297; prazo de indicação padrão 48 h L.301 e L.830; SNE padrão 5 dias L.827; `filial` fallback `'Matriz / SP'` (mapeamento L.320-345); saúde 40/35/25 L.488; pontos CNH ≥20/≥10 L.547; NIC evitada 2× L.1180-1185.
- Webhook e-Frotas `apps/api/src/server.ts`: SNE padrão 5 dias L.590; indicação padrão 7 dias L.591.
- Domínio `packages/shared-domain/src/roi-engine.ts`: NIC 1× L.82-85; desconto SNE 40% L.68; crítico SNE ≤ 7 dias L.72-80.
- `apps/api/src/infra/zero-app-nic.ts`: NIC 1× L.309-314; **nenhum import no app** (só `tests/integration/fase3-differentiators.test.mjs`).
- `apps/api/src/infra/public-zero-app-pg.ts`: NIC evitada 2× L.274.
- Protótipo: NIC 2× a 5× por AIT (`design-system/src/data/fleetData.ts` L.145-362); saúde `min(99, 86 + 2n)`.
- `FinesCrud` (protótipo e app): "urgente" `nicDaysLeft ≤ 3` com subtítulo "≤ 72 h"; data de referência fixa `2026-12-09`.
- Simulador "Fluxo Zero-App (390px)" `apps/web/src/components/DriverZeroApp.tsx` (800 linhas, no menu de produção); fluxo real `PublicDriverZeroAppView.tsx` em `/m/:token`.
- Mapa: inexistente no app; multas sem lat/lng; Maps JS ativada e restrita a `frotas360.softham.com.br`; Places/Geocoding não ativadas (console Google, 2026-12-11).

## 3. Decisões humanas (`D-42` a `D-53`)

| ID | Decisão | Opções | Recomendação | Status |
|---|---|---|---|---|
| D-42 | Base do bloco 1 | (a) partir da Torre real (mesma linhagem do protótipo, já ligada à API) e trazer do protótipo só o que agregar; (b) substituir pela do Google como na garagem | **(a)** — o desenho já é o aprovado; trocar arrisca regressão sem ganho | **aprovada (a)** — direção, 2026-12-11 |
| D-43 | Regra única do NIC | (a) 2× a multa originária (CTB 257 §8º vigente) numa função do domínio, usada por API, Zero-App e ROI; remover o `zero-app-nic.ts` morto; (b) manter como está (1× no domínio, 2× na API) | **(a)** | **aprovada (a)** — direção, 2026-12-11 |
| D-44 | Prazos de indicação e SNE | (a) nunca valor padrão: prazo só da notificação (e-Frotas/SERPRO) ou informado com origem; sem prazo = "prazo desconhecido", fora das faixas 12/24/72 h e dos alertas; (b) manter 48 h / 5 d / 7 d como padrão | **(a)** — prazo inventado gera urgência e alerta falsos | **revisada no adendo 01 — reaprovar** |
| D-45 | Pontos de CNH | (a) mostrar como "pontos das multas desta frota nos últimos 12 meses", sem chamar de prontuário, sem faixa de cor própria (só os limites legais do art. 261, se conferidos na fonte); (b) remover o card; (c) manter 20/10 | **(a)** | **revisada no adendo 01 — reaprovar** |
| D-46 | Índice de saúde da frota | (a) mostrar os componentes reais (CRLV em dia, CNH em dia, indicações no prazo), cada um com numerador/denominador, sem número único nem meta; (b) manter o índice 40/35/25 declarado no "?" | **(a)** — mesma doutrina da garagem: sem score nem meta inventada | **aprovada (a)** — direção, 2026-12-11 |
| D-47 | Período 30d/90d/ano | (a) o servidor calcula KPIs, ranking e série para o período real; (b) manter só rótulo | **(a)** | **aprovada (a)** — direção, 2026-12-11 |
| D-48 | Números fixos da Torre | (a) todos passam a vir da API ou saem (incl. "Toxicológico" até existir dado); (b) manter os que "parecem razoáveis" | **(a)** | **aprovada (a)** — direção, 2026-12-11 |
| D-49 | Simulador "Fluxo Zero-App (390px)" | (a) só em desenvolvimento; produção usa o fluxo real `/m/:token`; (b) manter rotulado como demonstração | **(a)** | **aprovada (a)** — direção, 2026-12-11 |
| D-50 | Mapa (bloco 2): geocodificação | (a) no servidor, uma vez por AIT, guardando lat/lng (migration 014), chave de servidor restrita por IP e cota diária; nome "Local da autuação" (não "Prova GPS"); (b) no navegador a cada abertura | **(a)** — custo previsível e sem promessa jurídica | **aprovada (a)** — direção, 2026-12-11 |
| D-51 | Bloco 3 (CT-e/MDF-e) | (a) condicional a `CRED-F02/F03`, com war game próprio (adendo), só homologação; (b) incluir já no v5 | **(a)** | **aprovada (a)** — direção, 2026-12-11 |
| D-52 | Economia auditada | (a) manter o critério atual (SNE só `PAID_SNE` nos 7 dias finais; NIC evitada na indicação = 2× original) e mostrar fonte/fórmula; não creditar indicação como SNE; (b) critério do protótipo (credita toda indicação como SNE) | **(a)** | **revisada no adendo 01 — reaprovar** |
| D-53 | Empresa de homologação de frota | (a) criar uma empresa de teste de frota (porteiro pelo Hamilton + `onboard-tenant`) e semear dados fictícios, só para verificação; (b) verificar só em memória; (c) usar a 135 como HÍBRIDO | **(a)** — (c) mistura garagem em produção | **revisada no adendo 01 — reaprovar** |

## 4. Herdados de versões anteriores (continuam abertos)

- `D-37` — papéis próprios de banco e troca da senha do `webadmin` (`MASTER_DB_USER` em produção ainda é `webadmin`).
- `CRED-F02/F03` — certificado A1 de teste e CNPJ de homologação com IE (bloqueiam T8).
- `VAULT_MASTER_KEY_HEX` de produção igual ao da estação (trocar antes do primeiro certificado em produção).

## 5. Log de versões

| Versão | Data | O que mudou | Motivo |
|---|---|---|---|
| v5 | 2026-12-11 | Plano inicial: T0–T9, R-92 a R-111, D-42 a D-53 | Pedido da direção: "vamos para a transportadora" |
| v5 | 2026-12-11 | D-42 a D-53 aprovadas conforme (a): "Aprovo D-42 a D-53 conforme recomendação (a)". D-53 ainda depende da ação do Hamilton no porteiro | Gate humano |

## 6. Adendo 01 (2026-12-11): auditoria NÃO APTO + "ajustar tudo agora" + dados de demonstração

Ver `war-games/war-game-v5-addendum-01-auditoria-e-demonstracao.md`. Decisões revisadas: D-44 (recomendação (c)), D-45 (recomendação (b)), D-52 (opções novas), D-53 substituída por D-59. Novas: D-54 a D-60 (pendentes). Riscos novos R-112 a R-118. Fases novas TF (fontes jurídicas), TE (empresa de teste/demonstração) e T10 (dados de demonstração); T3 e T4 em série; webhook e-Frotas fora de T2.

| ID | Decisão | Status |
|---|---|---|
| D-44 (revisada) | Prazo informado ou calculado da notificação, com origem; senão "prazo desconhecido" | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-45 (revisada) | Sem pontos; por motorista, nº de multas e custo | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-52 (revisada) | NIC evitada só com aceite do condutor no prazo; SNE só elegível e paga até o vencimento | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-54 | Origem de prazos e CRLV (migration 014) e legado marcado | **aprovada** — direção, 2026-12-11 ("aprovo D-54 e D-55") |
| D-55 | Economias antigas recalculadas e marcadas "não auditada" | **aprovada** — direção, 2026-12-11 ("aprovo D-54 e D-55") |
| D-56 | Campo "admite indicação" por multa | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-57 | Webhook e-Frotas com HMAC obrigatório e marcado não integrado | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-58 | Portão único de envio externo + modo demonstração | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-59 | Empresa de teste/demonstração híbrida | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |
| D-60 | Trocar a chave do cofre de produção; Toxicológico sai | **aprovada** — direção, 2026-12-11 ("Aprovo D-44, D-45 e D-52 revisadas e D-56 a D-60") |

Conferência curta do revisor (2026-12-11): **APTO COM AJUSTES**, 10 ajustes integrados no adendo §6. TE e T10 só rodam com os ajustes 1 a 4.

## 7. TF — Fontes jurídicas (2026-12-11)

Ver `specs/TF-fontes-juridicas.md` (Planalto e gov.br). Resumo: NIC = 2× a multa originária, que é mantida (exposição total 3×); indicação em 30 dias corridos da notificação (data impressa na NA); SNE 40% exige adesão antes da NA, renúncia a defesa e pagamento até o vencimento; pontos 7/5/4/3; art. 230 V é do proprietário (não cabe indicação). Divergências no código: roi-engine L84 usa 1×; prazos padrão 48 h e 7 d contados do cadastro; leve = 4 pontos (lei: 3). Sem fonte primária, para o jurídico confirmar: tabela proprietário × condutor (Res. 985/2022), data de vigência do §8, contagem dos 30 dias com o SNE.

## 8. Migration 014 aplicada (2026-12-11)

Aplicada no `renave` com o "pode aplicar" da direção. Verificado com `frotas_app`: empresa 135 com 1 prazo de indicação e 4 prazos SNE `LEGADO_PADRAO`, `sne_eligible` legado nulo (valor antigo em `sne_eligible_legacy`), 1 economia `NAO_AUDITADA`; FORCE nas 3 tabelas; outra empresa vê 0 multas. Pendentes: 0. Código que depende da 014 (commit `351c377`) ainda não publicado (vai no T5).

## 9. T5 — auditoria do revisor (2026-12-11): NÃO APTO como está

Achados altos A1 (condutor pela atribuição de hoje, não da data da infração), A2 (simulador SERPRO grava WORM em produção), A3 (janela 014 + código antigo), A4 (backfill marcou como INFORMADO valores da tela antiga), A5 (aba antiga contra API nova); médios M1–M7; baixos B1–B8. Contagens de leitura em produção (todas as empresas, credencial administrativa): A2 = 0 multas simuladas e 0 registros de inbox; A3 = 0 economias, 0 multas, 0 veículos gravados após a 014 (aplicada 2026-12-11 13:25 UTC); 0 `sne_eligible` TRUE sem origem; A4 = 0 prazos à meia-noite UTC marcados INFORMADO, 0 CRLV em 2027-10-31/12-31, 0 CNH em 2028-06-30. Nenhum dado de produção a reclassificar; correções são de código.

| ID | Decisão | Status |
|---|---|---|
| D-61 | Migration 015: `frotas_app` perde UPDATE e DELETE em `audited_savings` (só inclusão de fato); `audit_status` passa a ter padrão `NAO_AUDITADA` e só o código grava `AUDITADA` explicitamente | **aprovada** — direção, 2026-12-11 ("aprovo D-61") |

D-59 revista pela direção (2026-12-11): **o CNPJ da SoftHam não será usado na empresa de demonstração** ("não quero meu CNPJ na demonstração"). O ajuste 4 do adendo §6 (CNPJ controlado pela SoftHam) fica sem efeito; alternativa a decidir (D-62).

| ID | Decisão | Status |
|---|---|---|
| D-62 | Empresa de demonstração com CNPJ fictício de dígito válido, conferido na base pública da Receita como inexistente antes de gravar; CNPJ mascarado na tela em modo demonstração; razão social claramente fictícia; número registrado neste ledger | **aprovada** — direção, 2026-12-11 ("aprovo D-62") |

**CNPJ da empresa de demonstração (D-62):** `85.658.152/0001-39`, gerado com dígito válido em 2026-12-11 e conferido como **não encontrado** em duas bases públicas (BrasilAPI e minhareceita.org) e ausente no porteiro e em `frotas.empresa`. Nos sorteios, 3 de 4 números válidos eram de empresas reais, o que confirma o risco do ajuste 4. Razão social a usar: "Transportadora Demonstração Ltda". Reconferir antes de gravar na fase TE (a base pública pode mudar).

## 10. T5 — reauditoria, D-63 e publicação 1.1.0 (2026-12-11)

- Reauditoria do `revisor`: APTO COM RESSALVAS (I1–I6, C1–C4). Todos corrigidos em `5e25097` (468/468, tsc 0/0). Consultas novas conferidas no banco real (empresa 135, `frotas_app`, só leitura).

| ID | Decisão | Status |
|---|---|---|
| D-63 | Economia SNE só nasce AUDITADA quando o prazo SNE veio da notificação (`sne_deadline_source = NOTIFICACAO`) e a elegibilidade não foi só declarada pelo gestor; nos demais casos nasce NAO_AUDITADA com motivo | **APROVADA** pela direção em 2026-12-11 — implementar no próximo lote |

- Migration 015 aplicada no `renave` com "pode aplicar" da direção (2026-12-11 ~17:11 UTC), imediatamente antes da troca do código. Conferido como `frotas_app`: UPDATE=false, DELETE=false, INSERT/SELECT=true, default `NAO_AUDITADA`, FORCE RLS ativo. Pendentes: 0.
- Publicação 1.1.0 (build `5e25097`) com "pode publicar" da direção: pacote 17,8 MB (sha256 `1173d489…`, igual nos dois lados), backup `frota360.bak-20261211-1711-pre110`, só `frota360` reiniciado (online, 0 instáveis, Node 22.19, log de erro vazio). Domínio: `/health` ok, `/version.json` 1.1.0/5e25097, `/api/v1/version` 200, manifest/sw/ícones 200.
- Voltar atrás: restaurar a pasta do backup e `pm2 restart frota360`. A 015 é compatível com o código antigo (exclusão de multa com economia passa a dar erro em vez de apagar).
