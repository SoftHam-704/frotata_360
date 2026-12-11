# Plano de Testes e Validação — Matriz de Compliance CONTRAN 2026

Este plano estabelece a bateria obrigatória de verificação automatizada e auditoria operacional para todas as normas mapeadas em [matriz_compliance_contran_2026.md](matriz_compliance_contran_2026.md). A conformidade do **SoftHam Frotas 360** é validada em código e banco a cada pull request, nunca apenas em revisões manuais antes do lançamento.

## Estratégia de validação em quatro camadas

1. **Camada 1 — Testes de Domínio e Contrato (CI em cada commit):** validam regras puras de roteamento das 27 UFs, elegibilidade de CNAE (Art. 7º), bloqueio de gravame (Circular 2/2026), bloqueio de e-CNPJ vencido (Art. 30), tradução de erros HTTP 422 do Renave-WS, cálculo SNE 40%/NIC e tabela de tarifas da Portaria 417/2026. A suíte inicial executável já está implementada em [tests/contract/compliance-contran-2026.test.mjs](../../tests/contract/compliance-contran-2026.test.mjs).
2. **Camada 2 — Testes de Integração e Banco PostgreSQL 16 (CI em cada PR):** executam provas reais contra PostgreSQL 16 + Redis + WireMock comprovando isolamento `FORCE ROW LEVEL SECURITY`, imutabilidade de `audit_events`, encadeamento SHA-256, Envelope Encryption do cofre A1 e idempotência do webhook inbox.
3. **Camada 3 — Testes de Carga e Resiliência (pré-release):** executam rajadas k6 no receptor `/v1/webhooks/serpro/efrotas` (SLA < 1s), simulação de queda do Redis (reconciliador de 5 min), simulação de falha do integrador RENAVE primário (failover `partner-a` -> `partner-b`) e exercício cronometrado de disaster recovery (RTO <= 4h).
4. **Camada 4 — Auditoria Documental e Jurídica (Stage Gates):** conferência de contratos com integradores parceiros (ausência de vínculo societário e cláusula de portabilidade <= 60 dias), revisão de faturas sem venda casada (Art. 32 § 3º) e validação de Object Lock WORM de 1.830 dias em `sa-east-1`.

## Catálogo rastreável de casos de teste (`CT-01` a `CT-24`)

### Bloco A — Resolução CONTRAN nº 1.026/2026 (RENAVE, Integradores, e-CNPJ e Segurança)

