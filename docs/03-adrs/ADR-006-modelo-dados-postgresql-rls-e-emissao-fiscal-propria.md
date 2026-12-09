# ADR-006 — PostgreSQL Schema Único (`frotas`) + `RLS + FORCE` (Padrão QuickCash v2 / RepGo) e Fronteira Fiscal com MeuDFe

- **Status:** Aceita (Revisão 3 — alinhada ao modelo `E3` em produção no QuickCash v2 / RepGo na SaveInCloud)
- **Data:** 2026-12-09
- **Decisores:** Hamilton (Direção SoftHam Sistemas) / Gerência de Projeto

> **Histórico de revisão:**
> - **Revisão 1:** schema único com RLS simples e emissor NF-e próprio.
> - **Revisão 2 (2026-12-08):** schema-per-tenant (modelo antigo de TyresControl/MeuDFe).
> - **Revisão 3 (2026-12-09):** após revisão conjunta com o Hamilton do modelo evoluído em produção no **QuickCash v2** (`E3` na SaveInCloud desde 2026-08-07), adotamos **Schema Único `frotas` + `RLS + FORCE` + role sem privilégio `frotas_app` + FKs compostas anti-cross-tenant**, mantendo a fronteira fiscal com o MeuDFe para a Fase 2.

## Contexto

O SoftHam Frotas 360 precisa escalar para centenas de frotas corporativas com onboarding em minutos, fila única de webhooks SERPRO e-Frotas (`< 1s`) e links Zero-App para motoristas (`/m/:token`). No modelo *schema-per-tenant*, cada novo cliente exigiria DDL e cada migration precisaria rodar em N schemas. O QuickCash v2 e o RepGo já provaram em produção (`E3`) na SaveInCloud um modelo de **Schema Único + `RLS + FORCE`** com 4 trancas de segurança no próprio motor do PostgreSQL 16.

## Decisão

1. **Banco `renave` (SaveInCloud) com Schema Único `frotas` + `RLS + FORCE`:**
   - **Porteiro compartilhado:** banco separado `salesmasters_master`, tabela `public.empresas` (respeitando `status = 'ATIVO'` e `bloqueio_ativo = 'N'`, `char(1)`). Resolve `CNPJ → empresa_id` (`INTEGER = empresas.id`).
   - **Tabela espelho `frotas.empresa`** + `empresa_id INTEGER NOT NULL` em 100% das tabelas de domínio (suportando múltiplos CNPJs por conta em `frotas.legal_entities`).
   - **Helper fail-closed `frotas.app_empresa_id()`:** lê `nullif(current_setting('app.empresa_id', true), '')::integer`. Sem contexto retorna `NULL` → `empresa_id = NULL` é sempre falso → **zero linhas**.
   - **4 Trancas de Isolamento:**
     1. `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` em 100% das 11 tabelas do schema `frotas`;
     2. **Dois papéis obrigatórios:** `webadmin` (somente migrations/provisionamento — proibido servir requests HTTP pela guarda de boot `assertNonPrivilegedDbRole`) e **`frotas_app`** (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`);
     3. **FKs compostas anti-cross-tenant** `(empresa_id, col) REFERENCES pai(empresa_id, id)` fechando o oráculo de existência cruzada (já que FK simples bypassa RLS);
     4. **Transação por query (`withTenantContext`):** `BEGIN` → `SET LOCAL search_path TO frotas, public` → `SELECT set_config('app.empresa_id', $1, true)` → `COMMIT`/`ROLLBACK` (nunca gruda tenant na conexão do pool).
   - **WORM garantido no motor PostgreSQL:** `frotas_app` recebe apenas `SELECT, INSERT` em `frotas.audit_events` (sem `UPDATE` nem `DELETE`).
   - Tabelas de referência nacional (`public.uf_capabilities`, `public.schema_migrations`) permanecem em `public`.
2. **Fronteira fiscal na Fase 1 e Fase 2:**
   - **Fase 1:** nenhuma emissão de NF-e/CT-e/MDF-e é construída no Frotas 360.
   - **Fase 2 (Desmobilização):** integração fiscal com o **MeuDFe** (`base_dfe`) ou gateway dedicado será decidida por War Game específico antes de qualquer código.

## Consequências

- **Positivas:** 1 migration única em segundos; onboarding de novo cliente com 1 `INSERT`; fila única `efrotas_webhook_inbox` para todas as frotas; isolamento enforced pelo PostgreSQL 16; 100% compatível com o novo padrão `E3` da casa (QuickCash/RepGo) e futura IRIS Fase B (`security_invoker = true`).
- **Compromissos assumidos:** manter a guarda de boot `assertNonPrivilegedDbRole` ativa (nunca subir a API como `webadmin` em produção) e manter FKs compostas em todas as novas tabelas de domínio.
