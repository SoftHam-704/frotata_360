# Arquitetura de Sistema — SoftHam Frotas 360

> [!WARNING]
> **Documento histórico (parcialmente desatualizado em 2026-12-10):** este texto descreve a visão inicial de projeto (Next.js 15 / AWS `sa-east-1` / Redis). Para a arquitetura efetivamente implementada e vigente — **Node.js 22 + Vite/React 19, PostgreSQL 16 na SaveInCloud (`renave`, schema único `frotas` com `RLS + FORCE`), porteiro somente leitura `salesmasters_master.public.empresas`, cadastro de empresa em `frotas.legal_entities` e catálogo de 3 nichos concretos** — consulte [ADR-006 rev. 3](../03-adrs/ADR-006-modelo-dados-postgresql-rls-e-emissao-fiscal-propria.md) e [ADR-007](../03-adrs/ADR-007-cadastro-empresa-e-catalogo-nichos.md).

O **SoftHam Frotas 360** adota uma arquitetura de **Monólito Modular Hexagonal** em TypeScript (Node.js 22 LTS), acompanhado por workers assíncronos em Redis/BullMQ, portal web em Next.js 15, aplicativo móvel em React Native/Expo e banco de dados PostgreSQL 16 com isolamento Multi-Tenant via Row-Level Security (RLS).

Essa escolha evita a sobrecarga operacional de microsserviços prematuros, aproveita integralmente a pilha já instalada na estação de engenharia (Node.js 22, pnpm 10 e Git) e garante isolamento rigoroso para atender à Resolução CONTRAN nº 1.026/2026 sem dependência de outros aplicativos da SoftHam.

## Princípios arquiteturais inegociáveis

1. **Independência absoluta (Zero acoplamento externo):** o sistema mantém banco de dados, identidade de usuários, emissão de NF-e, pagamentos e storage exclusivos. Nenhuma rotina consulta tabelas ou APIs de outros produtos de frota da SoftHam.
2. **Conformidade por desenho (Compliance-by-Design):** as regras da Resolução CONTRAN nº 1.026/2026, nº 1.027/2026, nº 1.032/2026 e Circular SENATRAN nº 2/2026 são aplicadas no domínio e no banco de dados, nunca apenas em validações de tela.
3. **Resposta de webhook abaixo de 1 segundo:** a API SERPRO e-Frotas exige resposta HTTP 200 em menos de 1 segundo e reenvia eventos falhos apenas uma vez por dia às 23h. Nenhum webhook executa regra de negócio síncrona; ele apenas valida autenticidade, grava o evento bruto e enfileira no Redis em menos de 80 ms.
4. **Agnosticismo de integrador RENAVE:** a SoftHam não atua como integradora RENAVE credenciada (vedação do Anexo 1.3.2 da Resolução 1.026/2026). Toda comunicação RENAVE passa pela porta `RenavePartnerPort`, permitindo alternar entre integradores parceiros homologados ou o ambiente gratuito `Renave-WS Homologação` por configuração, cumprindo com folga o prazo legal de portabilidade de 60 dias.
5. **Soberania de dados no Brasil e auditabilidade de 5 anos:** toda a infraestrutura de produção roda em região brasileira (`sa-east-1`, São Paulo), com RTO inferior a 4 horas, relógio sincronizado à Hora Legal Brasileira (`NTP.br` / Observatório Nacional) e logs de auditoria imutáveis encadeados por hash SHA-256 retidos por no mínimo 5 anos.

## Visão macro da arquitetura (Diagrama de Contêineres C4)

