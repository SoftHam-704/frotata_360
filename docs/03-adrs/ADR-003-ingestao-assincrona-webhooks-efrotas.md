# ADR-003 — Ingestão Assíncrona de Webhooks SERPRO e-Frotas (SLA < 1s) via Transactional Inbox PostgreSQL

- **Status:** Aceita (Revisão 2 — remove dependência de Redis/BullMQ na Fase 1)
- **Data:** 2026-12-08
- **Decisores:** Hamilton (Direção SoftHam Sistemas) / Gerência de Projeto

> **Histórico de revisão:** a Revisão 1 exigia Redis + BullMQ em alta disponibilidade desde o dia 1. Em **2026-12-08**, aplicando o Artigo 10 (Simplicidade) sobre a infraestrutura Hostinger/Nuvion, o desenho da Fase 1 foi simplificado para Transactional Inbox nativo no PostgreSQL com `FOR UPDATE SKIP LOCKED`.

## Contexto

A API oficial do SERPRO e-Frotas exige resposta `HTTP 200` em **menos de 1 segundo** no endpoint de webhook (`E2`). Em caso de timeout ou erro 5xx, o reenvio ocorre apenas na janela diária das 23h, podendo fazer a frota perder prazos críticos de SNE (40%) ou de indicação de condutor (NIC). Ao mesmo tempo, introduzir Redis em alta disponibilidade antes do primeiro cliente cria um ponto extra de falha e custo operacional sem benefício comprovado.

## Decisão

Implementar **Transactional Inbox + Worker PostgreSQL (`FOR UPDATE SKIP LOCKED`)** na Fase 1:

1. **Recepção HTTP ultra-rápida (`POST /v1/webhooks/serpro/efrotas`):**
   - Executa apenas 3 passos síncronos: (a) validar assinatura HMAC/mTLS, (b) inserir o payload bruto em `efrotas_webhook_inbox` com chave única `external_event_id` (`ON CONFLICT DO NOTHING` para idempotência exata), e (c) responder `HTTP 200 OK` (meta p99 `< 150 ms`).
2. **Processamento assíncrono no mesmo banco:**
   - Um loop worker leve consome registros `status = 'RECEIVED'` usando `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 20`, processando conciliação de multas, cálculo de prazos SNE/NIC, sugestão de condutor e disparo de alertas WhatsApp/e-mail.
3. **Resiliência e DLQ:**
   - Falhas incrementam `attempts` com `next_retry_at` exponencial; após 5 tentativas, o registro passa para `DEAD_LETTER` com alerta operacional e possibilidade de reprocessamento manual a partir do payload bruto preservado.
4. **Critério objetivo para evoluir para Redis/BullMQ:**
   - Apenas se o volume real em produção ultrapassar capacidade confortável de polling no PostgreSQL (ex.: > 100 eventos/segundo sustentados ou p99 do endpoint > 300 ms).

## Consequências

- **Positivas:** cumpre com folga o SLA `< 1s` do SERPRO; zero infraestrutura extra (sem Redis para monitorar/pagar na Fase 1); garantia transacional ACID e idempotência nativa; reprocessamento forense garantido.
- **Compromissos assumidos:** manter índice parcial em `efrotas_webhook_inbox (next_retry_at) WHERE status = 'RECEIVED'` e monitorar o tamanho da fila e registros `DEAD_LETTER`.
