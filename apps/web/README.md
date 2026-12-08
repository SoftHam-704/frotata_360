# Portal Web (`apps/web`) — SoftHam Frotas 360

Portal executivo e operacional planejado em **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS**.

## Estrutura de rotas (`src/app/`)

| Rota | Objetivo principal |
| --- | --- |
| `(auth)/` | Login multi-tenant, recuperação de acesso e seleção de grupo econômico/CNPJ |
| `(dashboard)/torre-controle/` | Painel **Dinheiro na Mesa** (ROI em tempo real), Índice de Saúde Veicular (0–100) e fila de ações críticas em 72h |
| `(dashboard)/frota/` | Gestão própria de veículos, motoristas, CNH, vínculos de condução e CRLV-e digital |
| `(dashboard)/multas-sne/` | Central RENAINF/SNE 40%, acompanhamento do aceite mobile de indicação NIC e aprovação de lotes |
| `(dashboard)/operacao-tco/` | Checklists fotográficos, ordens de manutenção, abastecimentos, TCO por km e alerta de troca de frota |
| `(dashboard)/desmobilizacao/` | Esteira visual por placa com roteamento automático (RENAVE Parceiro nas 11 UFs ativas ou ATPV-e Digital nas demais 16 UFs) |
| `(dashboard)/financeiro/` | Faturamento SaaS transparente, repasse oficial SERPRO (Portaria 417/2026) e pagamento em lote |
| `(dashboard)/compliance/` | Cofre de certificados e-CNPJ A1 com contagem de vencimento e consulta à trilha imutável de 5 anos |