```mermaid
flowchart TB
  subgraph Clients["Canais do Usuário"]
    WEB["Portal Web (apps/web)\nNext.js 15 + React 19\nTorre de Controle 360"]
    MOB["App Mobile (apps/mobile)\nReact Native + Expo\nMotorista (CRLV-e/NIC) e Pátio"]
  end

  subgraph Core["Núcleo SoftHam Frotas 360 (AWS sa-east-1 - São Paulo)"]
    API["Backend API Modular (apps/api)\nNode.js 22 + TypeScript\n10 Módulos Hexagonais"]
    WH["Endpoint Webhook e-Frotas\nValida + Persiste + Enfileira (<80ms)"]
    REDIS[("Redis 7 + BullMQ\nFilas Idempotentes e DLQ")]
    WRK["Workers Assíncronos (apps/worker)\nProcessamento, Alertas e Retries"]
    PG[("PostgreSQL 16 Multi-Tenant\nRLS por tenant_id + Audit Particionado")]
    S3[("Object Storage S3 (sa-east-1)\nDocumentos + Bucket WORM 5 anos")]
    KMS["Cofre KMS / HSM\nEnvelope Encryption Certificados A1"]
  end

  subgraph External["Integrações Externas Independentes"]
    EFROTAS["SERPRO e-Frotas API\nVeículos, CRLV-e, Restrições, SNE"]
    RENAVE["Integradores RENAVE Parceiros (2+)\n+ SERPRO Renave-WS Homologação"]
    NFE["Gateway Fiscal NF-e Standalone\nSEFAZ (Entrada/Saída/Ativo)"]
    GOV["Assinatura Digital\nGov.br / ICP-Brasil (ATPV-e)"]
    PAY["Provedor Financeiro / PIX\nLote SNE, IPVA e Cobrança SaaS"]
    MSG["WhatsApp / Email / Push\nAlertas de Prazo e NIC"]
  end

  WEB --> API
  MOB --> API
  EFROTAS -->|Webhook Push <1s| WH
  WH --> PG
  WH --> REDIS
  API --> PG
  API --> REDIS
  API --> S3
  API --> KMS
  REDIS --> WRK
  WRK --> PG
  WRK --> S3
  WRK --> KMS
  WRK --> EFROTAS
  WRK --> RENAVE
  WRK --> NFE
  WRK --> GOV
  WRK --> PAY
  WRK --> MSG
```

## Organização interna dos 10 módulos de domínio (`apps/api/src/modules`)

Cada módulo dentro de `apps/api/src/modules/` segue fronteira estrita inspirada em Clean/Hexagonal Architecture (`domain/`, `application/`, `infrastructure/`, `presentation/`). Um módulo nunca consulta diretamente as tabelas de outro módulo; a comunicação ocorre apenas por serviços de aplicação tipados ou eventos de domínio publicados internamente.

| Módulo | Responsabilidade central | Dependências externas |
| --- | --- | --- |
| `iam-tenants` | Autenticação JWT/Refresh, RBAC (Admin, Gestor, Financeiro, Pátio, Motorista), grupos econômicos e múltiplos CNPJs por tenant | Nenhuma |
| `certificates-vault` | Guarda criptografada de certificados e-CNPJ A1 (AES-256-GCM + KMS), controle de vencimento e bloqueio preventivo (Art. 30 Res. 1.026/2026) | AWS KMS / HSM |
| `fleet-core` | Cadastro próprio de veículos, placas, RENAVAM, chassi, motoristas, validade de CNH, vínculos históricos de condutor e documentos | S3 Documentos |
| `efrotas-monitor` | Integração mTLS/OAuth com SERPRO e-Frotas, sincronização inicial da frota, receptor webhook `<1s`, CRLV-e digital e restrições/gravames | SERPRO e-Frotas |
| `fines-sne-nic` | Gestão de infrações RENAINF, cálculo de desconto SNE 40%, alertas de vencimento, fluxo mobile de indicação de real infrator (NIC) | SERPRO e-Frotas / SNE |
| `operations-tco` | Checklists fotográficos mobile, manutenções preventivas e corretivas, abastecimentos, cálculo de TCO/km e gatilho automático de desmobilização | S3 Documentos |
| `demobilization-renave` | Motor de capacidade das 27 UFs, esteira de desmobilização, execução via `RenavePartnerPort` ou trilha ATPV-e digital + assinatura | Integradores RENAVE (2+), Gov.br/ICP |
| `fiscal-nfe` | Emissão fiscal independente de NF-e de venda de ativo imobilizado, compra para estoque e saída comercial, com guarda de XML por 5 anos | Gateway NF-e / SEFAZ |
| `finance-payments` | Faturamento recorrente SaaS do próprio cliente, repasse transparente de taxas SERPRO (Port. 417/2026) e pagamento em lote de SNE/IPVA | Provedor PIX/Boletos |
| `compliance-audit` | Registro imutável append-only de toda operação sensível com carimbo NTP.br, hash encadeado SHA-256 e exportação para auditoria SENATRAN/DETRAN | S3 WORM + NTP.br |

## Fluxos críticos de engenharia

### Fluxo 1 — Ingestão de webhook SERPRO e-Frotas (SLA < 1 segundo)

1. O SERPRO envia um evento (nova multa, restrição RENAJUD, gravame ou atualização de CRLV-e) para `POST /v1/webhooks/serpro/efrotas`.
2. O controlador valida a assinatura/mTLS e calcula a chave de idempotência (`provider_event_id` ou hash do payload).
3. O evento bruto é inserido na tabela `efrotas_webhook_inbox` com status `RECEIVED` e timestamp sincronizado via NTP.br.
4. Um job é publicado na fila `efrotas-webhooks` no Redis e a API responde `HTTP 200 OK` imediatamente (meta p99 < 80 ms).
5. O worker em `apps/worker` consome a fila, atualiza o veículo/multa, recalcula o Índice de Saúde e dispara alertas de WhatsApp, e-mail e push para o gestor e para o motorista alocado na data exata da infração.

