import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PRIMARY_HINT,
  buildPoolSslOption,
  listOrderedMigrations,
  runMigrationsPlan,
} from '../../scripts/run-migrations.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../../database/migrations');

const UP_FILE = '011_frotas_painel_fiscal.sql';
const DOWN_FILE = '011_frotas_painel_fiscal.down.sql';
const upSql = fs.readFileSync(path.join(MIGRATIONS_DIR, UP_FILE), 'utf8');
const downSql = fs.readFileSync(path.join(MIGRATIONS_DIR, DOWN_FILE), 'utf8');

const norm = (s) => s.replace(/\s+/g, ' ');
const upN = norm(upSql);
const downN = norm(downSql);

const NEW_TABLES = [
  'renave_stock_price_history',
  'fiscal_documents',
  'fiscal_document_xml',
  'fiscal_rule_matrix',
  'garage_dashboard_settings',
];
const NEW_COLUMNS = [
  'stock_entry_at',
  'stock_entry_at_source',
  'ready_for_sale_at',
  'ready_for_sale_at_source',
  'sold_at',
  'sold_at_source',
  'listed_price_cents',
  'aptitude_source',
  'aptitude_declared_by',
  'aptitude_declared_at',
];

function tableBlock(sql, t) {
  const start = sql.indexOf(`CREATE TABLE IF NOT EXISTS frotas.${t} (`);
  assert.ok(start >= 0, `CREATE TABLE ausente: ${t}`);
  const end = sql.indexOf('\n);', start);
  assert.ok(end > start, `fim do CREATE TABLE ausente: ${t}`);
  return sql.slice(start, end);
}

