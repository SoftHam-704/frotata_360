# Camada de Banco de Dados — SoftHam Frotas 360

Esta pasta concentra o esquema relacional base em **PostgreSQL 16** (`schema/`), as futuras migrações versionadas (`migrations/`) e os dados iniciais de referência (`seeds/`).

## Regras obrigatórias de banco

1. **Multi-Tenancy por Row-Level Security (RLS):** todas as tabelas de negócio possuem `tenant_id UUID NOT NULL` e política RLS ativa vinculada a `current_setting('app.current_tenant_id', true)::uuid`.
2. **Papel restrito em runtime:** o usuário `app_runtime` nunca recebe `SUPERUSER` nem `BYPASSRLS`, e possui apenas `INSERT` e `SELECT` sobre `audit_events`.
3. **Auditoria de 5 anos:** `audit_events` é particionada anualmente (`audit_events_2026` em diante) para retenção legal e exportação diária imutável (S3 Object Lock WORM).
4. **Conformidade de UF:** a tabela global `uf_capabilities` orienta o roteamento dinâmico entre RENAVE Usados e ATPV-e Digital nas 27 unidades federativas sem necessidade de novo deploy quando novos DETRANs aderirem.