### Fluxo 2 — Roteamento dinâmico de desmobilização (Motor de 27 UFs)

1. O gestor marca um veículo para desmobilização (manualmente ou por alerta de TCO).
2. O domínio executa pré-checagens bloqueantes: verifica se há gravame financeiro ativo (bloqueio Circular SENATRAN nº 2/2026), restrição judicial RENAJUD, débitos impeditivos ou certificado e-CNPJ vencido (Art. 30 Res. 1.026/2026).
3. O motor consulta `packages/shared-domain/src/uf-capabilities.ts` e o cadastro de CNAE do CNPJ vendedor:
   - Se o CNPJ possuir CNAE principal habilitado de comércio de veículos e a UF estiver com `renaveUsedStatus = ACTIVE` (11 UFs), o caso segue pela **Trilha RENAVE**, acionando o módulo `fiscal-nfe` para NF-e de estoque/saída e o adaptador do integrador parceiro ativo.
   - Nos demais casos (16 UFs ou venda direta de ativo imobilizado por frota/locadora), o caso segue pela **Trilha ATPV-e Digital**, acionando a emissão da NF-e de venda de ativo, coleta de assinaturas eletrônicas avançadas/qualificadas e registro do comunicado digital de venda (Res. 1.027/2026).
4. Em caso de erro HTTP 422 do ecossistema SERPRO, o tradutor `packages/renave-contract/src/error-mapper.ts` apresenta a `mensagemParaUsuarioFinal` com orientação acionável, sem expor códigos crípticos ao operador.

### Fluxo 3 — Proteção contra vencimento de Certificado A1 e indisponibilidade de parceiro

Um job diário (`cert-expiry-watchdog`) verifica todos os certificados A1 cadastrados no cofre. Ele gera alertas progressivos com 60, 30, 15, 7 e 1 dia de antecedência. Se o certificado expirar, o módulo `certificates-vault` trava automaticamente qualquer envio fiscal ou RENAVE para evitar bloqueio cadastral e risco de multa gravíssima de R$ 293,47 (CTB art. 330 § 5º).

Da mesma forma, o adaptador `RenavePartnerPort` mantém monitoramento de saúde (healthcheck) sobre o integrador parceiro primário e permite virada de chave por tenant ou global para o integrador secundário sem alterar nenhuma linha de regra de negócio.

## Requisitos não funcionais e metas de SLA

| Dimensão | Meta obrigatória | Mecanismo adotado |
| --- | --- | --- |
| Latência de webhook SERPRO | p99 < 150 ms (limite legal < 1.000 ms) | Inbox transacional + fila Redis/BullMQ + zero processamento síncrono |
| Disponibilidade da plataforma | >= 99,9% mensal | Multi-AZ em AWS `sa-east-1` (São Paulo) + balanceamento automático |
| Recuperação de desastres (RTO / RPO) | RTO <= 4 horas / RPO <= 15 minutos | RDS Multi-AZ, snapshots automatizados e infraestrutura declarativa em Terraform |
| Retenção legal de auditoria | >= 5 anos imutáveis | Tabela `audit_events` particionada por ano + exportação diária para S3 Object Lock (WORM) |
| Sincronismo temporal | Deriva <= 500 ms da Hora Legal Brasileira | Chrony/NTP apontado para `a.st1.ntp.br` e checagem contínua de drift |
| Segurança de certificados A1 | Zero chave privada em disco ou texto claro | Envelope Encryption (AES-256-GCM) com DEK cifrada em AWS KMS/HSM |
| Isolamento Multi-Tenant | Zero vazamento entre CNPJs/clientes | PostgreSQL Row-Level Security (RLS) obrigatório em todas as tabelas de negócio |

## Caminho de evolução sem reescrita

A escolha do Monólito Modular permite entregar o MVP completo em 16 semanas com equipe enxuta de 3 a 5 engenheiros. Quando a base ultrapassar 25.000 veículos ativos ou dezenas de milhares de eventos por hora, três componentes já nascem prontos para extração independente em menos de uma semana cada: o receptor de webhooks (`efrotas-monitor`), o gateway de integradores RENAVE (`demobilization-renave`) e o serviço de emissão fiscal (`fiscal-nfe`).
