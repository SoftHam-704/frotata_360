# WAR GAME v5 — Nicho Transportadora / Frota (Torre de Controle, mapa de multas, CT-e e MDF-e)

> Plano executável. O executor lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para ao final.
> Versão `war-game-v5` (2026-12-11). Não sobrescreve v1–v4. Ledger: `../ledger-v5-transportadora.md`.
> Success: `../success-v5-transportadora.md`. Visual: `../visual-war-game-v5.html`.

## Preâmbulo

**"Não execute ainda. Primeiro simule como este projeto pode falhar."**
Nenhuma fase começa sem as decisões `D-42` a `D-53` aprovadas por escrito no ledger. Cada fase pode falhar; não há caminho feliz.

## 1. Contexto

O SoftHam Frotas 360 está **em produção** desde 2026-12-11 (`https://frotas360.softham.com.br`, SaveInCloud, PM2 `frota360`, banco `renave` schema `frotas` com RLS+FORCE atrás de Pgpool-II). O módulo de garagem/RENAVE foi fechado no v4. O nicho Transportadora/Frota existe desde as primeiras fases (v1): multas e AIT, SNE 40%, risco de NIC (art. 257 §8º CTB), link de indicação Zero-App por WhatsApp, alertas, escala, TCO, documentos CRLV-e.

Diagnóstico de 2026-12-11 (leitura pelo batedor; arquivo:linha no ledger, seção 2):

- **A Torre de Controle real (`apps/web/src/components/ControlTower.tsx`, 1661 linhas) e a do Google AI Studio (`design-system/src/components/ControlTower.tsx`, 1674) são a mesma linhagem.** `TacticalDossierPanel`, `fleetData.ts` e `crudSeedData.ts` são idênticos. A real já consome `GET /api/v1/control-tower/overview`. O trabalho do bloco 1 **não é trocar o layout** (o cliente aprovou o desenho): é **tirar o que é inventado e acertar as regras**.
- **Números fixos exibidos em produção:** deltas de período `+14,2% / +18,4% / +27,9%`; multiplicador do gráfico por período `0,52 / 1,85` (fabrica histórico); pilares `CRLV-e 98,5%`, `CNH & Toxicológico 96,2%`, `Procuração e-CNPJ 78%` e `47d`; `99,1% regular`; `342 veículos`; texto `meta CONTRAN ≥ 80`.
- **Regras divergentes no próprio código real:** NIC 2× em `control-tower-pg.ts` e `public-zero-app-pg.ts`, mas 1× em `roi-engine.ts` (domínio) e em `zero-app-nic.ts` (código morto, só um teste importa); prazo de indicação padrão **48 h** na criação e **7 dias** no webhook e-Frotas; prazo SNE padrão **5 dias** — nenhum vem de fonte; pontos de CNH somados só das multas desta frota, com limites 20/10 (real) e 25/18 (protótipo), sem base legal.
- **Índice de saúde da frota:** fórmula 40/35/25 com "meta CONTRAN ≥ 80" que não existe na norma (o protótipo usava `min(99, 86 + 2n)`).
- **Tela de demonstração em produção:** "Fluxo Zero-App (390px)" é um simulador com hash e link fixos.
- **Mapa:** não existe no app; o protótipo usa Google Maps + Places; as multas não têm coordenadas.
- **CT-e/MDF-e:** leitura existe (G6); emissão depende de credenciais de homologação (`CRED-F02/F03`).

**Fonte jurídica conferida (Planalto, redação vigente do CTB, 2026-12-11):** art. 257 §8º — a nova multa à pessoa jurídica que não indica o condutor vale **2 (duas) vezes a multa originária**, mantida a originária. A redação antiga ("multiplicada pelo número de infrações iguais em 12 meses", ainda citada pela Res. CONTRAN 151 e por pareceres) **não vale mais** — armadilha `B-V5-03`. O corpus da casa **não tem mais** especialista de multas de trânsito (`especialistas/frota_360` não existe): toda regra jurídica que vira cálculo precisa de fonte primária (`B-V5-01`).

