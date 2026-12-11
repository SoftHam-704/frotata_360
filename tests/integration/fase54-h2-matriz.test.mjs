import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FISCAL_ROUTE_POLICIES,
  GARAGE_ROUTE_POLICIES,
  authorizePolicy,
  findRoutePolicy,
} from '../../apps/api/src/infra/garage-authz.ts';
import { GARAGE_UI_ROLES } from '../../apps/web/src/components/garage/garageRoles.ts';
import { boot } from './fase53-h1-helpers.mjs';
import { rawFetch } from './_garage-contract.mjs';

// H2 do v6, D-65r: UMA tabela rota -> papeis por modulo, conferida no servidor. O teste de REGISTRO falha se o codigo
// declarar uma rota que a tabela nao conhece (rota nova sem checagem de papel).

const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');

/** Normaliza o texto de uma expressao regular de rota para o modelo da tabela (`:id` no lugar do grupo). */
const toTemplate = (src) =>
  src
    .replace(/\(\?:\\\/\(approve\|revoke\|new-version\)\)\?/g, '') // tratado a parte
    .replace(/\\\//g, '/')
    .replace(/\(\[\^\/\]\+\)/g, ':id');

function serverGarageRoutes() {
  const text = read('apps/api/src/server.ts');
  const a = text.indexOf("if (pathname.startsWith('/api/v1/renave-dealer/'))");
  const b = text.indexOf('// Guarda bilateral de modulo para rotas exclusivas de Frota');
  assert.ok(a > 0 && b > a, 'bloco da garagem encontrado no server.ts');
  const block = text.slice(a, b);
  const found = new Set();
  for (const m of block.matchAll(/pathname === '\/api\/v1\/renave-dealer\/([^']+)'/g)) found.add(m[1]);
  for (const m of block.matchAll(/\/\^\\\/api\\\/v1\\\/renave-dealer\\\/(.+?)\$\//g)) found.add(toTemplate(m[1]));
  return found;
}

function panelRoutes() {
  const text = read('apps/api/src/infra/renave-dealer-panel.ts');
  const a = text.indexOf('export async function handleRenaveDealerPanelRoute');
  assert.ok(a > 0);
  const block = text.slice(a);
  const found = new Set();
  for (const m of block.matchAll(/route === '([^']+)'/g)) found.add(m[1]);
  for (const m of block.matchAll(/\/\^(.+?)\$\/\.exec\(route\)/g)) found.add(toTemplate(m[1]));
  return found;
}

function fiscalRoutes() {
  const text = read('apps/api/src/infra/fiscal-documents.ts');
  const a = text.indexOf('async function dispatch(ctx: FiscalRouteContext, route: string)');
  assert.ok(a > 0);
  const block = text.slice(a);
  const found = new Set();
  for (const m of block.matchAll(/route === '([^']+)'/g)) found.add(m[1]);
  for (const m of block.matchAll(/\/\^(.+?)\$\/\.exec\(route\)/g)) {
    if (m[1].includes('approve|revoke|new-version')) {
      for (const t of ['rules/:id', 'rules/:id/approve', 'rules/:id/revoke', 'rules/:id/new-version']) found.add(t);
    } else {
      found.add(toTemplate(m[1]));
    }
  }
  return found;
}

const templatesOf = (policies) => new Set(policies.map((p) => p.template));

test('H2 registro: toda rota da garagem declarada no codigo esta na tabela de papeis (e vice-versa)', () => {
  const declared = new Set([...serverGarageRoutes(), ...panelRoutes()]);
  assert.ok(declared.size >= 18, `o leitor achou rotas suficientes (achou ${declared.size}): ${[...declared].join(', ')}`);
  const table = templatesOf(GARAGE_ROUTE_POLICIES);
  const semLinha = [...declared].filter((t) => !table.has(t));
  assert.deepEqual(semLinha, [], `rota da garagem sem linha na tabela de papeis: ${semLinha.join(', ')}`);
  const semRota = [...table].filter((t) => !declared.has(t));
  assert.deepEqual(semRota, [], `linha da tabela sem rota no codigo: ${semRota.join(', ')}`);
});

test('H2 registro: toda rota do Fiscal declarada no codigo esta na tabela de papeis (e vice-versa)', () => {
  const declared = fiscalRoutes();
  assert.ok(declared.size >= 10, `o leitor achou rotas suficientes (achou ${declared.size}): ${[...declared].join(', ')}`);
  const table = templatesOf(FISCAL_ROUTE_POLICIES);
  const semLinha = [...declared].filter((t) => !table.has(t));
  assert.deepEqual(semLinha, [], `rota do Fiscal sem linha na tabela de papeis: ${semLinha.join(', ')}`);
  const semRota = [...table].filter((t) => !declared.has(t));
  assert.deepEqual(semRota, [], `linha da tabela sem rota no codigo: ${semRota.join(', ')}`);
});

test('H2 registro: nenhuma rota da garagem le o corpo por fora do porteiro (readJsonBody so no gate)', () => {
  const text = read('apps/api/src/server.ts');
  const a = text.indexOf("if (pathname.startsWith('/api/v1/renave-dealer/'))");
  const b = text.indexOf('// Guarda bilateral de modulo para rotas exclusivas de Frota');
  const block = text.slice(a, b);
  const reads = block.match(/readJsonBody</g) ?? [];
  assert.equal(reads.length, 1, 'so o gate le o corpo da garagem (e confere o marcador de contrato)');
  assert.match(block, /hasGarageContract\(garageBody\)/);
});

test('H2 matriz (tabela): a matriz aprovada, papel por papel', () => {
  const roles = (method, route) => findRoutePolicy(GARAGE_ROUTE_POLICIES, method, route)?.roles;
  const ALL = ['OPERATOR', 'FLEET_MANAGER', 'ADMIN'];
  const MGR = ['FLEET_MANAGER', 'ADMIN'];
  for (const [m, r] of [['GET', 'overview'], ['GET', 'people'], ['GET', 'people/abc'], ['POST', 'people'], ['POST', 'vehicles'],
    ['POST', 'vehicles/x/aptitude'], ['POST', 'vehicles/x/sale-exit'], ['POST', 'vehicles/x/confirm-crv'], ['GET', 'electronic-book'],
    ['GET', 'book'], ['GET', 'book/export'], ['GET', 'panel'], ['GET', 'panel/vehicles'], ['GET', 'panel-settings']]) {
    assert.deepEqual([...roles(m, r)], ALL, `${m} ${r}`);
  }
  for (const [m, r] of [['POST', 'vehicles/x/entry'], ['POST', 'vehicles/x/flag-linked'], ['PUT', 'vehicles/x/listed-price']]) {
    assert.deepEqual([...roles(m, r)], MGR, `${m} ${r}`);
  }
  for (const [m, r] of [['GET', 'people/export'], ['PUT', 'panel-settings'], ['PUT', 'uf-fees']]) {
    assert.deepEqual([...roles(m, r)], ['ADMIN'], `${m} ${r}`);
  }
  // o caminho literal vence o caminho com :id
  assert.equal(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'GET', 'people/export')?.template, 'people/export');
  assert.equal(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'GET', 'people/rnp_1')?.template, 'people/:id');
  // metodo errado ou caminho desconhecido = sem linha
  assert.equal(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'DELETE', 'people'), null);
  assert.equal(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'GET', 'inventada'), null);
  // leitura sensivel e toda gravacao releem o papel no banco
  for (const p of GARAGE_ROUTE_POLICIES) {
    if (p.write) assert.ok(p.method !== 'GET', `${p.template}: gravacao nao e GET`);
  }
  assert.ok(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'GET', 'people/export')?.freshRead);
  assert.ok(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'GET', 'people/rnp_1')?.freshRead);
  // mensagem em portugues, sem dado pessoal
  const denied = authorizePolicy(findRoutePolicy(GARAGE_ROUTE_POLICIES, 'POST', 'vehicles/x/entry'), 'OPERATOR');
  assert.equal(denied.ok, false);
  assert.equal(denied.statusCode, 403);
  assert.match(denied.error, /Acesso negado.*Gerente ou Dono/);
});

