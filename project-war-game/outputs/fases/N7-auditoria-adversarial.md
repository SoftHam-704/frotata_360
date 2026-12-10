# Fase N7 — Relatório de Auditoria Adversarial (N1 a N6)

- **Data:** 2026-12-10
- **Escopo auditado:** Fases N1 a N6 do War Game v3 (API, domínio, migrations, scripts de onboarding/seed e frontend).
- **Resultado final:** **0 achados críticos abertos** (3 achados reais identificados no Ciclo 1, todos corrigidos e re-verificados com testes automatizados).

## 1. Superfícies Atacadas na Auditoria

| Vetor | O que foi tentado / verificado | Resultado |
|---|---|---|
| Isolamento multi-tenant | Busca por `empresaId` vindo do `req.body` em `server.ts` / `company-profile-service.ts`; uso de `withTenantContext` + `set_config('app.empresa_id', ...)` | **OK** — `empresaId` deriva exclusivamente do token JWT |
| Escalada de papel (`RBAC`) | Conferência de `requireAdmin` / `assertCanAssignRole` nas 8 rotas sensíveis + proteção do último `ADMIN` (`fase17`) | **OK** |
| Guarda de módulo por nicho | Tentativa de tenant `REVENDA_USADOS` acessar rotas de frota (`/api/v1/control-tower/overview`, `/api/v1/vehicles`, etc.) | **ACHADO CRÍTICO `AUD-N7-01` → CORRIGIDO** |
| Divergência `active_niches` × `business_profile` | `CHECK` constraint na Migration 010 + `deriveBusinessProfile` no backend (`fase18`, `fase20`) | **OK** |
| Vazamento de segredos | Busca por `passphrase`, `localStorage`, `sessionStorage`, `encrypted_pfx_blob` em logs, WORM e frontend | **OK** (`0` ocorrências em `CompanySettingsView.tsx` e WORM) |
| Certificado de outro CNPJ | `CNPJ_MISMATCH` em `certificate-vault.ts` + bloqueio de `subjectCnpjOverride` fora de `NODE_ENV=test` | **OK** |
| Validação de CNAE | Rejeição de `7490-1/04` e CNAE incompatível (`fase19`, `fase20`, `fase21`) | **OK** |
| Honestidade de produto (`R-45` / `3.7`) | Varredura de termos proibidos (`0 km`, `emissão de NF-e`, `fature a NF-e`, termos de frota em garagem) | **2 ACHADOS MÉDIOS `AUD-N7-02`, `AUD-N7-03` → CORRIGIDOS** |

## 2. Achados Encontrados e Corrigidos (Ciclo 1)

1. **`AUD-N7-01` (Crítico) — Rotas exclusivas de Frota sem guarda de módulo (`apps/api/src/server.ts`):**
   - **Problema:** `checkModuleAccess` estava aplicado apenas em `/api/v1/renave-dealer/*`, permitindo que um tenant puramente `REVENDA_USADOS` obtivesse HTTP `200` em `/api/v1/control-tower/overview`, `/api/v1/vehicles`, `/api/v1/drivers`, `/api/v1/fines`, `/api/v1/assignments` e `/api/v1/tco/*`.
   - **Correção:** Adicionada guarda bilateral `FLEET_ONLY_PREFIXES` com `checkModuleAccess(activeSettings.activeNiches, pathname)` em `apps/api/src/server.ts` (antes dos blocos PG e fallback local) e novos asserts HTTP `403` em `tests/integration/fase20-company-profile-niches-api.test.mjs`.
2. **`AUD-N7-02` (Médio) — Texto sugerindo faturamento de NF-e (`apps/web/src/components/renave/GarageOperationsViews.tsx`, linhas 432 e 554):**
   - **Problema:** `"fature a NF-e de saída"` e `"Faturamento NF-e & Saída Automática"` contrariavam a fronteira `3.7` (o app vincula chave de NF-e, não emite NF-e).
   - **Correção:** Ajustado para `"vincule a chave da NF-e de saída e registre a baixa RENAVE (modo homologação)"` e `"Vinculação da NF-e & Saída RENAVE"`.
3. **`AUD-N7-03` (Médio) — Texto sugerindo emissão de NF-e (`apps/web/src/components/renave/GaragePeopleCrud.tsx`, linha 286):**
   - **Problema:** `"emissão de NF-e"` no subtítulo do cadastro de clientes.
   - **Correção:** Ajustado para `"vinculação de NF-e"`.
