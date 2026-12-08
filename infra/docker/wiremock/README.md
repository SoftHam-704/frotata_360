# WireMock Local — Simulador SERPRO e Integradores (`infra/docker/wiremock/`)

Adicione nesta pasta os arquivos `mappings/*.json` para simular localmente:

1. Respostas de consulta e webhooks push do **SERPRO e-Frotas** (veículos, CRLV-e, gravames e multas SNE).
2. Cenários de erro HTTP 422 com `mensagemParaUsuarioFinal` do **Renave-WS** (gravame ativo, e-CNPJ vencido, divergência de chave NF-e).
3. Autorizações e rejeições SEFAZ do **Gateway Fiscal NF-e** e liquidações PIX em lote.

Com isso, toda a equipe desenvolve e roda testes automatizados sem depender de certificado A1 real nem de conectividade governamental externa.