function createRecordingPool({ roleName = 'webadmin', appliedVersions = [], selectError = null, failOn = null, rollbackFails = false } = {}) {
  const queries = [];
  const applied = new Map(
    appliedVersions.map((v) => [v, { version: v, filename: `${v}.sql`, checksum_sha256: 'x', applied_at: 'x' }]),
  );
  return {
    queries,
    async connect() {
      return {
        on() {},
        async query(sql, params = []) {
          const raw = sql.trim();
          assert.ok(raw.startsWith(PRIMARY_HINT), `consulta sem a dica de primario: ${raw.slice(0, 40)}`);
          const q = raw.slice(PRIMARY_HINT.length);
          queries.push({ q, params });
          if (q === 'ROLLBACK' && rollbackFails) throw new Error('rollback quebrou');
          if (failOn && q.includes(failOn)) throw new Error('erro-do-sql');
          if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') return { rows: [], rowCount: 0 };
          if (q.includes('SELECT current_user')) {
            return { rows: [{ role_name: roleName, db_name: 'renave' }], rowCount: 1 };
          }
          if (q.startsWith('SELECT') && q.includes('FROM public.schema_migrations')) {
            if (selectError) {
              const err = new Error('relation does not exist');
              err.code = selectError;
              throw err;
            }
            return { rows: [...applied.values()], rowCount: applied.size };
          }
          if (q.startsWith('INSERT INTO public.schema_migrations')) {
            applied.set(params[0], { version: params[0], filename: params[1], checksum_sha256: params[2] });
            return { rows: [], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
  };
}

test('Fase 23 (War Game v4 G2) — Migration 011 painel da garagem + documento fiscal', async (t) => {
  await t.test('T1: aditiva e sem controle de transacao', () => {
    assert.doesNotMatch(upSql, /\bDROP\b/i);
    assert.doesNotMatch(upSql, /\bRENAME\b/i);
    assert.doesNotMatch(upSql, /\bCASCADE\b/i);
    assert.doesNotMatch(upSql, /\bTRUNCATE\s+(TABLE\s+)?frotas\./i);
    assert.doesNotMatch(upSql, /\bDELETE\s+FROM\b/i);
    assert.doesNotMatch(upSql, /ALTER\s+COLUMN\s+\w+\s+(SET\s+DATA\s+)?TYPE/i);
    assert.doesNotMatch(upSql, /SET\s+DEFAULT/i);
    assert.doesNotMatch(upSql, /^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\s*;/im);
    assert.doesNotMatch(upSql, /\bCOMMIT\b/i);
    assert.doesNotMatch(upSql, /\b(BIG)?SERIAL\b|GENERATED\s+.*AS\s+IDENTITY|CREATE\s+SEQUENCE/i);
    assert.ok(upSql.includes('SET LOCAL lock_timeout'));
  });

  await t.test('T2: cada tabela nova tem RLS FORCE, politica, grants e FK composta', () => {
    const created = [...upSql.matchAll(/CREATE TABLE IF NOT EXISTS frotas\.(\w+)/g)].map((m) => m[1]);
    assert.deepEqual([...created].sort(), [...NEW_TABLES].sort());

    for (const tb of NEW_TABLES) {
      assert.ok(upN.includes(`ALTER TABLE frotas.${tb} ENABLE ROW LEVEL SECURITY;`), `ENABLE RLS: ${tb}`);
      assert.ok(upN.includes(`ALTER TABLE frotas.${tb} FORCE ROW LEVEL SECURITY;`), `FORCE RLS: ${tb}`);
      assert.ok(
        upN.includes(
          `CREATE POLICY p_tenant_isolation ON frotas.${tb} USING (empresa_id = frotas.app_empresa_id()) WITH CHECK (empresa_id = frotas.app_empresa_id())`,
        ),
        `politica: ${tb}`,
      );
      assert.ok(upN.includes(`REVOKE ALL ON frotas.${tb} FROM frotas_app;`), `REVOKE: ${tb}`);
      const grant =
        tb === 'renave_stock_price_history' || tb === 'fiscal_document_xml'
          ? 'SELECT, INSERT'
          : 'SELECT, INSERT, UPDATE';
      assert.ok(upN.includes(`GRANT ${grant} ON frotas.${tb} TO frotas_app;`), `GRANT: ${tb}`);
      assert.match(
        tableBlock(upSql, tb),
        /empresa_id\s+INTEGER\s+(NOT NULL|PRIMARY KEY)\s+REFERENCES frotas\.empresa\(id\)/,
      );
    }

    assert.ok(
      upN.includes('(empresa_id, stock_vehicle_id) REFERENCES frotas.renave_stock_vehicles (empresa_id, id)'),
    );
    assert.ok(
      upN.includes('(empresa_id, operation_id) REFERENCES frotas.renave_operations_queue (empresa_id, id)'),
    );
    assert.ok(
      upN.includes('(empresa_id, fiscal_document_id) REFERENCES frotas.fiscal_documents (empresa_id, id)'),
    );
    assert.ok(
      upN.includes('(empresa_id, previous_rule_id) REFERENCES frotas.fiscal_rule_matrix (empresa_id, id)'),
    );
    assert.doesNotMatch(
      tableBlock(upSql, 'garage_dashboard_settings').replace(/empresa_id\s+INTEGER\s+PRIMARY KEY REFERENCES frotas\.empresa\(id\)/, ''),
      /REFERENCES/,
    );
    assert.doesNotMatch(
      upSql,
      /REFERENCES frotas\.(renave_stock_vehicles|renave_operations_queue|fiscal_documents|fiscal_rule_matrix)\s*\(\s*id\s*\)/,
    );
    assert.doesNotMatch(upSql, /REFERENCES public\./);
  });

  await t.test('T3: UNIQUE aditivo ancora a FK composta da fila', () => {
    assert.ok(upN.includes('ADD CONSTRAINT uq_renave_ops_empresa_id UNIQUE (empresa_id, id)'));
    assert.ok(
      upSql.indexOf('ADD CONSTRAINT uq_renave_ops_empresa_id') < upSql.indexOf('CONSTRAINT fk_fd_operation'),
    );
  });

  await t.test('T4: documento fiscal com chave validada e campos do XML opcionais', () => {
    assert.ok(upN.includes("CHECK (access_key ~ '^[0-9A-Z]{44}$')"));
    assert.ok(upN.includes('UNIQUE (empresa_id, access_key)'));
    const block = tableBlock(upSql, 'fiscal_documents');
    const optional = [
      'status',
      'fiscal_operation_type',
      'stock_vehicle_id',
      'operation_id',
      'issuer_document',
      'issuer_name',
      'recipient_document',
      'recipient_name',
      'doc_series',
      'doc_number',
      'issued_at',
      'total_value_cents',
      'authorization_protocol',
    ];
    for (const col of optional) {
      const line = block.split('\n').find((l) => new RegExp(`^\\s+${col}\\s`).test(l));
      assert.ok(line, `coluna ausente: ${col}`);
      assert.doesNotMatch(line, /NOT NULL/, `${col} nao pode ser NOT NULL`);
      assert.doesNotMatch(line, /CHECK\s*\(.*IN\s*\(/, `${col} sem lista fixa`);
    }
    assert.ok(upN.includes('octet_length(xml_content) BETWEEN 1 AND 1048576'));
  });

  await t.test('T5: matriz fiscal sem seed, com exigencias de aprovacao e gatilho', () => {
    assert.doesNotMatch(
      upSql,
      /INSERT\s+INTO\s+frotas\.(fiscal_rule_matrix|garage_dashboard_settings|fiscal_document_xml|renave_stock_price_history)/i,
    );
    const start = upSql.indexOf('CONSTRAINT chk_frm_approved_requirements');
    const end = upSql.indexOf('CONSTRAINT chk_frm_revoked_requirements');
    const approved = upSql.slice(start, end);
    for (const word of ['accountant_name', 'accountant_registration', 'approved_by_user_id', 'approved_at', 'valid_from']) {
      assert.ok(approved.includes(word), `aprovacao exige ${word}`);
    }
    assert.ok(upN.includes("uq_frm_one_open_approved ON frotas.fiscal_rule_matrix"));
    assert.ok(upN.includes("WHERE status = 'APROVADA' AND valid_to IS NULL"));
    assert.ok(upSql.includes('BEFORE INSERT OR UPDATE OR DELETE ON frotas.fiscal_rule_matrix'));
    assert.ok(upSql.includes('nasce como RASCUNHO'));
  });

  await t.test('T6: parametros do painel sem valor padrao (D-28)', () => {
    const block = tableBlock(upSql, 'garage_dashboard_settings');
    assert.match(block, /stock_entry_milestone\s+VARCHAR\(24\),/);
    assert.match(block, /aging_band_limits_days\s+INTEGER\[\],/);
    assert.doesNotMatch(block, /(stock_entry_milestone|aging_band_limits_days)[^,\n]*DEFAULT/);
  });

  await t.test('T7: preenchimento por empresa com trava de contagem e sem inventar dado', () => {
    assert.ok(upSql.includes("set_config('app.empresa_id', v_emp::text, true)"));
    assert.ok(upSql.includes("set_config('app.empresa_id', '', true)"));
    assert.ok(upSql.includes('trava de contagem (antes)'));
    assert.ok(upSql.includes('trava de contagem (depois)'));
    assert.ok(upSql.includes('trava de contagem (total)'));
    assert.ok(upSql.includes('repetida(s)'));

    for (const m of upSql.matchAll(/ALTER TABLE (frotas\.\w+) NO FORCE ROW LEVEL SECURITY/g)) {
      const after = upSql.indexOf(`ALTER TABLE ${m[1]} FORCE ROW LEVEL SECURITY`, m.index);
      assert.ok(after > m.index, `FORCE nao restaurado: ${m[1]}`);
    }

    const insStart = upSql.indexOf('INSERT INTO frotas.fiscal_documents');
    const insEnd = upSql.indexOf('ON CONFLICT', insStart);
    assert.ok(insStart > 0 && insEnd > insStart);
    assert.doesNotMatch(
      upSql.slice(insStart, insEnd),
      /\b(total_value_cents|issuer_document|issuer_name|recipient_document|recipient_name|issued_at|doc_series|doc_number|authorization_protocol|status|fiscal_operation_type)\b/,
    );

    assert.doesNotMatch(upSql, /operation_value_cents/);
    assert.ok(upSql.includes("stock_entry_at_source = 'DERIVADA'"));
    assert.ok(upSql.includes("sold_at_source = 'DERIVADA'"));
    assert.doesNotMatch(upSql, /ready_for_sale_at\s*=|listed_price_cents\s*=/);

    const loopStart = upSql.indexOf('FOREACH v_emp');
    const loopEnd = upSql.indexOf('END LOOP', loopStart);
    assert.ok(loopStart > 0 && loopEnd > loopStart);
    const loop = upSql.slice(loopStart, loopEnd);
    const reads = loop.match(/(FROM|UPDATE|JOIN)\s+frotas\.(renave_stock_vehicles|renave_operations_queue|fiscal_documents)\b/g) ?? [];
    const filters = loop.match(/\.empresa_id = v_emp\b/g) ?? [];
    assert.ok(reads.length <= filters.length, `consultas sem filtro de empresa: ${reads.length} > ${filters.length}`);
    // cada consulta individualmente: o trecho de cada FROM/UPDATE/JOIN ate o ';' ou proximo UNION ALL precisa conter o filtro
    const stmts = loop.split(/;|UNION ALL/);
    let checked = 0;
    for (const st of stmts) {
      const n = (st.match(/(FROM|UPDATE|JOIN)\s+frotas\.(renave_stock_vehicles|renave_operations_queue|fiscal_documents)\b/g) ?? []).length;
      if (n === 0) continue;
      checked += n;
      const f = (st.match(/\.empresa_id = v_emp\b/g) ?? []).length;
      assert.ok(f >= n, `consulta sem filtro empresa_id = v_emp: ${st.replace(/\s+/g, ' ').slice(0, 160)}`);
    }
    assert.equal(checked, reads.length);
  });

  await t.test('T8: reversao so remove o que a 011 criou e protege dado real', () => {
    assert.ok(downSql.includes('M011 DOWN abortado'));
    const loopStart = downN.indexOf('FOREACH v_t IN ARRAY');
    assert.ok(loopStart >= 0);
    const loopNoForce = downN.indexOf('NO FORCE ROW LEVEL SECURITY', loopStart);
    const loopCount = downN.indexOf('SELECT count(*) FROM frotas.%I', loopStart);
    assert.ok(loopNoForce > 0 && loopNoForce < loopCount, 'NO FORCE antes da contagem (laco)');
    for (const tb of NEW_TABLES.filter((x) => x !== 'fiscal_documents')) {
      assert.ok(downN.includes(`'${tb}'`), `tabela ${tb} no laco de guarda`);
    }
    const docNoForce = downN.indexOf('ALTER TABLE frotas.fiscal_documents NO FORCE ROW LEVEL SECURITY');
    const docCount = downN.indexOf('SELECT count(*) FROM frotas.fiscal_documents');
    assert.ok(docNoForce > 0 && docNoForce < docCount, 'NO FORCE antes da contagem (fiscal_documents)');

    const dropped = [...downSql.matchAll(/DROP TABLE IF EXISTS frotas\.(\w+)/g)].map((m) => m[1]);
    assert.ok(dropped.length > 0 && dropped.every((d) => NEW_TABLES.includes(d)));
    const cols = [...downSql.matchAll(/DROP COLUMN IF EXISTS (\w+)/g)].map((m) => m[1]);
    assert.deepEqual([...cols].sort(), [...NEW_COLUMNS].sort());
    assert.ok(downSql.includes('DROP CONSTRAINT IF EXISTS uq_renave_ops_empresa_id'));
    assert.doesNotMatch(downSql, /CASCADE/i);
    assert.doesNotMatch(
      downSql,
      /DROP COLUMN IF EXISTS\s+(nfe_entry_key|nfe_exit_key|nfe_entry_number|aptitude_status|sale_value_cents)\b/,
    );
    assert.ok(downN.includes('ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY'));
  });

  await t.test('T10: nenhum CHECK de origem/aptidao aceita NULL em silencio', () => {
    const block = upSql.slice(upSql.indexOf('DO $m011_a$'), upSql.indexOf('COMMENT ON COLUMN'));
    for (const m of block.matchAll(/(\w+_source)\s+IN\s*\(/g)) {
      assert.match(
        block.slice(Math.max(0, m.index - 80), m.index + m[0].length),
        new RegExp(`${m[1]} IS NOT NULL AND ${m[1]} IN \\(`),
        `CHECK de ${m[1]} sem IS NOT NULL`,
      );
    }
    for (const x of ['stock_entry_at', 'ready_for_sale_at', 'sold_at']) {
      assert.ok(upN.includes(`${x} IS NOT NULL AND ${x}_source IS NOT NULL AND ${x}_source IN`), `${x}`);
      assert.ok(downN.includes(`${x} IS NOT NULL AND ${x}_source IS DISTINCT FROM 'DERIVADA'`), `down ${x}`);
    }
    for (const c of ['aptitude_source', 'aptitude_declared_by']) {
      assert.ok(upN.includes(`${c} IS NOT NULL AND btrim(${c}) <> ''`), c);
    }
    assert.ok(upN.includes('aptitude_declared_at IS NOT NULL)'));
  });

  await t.test('T11: identidade do documento fiscal travada contra UPDATE', () => {
    const fn = upSql.slice(
      upSql.indexOf('CREATE OR REPLACE FUNCTION frotas.fn_fiscal_documents_identity_guard'),
      upSql.indexOf('CREATE OR REPLACE TRIGGER trg_fiscal_documents_identity_guard'),
    );
    for (const c of ['access_key', 'key_uf_code', 'key_year_month', 'key_issuer_document', 'key_model', 'key_series', 'key_number', 'origin', 'direction', 'created_by', 'created_at']) {
      assert.ok(fn.includes(`NEW.${c} IS DISTINCT FROM OLD.${c}`), `identidade: ${c}`);
    }
    assert.ok(upN.includes('BEFORE UPDATE ON frotas.fiscal_documents FOR EACH ROW EXECUTE FUNCTION frotas.fn_fiscal_documents_identity_guard()'));
    assert.ok(downSql.includes('fn_fiscal_documents_identity_guard'));
  });

  await t.test('T12: vigencia futura, pre-checagem, tipo inesperado, comentario de precedencia', () => {
    assert.ok(upN.includes("NEW.status = 'APROVADA' AND NEW.valid_to IS NOT NULL AND NEW.valid_to < (now() AT TIME ZONE 'America/Sao_Paulo')::date"));
    assert.ok(upSql.includes('M011 abortada'));
    assert.ok(upSql.indexOf('M011 abortada') < upSql.indexOf('ALTER TABLE frotas.renave_stock_vehicles'));
    for (const tb of NEW_TABLES) assert.ok(upSql.includes(`'${tb}'`), `pre-checagem: ${tb}`);
    assert.ok(upSql.includes('to_regclass'));
    assert.ok(upSql.includes('tipo inesperado'));
    assert.ok(upSql.includes('repetida(s)'));
    assert.doesNotMatch(upSql, /Precedencia registrada/);
    assert.ok(upSql.includes('Precedencia proposta: INFORMADA > NOTA_FISCAL > DERIVADA (pendente de confirmacao da direcao, ledger v4 Q1)'));
    assert.ok(upSql.includes('RAISE NOTICE'));
    assert.ok(upSql.includes('GET DIAGNOSTICS'));
  });

  await t.test('T9: executor de migrations (status so le, expect-pending, rehearse, SSL)', async () => {
    const list = listOrderedMigrations(MIGRATIONS_DIR);
    const last = list.find((m) => m.version === '011');
    assert.ok(last, 'migration 011 presente na lista ordenada');
    assert.equal(last.downFile, DOWN_FILE);
    assert.ok(list.indexOf(last) >= 0 && list.every((m, i) => i === 0 || list[i - 1].version <= m.version), 'ordem crescente');

    const writeRe = /^(CREATE|ALTER|DO|INSERT|DELETE|UPDATE|BEGIN)/i;
    for (const mode of ['status', 'dry-run']) {
      const pool = createRecordingPool();
      await runMigrationsPlan({ pool, migrationsDir: MIGRATIONS_DIR, mode });
      assert.equal(pool.queries.filter((x) => writeRe.test(x.q)).length, 0, `${mode} nao pode escrever`);
    }

    const noTable = createRecordingPool({ selectError: '42P01' });
    const st = await runMigrationsPlan({ pool: noTable, migrationsDir: MIGRATIONS_DIR, mode: 'status' });
    assert.deepEqual(st.applied, []);

    const fresh = createRecordingPool();
    await assert.rejects(
      () =>
        runMigrationsPlan({
          pool: fresh,
          migrationsDir: MIGRATIONS_DIR,
          mode: 'up',
          confirmApply: true,
          expectPending: ['011'],
        }),
      /Pendentes divergentes/,
    );
    assert.equal(fresh.queries.filter((x) => x.q === 'BEGIN').length, 0);

    const olderVersions = list.filter((m) => m.version !== '011').map((m) => m.version);
    const upPool = createRecordingPool({ appliedVersions: olderVersions });
    const upOut = await runMigrationsPlan({
      pool: upPool,
      migrationsDir: MIGRATIONS_DIR,
      mode: 'up',
      confirmApply: true,
      expectPending: ['011'],
    });
    assert.deepEqual(upOut.executed, [UP_FILE]);
    const ins = upPool.queries.filter((x) => x.q.startsWith('INSERT INTO public.schema_migrations'));
    assert.equal(ins.length, 1);
    assert.equal(ins[0].params[0], '011');
    assert.equal(ins[0].params[1], UP_FILE);
    assert.match(ins[0].params[2], /^[0-9a-f]{64}$/);

    const rhPool = createRecordingPool({ appliedVersions: olderVersions });
    const rhOut = await runMigrationsPlan({
      pool: rhPool,
      migrationsDir: MIGRATIONS_DIR,
      mode: 'rehearse',
      confirmApply: true,
      expectPending: ['011'],
    });
    assert.equal(rhOut.committed, false);
    assert.equal(rhOut.rehearsed, UP_FILE);
    const qs = rhPool.queries.map((x) => x.q);
    const iBegin = qs.indexOf('BEGIN');
    const iSql = qs.findIndex((q) => q.includes('PARTE H'));
    const iRoll = qs.indexOf('ROLLBACK');
    assert.ok(iBegin >= 0 && iSql > iBegin && iRoll > iSql, 'BEGIN, SQL e ROLLBACK em ordem');
    assert.ok(!qs.includes('COMMIT'));
    assert.equal(qs.filter((q) => q.startsWith('INSERT INTO public.schema_migrations')).length, 0);

    // SQL com erro: o ROLLBACK ainda sai e o erro original sobe (mesmo se o ROLLBACK falhar)
    for (const rollbackFails of [false, true]) {
      const errPool = createRecordingPool({ appliedVersions: olderVersions, failOn: 'PARTE H', rollbackFails });
      await assert.rejects(
        () =>
          runMigrationsPlan({
            pool: errPool,
            migrationsDir: MIGRATIONS_DIR,
            mode: 'rehearse',
            confirmApply: true,
            expectPending: ['011'],
          }),
        /erro-do-sql/,
      );
      assert.ok(errPool.queries.some((x) => x.q === 'ROLLBACK'), 'ROLLBACK enviado apos erro');
      assert.ok(!errPool.queries.some((x) => x.q === 'COMMIT'));
    }
    const upErr = createRecordingPool({ appliedVersions: olderVersions, failOn: 'PARTE H', rollbackFails: true });
    await assert.rejects(
      () =>
        runMigrationsPlan({
          pool: upErr,
          migrationsDir: MIGRATIONS_DIR,
          mode: 'up',
          confirmApply: true,
          expectPending: ['011'],
        }),
      /erro-do-sql/,
    );

    assert.equal(buildPoolSslOption({}), false);
    assert.deepEqual(buildPoolSslOption({ DB_SSL: 'true' }), { rejectUnauthorized: false });

    await assert.rejects(
      () =>
        runMigrationsPlan({
          pool: createRecordingPool({ roleName: 'frotas_app' }),
          migrationsDir: MIGRATIONS_DIR,
          mode: 'status',
        }),
      /frotas_app nao pode executar migrations/i,
    );
  });
});
