# ADR-002 — Arquitetura Enxuta de Fase 1 (Art. 10 — Simplicidade)

- **Status:** Aceita (Revisão 2 — enxuga o monorepo/4-apps inicial para a stack real da SoftHam)
- **Data:** 2026-12-08
- **Decisores:** Hamilton (Direção SoftHam Sistemas) / Gerência de Projeto

> **Histórico de revisão:** a Revisão 1 previa monorepo Turbo com 4 apps (`api`, `worker`, `web`, `mobile` Expo), 10 módulos hexagonais vazios, Redis/BullMQ e Terraform AWS antes do primeiro cliente. Em **2026-12-08**, o Hamilton aprovou (`D-02`) a simplificação aderente ao Artigo 10 (Simplicidade) e à stack de produção da casa.

## Contexto

A stack comprovada em produção na SoftHam (`E3`/`E4` em RepOne, TyresControl e MeuDFe) é **Node.js + TypeScript + Express + `pg` raw + PostgreSQL + React/Next.js**, hospedada em **Hostinger migrando para Nuvion (Brasil)**. Construir 4 aplicações separadas, app nativo em loja (Apple/Google Play) e infraestrutura AWS antes de ter 3 a 5 frotas piloto pagantes atrasa a receita e multiplica custo de manutenção.

## Decisão

Adotar na **Fase 1 (Multas & Compliance da Frota Circulante)** uma arquitetura enxuta em **dois blocos principais**:

1. **Backend único (`Express + TypeScript + pg`):**
   - Organizado apenas nos domínios vivos da Fase 1: `auth-tenant` (porteiro + `search_path`), `certificates-vault` (AES-256-GCM), `fleet-drivers` (veículos, motoristas, escalas), `efrotas-inbox` (webhook `< 1s` + worker interno `SKIP LOCKED`), `fines-sne-nic` (multas, fluxo Zero-App NIC, economia auditada), `audit-worm` (SHA-256 + NTP.br) e `iris` (Fase A).
   - Reutiliza as regras puras já testadas em `packages/shared-domain` e os contratos em `packages/efrotas-contract`.
2. **Frontend Web + PWA Zero-App para Motorista (`React / Next.js`):**
   - Portal executivo para gestores (Torre de Controle 360°, Fila de Urgência, Extrato Forense de Economia Auditada, Ranking por Motorista/Placa).
   - Rotas leves e responsivas (PWA) acessadas via **link seguro no WhatsApp** para o motorista assinar a indicação de condutor (NIC) em 2 toques e visualizar o CRLV-e — eliminando a necessidade de app nativo (`apps/mobile`) na Fase 1.
3. **Hospedagem e remoção de AWS:**
   - Infraestrutura alvo exclusivamente **Hostinger → Nuvion (Brasil)**. Os diretórios `infra/terraform/*` (AWS) e `apps/mobile/*` ficam congelados/fora de escopo na Fase 1.

## Consequências

- **Positivas:** tempo até o piloto real cai drasticamente; zero custo de manutenção de app store/Play Store na Fase 1; maior adesão de motoristas na estrada (zero instalação, zero senha); alinhamento total com a equipe e servidores da SoftHam.
- **Compromissos assumidos:** manter separação limpa de camadas no backend para permitir extração de worker dedicado ou app nativo no futuro, somente quando métricas reais de produção comprovarem a necessidade.
