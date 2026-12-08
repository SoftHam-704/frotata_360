# ADR-006 — PostgreSQL Schema-per-Tenant (Padrão da Casa) e Fronteira Fiscal com MeuDFe

- **Status:** Aceita (Revisão 2 — alinhada ao padrão E3/E4 da SoftHam)
- **Data:** 2026-12-08
- **Decisores:** Hamilton (Direção SoftHam Sistemas) / Gerência de Projeto

> **Histórico de revisão:** a Revisão 1 propôs schema único com Row-Level Security (`app.current_tenant_id`) e emissor NF-e próprio. Em **2026-12-08**, o Hamilton aprovou (`D-01` e `D-02`) o alinhamento ao padrão comprovado em produção na SoftHam (RepOne, TyresControl, MeuDFe) e o adiamento da parte fiscal para a Fase 2.

## Contexto

Os produtos em produção na SoftHam (`basetyres` no TyresControl e `base_dfe` no MeuDFe, espelhando o RepOne — `E3`/`E4`) utilizam **isolamento físico por schema PostgreSQL (schema-per-tenant)** coordenado pelo porteiro compartilhado `salesmasters_master.empresas` e `SET LOCAL search_path` por transação. Adotar um modelo divergente (RLS em schema único) criaria atrito operacional, risco de erro humano e incompatibilidade com as ferramentas e playbooks da IRIS (`PLY-006`). Além disso, a Fase 1 do Frotas 360 foca em multas e compliance de frota circulante, não havendo emissão de NF-e nesta fase.

## Decisão

1. **Banco dedicado com Schema-per-Tenant (`basefrotas`):**
   - Cada empresa cliente (tenant) possui seu próprio schema PostgreSQL dentro de `basefrotas`, resolvido no login/requisição pelo porteiro `salesmasters_master.empresas` (respeitando `status = 'ATIVO'` e `bloqueio_ativo`).
   - Toda consulta de negócio roda dentro de um helper transacional obrigatório que executa `SET LOCAL search_path TO <tenant_schema>, public`, impedindo vazamento de `search_path` entre requisições no pool de conexões `pg`.
   - Tabelas de referência nacional compartilhadas (como `uf_capabilities`) residem no schema `public`.
   - Tabelas de domínio do tenant suportam múltiplos CNPJs (`legal_entities`) para grupos econômicos (matriz + filiais) dentro do mesmo schema do cliente.
2. **Fronteira fiscal na Fase 1 e Fase 2:**
   - **Fase 1:** nenhuma emissão de NF-e/CT-e/MDF-e é construída no Frotas 360.
   - **Fase 2 (Desmobilização):** quando o módulo de venda/desmobilização for ativado, a decisão entre encaminhamento/integração via contrato interno com o **MeuDFe** (`base_dfe` / ACBr API REST) ou gateway fiscal dedicado passará por War Game específico antes de qualquer código.

## Consequências

- **Positivas:** 100% compatível com o padrão operacional, backups por cliente, controle do porteiro e futura IRIS Fase B (views `v_iris_*` + role read-only) da SoftHam; elimina risco de duplicação prematura do MeuDFe.
- **Compromissos assumidos:** migrações de schema devem rodar via runner multi-schema automatizado (aplicando em todos os schemas ativos do `basefrotas`); nunca usar `SET search_path` fora de transação no pool `pg`.
