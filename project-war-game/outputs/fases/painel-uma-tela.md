# Fase 57 - Painel da Garagem em uma tela

Tela apenas (apps/web). Sem mudanca de API, banco, regras ou numeros.

## O que mudou
- Cabecalho compacto: titulo, selo RENAVE simulado, periodo, selo "N de M prontos" (abre Regularidade), Atualizar/Parametros como icones com rotulo acessivel, Entrada de veiculo, Registrar venda. Aviso de parametros em uma linha.
- GarageOneScreen.tsx (novo): 6 cards, "Hoje na loja" compacto (abas com contagem, 5 mais graves, "ver todas as N"), minis Vendas por mes e Idade do estoque, card Veiculos da loja -> Estoque (dealer-stock).
- Modal GarageModal (GarageUiPrimitives): dialog, aria-modal, titulo, foco preso, Esc, clique fora, foco volta ao card, reduced motion, ate 1100 px, rolagem interna.
- Blocos antigos reaproveitados nos modais via prop `only` (GarageHero, StockIntelligence) e `initialTab` (ActionCockpit); `buildCockpitRows` extraido do cockpit. Calculo intacto.
- VehicleList saiu do painel (arquivo mantido, nenhuma tela o usa; fase40 le o arquivo). "Ver ficha na lista" virou "Abrir no estoque".
- Realce de marca no donut e so visual (nao filtra mais lista).

## Alturas medidas (navegador, loja de exemplo)
Painel = 566 px. 1366x768: termina em 682 px sem o banner de cadastro do app (rodape fixo em 732); com o banner (dispensavel, do App) termina em 757. 1920x1080: 566 px, termina em 757 com banner. 390 px: scrollWidth 390 (sem rolagem lateral), cards 2 por linha, altura 1254.
Modais conferidos: Margem (Esc fecha, foco volta ao card), Hoje, Vendas, Idade+marcas, Regularidade abrem.

## Criterios
npm run test 560/560; tsc web 0; tsc API 0; rm -rf dist + build:web exit 0.

## Testes
- Novo: fase57-painel-uma-tela.test.mjs (registrado no package.json).
- fase40 teste "skeleton": removido `<VehicleList` da lista de tags que o painel deve repassar com loading (o literal saiu do view por desenho). Regra de loading mantida para as demais.

## Riscos
- Com o banner "Complete o cadastro" do App visivel em 1366x768 o painel passa ~25 px do rodape.
- "Veiculos da loja: N" usa o total da lista paginada do servidor (mesmo numero da lista antiga).
- Cards usam valor compacto (R$ 1 mi); valor completo em title e no modal.
- Mini Idade mostra 5 faixas (resto no modal).

## Correcoes da revisao (rodada 2)
1. Ordem da fila: `compareCockpitRows` (format.ts) = gravidade, depois maior atraso (dias desc, sem dias por ultimo), placa desempata. Usada na mini-lista e no modal "ver todas". Medido no navegador: 254, 230, 206, 146, 122 d. Teste com fixtures 1, 98, 206, 14, 122, 254, 230 -> 254, 230, 206, 122, 98.
2. Altura: aviso de parametros virou chip ambar "Faltam parametros" no cabecalho (abre Parametros), respiros menores. Com o banner do app visivel em 1366x768 o painel termina em 725 (rodape fixo em 732). 1920x1080: termina em 701 (rodape em 1044). 390 px: scrollWidth 390, sem rolagem lateral.
3. Compacto sem arredondar para cima: `formatCardCents` (trunca; 1 casa em mil, ate 2 em mi): R$ 11.700 -> "R$ 11,7 mil", R$ 1.031.900 -> "R$ 1,03 mi". Valor completo no title e no modal. Teste da funcao.
Testes: fase57 passou a ter 8 testes. npm run test, tsc web/API e build:web com saida 0.
Risco: folga de apenas 7 px acima do rodape com o banner em 1366x768.