test('H2 matriz (tela): a tabela da tela nao se afasta da do servidor', () => {
  const roles = (method, route) => [...findRoutePolicy(GARAGE_ROUTE_POLICIES, method, route).roles];
  assert.deepEqual([...GARAGE_UI_ROLES.registrarEntrada], roles('POST', 'vehicles/x/entry'));
  assert.deepEqual([...GARAGE_UI_ROLES.marcarVinculado], roles('POST', 'vehicles/x/flag-linked'));
  assert.deepEqual([...GARAGE_UI_ROLES.definirPrecoAnunciado], roles('PUT', 'vehicles/x/listed-price'));
  assert.deepEqual([...GARAGE_UI_ROLES.exportarPessoas], roles('GET', 'people/export'));
  assert.deepEqual([...GARAGE_UI_ROLES.alterarTaxasUf], roles('PUT', 'uf-fees'));
  assert.deepEqual([...GARAGE_UI_ROLES.alterarParametrosPainel], roles('PUT', 'panel-settings'));
  // a venda abaixo do custo e do gerente e do dono; o CPF inteiro tambem
  assert.deepEqual([...GARAGE_UI_ROLES.aprovarVendaAbaixoDoCusto], ['FLEET_MANAGER', 'ADMIN']);
  assert.deepEqual([...GARAGE_UI_ROLES.verCpfInteiro], ['FLEET_MANAGER', 'ADMIN']);
});

