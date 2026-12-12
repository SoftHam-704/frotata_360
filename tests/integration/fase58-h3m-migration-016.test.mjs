import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRIMARY_HINT, listOrderedMigrations, runMigrationsPlan } from '../../scripts/run-migrations.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const MIGRATIONS_DIR = path.join(ROOT, 'database/migrations');

const VERSION = '016';
const UP_FILE = '016_frotas_fila_renave_so_inclusao_retrato.sql';
const DOWN_FILE = '016_frotas_fila_renave_so_inclusao_retrato.down.sql';
const upSql = fs.readFileSync(path.join(MIGRATIONS_DIR, UP_FILE), 'utf8');
const downSql = fs.readFileSync(path.join(MIGRATIONS_DIR, DOWN_FILE), 'utf8');

// Conferencias sobre o codigo, sem comentarios
const strip = (s) => s.replace(/--[^\n]*/g, '');
const norm = (s) => s.replace(/\s+/g, ' ');
const up = strip(upSql);
const down = strip(downSql);
const upN = norm(up);
const downN = norm(down);

const SNAPSHOTS = ['vehicle_vin_snapshot', 'vehicle_plate_snapshot', 'vehicle_brand_snapshot', 'vehicle_model_snapshot'];
const COLUMNS = ['cancels_operation_id', ...SNAPSHOTS];
const CONSTRAINTS = ['chk_renave_ops_cancel_ref', 'chk_renave_ops_cancel_not_self', 'fk_renave_ops_cancels'];
const TRANSACTION_RE = /^\s*(BEGIN\s*(;|TRANSACTION)|COMMIT\s*;|ROLLBACK\s*;|START\s+TRANSACTION)/im;
const TRUNCATE_RE = /\bTRUNCATE\s+(TABLE\s+)?frotas\./i;

// Trecho entre 'DO $rotulo$' e o fecho '$rotulo$;'
function doBlock(sql, label) {
  const start = sql.indexOf(`DO $${label}$`);
  assert.ok(start >= 0, `bloco ausente: ${label}`);
  const end = sql.indexOf(`$${label}$;`, start + label.length + 5);
  assert.ok(end > start, `fim do bloco ausente: ${label}`);
  return sql.slice(start, end + label.length + 3);
}

const autoteste = doBlock(up, 'm016_autoteste');
const autotesteN = norm(autoteste);

function assertForceRestored(sql) {
  const matches = [...sql.matchAll(/ALTER TABLE (frotas\.\w+) NO FORCE ROW LEVEL SECURITY/g)];
  assert.ok(matches.length >= 2);
  for (const m of matches) {
    const after = sql.indexOf(`ALTER TABLE ${m[1]} FORCE ROW LEVEL SECURITY`, m.index);
    assert.ok(after > m.index, `FORCE nao restaurado: ${m[1]}`);
  }
}

