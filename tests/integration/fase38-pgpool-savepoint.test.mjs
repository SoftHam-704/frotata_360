import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { rollbackToSavepointInTenant } from '../../apps/api/src/infra/tenant-schema.ts';

// O banco da SaveInCloud fica atras de um Pgpool-II com balanceamento de leitura. Depois de um
// ROLLBACK TO SAVEPOINT, os SELECTs voltam a ir ao standby, onde app.empresa_id nao existe: o RLS
// devolve zero linhas sem erro (verificado no banco real em 2026-12-10). Toda volta de savepoint
// precisa refazer o set_config, e so a funcao rollbackToSavepointInTenant pode fazer a volta.

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(p);
  }
  return out;
}

test('Fase 38 (Pgpool): nenhum ROLLBACK TO SAVEPOINT no app fora de rollbackToSavepointInTenant', () => {
  const offenders = [];
  for (const file of sourceFiles('apps/api/src')) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/ROLLBACK TO SAVEPOINT/i.test(line) && !/^\s*(\/\/|\*)/.test(line)) {
        const insideHelper = file.endsWith(path.join('infra', 'tenant-schema.ts'));
        if (!insideHelper) offenders.push(`${file}:${i + 1}`);
      }
    });
  }
  assert.deepEqual(offenders, [], `use rollbackToSavepointInTenant: ${offenders.join(', ')}`);
});

test('Fase 38 (Pgpool): a volta de savepoint refaz o set_config da empresa logo em seguida', async () => {
  const log = [];
  const client = { async query(sql, params) { log.push({ sql, params }); return { rows: [], rowCount: 0 }; } };
  await rollbackToSavepointInTenant(client, 'opt_counts', 135);
  assert.equal(log.length, 2);
  assert.equal(log[0].sql, 'ROLLBACK TO SAVEPOINT opt_counts');
  assert.match(log[1].sql, /set_config\('app\.empresa_id', \$1, true\)/);
  assert.deepEqual(log[1].params, ['135']);
});

test('Fase 38 (Pgpool): nome de savepoint e empresa invalidos sao recusados antes de ir ao banco', async () => {
  const log = [];
  const client = { async query(sql) { log.push(sql); return { rows: [] }; } };
  await assert.rejects(() => rollbackToSavepointInTenant(client, 'x; DROP TABLE y', 135), /savepoint invalido/i);
  await assert.rejects(() => rollbackToSavepointInTenant(client, 'opt_counts', 0));
  assert.deepEqual(log, []);
});

test('Fase 38 (Pgpool): os dois pontos que usam savepoint no app passam pela funcao', () => {
  const profile = readFileSync('apps/api/src/infra/company-profile-service.ts', 'utf8');
  const adapter = readFileSync('apps/api/src/infra/fiscal-garage-adapter.ts', 'utf8');
  assert.ok(profile.includes("rollbackToSavepointInTenant(client, 'opt_counts', empresaId)"));
  assert.ok(adapter.includes("rollbackToSavepointInTenant(client, 'fiscal_declared_doc', empresaId)"));
});

// Leitura sempre no primario (mesma decisao do RepGo/Smallrep): a dica do Pgpool vai na frente de TODA consulta.
import { withPrimaryHint, pinPoolToPrimary, PGPOOL_PRIMARY_HINT } from '../../apps/api/src/infra/tenant-schema.ts';

test('Fase 38 (Pgpool): a dica do primario vai na frente do texto e nao duplica', () => {
  assert.equal(PGPOOL_PRIMARY_HINT, '/*NO LOAD BALANCE*/ ');
  assert.equal(withPrimaryHint('select 1'), '/*NO LOAD BALANCE*/ select 1');
  assert.equal(withPrimaryHint(withPrimaryHint('select 1')), '/*NO LOAD BALANCE*/ select 1');
});

test('Fase 38 (Pgpool): o pool embrulhado poe a dica no pool.query e no client.query (texto e objeto)', async () => {
  const seen = [];
  const rawClient = { async query(...a) { seen.push(a); return { rows: [] }; }, release() { seen.push(['release']); } };
  const rawPool = { async query(...a) { seen.push(a); return { rows: [] }; }, async connect() { return rawClient; }, async end() {} };
  const pool = pinPoolToPrimary(rawPool);
  await pool.query('select $1', [1]);
  const c = await pool.connect();
  await c.query('BEGIN');
  await c.query({ text: 'select 2', values: [] });
  c.release();
  assert.deepEqual(seen[0], ['/*NO LOAD BALANCE*/ select $1', [1]]);
  assert.deepEqual(seen[1], ['/*NO LOAD BALANCE*/ BEGIN']);
  assert.deepEqual(seen[2], [{ text: '/*NO LOAD BALANCE*/ select 2', values: [] }]);
  assert.deepEqual(seen[3], ['release']);
  assert.equal(typeof pool.end, 'function');
});

test('Fase 38 (Pgpool): toda fabrica de pool do app passa pelo embrulho', () => {
  const src = readFileSync('apps/api/src/infra/tenant-schema.ts', 'utf8');
  const total = (src.match(/new pgModule\.Pool\(/g) ?? []).length;
  const wrapped = (src.match(/pinPoolToPrimary\(new pgModule\.Pool\(/g) ?? []).length;
  assert.ok(total >= 4);
  assert.equal(wrapped, total, 'todo new Pool do app precisa de pinPoolToPrimary');
});
