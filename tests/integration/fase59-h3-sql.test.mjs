import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bookSituation, effectiveOpSql, notCancelledSql } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { GARAGE_ROUTE_POLICIES, findRoutePolicy } from '../../apps/api/src/infra/garage-authz.ts';
import { GARAGE_UI_ROLES } from '../../apps/web/src/components/garage/garageRoles.ts';
import { GARAGE_CANCEL_NOTICE } from '../../packages/shared-domain/src/garage-operations.ts';

// H3 do v6, testes estaticos: regra unica de operacao efetiva, fila so inclusao, papeis das rotas novas e texto da P4.

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []);
const sources = walk('apps/api/src').map((f) => ({ file: f.replaceAll('\\', '/'), text: fs.readFileSync(f, 'utf8') }));

/** Cada leitura da fila: do SELECT ate o fim do texto SQL (crase ou aspa que o fecha). */
function queueReads() {
  const out = [];
  for (const { file, text } of sources) {
    for (const m of text.matchAll(/(`|')(\s*SELECT(?:(?!\1)[\s\S])*?FROM frotas\.renave_operations_queue(?:(?!\1)[\s\S])*)\1/g)) {
      out.push({ file, sql: m[2].replace(/\s+/g, ' ') });
    }
  }
  return out;
}

/** Leituras que NAO filtram por operacao efetiva, cada uma com o motivo (adendo 01 §3). */
const EXCEPTIONS = [
  ['overview lista tudo, marcando a situacao', /SELECT \* FROM frotas\.renave_operations_queue WHERE empresa_id = \$1 ORDER BY occurred_at DESC LIMIT 100/],
  ['chave da entrada conta todas (unicidade 009)', /SELECT COUNT\(\*\) AS n .*'ENTRADA_USADO','ENTRADA_PROPRIO'/],
  ['chave da venda conta todas', /SELECT COUNT\(\*\) AS n .*operation_type = 'SAIDA_VENDA'$/],
  ['busca da chave de idempotencia', /idempotency_key = \$2 LIMIT 1/],
  ['reenvio de operacao cancelada', /cancels_operation_id = \$2 LIMIT 1/],
  ['Livro: total e linhas (lista tudo, art. 330)', /SELECT count\(\*\)::int AS n FROM frotas\.renave_operations_queue WHERE empresa_id = \$1$/],
  ['Livro: linhas com a situacao', /c\.id AS cancelled_by_id/],
  ['pendencias da empresa na Ficha (PENDENTE/ENVIADA)', /'PENDENTE', ?'ENVIADA'/],
  ['o proprio fragmento', /FROM frotas\.renave_operations_queue cnc WHERE/],
  ['subconsulta de aptidao substituida', /o2\.operation_type = 'CONSULTA_APTIDAO'/],
];

test('H3 §3: todo SELECT da fila usa o fragmento de operacao efetiva (ou esta na lista de excecoes)', () => {
  const reads = queueReads();
  assert.ok(reads.length >= 12, `leituras encontradas: ${reads.length}`);
  const loose = reads.filter((r) => !/\$\{(effectiveOpSql|notCancelledSql)\(/.test(r.sql) && !EXCEPTIONS.some(([, re]) => re.test(r.sql.trim())));
  assert.deepEqual(loose.map((r) => `${r.file}: ${r.sql.slice(0, 140)}`), []);
  assert.ok(effectiveOpSql('o').includes(notCancelledSql('o')));
  assert.match(effectiveOpSql('o'), /o\.status = 'CONFIRMADA' AND o\.operation_type <> 'CANCELAMENTO'/);
});

test('H3: nenhum codigo altera, apaga ou trava linha da fila (016: so inclusao)', () => {
  for (const { file, text } of sources) {
    assert.ok(!/(UPDATE|DELETE FROM)\s+frotas\.renave_operations_queue/i.test(text), file);
    assert.ok(!/renave_operations_queue[^`']*FOR (NO KEY )?(UPDATE|SHARE)/i.test(text), file);
  }
});

test('H3: papeis das rotas novas (servidor) e a tabela da tela', () => {
  const roles = (method, route) => [...findRoutePolicy(GARAGE_ROUTE_POLICIES, method, route).roles];
  const ALL = ['OPERATOR', 'FLEET_MANAGER', 'ADMIN'];
  const expected = [
    ['PATCH', 'people/x', ALL, null],
    ['PATCH', 'vehicles/x', ALL, null],
    ['PATCH', 'vehicles/x/costs', ['FLEET_MANAGER', 'ADMIN'], 'editarPreparacao'],
    ['POST', 'vehicles/x/regularize-linked', ['FLEET_MANAGER', 'ADMIN'], 'regularizarVinculado'],
    ['POST', 'vehicles/x/cancel-entry', ['ADMIN'], 'estornarEntrada'],
    ['POST', 'vehicles/x/cancel-sale', ['ADMIN'], 'cancelarVenda'],
    ['POST', 'vehicles/x/undo-crv', ['ADMIN'], 'desfazerConfirmacao'],
  ];
  for (const [method, route, allowed, ui] of expected) {
    assert.deepEqual(roles(method, route), allowed, `${method} ${route}`);
    assert.equal(findRoutePolicy(GARAGE_ROUTE_POLICIES, method, route).write, true);
    if (ui) assert.deepEqual([...GARAGE_UI_ROLES[ui]], allowed, ui);
  }
});

test('H3: o texto da P4 e o literal do adendo e a tela o mostra', () => {
  assert.equal(
    GARAGE_CANCEL_NOTICE,
    'Registro interno. No RENAVE real, o cancelamento depende de procedimento da SENATRAN e da integradora, não previsto na Res. CONTRAN 1.026/2026. A ATPV-e já assinada só se cancela nos casos do art. 29 da Res. 1.027/2026. NF-e: com o contador.',
  );
  assert.ok(fs.readFileSync('apps/web/src/components/renave/GarageStockActions.tsx', 'utf8').includes('{GARAGE_CANCEL_NOTICE}'));
});

test('H3: a situacao do Livro nao mostra identificador interno e usa o fuso da loja', () => {
  const at = { cancelsOperationId: null, cancelledAt: '2026-01-10T12:00:00Z' };
  assert.equal(bookSituation({ ...at, cancelledByName: 'Ana Souza' }), 'cancelada por Ana Souza em 10/01/2026, 09:00');
  assert.equal(bookSituation(at), 'cancelada por usuário da loja em 10/01/2026, 09:00');
  const target = { operationType: 'SAIDA_VENDA', occurredAt: '2026-01-09T12:00:00Z' };
  assert.equal(bookSituation({ cancelsOperationId: 'rop_1', cancelledAt: null, target }), 'cancela a venda de 09/01/2026, 09:00');
});