function createRecordingPool({ appliedVersions = [] } = {}) {
  const queries = [];
  const rows = appliedVersions.map((v) => ({ version: v, filename: `${v}.sql`, checksum_sha256: 'x', applied_at: 'x' }));
  return {
    queries,
    async connect() {
      return {
        on() {},
        async query(sql) {
          const raw = sql.trim();
          assert.ok(raw.startsWith(PRIMARY_HINT), `consulta sem a dica de primario: ${raw.slice(0, 40)}`);
          const q = raw.slice(PRIMARY_HINT.length);
          queries.push(q);
          if (q.includes('SELECT current_user')) return { rows: [{ role_name: 'webadmin', db_name: 'renave' }], rowCount: 1 };
          if (q.startsWith('SELECT') && q.includes('FROM public.schema_migrations')) return { rows, rowCount: rows.length };
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
  };
}

test('Fase 58 (War Game v6 H3-M) — Migration 016 fila so inclusao + referencia de cancelamento + retrato', async (t) => {
  await t.test('T1: fila so inclusao para o frotas_app', () => {
    assert.ok(upN.includes('REVOKE UPDATE, DELETE ON frotas.renave_operations_queue FROM frotas_app;'));
    assert.doesNotMatch(upN, /\bGRANT\b[^;]*\b(UPDATE|DELETE|ALL)\b[^;]*\bfrotas_app\b/i);
    const post = norm(doBlock(up, 'm016_post'));
    for (const p of ['UPDATE', 'DELETE', 'TRUNCATE', 'SELECT', 'INSERT']) {
      assert.ok(post.includes(`has_table_privilege('frotas_app', 'frotas.renave_operations_queue', '${p}')`), p);
    }
    assert.ok(post.includes("has_any_column_privilege('frotas_app', 'frotas.renave_operations_queue', 'UPDATE')"));
    assert.ok(post.includes("IF NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'SELECT') OR NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'INSERT')"));
  });

  await t.test('T2: cinco colunas TEXT sem IF NOT EXISTS; NOT NULL so no retrato', () => {
    const added = [...up.matchAll(/ADD COLUMN\s+(\w+)\s+(\w+)/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(added, COLUMNS.map((c) => [c, 'TEXT']));
    assert.doesNotMatch(up, /ADD COLUMN\s+IF NOT EXISTS/i);
    for (const c of SNAPSHOTS) assert.ok(upN.includes(`ALTER COLUMN ${c} SET NOT NULL`), c);
    assert.doesNotMatch(upN, /cancels_operation_id (TEXT )?(SET )?NOT NULL[,;]/);
    assert.equal([...up.matchAll(/SET NOT NULL/g)].length, SNAPSHOTS.length);
  });

  await t.test('T3: referencia de cancelamento', () => {
    assert.ok(upN.includes("ADD CONSTRAINT chk_renave_ops_cancel_ref CHECK ((operation_type = 'CANCELAMENTO') = (cancels_operation_id IS NOT NULL))"));
    assert.ok(upN.includes('ADD CONSTRAINT chk_renave_ops_cancel_not_self CHECK (cancels_operation_id IS NULL OR cancels_operation_id <> id)'));
    assert.ok(upN.includes('ADD CONSTRAINT fk_renave_ops_cancels FOREIGN KEY (empresa_id, cancels_operation_id) REFERENCES frotas.renave_operations_queue (empresa_id, id);'));
    assert.ok(upN.includes('CREATE UNIQUE INDEX uq_renave_ops_cancels ON frotas.renave_operations_queue (empresa_id, cancels_operation_id) WHERE cancels_operation_id IS NOT NULL;'));
  });

  await t.test('T4: gatilho BEFORE INSERT com retrato autoritativo', () => {
    assert.ok(upN.includes('CREATE TRIGGER trg_renave_ops_before_insert BEFORE INSERT ON frotas.renave_operations_queue FOR EACH ROW EXECUTE FUNCTION frotas.fn_renave_ops_before_insert();'));
    const start = up.indexOf('CREATE FUNCTION frotas.fn_renave_ops_before_insert()');
    const end = up.indexOf('$fn$;', start);
    assert.ok(start >= 0 && end > start);
    const fn = norm(up.slice(start, end));
    assert.ok(fn.includes('SET search_path = pg_catalog'));
    assert.doesNotMatch(fn, /SECURITY\s+DEFINER/i);
    assert.ok(fn.includes('WHERE v.empresa_id = NEW.empresa_id AND v.id = NEW.stock_vehicle_id;'));
    for (const c of SNAPSHOTS) assert.ok(fn.includes(`NEW.${c} := v_`), c);
    assert.doesNotMatch(fn, /NEW\.vehicle_\w+_snapshot\s+IS\s+NULL/i);
    assert.doesNotMatch(fn, /coalesce\s*\(\s*NEW\.vehicle/i);
    assert.ok(fn.includes('cancelamento nao se cancela'));
    assert.ok(fn.includes('mesmo veiculo'));
    // F6: o COMMENT avisa como restaurar a fila (no SQL bruto: o texto contem '--')
    const comment = upSql.slice(upSql.indexOf('COMMENT ON FUNCTION frotas.fn_renave_ops_before_insert()'), upSql.indexOf('CREATE TRIGGER'));
    assert.ok(comment.includes('--disable-triggers'));
    assert.ok(comment.includes('session_replication_role = replica'));
  });

  await t.test('T5: ordem das etapas', () => {
    const markers = [
      'DO $m016_pre$',
      'LOCK TABLE frotas.renave_stock_vehicles, frotas.renave_operations_queue IN ACCESS EXCLUSIVE MODE;',
      'DO $m016_pre_dados$',
      'REVOKE UPDATE, DELETE ON frotas.renave_operations_queue',
      'ADD COLUMN cancels_operation_id',
      'DO $m016_fill$',
      'ALTER TABLE frotas.renave_operations_queue ALTER COLUMN vehicle_vin_snapshot SET NOT NULL',
      'ADD CONSTRAINT chk_renave_ops_cancel_ref',
      'CREATE TRIGGER trg_renave_ops_before_insert',
      'DO $m016_autoteste$',
      'DO $m016_post$',
    ];
    let prev = -1;
    for (const m of markers) {
      assert.equal(upN.split(m).length, 2, `marcador deve aparecer uma vez: ${m}`);
      const i = upN.indexOf(m);
      assert.ok(i > prev, `fora de ordem: ${m}`);
      prev = i;
    }
  });

  await t.test('T6: NO FORCE sempre restaurado; preenchimento conferido', () => {
    assertForceRestored(up);
    assertForceRestored(down);
    const fill = norm(doBlock(up, 'm016_fill'));
    assert.ok(/UPDATE frotas\.renave_operations_queue o SET .*? FROM frotas\.renave_stock_vehicles v WHERE v\.empresa_id = o\.empresa_id AND v\.id = o\.stock_vehicle_id;/.test(fill));
    assert.ok(fill.includes('GET DIAGNOSTICS v_upd = ROW_COUNT;'));
    assert.ok(fill.includes('trava de contagem'));
    assert.ok(fill.includes('relrowsecurity AND relforcerowsecurity'));
    const post = norm(doBlock(up, 'm016_post'));
    assert.ok(post.includes('relrowsecurity AND relforcerowsecurity'));
    assert.ok(post.includes("p.policyname = 'p_tenant_isolation'"));
  });

  await t.test('T7: sem destruicao de dado e sem controle de transacao', () => {
    // o unico DELETE do arquivo e a tentativa que deve falhar, dentro do autoteste desfeito
    const code = up.replace(doBlock(up, 'm016_autoteste'), '');
    assert.doesNotMatch(code, /\bDELETE\s+FROM\b/i);
    assert.doesNotMatch(code, TRUNCATE_RE);
    assert.doesNotMatch(code, /\bDROP\b/i);
    assert.doesNotMatch(code, /\bCASCADE\b/i);
    const updates = [...code.matchAll(/\bUPDATE\s+frotas\.\w+[\s\S]*?;/gi)];
    assert.equal(updates.length, 1);
    const set = updates[0][0].slice(updates[0][0].search(/\bSET\b/), updates[0][0].search(/\bFROM\b/));
    assert.deepEqual([...set.matchAll(/(\w+)\s*=/g)].map((m) => m[1]), SNAPSHOTS);
    assert.doesNotMatch(up, TRANSACTION_RE);
    assert.ok(up.includes("SET LOCAL lock_timeout = '10s';"));
    assert.ok(up.includes("SET LOCAL statement_timeout = '5min';"));
  });

  await t.test('T8: pre-checagens abortam antes de alterar', () => {
    const pre = norm(doBlock(up, 'm016_pre') + doBlock(up, 'm016_pre_dados'));
    for (const re of [
      /M016 abortada: fila ou veiculos RENAVE ausentes/,
      /M016 abortada: papel frotas_app ausente/,
      /M016 abortada: ancora uq_renave_ops_empresa_id ausente/,
      /M016 abortada: FK fk_renave_op_vehicle ausente/,
      /M016 abortada: coluna da 016 ja existe na fila/,
      /M016 abortada: frotas\.fn_renave_ops_before_insert\(\) ja existe/,
      /M016 abortada: app\.empresa_id ja definido/,
      /IF v_n > 0 THEN RAISE EXCEPTION 'M016 abortada: % operacao\(oes\) CANCELAMENTO ja existem/,
    ]) assert.match(pre, re);
  });

  await t.test('T9: autoteste sob frotas_app, sempre desfeito', () => {
    assert.ok(autotesteN.includes("pg_has_role('frotas_app', 'SET')"));
    const iBegin = autotesteN.indexOf("BEGIN PERFORM set_config('app.empresa_id', v_emp::text, true); SET LOCAL ROLE frotas_app;");
    const iUndo = autotesteN.indexOf("EXCEPTION WHEN SQLSTATE 'M0160' THEN");
    assert.ok(iBegin >= 0 && iUndo > iBegin);
    assert.equal([...autoteste.matchAll(/WHEN insufficient_privilege/g)].length, 2);
    assert.match(autotesteN, /WHEN unique_violation THEN .*?'uq_renave_ops_cancels'/);
    assert.match(autotesteN, /WHEN check_violation THEN .*?'chk_renave_ops_cancel_ref'/);
    assert.ok(autotesteN.includes("'%nao se cancela%'"));
    assert.match(autotesteN, /WHEN foreign_key_violation THEN .*?'fk_renave_ops_cancels'/);
    assert.ok(autotesteN.includes('M016 autoteste OK'));
    assert.ok(autotesteN.includes('IF current_user <> v_me THEN'));
    assert.ok(autotesteN.includes("current_setting('app.empresa_id', true)"));

    // F1: sem veiculo, NOTICE; com veiculo e sem SET em frotas_app, aborta (nunca so avisa)
    const iVehicle = autotesteN.indexOf('SELECT v.empresa_id, v.id INTO v_emp, v_veh');
    const iNone = autotesteN.indexOf("IF v_emp IS NULL THEN RAISE NOTICE 'M016 AUTOTESTE NAO EXECUTADO: nenhum veiculo no banco (base nova).'; RETURN;");
    const iRole = autotesteN.indexOf("IF NOT pg_has_role('frotas_app', 'SET') THEN RAISE EXCEPTION 'M016 abortada: ha veiculos e o aplicador nao pode assumir frotas_app; o gatilho nao seria provado sob RLS. Nada foi alterado.'; END IF;");
    assert.ok(iVehicle >= 0 && iNone > iVehicle && iRole > iNone && iBegin > iRole);
    assert.equal([...autoteste.matchAll(/AUTOTESTE NAO EXECUTADO/g)].length, 1);

    // F4: caso (h), cancelamento de operacao de outro veiculo
    assert.ok(autotesteN.includes('WHERE v.empresa_id = v_emp AND v.id <> v_veh'));
    assert.ok(autotesteN.includes('IF v_veh2 IS NULL THEN RAISE NOTICE'));
    assert.match(autotesteN, /'rop_m016_teste_c7', v_emp, v_veh2, [^;]*'CANCELAMENTO'[^;]*'rop_m016_teste_base'\);/);
    assert.match(autotesteN, /'rop_m016_teste_c7'.*?WHEN check_violation THEN GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT; IF v_msg NOT LIKE '%mesmo veiculo%'/);
    assert.ok(autotesteN.indexOf("'rop_m016_teste_c7'") < autotesteN.indexOf("USING ERRCODE = 'M0160'"));
  });

  await t.test('T10: down devolve privilegio, remove so o da 016 e protege a historia', () => {
    assert.ok(downN.includes('GRANT UPDATE, DELETE ON frotas.renave_operations_queue TO frotas_app;'));
    assert.deepEqual([...down.matchAll(/DROP COLUMN IF EXISTS (\w+)/g)].map((m) => m[1]).sort(), [...COLUMNS].sort());
    assert.deepEqual([...down.matchAll(/DROP CONSTRAINT IF EXISTS (\w+)/g)].map((m) => m[1]).sort(), [...CONSTRAINTS].sort());
    assert.ok(downN.includes('DROP INDEX IF EXISTS frotas.uq_renave_ops_cancels;'));
    assert.ok(downN.includes('DROP TRIGGER IF EXISTS trg_renave_ops_before_insert ON frotas.renave_operations_queue;'));
    assert.ok(downN.includes('DROP FUNCTION IF EXISTS frotas.fn_renave_ops_before_insert();'));
    assert.ok(down.includes('cancelamento(s) gravado(s)'));
    assert.ok(down.includes('retrato diferente'));
    const guard = doBlock(down, 'm016_down_guard');
    const iNoForce = guard.lastIndexOf('NO FORCE ROW LEVEL SECURITY');
    const iCount = guard.indexOf('SELECT count(*)');
    const iForce = guard.indexOf(' FORCE ROW LEVEL SECURITY', guard.lastIndexOf('SELECT count(*)'));
    assert.ok(iNoForce >= 0 && iCount > iNoForce && iForce > iCount);
    assert.doesNotMatch(down, /\bCASCADE\b/i);
    assert.doesNotMatch(down, /\bDELETE\s+FROM\b/i);
    assert.doesNotMatch(down, TRUNCATE_RE);
    assert.doesNotMatch(down, TRANSACTION_RE);
    assert.ok(down.includes("SET LOCAL lock_timeout = '10s';"));
  });

  await t.test('T11: o app nao altera, nao apaga e nao trava a fila', () => {
    const files = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.ts$/.test(e.name)) files.push(p);
      }
    };
    walk(path.join(ROOT, 'apps/api/src'));
    for (const n of fs.readdirSync(path.join(ROOT, 'scripts'))) {
      if (n.endsWith('.mjs')) files.push(path.join(ROOT, 'scripts', n));
    }

    const offenders = [];
    let inserts = 0;
    for (const p of files) {
      const name = path.relative(ROOT, p);
      const src = fs.readFileSync(p, 'utf8');
      if (/(UPDATE|DELETE\s+FROM|TRUNCATE(\s+TABLE)?)\s+(frotas\.)?renave_operations_queue/i.test(src)) {
        offenders.push(`${name}: UPDATE/DELETE/TRUNCATE`);
      }
      // instrucao = o template literal em volta do FROM
      for (const m of src.matchAll(/FROM\s+(frotas\.)?renave_operations_queue/gi)) {
        const start = Math.max(0, src.lastIndexOf('`', m.index));
        const end = src.indexOf('`', m.index);
        const stmt = src.slice(start, end < 0 ? src.length : end);
        if (/FOR\s+(NO\s+KEY\s+)?UPDATE|FOR\s+(KEY\s+)?SHARE/i.test(stmt)) offenders.push(`${name}: trava de linha na fila`);
      }
      for (const m of src.matchAll(/INSERT INTO\s+(frotas\.)?renave_operations_queue[\s\S]*?`/g)) {
        inserts += 1;
        if (/DO UPDATE/i.test(m[0])) offenders.push(`${name}: ON CONFLICT DO UPDATE`);
      }
    }
    assert.ok(inserts >= 3, `INSERTs encontrados: ${inserts}`);
    assert.deepEqual(offenders, []);
  });

  await t.test('T12: executor de migrations (lista, ensaio e --expect-pending)', async () => {
    const list = listOrderedMigrations(MIGRATIONS_DIR);
    const m016 = list.find((m) => m.version === VERSION);
    assert.ok(m016, 'migration 016 presente na lista ordenada');
    assert.equal(m016.filename, UP_FILE);
    assert.equal(m016.downFile, DOWN_FILE);

    const appliedVersions = list.filter((m) => m.version !== VERSION).map((m) => m.version);
    const rehearse = (pool, expectPending) =>
      runMigrationsPlan({ pool, migrationsDir: MIGRATIONS_DIR, mode: 'rehearse', confirmApply: true, expectPending });

    // o executor completa com zeros: '1' vira '001'
    await assert.rejects(
      () => rehearse(createRecordingPool({ appliedVersions }), ['1']),
      /Pendentes divergentes: esperado \[001\]/,
    );

    const pool = createRecordingPool({ appliedVersions });
    const out = await rehearse(pool, ['016']);
    assert.equal(out.rehearsed, UP_FILE);
    assert.equal(out.committed, false);
    const iBegin = pool.queries.indexOf('BEGIN');
    const iSql = pool.queries.findIndex((q) => q.includes('m016_fill'));
    const iRoll = pool.queries.indexOf('ROLLBACK');
    assert.ok(iBegin >= 0 && iSql > iBegin && iRoll > iSql, 'BEGIN, SQL e ROLLBACK em ordem');
    assert.ok(!pool.queries.includes('COMMIT'));
    assert.equal(pool.queries.filter((q) => q.startsWith('INSERT INTO public.schema_migrations')).length, 0);
  });
});
