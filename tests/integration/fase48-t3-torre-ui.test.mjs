/**
 * Fase T3 (war game v5) — Torre de Controle na tela, sem nada inventado.
 * Varredura estatica dos arquivos da Torre (ControlTower e filhos exclusivos) + testes de comportamento das funcoes
 * puras de tower/towerModel.ts. Nenhum navegador, servidor ou banco.
 * Fontes: war-game-v5 (Fase T3), adendo 01 (D-45 b, D-46, D-48, D-60), specs/TF-fontes-juridicas.md (CTB 257 par. 8o).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (rel) => fs.readFileSync(rel, 'utf8');

const TOWER = 'apps/web/src/components/ControlTower.tsx';
const TOWER_FILES = [
  TOWER,
  'apps/web/src/components/tower/towerModel.ts',
  'apps/web/src/components/tower/TowerPrimitives.tsx',
  'apps/web/src/components/tower/TowerEconomyChart.tsx',
  'apps/web/src/components/dashboard/DashboardVisuals.tsx',
  'apps/web/src/components/ui/CockpitArcGauge.tsx',
  'apps/web/src/components/dashboard/TacticalDossierPanel.tsx',
];
const sources = Object.fromEntries(TOWER_FILES.map((f) => [f, read(f)]));
const towerSrc = sources[TOWER];
const modelSrc = sources['apps/web/src/components/tower/towerModel.ts'];
const chartSrc = sources['apps/web/src/components/tower/TowerEconomyChart.tsx'];
// O mostrador (CockpitArcGauge) mora em ui/ (compartilhado com o Painel da Garagem); as regras valem para os dois arquivos.
const visualsSrc =
  sources['apps/web/src/components/dashboard/DashboardVisuals.tsx'] + '\n' + sources['apps/web/src/components/ui/CockpitArcGauge.tsx'];
const dossierSrc = sources['apps/web/src/components/dashboard/TacticalDossierPanel.tsx'];
const appSrc = read('apps/web/src/App.tsx');
const apiClientSrc = read('apps/web/src/lib/apiClient.ts');

/** Remove comentarios para a varredura nao reprovar a explicacao de por que algo foi removido. */
const stripColors = (src) => src.replace(/rgba?\([^)]*\)/g, 'COR');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('T3: PERIOD_CONFIG, fator de periodo e multiplicadores literais nao existem mais na Torre', () => {
  for (const [file, raw] of Object.entries(sources)) {
    const src = stripColors(stripComments(raw));
    assert.equal(/PERIOD_CONFIG/.test(src), false, `${file}: PERIOD_CONFIG`);
    assert.equal(/\bfactor\b|periodMultiplier|scaledCost|scaledSne|scaledCount|scaledNic/.test(src), false, `${file}: fator/escala`);
    assert.equal(/\b0[.,]36\b|\b3[.,]45\b|\b0[.,]52\b|\b1[.,]85\b/.test(src), false, `${file}: multiplicador de periodo`);
    // nenhuma multiplicacao por constante decimal escrita no codigo (a folga do eixo do grafico e a constante HEADROOM)
    assert.equal(/\*\s*\d+\.\d+/.test(src), false, `${file}: multiplicacao por literal decimal`);
    assert.equal(/\+\d+[.,]\d%|vs\.? ciclo anterior/i.test(src), false, `${file}: delta de periodo`);
  }
  assert.ok(chartSrc.includes('const HEADROOM'), 'a folga do eixo e uma constante nomeada');
});

test('T3: nada da demonstracao do prototipo (fleetData) alimenta a Torre', () => {
  for (const [file, raw] of Object.entries(sources)) {
    const src = stripComments(raw);
    assert.equal(
      /COMPANY_PROFILE|BASE_AUDITED_ECONOMY|INITIAL_INFRACTIONS|MONTHLY_ECONOMY_HISTORY|DRIVER_COST_RANKING|PLATE_COST_RANKING|COMPLIANCE_ALERTS/.test(src),
      false,
      `${file}: dado de demonstracao importado`,
    );
  }
  // da fleetData a Torre so importa TIPOS (import type)
  assert.match(towerSrc, /import type \{[^}]*\} from '\.\.\/data\/fleetData';/);
  assert.equal(/^import \{[^}]*\} from '\.\.\/data\/fleetData';/m.test(towerSrc), false);
});

