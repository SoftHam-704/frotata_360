# ADR-007 — Cadastro da Empresa, Certificado Integrado e Catálogo de Nichos Concretos

- **Status:** Aceito e implementado (War Game v3 — Fases N0 a N7)
- **Data:** 2026-12-10
- **Decisões relacionadas:** `D-13` a `D-24` (`project-war-game/ledger-v3-nichos.md`) e `ADR-006` rev. 3

## Contexto

Na evolução do **SoftHam Frotas 360** para atender simultaneamente frotas corporativas, revendas de usados/garagens e concessionárias, o seletor inicial de perfil (`business_profile`) mostrou-se insuficiente: não havia cadastro completo da empresa, CNAE e UF divergiam entre `legal_entities` e `company_settings`, rotas sensíveis não validavam papel (`RBAC`), a gaveta mobile ignorava o perfil e faltava efeito concreto por nicho.

## Decisões Arquiteturais

1. **Cadastro da empresa em `frotas.legal_entities` (`D-13`, `D-20`):**
   - A Migration `010_frotas_company_profile_niches.sql` (100% aditiva e idempotente, com reversão em `010_frotas_company_profile_niches.down.sql`) estende `frotas.legal_entities` com campos cadastrais, fiscais, endereço, contatos, responsável legal, `represented_brands`, `credencia_status`, `nfe_issuer_provider`, `uf_pending` e `is_primary` (índice único parcial por empresa).
   - O CNPJ permanece somente leitura no Frotas 360; o sistema **nunca escreve** em `salesmasters_master.public.empresas` (`D-24`).

2. **Catálogo de 3 nichos concretos com regra anti-nicho decorativo (`D-14`, `D-15`):**
   - `packages/shared-domain/src/niches-catalog.ts` define `REVENDA_USADOS`, `CONCESSIONARIA` (operação restrita a seminovos, com aviso explícito vedando promessa de 0 km) e `FROTA`.
   - Seleção múltipla com um nicho principal (`active_niches` + `primary_niche`); `business_profile` (`FROTA`, `GARAGEM_RENAVE`, `HIBRIDO`) é sempre derivado deterministicamente e protegido por `CHECK` constraint no banco.
   - Todo nicho diferencia 6 pontos concretos (módulos, tela inicial, rotas de API, validação de CNAE, barra de prontidão e vocabulário), garantidos por teste automatizado (`fase19`).

3. **Certificado e-CNPJ A1 integrado em Configurações (`D-16`):**
   - A aba *Certificado Digital* de `CompanySettingsView` reutiliza o cofre AES-256-GCM existente; o item de menu `"Cofre e-CNPJ A1"` abre diretamente essa aba.
   - `certificate-vault.ts` valida `CNPJ_MISMATCH` e o servidor recusa `subjectCnpjOverride` fora de `NODE_ENV=test` (`A-13`). A senha `.pfx` nunca entra em logs, WORM, `localStorage` ou `sessionStorage`.

4. **Autorização RBAC e Guarda Bilateral de Módulo (`D-17`, `D-18`, `D-21`):**
   - `authz-roles.ts` exige `ADMIN` em todas as rotas sensíveis e impede remoção/rebaixamento do último administrador.
   - `checkModuleAccess` protege bilateralmente tanto `/api/v1/renave-dealer/*` (contra tenants sem comércio) quanto `/api/v1/control-tower/*`, `/api/v1/vehicles*`, `/api/v1/drivers*`, `/api/v1/fines*`, `/api/v1/assignments*` e `/api/v1/tco/*` (contra tenants sem `FROTA`).
   - A troca de nicho exige prévia de impacto (`POST /api/v1/settings/company/preview-niche-change`), nunca apaga registros e bloqueia com HTTP `409` se houver operação RENAVE pendente.

5. **Runner versionado de migrations e onboarding seguro (`D-23`, `A-07`, `A-10`):**
   - `scripts/run-migrations.mjs` registra versões em `public.schema_migrations`, bloqueia papel `frotas_app` e exige `--confirm-apply`.
   - `scripts/onboard-tenant.mjs` e `scripts/seed-demo-niches.mjs` (faixa reservada `9001..9003`) operam em dry-run por padrão e exigem `--confirm-apply`.

## Consequências

- Isolamento multi-tenant (`RLS + FORCE`), RBAC e guarda de módulo passam a ser verificados por contrato e integração (`fase17` a `fase21`, 114+ testes).
- A aplicação da Migration 010 no banco SaveInCloud (`renave`) permanece controlada por gate humano explícito.
