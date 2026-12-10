# Modelo de Dados e Estratégia Multi-Tenant — SoftHam Frotas 360

> [!WARNING]
> **Documento histórico (parcialmente desatualizado em 2026-12-10):** a implementação vigente usa `empresa_id INTEGER` + `set_config('app.empresa_id', ...)` no banco `renave` (SaveInCloud, schema único `frotas`, `26/26` tabelas com `RLS + FORCE`, papel `frotas_app`), com Migrations `001` a `010` em `database/migrations/` e runner versionado `scripts/run-migrations.mjs`. Consulte [ADR-006 rev. 3](../03-adrs/ADR-006-modelo-dados-postgresql-rls-e-emissao-fiscal-propria.md) e [ADR-007](../03-adrs/ADR-007-cadastro-empresa-e-catalogo-nichos.md) como fonte de verdade.

O banco de dados principal do **SoftHam Frotas 360** roda em **PostgreSQL 16** dentro da região brasileira (`sa-east-1`), utilizando schema único compartilhado protegido por **Row-Level Security (RLS)** em todas as tabelas de negócio. A DDL inicial pronta para revisão e evolução por migrações encontra-se em [database/schema/001_initial_schema.sql](../../database/schema/001_initial_schema.sql).

## Hierarquia Multi-Tenant (Grupo Econômico -> CNPJs)

Frotas corporativas e locadoras frequentemente operam com múltiplos CNPJs dentro do mesmo grupo econômico: uma matriz de operação, filiais regionais e uma empresa dedicada à revenda de seminovos (com CNAE principal de comércio de veículos exigido pelo Art. 7º da Resolução CONTRAN nº 1.026/2026).

Para suportar esse cenário sem duplicar logins, o modelo separa `tenants` (conta contratante do SaaS) de `legal_entities` (CNPJs pertencentes ao tenant). Cada entidade legal guarda seu CNAE principal, UF de inscrição, status no Credencia/e-Frotas e elegibilidade automática para RENAVE.

## Isolamento rígido por Row-Level Security (RLS)

Toda tabela de domínio contém a coluna `tenant_id UUID NOT NULL`. O usuário de banco usado pela aplicação (`app_runtime`) não possui privilégio `BYPASSRLS`. Antes de executar qualquer transação, o middleware de persistência injeta a variável de sessão:

```sql
SET LOCAL app.current_tenant_id = '<uuid-do-tenant-autenticado>';
```

Mesmo que uma consulta SQL esqueça o filtro `WHERE tenant_id = ...`, o motor do PostgreSQL impede leitura ou alteração de linhas pertencentes a outro cliente.

## Mapa de tabelas principais

| Grupo | Tabelas | Finalidade |
| --- | --- | --- |
| Identidade e Cofre | `tenants`, `legal_entities`, `users`, `certificates_a1` | Contas SaaS, CNPJs com CNAE, RBAC e certificados A1 cifrados via KMS com alerta de vencimento |
| Frota e Motoristas | `vehicles`, `drivers`, `vehicle_driver_assignments` | Cadastro próprio de veículos, motoristas, CNH e histórico exato de quem conduzia a placa em cada data/hora |
| Compliance e-Frotas | `efrotas_webhook_inbox`, `vehicle_documents`, `vehicle_restrictions` | Recepção `<1s` de webhooks SERPRO, CRLV-e digital e restrições RENAJUD/gravame/recall |
| Multas SNE e NIC | `fines`, `fine_nic_workflows` | Autuações RENAINF, cálculo de desconto SNE 40%, prazo de indicação de condutor e aceite digital no app mobile |
| Operação e TCO | `vehicle_checklists`, `maintenance_orders`, `fuel_records` | Vistoria fotográfica mobile, manutenção, abastecimento e cálculo contínuo de TCO/km |
| Desmobilização e Fiscal | `uf_capabilities`, `demobilization_cases`, `fiscal_invoices` | Capacidade das 27 UFs, esteira RENAVE/ATPV-e e NF-e própria (ativo/estoque/saída) |
| Financeiro e Auditoria | `payment_batches`, `audit_events` | Pagamentos em lote de SNE/IPVA, faturamento transparente e trilha append-only particionada por ano |

## Trilha imutável de 5 anos e LGPD

A tabela `audit_events` é particionada por intervalo anual (`audit_events_2026`, `audit_events_2027`, até 2032+) e possui permissão apenas de `INSERT` e `SELECT` para o papel da aplicação. Cada linha armazena `ntp_timestamp_utc`, `prev_hash` e `event_hash` (SHA-256) encadeados por tenant, além de exportação diária para S3 Object Lock em modo Compliance por 1.830 dias.

Para cumprir simultaneamente a LGPD e a retenção regulatória de 5 anos, dados pessoais sensíveis de motoristas (como CPF e CNH) ficam separados das chaves técnicas de auditoria, permitindo anonimização após o prazo legal sem quebrar a integridade dos hashes históricos.
