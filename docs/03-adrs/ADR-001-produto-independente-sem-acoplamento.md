# ADR-001 — Produto Independente Sem Vínculo com Outros Aplicativos de Frota

- **Status:** Aceita
- **Data:** 2026-12-08
- **Decisores:** Direção SoftHam Sistemas / Arquitetura de Sistemas

## Contexto

Os estudos iniciais de mercado avaliaram conectar o controle documental e o RENAVE a outros aplicativos do portfólio SoftHam (gestão de pneus, emissão fiscal compartilhada, financeiro e CRM). A análise comercial e regulatória apontou três entraves severos nesse modelo: maior atrito de venda para clientes novos, acoplamento de banco de dados entre produtos com ciclos de lançamento distintos e maior risco de interpretação desfavorável na vedação de fornecedores de software automotivo atuarem em operações integradas (Resolução CONTRAN nº 1.026/2026, Anexo 1.3.2).

## Decisão

O **SoftHam Frotas 360** nasce e opera como um **software independente e único**, sem vínculo técnico, contratual ou de banco de dados com qualquer outro aplicativo de frota da SoftHam.

Essa decisão estabelece quatro regras obrigatórias:

1. Repositório Git, banco de dados PostgreSQL, serviço de autenticação, cofre de certificados A1 e object storage dedicados exclusivamente ao SoftHam Frotas 360, hospedados na infraestrutura escolhida pela empresa (Hostinger migrando para Nuvion no Brasil).
2. Módulos nativos próprios para cadastro de veículos/motoristas, operação essencial/TCO, emissão de NF-e de desmobilização e cobrança/pagamentos em lote.
3. Nenhuma dependência de SDK interno, tabela compartilhada, SSO acoplado ou fila compartilhada com sistemas legados ou paralelos da empresa.
4. Qualquer integração futura com ERPs de clientes (inclusive outros sistemas, se um cliente optar) ocorrerá apenas via API pública REST/Webhooks versionada e opcional.

## Consequências

- **Positivas:** venda direta para qualquer empresa do Brasil sem pré-requisito de outros softwares; autonomia total de deploy e SLA; blindagem societária e regulatória limpa; experiência de usuário unificada em um único portal e um único app móvel.
- **Compromissos assumidos:** o projeto precisa manter seus próprios módulos enxutos de emissão fiscal NF-e (via gateway fiscal standalone) e de cobrança/pagamentos (via provedor bancário/PIX), evitando reinventar contabilidade completa.
