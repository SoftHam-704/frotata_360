# Diagramas de Arquitetura e Fluxo de Dados — Sprint 1 (SoftHam Frotas 360)

A **Sprint 1 (Semanas 1 e 2)** constrói a fundação irreversível do **SoftHam Frotas 360**: isolamento multi-tenant no banco, cofre criptográfico de certificados A1, ingestão assíncrona de webhooks SERPRO abaixo de 1 segundo e trilha de auditoria imutável de 5 anos sincronizada à Hora Legal Brasileira. Nenhum módulo de negócio das sprints seguintes pode entrar em produção sem essa base validada.

## 1. Arquitetura de componentes da Sprint 1

O diagrama abaixo detalha os quatro módulos hexagonais entregues na Sprint 1 (`iam-tenants`, `certificates-vault`, `efrotas-monitor` Inbox e `compliance-audit`), os workers assíncronos em BullMQ/Redis e as três camadas de persistência isoladas na região brasileira (`sa-east-1`).

![Arquitetura da Fundação Sprint 1](diagramas/01_arquitetura_sprint1.png)

O código-fonte editável em Mermaid fica versionado em [diagramas/01_arquitetura_sprint1.mmd](diagramas/01_arquitetura_sprint1.mmd) para manutenção direta via pull request.

## 2. Fluxo de dados críticos e fronteiras de segurança

Três fluxos definem a confiabilidade jurídica e técnica do produto desde o primeiro dia: autenticação com Row-Level Security (Fluxo A), proteção de certificados e-CNPJ A1 com trava de expiração (Fluxo B) e recepção de eventos SERPRO com exportação WORM de 5 anos (Fluxo C).

![Fluxo de Dados Críticos da Sprint 1](diagramas/02_fluxo_dados_sprint1.png)

O código-fonte sequencial em Mermaid está disponível em [diagramas/02_fluxo_dados_sprint1.mmd](diagramas/02_fluxo_dados_sprint1.mmd).

### Orçamento de latência do webhook SERPRO e-Frotas

A API SERPRO e-Frotas exige resposta HTTP 200 em menos de 1.000 ms e reenvia eventos falhos apenas uma vez por dia às 23h. Para manter margem operacional segura sob rajadas, o endpoint `POST /v1/webhooks/serpro/efrotas` opera sob orçamento rigoroso de **p99 <= 150 ms**:

| Etapa síncrona no receptor HTTP | Orçamento máximo | Operação executada |
| --- | --- | --- |
| Validação de borda (TLS/mTLS/HMAC) | 15 ms | Confirma autenticidade do remetente e integridade do corpo JSON |
| Persistência no Transactional Inbox | 35 ms | `INSERT` único em `efrotas_webhook_inbox` com chave `provider_event_id` e carimbo NTP.br |
| Publicação na fila Redis/BullMQ | 15 ms | Enfileira apenas o UUID do registro para consumo assíncrono por `apps/worker` |
| Margem de rede e serialização | 85 ms | Folga para variações de rede até atingir teto interno de 150 ms (6,6x abaixo do limite SERPRO) |

Caso o Redis sofra indisponibilidade momentânea após o `INSERT` no PostgreSQL, o endpoint ainda responde `HTTP 200 OK` porque o payload bruto já está salvo com segurança no banco. Um reconciliador agendado a cada 5 minutos varre linhas em status `RECEIVED` e re-enfileira automaticamente.

## 3. Modelo entidade-relacionamento da fundação (Sprint 1)

As sete tabelas estruturais ativadas na Sprint 1 sustentam identidade, múltiplos CNPJs por grupo econômico, guarda cifrada de certificados, inbox de webhooks, auditoria particionada e o mapa dinâmico das 27 UFs. O diagrama ER editável está em [diagramas/03_er_fundacao_sprint1.mmd](diagramas/03_er_fundacao_sprint1.mmd).

```mermaid
erDiagram
  TENANTS ||--o{ LEGAL_ENTITIES : possui
  TENANTS ||--o{ USERS : autoriza
  LEGAL_ENTITIES ||--o{ CERTIFICATES_A1 : protege
  TENANTS ||--o{ EFROTAS_WEBHOOK_INBOX : recebe
  TENANTS ||--o{ AUDIT_EVENTS : registra
  UF_CAPABILITIES ||--o{ LEGAL_ENTITIES : enquadra
```

## 4. Fronteiras de confiança e invariantes da Sprint 1

1. **Zero confiança em filtro manual de aplicação:** todas as conexões de runtime usam papel PostgreSQL sem `BYPASSRLS` e executam `SET LOCAL app.current_tenant_id` dentro de transação.
2. **Zero chave privada em disco ou log:** binários `.pfx/.p12` e senhas são cifrados em memória volátil com DEK exclusiva do AWS KMS (AES-256-GCM) e têm os buffers zerados imediatamente após a operação.
3. **Zero mutação em auditoria:** o papel de aplicação possui apenas `INSERT` e `SELECT` em `audit_events`, cuja integridade é verificada pela cadeia `prev_hash -> event_hash` (SHA-256) e selada diariamente em S3 Object Lock por 1.830 dias.
4. **Zero operação com relógio fora da Hora Legal Brasileira:** o guardião de relógio alerta automaticamente caso a deriva contra `a.st1.ntp.br` ultrapasse 500 ms.

## 5. Critérios de pronto (Definition of Done) da Sprint 1

- Pipeline CI executando `pnpm typecheck`, `pnpm build` e varredura bloqueante de arquivos `.pfx/.p12/.key`.
- Banco PostgreSQL 16 provisionado com `001_initial_schema.sql` e `001_uf_capabilities_2026.sql` aplicados e validados.
- Teste automatizado comprovando bloqueio de leitura cruzada entre Tenant A e Tenant B via RLS.
- Teste automatizado comprovando rejeição imediata de `UPDATE` e `DELETE` na tabela `audit_events`.
- Teste de carga k6 no receptor de webhook com WireMock atingindo p99 abaixo de 150 ms sob 200 requisições simultâneas.
