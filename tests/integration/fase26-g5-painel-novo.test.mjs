import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dash = readFileSync('apps/web/src/components/renave/RenaveDealerDashboardView.tsx', 'utf8');
const stock = readFileSync('apps/web/src/components/renave/GarageStockCrud.tsx', 'utf8');
const api = readFileSync('apps/web/src/lib/apiClient.ts', 'utf8');
const visuals = readFileSync('apps/web/src/components/dashboard/DashboardVisuals.tsx', 'utf8');

test('G5: painel nao contem conteudo fabricado nem termos de frota', () => {
  for (const term of [
    'splineHistory', 'Meta Loja', 'ÓTIMO', 'runRenaveAptitudeApi', 'window.prompt',
    'Margem Líquida', 'Giro Extra', 'fetchRenaveDealerOverviewApi', 'Integrado · Regular',
  ]) {
    assert.equal(dash.includes(term), false, `painel contem: ${term}`);
  }
  for (const re of [/\bSNE\b/, /\bNIC\b/, /\bAIT\b/, /motorista/i, /zero-?quil[oô]metro/i, /consignado/i, /leads?\b/i, /garantia/i]) {
    assert.equal(re.test(dash), false, `painel contem termo proibido: ${re}`);
  }
});

test('G5: nenhuma faixa, marco ou meta padrao nem numero fabricado no painel', () => {
  assert.equal(/\[\s*\d+\s*,\s*\d+/.test(dash), false, 'lista numerica literal (faixas padrao)');
  assert.equal(/\|\|\s*\d{2,}|\?\?\s*\d{2,}/.test(dash), false, 'fallback numerico literal');
  assert.equal(/\b100\s*%/.test(dash), false, '100% fabricado');
  assert.equal(/useState\((?:'ENTRADA_ESTOQUE'|'PRONTO_PARA_VENDA')/.test(dash), false, 'marco padrao');
});

test('G5: cards declaram precisaConfigurar, semDado, fonte e formula', () => {
  for (const term of ['precisaConfigurar', 'semDado', 'block.fonte', 'block.formula', 'describePeriod', 'Registros fora por falta de dado']) {
    assert.ok(dash.includes(term), `painel sem: ${term}`);
  }
  for (const title of [
    'Regularidade de hoje', 'Fila de ação', 'Capital no pátio', 'Idade do estoque', 'Vendas e margem do período',
    'Giro do período', 'Anúncio × fechamento', 'Pós-venda documental', 'Composição do pátio',
  ]) {
    assert.ok(dash.includes(`title="${title}"`), `card ausente: ${title}`);
  }
  assert.ok(dash.includes('Tentar de novo') && dash.includes('animate-pulse') && dash.includes('Sem dados'));
  assert.ok(dash.includes('Peça a um administrador'));
  assert.ok(dash.includes('RENAVE · Homologação (Simulado)'));
});

test('G5: seletor de periodo refaz a chamada ao servidor', () => {
  assert.ok(dash.includes("America/Sao_Paulo"));
  assert.ok(/fetchRenaveDealerPanelApi\(authToken, periodRange\(periodKey\)\)/.test(dash));
  assert.ok(/\[authToken, periodKey\]/.test(dash), 'loadPanel deve depender do periodo');
  assert.ok(/useEffect\(\(\) => \{\s*void loadPanel\(\);\s*\}, \[loadPanel\]\)/.test(dash));
  assert.ok(/onChange=\{\(e\) => setPeriodKey\(/.test(dash));
  for (const label of ['30 dias', '90 dias', 'Ano corrente']) assert.ok(dash.includes(label));
  assert.ok(api.includes('/api/v1/renave-dealer/panel?'), 'cliente chama /panel com from/to');
  assert.ok(api.includes("new URLSearchParams({ from: period.from, to: period.to })"));
});

test('G5: lista pela rota paginada, parametros so para admin, sem atalho de aptidao', () => {
  assert.ok(api.includes('/api/v1/renave-dealer/panel/vehicles?'));
  assert.ok(dash.includes('fetchRenaveDealerPanelVehiclesApi') && dash.includes('totalPages'));
  assert.ok(dash.includes("(userRole ?? '').toUpperCase() === 'ADMIN'"));
  assert.ok(api.includes("method: 'PUT'") && api.includes('/api/v1/renave-dealer/panel-settings'));
  assert.equal(/Aptid[aã]o/.test(dash.replace(/Aptidão (pendente|declarada)/g, '')), false, 'painel sem acao de aptidao');
});

test('G5: ficha troca o prompt numerado por select real com origem, debitos e gravame explicitos', () => {
  assert.equal(stock.includes('window.prompt'), false);
  assert.equal(stock.includes('askAptitudeSource'), false);
  for (const term of ['<select', 'Declarar aptidão', 'Declaração do operador', 'Documento apresentado', 'Vistoria da loja', 'Outra',
    'hasOpenDebts', 'hasActiveGravame', 'Confirmar declaração', 'aptError']) {
    assert.ok(stock.includes(term), `ficha sem: ${term}`);
  }
  assert.equal(/hasOpenDebts:\s*false/.test(stock), false, 'debito nao pode ser fixado em false');
  assert.equal(/hasActiveGravame:\s*false/.test(stock), false, 'gravame nao pode ser fixado em false');
});

test('G5: DashboardVisuals compartilhado nao foi alterado nos padroes', () => {
  assert.ok(visuals.includes("unitSingular = 'AIT'") && visuals.includes("centerLabel = 'Órgãos'"));
  assert.ok(dash.includes('unitSingular="veíc."') && dash.includes('centerLabel="Pátio"'));
});

test('G5: historico mensal so vem da serie real da API (sem grafico de mentira)', () => {
  assert.equal(/ExecutiveSplineChart|historicoMensal|splineHistory/.test(dash), false);
  assert.ok(dash.includes('p.serieMensal.meses'), 'o grafico consome a serie mensal do servidor');
});
