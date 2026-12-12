import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Fase 57: painel da garagem em uma tela so. 6 cards + "Hoje na loja" + minis; cada um abre modal acessivel.
// Testes estaticos (leem o fonte), no padrao das fases 40/53.

const D = 'apps/web/src/components/garage';
const read = (f) => readFileSync(`${D}/${f}`, 'utf8');
const view = read('GaragePanelView.tsx');
const one = read('GarageOneScreen.tsx');
const prim = read('GarageUiPrimitives.tsx');
const container = read('GaragePanelContainer.tsx');
const pkg = readFileSync('package.json', 'utf8');

test('Fase 57: hero + anel + cards compactos, cada um abre o modal do bloco existente', () => {
  const cards = [...one.matchAll(/<KpiCard\s+(?:dense=\{[^}]*\}\s+)?label="([^"]+)"/g)].map((m) => m[1]);
  for (const label of ['Margem bruta', 'Anúncio × fechamento', 'Pós-venda documental', 'Capital parado', 'Giro', 'Idade do estoque']) {
    assert.ok(cards.includes(label), `card ausente: ${label}`);
  }
  // hero escuro no padrao da Torre: capital em valor exato, composicao, serie de vendas, anel de regularidade
  for (const piece of ['bg-[#0C1114]', 'softham-dot-matrix', '<PetrolAtmosphere variant="hero"', '<ControlTowerRadar', '<ReticleMark', 'radial-gradient(360px circle', '<CockpitArcGauge', '<GarageSalesSeries']) {
    assert.ok(one.includes(piece), `hero sem ${piece}`);
  }
  assert.ok(one.includes('formatCents(data.capitalPatio.totalCents)') && !one.includes('formatCardCents(data.capitalPatio'), 'capital do hero e o valor exato, nao o compacto');
  assert.ok(one.includes('auto-fit'), 'linha de cards compactos');
  for (const key of ['capital', 'parado', 'margem', 'giro', 'desconto', 'posvenda', 'hoje', 'vendas', 'idade', 'regularidade']) {
    assert.ok(one.includes(`'${key}'`) && view.includes(`${key}:`), `sem caminho de abertura: ${key}`);
  }
  // indicador sem parametro: um unico aviso discreto (nunca "configurar" em letra gigante, nunca numero inventado)
  assert.ok(one.includes('precisam de parâmetros') && one.includes('unconfigured'), 'aviso unico de parametros');
  assert.equal(/>\s*configurar\s*</.test(one), false, 'sem "configurar" como valor de card');
  assert.ok(one.includes('<BlockInfoPopover') || one.includes('BlockInfoPopover title'), 'cada card mantem o "?"');
  // anel: so o que a API entrega (X de N prontos), sem nota unica nem meta inventada
  assert.ok(one.includes('readiness.ready') && one.includes('readiness.total') && one.includes('sem meta'));
  // o modal reaproveita os blocos de antes (sem recalculo)
  assert.ok(view.includes('<GarageHero') && view.includes('<ActionCockpit') && view.includes('<StockIntelligence'));
  assert.ok(/only=\{heroBlock\}/.test(view) && /only=\{modal === 'regularidade'/.test(view));
  assert.ok(view.includes('de {formatNumber(readiness.total)} prontos'), 'selo de regularidade no cabecalho');
});

test('Fase 57: modal com role=dialog, aria-modal, titulo, foco preso, Esc, clique fora e foco de volta', () => {
  const modal = prim.slice(prim.indexOf('export function GarageModal'));
  assert.ok(modal.includes('role="dialog"') && modal.includes('aria-modal="true"') && modal.includes('aria-labelledby={titleId}'));
  assert.ok(modal.includes("event.key === 'Escape'") && modal.includes("event.key !== 'Tab'"));
  assert.ok(modal.includes('e.target === e.currentTarget'), 'clique fora fecha');
  assert.ok(modal.includes('opener?.focus'), 'foco volta a quem abriu');
  assert.ok(modal.includes('useReducedMotion') && modal.includes('max-w-[1100px]') && modal.includes('overflow-y-auto'));
  assert.ok(view.includes('<GarageModal'));
});

