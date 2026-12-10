# Prompt para o Google AI Studio — Painel inicial do nicho Garagem

> Como usar: cole o texto abaixo da linha `=== INÍCIO DO PROMPT ===` até `=== FIM DO PROMPT ===` no Google AI Studio.
> Anexe junto, se puder: (1) captura de tela da **Torre de Controle 360°** (o painel da transportadora, que o cliente considera impecável), em tema escuro e claro; (2) captura do painel atual da garagem (o que deve ser substituído).
> O resultado volta como arquivos React/TSX. Eles entram no projeto por nós; o Google não toca em API nem em banco.

=== INÍCIO DO PROMPT ===

## 1. Papel e objetivo

Você é um designer de produto sênior e engenheiro front-end. Desenhe e implemente a **tela inicial (painel) do nicho "Garagem"** do SoftHam Frotas 360, um SaaS brasileiro multiempresa para lojas de veículos (revendas, concessionárias) e frotas.

O painel de outro nicho do mesmo produto, a **Torre de Controle 360° (transportadora)**, é o padrão de qualidade que o cliente aprovou. O painel atual da garagem foi reprovado: ele é um grid de 10 cards idênticos, sem hierarquia, sem foco e sem identidade. Seu trabalho é elevar o painel da garagem ao **mesmo nível de acabamento e de hierarquia visual da Torre de Controle**, sem copiar o conteúdo dela (o domínio é outro).

## 2. Quem usa e para quê

Dono ou gerente de uma loja de veículos, em desktop (dia a dia) e no celular (consulta rápida, 390 px). Ele abre o painel de manhã e precisa responder em segundos:

1. **Quanto dinheiro está parado no pátio** e há quanto tempo? (capital no pátio, idade do estoque, capital parado)
2. **A loja está vendendo e com que margem?** (vendas e margem do período, vendas por mês, giro, desconto entre anúncio e fechamento)
3. **O que preciso resolver hoje?** (pendências no RENAVE, divergências de documentos, veículos aguardando consulta de aptidão, vendidos sem transferência do CRV)
4. **A loja está regular para operar?** (prontidão do cadastro)

## 3. O que torna a Torre de Controle boa (replique a lógica, não o conteúdo)

Estrutura de cima para baixo:

- **Faixa de comando** (sem hero de página, só texto forte): título grande, linha de metadados (empresa · CNPJ · contexto), à direita pills segmentadas de período e botões de ação.
- **Hero em 12 colunas** (7 + 5 no desktop, 6 + 6 em telas muito largas, 1 coluna abaixo de `lg`):
  - **Um card focal escuro** (fundo fixo `#0C1114` nos dois temas) com o número mais importante enorme, uma barra de composição e um gráfico embaixo. Tem textura de pontos (dot-matrix) e um halo/spotlight que segue o cursor.
  - **Coluna direita** com 3 a 4 cards menores de tratamentos DIFERENTES entre si (um com medidor, outros com barra de progresso e contador), em sub-grid de 2 colunas.
- **Cockpit de urgência**: uma seção larga com barra de ferramentas (busca, ordenação, abas de status com contagem) e, abaixo, **lista à esquerda + dossiê fixo (sticky) à direita** do item selecionado.
- **Linha de inteligência** (7 + 5): um radar de barras clicáveis + donut, ao lado de uma lista de alertas filtrável.
- **Ranking em tabela** largura total, com abas e ordenação.

A hierarquia vem de: 1 card focal > 3 a 4 cards de apoio com formatos diferentes > cockpit de ação > análise > tabela. **Nada de grid uniforme.** Cada bloco tem um papel distinto.

## 4. Design system (obrigatório: use exatamente isto)

**Stack:** React + TypeScript, **Tailwind CSS v4**, `motion/react` (animação), `lucide-react` (ícones). **Nenhuma biblioteca nova.** Gráficos em **SVG inline feito à mão** (sem Recharts, Chart.js etc.).

**Fontes:** `Satoshi` 500/700 (corpo e títulos; fallback `Plus Jakarta Sans`, `system-ui`) e `JetBrains Mono` 400–700 para **todos os números, placas, datas, chips e eyebrows**, sempre com `tabular-nums` (classe `.font-data`).

