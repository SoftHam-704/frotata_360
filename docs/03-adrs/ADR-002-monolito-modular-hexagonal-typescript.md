# ADR-002 — Monólito Modular Hexagonal em TypeScript (Node.js 22 + pnpm)

- **Status:** Aceita
- **Data:** 2026-12-08

## Contexto

O produto precisa alcançar o mercado em 16 semanas com equipe enxuta, cobrir Web, Mobile, API transacional, ingestão rápida de webhooks SERPRO e contratos regulatórios rígidos. A estação de desenvolvimento já opera com Node.js 22.19 LTS, pnpm 10.17 e Git 2.53.

## Decisão

Adotar um **monorepo pnpm + Turborepo** com backend estruturado em **Monólito Modular Hexagonal** (`apps/api`) acompanhado por um processo dedicado de workers (`apps/worker`), portal web em Next.js 15 (`apps/web`) e app móvel em React Native + Expo (`apps/mobile`), compartilhando contratos e regras puras em `packages/`.

Cada um dos 10 módulos dentro de `apps/api/src/modules/` deve respeitar fronteiras estritas:

- Camada `domain`: entidades, invariantes e portas (sem dependência de framework HTTP ou ORM).
- Camada `application`: casos de uso e orquestração transacional.
- Camada `infrastructure`: repositórios PostgreSQL e adaptadores externos.
- Camada `presentation`: controladores HTTP/REST e validação de payload.

## Consequências

- **Positivas:** velocidade de entrega de monólito com disciplina arquitetural de microsserviços; compartilhamento de tipos estritos entre backend, workers, web e mobile; transações ACID locais no PostgreSQL sem complexidade de sagas distribuídas na Fase 1; extração futura direta de módulos quentes (`efrotas-monitor`, `demobilization-renave`, `fiscal-nfe`) quando o volume justificar.
- **Compromissos assumidos:** disciplina rígida em code review e regras de lint proibindo importações entre pastas `infrastructure/` de módulos diferentes.
