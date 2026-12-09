# Checkpoint de Retomada — SoftHam Frotas 360 (War Game v3)

- **Data do checkpoint:** 2026-12-09 (fim do dia)
- **Repositório:** `s:\18-Sistemas\01-SoftHam Frotas 360` (`https://github.com/SoftHam-704/frotata_360.git`, branch `main`)
- **Decisões aprovadas pela direção:** `D-13` a `D-24` conforme recomendação `(a)` registradas em `project-war-game/ledger-v3-nichos.md`.

---

## 1. O que JÁ está commitado e publicado em `origin/main`

| Fase | Commit / Tag | Entregável |
|---|---|---|
| Baseline + N0 | `1500510` · tag `v1.1-baseline-pre-nichos` | Painel da Garagem comercial (selo discreto RENAVE) + Abas MDI estilo RepOne v1 (`WorkspaceTabsBar.tsx`) + CRUDs da Garagem no DS (`GarageStockCrud`, `GaragePeopleCrud`, `GarageOperationsViews`) + `fase15`/`fase16` no `package.json` + inspeção `renave` (26/26 RLS+FORCE) |
| N1 | `13ca030` | RBAC nas 8 rotas sensíveis (`authz-roles.ts`, `server.ts`), proteção último `ADMIN` (`auth-service.ts`), correção `A-03` (`clientIp`) e `A-08` (`company-settings-pg.ts`), suíte `fase17-authz-roles.test.mjs` |
| N2 | `b154d87` | Migration `010_frotas_company_profile_niches.sql` + reversão `.down.sql` + executor versionado `scripts/run-migrations.mjs` (D-23) + `fase18-migration-010-and-runner.test.mjs` *(ainda NÃO aplicada na nuvem SaveInCloud — aguarda "pode" explícito)* |
| N3 | `4a43f2f` | `packages/shared-domain/src/niches-catalog.ts` + `value-objects/br-validators.ts` (CPF/CNPJ/CEP/CNAE) + `fase19-niches-catalog-and-validators.test.mjs` (inclui teste anti-nicho decorativo) |

---

## 2. O que está PRONTO e VALIDADO localmente (ainda NÃO commitado)

- **Fase N4 — API de Cadastro, Nichos, Prontidão & Guarda por Módulo:**
  - `apps/api/src/infra/company-profile-service.ts` (PG RLS + Local coerente, prontidão, preview/bloqueio D-21, WORM sem CPF, guarda por módulo)
  - `apps/api/src/infra/certificate-vault.ts` (validação `CNPJ_MISMATCH` — A-13/B-V3-08)
  - `apps/api/src/server.ts` (`GET/PUT /api/v1/settings/company` retrocompatível, `POST /api/v1/settings/company/preview-niche-change`, `GET /api/v1/auth/me` com nichos/módulos, guarda por módulo, bloqueio `subjectCnpjOverride`)
  - `tests/integration/fase20-company-profile-niches-api.test.mjs` + `package.json`
  - `project-war-game/outputs/fases/N4.md`, `ledger-v3-nichos.md`, `success-v3-nichos.md`
- **Testes:** `npm run test` = **110/110 passando (`fail 0`)**.
- **Arquivo untracked externo (intocado):** `docs/nfe-veiculos-novos-usados-app-renave.md`.

---

## 3. Como retomar amanhã em 1 frase

Ao abrir a conversa amanhã, diga apenas:
> **"Leia `project-war-game/RETOMADA-AMANHA.md`, pode commitar a Fase N4 e seguir para a Fase N5"**

### Próximas fases na fila (War Game v3)
1. **Fase N5:** Novo formulário **Configurações da Empresa em 5 abas** no DS (`Empresa`, `Endereço e Contatos` com busca CEP/CNPJ D-19, `Certificado Digital A1` reaproveitando o cofre D-16, `Nicho de Mercado` com seleção múltipla e prévia de impacto D-21, `Parâmetros do Nicho`) + **Barra de Prontidão** + menu desktop e mobile derivados do catálogo da N3 (`A-14`) + selo de homologação RENAVE (`A-11`).
2. **Fase N6:** Migração das empresas existentes (aplicação da Migration 010 na SaveInCloud com seu `"pode"`), 3 empresas de demonstração (Frota, Revenda, Concessionária) e conserto de `scripts/onboard-tenant.mjs` (`A-07`).
3. **Fase N7:** Auditoria adversarial final + verificação visual nos 3 nichos (dark/light, desktop/390px) + atualização de docs.