**Tokens (CSS variables). Use as variáveis; não escreva hex solto onde existir token:**

| Variável | Claro | Escuro |
|---|---|---|
| `--bg-canvas` | `#F2F6F7` | `#010101` |
| `--bg-surface` | `#FDFEFF` | `#0C1114` |
| `--bg-surface-elevated` | `#E8F0F2` | `#11191E` |
| `--bg-surface-hover` | `#E1ECEF` | `#152128` |
| `--text-primary` | `#0C1114` | `#FDFEFF` |
| `--text-secondary` | `#49646D` | `#9CB9C1` |
| `--text-muted` | `#5F7A83` | `#78959D` |
| `--border-subtle` | `rgba(3,55,68,.12)` | `rgba(156,185,193,.18)` |
| `--border-strong` | `rgba(3,55,68,.22)` | `rgba(156,185,193,.30)` |
| `--status-regular` | `#0F8A5F` | `#10B981` |
| `--status-warning` | `#D97706` | `#F59E0B` |
| `--status-critical` | `#DC2626` | `#EF4444` |

Marca: `deep-petrol #033744`, `cyan-teal #047C94`, `luminous-cyan #68ACBF`, `obsidian #0C1114` / `#010101`. Padrão de texto de destaque: `text-[#047C94] dark:text-[#68ACBF]`.

**Superfícies:** classe `glass-surface` (vidro: fundo translúcido, `backdrop-blur 18px saturate(140%)`, borda `--border-subtle`, sombra interna clara no topo) e `glass-kpi-sheen` (filete de 1 px em gradiente ciano no topo do card, 45 % de opacidade, 95 % no hover). Cards e hero: `rounded-2xl`. Blocos internos: `rounded-xl/lg`. Pills: `rounded-full`. Espaçamento: `gap-4` entre blocos, `p-5` nos cards, `sm:p-6` no hero.

**Tipografia (siga a escala):**
- Número do hero: `font-data text-3xl sm:text-[40px] font-bold tracking-[-0.03em] leading-none tabular-nums`
- Número de card: `font-data text-2xl font-bold tracking-tight leading-none tabular-nums`
- Título da tela: `text-2xl sm:text-[28px] font-bold tracking-[-0.025em] leading-none`
- Título de seção: `text-base font-bold`; título de card: `text-sm font-bold`; rótulo pequeno: `text-xs font-medium text-muted`
- Eyebrow: `font-data text-[10px] font-bold uppercase tracking-[0.08em] text-muted`

**Movimento:** entrada dos cards `opacity 0→1`, `y 12→0`, 0,34 s, `ease [0.16,1,0.3,1]`, atrasos escalonados de 0 a 0,25 s; barras com `scaleX 0→1` em 0,7 s; arcos com `pathLength` em 0,95 s; pill de período com `layoutId` deslizante (spring `stiffness 440, damping 34`). Respeite `prefers-reduced-motion` (desligue tudo).

**Pills de estado:** texto colorido com ícone 12 px (`text-[11px] font-medium`, cor `--status-*`). Chips de fonte: `px-1.5 py-0.5 rounded text-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]`.

**Placa:** use o componente visual de placa Mercosul (faixa azul, texto mono) para toda placa exibida.

## 5. Conteúdo e layout do painel da Garagem

Desenhe nesta ordem. O mapa campo → card está no tipo da seção 7.

**A. Faixa de comando.** Título "Painel da Garagem". Linha de metadados: empresa · tipo de loja · UF. À direita: pills de período `30 dias | 90 dias | Ano corrente` (deslizantes, como na Torre) e botões: `Atualizar`, `Parâmetros`, `Entrada de veículo`, `Registrar venda`. Mantenha uma pill discreta **"RENAVE · Homologação (simulado)"** (a integração com o RENAVE ainda é simulada e isso precisa ficar visível, usando tokens, não cor fixa). Se `parametros.configurado` for falso, mostre um aviso suave "Faltam parâmetros da loja" com botão para abrir `Parâmetros`.

