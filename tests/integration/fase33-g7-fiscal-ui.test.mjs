import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const FISCAL_DIR = 'apps/web/src/components/fiscal';
const files = readdirSync(FISCAL_DIR).filter((f) => /\.(tsx?|ts)$/.test(f));
const src = Object.fromEntries(files.map((f) => [f, readFileSync(`${FISCAL_DIR}/${f}`, 'utf8')]));
const all = Object.values(src).join('\n');
const app = readFileSync('apps/web/src/App.tsx', 'utf8');
const api = readFileSync('apps/web/src/lib/apiClient.ts', 'utf8');
const fiscalApi = api.slice(api.indexOf('// Fiscal (G7)'));
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const code = stripComments(all);

test('G7: tela Fiscal registrada no App e visivel para todo nicho com FISCAL', () => {
  assert.ok(app.includes("import { FiscalView } from './components/fiscal/FiscalView'"));
  assert.ok(/\|\s*'fiscal'\s*\n/.test(app), 'ActiveView sem fiscal');
  assert.ok(/tabId === 'fiscal' &&/.test(app) && /<FiscalView/.test(app));
  assert.ok(/enabledModules\.has\('FISCAL'\) \? \[fiscalCategory\]/.test(app), 'menu deve depender so do modulo FISCAL');
  assert.ok(/id: 'fiscal'/.test(app));
  // FISCAL em todas as saidas de resolveEnabledModulesFromState (lista salva, garagem, hibrido, frota)
  const fn = app.slice(app.indexOf('function resolveEnabledModulesFromState'), app.indexOf('function resolveHomeViewFromState'));
  assert.ok(/\.\.\.settings\.enabledModules, 'FISCAL'/.test(fn));
  assert.equal((fn.match(/'FISCAL'/g) ?? []).length, 4, 'FISCAL deve estar nos 4 retornos');
  // o menu fiscal nao depende de modulo de nicho
  const cat = app.slice(app.indexOf('const fiscalCategory'), app.indexOf('const filteredSystemNavItems'));
  assert.equal(/GARAGE_|FLEET_/.test(cat), false);
  // a tela de demonstracao da garagem (G1) foi aposentada: so existe o modulo Fiscal
  assert.equal(app.includes('dealer-nfe-fiscal'), false);
});

test('G7: cliente de API cobre todas as rotas fiscais da G6', () => {
  for (const route of [
    '/api/v1/fiscal/documents?', "'/api/v1/fiscal/documents'", '/api/v1/fiscal/documents/import-xml',
    "'/api/v1/fiscal/rules'", '/api/v1/fiscal/rules?', '/api/v1/fiscal/rules/${encodeURIComponent(ruleId)}`',
    '/approve`', '/revoke`', '/new-version`', '/api/v1/fiscal/rules/resolve?', '/api/v1/fiscal/reconciliation?',
  ]) assert.ok(fiscalApi.includes(route), `rota ausente no cliente: ${route}`);
  for (const fn of [
    'fetchFiscalDocumentsApi', 'createFiscalDocumentApi', 'importFiscalXmlApi', 'fetchFiscalRulesApi', 'createFiscalRuleApi',
    'updateFiscalRuleApi', 'approveFiscalRuleApi', 'revokeFiscalRuleApi', 'newVersionFiscalRuleApi', 'resolveFiscalRuleApi',
    'fetchFiscalReconciliationApi',
  ]) assert.ok(fiscalApi.includes(`export function ${fn}`), `cliente sem ${fn}`);
  assert.ok(fiscalApi.includes("method: 'PUT'") && fiscalApi.includes('assetKind'));
  assert.ok(fiscalApi.includes('class FiscalApiError') && fiscalApi.includes('this.status'), '403 precisa de status tipado');
});