## 2. Objetivo

Deixar o nicho Transportadora no mesmo padrão de verdade do painel da garagem: **todo número na tela vem de dado real com fonte, fórmula e período; nenhuma regra jurídica inventada; nada de demonstração em produção** — sem perder o desenho aprovado. Depois, o mapa de multas (bloco 2) e a emissão de CT-e/MDF-e em homologação (bloco 3, condicional).

## 3. Público

- **Usuário:** gestor de frota de transportadora (desktop no dia a dia; celular para consulta) e motorista (link Zero-App no celular, sem login).
- **Leitor do plano:** executor Sonnet sem contexto (Metade 2), revisor Opus, e a direção (Hamilton) que aprova as `D-*`.

## 4. Stack

Node 22 executando TypeScript direto; API HTTP própria (`apps/api/src/server.ts`); React + Vite + Tailwind v4 (`apps/web`); domínio puro em `packages/shared-domain`; PostgreSQL 16 (SaveInCloud) atrás de **Pgpool-II** — toda consulta leva `/*NO LOAD BALANCE*/` (`pinPoolToPrimary`), volta de savepoint só por `rollbackToSavepointInTenant`; migrations versionadas (`scripts/run-migrations.mjs`, 013 é a última aplicada); testes `node --test` (315 hoje); PM2 com `start.mjs` e Node próprio 22.19.
Mapa: Google Maps JavaScript API (ativada, chave restrita a `frotas360.softham.com.br`); Places API (New) e Geocoding **não ativadas** — `[INDEFINIDO]` até `D-50`.
CT-e/MDF-e: ACBr API (skills `cte-routines`, `mdfe-routines`; referência MeuDFe/SoftHam-emissor).

## 5. Restrições

- Produção no ar: nada de migration, deploy ou escrita no banco sem "pode" explícito; deploy só pelo `DEPLOY-PASSO-A-PASSO.md` com backup; reiniciar só `frota360`.
- Pgpool compartilhado por ~12 produtos (80 conexões no total): pools 5/2, nenhum laço de reinício.
- Sem número fixo no layout, sem benchmark/meta/score inventado, `null` = "—", dinheiro em centavos inteiros, dia civil America/Sao_Paulo, servidor calcula e o front formata.
- Regra jurídica só com fonte primária registrada no ledger (artigo + redação vigente + data da consulta).
- Modelos: batedor (Haiku) para leitura, executor (Sonnet) para escrita, revisor (Opus) para auditoria; limite semanal.

## 6. O que NÃO pode acontecer

1. Exibir valor de NIC, SNE ou economia **errado em dinheiro** para o cliente (ex.: NIC 3× do protótipo, NIC 1× do domínio).
2. Inventar prazo legal (48 h, 5 dias) e disparar urgência ou alerta falso ao gestor ou ao motorista.
3. Enviar WhatsApp a motorista por teste ou por engano (o motor de alertas está desligado em produção: `ALERT_SCHEDULER_ENABLED=false`).
4. Quebrar a garagem/RENAVE em produção (mesmo `server.ts`, mesmo `App.tsx`).
5. Gastar dinheiro com Google Places/Geocoding sem cota e sem decisão (`D-50`).
6. Emitir CT-e/MDF-e em produção (bloco 3 só homologação, trava D-39 da v4 vale também aqui).
7. Corrigir o NIC pela redação antiga do art. 257 §8º.

## 7. Caminho crítico

`T0 → T1 → T2 → T3 → T5` (bloco 1 pronto e publicado). `T4` corre junto de `T3` (arquivos disjuntos). `T6` (mapa) só depois de `T5` e de `D-50`. `T8` (CT-e/MDF-e) só com `CRED-F02/F03` e `D-51`.

---

## 8. Fases

### Fase T0 — Baseline e base de teste da frota