**B. Hero (12 colunas: 7 + 5; 1 coluna abaixo de `lg`).**
- *Card focal escuro (7 col):* **"Capital no pátio"** (`capitalPatio.totalCents`), número enorme. Embaixo, barra de composição **livre × retido** (`livreCents` × `retidoCents`) com legendas e a quantidade de veículos. Destaque secundário no mesmo card: **"Capital parado"** (`capitalParado`) com o limite configurado em dias. Na parte de baixo do card, o gráfico **"Vendas por mês"** (`serieMensal.meses`): barras duplas (valor de venda e margem bruta; margem negativa em `--status-critical`), eixo X `mmm/aa`, hover por mês mostrando unidades, venda e margem, e a lista mês a mês como alternativa acessível. Mês sem venda aparece como "sem vendas", nunca como zero.
- *Coluna direita (5 col):* quatro cards de **formatos diferentes**:
  1. **Margem bruta do período** (`vendasMargem`): número grande, média e mediana por unidade, quantidade de unidades com margem negativa (em crítico), e as 3 menores margens (placa + valor).
  2. **Giro do período** (`giro`): número grande com 2 casas, estoque médio, vendidos no período, dias médios. **Sem medidor com meta ou faixa colorida** (ver regras, seção 6).
  3. **Anúncio × fechamento** (`descontoAnuncio`): desconto mediano e total.
  4. **Pós-venda documental** (`vendidosSemTransferencia`): contagem em destaque, "mais antigo há N dias" e mini lista de placas com dias.

**C. Cockpit "Hoje na loja" (seção larga).** Barra de ferramentas: busca, ordenação, abas com contagem (`Divergências`, `Operações RENAVE pendentes`, `Aptidão pendente`, `Transferências em aberto`). Lista à esquerda (7–8 col) e **dossiê fixo do veículo selecionado à direita** (4–5 col, `sticky`). Cada linha: placa Mercosul, severidade (`CRITICAL`/`WARNING`) com ícone, código e mensagem. O dossiê mostra marca/modelo, estado, aptidão, valores (compra, preparo, anunciado) e as **datas com origem** (chip `INFORMADA`, `DERIVADA` ou `NOTA_FISCAL` ao lado de cada data). Estado vazio explícito e positivo ("Nada pendente") só quando os totais forem realmente 0.

**D. Linha de inteligência (7 + 5).**
- *7 col:* **Idade do estoque** (`idadeEstoque.faixas`): barras horizontais por faixa (rótulo, quantidade de veículos, capital), clicáveis para filtrar a lista de veículos; mostre `foraDasFaixas` quando houver. Ao lado, **Composição do pátio por marca** (`composicaoPatio.porMarca`): donut com hover que destaca a fatia e a legenda.
- *5 col:* **Regularidade** (`prontidao.resumo.items`): checklist com `label` e motivo, e contagem "X de Y prontos".

**E. Lista "Veículos da loja" (largura total).** Estilo do ranking da Torre: busca, chips de estado, tabela com colunas Placa (Mercosul), Veículo, Estado (pill), Compra, Preparo, Anunciado, Entrada (data + origem), Valor, Ação; paginação. **Abaixo de `md` vira cartões empilhados com as ações sempre visíveis** (nunca esconda ação atrás de rolagem horizontal).

## 6. Regras de honestidade dos dados (INEGOCIÁVEIS)

Este é um produto fiscal e financeiro. Número inventado é falha grave.

