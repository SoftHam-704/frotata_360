# Critérios de Sucesso (`success-v2-renave.md`) — War Game v2 Dual-Profile RENAVE

## 1. Qualidade do Próprio War Game v2 (Metade 1 — Verificado)
- [x] Inventário real baseado nos arquivos e tabelas efetivos do repositório (`21` tabelas, `28` arquivos API, `28` componentes Web, `86` testes).
- [x] Fases claras (`R0` a `R5`) com escopo explícito e seção **"O que NÃO será feito"**.
- [x] Ação · Reação · Contra-ação · Suposições otimista e pessimista · Modos de falha · Detecção · Recuperação em todas as fases.
- [x] Critérios de saída, critérios de aborto, orçamento (tokens/chamadas/tempo/tentativas) e bloco YAML de despacho Gemini em todas as fases.
- [x] Tabela Mestra de Riscos (`R-19` a `R-32`) com "quem decide" e "como recuperar".
- [x] Unknown Unknowns e Armadilhas de Ferramentas/Ambiente Windows/Antigravity documentados.
- [x] Versões anteriores (`war-game-v1.md`, `ledger.md`, `success.md`) preservadas intactas.
- [x] **Os 15 NÃOs respeitados:** zero código de produção alterado, zero migration rodada, zero dependência instalada, zero commit/push, zero segredo exposto.

---

## 2. Gate de Entrada da Metade 2 (Obrigatório Antes da Fase R0)
Só avançar para a Fase R0 quando todos os itens abaixo forem verdadeiros:
- [ ] Todas as decisões `D-07` a `D-12` aprovadas por escrito pelo Hamilton e registradas no `ledger-v2-renave.md`.
- [ ] Nenhum item crítico do `ledger-v2-renave.md` aberto sem decisão.
- [ ] Versão boa atual protegida (`v1.0-frotas-baseline`, se `D-12` aprovada).
- [ ] Cada fase tem critério de saída, critério de aborto, orçamento e bloco de despacho Gemini.
- [ ] Executor frio consegue iniciar a Fase R0 lendo apenas os 3 documentos de `project-war-game/`.

---

## 3. Definition of Done (DoD) Objetivo da Versão Dual-Profile (`FROTA` + `GARAGEM_RENAVE`)
A entrega só é considerada **PRONTA** quando todos os critérios abaixo forem comprovados com evidência (`E2`/`E3`):
1. **Regressão Zero no Perfil `FROTA` (`E2`):** `86/86` testes existentes verdes + login/navegação no tenant `135` (`FROTA`) idênticos à baseline.
2. **Isolamento Multi-Tenant e Multi-Perfil (`E2`):** `25/25` tabelas em `renave.frotas` com `RLS + FORCE` verificado em `pg_class` + testes provando HTTP `403` quando `FROTA` tenta `/api/renave-dealer/*` e zero vazamento entre 2 CNPJs de garagem.
3. **Conformidade Regulatória CONTRAN 1.026/2026 (`E2`):** bloqueio de `7490-1/04` e CNAE secundário, roteamento correto nas 27 UFs (`RENAVE Usados` vs `ATPV-e Digital`), validação módulo 11 de chave NF-e 44 dígitos, bloqueio Art. 30 com A1 vencido, trava de gravame/multa na saída e cadeia WORM SHA-256 íntegra.
4. **Experiência Completa de Garagem (`E2`):** tenant demo `GARAGEM_RENAVE` operando ponta a ponta (Painel RENAVE → Entrada Estoque → Consignação Eletrônica → Venda/ATPV-e + Margem Líquida → Link Zero-App `/m/:token` do Comprador → Auditoria WORM) com build limpo (`tsc --noEmit` + `vite build --emptyOutDir=false`).
5. **Auditoria Adversarial (`E2`):** subagente `revisor` (`EnableWriteTools: false`, `Model: "pro"`) sem achados críticos abertos antes da Fase R5.
6. **Validação em Campo (`E3` — Fase R5):** 1 ciclo real homologado em SERPRO/Integradora + 3 garagens piloto operando.
