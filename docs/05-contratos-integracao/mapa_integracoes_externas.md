# Mapa de Integrações Externas — SoftHam Frotas 360

Todas as integrações externas entram no sistema através de portas hexagonais e adaptadores isolados. Nenhuma API de terceiros é chamada diretamente por controladores HTTP ou telas do frontend.

## Matriz de integrações

| Integração | Finalidade no produto | Protocolo e autenticação | Contrato no repositório | Contingência / Sandbox |
| --- | --- | --- | --- | --- |
| SERPRO e-Frotas (`efrotas.estaleiro.serpro.gov.br/efrotas/api/`) | Consulta de frota PJ, CRLV-e, restrições, gravames, multas RENAINF/SNE e recebimento de eventos push | HTTPS REST + OAuth2/mTLS + Webhook Push (SLA < 1s) | `packages/efrotas-contract` | WireMock local (`infra/docker/wiremock`) + sandbox SERPRO |
| Integradores RENAVE Parceiros (mínimo 2 provedores) | Entrada/saída de estoque RENAVE usados e novos nas 11 UFs ativas (evoluindo conforme adesão estadual) | HTTPS REST + mTLS / API Key por tenant | `packages/renave-contract` | Failover entre `PartnerAAdapter` e `PartnerBAdapter` + `SerproHomologAdapter` |
| SERPRO Renave-WS Homologação (`hom.renave.estaleiro.serpro.gov.br/renave-ws`) | Validação contínua dos 48 endpoints oficiais RENAVE, payloads e tratamento de erros 422 | OpenAPI REST + mTLS (ambiente gratuito 24/7 com mocks) | `packages/renave-contract` | Uso exclusivo para desenvolvimento, CI e testes de contrato |
| Gateway Fiscal NF-e Standalone (ex.: Nuvem Fiscal / Focus NFe) | Emissão autônoma de NF-e de venda de ativo imobilizado, compra para estoque e saída comercial | HTTPS REST + Token + Certificado A1 do cofre KMS | `apps/api/src/modules/fiscal-nfe` | Adaptador intercambiável (`FiscalNfePort`) + mock local |
| Assinatura Eletrônica (Gov.br / ICP-Brasil) | Coleta de assinatura avançada/qualificada em ATPV-e e termo de indicação de condutor (NIC) | OAuth2 / Webhook de documento assinado | `apps/api/src/modules/demobilization-renave` | Fallback para provedor secundário de assinatura qualificada |
| Provedor Financeiro e PIX (ex.: Asaas / Celcoin / Inter) | Cobrança recorrente SaaS, repasse transparente e pagamento em lote de guias SNE/IPVA/licenciamento | HTTPS REST + Webhooks de liquidação | `apps/api/src/modules/finance-payments` | Geração de remessa/guia manual quando liquidação automática estiver indisponível |
| Mensageria (WhatsApp Cloud API / SMTP / Expo Push) | Alertas de vencimento SNE 40%, indicação NIC no celular do motorista e alertas de certificado A1 | HTTPS REST / SMTP | `apps/worker/src/processors` | Canal redundante automático (Push -> WhatsApp -> E-mail) |

## Regras operacionais para chamadas externas

1. **Timeouts curtos e circuit breaker:** toda chamada síncrona externa usa timeout máximo de 8 segundos; operações lentas (como download de CRLV-e, emissão de NF-e ou sincronização RENAVE) rodam sempre em fila assíncrona no `apps/worker`.
2. **Idempotência obrigatória:** cada envio para integrador RENAVE, gateway de NF-e ou provedor de pagamentos carrega uma `idempotency_key` determinística ligada ao UUID do processo interno, evitando emissão duplicada de nota ou transferência duplicada após retentativa de rede.
3. **Tradução de erro para linguagem de negócio:** respostas HTTP 422 do ecossistema Renave-WS contendo `mensagemParaUsuarioFinal` são normalizadas por `packages/renave-contract/src/error-mapper.ts` e exibidas com ação corretiva clara no portal web.
4. **Sanitização de logs:** nenhum log de aplicação ou observabilidade grava binário de certificado A1, senha de certificado, token OAuth completo ou CPF/CNH sem mascaramento.
