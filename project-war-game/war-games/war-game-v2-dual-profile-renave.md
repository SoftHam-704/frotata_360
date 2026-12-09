# WAR-GAME v2 — Arquitetura Dual-Profile (`FROTA` + `GARAGEM_RENAVE`)

> Plano executável gerado pelo estrategista (`Orchestrator` / modelo forte, esforço alto).
> O subagente executor barato (`flash` / `flash_lite`) lê ESTE arquivo, não replaneja, executa **uma fase por vez** e para ao final de cada uma.
> Versão: `war-game-v2-dual-profile-renave` (2026-12-09). `war-game-v1.md` preservado intacto (imutável).

---

## Preâmbulo
Frase de controle: **"Não execute ainda. Primeiro simule como este projeto pode falhar."**
Este plano assume que **cada fase pode falhar** — não há caminho feliz. Durante esta Metade 1 (Planejamento), **nenhum arquivo de produção, banco, migration ou deploy foi alterado**.

---

## 1. Contexto e Inventário Real de Impacto

O **SoftHam Frotas 360** já possui Fases 0 a 16 construídas e verificadas (`86/86` testes verdes, `21/21` tabelas em `renave.frotas` na SaveInCloud com `RLS + FORCE`, servidor unificado na porta `4000`). Contudo, o escopo inicial concentrou-se em **frotas circulantes e transportadoras** (Torre de Multas NIC, SNE 40%, Escala de Motoristas, TCO R$/km).

O dono (Hamilton) decidiu **preservar 100% do que já está pronto** e introduzir um **segundo perfil de negócio (`GARAGEM_RENAVE`)** — mais o perfil `HIBRIDO` para grupos frotistas com loja própria de seminovos — focado em **garagens de venda de carros usados, revendas e concessionárias**, colocando o **RENAVE (Resolução CONTRAN nº 1.026/2026)** no centro da operação.

### Inventário Real de Reuso vs. Impacto Novo (Ground Truth do Repositório)

| Camada | Atual no Repositório | 100% Reutilizado (Sem Reescrita) | Alteração Cirúrgica (Aditiva / Não-Quebrante) | Novo (Isolado para `GARAGEM_RENAVE`) |
|---|---|---|---|---|
| **Banco (`renave.frotas`)** | 21 tabelas com `RLS+FORCE` (`001`–`007`) | **21/21 tabelas intactas** (0 DROP, 0 rename destrutivo) | 1 coluna aditiva em `frotas.empresa`: `ramo_negocio TEXT NOT NULL DEFAULT 'FROTA'` | 4 novas tabelas com `RLS+FORCE` + FKs compostas (`renave_stock_vehicles`, `renave_consignments`, `renave_sales_exits`, `renave_partner_credentials`) |
| **Backend (`apps/api/src`)** | 28 arquivos TS | **23 arquivos intactos** (auth, cofre A1 AES-256-GCM, WORM SHA-256, NTP.br, 27 UFs/CNAE, WhatsApp RepOne, alertas, IRIS, Zero-App) | 2 ajustes: `auth-service.ts` (claim `businessProfile` no JWT/login) + `server.ts` (rotas `/api/renave-dealer/*` com guarda de perfil) | 3 arquivos isolados: `renave-dealer-pg.ts`, `renave-partner-adapter.ts`, `renave-dealer-alerts.ts` |
| **Frontend (`apps/web/src`)** | 28 componentes React | **24 componentes intactos** (Login Alvenar, Sidebar/StatusBar RepOne v2, Cofre A1, Auditoria WORM, WhatsApp, Alertas, IRIS, Usuários, Design System) | 2 ajustes: `App.tsx` (menu + tela inicial por `businessProfile`) + suporte a token de venda/consignação em `/m/:token` | 4 telas dedicadas: `RenaveDealerDashboardView.tsx`, `RenaveStockEntryView.tsx`, `RenaveConsignmentView.tsx`, `RenaveSaleExitView.tsx` |
| **Testes (`tests/`)** | 86 testes em 17 suítes | **86/86 testes preservados** como gate obrigatório de regressão | 0 testes quebrados | 5 novas suítes (`fase17`–`fase21`) cobrindo isolamento `403`, CNAE, NF-e 44d, gravame, fluxo RENAVE e RLS `25/25` |

**Resumo real de aproveitamento:** ~**85% da infraestrutura pesada já construída é reutilizada diretamente**, com **0% de código jogado fora**.

---

## 2. Objetivo
Entregar uma plataforma **Dual-Profile Multi-Tenant** onde:
1. Empresas `FROTA` continuam operando exatamente como hoje (regressão zero, `86/86` testes verdes).
2. Empresas `GARAGEM_RENAVE` (garagens de carros usados e concessionárias) recebem experiência 100% dedicada ao **RENAVE** (Entrada de Estoque Usado/0km/Próprio com NF-e 44 dígitos, Consignação Eletrônica Res. 1.026/2026, Saída/Venda + ATPV-e Digital + Margem Líquida + Link WhatsApp Zero-App para o comprador, Baixa de Gravame, Correção Cadastral Pré-Envio, Credenciamento CREDENCIA/CNAE/A1/Integradora e Auditoria WORM 5 anos).
3. Empresas `HIBRIDO` (frotistas com loja própria de seminovos) podem alternar entre as duas visões dentro do mesmo CNPJ/grupo.

---