- **Objetivo:** saber o estado real dos dados de frota em produção e ter uma empresa de homologação de frota para verificar no banco real.
- **O que será feito:** contagens por empresa (somente leitura, `frotas_app`, transação desfeita) de `vehicles`, `drivers`, `traffic_fines`, `driver_nomination_terms`, `audited_savings`, `alert_dispatches`; listar empresas com nicho `FROTA`/`HIBRIDO`; snapshot do `/control-tower/overview` atual de uma empresa de frota (se houver); suíte 315/315 e tsc web/API limpos como linha de base.
- **O que NÃO será feito:** criar empresa, gravar dado, mexer no porteiro.
- **Otimista:** já existe empresa de frota com dados. **Pessimista:** só existe a 135 (garagem) — não há onde verificar a Torre com dado real.
- **Ação:** script de leitura com `/*NO LOAD BALANCE*/`. **Reação:** zero empresas de frota. **Contra-ação:** registrar `B-V5-02` e seguir com servidor em memória + seed para T1–T4; a verificação no banco real vira condição de saída de T5, dependente de `D-53`.
- **Falhas prováveis:** leitura cair na réplica (sem a dica) e mostrar zero; confundir `001_tenant_core.sql` (legado) com `001_frotas_schema_unico_rls.sql`.
- **Detectar:** contagens zeradas em tabelas que deveriam ter linhas; conferir com e sem dica.
- **Recuperar:** repetir com a dica; anotar no relatório qual migration é a vigente.
- **Saída:** relatório `outputs/fases/T0.md` com contagens, empresas de frota, baseline de testes.
- **Aborto:** qualquer escrita acidental; credencial `webadmin` usada em script de app.
- **Orçamento:** 40k tokens, 15 chamadas, 30 min, 2 tentativas.
- **Despacho:** `{o_que: leitura de banco e baseline, pior_passo: leitura sem dica do Pgpool, modelo: haiku, esforco: low, risco: concluir errado que não há dados}`

### Fase T1 — Domínio de multas (regras puras, uma fonte só)

- **Objetivo:** concentrar em `packages/shared-domain` as regras jurídicas e de cálculo, com fonte, e acabar com as divergências.
- **O que será feito (após D-43, D-44, D-45, D-46, D-52):**
  - `nicExposureCents(originalCents)` = 2× a multa originária (CTB 257 §8º vigente), com comentário da fonte e da armadilha da redação antiga; `roi-engine.ts` passa a usá-la (hoje 1×).
  - `zero-app-nic.ts` (código morto): remover ou alinhar à regra única — conforme D-43.
  - Prazos: tipo `Deadline = { at: instant | null; source: 'NOTIFICACAO' | 'INFORMADO' | null }`; **sem valor padrão**; "faltam N horas" só com prazo de fonte; sem prazo → "prazo desconhecido" (fora das faixas 12/24/72 h).
  - Pontos: soma das multas **desta frota** com infração nos últimos 12 meses (dia civil SP), rotulado como "pontos das multas desta frota", nunca "pontos da CNH"; limites só se `D-45 (a)`.
  - Saúde da frota: componentes (CRLV em dia %, CNH em dia %, indicações no prazo %) com numerador/denominador e `semDado`; sem número único nem meta (D-46).
  - Economia auditada: critério atual mantido e explicitado (SNE só `PAID_SNE` nos 7 dias finais do prazo SNE; NIC evitada na indicação = valor da NIC evitada = 2× original) (D-52).
