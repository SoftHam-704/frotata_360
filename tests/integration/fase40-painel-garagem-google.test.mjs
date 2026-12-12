import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

// Fase 40: o painel da garagem desenhado no Google AI Studio (design-system/src/components/garage)
// foi portado para apps/web/src/components/garage e ligado aos dados reais. Testes estaticos/contrato.

const GARAGE_DIR = 'apps/web/src/components/garage';
const files = Object.fromEntries(
  readdirSync(GARAGE_DIR)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => [f, readFileSync(`${GARAGE_DIR}/${f}`, 'utf8')]),
);
const all = Object.values(files).join('\n');
const app = readFileSync('apps/web/src/App.tsx', 'utf8');
const api = readFileSync('apps/web/src/lib/apiClient.ts', 'utf8');
const css = readFileSync('apps/web/src/index.css', 'utf8');
const { container, view, hero, cockpit, stock, list } = {
  container: files['GaragePanelContainer.tsx'],
  view: files['GaragePanelView.tsx'],
  hero: files['GarageHero.tsx'],
  cockpit: files['ActionCockpit.tsx'],
  stock: files['StockIntelligence.tsx'],
  list: files['VehicleList.tsx'],
};

test('Fase 40: App renderiza o container na aba do painel e o painel antigo foi removido', () => {
  assert.ok(app.includes("import { GaragePanelContainer } from './components/garage/GaragePanelContainer';"));
  assert.ok(/tabId === 'renave-dealer-dashboard' && \(\s*<GaragePanelContainer/.test(app));
  // mesmas props e navegacao de antes
  for (const prop of ['authToken={session.accessToken}', 'companyName={companyDisplayName}', 'userRole={session.user.role}', 'activeNiches={activeNiches}', 'onNavigate={(target) => openViewTab(target)}']) {
    assert.ok(app.includes(prop), `App sem a prop: ${prop}`);
  }
  assert.equal(app.includes('RenaveDealerDashboardView'), false);
  assert.equal(existsSync('apps/web/src/components/renave/RenaveDealerDashboardView.tsx'), false);
  assert.equal(existsSync('apps/web/src/components/renave/MonthlySalesChart.tsx'), false);
  // navegacao: Entrada de veiculo, Registrar venda e livro RENAVE
  assert.ok(container.includes("onNavigate('dealer-entry')"));
  assert.ok(container.includes("onNavigate('dealer-sale')"));
  assert.ok(container.includes("onNavigate('dealer-renave-book')"));
  assert.ok(view.includes('Entrada de veículo') && view.includes('Registrar venda') && view.includes('Parâmetros'));
});

test('Fase 40: nada importa de design-system/ nem traz mocks, host de demonstracao ou seletor de cenarios', () => {
  assert.equal(existsSync(`${GARAGE_DIR}/mocks.ts`), false);
  assert.equal(existsSync(`${GARAGE_DIR}/GaragePanelHost.tsx`), false);
  for (const [name, src] of Object.entries(files)) {
    assert.equal(/from\s+['"][^'"]*design-system/.test(src), false, `${name} importa de design-system/`);
    assert.equal(/from\s+['"][^'"]*\/mocks?['"]/.test(src), false, `${name} importa mocks`);
  }
  for (const term of ['GaragePanelHost', 'GarageScenarioKey', 'nao_configurada', 'SCENARIO', 'mockData']) {
    assert.equal(all.includes(term), false, `painel contem residuo da demonstracao: ${term}`);
  }
  assert.equal(/console\.(log|debug|info)/.test(all), false, 'sem console.log');
  assert.equal(/localStorage|sessionStorage/.test(all), false, 'sem dados em localStorage');
});

test('Fase 40: o front nao calcula dias nem custo (usa custoTotalCents e diasNoPatio do servidor)', () => {
  // Date so e lido nos formatadores de data (format.ts) e na conta de periodo do container (periodRange, sem dias de estoque).
  const containerSemPeriodo = container.replace(/export function periodRange[\s\S]*?\n}\n/, '');
  assert.notEqual(containerSemPeriodo, container, 'periodRange deve existir no container');
  for (const [name, src] of Object.entries({ ...files, 'GaragePanelContainer.tsx': containerSemPeriodo })) {
    if (name === 'format.ts') continue;
    assert.equal(/Date\.now|getTime\(|Date\.parse|new Date\(|\.valueOf\(\)/.test(src), false, `${name} le o relogio/datas fora dos formatadores`);
  }
  for (const term of ['computeVehicleDaysInStock', 'matchesAgingBand', 'daysInStock', 'totalCostCents', 'realizedMarginCents']) {
    assert.equal(all.includes(term), false, `calculo do prototipo ainda presente: ${term}`);
  }
  assert.equal(/purchaseValueCents\s*\+|\+\s*[\w.]*prepCostCents|prepCostCents\s*\+/.test(all), false, 'sem soma compra + preparo no front');
  assert.ok(list.includes('custoTotalCents') && list.includes('diasNoPatio'));
  assert.ok(cockpit.includes('custoTotalCents') && cockpit.includes('diasNoPatio'));
  // contrato novo tipado em apiClient.ts exatamente como combinado
  assert.ok(/aptidaoPendente: \{ total: number; itens: Array<\{ stockVehicleId: string; placa: string \| null \}> \}/.test(api));
  assert.ok(/transferenciasEmAberto: \{\s*total: number;\s*itens: Array<\{ stockVehicleId: string; placa: string \| null; dias: number \| null \}>;\s*\}/.test(api));
  assert.ok(/custoTotalCents: number \| null;\s*diasNoPatio: number \| null;/.test(api));
  assert.ok(/contagemPorEstado: Record<string, number>;/.test(api));
});

test('Fase 40: lista no servidor (page, pageSize, state, q), chips por contagemPorEstado e cartoes abaixo de md', () => {
  assert.ok(/fetchRenaveDealerPanelVehiclesApi\(authToken, \{\s*page,\s*pageSize: LIST_PAGE_SIZE,\s*state: stateFilter \|\| undefined,\s*q: brandFilter \|\| search \|\| undefined,/.test(container));
  assert.ok(list.includes('contagemPorEstado') && list.includes('STOCK_STATE_ORDER'));
  assert.equal(/filteredVehicles|\.slice\(\(page - 1\)|PAGE_SIZE/.test(list), false, 'sem paginacao nem filtro no cliente');
  assert.ok(list.includes('hidden md:block') && list.includes('md:hidden'), 'tabela no desktop e cartoes abaixo de md');
  assert.ok(list.includes('onPageChange(list.page - 1)') && list.includes('onPageChange(list.page + 1)'));
  // dossie: pela pagina carregada ou pela API com q=placa; sem inventar dados
  assert.ok(/q: selected\.placa/.test(container));
});

test('Fase 40: os 11 estados e os 4 codigos de divergencia, com rotulo em portugues', async () => {
  const fmt = await import('../../apps/web/src/components/garage/format.ts');
  const expectedStates = {
    EM_AVALIACAO: 'Em avaliação',
    APTIDAO_CONSULTADA: 'Aptidão consultada',
    ENTRADA_SOLICITADA: 'Entrada solicitada',
    EM_ESTOQUE: 'Disponível',
    ESTOQUE_VINCULADO: 'Estoque vinculado',
    CONSIGNADO_EM_TRANSFERENCIA: 'Consignado em transferência',
    SAIDA_SOLICITADA: 'Saída solicitada',
    AGUARDANDO_CONFIRMACAO_LOJA: 'Aguardando confirmação da loja',
    VENDIDO_AGUARDANDO_CRV: 'Vendido · aguardando CRV',
    BAIXADO_CRV_EMITIDO: 'Entregue · CRV emitido',
    DEVOLVIDO_PROPRIETARIO: 'Devolvido ao proprietário',
  };
  assert.equal(Object.keys(fmt.STOCK_STATE_META).length, 11);
  for (const [code, label] of Object.entries(expectedStates)) {
    const meta = fmt.getStockStateMeta(code);
    assert.equal(meta.label, label, code);
    assert.ok(['regular', 'warning', 'critical', 'neutral'].includes(meta.tone), `${code} sem tom`);
  }
  assert.equal(fmt.getStockStateMeta('ESTADO_NOVO').label, 'ESTADO_NOVO', 'desconhecido = o proprio codigo');

  const expectedCodes = {
    APTIDAO_PENDENTE: 'Aptidão pendente',
    ESTOQUE_VINCULADO: 'Estoque vinculado',
    NFE_ENTRADA_AUSENTE: 'NF-e de entrada ausente',
    NFE_SAIDA_AUSENTE: 'NF-e de saída ausente',
  };
  for (const [code, label] of Object.entries(expectedCodes)) assert.equal(fmt.getDivergenceCodeLabel(code), label);
  assert.equal(fmt.getDivergenceCodeLabel('OUTRO_CODIGO'), 'OUTRO_CODIGO');

  // defeito (e): severidade em portugues, nunca CRITICAL/WARNING na tela
  assert.equal(fmt.getSeverityMeta('CRITICAL').label, 'Crítico');
  assert.equal(fmt.getSeverityMeta('WARNING').label, 'Atenção');
  assert.equal(/\{row\.severidade\}|>\s*CRITICAL\s*<|>\s*WARNING\s*</.test(cockpit), false, 'severidade crua na tela');
  assert.ok(cockpit.includes('{sev.label}') && cockpit.includes('getDivergenceCodeLabel'));

  // honestidade: null vira "—", nunca R$ 0,00
  assert.equal(fmt.formatCents(null), '—');
  assert.equal(fmt.formatCents(undefined), '—');
  assert.equal(fmt.formatNumber(null), '—');
  assert.equal(fmt.formatCompactCents(null), '—');
  assert.notEqual(fmt.formatCents(0), '—', 'zero real e diferente de sem dado');
});

test('Fase 40: todo bloco tem o "?" com fonte, formula e periodo vindos do bloco', () => {
  const titles = [
    ['Capital no pátio', hero], ['Capital parado', hero], ['Vendas por mês', hero], ['Margem bruta do período', hero],
    ['Giro do período', hero], ['Anúncio × fechamento', hero], ['Pós-venda documental', hero], ['Hoje na loja', cockpit],
    ['Idade do estoque', stock], ['Composição do pátio por marca', stock], ['Regularidade de hoje', stock], ['Veículos da loja', list],
  ];
  for (const [title, src] of titles) {
    assert.ok(new RegExp(`<BlockInfoPopover\\s+title="${title}"`).test(src), `sem "?" em ${title}`);
  }
  const prim = files['GarageUiPrimitives.tsx'];
  for (const term of ['block.fonte', 'block.formula', 'describeBlockPeriod', 'Registros fora por falta de dado', 'Ver fonte e fórmula']) {
    assert.ok(prim.includes(term), `popover sem: ${term}`);
  }
  // precisaConfigurar mostra "Configurar agora" (admin) ou o pedido ao administrador
  assert.ok(prim.includes('Configurar agora') && prim.includes('Peça a um administrador'));
  assert.ok(view.includes('Abrir parâmetros') && stock.includes('Abrir parâmetros'));
});

test('Fase 40: no carregamento TODOS os blocos mostram skeleton (defeito f)', () => {
  const skeletonBefore = /loading\s*\?\s*\(\s*<CardSkeleton/;
  assert.equal((hero.match(/<CardSkeleton/g) ?? []).length, 5, 'hero: focal + 4 cards de apoio');
  assert.equal((hero.match(/loading \? \(\s*<CardSkeleton/g) ?? []).length, 5);
  assert.ok(skeletonBefore.test(cockpit), 'cockpit com skeleton');
  assert.equal((stock.match(/loading \? \(\s*<CardSkeleton/g) ?? []).length, 3, 'idade, marcas e regularidade');
  assert.ok(/loading \? \(\s*<CardSkeleton/.test(list), 'lista com skeleton');
  // o painel inteiro repassa o MESMO loading a todos os blocos
  // VehicleList saiu do painel (fase 57: tela unica; a lista completa e a tela de Estoque), por isso nao esta na lista.
  for (const tag of ['<GarageHero', '<ActionCockpit', '<StockIntelligence']) {
    const idx = view.indexOf(tag);
    assert.ok(idx > -1, tag);
    const block = view.slice(idx, view.indexOf('/>', idx));
    assert.ok(/loading=\{loading\}/.test(block), `${tag} sem loading do painel`);
  }
  // cabecalhos com dados velhos somem enquanto carrega
  assert.ok(cockpit.includes('{!loading && data && ('));
  assert.ok(stock.includes('{!loading && readinessStats && ('));
  // o container marca loading em toda recarga (periodo, atualizar, confirmar CRV)
  assert.ok(container.includes("setStatus('loading')") && container.includes("setListStatus('loading')"));
  assert.ok(container.includes('loading={status ===') && container.includes("'loading'"));
});

test('Fase 40: selo RENAVE simulado (homologacao) no dossie e no cabecalho, sem protocolo inventado', () => {
  assert.ok(cockpit.includes('RENAVE simulado (homologação)'));
  assert.ok(view.includes('RENAVE · Homologação (Simulado)'));
  assert.ok(cockpit.includes('Linha do tempo RENAVE'));
  assert.equal(/protocolo\s*[:#]?\s*\d|PROTOCOL\w*\s*=/i.test(all), false, 'sem protocolo inventado');
  // as datas da linha do tempo vem do proprio veiculo, com origem
  for (const field of ['stockEntryAt', 'readyForSaleAt', 'soldAt']) assert.ok(cockpit.includes(`veh.${field}`), field);
  for (const field of ['stockEntryAtSource', 'readyForSaleAtSource', 'soldAtSource']) assert.ok(cockpit.includes(`veh.${field}`), field);
});

test('Fase 40: cockpit com as 4 abas e os itens reais da fila', () => {
  for (const label of ['Divergências', 'Operações RENAVE pendentes', 'Aptidão pendente', 'Transferências em aberto']) {
    assert.ok(cockpit.includes(`label: '${label}'`), label);
  }
  for (const src of ['fila.divergencias.itens', 'fila.operacoes.itens', 'fila.aptidaoPendente.itens', 'fila.transferenciasEmAberto.itens']) {
    assert.ok(cockpit.includes(src), src);
  }
  assert.ok(cockpit.includes('mensagem: item.mensagem'), 'a mensagem exibida e a da API');
});

test('Fase 40: os 6 defeitos de acabamento da conferencia', () => {
  // (a) grafico mensal: rotulo do piso negativo nao sobrepoe o "R$ 0"
  assert.ok(hero.includes('chartSpec.baselineY - 4') && hero.includes('chartSpec.floorY + 11'));
  // (d) loja vazia: sem dado o eixo nao mostra escala
  assert.ok(hero.includes('hasScale') && hero.includes('tickRatios') && hero.includes('Sem venda com valor e custo no período'));
  assert.equal(/topMax\s*\*\s*ratio/.test(hero) && !hero.includes('showPositiveTicks'), false);
  // (b) donut: sequencia categorica por tokens, 6 tons distintos por tema, legenda com valor
  const palette = [...files['format.ts'].matchAll(/'var\(--chart-cat-(\d)\)'/g)].map((m) => m[1]);
  assert.deepEqual(palette, ['1', '2', '3', '4', '5', '6']);
  const light = css.slice(css.indexOf(':root'), css.indexOf('.dark {'));
  const dark = css.slice(css.indexOf('.dark {'), css.indexOf('@layer base'));
  for (const [theme, block] of [['claro', light], ['escuro', dark]]) {
    const vals = [...block.matchAll(/--chart-cat-\d:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1].toUpperCase());
    assert.equal(vals.length, 6, `tokens do tema ${theme}`);
    assert.equal(new Set(vals).size, 6, `tons repetidos no tema ${theme}`);
  }
  assert.ok(stock.includes('formatCents(slice.custoCents)'), 'legenda continua com o valor');
  // (c) cards sem areas vazias: o conteudo divide a altura (flex-1), sem barra decorativa
  assert.ok((hero.match(/flex-1 flex items-center justify-between/g) ?? []).length >= 5, 'linhas de Giro e Anuncio dividem a altura');
  assert.ok(hero.includes('sm:row-span-2') && hero.includes('sm:col-span-2'));
  assert.ok(stock.includes('flex-1 flex flex-col gap-2') && stock.includes('flex-1 flex flex-col justify-center'), 'faixas de idade dividem a altura');
  assert.equal(/width:\s*\n?\s*data\.descontoAnuncio[\s\S]{0,80}'100%'/.test(hero), false, 'sem barra decorativa de desconto');
});

test('Fase 40 (responsividade): o grafico mensal mede a propria caixa, rola em vez de encolher e mantem o eixo fixo', () => {
  const src = readFileSync('apps/web/src/components/garage/GarageHero.tsx', 'utf8');
  assert.ok(!/const width = 560;/.test(src), 'sem largura fixa de 560 escalada');
  assert.match(src, /new ResizeObserver\(/, 'mede a caixa real');
  assert.match(src, /const MIN_GROUP_W = \d+;/, 'largura minima por mes');
  assert.match(src, /overflow-x-auto/, 'rola na horizontal quando os meses nao cabem');
  assert.match(src, /el\.scrollLeft = el\.scrollWidth/, 'abre nos meses mais recentes');
  assert.match(src, /pointer-events-none absolute left-0 top-0/, 'eixo fixo sobreposto quando rola');
  assert.match(src, /grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2/, 'coluna direita empilha entre 1024 e 1279 px');
});
