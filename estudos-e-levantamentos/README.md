# Estudos e Levantamentos — SoftHam Frotas 360

Esta pasta centraliza todas as pesquisas de mercado, análises regulatórias, modelagens financeiras e levantamentos de campo que embasam as decisões de produto e engenharia do **SoftHam Frotas 360**. Ela fica separada da documentação técnica de arquitetura (`docs/`) para manter o histórico investigativo organizado e rastreável.

## Estrutura interna

| Subpasta | Conteúdo |
| --- | --- |
| `regulatorio-renave/` | Relatório técnico e regulatório do RENAVE 2026 (CONTRAN 1.026, 1.027, 1.032, SENATRAN 2/2026 e Portaria 417/2026) e diagrama de ciclo de vida do veículo |
| `viabilidade-e-monetizacao/` | Estudo de caso completo (Markdown e PDF), análise de probabilidades Monte Carlo, projeção financeira de 24 meses e gráficos de monetização e ROI do cliente |
| `levantamentos-campo/` | Espaço reservado para entrevistas com clientes-piloto, cotações de integradores RENAVE parceiros, cotações de gateways de NF-e/PIX e evidências de validação por UF |

## Nota de evolução estratégica

Os estudos iniciais em `regulatorio-renave/` e `viabilidade-e-monetizacao/` foram elaborados considerando um possível ecossistema compartilhado com outros sistemas de frota. A partir da decisão formal registrada na [ADR-001](../docs/03-adrs/ADR-001-produto-independente-sem-acoplamento.md), o **SoftHam Frotas 360** foi definido como produto independente e autônomo, incorporando módulos próprios de cadastro de frota, operação/TCO, emissão de NF-e e pagamentos.