- **O que NÃO será feito:** UI, SQL, migration.
- **Otimista:** só concentrar funções. **Pessimista:** consumidores espalhados dependem de 1×/48 h e quebram testes antigos.
- **Ação:** funções puras + testes (fase46). **Reação:** testes antigos (fase3/fase6/api-mvp) afirmam 1× ou 48 h. **Contra-ação:** ajustar asserts **explicando** a mudança de regra com a fonte; nunca enfraquecer.
- **Falhas:** arredondamento de centavos; virada de 12 meses no fuso errado; remover `zero-app-nic` quebrar o teste fase3.
- **Detectar:** testes de fronteira (dia 365/366, meia-noite SP, multa de R$ 0,01).
- **Recuperar:** reverter só a função afetada.
- **Saída:** fase46 verde, suíte verde, tsc limpo; tabela "regra → fonte → função" no relatório `T1.md`.
- **Aborto:** qualquer regra sem fonte no ledger; divergência de interpretação jurídica (volta ao humano).
- **Orçamento:** 120k tokens, 60 chamadas, 1 h 30, 2 tentativas.
- **Despacho:** `{o_que: regras puras e testes, pior_passo: prazos e janela de 12 meses no fuso, modelo: sonnet, esforco: medium, risco: valor em dinheiro errado}`

### Fase T2 — API da Torre sobre o domínio

- **Objetivo:** o `/control-tower/overview` devolver só dado real, por período, com fonte/fórmula/período por bloco (mesmo padrão do `/renave-dealer/panel`).
- **O que será feito (após D-47, D-48):** período `from/to` (30d/90d/ano, dia civil SP) no servidor; KPIs, ranking e série mensal calculados **para o período**; pilares de saúde vindos de T1; `company.activeVehicles` usado em vez de 342; e-CNPJ com dias reais; remover prazos padrão da criação de multa e do webhook (quando a fonte não traz prazo, grava nulo e o front mostra "prazo desconhecido"); `fleetCode`/`filial` sem fallback inventado (`'Matriz / SP'` sai).
- **O que NÃO será feito:** migration (se faltar coluna, para e vira decisão); UI.
- **Otimista:** só ajustar `control-tower-pg.ts`. **Pessimista:** a série mensal hoje é inventada e não há dado para reconstruir por período.
- **Ação:** contrato novo aditivo (campos novos; antigos mantidos até T3). **Reação:** consumidor antigo quebra. **Contra-ação:** manter compatibilidade até T3 trocar a tela.
- **Falhas:** RLS sem `app.empresa_id`; leitura na réplica; consulta pesada por período.
- **Detectar:** verificação no banco real (empresa de frota de T0 ou de D-53), transação desfeita.
- **Recuperar:** reverter o arquivo; a API antiga segue.
- **Saída:** testes de contrato (fase47) + verificação no banco real registrada em `T2.md`.
- **Aborto:** precisar de migration; precisar escrever dado de produção.
- **Orçamento:** 150k tokens, 70 chamadas, 2 h, 2 tentativas.
- **Despacho:** `{o_que: API por período, pior_passo: série mensal real, modelo: sonnet, esforco: medium, risco: KPI errado em produção}`

### Fase T3 — Torre na tela, sem nada inventado

- **Objetivo:** a Torre aprovada pelo cliente, sem literais, ligada ao contrato de T2.
- **O que será feito:** remover deltas, multiplicadores de período, pilares e contagens literais, "meta CONTRAN", toxicológico (sem dado); "?" de fonte/fórmula/período em todo card; "prazo desconhecido" honesto; NIC 2× em todo texto; trazer do protótipo só o que agregar (diferenças linha a linha medidas pelo batedor); responsividade no padrão da garagem (gráfico mede a caixa, rola em vez de encolher, eixo fixo); conferência no Chrome em 390–1920 px, claro/escuro.
- **O que NÃO será feito:** mudar o desenho aprovado; mapa (T6).
- **Otimista:** substituições pontuais. **Pessimista:** a Torre depende dos literais para "parecer cheia" e fica vazia com dado real.
- **Ação/Reação/Contra-ação:** vazio honesto → estados vazios bem desenhados (como a loja vazia da garagem), nunca número de enfeite.
- **Saída:** fase48 (varredura de literais, "?" em todo card, estados), suíte verde, tsc limpo, conferência visual registrada em `T3.md`.
- **Aborto:** qualquer número sem origem que não dê para remover sem decisão.
- **Orçamento:** 180k tokens, 80 chamadas, 2 h 30, 2 tentativas.
- **Despacho:** `{o_que: tela sem literais, pior_passo: estados vazios, modelo: sonnet, esforco: medium, risco: tela vazia ou enfeitada}`