test('T3: sem Toxicologico, sem "meta CONTRAN", sem nota unica nem pontuacao inventada (D-46, D-48, D-60)', () => {
  for (const [file, raw] of Object.entries(sources)) {
    const src = stripComments(raw);
    assert.equal(/toxicol/i.test(src), false, `${file}: toxicologico`);
    assert.equal(/meta\s+CONTRAN|CONTRAN\s*[≥>]|benchmark/i.test(src), false, `${file}: meta/benchmark`);
    assert.equal(/\b(98[.,]5|96[.,]2|99[.,]1)\s*%/.test(src), false, `${file}: percentuais literais dos pilares`);
    assert.equal(/compliancePillars|valueText/.test(src), false, `${file}: pilares`);
    assert.equal(/cnhPoints|\bpts\b|Pontos/.test(src), false, `${file}: pontos de CNH (D-45 b)`);
    assert.equal(/\b342\b|\b47d\b/.test(src), false, `${file}: contagem/dias literais`);
    assert.equal(/Índice de Saúde|\(0–100\)/.test(src), false, `${file}: indice unico de saude`);
  }
  // healthScore nulo nao vira 0: a Torre nem o le; o mostrador recebe percentual de componente
  assert.equal(/healthScore/.test(stripComments(towerSrc)), false);
  assert.match(apiClientSrc, /healthScore: number \| null/);
  assert.match(visualsSrc, /score: number \| null/);
  assert.match(visualsSrc, /hasScore \? clamped\.toLocaleString\('pt-BR', \{ maximumFractionDigits: 1 \}\) : '—'/);
  assert.equal(/clamped >= 80|clamped >= 60/.test(visualsSrc), false, 'o mostrador nao tem faixa de cor por meta');
});

test('T3: saude da frota e feita de componentes com numerador/denominador e "sem dado" (D-46)', async () => {
  const m = await import('../../apps/web/src/components/tower/towerModel.ts');
  assert.deepEqual(
    m.HEALTH_COMPONENTS.map((h) => h.key),
    ['crlvEmDia', 'cnhEmDia', 'indicacoesNoPrazo'],
  );
  assert.equal(m.describeHealthComponent({ numerator: 3, denominator: 4, semDado: 0, percent: 75 }, 'veículos'), '3 de 4 veículos');
  assert.match(m.describeHealthComponent({ numerator: 0, denominator: 0, semDado: 5, percent: null }, 'veículos'), /sem dado \(5 veículos\)/);
  assert.equal(m.formatPercent(null), '—');
  assert.equal(m.formatPercent(0), '0%');
  assert.match(towerSrc, /describeHealthComponent\(c, h\.unit\)/);
  assert.match(towerSrc, /sem dado/);
});

test('T3: null renderiza "—" e nunca zero; numeros so vem da API', async () => {
  const m = await import('../../apps/web/src/components/tower/towerModel.ts');
  assert.equal(m.formatReais(null), '—');
  assert.equal(m.formatReais(undefined), '—');
  assert.equal(m.formatCount(null), '—');
  assert.equal(m.formatCivilDay(null), '—');
  assert.equal(m.formatInstantSP(null), '—');
  assert.equal(m.formatCivilDay('2026-12-01'), '01/12/2026');
  // multa sem o campo de cabimento (servidor antigo) e "sem dado", nunca risco zero
  assert.equal(m.nicStatusOf({}), 'SEM_DADO');
  assert.equal(m.sneStatusOf({ sneEligible: null }), 'SEM_DADO');
  assert.equal(m.sneStatusOf({ sneEligible: false }), 'NAO_ELEGIVEL');
  assert.equal(m.sneStatusOf({ sneEligible: true }), 'ELEGIVEL');
  // economia e exposicao: o grafico e o card usam centavos do servidor via formatCents (null = "—")
  assert.match(towerSrc, /formatCents\(economia\.totalCents\)/);
  assert.match(towerSrc, /formatCents\(risco\.exposicaoNicCents\)/);
  // o card de risco nao mostra R$ 0 quando todo o pendente esta sem dado de cabimento
  assert.match(towerSrc, /risco\.multasComRisco === 0 && riscoSemDado > 0 \? '—'/);
  assert.match(towerSrc, /sneSharePct === null/);
});