## 3. Público-Alvo
- **Perfil `GARAGEM_RENAVE`:** Donos de garagens/revendas de usados, gerentes de concessionárias, vendedores/operadores e despachantes terceirizados (os 3 perfis do `manual-renave.txt`). Linguagem 100% automotiva/comercial (estoque, consignado, comprador, gravame, ATPV-e, NF-e, margem líquida) — zero jargão de transportadora.
- **Perfil `FROTA`:** Gestores de frota e diretores financeiros de transportadoras (já atendido e protegido).
- **Executor futuro:** Subagente barato (`flash` / `flash_lite`) rodando frio, uma fase por vez, auditado por `revisor` (`pro`, read-only).

---

## 4. Stack e Decisões Técnicas
- **Backend:** Node.js 22 + TypeScript + `pg` (SQL explícito, `frotas_app` com `RLS+FORCE`, guarda anti-`webadmin`).
- **Banco:** PostgreSQL 16.11 na SaveInCloud (`renave`, schema `frotas`).
- **Frontend:** React + Vite + Tailwind (`apps/web`, servido pela API na porta `4000`, build sempre com `--emptyOutDir=false`).
- **Integração RENAVE:** Porta hexagonal agnóstica já existente em `packages/renave-contract/src/port.ts` (`RenavePartnerPort`) + ambiente gratuito SERPRO Homologação nas Fases R0–R4; **Integradora Parceira em Produção (Fase R5):** `[INDEFINIDO — PRECISA DE RECOMENDAÇÃO / D-09]`.
- **NF-e 44 dígitos:** Digitação/upload XML na Fase R2–R3; integração automática com **MeuDFe** marcada como `[INDEFINIDO — D-10]`.
- **Domínio / Marca do Perfil Garagem:** `[INDEFINIDO — D-08]`.

---

## 5. Restrições e O Que NÃO Pode Acontecer
1. **Proteção de versão boa:** NUNCA quebrar nenhum dos `86` testes atuais nem alterar destrutivamente nenhuma das `21` tabelas existentes.
2. **Vedação Legal (Res. CONTRAN 1.026/2026 Anexo 1.3.2):** A SoftHam **não** pode atuar como integradora RENAVE direta (exige R$ 1 milhão + ISO 27001 e veda provedoras de software de lojas). Toda transmissão RENAVE em produção passa obrigatoriamente por `RenavePartnerPort` (Integradora autorizada SENATRAN, com portabilidade <= 60 dias).
3. **CNAE Principal Obrigatório:** O RENAVE exige código compatível (`4511-1/02`, `4511-1/03`, `4512-9/02`, etc.) como **atividade PRINCIPAL** no cartão CNPJ (nunca secundário, e **jamais** `7490-1/04`).
4. **Isolamento de Perfil + Tenant:** Tenant `FROTA` não pode acessar rotas `/api/renave-dealer/*` (HTTP `403`), e tenant `GARAGEM_RENAVE` nunca vê dados de outro CNPJ (`RLS+FORCE`).
5. **Segurança & Segredos:** Cano opaco (`PLY-006` §5) — nunca ler `.env` com `read_file`, nunca imprimir chaves/senhas, nunca commitar `.env`, nunca fazer `git commit`/`push`/deploy sem `"pode"` explícito do Hamilton.
6. **Bloqueio Art. 30 CONTRAN:** Nenhuma operação externa RENAVE pode ser disparada com e-CNPJ A1 vencido.

---

## 6. Caminho Crítico

```text
[GATE HUMANO: Aprovação D-07..D-12 + Commit/Tag v1.0-frotas-baseline]
  → Fase R0 (Migration 008: ramo_negocio + 4 tabelas RENAVE RLS+FORCE + JWT claim)
    → Fase R1 (RenavePartnerPort + Validadores estritos: CNAE Principal / 27 UFs / NF-e 44d / Gravame)
      → Fase R2 (Backend Estoque + Consignação Eletrônica + Venda/ATPV-e + Alertas 30d/Art.330)
        → Fase R3 (UI Dual-Profile + Painel RENAVE + 4 Telas de Garagem)
          → Fase R4 (Zero-App Comprador/Consignante + IRIS RENAVE + Seed Tenant Garagem)
            → [AUDITORIA ADVERSARIAL: revisor pro read-only]
              → Fase R5 (Homologação SERPRO Renave-WS / Integradora Parceira + Piloto 3 Garagens)
```

---

## 7. Fases Detalhadas (Ação · Reação · Contra-Ação · Orçamento · Despacho Gemini)

### Fase R0 — Baseline Seguro, Migration `008` (Dual-Profile + 4 Tabelas RENAVE RLS+FORCE) e Claim de Perfil
- **Objetivo:** Congelar a versão atual `FROTA` com segurança e adicionar a coluna `ramo_negocio` + 4 novas tabelas RENAVE com `RLS+FORCE` + claim `businessProfile` no Auth/JWT, com regressão zero.
- **O que será feito:**
  - (Somente se `D-12` aprovada) Criar commit/tag `v1.0-frotas-baseline` protegendo Fases 12–16.
  - Criar `database/migrations/008_frotas_business_profile_renave.sql` (idempotente): `ALTER TABLE frotas.empresa ADD COLUMN IF NOT EXISTS ramo_negocio TEXT NOT NULL DEFAULT 'FROTA' CHECK (ramo_negocio IN ('FROTA', 'GARAGEM_RENAVE', 'HIBRIDO'))` + criação das 4 tabelas (`renave_stock_vehicles`, `renave_consignments`, `renave_sales_exits`, `renave_partner_credentials`) com `ENABLE + FORCE ROW LEVEL SECURITY`, policies `empresa_id = frotas.app_empresa_id()`, FKs compostas `(empresa_id, ...)` e `GRANT` mínimo para `frotas_app`.
  - Atualizar `apps/api/src/infra/auth-service.ts` para incluir `businessProfile` no payload do login/JWT e `/api/auth/me` (default `'FROTA'` se ausente).
  - Criar middleware `requireBusinessProfile(allowed)` em `apps/api/src/server.ts`.
  - Criar teste de integração `tests/integration/fase17-dual-profile-rls.test.mjs` provando `25/25` tabelas `RLS+FORCE`, isolamento cross-tenant nas 4 novas tabelas e regressão `86/86` intacta.