test('G7: nenhuma lista, constante ou sugestao de CFOP, CST, CSOSN ou aliquota', () => {
  assert.equal(/\b[1-7]\.\d{3}\b/.test(code), false, 'CFOP com ponto');
  assert.equal(/['"`][1-7]\d{3}['"`]/.test(code), false, 'CFOP entre aspas');
  assert.equal(/(CFOP|CSOSN|CST)\s*[:=]\s*['"`]?\d/.test(code), false, 'codigo atribuido a CFOP/CST/CSOSN');
  assert.equal(/(CFOP|CSOSN|CST)\s+\d/.test(code), false, 'codigo ao lado do rotulo');
  assert.equal(/value=["'](?!(?:55|57|58)["'])\d{2,4}["']/.test(code), false, 'opcao numerica pronta');
  assert.equal(/\[\s*['"]?\d{2,4}['"]?\s*,\s*['"]?\d{2,4}/.test(code), false, 'lista de codigos');
  // o texto de ajuda pode citar "alíquotas"; o que nao pode e aliquota como campo, valor ou percentual
  assert.equal(/(al[ií]quota|pICMS)\w*\s*(?:=|:\s*['"`\d])/i.test(code), false, 'aliquota como dado');
  assert.equal(/\d\s*%/.test(code), false, 'percentual literal');
  // campos fiscais comecam vazios e sem placeholder de exemplo
  assert.ok(/const EMPTY_FORM: RuleForm = \{\s*operationType: '',[\s\S]*?cfop: '',\s*icmsCst: '',\s*icmsCsosn: ''/.test(src['FiscalRulesTab.tsx']));
  assert.equal(/placeholder=/.test(src['FiscalRulesTab.tsx']), false);
});

test('G7: sem console, localStorage, sessionStorage nem eco do XML', () => {
  for (const [name, text] of Object.entries(src)) {
    assert.equal(/console\.|localStorage|sessionStorage|indexedDB/.test(text), false, `${name} usa console ou storage`);
  }
  assert.equal(/console\.|localStorage|sessionStorage/.test(fiscalApi), false, 'cliente fiscal usa console ou storage');
  const docs = src['FiscalDocumentsTab.tsx'];
  assert.equal(/useState<[^>]*xml/i.test(docs) || /set\w+\(\s*files\b/.test(docs), false, 'XML nao pode ir para estado');
  assert.ok(docs.includes('file.text()'), 'XML lido so no envio');
  assert.equal(/dangerouslySetInnerHTML/.test(all), false);
});

test('G7: aviso de responsabilidade do contador e aviso de emissao propria sem botao', () => {
  const rules = src['FiscalRulesTab.tsx'];
  assert.ok(rules.includes('responsabilidade do contador'));
  assert.ok(rules.includes('não sugere nem preenche'));
  assert.ok(src['FiscalView.tsx'].includes('Emissão própria: em breve'));
  assert.equal(/emitir|transmitir|prévia|previa|NFe-?Preview/i.test(code.replace(/Emissão própria: em breve/g, '').replace(/data de emissão/gi, '')
    .replace(/Emissão/g, '').replace(/emiss[aã]o/gi, '')), false, 'nada de emissao nesta fase');
});

test('G7: aprovar, editar e revogar so para ADMIN; 403 vira mensagem e a tela nao quebra', () => {
  const rules = src['FiscalRulesTab.tsx'];
  assert.ok(/r\.status === 'RASCUNHO' && isAdmin/.test(rules));
  assert.ok(/r\.status === 'APROVADA' && isAdmin/.test(rules));
  assert.ok(src['fiscalFormat.ts'].includes("(role ?? '').toUpperCase() === 'ADMIN'"));
  assert.ok(src['fiscalFormat.ts'].includes('err.status === 403') && src['fiscalFormat.ts'].includes('Acesso negado'));
  assert.ok(app.includes('userRole={session.user.role}'));
  for (const term of ['Nome do contador', 'Registro profissional do contador', 'Início da vigência', 'São Paulo', 'não pode ser editada',
    'Motivo da revogação', 'Nova versão', 'Consultar regra', 'Sem regra aprovada e vigente', 'não um erro']) {
    assert.ok(rules.includes(term), `regras sem: ${term}`);
  }
  assert.ok(rules.includes('todaySaoPaulo') && rules.includes('min={today}'));
  assert.ok(/semRegraAprovada/.test(rules) && !/semRegraAprovada[^\n]*tone="error"/.test(rules));
});

test('G7: documentos com rotulos honestos, centavos, dia civil e limites do XML', () => {
  const docs = src['FiscalDocumentsTab.tsx'];
  const fmt = src['fiscalFormat.ts'];
  assert.ok(fmt.includes("America/Sao_Paulo") && fmt.includes("return '—'"));
  assert.ok(fmt.includes('cents / 100') && !/\?\?\s*0\b|\|\|\s*0\b/.test(fmt), 'valor sem dado nunca vira zero');
  assert.ok(fmt.includes("doc.status === 'AUTORIZADA'") && fmt.includes('Recebida, não autorizada'));
  assert.ok(docs.includes('Não consultada na SEFAZ') && docs.includes('autenticidadeSefazConsultada'));
  assert.ok(docs.includes('whitespace-nowrap text-right') && docs.includes('formatCents(d.totalValueCents)'));
  assert.ok(/XML_MAX_FILES = 20/.test(docs) && /1 << 20/.test(docs) && /25 << 20/.test(docs));
  for (const term of ['Importado', 'Enriquecido', 'Recusado', 'Registrar por chave', 'Importar XML', 'assetKind', 'tipo e o identificador do ativo juntos']) {
    assert.ok(docs.includes(term), `documentos sem: ${term}`);
  }
  assert.ok(/length !== 44/.test(docs) && docs.includes('groupAccessKey'));
  for (const label of ['NF-e (55)', 'CT-e (57)', 'MDF-e (58)', 'Entrada', 'Saída']) assert.ok(docs.includes(label));
});

test('G7: conciliacao honesta (nada a conciliar nunca vira tudo conciliado) e acessibilidade', () => {
  const rec = src['FiscalReconciliationTab.tsx'];
  assert.ok(rec.includes('Nada a conciliar.') && /total === 0/.test(rec));
  assert.equal(/[Tt]udo conciliado|100\s*%/.test(rec), false);
  for (const term of ['Vias comparadas', 'Vias sem dado', 'Divergências', 'semDado', 'valores', 'Isso não significa que estejam conciliadas']) {
    assert.ok(rec.includes(term), `conciliacao sem: ${term}`);
  }
  assert.ok(all.includes('aria-live="polite"') && all.includes('role="tablist"') && all.includes('role="tab"') && all.includes('role="tabpanel"'));
  assert.ok(src['fiscalUi.tsx'].includes('overflow-x-auto') && src['fiscalUi.tsx'].includes('<caption') === false);
  assert.ok(all.includes('<caption className="sr-only"') && all.includes('scope="col"'));
  assert.ok(all.includes('aria-modal="true"') && all.includes('role="dialog"'));
  assert.ok(all.includes('animate-pulse'), 'estado de carregando');
  assert.ok(/htmlFor=\{htmlFor\}/.test(src['fiscalUi.tsx']));
  // cores vindas dos tokens do tema
  assert.equal(/#[0-9a-fA-F]{6}\b/.test(code.replace(/#047C94|#68ACBF/g, '')), false, 'cor fixa fora dos tokens');
  assert.ok(src['fiscalUi.tsx'].includes('--status-regular') && src['fiscalUi.tsx'].includes('--status-critical'));
});

test('G7: abaixo de md as tabelas viram cartoes, com as mesmas acoes e sem "em aberto" para revogada', () => {
  const docs = src['FiscalDocumentsTab.tsx'];
  const rules = src['FiscalRulesTab.tsx'];
  for (const [name, text] of [['documentos', docs], ['regras', rules]]) {
    assert.ok(text.includes('md:hidden') && text.includes('hidden md:block'), `${name}: sem layout em cartoes`);
    assert.ok(/role="list"[\s\S]*role="listitem"[\s\S]*aria-label=\{/.test(text), `${name}: cartoes sem list/listitem/aria-label`);
  }
  // acoes: um unico componente usado nos dois layouts
  assert.equal((rules.match(/<RuleActions /g) ?? []).length, 2, 'RuleActions deve aparecer no cartao e na tabela');
  assert.equal((rules.match(/<RuleStatus /g) ?? []).length, 2);
  for (const label of ['Editar', 'Aprovar', 'Revogar', 'Nova versão']) {
    assert.equal((rules.match(new RegExp(`>${label}<`, 'g')) ?? []).length, 1, `${label} so no componente compartilhado`);
  }
  assert.equal((docs.match(/<DocStatus /g) ?? []).length, 2);
  assert.equal((docs.match(/<CopyKeyButton /g) ?? []).length, 2);
  // vigencia: revogada nunca "em aberto"
  const fmt = src['fiscalFormat.ts'];
  const fn = fmt.slice(fmt.indexOf('export function ruleValidityText'));
  assert.ok(fn.indexOf("r.status === 'REVOGADA'") < fn.indexOf('(em aberto)'), 'ramo REVOGADA antes de "em aberto"');
  assert.ok(fn.includes("r.status === 'APROVADA' ? `A partir de ${from} (em aberto)`") && fn.includes('Revogada em'));
  assert.equal(/em aberto/.test(rules), false, 'a tela nao escreve "em aberto" por conta propria');
  assert.ok(rules.includes('ruleValidityText(r)'));
});