1. **Nenhum número fixo no layout.** Tudo vem das props/mock. A Torre de Controle tem valores literais no código; aqui isso é proibido.
2. **Todo valor pode ser `null` = "sem dado".** Mostre `—` (não `0`, não `R$ 0,00`) e uma legenda "N veículo(s) sem dado" quando `semDado > 0`.
3. **Blocos com `precisaConfigurar: true`** (idade do estoque, capital parado, giro) não mostram número: mostram um estado vazio com o texto "Este indicador precisa de configuração da loja", a lista `configurar` e o botão **"Configurar agora"**.
4. **Sem benchmarks, metas, scores, "bom/ruim" nem semáforo por limiar inventado.** Cor `--status-critical` só para o que é objetivamente negativo ou crítico nos dados (margem negativa, severidade `CRITICAL`). Nada de "saudável 87/100".
5. **Todo card tem um botão "?"** que abre popover com **Fonte, Fórmula, Período e "N registros fora por falta de dado"**, vindos de `fonte`, `formula`, `periodo` e `semDado` do próprio bloco.
6. **Dinheiro chega em centavos inteiros.** Formate em `pt-BR` (`R$ 1.234,56`), valores com `whitespace-nowrap`. Nunca quebre `R$ 213.660,00` em duas linhas.
7. **Datas em `dd/mm/aaaa` no fuso America/Sao_Paulo**, sempre com a origem quando houver (`INFORMADA`, `DERIVADA`, `NOTA_FISCAL`).
8. **Estados por card:** carregando (skeleton), erro com "Tentar de novo", vazio e normal. A loja nova, sem nenhum veículo, tem que ficar bonita e clara, não quebrada.
9. **Textos em português do Brasil**, tom direto, sem jargão de marketing.

## 7. Contrato de dados (use exatamente este tipo; gere os mocks nele)

```ts
type Cents = number | null;
interface PanelBlockBase {
  fonte: string; formula: string;
  periodo: { tipo: 'POSICAO_ATUAL' | 'PERIODO'; em?: string; from?: string; to?: string; dias?: number };
  semDado: number;
}
type NeedsConfig = { precisaConfigurar: true; configurar: string[]; valor: null };

interface GaragePanelData {
  geradoEm: string;
  periodo: PanelBlockBase['periodo'];
  parametros: { configurado: boolean; marcoEntrada: 'ENTRADA_ESTOQUE' | 'PRONTO_PARA_VENDA' | null;
                limitesAgingDias: number[] | null; capitalParadoLimitDays: number | null };
  capitalPatio: PanelBlockBase & { totalCents: Cents; livreCents: Cents; retidoCents: Cents; veiculos: number; semDadoRetencao: number };
  idadeEstoque: PanelBlockBase & (NeedsConfig | { precisaConfigurar: false; foraDasFaixas: number;
                faixas: Array<{ label: string; minDays: number; maxDays: number | null; count: number; capitalCents: Cents }> | null });
  capitalParado: PanelBlockBase & (NeedsConfig | { precisaConfigurar: false; limiteDias: number; capitalCents: Cents; veiculos: number });
  vendasMargem: PanelBlockBase & { unidades: number | null; margemTotalCents: Cents; margemMediaCents: Cents;
                margemMedianaCents: Cents; unidadesNegativas: number; piores: Array<{ id: string; placa: string | null; margemCents: number }> };
  serieMensal: PanelBlockBase & { meses: Array<{ mes: string /* 'YYYY-MM' */; unidades: number; unidadesComDado: number;
                valorVendaCents: Cents; margemBrutaCents: Cents }> };
  giro: PanelBlockBase & (NeedsConfig | { precisaConfigurar: false; giro: number | null; estoqueMedio: number | null;
                vendidosNoPeriodo: number | null; diasMedios: number | null });
  descontoAnuncio: PanelBlockBase & { unidades: number | null; descontoTotalCents: Cents; descontoMedianoCents: Cents };
  vendidosSemTransferencia: PanelBlockBase & { veiculos: number | null; maiorDias: number | null;
                itens: Array<{ id: string; placa: string | null; dias: number }> };
  composicaoPatio: PanelBlockBase & { porMarca: Array<{ marca: string; quantidade: number; custoCents: number }> | null; totalCustoCents: Cents };
  filaAcao: PanelBlockBase & {
    operacoes: { total: number; itens: Array<{ id?: string; stockVehicleId: string; placa: string | null }> };
    divergencias: { total: number; itens: Array<{ stockVehicleId: string; placa: string; severidade: string; codigo: string; mensagem: string }> };
    aptidaoPendente: { total: number };
    transferenciasEmAberto: { total: number };
  };
  prontidao: PanelBlockBase & { resumo: { readyCount?: number; totalCount?: number;
                items?: Array<{ label: string; status: string; reason?: string }> } | null };
}

interface GarageVehicleRow {
  id: string; plate: string; brand: string; model: string; version: string | null; yearFab: number; yearModel: number;
  stockState: string; aptitudeStatus: string;
  purchaseValueCents: number; prepCostCents: number; saleValueCents: number | null; listedPriceCents: number | null;
  stockEntryAt: string | null; stockEntryAtSource: 'INFORMADA' | 'DERIVADA' | 'NOTA_FISCAL' | null;
  readyForSaleAt: string | null; readyForSaleAtSource: string | null;
  soldAt: string | null; soldAtSource: string | null;
}
```

