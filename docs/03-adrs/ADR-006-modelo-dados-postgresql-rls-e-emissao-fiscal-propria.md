# ADR-006 — PostgreSQL 16 Multi-Tenant (RLS) e Emissão Fiscal NF-e Standalone

- **Status:** Aceita
- **Data:** 2026-12-08

## Contexto

O SoftHam Frotas 360 atenderá centenas de empresas simultaneamente, muitas delas com grupos econômicos compostos por múltiplos CNPJs (matriz, filiais e eventual loja de seminovos). Além disso, por ser independente (ADR-001), o sistema precisa emitir NF-e de venda de ativo imobilizado e de entrada/saída de estoque veicular sem depender de outros aplicativos da SoftHam.

## Decisão

1. **Banco relacional único com isolamento rígido via RLS:** adotar **PostgreSQL 16** com hierarquia `tenants` (conta/grupo econômico) -> `legal_entities` (CNPJs). Todas as tabelas de domínio carregam `tenant_id NOT NULL` e políticas nativas de **Row-Level Security (RLS)** vinculadas à variável de sessão transacional `app.current_tenant_id`.
2. **Emissão fiscal NF-e via porta própria (`FiscalNfePort`):** o módulo `fiscal-nfe` encapsula regras de CFOP veicular (venda de ativo imobilizado, compra para revenda, saída de estoque RENAVE) e conecta a um gateway fiscal de mercado (como Nuvem Fiscal ou Focus NFe) por adaptador intercambiável, armazenando XML autorizado, DANFE PDF e protocolo SEFAZ no bucket próprio por 5 anos.

## Consequências

- **Positivas:** custo de operação previsível de banco único com garantia de isolamento no motor do PostgreSQL (mesmo diante de erro de filtro `WHERE` na aplicação); desmobilização 100% autossuficiente sem manter motor próprio de contingência SEFAZ das 27 UFs.
- **Compromissos assumidos:** todas as conexões de aplicação e worker devem executar consultas dentro de um helper transacional que injeta `SET LOCAL app.current_tenant_id` antes de qualquer query.