test('T3: NIC 2x (CTB 257 par. 8o): "multa NIC = 2x a multa original" e "exposicao total = 3x", nunca "multiplica"', async () => {
  const m = await import('../../apps/web/src/components/tower/towerModel.ts');
  assert.equal(m.NIC_RULE_TEXT, 'multa NIC = 2× a multa original');
  assert.equal(m.NIC_TOTAL_EXPOSURE_TEXT, 'exposição total (multa + NIC) = 3×');
  for (const [file, raw] of Object.entries(sources)) {
    assert.equal(/multiplica|nº de infra|numero de infra|número de infra/i.test(raw), false, `${file}: redacao antiga da NIC`);
    assert.equal(/NIC\s*\(?1x|NIC\s*1×|NIC\s*×\s*\d/.test(raw), false, `${file}: NIC em 1x ou por nº de infracoes`);
  }
  assert.match(dossierSrc, /NIC_TOTAL_EXPOSURE_TEXT/);
  assert.match(dossierSrc, /NIC_RULE_TEXT/);
  assert.match(towerSrc, /NIC_RULE_TEXT/);
  assert.match(towerSrc, /NIC \(\{item\.nicMultiplier\}×\)/);
});

test('T3: prazo desconhecido, a confirmar e vencido sao visiveis e separados de urgente; faixas so com fonte', async () => {
  const m = await import('../../apps/web/src/components/tower/towerModel.ts');
  assert.equal(m.DEADLINE_STATE_LABEL.DESCONHECIDO, 'Prazo desconhecido');
  assert.equal(m.DEADLINE_STATE_LABEL.A_CONFIRMAR, 'Prazo a confirmar');
  assert.equal(m.DEADLINE_STATE_LABEL.VENCIDO, 'Vencido');
  assert.equal(m.DEADLINE_STATE_LABEL.URGENTE, 'Urgente');
  assert.notEqual(m.DEADLINE_STATE_LABEL.VENCIDO, m.DEADLINE_STATE_LABEL.URGENTE);
  assert.deepEqual([...m.URGENCY_BAND_HOURS], [12, 24, 72]);
  // faixas
  assert.equal(m.urgencyBand(null), null);
  assert.equal(m.urgencyBand(12 * 3600), 12);
  assert.equal(m.urgencyBand(12 * 3600 + 1), 24);
  assert.equal(m.urgencyBand(24 * 3600 + 1), 72);
  assert.equal(m.urgencyBand(72 * 3600 + 1), null);

  const base = { status: 'pending_driver', initialSecondsRemaining: 0, driverId: 'd1', semCondutor: false };
  // sem objeto de prazo, prazo desconhecido, a confirmar e vencido: nenhum tem contagem regressiva nem faixa
  for (const [nominationDeadline, state] of [
    [undefined, 'DESCONHECIDO'],
    [{ state: 'DESCONHECIDO', at: null, source: null }, 'DESCONHECIDO'],
    [{ state: 'A_CONFIRMAR', at: '2026-12-20T00:00:00Z', source: 'LEGADO_PADRAO' }, 'A_CONFIRMAR'],
    [{ state: 'VENCIDO', at: '2026-12-01T00:00:00Z', source: 'INFORMADO' }, 'VENCIDO'],
  ]) {
    const live = m.liveDeadline({ ...base, nominationDeadline }, 99999);
    assert.equal(live.state, state);
    assert.equal(live.remainingSeconds, null, `${state} nao tem contagem`);
  }
  // prazo com fonte: conta ao vivo e vira vencido ao zerar
  const withSource = { ...base, initialSecondsRemaining: 3600, nominationDeadline: { state: 'URGENTE', at: 'x', source: 'NOTIFICACAO' } };
  assert.equal(m.liveDeadline(withSource, 0).remainingSeconds, 3600);
  assert.equal(m.liveDeadline(withSource, 3600).state, 'VENCIDO');
  assert.equal(m.liveDeadline({ ...withSource, initialSecondsRemaining: 80 * 3600, nominationDeadline: { state: 'NO_PRAZO', at: 'x', source: 'INFORMADO' } }, 0).state, 'NO_PRAZO');
  // fila: vencido antes de prazo de fonte, antes de a confirmar, antes de desconhecido
  assert.ok(m.deadlineQueueRank({ state: 'VENCIDO' }) < m.deadlineQueueRank({ state: 'URGENTE' }));
  assert.ok(m.deadlineQueueRank({ state: 'URGENTE' }) < m.deadlineQueueRank({ state: 'A_CONFIRMAR' }));
  assert.ok(m.deadlineQueueRank({ state: 'A_CONFIRMAR' }) < m.deadlineQueueRank({ state: 'DESCONHECIDO' }));
  // envio de link: bloqueado sem condutor e sem prazo de fonte (a API tambem devolve 409)
  assert.match(m.dispatchBlockReason({ ...base, semCondutor: true, driverId: null }, { state: 'URGENTE', remainingSeconds: 10 }), /Sem condutor/);
  assert.match(m.dispatchBlockReason(base, { state: 'DESCONHECIDO', remainingSeconds: null }), /Prazo desconhecido/);
  assert.match(m.dispatchBlockReason(base, { state: 'A_CONFIRMAR', remainingSeconds: null }), /a confirmar/);
  assert.match(m.dispatchBlockReason(base, { state: 'VENCIDO', remainingSeconds: null }), /vencido/);
  assert.equal(m.dispatchBlockReason(base, { state: 'URGENTE', remainingSeconds: 10 }), null);

  // a tela mostra os tres separados, sem horas fixas no JSX
  assert.match(towerSrc, /Vencidos · |chip\.label/);
  assert.match(towerSrc, /A confirmar/);
  assert.match(towerSrc, /Desconhec\./);
  assert.equal(/\b(12|24|72)\s*\*\s*3600/.test(stripComments(towerSrc + dossierSrc)), false, 'faixas de horas nao ficam escritas na tela');
  assert.match(towerSrc, /URGENCY_BAND_HOURS/);
});

test('T3: NIC sem dado de cabimento aparece como contagem e nunca e somada como zero', () => {
  assert.match(towerSrc, /SemDadoCaption count=\{riscoSemDado\} label="sem dado de cabimento \(fora da soma\)"/);
  // radar por filial so soma multa aberta com cabimento confirmado; sem dado e contado a parte
  assert.match(towerSrc, /if \(st === 'RISCO'\) current\.totalNic \+= inf\.nicRiskValue;\s*\n\s*else if \(st === 'SEM_DADO'\) current\.semDado \+= 1;/);
  assert.match(towerSrc, /row\.totalNic === 0 && row\.semDado > 0 \? 'sem dado'/);
  assert.match(towerSrc, /isOpenInfraction\(inf\) && nicStatusOf\(inf\) === 'RISCO'/);
  // dossie: sem dado de cabimento nao vira R$ 0
  assert.match(dossierSrc, /cabimento da NIC sem dado/);
  assert.match(dossierSrc, /nicStatus === 'RISCO'/);
});

test('T3: todo card numerico tem o "?" de fonte, formula e periodo', () => {
  // cada <motion.article> e <motion.section> da Torre precisa conter um TowerInfoPopover
  const starts = [...towerSrc.matchAll(/<motion\.(article|section)\b/g)].map((x) => x.index);
  assert.ok(starts.length >= 8, `cards encontrados: ${starts.length}`);
  starts.forEach((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : towerSrc.length;
    const segment = towerSrc.slice(start, end);
    assert.ok(segment.includes('<TowerInfoPopover'), `card #${i + 1} sem "?"`);
    assert.match(segment, /block=\{/, `card #${i + 1}: popover sem bloco`);
  });
  const prims = sources['apps/web/src/components/tower/TowerPrimitives.tsx'];
  for (const word of ['Fonte', 'Fórmula', 'Período', 'Registros fora por falta de dado']) {
    assert.ok(prims.includes(word), `popover sem "${word}"`);
  }
  // blocos do servidor ligados aos cards
  for (const bloco of ['blocos.prazos', 'blocos.saude', 'blocos.serieMensal', 'blocos.rankingMotoristas', 'blocos.rankingPlacas', 'economia}', 'risco}']) {
    assert.ok(towerSrc.includes(bloco), `bloco ${bloco} nao ligado`);
  }
});

test('T3: Torre consome periodReport e o periodo vem do servidor (nada de fator local)', () => {
  assert.match(towerSrc, /periodReport: TowerPeriodReport/);
  assert.match(towerSrc, /onPeriodChange\(opt\.id\)/);
  assert.match(apiClientSrc, /\/api\/v1\/control-tower\/overview\?period=\$\{encodeURIComponent\(period\)\}/);
  assert.match(apiClientSrc, /periodReport: TowerPeriodReport;/);
  assert.match(apiClientSrc, /serproAgreement: string \| null;/);
  assert.match(apiClientSrc, /ecnpjExpiryDays: number \| null;/);
  assert.match(apiClientSrc, /daysRemaining: number \| null/);
  // App refaz a busca no servidor ao trocar o periodo e nao chama a API sem periodo
  assert.match(appSrc, /fetchControlTowerOverviewApi\(token, towerPeriodRef\.current\)/);
  assert.match(appSrc, /fetchControlTowerOverviewApi\(session\.accessToken, next\)/);
  assert.equal(/fetchControlTowerOverviewApi\(token\)/.test(appSrc), false);
  assert.match(appSrc, /periodReport=\{overview\.periodReport\}/);
  // o ano do botao vem do periodo devolvido, nao de "2026" escrito
  assert.equal(/'2026'|"2026"|\/2026/.test(stripComments(towerSrc + visualsSrc + chartSrc)), false);
});

test('T3: ranking por motorista sem pontos de CNH: so numero de multas e custo no periodo (D-45 b)', () => {
  assert.match(towerSrc, /Multas no período/);
  assert.match(towerSrc, /Custo no período/);
  assert.match(towerSrc, /blocos\.rankingMotoristas\.itens\.map/);
  assert.match(towerSrc, /Sem condutor/);
  assert.equal(/CNH \/ Pontos|No Prazo|SNE Resgatado/.test(towerSrc), false);
});

test('T3: estados vazios desenhados (empresa sem frota, periodo sem multas, filas e graficos), sem numero de enfeite', () => {
  assert.match(towerSrc, /Esta empresa ainda não tem frota cadastrada/);
  assert.match(towerSrc, /Nenhuma multa neste período/);
  assert.match(towerSrc, /Nenhuma multa registrada/);
  assert.match(towerSrc, /Sem multas para analisar/);
  assert.match(towerSrc, /Nenhum documento em atenção/);
  assert.match(chartSrc, /Nenhuma economia auditada nem exposição NIC no período/);
  assert.match(towerSrc, /noFleet/);
  // composicao SNE x NIC nao pinta 100% de NIC quando nao ha economia
  assert.match(towerSrc, /sneSharePct === null \?/);
  // barras de exposicao nao tem largura minima de enfeite
  assert.equal(/Math\.max\(\s*\d+\s*,\s*pct\s*\)|Math\.max\(5,|Math\.max\(8,/.test(towerSrc), false);
  // donut: fatia sem peso nao e desenhada
  assert.match(visualsSrc, /if \(fraction <= 0\) return null;/);
});

test('T3: acoes que nao fazem nada nao fingem resultado (envio so e afirmado com a resposta do servidor)', () => {
  assert.equal(/Aviso WhatsApp enviado|Solicitação iniciada|Alertado/.test(towerSrc), false);
  assert.match(towerSrc, /whatsappDelivered/);
  assert.match(towerSrc, /await onSendWhatsAppLink\(item\.id\)/);
  assert.match(towerSrc, /Link não enviado/);
  assert.match(appSrc, /return \{ whatsappDelivered: res\.whatsappDelivered, deliveryReason: res\.deliveryReason \}/);
  assert.equal(/Protocolo SERPRO|protocolNumber|prova digital NTP|bloqueada definitivamente/.test(dossierSrc), false);
  assert.equal(/severity|\.points/.test(stripComments(dossierSrc)), false, 'dossie sem gravidade/pontos');
});

test('T3: grafico mede a caixa, rola em vez de encolher e tem eixo Y fixo (padrao da garagem)', () => {
  assert.match(chartSrc, /ResizeObserver/);
  assert.match(chartSrc, /const MIN_GROUP_W = \d+/);
  assert.match(chartSrc, /Math\.max\(Math\.round\(boxW\), n \* MIN_GROUP_W\)/);
  assert.match(chartSrc, /overflow-x-auto/);
  assert.match(chartSrc, /el\.scrollLeft = el\.scrollWidth/);
  assert.match(chartSrc, /const AXIS_W = \d+/);
  assert.match(chartSrc, /width=\{spec\.width\}/);
  assert.match(chartSrc, /max-w-none/);
  // eixo Y e um svg separado, fora do container que rola
  const axisIdx = chartSrc.indexOf('Eixo Y fixo');
  const scrollIdx = chartSrc.indexOf('ref={boxRef}');
  assert.ok(axisIdx > 0 && scrollIdx > axisIdx, 'eixo Y fora da caixa que rola');
  // nada de rolagem lateral da pagina: grids e cartoes com min-w-0, tabelas rolam dentro da propria caixa
  assert.ok((towerSrc.match(/min-w-0/g) ?? []).length >= 15);
  assert.match(towerSrc, /<div className="overflow-x-auto">/);
});

test('T3: ExecutiveSplineChart (multiplicador de periodo e "/2026") saiu do componente compartilhado da Torre', () => {
  assert.equal(/ExecutiveSplineChart|periodMultiplier/.test(visualsSrc), false);
  // padroes do donut preservados (teste da garagem fase26)
  assert.ok(visualsSrc.includes("unitSingular = 'AIT'") && visualsSrc.includes("centerLabel = 'Órgãos'"));
});

test('T3: prototipo do Google (design-system) so trouxe o que nao tem literal; mapa nao entra (T6)', () => {
  assert.equal(/FleetRadarMapView|fleet-radar-map|Mapa GPS|MapPin/.test(stripComments(towerSrc)), false);
  assert.equal(/design-system\//.test(towerSrc), false);
});