Gere **4 cenários de mock** e um seletor discreto (visível só em desenvolvimento) para alternar entre eles: **(1) loja cheia** (≈ 40 veículos, 4 meses de vendas, 5 marcas, uma margem negativa, divergências críticas e de aviso); **(2) loja nova e vazia**; **(3) loja não configurada** (`precisaConfigurar: true` em idade, capital parado e giro); **(4) dados parciais** (vários campos `null` e `semDado > 0`). Os 4 cenários precisam ficar bonitos e coerentes. Valores monetários em centavos.

## 7.1 Estados de ambiente

Tema **claro e escuro** completos (o card focal do hero é escuro nos dois). Skeleton e erro por card.

## 8. Responsividade e acessibilidade

- Mobile **390 px sem nenhuma rolagem horizontal da página**. Cards 1 por linha; tabelas viram cartões; nenhum valor monetário quebrado.
- Breakpoints Tailwind padrão (`sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`).
- Foco visível por teclado, `aria-label` nos gráficos (`role="img"` com resumo textual), abas com `role="tablist"`, contraste AA nos dois temas, alvos de toque ≥ 40 px.

## 9. Entregáveis (formato)

Arquivos TSX, sem dependências além de `react`, `motion/react`, `lucide-react` e Tailwind v4:

- `GaragePanelView.tsx` (exporta a tela; recebe `{ data, loading, error, period, onPeriodChange, onRefresh, onOpenSettings, onNewEntry, onNewSale, vehicles }` e **não faz fetch**)
- Um arquivo por bloco grande (`GarageHero.tsx`, `ActionCockpit.tsx`, `StockIntelligence.tsx`, `VehicleList.tsx`) e utilitários (`format.ts`, `types.ts`, `mocks.ts`)
- No topo do `GaragePanelView.tsx`, um comentário com a tabela **campo da API → card**
- Os estilos globais necessários (`glass-surface`, `glass-kpi-sheen`, dot-matrix, tokens) em um bloco CSS separado, para copiarmos ao `index.css`

## 10. O que NÃO fazer

- Não usar grid de cards idênticos; não repetir o mesmo `CardShell` 10 vezes.
- Não inventar KPIs, metas, scores, comparativos com o mercado, "tendências" ou textos de IA.
- Não colocar números, percentuais ou nomes de cliente fixos no layout.
- Não usar cores fora dos tokens (exceto os hex de marca listados).
- Não usar bibliotecas de gráfico, de componentes ou de ícones além das indicadas.
- Não incluir nada de fiscal/NF-e neste painel (é outra tela).
- Não esconder ações atrás de rolagem horizontal no celular.

## 11. Critérios de aceite

Antes de entregar, confira e liste no final da resposta, item por item:
1. O painel tem **um** card focal e 4 cards de apoio com formatos diferentes (hierarquia clara).
2. Nenhum número fixo no código além dos mocks.
3. Os 4 cenários renderizam sem quebrar, nos dois temas.
4. `null` aparece como `—`, nunca como zero; `precisaConfigurar` mostra "Configurar agora".
5. Todo card tem "?" com fonte, fórmula e período.
6. 390 px sem rolagem lateral; tabelas viram cartões.
7. `prefers-reduced-motion` respeitado.
8. Nenhuma cor fora dos tokens além da marca.

=== FIM DO PROMPT ===