- **O que NÃO será feito:** Não criar telas frontend, não alterar lógica de `ControlTower`/`TCO`/`Scale`, não conectar API externa SERPRO/Integradora.
- **Suposição otimista:** Migration `008` aplica limpa na SaveInCloud `renave`, `25/25` tabelas ficam `RLS+FORCE` e todos os testes (`86` antigos + novos) passam na 1ª rodada.
- **Suposição pessimista:** Falta de `GRANT` para `frotas_app` em alguma das 4 novas tabelas ou esquecimento de `FORCE ROW LEVEL SECURITY` quebra o teste de segurança.
- **Ação:** Escrever migration `008` seguindo exatamente o padrão de `004`–`007`, aplicar via `webadmin` (nunca `frotas_app`), registrar em `public.schema_migrations` (`scope='frotas'`), adicionar claim no JWT e rodar suíte completa.
- **Reação:** (a) Erro de FK composta se referenciar coluna sem `UNIQUE (empresa_id, id)`; (b) `frotas_app` recebe `permission denied` na nova tabela; (c) teste antigo que mocka login sem `businessProfile` falha no TypeScript.
- **Contra-ação:** (a) Garantir `UNIQUE (empresa_id, id)` em toda tabela pai nova; (b) incluir bloco explícito `GRANT SELECT, INSERT, UPDATE, DELETE` para `frotas_app` na própria `008`; (c) manter `businessProfile?: BusinessProfile` com fallback `'FROTA'` em clientes/testes antigos.
- **Modos de falha prováveis:** Esquecer `FORCE ROW LEVEL SECURITY`; alterar `frotas.empresa` sem `DEFAULT 'FROTA'`; quebrar tipo `LoginByNameResponse`.
- **Como detectar:** Query `pg_class` verificando `relrowsecurity = true AND relforcerowsecurity = true` em 25/25 tabelas + `tsc --noEmit` + `node --test`.
- **Como recuperar:** Migration é puramente aditiva (`IF NOT EXISTS`); em falha, corrigir `008` (ou `DROP TABLE IF EXISTS` apenas das 4 tabelas novas vazias) sem tocar nas 21 originais.
- **Critérios de saída:** `25/25` tabelas `RLS+FORCE`, `tsc --noEmit` exit `0`, `86/86` testes antigos + novos testes `fase17` passando.
- **Critérios de aborto:** Qualquer falha em qualquer uma das 21 tabelas originais ou quebra de isolamento RLS após 2 tentativas.
- **Orçamento da fase:**
  - tokens: 40k
  - chamadas: 18
  - tempo: 25 min
  - tentativas: 2
- **Despacho (subagente, modelo, permissão, esforço):**
  ```yaml
  o_que: Migration 008 Dual-Profile + 4 tabelas RENAVE RLS+FORCE + JWT claim
  pior_passo: Policies RLS+FORCE e FKs compostas anti-cross-tenant em banco live SaveInCloud
  subagente: executor
  model: flash
  enableWriteTools: true
  esforco: medium
  risco: Alto (schema em banco cloud compartilhado e isolamento multi-tenant)
  ```

---

### Fase R1 — Adaptador Agnóstico de Integradora (`RenavePartnerPort`) + Validadores Regulatórios (CNAE / 27 UFs / NF-e 44d)
- **Objetivo:** Implementar a camada pura de conformidade CONTRAN 1.026/2026 e o adaptador hexagonal `RenavePartnerPort` (mock determinístico + conector SERPRO Homologação + erro `422 mensagemParaUsuarioFinal`).
- **O que será feito:**
  - Criar `apps/api/src/infra/renave-partner-adapter.ts` implementando `RenavePartnerPort` (`packages/renave-contract/src/port.ts`) com 2 modos: `mock-homolog` (offline determinístico) e `serpro-homolog` (pronto para mTLS na Fase R5).
  - Validar estritamente antes de qualquer envio: (1) CNAE principal compatível (rejeitar secundário e `7490-1/04`); (2) UF do veículo na tabela `public.uf_capabilities` (`ACTIVE` → fluxo RENAVE Usados; `NOT_ADHERED`/`HOMOLOGATION` → roteamento ATPV-e Digital); (3) chave NF-e com exatamente 44 dígitos numéricos e dígito verificador módulo 11 válido; (4) e-CNPJ A1 ativo no Cofre (`valid_to > now_ntp()`, Art. 30 CONTRAN); (5) ausência de gravame ativo bloqueante na saída.
  - Mapear HTTP `422` com `mensagemParaUsuarioFinal` e `400/500` com `logIdRastreabilidade` sem vazar credenciais.
  - Criar suíte `tests/integration/fase18-renave-validators.test.mjs`.
