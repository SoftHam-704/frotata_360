# Design System & Paleta Oficial — SoftHam Frotas 360

- **Data:** 2026-12-08
- **Referência visual aprovada pelo Hamilton:** estética **Obsidian + Deep Petrol + Cyan Teal + Pure White** (*"Less Noise, More Impact"*), com tipografia geométrica **Satoshi** (`Medium 500` / `Bold 700`).
- **Tokens no código:** `packages/ui/src/tokens.ts`

---

## 1. Paleta de Cores Exata (Amostrada Pixel a Pixel do Print)

| Token | Nome | HEX | RGB | Papel na Interface |
|---|---|---|---|---|
| `canvas.obsidianFrame` | Obsidian Frame | `#010101` | `rgb(1, 1, 1)` | Moldura externa / fundo profundo de destaque |
| `canvas.obsidianSurface` | Obsidian Surface | `#0C1114` | `rgb(12, 17, 20)` | Fundo principal dos cards executivos (Dark Mode) e sidebar |
| `brand.deepPetrol` | Deep Petrol *(Swatch 1)* | `#033744` | `rgb(3, 55, 68)` | Cor primária escura, badges estruturais, headers e superfícies elevadas |
| `brand.cyanTeal` | Cyan Teal *(Swatch 2)* | `#047C94` | `rgb(4, 124, 148)` | Acento principal, botões CTA, links ativos, gráficos e foco |
| `brand.pureWhite` | Pure White *(Swatch 3)* | `#FDFEFF` | `rgb(253, 254, 255)` | Texto principal no Dark Mode e cards limpos no Light Mode |
| `brand.petrolMid` | Petrol Mid | `#184C59` | `rgb(24, 76, 89)` | Base de gradientes e superfícies secundárias no Dark Mode |
| `mist.mistTeal` | Mist Teal | `#74A7AA` | `rgb(116, 167, 170)` | Topo de gradientes atmosféricos e ícones secundários |
| `mist.slateMist` | Slate Mist | `#78959D` | `rgb(120, 149, 157)` | Texto secundário/subtítulos em Dark Mode |
| `mist.softIce` | Soft Ice Mist | `#9CB9C1` | `rgb(156, 185, 193)` | Bordas sutis (`1px` a 15–20% opacidade) e tags neutras |
| `brand.luminousCyan` | Luminous Cyan | `#68ACBF` | `rgb(104, 172, 191)` | Hover de botões, brilho de foco e realce de métricas |

### Cores Semânticas de Compliance CONTRAN (Harmonizadas)

| Status | Dark Mode | Light Mode | Uso |
|---|---|---|---|
| **Regular / Economia Auditada** | `#10B981` | `#0F8A5F` | Frota regular (80–100), SNE resgatado, NIC evitada |
| **Atenção / Prazo Crítico** | `#F59E0B` | `#D97706` | SNE vencendo em ≤ 7 dias, CNH/CRLV-e em ≤ 30 dias |
| **Crítico / Bloqueio** | `#EF4444` | `#DC2626` | Risco NIC iminente, CRLV-e vencido, bloqueio e-CNPJ Art. 30 |

---

## 2. Tipografia e Diretrizes Visuais

- **Display e UI:** `Satoshi` (`Medium 500` para rótulos/corpo, `Bold 700` para títulos e KPIs). Fallback: `Inter`, `system-ui`.
- **Dados técnicos e financeiros:** `JetBrains Mono` com `font-variant-numeric: tabular-nums` obrigatório para **placas Mercosul**, **CNPJs**, **valores em R$** e **contagens regressivas de prazo**.
- **Filosofia visual:** *"Less Noise, More Impact"* — cards limpos com bordas sutis (`rgba(156, 185, 193, 0.16)`), alto contraste nos números que decidem ação (reais e horas restantes), zero poluição visual.
- **Gradientes oficiais:**
  - Hero / Destaque: `linear-gradient(135deg, #0C1114 0%, #033744 55%, #047C94 100%)`
  - Tile / Banner: `linear-gradient(180deg, #74A7AA 0%, #184C59 100%)`

---

## 3. Prompt Pronto para Colar no Google AI Studio

```text
Crie o Design System completo e telas de alta fidelidade (React + Tailwind CSS) para o produto "SoftHam Frotas 360" — uma plataforma executiva brasileira de gestão de multas (SERPRO e-Frotas, SNE 40%, prevenção de multa NIC) e compliance documental de frotas (CRLV-e, CNH, e-CNPJ A1).

DIREÇÃO VISUAL ("Less Noise, More Impact" — Executive Dark Mode com suporte a Light Mode limpo):
- Fundo externo: #010101
- Superfície de cards (Dark): #0C1114
- Primária Petrol Escura: #033744
- Acento Principal (CTA / Foco): #047C94
- Branco Puro (Texto em Dark / Cards Light): #FDFEFF
- Gradiente Petrol: #74A7AA -> #184C59
- Texto Secundário / Muted: #78959D
- Bordas sutis (1px): rgba(156, 185, 193, 0.18) (#9CB9C1)
- Hover / Glow: #68ACBF
- Semânticas: Sucesso/Economia Auditada #10B981 | Alerta Prazo ≤7d #F59E0B | Crítico NIC/Bloqueio #EF4444
- Tipografia: Satoshi (Medium 500 e Bold 700) para UI e títulos; JetBrains Mono (tabular-nums) para placas Mercosul, CNPJs, prazos e valores em R$.

ENTREGÁVEIS DO DESIGN SYSTEM:
1. Paleta de tokens CSS variables (Dark + Light), escala tipográfica, botões (primário #047C94, secundário #033744, ghost, pill badges), inputs, tabelas densas e cards KPI.
2. Tela 1 — Torre de Controle 360° (Desktop):
   - 4 KPIs no topo separando honestamente: "Economia Real Auditada (R$)", "Risco NIC Monitorado (R$)", "Prazos Críticos 72h" e "Índice de Saúde da Frota (0-100)".
   - Fila de Urgência 72h com contagem regressiva e botão de ação direta ("Enviar Link ao Motorista").
   - Ranking de Custo de Infração por Motorista e por Placa.
3. Tela 2 — Fluxo Zero-App do Motorista (Mobile PWA 390px, sem login):
   - Aberta via link do WhatsApp.
   - Mostra placa, data/local/descrição da infração, valor e prazo NIC.
   - Campo rápido para confirmar os últimos 4 dígitos do CPF e 2 botões grandes de alto contraste: "Assumir Indicação" (#047C94) e "Contestar" (outline).
   - Cartão rápido para visualizar/baixar o CRLV-e digital do veículo.
```
