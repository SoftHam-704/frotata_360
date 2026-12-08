# Testes de Contrato (`tests/contract/`)

Testes automatizados que garantem aderência dos pacotes `packages/efrotas-contract` e `packages/renave-contract`:

1. Validação dos payloads oficiais contra a especificação OpenAPI do **SERPRO Renave-WS Homologação** (48 endpoints) e mapeamento de erros HTTP 422 (`mensagemParaUsuarioFinal`).
2. Validação do contrato de entrada e idempotência do webhook **SERPRO e-Frotas**.
3. Teste automatizado de isolamento **Row-Level Security (RLS)** no PostgreSQL garantindo zero vazamento entre tenants diferentes e imutabilidade da tabela `audit_events`.
