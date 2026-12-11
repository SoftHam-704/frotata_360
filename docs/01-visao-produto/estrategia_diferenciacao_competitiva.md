# Estratégia de Diferenciação Competitiva — SoftHam Frotas 360

- **Data:** 2026-12-08
- **Responsável:** Gerência de Projeto — SoftHam Frotas 360
- **Aprovação estratégica:** Hamilton (decisões `D-01` a `D-04` aprovadas em 2026-12-08)
- **Padrão de evidência:** `STD-001` (toda afirmação carrega seu nível `E0`–`E4`).

---

## 1. Mapa Honesto da Concorrência

O mercado brasileiro de gestão de multas e frotas **não é vazio**. Tentar competir sendo "mais um painel de multas" ou "mais um sistema de loja de seminovos" leva a guerra de preço. Abaixo está o retrato real dos concorrentes levantados no estudo de caso:

| Categoria | Concorrentes observados | Proposta central | Fraqueza estrutural explorável | Evidência |
|---|---|---|---|---|
| **Leitores de Multas / SNE** | Frota 162, MultaZero, Recursos de Trânsito (ref. R$ 15/veículo) | Monitoram infrações via e-Frotas, alertas SNE 40% e pagamento em lote | Enxergam a placa isolada. **Não sabem qual motorista estava dirigindo na viagem**, não cruzam com MDF-e/escala, dependem de processo manual para descobrir o infrator e frequentemente inflam ROI creditando a si os 40% que o governo já dá | `E2` (fontes `[13]`, `[15]`, `[16]` em `estudo_caso_monetizacao_renave_frota_softham.md`) / `E0` (lacuna de cruzamento operacional) |
| **Gestão de Frota Genérica** | Sofit (R$ 39,90/veículo, mín. 20), FroX (R$ 50/caminhão) | Manutenção, checklists, abastecimento e custos gerais | Onboarding pesado e ticket alto; não possuem emissor fiscal próprio (CT-e/MDF-e/NF-e) nem gestão profunda de pneus por eixo em ledger imutável; não entram leve em 5 minutos | `E2` (fontes `[14]`, `[17]` do estudo) / `E0` (atrito de entrada) |
| **Sistemas de Revenda / RENAVE** | 16+ sistemas (Revendou R$ 119,90, ItCar R$ 139, Simples Veículo R$ 169,90, RPM Systems R$ 189,90, AutoCerto, BNDV) | Estoque de loja, classificados (Webmotors/OLX) e ponte RENAVE | Mercado saturado em guerra de preço com churn alto; não atendem a dor diária de frota circulante em 100% das 27 UFs | `E2` (fontes `[18]`, `[19]`, `[20]` do estudo) |

> **Conclusão estratégica:** não vamos vencer tentando ser o 17º sistema de loja nem o 4º leitor genérico de multas. Vamos vencer atacando exatamente o ponto cego onde **nenhum** deles atua bem: **a conexão entre a infração, o motorista real na estrada, a operação da transportadora e a prova financeira auditável**. `E0`

---

## 2. Os 5 Diferenciais Concretos do SoftHam Frotas 360

### Diferencial 1 — Fluxo Zero-App do Motorista (Indicação de Condutor em 2 Toques via WhatsApp + PWA)
- **Dor real:** a multa NIC (Não Identificação de Condutor, CTB art. 257 § 8º) gera uma multa NIC de 2× a multa original (a original continua devida) quando a empresa perde o prazo porque o motorista está na estrada, não baixa aplicativo, esquece senha ou demora para assinar papel. `E2` (CTB art. 257 § 8º; fonte `[13]` do estudo)
- **Como superamos todos os concorrentes:** na Fase 1, **o motorista não precisa instalar aplicativo na loja nem decorar senha**. Assim que o webhook e-Frotas registra a infração, o sistema envia um link seguro (token temporário) no WhatsApp com local, data, valor e prazo. Em 2 toques no navegador (PWA), o motorista visualiza a infração, assina o termo digital de indicação (registrando IP, data/hora do servidor e hash SHA-256 na trilha WORM) ou abre contestação, e também acessa o CRLV-e atualizado. `E0` (hipótese de maior adesão a validar nos pilotos)