### Fase T4 — CRUDs de frota e Zero-App honestos (paralela a T3)

- **Objetivo:** cadastros e fluxo do motorista sem regra inventada e sem demonstração em produção.
- **O que será feito (após D-49):** `FinesCrud` com "urgente" coerente com o prazo real (hoje `≤ 3 dias` com subtítulo `≤ 72 h`); datas de referência fixas (`2026-12-09`) trocadas pelo dia civil SP; simulador "Fluxo Zero-App (390px)" só em desenvolvimento (produção usa `/m/:token`); textos "multa NIC dobrada" coerentes com 2×.
- **Arquivos disjuntos de T3** (CRUDs e `DriverZeroApp.tsx`; não tocar `ControlTower.tsx`).
- **Saída:** testes estáticos (fase49), conferência visual. **Aborto:** precisar mudar API (vira T2).
- **Orçamento:** 100k tokens, 50 chamadas, 1 h 30, 2 tentativas. **Despacho:** `{modelo: sonnet, esforco: medium}`

### Fase T5 — Auditoria adversarial, verificação no banco real e publicação do bloco 1

- **Objetivo:** só publicar o que o revisor não conseguiu refutar.
- **O que será feito:** revisor (Opus) audita T1–T4 (dinheiro, prazos, multi-tenant, Pgpool, honestidade); correções; verificação no banco real com empresa de frota (D-53); deploy pelo guia (backup, só `frota360`), **com "pode" explícito**.
- **Saída:** veredito APTO/APTO COM RESSALVAS; `/health` ok; conferência pelo domínio; ledger atualizado.
- **Aborto:** NÃO APTO; reinício em laço; qualquer efeito em outro sistema do nó.
- **Orçamento:** 200k tokens, 80 chamadas, 3 h, 2 rodadas de correção.
- **Despacho:** `{auditoria: opus high; correção: sonnet medium}`

### Fase T6 — Mapa de multas (bloco 2, depende de D-50)

- **Objetivo:** mostrar onde as multas acontecem, sem prometer prova que não temos.
- **O que será feito (se D-50 (a)):** migration 014 aditiva (`traffic_fines.location_lat/lng`, `location_source`, `geocoded_at`); geocodificação **no servidor**, uma vez por AIT, com chave de servidor restrita por IP e cota diária; tela "Local da autuação" (não "Prova GPS"); telefone do motorista mascarado; sem coordenada = lista sem pin.
- **Saída:** testes, migration ensaiada e aplicada com "pode", custo medido por AIT, conferência visual.
- **Aborto:** custo acima da cota; endereço do AIT insuficiente para geocodificar com precisão útil (vira decisão).
- **Orçamento:** 180k tokens, 80 chamadas, 3 h, 2 tentativas. **Despacho:** `{sonnet medium; revisor opus no fim}`

### Fase T7 — Auditoria e publicação do bloco 2
Mesmo formato de T5. **Orçamento:** 120k tokens.

### Fase T8 — CT-e e MDF-e em homologação (bloco 3, CONDICIONAL a D-51 e CRED-F02/F03)
- **Objetivo:** emitir CT-e (57) e MDF-e (58) em **homologação** via ACBr, reaproveitando G6 (leitura/guarda), D-38..D-41 (senha do certificado só em memória, ambiente por empresa com homologação padrão, numeração transacional, prévia antes de transmitir) e as skills `cte-routines`/`mdfe-routines` (rejeições conhecidas).
- **Não será feito:** produção; encerramento de MDF-e automático sem confirmação.
- **Aborto:** sem credenciais; qualquer chamada ao ambiente de produção.
- **Orçamento:** a definir no adendo do bloco 3 (war game próprio, como o adendo 02 da v4).