- **O que NÃO será feito:** Não fazer chamadas reais de rede para SERPRO/Datastock/B3 sem credenciais (tudo offline/mock), não criar UI ainda.
- **Suposição otimista:** Validadores puros e adaptador passam 100% dos cenários positivos e hostis na 1ª tentativa.
- **Suposição pessimista:** Algoritmo módulo 11 da chave NF-e ou regra de exceção de ITE (encarroçador pode ter CNAE secundário) gera falso positivo/negativo.
- **Ação:** Implementar funções puras com tabela explícita de CNAEs da Res. 1.026/2026 (`4511-1/01..06`, `4512-9/02`, `4541-2/01..04`, bloqueio explícito `7490-1/04`, exceção `is_ite_bodybuilder`) e testes unitários de borda.
- **Reação:** Erro de digitação em chave NF-e de teste ou divergência com `packages/renave-contract/src/error-mapper.ts`.
- **Contra-ação:** Reaproveitar `packages/renave-contract` diretamente (nunca duplicar tipos) e gerar chaves NF-e válidas de teste com helper determinístico de dígito verificador.
- **Modos de falha prováveis:** Aceitar `7490-1/04` por regex frouxa; enviar operação RENAVE para UF `NOT_ADHERED` (ex.: RJ/DF); permitir chamada com A1 vencido.
- **Como detectar:** Testes negativos explícitos (`7490-1/04` → `422`, A1 vencido → `403 ART_30_BLOCKED`, UF `RJ` → `ATPV_E_REQUIRED`, NF-e 43 dígitos → `422`).
- **Como recuperar:** Ajustar regra pura e reexecutar suíte sem tocar no banco.
- **Critérios de saída:** 100% dos testes `fase18` + `86/86` antigos verdes, `tsc --noEmit` exit `0`.
- **Critérios de aborto:** Qualquer divergência não resolvida com o contrato `packages/renave-contract` após 2 tentativas.
- **Orçamento da fase:**
  - tokens: 35k
  - chamadas: 15
  - tempo: 20 min
  - tentativas: 2
- **Despacho (subagente, modelo, permissão, esforço):**
  ```yaml
  o_que: Adaptador RenavePartnerPort + validadores estritos CNAE/27UFs/NF-e/Art.30
  pior_passo: Regras regulatórias CONTRAN 1.026 (CNAE principal vs ITE vs 7490-1/04 e DV NF-e)
  subagente: executor
  model: flash
  enableWriteTools: true
  esforco: medium
  risco: Alto (erro fiscal/regulatório pode gerar multa Art. 330 §5º CTB ou rejeição SERPRO)
  ```

---

### Fase R2 — Backend Completo de Estoque RENAVE, Consignação Eletrônica, Venda/ATPV-e e Alertas 30d/Art.330
- **Objetivo:** Expor a API REST `/api/renave-dealer/*` completa, persistida no SaveInCloud com RLS+FORCE, Auditoria WORM SHA-256 em cada movimentação e alertas automáticos de prazos legais da garagem.
- **O que será feito:**
  - Criar `apps/api/src/infra/renave-dealer-pg.ts`:
    - Dashboard agregado da loja (estoque próprio, consignados, vendas aguardando ATPV-e/30d, gravames pendentes, aptidão da loja: CNAE + A1 + UF + Integradora).
    - Entrada no Estoque (`USADO_TERCEIRO`, `ZERO_KM_BIN`, `PROPRIO`, `TRANSFERENCIA_LOJA`) com NF-e 44d, valor de compra, custos de preparação e protocolo `RenavePartnerPort`.
    - Consignação Eletrônica (contrato digital hash, prazo 30d assinatura ATPV-e pós-venda, distrato com NF-e devolução, flag proteção massa falida).
    - Saída / Venda & ATPV-e Digital (dados do comprador, NF-e saída 44d, cálculo de margem líquida descontando compra + preparação + tarifa SERPRO R$ 5,48 + taxa Detran UF, trava de gravame/multa aberta, geração de link Zero-App do comprador).
    - Correção cadastral pré-finalização (bloqueada após status `TRANSFERIDO`, exigindo fluxo Detran conforme `manual-renave.txt`).
  - Criar `apps/api/src/infra/renave-dealer-alerts.ts`: regras no motor de alertas (dedup anti-spam) para entrada não escriturada no mesmo dia (Art. 330 §3º CTB), venda sem notificação/ATPV-e perto de 30 dias, gravame travando entrega e e-CNPJ A1 vencendo.
  - Registrar rotas `/api/renave-dealer/*` em `apps/api/src/server.ts` protegidas por `requireBusinessProfile(['GARAGEM_RENAVE', 'HIBRIDO'])`.
  - Criar suíte `tests/integration/fase19-renave-dealer-api.test.mjs` testando todo o ciclo + bloqueio `403` para tenant `FROTA` + verificação de cadeia WORM íntegra.
- **O que NÃO será feito:** Não modificar endpoints existentes de `/api/control-tower`, `/api/tco`, `/api/scale` ou `/api/fines`.
- **Suposição otimista:** Toda a máquina de estados e gravação WORM funcionam com idempotência e zero regressão.
- **Suposição pessimista:** Duplo clique na venda gera duas saídas RENAVE ou dois registros WORM duplicados, ou `server.ts` fica grande demais e uma edição substitui bloco errado (cicatriz anterior da Fase 14!).
- **Ação:** Exigir `idempotencyKey` em entradas/saídas RENAVE, usar `UNIQUE (empresa_id, idempotency_key)` e concentrar toda a lógica fora de `server.ts` (apenas 1 dispatcher limpo `handleRenaveDealerRoutes(req, res, ctx)`).
- **Reação:** Conflito de idempotência ou tentativa de alterar chassi/CPF após status `TRANSFERIDO`.
- **Contra-ação:** Retornar o protocolo original em retry idempotente (`200`) e retornar `409` claro com mensagem regulatória se tentar editar após `TRANSFERIDO`.
- **Modos de falha prováveis:** Tenant `FROTA` conseguir chamar `/api/renave-dealer/*`; cálculo de margem líquida com centavos em float (erro de arredondamento); falha na cadeia WORM.
- **Como detectar:** Usar estritamente inteiros em centavos (`*_cents`) + teste automatizado `FROTA` → `403` + verificação `auditChainValid === true`.
- **Como recuperar:** Corrigir handler isolado em `renave-dealer-pg.ts` sem risco às rotas `FROTA`.
- **Critérios de saída:** Suíte `fase19` + `86/86` antigos verdes, cadeia WORM íntegra, `tsc --noEmit` exit `0`.
- **Critérios de aborto:** Quebra de qualquer rota do perfil `FROTA` ou vazamento de perfil não resolvido em 2 tentativas.
- **Orçamento da fase:**
  - tokens: 55k
  - chamadas: 22
  - tempo: 35 min
  - tentativas: 2
