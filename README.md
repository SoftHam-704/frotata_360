# SoftHam Frotas 360

O **SoftHam Frotas 360** é um software independente de gestão de frotas corporativas, compliance documental (SERPRO e-Frotas, SNE, NIC e CRLV-e), controle operacional com TCO e desmobilização digital de veículos (RENAVE via integrador parceiro homologado ou ATPV-e digital). O produto nasce sem vínculo de banco de dados, autenticação ou interface com outros aplicativos da SoftHam.

## Por que este projeto nasceu com esta estrutura

A Resolução CONTRAN nº 1.026/2026 restringiu o uso direto do RENAVE a empresas com CNAE principal de comércio de veículos e proibiu fornecedores de software de gestão automotiva de atuarem como integradores RENAVE credenciados. Ao mesmo tempo, o SERPRO e-Frotas, o desconto de 40% em multas via SNE (CTB art. 284), a prevenção da multa NIC em dobro e o CRLV-e exclusivamente digital (Resolução CONTRAN nº 1.027/2026) abriram um mercado recorrente para toda frota circulante no país.

A arquitetura deste repositório separa a gestão ativa da frota, a ingestão de webhooks em menos de 1 segundo, a emissão fiscal própria de NF-e, o cofre isolado de certificados A1 e um adaptador agnóstico para integradores RENAVE parceiros. O resultado é um sistema único que qualquer empresa brasileira consegue ativar em minutos e pagar com a economia de multas já no primeiro mês.

## Mapa do repositório

| Caminho | Responsabilidade |
| --- | --- |
| `estudos-e-levantamentos` | Pasta dedicada a pesquisas regulatórias, estudo de caso financeiro (MD/PDF), gráficos e levantamentos de campo |
| `docs` | Visão de produto, arquitetura, diagramas Sprint 1, ADRs 001–006, matriz e testes CONTRAN 2026, OpenAPI GPS e sprints |
| `apps/api` | Backend em Monólito Modular Hexagonal (Node.js 22 + TypeScript) com 10 módulos isolados |
| `apps/worker` | Workers assíncronos (BullMQ + Redis) para webhooks e-Frotas, prazos SNE/NIC e sincronizações |
| `apps/web` | Portal web executivo e operacional (Next.js 15 + React 19 + Tailwind) |
| `apps/mobile` | Aplicativo móvel offline-first (React Native + Expo) para motoristas e vistoriadores de pátio |
| `packages/shared-domain` | Value Objects brasileiros (Placa Mercosul, RENAVAM, CNPJ, CPF), motor de 27 UFs e motor de ROI |
| `packages/efrotas-contract` | Contratos TypeScript de entrada, saída e webhooks da API SERPRO e-Frotas |
| `packages/renave-contract` | Interface agnóstica (`RenavePartnerPort`) e tradutor de erros HTTP 422 do Renave-WS |
| `packages/telemetry-contract` | Contratos agnósticos de ingestão GPS/OBD, cercas eletrônicas e corroboração de multas NIC |
| `packages/ui` | Tokens visuais e componentes compartilhados da identidade SoftHam Frotas 360 |
| `database` | Schema PostgreSQL 16 com Row-Level Security (RLS), tabela de auditoria particionada e seeds de UFs |
| `infra` | Docker Compose local, WireMock para simular SERPRO offline, módulos Terraform (`sa-east-1`) e CI |
| `scripts` | Scripts PowerShell de checagem de ambiente Windows e relógio NTP.br (Hora Legal Brasileira) |
| `tests` | Suítes de testes ponta a ponta (E2E), testes de contrato/compliance CONTRAN 2026 e carga k6 |

## Leitura obrigatória antes de iniciar o desenvolvimento

1. [Índice de Estudos e Levantamentos](estudos-e-levantamentos/README.md)
2. [Visão de Produto e Persuasão Comercial](docs/01-visao-produto/visao_produto_e_persuasao_comercial.md)
3. [Arquitetura de Sistema SoftHam Frotas 360](docs/02-arquitetura/arquitetura_sistema_softham_frotas_360.md)
4. [Diagramas de Arquitetura e Fluxo de Dados — Sprint 1](docs/02-arquitetura/diagramas_arquitetura_e_fluxo_sprint1.md)
5. [Modelo de Dados e Multi-Tenancy RLS](docs/02-arquitetura/modelo_dados_e_multitenancy.md)
6. [Registros de Decisão Arquitetural (ADR-001 a ADR-006)](docs/03-adrs/ADR-001-produto-independente-sem-acoplamento.md)
7. [Matriz de Compliance CONTRAN 2026](docs/04-compliance-regulatorio/matriz_compliance_contran_2026.md) e [Plano de Testes e Validação CONTRAN 2026](docs/04-compliance-regulatorio/plano_testes_validacao_contran_2026.md)
8. [Mapa de Integrações Externas](docs/05-contratos-integracao/mapa_integracoes_externas.md) e [API Inicial de Rastreadores GPS (OpenAPI 3.1)](docs/05-contratos-integracao/api_integracao_rastreadores_gps.md)
9. [Plano de Construção por Sprints](docs/06-roadmap-execucao/plano_construcao_sprints_mvp.md)

## Pré-requisitos e testes na estação local

A estação **Systems** já possui Node.js 22.19, pnpm 10.17, Git 2.53 e Python 3.13 instalados. Execute as verificações de ambiente, relógio e conformidade CONTRAN 2026 diretamente via PowerShell:

```powershell
Copy-Item .env.example .env
powershell -ExecutionPolicy Bypass -File scripts/setup-dev.ps1
powershell -ExecutionPolicy Bypass -File scripts/check-ntp-br.ps1
node --test tests/contract/compliance-contran-2026.test.mjs
```
