# Backend API (`apps/api`) — SoftHam Frotas 360

Monólito Modular Hexagonal em Node.js 22 + TypeScript. Cada pasta em `src/modules/` representa um contexto delimitado com camadas internas `domain/`, `application/`, `infrastructure/` e `presentation/`.

## Regra de ouro entre módulos

Módulos nunca consultam tabelas de outros módulos diretamente. A comunicação entre módulos ocorre exclusivamente por interfaces de aplicação exportadas ou eventos internos.

## Módulos previstos

1. `iam-tenants` — Autenticação JWT/Refresh, RBAC e hierarquia Tenant -> CNPJs.
2. `certificates-vault` — Cofre de certificados A1 com Envelope Encryption (KMS) e trava de expiração (Art. 30 Res. 1.026/2026).
3. `fleet-core` — Veículos, motoristas, CNH e histórico de alocação por data/hora.
4. `efrotas-monitor` — Sincronização SERPRO e-Frotas, CRLV-e, restrições e receptor webhook `<1s`.
5. `fines-sne-nic` — Multas RENAINF, desconto SNE 40% e fluxo digital NIC.
6. `operations-tco` — Checklists mobile, manutenção, abastecimento, TCO/km e gatilho de desmobilização.
7. `demobilization-renave` — Motor de 27 UFs, `RenavePartnerPort` e trilha ATPV-e Digital.
8. `fiscal-nfe` — Emissão autônoma de NF-e de ativo imobilizado e estoque veicular.
9. `finance-payments` — Cobrança SaaS, repasse transparente SERPRO e pagamento em lote de SNE/IPVA.
10. `compliance-audit` — Registro append-only de 5 anos com hash encadeado SHA-256 e carimbo NTP.br.