- **Despacho (subagente, modelo, permissão, esforço):**
  ```yaml
  o_que: Backend completo /api/renave-dealer/* (Estoque, Consignação, Venda/ATPV-e, Alertas)
  pior_passo: Máquina de estados RENAVE + idempotência + cálculo de margem em centavos + WORM
  subagente: executor
  model: flash
  enableWriteTools: true
  esforco: high
  risco: Alto (regras financeiras, fiscais e de compliance CONTRAN)
  ```

---

### Fase R3 — Interface Dual-Profile (`App.tsx` + `RepOneSidebar`) e 4 Telas Dedicadas de Garagem & Concessionária
- **Objetivo:** Fazer o frontend se adaptar automaticamente ao `businessProfile` da empresa logada, entregando um painel 100% voltado para garagens e concessionárias sem alterar 1 pixel da experiência do perfil `FROTA`.
- **O que será feito:**
  - Atualizar `apps/web/src/App.tsx`: ler `session.company.businessProfile`:
    - `'FROTA'` → menu e tela inicial exatamente iguais a hoje (`control-tower`).
    - `'GARAGEM_RENAVE'` → menu 100% de garagem/concessionária (Painel RENAVE, Estoque & Entradas, Consignação Eletrônica, Vendas & ATPV-e, Mapa 27 UFs, Cofre e-CNPJ A1, WhatsApp, Alertas 30d, Auditoria WORM, Usuários/Despachantes) e tela inicial `renave-dealer-dashboard`.
    - `'HIBRIDO'` → ambos os grupos no sidebar com seletor rápido.
  - Criar 4 views seguindo o Design System oficial (dark premium, full-width, 2 abas padrão AduanExp):
    1. `RenaveDealerDashboardView.tsx` (KPIs de estoque/consignados/ATPV-e 30d/gravames + semáforo de credenciamento CREDENCIA/CNAE/A1/Integradora + fila de urgência);
    2. `RenaveStockEntryView.tsx` (Grid de estoque + Aba 2 Entrada Usado/0km/Próprio com validador instantâneo de chave NF-e 44d e correção cadastral pré-envio);
    3. `RenaveConsignmentView.tsx` (Grid de consignados + Aba 2 Contrato Eletrônico Res. 1.026/2026 + Devolução/Distrato com NF-e);
    4. `RenaveSaleExitView.tsx` (Grid de vendas + Aba 2 Saída/ATPV-e com simulador de margem líquida em tempo real, trava de gravame e botão *"Enviar Link WhatsApp ao Comprador"*).
  - Build com `node node_modules/vite/bin/vite.js build apps/web --emptyOutDir=false` + `tsc --noEmit`.
