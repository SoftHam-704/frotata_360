# Plano de Construção por Sprints — SoftHam Frotas 360

Este plano organiza a construção do **SoftHam Frotas 360** em quatro fases incrementais, priorizando geração de receita e validação com clientes reais na semana 16 antes de expandir para a esteira completa de desmobilização RENAVE.

## Premissa de equipe recomendada

O cronograma assume uma squad enxuta e sênior composta por 1 arquiteto/tech lead fullstack, 1 desenvolvedor backend Node.js/PostgreSQL, 1 desenvolvedor frontend/mobile React/Expo e 1 especialista de produto/QA atuando em sprints quinzenais.

## Cronograma detalhado

| Fase / Sprints | Semanas | Entregáveis concretos | Critério de pronto (Definition of Done) |
| --- | --- | --- | --- |
| Fase 0 — Fundação (Sprint 1) | Semanas 1–2 | Setup CI/CD, PostgreSQL 16 com RLS ativo, Redis/BullMQ, `iam-tenants`, `certificates-vault` (KMS), `compliance-audit` (hash SHA-256 + NTP.br) e WireMock SERPRO | Login multi-tenant funcionando, teste de isolamento RLS passando em CI e certificado A1 cifrado com bloqueio de expiração |
| Fase 1A — Núcleo e-Frotas e Dinheiro na Mesa (Sprints 2–3) | Semanas 3–6 | `fleet-core`, sincronização inicial e-Frotas, receptor webhook `<1s` (`efrotas-monitor`), renovação automática de CRLV-e e painel web **Dinheiro na Mesa** + **Torre de Controle 360°** | Onboarding completo de CNPJ de teste em menos de 5 minutos, webhook respondendo em p99 < 150 ms e cálculo automático de ROI na tela inicial |
| Fase 1B — Multas SNE/NIC e App Motorista (Sprints 4–5) | Semanas 7–10 | Módulo `fines-sne-nic`, contagem regressiva de desconto SNE 40%, fluxo digital de indicação de condutor (NIC), alertas WhatsApp/Push/E-mail e App Mobile (`apps/mobile`) perfil Motorista (CRLV-e offline + aceite NIC) | Motorista recebe alerta de multa no celular, assina termo digital de indicação em 2 toques e gestor acompanha redução de risco NIC no portal |
| Fase 1C — Operação TCO, Cobrança e Piloto MVP (Sprints 6–8) | Semanas 11–16 | Módulo `operations-tco` (checklists fotográficos mobile, manutenção, abastecimento, TCO/km e gatilho de venda), cobrança SaaS (`finance-payments`), faturamento transparente e onboarding de 3 a 5 frotas piloto | Piloto em produção na AWS `sa-east-1` com clientes reais validando economia mensal superior à assinatura (ROI > 1,5x) |
| Fase 2 — Esteira de Desmobilização, NF-e e RENAVE (Sprints 9–12) | Semanas 17–24 | Motor de 27 UFs em produção, módulo `fiscal-nfe` standalone, Trilha ATPV-e Digital com assinatura Gov.br/ICP, `demobilization-renave` com 2 integradores parceiros homologados (`PartnerA` e `PartnerB`) e perfil Pátio no app mobile | Transferência completa ponta a ponta testada em UF ativa RENAVE (ex.: SP/MG/PR) e em UF não aderida via ATPV-e, com failover testado entre parceiros |
| Fase 3 — Escala, Pagamento em Lote e ISO 27001 (Sprints 13–16) | Semanas 25–32 | Pagamento em lote de multas SNE e IPVA via PIX, dossiê veicular pay-per-use enriquecido, API pública opcional para ERPs de clientes, relatórios executivos de grupo econômico e consolidação de evidências ISO/IEC 27001 | Pagamento em lote conciliado automaticamente, API pública documentada em OpenAPI e trilha WORM auditada |

## Marcos de decisão de negócio (Stage Gates)

1. **Gate 1 (Semana 6):** validação do onboarding em 5 minutos e do painel Dinheiro na Mesa com 5 gestores de frota entrevistados.
2. **Gate 2 (Semana 16 — Go-Live MVP):** pelo menos 3 clientes pagantes ativos operando e-Frotas, SNE e NIC em produção sem falhas críticas de webhook.
3. **Gate 3 (Semana 20 — Parceria RENAVE):** assinatura de contrato técnico/comercial com dois integradores RENAVE credenciados sem vínculo societário antes da liberação geral da Fase 2.