### Fase T9 — Fechamento
Relatório do gerente v5, ledger, README, memória. Sem código.

---

## 9. Tabela mestra de riscos (`R-92` a `R-111`)

| Código | Descrição | Prob. | Impacto | Detectar | Recuperar | Quando parar | Quem decide |
|---|---|---|---|---|---|---|---|
| R-92 | Valor de NIC/SNE errado em dinheiro na tela | Alta hoje | Crítico | Testes de domínio com fonte; revisor | Reverter T1 | Qualquer divergência de regra | Hamilton (D-43) |
| R-93 | Prazo inventado gera urgência/alerta falso | Alta hoje | Alto | Varredura de defaults (48 h, 5 d, 7 d) | Prazo nulo = "desconhecido" | Prazo sem fonte | Hamilton (D-44) |
| R-94 | Executor "corrige" NIC pela redação antiga (× nº de infrações) | Média | Crítico | Teste que fixa 2× com comentário da fonte | Reverter | Qualquer mudança no multiplicador | Hamilton |
| R-95 | WhatsApp disparado a motorista em teste | Baixa | Alto | `ALERT_SCHEDULER_ENABLED=false`; testes sem Evolution real | Desligar e avisar | Qualquer envio real | Hamilton |
| R-96 | Torre fica vazia com dado real e parece quebrada | Alta | Médio | Conferência visual com empresa vazia e cheia | Estados vazios honestos | — | Executor |
| R-97 | Quebrar a garagem em produção (mesmo server/App) | Média | Alto | Suíte inteira; conferência da garagem no deploy | Backup da pasta | Qualquer teste da garagem vermelho | Orquestrador |
| R-98 | Leitura na réplica do Pgpool (zero linhas sem erro) | Baixa (protegido) | Alto | fase38; scripts com a dica | Refazer com a dica | — | — |
| R-99 | Sem empresa de frota para verificar no banco real | Alta | Médio | T0 | D-53 | Antes de T5 | Hamilton |
| R-100 | Custo de Places/Geocoding sem teto | Média | Médio | Cota no console; contador por AIT | Desligar a API | Custo acima da cota | Hamilton (D-50) |
| R-101 | "Prova GPS" vira promessa jurídica sem base | Média | Alto | Varredura de texto | Renomear | — | Hamilton |
| R-102 | Pontos de CNH apresentados como prontuário oficial | Alta hoje | Médio | Rótulo e "?" | Renomear/remover | — | Hamilton (D-45) |
| R-103 | Índice de saúde com meta inventada | Alta hoje | Médio | Varredura de "meta CONTRAN" | Componentes reais | — | Hamilton (D-46) |
| R-104 | Remover `zero-app-nic.ts` quebra fase3 sem perceber regra | Média | Baixo | Suíte | Ajustar teste explicando | — | Executor |
| R-105 | Série mensal por período sem dado histórico | Alta | Médio | T2 | "sem dado" por mês | — | Executor |
| R-106 | Deploy sem "pode" | Baixa | Alto | Classificador de ações; guia | Reverter pelo backup | Sempre perguntar | Hamilton |
| R-107 | Webhook e-Frotas sem prazo após remover default | Média | Médio | Teste do webhook | "prazo desconhecido" | — | Hamilton (D-44) |
| R-108 | Emissão de CT-e/MDF-e em produção | Baixa | Crítico | Trava D-39 | Cancelar/inutilizar | Qualquer `ambiente=producao` | Hamilton |
| R-109 | Divergência de status (enum PT do protótipo × enum do banco) | Média | Baixo | Testes de mapeamento | Um mapeamento só | — | Executor |
| R-110 | Pool/Pgpool esgotado por reinício em laço | Baixa | Crítico (frota toda) | `pm2 list` após deploy | `pm2 stop frota360` | Reinícios > 0 instáveis | Orquestrador |
| R-111 | Limite semanal de uso estoura no meio de uma fase | Média | Médio | Orçamento por fase | Parar no fim da fase | Orçamento estourado | Hamilton |