- **O que NÃO será feito:** Não alterar `ControlTower.tsx`, `FleetScaleAndDocsView.tsx`, `TcoOperationsView.tsx` nem o layout do perfil `FROTA`.
- **Suposição otimista:** Build Vite passa limpo, ambos os perfis renderizam sem erro de console e a UI fica 100% fiel ao padrão visual aprovado.
- **Suposição pessimista:** Erro `EPERM` no SMB `S:\` durante `vite build` (cicatriz conhecida) ou acoplamento implícito de `App.tsx` chamando `fetchControlTowerOverviewApi` para tenant `GARAGEM_RENAVE` (que retornaria dados de frota desnecessários).
- **Ação:** Condicionar o carregamento inicial em `App.tsx` ao `businessProfile` (para `GARAGEM_RENAVE`, chamar `/api/renave-dealer/dashboard`; para `FROTA`, manter `fetchControlTowerOverviewApi`) e sempre passar `--emptyOutDir=false` no build.
- **Reação:** Erro de TypeScript em `ActiveView` union ou `EPERM` no `dist/`.
- **Contra-ação:** Expandir `ActiveView` de forma aditiva e usar `--emptyOutDir=false` (matando daemon antigo só se houver lock de arquivo).
- **Modos de falha prováveis:** Menu de transportadora vazando para usuário de garagem; texto técnico/inglês cru aparecendo na tela do vendedor.
- **Como detectar:** Teste automatizado + conferência visual no navegador logando com 1 CNPJ `FROTA` e 1 CNPJ `GARAGEM_RENAVE`.
- **Como recuperar:** Corrigir mapeamento de categorias em `App.tsx` sem mexer nos componentes `FROTA`.
- **Critérios de saída:** `tsc --noEmit` exit `0`, `vite build --emptyOutDir=false` exit `0`, `86/86` + `fase17`–`fase19` verdes, e verificação visual dos 2 perfis.
- **Critérios de aborto:** Qualquer regressão visual ou de build no perfil `FROTA` não corrigida em 2 tentativas.
- **Orçamento da fase:**
  - tokens: 60k
  - chamadas: 24
  - tempo: 40 min
  - tentativas: 2
- **Despacho (subagente, modelo, permissão, esforço):**
  ```yaml
  o_que: Interface Dual-Profile + 4 telas dedicadas de Garagem & Concessionária RENAVE
  pior_passo: Orquestração condicional de estado/menu em App.tsx sem quebrar perfil FROTA
  subagente: executor
  model: flash
  enableWriteTools: true
  esforco: high
  risco: Médio (regressão de UI no perfil FROTA se estado compartilhado vazar)
  ```

---

### Fase R4 — Link Público Zero-App do Comprador/Consignante, IRIS Conhecimento RENAVE 2026 e Seed Tenant Demo Garagem
- **Objetivo:** Fechar a experiência ponta a ponta da garagem com link WhatsApp sem login para o comprador confirmar a venda/ATPV-e, atualizar o conhecimento da IRIS Fase A com o pacote regulatório RENAVE 2026 e criar 1 tenant de homologação `GARAGEM_RENAVE` com carros reais de demonstração.
- **O que será feito:**
  - Estender `/m/:token` (sem quebrar indicação NIC de motoristas) para reconhecer tokens `renave_sale` e `renave_consignment`, exibindo página mobile limpa (`390px`) onde o comprador/proprietário valida os últimos 4 dígitos do CPF/CNPJ, confere placa/chassi/valor e confirma a operação gravando prova WORM (IP, User-Agent, NTP.br, SHA-256).
  - Enriquecer o contexto local da IRIS Fase A (`apps/api/src/infra/iris-phase-a.ts`) com as regras do `manual-renave.txt` e Res. CONTRAN 1.026/2026 (CNAE principal, 27 UFs, consignação, gravame, prazo 30d, Art. 330 CTB) mantendo `tools: []` (sem inventar números).
  - Criar script `scripts/seed-homolog-garagem.mjs` provisionando um 2º tenant demo (`ramo_negocio = 'GARAGEM_RENAVE'`, CNAE `4511-1/02`, UF `SP`) com 5 veículos de passeio/SUV (2 em estoque próprio, 2 consignados, 1 vendido aguardando confirmação ATPV-e).
  - Criar suíte `tests/integration/fase20-renave-zero-app-and-e2e.test.mjs`.
- **O que NÃO será feito:** Não alterar o tenant `135` (`FROTA`), não escrever em `T:\IRIS Global\softham-corpus` sem `"pode"` explícito.
- **Suposição otimista:** Link `/m/:token` funciona tanto para motorista (`FROTA`) quanto para comprador (`GARAGEM_RENAVE`) com isolamento total.
- **Suposição pessimista:** Colisão de formato de token ou vazamento de dados do vendedor na página pública do comprador.
- **Ação:** Prefixar tipo de escopo no registro do token no banco (`token_kind: 'NIC_DRIVER' | 'RENAVE_BUYER' | 'RENAVE_CONSIGNOR'`) e retornar estritamente os campos mínimos necessários (mascarando CPF/CNPJ).
- **Reação:** Token expirado ou já confirmado clicado novamente.
- **Contra-ação:** Tela amigável de comprovante já confirmado (idempotente) ou aviso de link expirado.
- **Modos de falha prováveis:** Quebrar o fluxo `/m/:token` do motorista; IRIS inventar contagem de estoque.
- **Como detectar:** Rodar `fase11-scale-settle-docs`, `fase14-local-deploy-unified` e `fase20` juntos + testes de fronteira da IRIS.
- **Como recuperar:** Reverter roteamento do componente público para fallback estrito por `token_kind`.
- **Critérios de saída:** Todas as suítes (`86` antigas + `fase17`–`fase20`) passando, tenant demo Garagem navegável em `http://127.0.0.1:4000/`, zero impacto no tenant `135` (`FROTA`).
- **Critérios de aborto:** Qualquer quebra no `/m/:token` de motoristas ou exposição de dado sensível em rota pública.
- **Orçamento da fase:**
  - tokens: 45k
  - chamadas: 18
  - tempo: 30 min
  - tentativas: 2
- **Despacho (subagente, modelo, permissão, esforço):**
  ```yaml
  o_que: Zero-App Comprador/Consignante + IRIS RENAVE 2026 + Seed Tenant Demo Garagem
  pior_passo: Segurança e mascaramento de dados na rota pública /m/:token sem quebrar fluxo NIC
  subagente: executor
  model: flash
  enableWriteTools: true
  esforco: medium
  risco: Alto (rota pública sem login e privacidade LGPD de CPF/CNPJ)
  ```

---

### Fase R5 — Auditoria Adversarial (`revisor` pro), Homologação SERPRO/Integradora e Piloto com 3 Garagens
- **Objetivo:** Auditar adversariamente todo o código novo (RLS, perfil `403`, NF-e, CNAE, A1, WORM, LGPD) e realizar o cutover real com integradora autorizada SENATRAN + 3 garagens piloto.
- **O que será feito:**
  - Rodar auditoria adversarial obrigatória com subagente `revisor` (`EnableWriteTools: false`, `Model: "pro"`).
  - Receber credenciais reais pelo cano opaco (`CRED-R01` a `CRED-R04` no `ledger-v2-renave.md`): credenciamento SERPRO Homologação + contrato/API Key da Integradora parceira (`D-09`) + e-CNPJ A1 de garagem piloto.
  - Validar 1 ciclo completo real em homologação (Entrada → Consignação → Saída/ATPV-e) e acompanhar 3 garagens piloto.
