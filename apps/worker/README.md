# Workers Assíncronos (`apps/worker`) — SoftHam Frotas 360

Processo dedicado de consumo de filas **BullMQ + Redis** responsável por manter a API HTTP livre de processamento pesado e garantir o SLA de resposta `<1s` exigido pelo SERPRO e-Frotas.

## Filas planejadas (`src/queues/`)

| Fila | Responsabilidade | Política de falha |
| --- | --- | --- |
| `efrotas-webhooks` | Processar eventos gravados em `efrotas_webhook_inbox` (multas, CRLV-e, restrições e gravames) | 5 tentativas com backoff exponencial + DLQ monitorada |
| `sne-nic-deadlines` | Varredura diária de prazos de desconto SNE 40% e vencimento de indicação NIC (72h, 48h, 24h) | Reprocessamento idempotente |
| `cert-expiry-watchdog` | Alerta progressivo (60/30/15/7/1 dias) e bloqueio automático no vencimento do e-CNPJ (Art. 30) | Alerta operacional imediato |
| `renave-sync` | Execução assíncrona das chamadas à porta `RenavePartnerPort` e atualização de protocolos | Idempotência obrigatória por `case_id` |
| `fiscal-nfe-sync` | Emissão, consulta de autorização SEFAZ e guarda do XML/DANFE no bucket S3 | Retentativa controlada + alerta fiscal |
| `audit-worm-export` | Fechamento diário de lotes da tabela `audit_events` com envio ao S3 Object Lock (5 anos) | Alerta crítico de compliance |