| ID | Dispositivo legal | Cenário de teste | Entrada / Pré-condição | Resultado esperado | Camada / Gate |
| --- | --- | --- | --- | --- | --- |
| `CT-01` | Art. 7º (CNAE elegível) | Revenda em UF ativa RENAVE | CNPJ CNAE `4511102`, placa UF `SP`, sem gravame, e-CNPJ válido | Roteia para `RENAVE_PARTNER` com `dispensesPhysicalEntryInspection = true` | Camada 1 (CI) |
| `CT-02` | Art. 7º (Frota/Locadora) | Frota circulante em UF ativa RENAVE | CNPJ transportadora CNAE `4930202`, placa UF `SP` | Bloqueia trilha RENAVE direta e roteia automaticamente para `ATPV_E_DIGITAL` | Camada 1 (CI) |
| `CT-03` | Mapa de adesão 27 UFs | Revenda em UF em homologação (`BA`, `PB`, `RO`) | CNPJ CNAE `4511102`, placa UF `BA` | Roteia automaticamente para `ATPV_E_DIGITAL` com motivo explícito de homologação | Camada 1 (CI) |
| `CT-04` | Mapa de adesão 27 UFs | Revenda em UF não aderida (`RJ`, `CE`, `DF`, etc.) | CNPJ CNAE `4511102`, placa UF `RJ` | Roteia automaticamente para `ATPV_E_DIGITAL` sem erro bloqueante ao usuário | Camada 1 (CI) |
| `CT-05` | Anexo 1.3.2 (Vedação integrador) | Verificação de isolamento de integrador parceiro | Inspeção de arquitetura e contratos comerciais | Zero credenciamento direto SoftHam como integradora; chamadas apenas via `RenavePartnerPort` | Camada 4 (Gate 3) |
| `CT-06` | Portabilidade <= 60 dias | Troca de integrador RENAVE por configuração | Alterar `RENAVE_ACTIVE_PROVIDER` de `partner-a` para `partner-b` | Nova operação conclui no parceiro B mantendo 100% dos protocolos históricos intactos | Camada 3 (Fase 2) |
| `CT-07` | Art. 30 (Bloqueio e-CNPJ vencido) | Tentativa de desmobilização com A1 expirado | Certificado com `valid_to < NOW()` | Lança erro bloqueante citando Art. 30 e grava tentativa em `audit_events` | Camada 1 e 2 (CI) |
| `CT-08` | Art. 30 (Watchdog preventivo) | Alerta progressivo antes do vencimento | Certificados vencendo em 60, 30, 15, 7 e 1 dia | Worker dispara notificações escalonadas e altera status para `EXPIRED_BLOCKED` no vencimento | Camada 2 (Sprint 1) |
| `CT-09` | Art. 32 § 3º (Vedação venda casada) | Transparência de fatura e contratação modular | Tenant contrata SaaS sem add-on RENAVE e sem pagamento em lote | Plano ativa normalmente; fatura separa mensalidade SaaS de tarifas SERPRO (Port. 417/2026) | Camada 2 e 4 (MVP) |
| `CT-10` | CTB art. 330 § 5º (Multa R$ 293,47) | Pré-checagem fiscal antes de estoque RENAVE | Tentativa de entrada em estoque sem chave NF-e de 44 dígitos válida | Operação bloqueada antes da chamada externa, evitando registro irregular | Camada 2 (Fase 2) |
| `CT-11` | Logs imutáveis 5 anos | Tentativa de adulteração da trilha de auditoria | Papel `app_runtime` executa `UPDATE` e `DELETE` em `audit_events` | PostgreSQL retorna `permission denied` e cadeia SHA-256 permanece íntegra | Camada 2 (Sprint 1) |
| `CT-12` | Hora Legal Brasileira (NTP.br) | Verificação de deriva de relógio | Execução de `scripts/check-ntp-br.ps1` e simulação de drift > 500 ms | Deriva em produção <= 500 ms contra `a.st1.ntp.br`; drift artificial dispara alerta crítico | Camada 2 e 3 (Sprint 1) |
| `CT-13` | Datacenter Brasil + RTO <= 4h | Exercício de restauração de desastre em `sa-east-1` | Simulação de perda da AZ primária RDS e rebuild via Terraform | Restauro completo em região `sa-east-1` cronometrado abaixo de 4h e RPO <= 15 min | Camada 3 (Pré-Go-Live) |

### Bloco B — Circular SENATRAN nº 2/2026, Resoluções 1.027/2026 e 1.032/2026

| ID | Dispositivo legal | Cenário de teste | Entrada / Pré-condição | Resultado esperado | Camada / Gate |
| --- | --- | --- | --- | --- | --- |
| `CT-14` | Circular SENATRAN nº 2/2026 | Bloqueio de venda com gravame financeiro ativo | Veículo com `hasActiveFinancingGravame = true` em UF ativa SP | Domínio bloqueia abertura da transferência citando Circular 2/2026 | Camada 1 e 2 (CI) |
| `CT-15` | Renave-WS HTTP 422 | Tradução de erro 422 de gravame/e-CNPJ/NF-e | Payload 422 contendo `mensagemParaUsuarioFinal` | `mapRenave422Error` preserva mensagem oficial e devolve orientação prática acionável | Camada 1 (CI) |
| `CT-16` | Res. CONTRAN nº 1.027/2026 | CRLV-e digital e disponibilidade offline no app | Motorista sem conectividade abre placa alocada no app mobile | CRLV-e em cache cifrado exibe QR Code válido e data de exercício correta | Camada 2 (Fase 1B) |
| `CT-17` | Res. CONTRAN nº 1.027/2026 | Trilha ATPV-e com assinatura eletrônica avançada/qualificada | Processo em status `AWAITING_SIGNATURE` | Processo só avança para `COMPLETED` após webhook validado de assinatura Gov.br/ICP | Camada 2 (Fase 2) |
| `CT-18` | Res. CONTRAN nº 1.032/2026 | Dispensa de vistoria física na entrada de estoque RENAVE | Veículo usado entrando em estoque RENAVE em UF ativa (`PR`, `MG`, `SP`) | Sistema dispensa exigência de laudo ECV e anexa dossiê fotográfico do pátio | Camada 1 e 2 (Fase 2) |