- **O que NÃO será feito:** Não abrir venda em massa nem fazer deploy em produção antes da auditoria adversarial aprovada e do `"pode"` explícito do Hamilton.
- **Suposição otimista:** Integradora parceira homologa em 1 semana e as 3 garagens registram entradas/saídas em minutos sem cartório.
- **Suposição pessimista:** Payload real da integradora diverge do contrato `RenavePartnerPort` ou o CNAE de uma garagem piloto está como secundário no cartão CNPJ.
- **Ação:** Isolar qualquer diferença de payload exclusivamente dentro do adaptador da integradora (`renave-partner-adapter.ts`) e rodar o validador de CNAE da tela inicial antes do credenciamento.
- **Reação:** Rejeição `422` da integradora ou instabilidade do Detran estadual.
- **Contra-ação:** Exibir `mensagemParaUsuarioFinal` na tela, manter retry idempotente e preservar protocolo/WORM intactos.
- **Modos de falha prováveis:** Queda da integradora; certificado A1 vencido; atraso > 30 dias na notificação.
- **Como detectar:** Healthcheck da integradora + alertas automáticos de prazo + checklist de smoke test pós-deploy.
- **Como recuperar:** Troca de integradora via `RenavePartnerPort` (muito abaixo do teto legal de 60 dias) e rollback imediato se necessário.
- **Critérios de saída:** Auditoria adversarial aprovada sem achados críticos, 1 ciclo real homologado, 3 garagens piloto operando.
- **Critérios de aborto:** Qualquer achado crítico de segurança/RLS/isolamento não mitigado ou violação da Res. 1.026/2026.
- **Orçamento da fase:**
  - tokens: 40k
  - chamadas: 15
  - tempo: 30 min (auditoria) + janela de homologação externa
  - tentativas: 2
- **Despacho (subagente, modelo, permissão, esforço):**
  ```yaml
  o_que: Auditoria adversarial de segurança/RLS/RENAVE + Cutover Homologação Integradora
  pior_passo: Refutação adversarial de isolamento cross-tenant, cross-profile e conformidade CONTRAN 1.026
  subagente: revisor
  model: pro
  enableWriteTools: false
  esforco: high
  risco: Crítico (produção real, dados fiscais, multi-tenant e responsabilidade legal Art. 330 CTB)
  ```

---

## 8. Tabela Mestra de Riscos (`R-19` a `R-32`)

