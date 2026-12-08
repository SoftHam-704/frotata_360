# ADR-004 — Adaptador Agnóstico para Integradores RENAVE e Motor Dinâmico de 27 UFs

- **Status:** Aceita
- **Data:** 2026-12-08

## Contexto

A Resolução CONTRAN nº 1.026/2026 veda que fornecedores de software de gestão automotiva atuem como integradores RENAVE credenciados (Anexo 1.3.2), exige patrimônio líquido de R$ 1 milhão e ISO/IEC 27001 em 270 dias para integradores, impõe portabilidade entre integradores em até 60 dias e restringe o uso do RENAVE a CNPJs com CNAE principal de comércio de veículos (Art. 7º). Além disso, apenas 11 estados operam RENAVE Usados em produção, 3 estão em homologação e 13 não aderiram.

## Decisão

1. **Não buscar credenciamento direto como Integrador RENAVE.** A SoftHam integra a produção do RENAVE exclusivamente por meio de integradores parceiros credenciados e sem vínculo societário cruzado.
2. **Isolar toda comunicação RENAVE atrás da porta `RenavePartnerPort`** (`packages/renave-contract/src/port.ts`), implementando obrigatoriamente três adaptadores: `SerproHomologAdapter` (ambiente gratuito 24/7 `Renave-WS Homologação` para desenvolvimento e testes automatizados), `PartnerAAdapter` (integrador primário) e `PartnerBAdapter` (integrador secundário de contingência e portabilidade).
3. **Criar o Motor Dinâmico de Capacidade por UF** (`packages/shared-domain/src/uf-capabilities.ts` sincronizado com tabela `uf_capabilities`), responsável por rotear cada desmobilização automaticamente entre Trilha RENAVE ou Trilha ATPV-e Digital (Resolução CONTRAN nº 1.027/2026) conforme UF do veículo e CNAE do CNPJ vendedor.

## Consequências

- **Positivas:** conformidade legal total sem imobilizar R$ 1 milhão de capital; portabilidade operacional de integrador em horas em vez de 60 dias; operação imediata nas 27 UFs do país desde o dia 1.
- **Compromissos assumidos:** negociação comercial e homologação de API com ao menos dois integradores parceiros antes do lançamento da Fase 2 (Desmobilização RENAVE).