### Bloco C — SERPRO e-Frotas, SNE 40%, NIC, Portaria 417/2026 e LGPD/RLS

| ID | Dispositivo / Regra | Cenário de teste | Entrada / Pré-condição | Resultado esperado | Camada / Gate |
| --- | --- | --- | --- | --- | --- |
| `CT-19` | SLA Webhook SERPRO (< 1s) | Rajada de 200 webhooks simultâneos no receptor | Script k6 contra `POST /v1/webhooks/serpro/efrotas` | 100% `HTTP 200`, p99 <= 150 ms, zero respostas >= 1.000 ms e zero duplicidade | Camada 3 (Sprint 1) |
| `CT-20` | Idempotência e queda do Redis | Reenvio duplicado + falha momentânea de fila | Mesmo `provider_event_id` enviado 3x; Redis pausado por 60s | Apenas 1 registro processado; reconciliador drena fila sem perda após retorno do Redis | Camada 2 (Sprint 1) |
| `CT-21` | CTB art. 284 (SNE 40%) e art. 257 § 8º (NIC) | Cálculo do painel Dinheiro na Mesa | Frota 35 veículos com multas elegíveis a SNE e condutores pendentes | Calcula desconto exato de 40%, multa NIC = 2× a multa original, exposição total (multa + NIC) = 3× e múltiplo de ROI correto | Camada 1 (CI) |
| `CT-22` | Portaria SENATRAN nº 417/2026 | Conferência de tarifas SERPRO cadastradas | Leitura de `SERPRO_TARIFF_2026_CENTS` | Valores exatos: RENAVE R$ 5,48; e-Frotas R$ 0,32–0,45; push R$ 0,79–1,12; venda R$ 6,28 | Camada 1 (CI) |
| `CT-23` | Isolamento Multi-Tenant (RLS) | Tentativa de leitura cruzada Tenant A -> Tenant B | Query direta sem `WHERE tenant_id` sob contexto do Tenant A | Retorna 0 registros do Tenant B; `INSERT` com `tenant_id` divergente falha no Postgres | Camada 2 (Sprint 1) |
| `CT-24` | LGPD + Retenção de 5 anos | Proteção de chaves A1 e anonimização pós-prazo | Inspeção de logs, dump de `certificates_a1` e rotina de anonimização CPF/CNH | Zero `.pfx`/senha em texto claro; anonimização de PII preserva cadeia SHA-256 de auditoria | Camada 2 e 4 (MVP) |

## Critérios objetivos de Go / No-Go por marco

| Marco | Casos bloqueantes (100% aprovação obrigatória) | Evidência arquivada |
| --- | --- | --- |
| Encerramento Sprint 1 (Fundação) | `CT-07`, `CT-08`, `CT-11`, `CT-12`, `CT-19`, `CT-20`, `CT-23` | Relatório CI + relatório k6 + log NTP.br |
| Go-Live MVP (Semana 16 — Frota Ativa) | Todos da Sprint 1 + `CT-09`, `CT-13`, `CT-16`, `CT-21`, `CT-22`, `CT-24` | Relatório DR (`sa-east-1`) + revisão fiscal de fatura |
| Go-Live Fase 2 (Semana 24 — Desmobilização RENAVE) | Todos os 24 casos (`CT-01` a `CT-24`) | Evidência de homologação com 2 integradores + failover |

## Como executar agora a suíte automatizada de domínio (Camada 1)

Na raiz do repositório, execute com o Node.js 22 já instalado na máquina:

```powershell
node --test tests/contract/compliance-contran-2026.test.mjs
```
