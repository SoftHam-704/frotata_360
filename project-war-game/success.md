# Critérios de Sucesso (`success.md`) — SoftHam Frotas 360 (Fase 1)

## 1. Critérios de Qualidade do Próprio War Game (Checklist Concluído)

- [x] Fases claras (Fase 0 a Fase 5) com escopo explícito e seção **"O que NÃO será feito"**.
- [x] Cenários otimista, pessimista, ação, reação e contra-ação em todas as fases.
- [x] Modos de falha, detecção, recuperação, critérios de saída, critérios de aborto e orçamento de tentativas (máx. 2) em todas as fases.
- [x] Tabela Mestra de Riscos (`R-01` a `R-18`) cobrindo multi-tenant, SERPRO `< 1s`, cofre A1, WORM, NIC, WhatsApp, IRIS e segredos.
- [x] Unknown Unknowns e Armadilhas de Ferramentas/APIs documentados.
- [x] `ledger.md` separando claramente o que roda sem credencial (Fases 0–4) do que exige credencial do Hamilton (Fase 5).
- [x] **Os NÃOs respeitados:** zero código de produção alterado, zero dependência instalada, zero escrita no Corpus oficial, zero commit/push sem autorização.

---

## 2. Definition of Done (DoD) Objetivo da Fase 1 do Produto

A Fase 1 do **SoftHam Frotas 360** só é considerada **PRONTA** quando todos os critérios abaixo forem medidos e comprovados (`E2`/`E3`):

1. **Isolamento Multi-Tenant (`E2`):** banco `basefrotas` rodando em *schema-per-tenant* via `SET LOCAL search_path` com teste automatizado de concorrência provando zero vazamento entre 2 tenants.
2. **Cofre A1 & Compliance (`E2`):** upload de `.pfx` cifrado em AES-256-GCM (fail-closed), leitura X.509 de validade/CNPJ e bloqueio automático no segundo exato da expiração + cadeia WORM SHA-256 íntegra sob concorrência.
3. **SLA SERPRO `< 1s` (`E2`/`E3`):** endpoint `/v1/webhooks/serpro/efrotas` respondendo HTTP 200 com p99 `< 200 ms`, idempotência exata (`external_event_id`), worker `SKIP LOCKED` e `DEAD_LETTER` testados.
4. **Diferencial Competitivo Vivo (`E2`/`E3`):**
   - Motorista consegue abrir link seguro no celular (PWA, sem instalar app), confirmar identidade e assinar indicação de condutor (NIC) em 2 toques com prova WORM;
   - Extrato forense separa referência legal SNE (40%) de economia realmente medida/auditada (sem dupla contagem);
   - Ranking de custo de infração por motorista e por placa disponível no portal.
5. **IRIS Fase A (`E2`):** `/api/iris/ask` respondendo dúvidas regulatórias e operacionais a partir do `contexto.md` + `CODEX-DA-IRIS.md`, recusando inventar números da frota.
6. **Validação em Campo (`E3`):** 3 a 5 frotas piloto operando em Hostinger/Nuvion com eventos reais do SERPRO e-Frotas e economia medida real conferida pelo cliente.