## 10. Unknown unknowns

- **Known knowns:** NIC = 2× (CTB 257 §8º vigente); Torre real = linhagem do protótipo; literais listados; regras divergentes listadas; Maps JS ativada e restrita.
- **Known unknowns:** existe empresa de frota com dados em produção? (T0); o e-Frotas/SERPRO entrega a data limite de indicação e de SNE em todo evento? (`B-V5-04`); o endereço do AIT tem qualidade para geocodificar? (`B-V5-06`); o desconto SNE é 40% em todos os casos? (`B-V5-05`).
- **Unknown knowns (tácito da direção):** como o gestor de frota lê "economia auditada" na venda; quais pilares de compliance os clientes cobram de verdade (CNH, CRLV, e-CNPJ, toxicológico?).
- **Unknown unknowns:** mudança de norma do CONTRAN durante a execução; comportamento do SERPRO real (hoje simulado); limites de envio do WhatsApp (Evolution não oficial).

## 11. Armadilhas de ferramentas e ambiente

- Pgpool: toda consulta com `/*NO LOAD BALANCE*/`; scripts com `pg` cru precisam da dica à mão.
- `npm run test` lista arquivos explicitamente: teste novo não roda até ser registrado no `package.json`.
- Produção: o domínio serve `apps/web/dist`; build com `--emptyOutDir=false` acumula bundles — publicar sempre build limpo.
- Google: chave de navegador ≠ chave de servidor; a de navegador não serve para geocodificar no servidor (restrita por site).
- Textos jurídicos na internet citam redações revogadas.

## 12. Critérios de saída globais

Bloco 1 publicado com veredito APTO/APTO COM RESSALVAS, zero literal exibido, regras com fonte, conferência no banco real e no Chrome. Bloco 2 idem, com custo medido. Bloco 3 em homologação com documento autorizado e cancelado/encerrado no ambiente de teste.

## 13. Critérios de aborto globais

Qualquer regra jurídica sem fonte; qualquer escrita em produção sem "pode"; NÃO APTO do revisor duas vezes seguidas na mesma fase; efeito em outro sistema do nó.

## 14. Instruções para o executor frio

Leia este arquivo e o `ledger-v5-transportadora.md` inteiros. Execute só a fase autorizada. Antes de improvisar, consulte a tabela de riscos. Não toque em `apps/web/src/components/garage/**`, `renave/**`, `fiscal/**` (garagem e fiscal estão em produção). Toda consulta ao banco com `/*NO LOAD BALANCE*/`. Não leia nem imprima `.env`. Não faça commit, push, migration ou deploy. Pare ao final com relatório em `project-war-game/outputs/fases/T<n>.md`.

## 15. Comandos

- **Iniciar:** "Leia o WAR-GAME v5 e o ledger v5 completos. Não replaneje. Execute somente a Fase T0. Não avance sem autorização. Se encontrar falha, consulte a tabela de riscos antes de improvisar. Pare ao final e entregue relatório curto."
- **Próxima fase:** "Execute somente a próxima fase aprovada. Não pule critérios de saída. Não altere decisões sem aprovação. Pare ao final."
- **Travamento:** "A execução travou. Consulte o WAR-GAME v5, a tabela de riscos e o ledger v5. Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda, e se devemos continuar, abortar ou voltar ao estrategista."
- **Auditoria:** "Audite o plano v5. Não reescreva tudo. Procure riscos faltantes, fases fracas, critérios ruins e pontos de loop. Proponha ajustes pontuais."
- **Rollback de deploy:** pasta `frota360.bak-*` e `apps/web/dist.antigo` no servidor (ver `DEPLOY-PASSO-A-PASSO.md`, item 10).

## 16. Próxima ação recomendada (HUMANA)

Aprovar ou ajustar `D-42` a `D-53` (ledger v5, seção 3). Sem elas, nenhuma fase começa. `D-53` (empresa de frota para verificação) depende do Hamilton e do porteiro.
