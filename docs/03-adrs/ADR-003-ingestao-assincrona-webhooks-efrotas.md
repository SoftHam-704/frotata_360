# ADR-003 — Ingestão Assíncrona de Webhooks SERPRO e-Frotas (SLA < 1s)

- **Status:** Aceita
- **Data:** 2026-12-08

## Contexto

A documentação oficial da API SERPRO e-Frotas exige que o endpoint webhook do cliente responda HTTP 200 em menos de 1 segundo. Quando ocorre timeout ou erro 5xx, o SERPRO não faz retry imediato: o reenvio fica agendado apenas para uma janela diária às 23h. Atrasos de 24 horas podem fazer uma frota perder prazos de desconto SNE de 40% ou de indicação de condutor (NIC).

## Decisão

Desacoplar completamente a recepção HTTP do processamento de negócio usando o padrão **Transactional Inbox + Fila BullMQ/Redis**:

1. O endpoint `POST /v1/webhooks/serpro/efrotas` executa apenas quatro operações síncronas: validação de assinatura/mTLS, cálculo de chave de idempotência, gravação do payload bruto na tabela `efrotas_webhook_inbox` e publicação do identificador na fila `efrotas-webhooks` no Redis.
2. A resposta `HTTP 200 OK` é retornada imediatamente após a persistência, com meta de latência p99 inferior a 150 ms.
3. Todo processamento pesado (download de PDF do CRLV-e, conciliação de multas, cálculo de risco NIC e disparo de WhatsApp/e-mail/push) acontece de forma assíncrona e idempotente em `apps/worker`, com backoff exponencial e Dead Letter Queue (DLQ) monitorada.
4. Um job reconciliador a cada 5 minutos varre registros `RECEIVED` que não tenham sido enfileirados por falha momentânea de Redis, garantindo entrega efetiva mesmo sob queda do broker.

## Consequências

- **Positivas:** eliminação prática de timeouts junto ao SERPRO; proteção contra rajadas de milhares de notificações simultâneas; reprocessamento seguro e auditável a partir do payload original preservado.
- **Compromissos assumidos:** requer Redis em alta disponibilidade em produção e monitoramento ativo da fila DLQ.