### Diferencial 2 — Auto-Sugestão de Condutor pelas Arestas da SoftHam (TyresControl + MeuDFe)
- **Dor real:** nos leitores de multa tradicionais, quando chega uma autuação, o gestor ainda perde tempo caçando em planilhas ou grupos de WhatsApp *quem estava com aquele caminhão naquele dia e horário*. `E0`
- **Como superamos todos os concorrentes:**
  - Para **clientes novos** (autonomia comercial total): tabela simples de alocação/escala motorista ↔ veículo dentro do próprio Frotas 360.
  - Para **clientes da casa** (integração pelas arestas): conector opcional read-only que cruza `placa + data/hora da infração` com as **viagens do TyresControl** (`E3` em produção) e com os **motoristas vinculados nos MDF-e do MeuDFe** (`E3` em produção). O sistema já abre a multa sugerindo o motorista provável com a evidência da viagem/MDF-e. `E2` (capacidades confirmadas em `products/tyrescontrol/contexto.md` e `products/meudfe/contexto.md`)

### Diferencial 3 — Extrato Forense de Economia Real + Custo de Infração por Motorista/Placa
- **Dor real:** concorrentes prometem "40% de economia com SNE", mas o diretor financeiro sabe que o desconto de 40% é dado pelo governo no aplicativo oficial, não pelo software. `E2` (CTB art. 284; `roi-engine.ts`)
- **Como superamos todos os concorrentes:** transparência radical. O Frotas 360 separa em tela e relatório:
  1. **Referência legal SNE (governo)** — apenas informativo;
  2. **Economia Real Auditada pela plataforma** — apenas multas em janela crítica (≤ 7 dias) resgatadas após alerta e NICs evitadas com termo de indicação concluído no prazo;
  3. **Ranking de Custo de Infração por Motorista e por Placa** — mostra ao dono qual motorista ou rota está comendo a margem do frete. `E2` (`packages/shared-domain/src/roi-engine.ts`)

### Diferencial 4 — IRIS Copiloto de Frota (Lei Zero: o banco calcula, a IA não chuta)
- **Dor real:** gestores de transportadoras pequenas e médias não têm tempo para filtrar 10 telas e exportar planilhas. `E0`
- **Como superamos todos os concorrentes:** o Frotas 360 nasce preparado para a **IRIS Global** da SoftHam (já em produção no RepOne, QuickCash e MeuDFe — `E3`).
  - **Fase A (Conhecimento):** tira dúvidas operacionais e regulatórias (prazos SNE, regras NIC, CRLV-e, CNH) a partir do Corpus oficial.
  - **Fase B (Autoatendimento read-only, após War Game dedicado):** responde perguntas diretas com dados exatos do banco (*"Quais multas perdem o desconto de 40% esta semana?"*, *"Qual motorista gerou mais risco NIC nos últimos 90 dias?"*, *"Quais CNHs vencem em 30 dias?"*). `E2` (`PLY-006-Dar-IRIS-a-um-Produto.md`)

### Diferencial 5 — Entrada Leve em 5 Minutos + Escada Natural Completa (Sem Trocar de Fornecedor)
- **Dor real:** ERPs de frota são lentos e caros para implantar; leitores de multa são rasos e não acompanham o crescimento da transportadora. `E0`
- **Como superamos todos os concorrentes:** o cliente entra em minutos pela dor mais urgente e barata (**Multas + NIC + CRLV-e + CNH**, funcionando em 100% das 27 UFs desde o dia 1) e, conforme amadurece, pluga sem retrabalho **TyresControl** (pneus/viagens/diesel), **MeuDFe** (CT-e/MDF-e/NF-e) e a **Fase 2 de Desmobilização** (ATPV-e digital + integrador RENAVE parceiro). `E2` (portfólio SoftHam)

---

## 3. Matriz Comparativa Direta

| Capacidade | Leitores de Multa (Frota 162 / MultaZero) | Gestão de Frota Genérica (Sofit / FroX) | Revenda RENAVE (16+ apps) | **SoftHam Frotas 360** |
|---|:---:|:---:|:---:|:---:|
| Monitoramento SERPRO e-Frotas / SNE / NIC (27 UFs) | Sim | Parcial / Não | Não | **Sim (Fase 1)** |
| Indicação NIC em 2 toques via WhatsApp/PWA (Zero-App) | Parcial / App | Não | Não | **Sim (Fase 1)** |
| Auto-sugestão de condutor cruzando Viagens / MDF-e | Não | Não | Não | **Sim (Arestas TyresControl / MeuDFe)** |
| Extrato forense sem inflar desconto SNE do governo | Não | Não | Não | **Sim (Fase 1)** |
| Assistente IA auditável (Lei Zero: banco calcula) | Não | Não | Não | **Sim (IRIS Fase A → B)** |
| Escada nativa para Pneus (ledger) e Fiscal (CT-e/MDF-e) | Não | Não | Não | **Sim (Ecossistema SoftHam)** |
| Desmobilização 27 UFs (ATPV-e + RENAVE parceiro) | Não | Não | Só RENAVE | **Sim (Fase 2)** |