test('Fase 57: "Hoje na loja" mostra 5 pendencias e o link "ver todas" abre a lista completa com dossie', () => {
  assert.ok(/const TODAY_ROWS = 5;/.test(one));
  assert.ok(one.includes('ver todas as {formatNumber(totals.grand)}'));
  assert.ok(one.includes("onOpen('hoje')"));
  assert.ok(view.includes("modal === 'hoje'") && view.includes('initialTab={effectiveTodayTab}'));
  assert.ok(read('ActionCockpit.tsx').includes('garage-cockpit-dossier'), 'dossie continua no cockpit do modal');
  assert.ok(view.includes('RENAVE · Homologação (Simulado)'));
});

test('Fase 57: card "Veículos da loja" leva ao Estoque e a lista sai do painel', () => {
  assert.ok(one.includes('Veículos da loja') && one.includes('onClick={onOpenStock}'));
  assert.ok(container.includes("onOpenStock={() => onNavigate('dealer-stock')}"));
  for (const src of [view, one]) {
    assert.equal(src.includes('<VehicleList'), false);
    assert.equal(/from '\.\/VehicleList'/.test(src), false);
  }
});

test('Fase 57: teste registrado no package.json', () => {
  assert.ok(pkg.includes('tests/integration/fase57-painel-uma-tela.test.mjs'));
});

test('Fase 57: ordem da fila - gravidade, depois maior atraso (dias) primeiro, sem dias por ultimo', async () => {
  const { compareCockpitRows } = await import('../../apps/web/src/components/garage/format.ts');
  const rows = [1, 98, 206, 14, 122, 254, 230].map((dias, i) => ({ severidade: 'WARNING', dias, placa: `AAA000${i}` }));
  const top5 = [...rows].sort(compareCockpitRows).slice(0, 5).map((r) => r.dias);
  assert.deepEqual(top5, [254, 230, 206, 122, 98]);
  // gravidade vem antes do atraso; sem dias fica por ultimo na mesma gravidade
  const mix = [
    { severidade: 'WARNING', dias: 300, placa: 'A' },
    { severidade: 'CRITICAL', dias: 2, placa: 'B' },
    { severidade: 'WARNING', dias: null, placa: 'C' },
    { severidade: 'WARNING', dias: 5, placa: 'D' },
  ].sort(compareCockpitRows).map((r) => r.placa);
  assert.deepEqual(mix, ['B', 'A', 'D', 'C']);
  // mini-lista e modal usam a mesma funcao
  assert.ok(one.includes('.sort(compareCockpitRows)'));
  assert.ok(read('ActionCockpit.tsx').includes('compareCockpitRows(a, b)'));
});

test('Fase 57: valor compacto dos cards nunca arredonda para cima', async () => {
  const { formatCardCents } = await import('../../apps/web/src/components/garage/format.ts');
  const norm = (s) => s.replace(/\u00a0/g, ' ');
  assert.equal(norm(formatCardCents(1_170_000)), 'R$ 11,7 mil');
  assert.equal(norm(formatCardCents(103_190_000)), 'R$ 1,03 mi');
  assert.equal(norm(formatCardCents(100_000_000)), 'R$ 1 mi');
  assert.equal(norm(formatCardCents(1_200_000)), 'R$ 12 mil');
  assert.equal(norm(formatCardCents(199_999_999)), 'R$ 1,99 mi');
  assert.equal(norm(formatCardCents(-1_170_000)), '-R$ 11,7 mil');
  assert.equal(formatCardCents(null), '—');
  assert.match(norm(formatCardCents(99_999)), /^R\$ 999,99$/);
  assert.ok(one.includes('formatCardCents(') && !one.includes('value={formatCompactCents('));
});

test('Fase 57: aviso de parametros e chip no cabecalho (nao uma linha inteira)', () => {
  assert.ok(view.includes('<span>Faltam parâmetros</span>') && view.includes('Abrir parâmetros'));
  assert.equal(view.includes('role="status"\n            className="rounded-lg'), false);
});