| Código | Descrição do Risco | Prob. | Impacto | Como Detectar | Como Recuperar | Quando Parar | Quem Decide |
|---|---|---|---|---|---|---|---|
| `R-19` | Regressão nos `86` testes ou nas `21` tabelas do perfil `FROTA` | Média | Crítico | Rodar `node --test` completo ao fim de cada fase | Reverter apenas o diff da fase atual (tag `v1.0-frotas-baseline`) | Qualquer teste antigo falhar | Gerente / Hamilton |
| `R-20` | Vazamento entre perfis (`FROTA` acessando `/api/renave-dealer/*` ou vice-versa) | Média | Crítico | Teste negativo automatizado `FROTA` → `403` e `GARAGEM_RENAVE` → `403` | Reforçar `requireBusinessProfile` em todas as rotas de negócio | Qualquer resposta `200` indevida | Gerente |
| `R-21` | Vazamento cross-tenant nas 4 novas tabelas RENAVE | Baixa | Crítico | Query `pg_class` (`25/25` `RLS+FORCE`) + teste com 2 CNPJs simultâneos | Aplicar `ENABLE + FORCE RLS` + policy `frotas.app_empresa_id()` | Qualquer linha cruzada | Gerente / Hamilton |
| `R-22` | Aceitar CNAE de comércio como secundário ou aceitar `7490-1/04` | Alta | Alto | Testes negativos com `7490-1/04` e CNAE secundário | Bloquear na validação de `legal_entities` (salvo exceção ITE) | Validador deixar passar | Gerente |
| `R-23` | Enviar operação RENAVE Usados para UF não aderida (`RJ`, `DF`, `CE` etc.) | Média | Alto | Checagem obrigatória em `public.uf_capabilities` antes do envio | Rotear automaticamente para fluxo `ATPV-e Digital` | Envio RENAVE em UF `NOT_ADHERED` | Gerente |
| `R-24` | Liberar venda/saída com gravame ativo ou multa aberta no veículo | Média | Alto | Trava obrigatória no backend `renave-dealer-pg.ts` | Exigir baixa de gravame/quitação antes de liberar status `VENDIDO` | Venda passar com gravame ativo | Gerente / Hamilton |
| `R-25` | Chave NF-e (44 dígitos) inválida ou divergente do SPED | Alta | Alto | Validador módulo 11 + conferência de tamanho/modelo `55` | Rejeitar com `422` amigável antes de transmitir à integradora | Chave inválida persistida | Gerente |
| `R-26` | Atraso na escrituração (Art. 330 §3º CTB — mesmo dia) ou > 30d na venda | Média | Alto | Robô `renave-dealer-alerts.ts` monitorando fila diariamente | Disparar alerta crítico no painel e WhatsApp do gerente da loja | Pendência > 24h sem alerta | Hamilton |
| `R-27` | Operação RENAVE disparada com e-CNPJ A1 vencido (Art. 30 CONTRAN) | Baixa | Crítico | Gate obrigatório `valid_to > now_ntp()` no `renave-partner-adapter.ts` | Bloquear envio (`403`) + alerta preventivo 60/30/15/7/1d | Chamada passar vencida | Gerente |
| `R-28` | Indisponibilidade ou lock-in de Integradora RENAVE parceira | Média | Alto | Healthcheck da porta `RenavePartnerPort` | Trocar adaptador mantendo domínio intacto (prazo legal <= 60 dias) | Indisponibilidade > 24h | Hamilton |
| `R-29` | Erro `422 mensagemParaUsuarioFinal` da integradora/SERPRO engolido | Média | Médio | Testes de contrato no `error-mapper.ts` | Exibir mensagem oficial traduzida + gravar `logIdRastreabilidade` | Erro genérico `500` na UI | Gerente |
| `R-30` | Confusão de marca/UX (vendedor de garagem vendo termos de transportadora) | Média | Médio | Revisão visual no navegador logado como `GARAGEM_RENAVE` | Isolar 100% os textos, menus e KPIs por `businessProfile` | Termo `NIC`/`Caminhão` na tela da loja | Gerente |
| `R-31` | Vazamento de API Key da Integradora ou `.pfx` em log/Git/chat | Baixa | Crítico | Cifrar em AES-256-GCM no banco + revisão `git diff --cached` | Revogar/rotacionar chave imediatamente | Qualquer segredo exposto | Hamilton |
| `R-32` | Falha de build Vite no SMB `S:\` (`EPERM`) ou quoting PowerShell 5.1 | Alta | Baixo | Usar sempre `--emptyOutDir=false` e scripts `.mjs`/`.py` sem `python -c` complexo | Limpar handle / usar `--emptyOutDir=false` | Build falhar 2x seguidas | Gerente |

---

## 9. Unknown Unknowns (Mapa de Incerteza)
- **Known Knowns:** Res. CONTRAN 1.026/2026, 1.027/2026 e 1.032/2026; Portaria SENATRAN 417/2026 (R$ 5,48/operação); 11 UFs ativas / 3 homologação / 13 ATPV-e; vedação de software house como integradora direta; arquitetura `renave.frotas` RLS+FORCE com 21 tabelas e 86 testes verdes.
- **Known Unknowns:** Qual integradora parceira o Hamilton vai contratar na Fase R5 (`D-09`); qual o formato exato de webhook/API proprietária dessa integradora; se a marca comercial da garagem ficará no domínio atual ou próprio (`D-08`); quando integraremos emissão automática de NF-e via MeuDFe (`D-10`).
- **Unknown Knowns (conhecimento tácito da casa):** Cicatriz de `edit_file` amplo em `server.ts` (sempre extrair módulos novos para arquivos próprios); SMB `S:\` exige `--emptyOutDir=false` no Vite; PowerShell 5.1 não aceita `&&`/`||` nem aspas complexas em inline commands; `frotas_app` nunca pode ter privilégio de superuser/bypass RLS.
- **Unknown Unknowns:** Portarias estaduais de Detrans que mudem uma UF de `HOMOLOGATION` para `ACTIVE` (por isso `public.uf_capabilities` é dado em tabela, nunca hardcoded); regras comerciais/preços mínimos e máximos de integradoras que a SENATRAN venha a publicar em portaria complementar.

---

## 10. Armadilhas de Ferramentas, APIs e Ambiente (Antigravity / Windows)
1. **SaveInCloud PostgreSQL (`renave`):** Migrations rodam como `webadmin`; API roda como `frotas_app`. Sempre testar com `frotas_app` + `SET LOCAL app.empresa_id`.
2. **Vite no Windows SMB (`S:\`):** Sempre usar `node node_modules/vite/bin/vite.js build apps/web --emptyOutDir=false` e `node node_modules/typescript/bin/tsc --noEmit`.
3. **PowerShell 5.1:** Usar `;` e `$LASTEXITCODE`, nunca `&&` ou `||`.
4. **Subagentes Antigravity:** Planejamento no `Orchestrator`/`pro`; execução de cada fase `R0`–`R4` em `flash` com spec fechada; auditoria crítica da Fase R5 obrigatoriamente em `revisor` (`Model: "pro"`, `EnableWriteTools: false`).

---

## 11. Instruções para Executor Frio e Comandos Prontos
Qualquer subagente executando a Metade 2 deve:
1. Confirmar que **todas as decisões `D-07` a `D-12`** estão aprovadas e registradas no `ledger-v2-renave.md`.
2. Ler este `war-game-v2-dual-profile-renave.md`, `ledger-v2-renave.md` e `success-v2-renave.md` completos.
3. Executar **somente a fase autorizada**, respeitando "O que NÃO será feito" e o orçamento da fase.
4. Ao final de cada fase, rodar obrigatoriamente `tsc --noEmit` + `node --test` (garantindo `86/86` antigos + novos verdes) e **parar** com relatório curto.

### Comandos Prontos
- **Iniciar Fase R0:** *"Leia `project-war-game/war-games/war-game-v2-dual-profile-renave.md`, `ledger-v2-renave.md` e `success-v2-renave.md`. Não replaneje. Execute somente a Fase R0. Não avance sem autorização. Se encontrar falha, consulte a Tabela Mestra de Riscos antes de improvisar. Pare ao final e entregue relatório curto."*
- **Próxima Fase:** *"Execute somente a próxima fase aprovada no `war-game-v2-dual-profile-renave.md`. Não pule critérios de saída. Mantenha 86/86 testes antigos verdes. Pare ao final."*
- **Travamento:** *"A execução travou. Consulte `war-game-v2-dual-profile-renave.md`, Tabela Mestra de Riscos e `ledger-v2-renave.md`. Explique qual risco ocorreu, qual sinal apareceu, qual contra-ação recomenda e se devemos continuar, abortar ou voltar ao estrategista."*
- **Auditoria Adversarial (`revisor` read-only `Model: "pro"`):** *"Audite a implementação das Fases R0 a R4 com postura adversarial (`EnableWriteTools: false`). Não edite arquivos. Procure vazamento cross-tenant, vazamento entre perfis `FROTA`/`GARAGEM_RENAVE`, falhas em validação de CNAE/NF-e/Art. 30, regressão nos 86 testes e exposição de segredos. Entregue lista objetiva de achados com evidência."*

---

## 12. Próxima Ação Humana Recomendada (GATE DE ENTRADA DA METADE 2)
Antes de executar qualquer código ou migration, o **Hamilton** precisa aprovar as 6 decisões estratégicas **`D-07` a `D-12`** no [ledger-v2-renave.md](../ledger-v2-renave.md).
