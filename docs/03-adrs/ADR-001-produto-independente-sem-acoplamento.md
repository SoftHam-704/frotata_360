# ADR-001 — Autonomia Comercial com Integração pelas Arestas da Frota SoftHam

- **Status:** Aceita (Revisão 2 — substitui a versão inicial de isolamento absoluto)
- **Data:** 2026-12-08
- **Decisores:** Hamilton (Direção SoftHam Sistemas) / Gerência de Projeto

> **Histórico de revisão:** a Revisão 1 (Manus IA) propôs isolamento absoluto de banco, auth, fiscal e IA. A revisão contra a Constituição da SoftHam (Artigos 5, 9 e 16) e o `RECADO-PARA-MANUS-IRIS-GLOBAL-E-CORPUS.md` identificou conflito direto e perda da maior vantagem competitiva da casa (cross-sell e cruzamento operacional com TyresControl e MeuDFe). Em **2026-12-08**, o Hamilton aprovou a Revisão 2 (`D-01`).

## Contexto

O **SoftHam Frotas 360** precisa atender dois públicos ao mesmo tempo sem criar atrito comercial nem duplicar o que a SoftHam já opera em produção (`E3`):

1. **Clientes novos** (transportadoras, locadoras e frotas corporativas que ainda não usam outros sistemas da SoftHam) precisam ativar o Frotas 360 em minutos, sem pré-requisito de contratar outro produto.
2. **Clientes da base SoftHam** (TyresControl e MeuDFe) representam a alavanca central de menor CAC e maior diferenciação competitiva — especialmente cruzando viagens/MDF-e para sugerir automaticamente o condutor de uma infração.

## Decisão

Adotar **Autonomia Comercial com Integração pelas Arestas da Frota SoftHam**:

1. **Zero pré-requisito para o cliente novo:** o Frotas 360 opera integralmente de forma autônoma na Fase 1 (cadastro de veículos, motoristas, escala local, multas e-Frotas/SNE/NIC, CRLV-e e CNH).
2. **Padrão técnico da casa (Art. 16 — Implementação de Referência):** o produto adota o padrão comprovado do RepOne/TyresControl/MeuDFe — banco dedicado `basefrotas` em PostgreSQL com *schema-per-tenant* via porteiro `salesmasters_master.empresas`, hospedagem Hostinger migrando para Nuvion (Brasil) e módulo compartilhado **IRIS** (começando pela Fase A — Conhecimento).
3. **Não reconstruir o que a casa já tem (Artigos 5 e 9):** o Frotas 360 **não** reimplementa gestão de pneus/diesel (TyresControl), **não** constrói emissor fiscal SEFAZ paralelo na Fase 1 (fronteira com MeuDFe para a Fase 2) e **não** cria IA paralela fora da IRIS Global.
4. **Conectores opcionais read-only pelas arestas:** quando o cliente também utiliza TyresControl ou MeuDFe, adaptadores opcionais de leitura consultam viagens/MDF-e por placa e período para pré-sugerir o motorista provável em novas infrações.

## Consequências

- **Positivas:** preserva venda direta sem atrito para clientes novos; cumpre integralmente a Constituição SoftHam; reduz drasticamente o escopo da Fase 1; cria diferencial real contra leitores de multa isolados (Frota 162, MultaZero).
- **Compromissos assumidos:** manter fronteiras documentadas no `contexto.md` (§7) e respeitar rigorosamente o padrão *schema-per-tenant* e o playbook `PLY-006` da IRIS.