const fill = (template) => template.replace(/:id/g, 'rnv_inexistente');

test('H2 matriz (HTTP, garagem): cada rota com cada papel — 403 fora da tabela; dentro dela nunca 403 nem 404', async () => {
  const { baseUrl, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_mx_${stamp}`;
    await activate(tenant);
    for (const policy of GARAGE_ROUTE_POLICIES) {
      for (const role of ['OPERATOR', 'FLEET_MANAGER', 'ADMIN']) {
        const token = tok(tenant, role);
        const res = await rawFetch(`${baseUrl}/api/v1/renave-dealer/${fill(policy.template)}`, {
          method: policy.method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: policy.write ? JSON.stringify({}) : undefined,
        });
        const allowed = policy.roles.includes(role);
        const label = `${role} ${policy.method} ${policy.template} -> ${res.status}`;
        if (!allowed) assert.equal(res.status, 403, label);
        else {
          assert.notEqual(res.status, 403, label);
          const text = await res.text();
          assert.ok(!/Rota nao encontrada/.test(text), `${label}: a rota existe`);
          if (policy.write) assert.equal(res.status, 409, `${label}: sem o marcador de contrato a gravacao e recusada (D-86)`);
        }
      }
    }
    // rota que a tabela nao conhece nao responde (negado por padrao)
    const unknown = await rawFetch(`${baseUrl}/api/v1/renave-dealer/rota-inventada`, { headers: { Authorization: `Bearer ${tok(tenant, 'ADMIN')}` } });
    assert.equal(unknown.status, 404);
  } finally {
    await close();
  }
});

test('H2 matriz (HTTP, Fiscal): cada rota com cada papel — 403 fora da tabela; dentro dela nunca 403', async () => {
  const { baseUrl, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_fx_${stamp}`;
    await activate(tenant);
    for (const policy of FISCAL_ROUTE_POLICIES) {
      for (const role of ['OPERATOR', 'FLEET_MANAGER', 'ADMIN']) {
        const res = await rawFetch(`${baseUrl}/api/v1/fiscal/${fill(policy.template).replace('rnv_inexistente', 'frule_x')}`, {
          method: policy.method,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok(tenant, role)}` },
          body: policy.write ? JSON.stringify({}) : undefined,
        });
        const allowed = policy.roles.includes(role);
        const label = `${role} ${policy.method} fiscal/${policy.template} -> ${res.status}`;
        if (!allowed) assert.equal(res.status, 403, label);
        else assert.notEqual(res.status, 403, label);
      }
    }
  } finally {
    await close();
  }
});
