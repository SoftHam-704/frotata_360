# Especificação DDL & Roteiro de Aplicação — Migration 010 (Fase N2)

- **Migration:** `database/migrations/010_frotas_company_profile_niches.sql`
- **Reversão:** `database/migrations/010_frotas_company_profile_niches.down.sql`
- **Executor versionado:** `scripts/run-migrations.mjs` (`public.schema_migrations`)
- **Decisões atendidas:** D-13, D-14, D-20, D-23 (todas aprovadas conforme opção `(a)`).

---

## 1. Invariantes de Segurança e Compatibilidade

1. **100% aditiva:** nenhum `DROP`, `RENAME` ou alteração de tipo em colunas existentes (`business_profile`, `dealer_cnae_principal`, `dealer_uf`, `cnpj`, `legal_name`, `uf`, `primary_cnae` permanecem intactos).
2. **RLS + FORCE preservado:** nenhuma tabela nova foi criada; as 26 tabelas de `frotas` mantêm `ENABLE` + `FORCE ROW LEVEL SECURITY`.
3. **Ordem segura:** `ADD COLUMN` → **Backfill idempotente** → Índice único parcial + `CHECK` constraints → `GRANT` para `frotas_app`.
4. **Consistência `business_profile` ↔ `active_niches`:** garantida no motor do banco pela constraint `chk_company_settings_profile_consistent`:
   - Comércio (`REVENDA_USADOS` ou `CONCESSIONARIA`) + `FROTA` ⇒ `HIBRIDO`
   - Só Comércio ⇒ `GARAGEM_RENAVE`
   - Só `FROTA` ⇒ `FROTA`
5. **Estabelecimento principal único:** índice único parcial `uq_legal_entities_primary_per_empresa (empresa_id) WHERE is_primary = TRUE`.

---

## 2. Roteiro de 1 Página para Aplicação na Nuvem (SaveInCloud `renave`)

> **Atenção:** a aplicação na nuvem exige autorização explícita (**"pode aplicar a migration 010 na nuvem"**) e credencial administrativa (nunca `frotas_app`).

1. **Conferir status atual (somente leitura):**
   ```powershell
   npm run db:migrate:status
   ```
2. **Simular plano sem executar (dry-run):**
   ```powershell
   npm run db:migrate:dry-run
   ```
3. **Aplicar pendentes com registro em `public.schema_migrations`:**
   ```powershell
   node scripts/run-migrations.mjs --up --confirm-apply
   ```
4. **Reverter em caso de emergência (rollback testado):**
   ```powershell
   node scripts/run-migrations.mjs --down 010 --confirm-apply
   ```
