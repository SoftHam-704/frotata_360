# Testes de Carga (`tests/load/`)

Cenários k6 obrigatórios antes do lançamento comercial:

1. **Rajada de webhooks e-Frotas:** simular 200 requisições simultâneas no endpoint `POST /v1/webhooks/serpro/efrotas` exigindo p99 abaixo de 150 ms e zero respostas acima de 1.000 ms (requisito de SLA do SERPRO).
2. **Processamento assíncrono em lote:** validar drenagem completa de 5.000 eventos enfileirados em `apps/worker` sem perda de mensagens e sem duplicidade de multas.
