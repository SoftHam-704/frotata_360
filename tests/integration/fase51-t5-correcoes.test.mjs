/**
 * Fase T5 (war game v5) - correcoes da auditoria T5. Cada teste abaixo FALHARIA antes da correcao correspondente.
 * Pool falso: nenhuma conexao real. Ao contrario de "devolver qualquer coisa", o pool VERIFICA o SQL/os parametros
 * relevantes (ex.: a consulta de atribuicao so devolve a linha se o SQL realmente filtra pela data da infracao).
 * Achados: A1..A5 (altos), M1..M6 (medios), B1/B3..B8 (baixos) e migration 015 (D-61).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import {
  FineFlowBlockedError,
  assignmentAtInfractionDate,
  cancelFinePg,
  confirmDriverNominationPg,
  createDriverPg,
  createFinePg,
  dispatchZeroAppLinkPg,
  getControlTowerOverviewPg,
  listDriversPg,
  listFinesPg,
  maskCnh,
  maskPhone,
  updateDriverPg,
  updateFinePg,
  updateVehiclePg,
} from '../../apps/api/src/infra/control-tower-pg.ts';
import { effectiveSneEligible } from '../../apps/api/src/infra/control-tower-domain.ts';
import { simulateSerproWebhookPg } from '../../apps/api/src/infra/certificate-vault.ts';
import { settleFinePg } from '../../apps/api/src/infra/fleet-operations-pg.ts';
import { PublicZeroAppError, decidePublicNominationPg } from '../../apps/api/src/infra/public-zero-app-pg.ts';
import { runAlertSweepForTenantPg } from '../../apps/api/src/infra/alert-engine-pg.ts';
import { hasFineContractV2, STALE_APP_VERSION_MESSAGE } from '../../apps/api/src/server.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const NOW = Date.parse('2026-12-11T15:00:00Z');
const HOUR = 3_600_000;
const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// Pool falso que VERIFICA: a consulta de atribuicoes so se comporta como "na data da infracao" se o SQL disser isso
// ---------------------------------------------------------------------------
function createPool(tables = {}, { failOn } = {}) {
  const log = [];
  const writes = [];
  const rowsFor = (q, params) => {
    if (q.includes('FROM frotas.vehicle_driver_assignments')) {
      const all = tables.assignments ?? [];
      if (q.includes('started_at <= $2')) {
        // SQL "vigente na data": started_at <= data AND (ended_at IS NULL OR ended_at > data), do veiculo $1
        assert.match(q, /\(ended_at IS NULL OR ended_at > \$2::timestamptz\)/, 'a consulta precisa do corte ended_at > data');
        const at = Date.parse(params[1]);
        return all
          .filter((a) => a.vehicle_id === params[0] && Date.parse(a.started_at) <= at && (a.ended_at == null || Date.parse(a.ended_at) > at))
          .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
          .slice(0, 1);
      }
      if (/WHERE ended_at IS NULL|ended_at IS NULL\s+ORDER/.test(q) && !q.includes('OR ended_at')) {
        // SQL "so a atribuicao de hoje" (o comportamento antigo)
        return all.filter((a) => a.ended_at == null);
      }
      return all;
    }
    if (q.includes('FROM frotas.empresa')) return tables.empresa ?? [{ id: 135, cnpj: '55360360000196', razao_social: 'Empresa Teste Ltda' }];
    if (q.includes('FROM frotas.vehicles WHERE plate')) return (tables.vehicles ?? []).slice(0, 1);
    if (q.includes('FROM frotas.vehicles')) return tables.vehicles ?? [];
    if (q.includes('FROM frotas.drivers WHERE id')) return tables.driverById ?? tables.drivers ?? [];
    if (q.includes('FROM frotas.drivers')) return tables.drivers ?? [];
    if (q.includes('FROM frotas.traffic_fines WHERE id')) return tables.fineById ?? [];
    if (q.includes('FROM frotas.traffic_fines')) return tables.fines ?? [];
    if (q.includes('FROM frotas.driver_nomination_terms t')) return tables.publicTerm ?? [];
    if (q.includes('FROM frotas.driver_nomination_terms')) return tables.terms ?? [];
    if (q.includes('FROM frotas.audited_savings')) return tables.savings ?? [];
    if (q.includes('FROM frotas.certificates_a1')) return tables.certs ?? [];
    if (q.includes('count(*)::int AS total FROM frotas.audit_events')) return [{ total: 0 }];
    if (q.includes('SELECT event_hash FROM frotas.audit_events')) return [];
    if (q.includes('FROM frotas.wpp_canal')) return [];
    return [];
  };
  const client = {
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      log.push({ q, params });
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(q)) return { rows: [], rowCount: 0 };
      if (/^(INSERT|UPDATE|DELETE)/i.test(q)) {
        if (failOn && failOn.test(q)) throw new Error('falha simulada no banco');
        writes.push({ q, params });
        return { rows: [{ id: 'x' }], rowCount: 1 };
      }
      return { rows: rowsFor(q, params), rowCount: 1 };
    },
    release() {},
  };
  return {
    pool: { async connect() { return client; }, async query(s, p) { return client.query(s, p); } },
    log,
    writes,
    insertOf: (table) => writes.find((w) => w.q.startsWith(`INSERT INTO frotas.${table}`)),
    updateOf: (table) => writes.find((w) => w.q.startsWith(`UPDATE frotas.${table}`)),
    wormActions: () => writes.filter((w) => w.q.startsWith('INSERT INTO frotas.audit_events')).map((w) => w.params[2]),
  };
}

const VEH = { id: 'veh_1', plate: 'ABC1D23', renavam: '01234567890', uf: 'SP', model_name: 'Volvo', crlv_expires_at: iso(NOW + 100 * DAY), crlv_expires_at_source: 'INFORMADO', has_active_gravame: false, status: 'ACTIVE', legal_entity_id: 'le_1', created_at: iso(NOW - 400 * DAY) };
const mkDriver = (id, name, over = {}) => ({ id, name, cpf: '12345674821', cnh_number: '04829103847', cnh_category: 'AE', cnh_expires_at: iso(NOW + 400 * DAY), phone_whatsapp: '67999998885', status: 'ACTIVE', created_at: iso(NOW - 300 * DAY), ...over });
// drv_old dirigiu o veiculo ate 01/12; drv_new passou a dirigir em 01/12 (atribuicao de HOJE)
const ASSIGNMENTS = [
  { vehicle_id: 'veh_1', driver_id: 'drv_new', source: 'LOCAL', started_at: '2026-12-01T00:00:00.000Z', ended_at: null },
  { vehicle_id: 'veh_1', driver_id: 'drv_old', source: 'LOCAL', started_at: '2026-11-01T00:00:00.000Z', ended_at: '2026-12-01T00:00:00.000Z' },
];
const FINE_BASE = {
  plate: 'ABC1D23', aitNumber: 'AIT-1', issuingAgency: 'PRF', description: 'Excesso', originalAmountCents: 10000,
  infractionDateIso: '2026-11-15T12:00:00.000Z', admiteIndicacao: true,
};
const fineRow = (over = {}) => ({
  id: 'fin_1', vehicle_id: 'veh_1', plate: 'ABC1D23', ait_number: 'AIT-1', issuing_agency: 'PRF', infraction_code: null,
  description: 'Excesso', infraction_date: '2026-11-15T12:00:00.000Z', sne_deadline: null, sne_deadline_source: null,
  driver_id_deadline: iso(NOW + 10 * DAY), driver_id_deadline_source: 'INFORMADO', notification_date: null,
  original_amount_cents: 10000, sne_eligible: null, sne_eligible_source: null, admite_indicacao: true, driver_id_pending: true,
  nominated_driver_id: null, status: 'OPEN', created_at: iso(NOW - 20 * DAY), ...over,
});

// ===========================================================================
// A1 - condutor pela data da infracao (R-112)
// ===========================================================================
test('T5 A1: criar multa sugere o condutor da atribuicao vigente NA DATA DA INFRACAO (nao a de hoje); sem atribuicao = sem condutor', async () => {
  const mk = () => createPool({ vehicles: [VEH], assignments: ASSIGNMENTS });
  const a = mk();
  const out = await createFinePg(a.pool, 135, 'usr', { ...FINE_BASE, infractionDateIso: '2026-11-15T12:00:00.000Z' });
  assert.equal(out.nominatedDriverId, 'drv_old', 'em 15/11 quem dirigia era drv_old, nao o motorista atual');
  const sql = a.log.find((l) => l.q.includes('FROM frotas.vehicle_driver_assignments'));
  assert.deepEqual(sql.params, ['veh_1', '2026-11-15T12:00:00.000Z'], 'a data da infracao vai como parametro da consulta');

  const b = mk();
  const outB = await createFinePg(b.pool, 135, 'usr', { ...FINE_BASE, infractionDateIso: '2026-10-15T12:00:00.000Z' });
  assert.equal(outB.nominatedDriverId, null, 'antes de qualquer atribuicao = sem condutor');

  const c = mk();
  const outC = await createFinePg(c.pool, 135, 'usr', { ...FINE_BASE, infractionDateIso: '2026-12-05T12:00:00.000Z' });
  assert.equal(outC.nominatedDriverId, 'drv_new');
  // condutor escolhido pelo gestor sempre prevalece sobre a sugestao
  const d = mk();
  const outD = await createFinePg(d.pool, 135, 'usr', { ...FINE_BASE, driverId: 'drv_escolhido' });
  assert.equal(outD.nominatedDriverId, 'drv_escolhido');
  assert.equal(d.log.some((l) => l.q.includes('vehicle_driver_assignments')), false, 'condutor escolhido nao consulta a escala');
});

test('T5 A1: assignmentAtInfractionDate respeita started_at <= data e ended_at > data (borda inclusiva so no inicio)', () => {
  const rows = ASSIGNMENTS;
  assert.equal(assignmentAtInfractionDate(rows, 'veh_1', '2026-11-30T23:59:59Z')?.driver_id, 'drv_old');
  assert.equal(assignmentAtInfractionDate(rows, 'veh_1', '2026-12-01T00:00:00Z')?.driver_id, 'drv_new', 'ended_at = data NAO vale; started_at = data vale');
  assert.equal(assignmentAtInfractionDate(rows, 'veh_1', '2026-10-31T23:59:59Z'), undefined);
  assert.equal(assignmentAtInfractionDate(rows, 'veh_2', '2026-12-05T00:00:00Z'), undefined);
});

test('T5 A1: tela/ranking - sugestao pela data na lista; ranking por motorista usa o condutor GRAVADO, nunca a atribuicao de hoje', async () => {
  const fake = createPool({
    vehicles: [VEH],
    drivers: [mkDriver('drv_old', 'Motorista Antigo'), mkDriver('drv_new', 'Motorista Atual')],
    assignments: ASSIGNMENTS,
    fines: [
      fineRow({ id: 'f_sugerida', ait_number: 'A-1', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: null }),
      fineRow({ id: 'f_gravada', ait_number: 'A-2', infraction_date: '2026-12-05T12:00:00.000Z', nominated_driver_id: 'drv_new' }),
    ],
  });
  const list = await listFinesPg(fake.pool, 135, NOW);
  const sug = list.find((i) => i.id === 'f_sugerida');
  assert.equal(sug.driverId, 'drv_old', 'a tela mostra a sugestao da data da infracao');
  assert.equal(sug.driverIdRecorded, null);
  assert.equal(sug.suggestionSource, 'Escala Local');
  // a consulta de atribuicoes traz TAMBEM as encerradas (senao a data da infracao nao tem como ser respeitada)
  const q = fake.log.find((l) => l.q.includes('FROM frotas.vehicle_driver_assignments')).q;
  assert.equal(/WHERE ended_at IS NULL/.test(q), false);

  const ov = await getControlTowerOverviewPg(fake.pool, 135, { nowMs: NOW });
  const names = ov.driverRankings.map((r) => r.name).sort();
  assert.deepEqual(names, ['Motorista Atual', 'Sem condutor'], 'multa so sugerida NAO entra no ranking de ninguem; a gravada sim');
  assert.equal(ov.driverRankings.find((r) => r.name === 'Sem condutor').infractionsCount, 1);
  const rankPeriod = ov.periodReport.blocos.rankingMotoristas;
  assert.deepEqual(rankPeriod.itens.map((i) => i.driverId), ['drv_new']);
  assert.equal(rankPeriod.semCondutor.multas, 1);
});

test('T5 A1: dispatch-link NAO grava nominated_driver_id por conta propria nem busca a atribuicao de hoje', async () => {
  const fake = createPool({ vehicles: [VEH], assignments: ASSIGNMENTS, fineById: [fineRow({ nominated_driver_id: null })], driverById: [mkDriver('drv_new', 'Atual')] });
  await assert.rejects(
    () => dispatchZeroAppLinkPg(fake.pool, 135, 'usr', 'fin_1'),
    (e) => e instanceof FineFlowBlockedError && e.code === 'SEM_CONDUTOR',
  );
  assert.equal(fake.writes.some((w) => /nominated_driver_id/.test(w.q)), false, 'nenhuma gravacao de condutor');
  assert.equal(fake.log.some((l) => l.q.includes('vehicle_driver_assignments')), false, 'nao consulta a escala');

  const ok = createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_old' })], driverById: [mkDriver('drv_old', 'Antigo')] });
  const out = await dispatchZeroAppLinkPg(ok.pool, 135, 'usr', 'fin_1');
  assert.equal(out.driverId, 'drv_old');
  assert.equal(ok.writes.some((w) => /SET nominated_driver_id/.test(w.q)), false);
});

test('T5 A1: confirmar indicacao sem condutor gravado usa a atribuicao da DATA DA INFRACAO', async () => {
  const fake = createPool({
    assignments: ASSIGNMENTS,
    fineById: [fineRow({ nominated_driver_id: null })],
    driverById: [mkDriver('drv_old', 'Antigo')],
    terms: [{ id: 'trm_old' }], // T5 (I4): confirmar exige link PENDING valido do condutor
  });
  const out = await confirmDriverNominationPg(fake.pool, 135, 'usr', 'fin_1', {});
  assert.ok(out.confirmedAt);
  const upd = fake.updateOf('traffic_fines');
  assert.equal(upd.params[1], 'drv_old', 'indicou quem dirigia em 15/11, nao quem dirige hoje');
  const q = fake.log.find((l) => l.q.includes('FROM frotas.vehicle_driver_assignments'));
  assert.equal(q.params[1], '2026-11-15T12:00:00.000Z');
});

// ===========================================================================
// A2 - simulador SERPRO
// ===========================================================================
test('T5 A2: simulador so grava inbox/WORM DEPOIS de a multa ser criada; se a multa falha, nada de prova orfa', async () => {
  const bad = createPool({ vehicles: [VEH] }, { failOn: /^INSERT INTO frotas\.traffic_fines/ });
  await assert.rejects(() => simulateSerproWebhookPg(bad.pool, 135, 'usr', {}), /falha simulada/);
  assert.equal(bad.insertOf('efrotas_webhook_inbox'), undefined, 'inbox nao pode ficar PROCESSED sem multa');
  assert.equal(bad.wormActions().includes('SERPRO_HOMOLOG_INGESTED'), false, 'WORM de ingestao nao pode existir sem multa');

  const good = createPool({ vehicles: [VEH] });
  const out = await simulateSerproWebhookPg(good.pool, 135, 'usr', {});
  assert.ok(out.fineId.startsWith('fin_'));
  const order = good.writes.map((w) => w.q.match(/^INSERT INTO frotas\.(\w+)/)?.[1]).filter(Boolean);
  assert.ok(order.indexOf('traffic_fines') < order.indexOf('efrotas_webhook_inbox'), `ordem: ${order.join(' > ')}`);
  assert.ok(good.insertOf('traffic_fines').params[8], 'a multa simulada leva data da infracao (antes faltava e o simulador quebrava)');
});

test('T5 A2: botao e rota do simulador so existem fora de producao (estatico)', () => {
  const ui = read('apps/web/src/components/CertificateVaultView.tsx');
  const i = ui.indexOf('Testar Ingestão e-Frotas');
  assert.ok(i > 0);
  assert.match(ui.slice(Math.max(0, i - 1800), i), /import\.meta\.env\.DEV && \(/, 'o botao esta dentro de import.meta.env.DEV');
  const srv = read('apps/api/src/server.ts');
  const r = srv.indexOf("pathname === '/api/v1/serpro/simulate-webhook'");
  assert.ok(r > 0);
  assert.match(srv.slice(r, r + 500), /!isSerproSimulatorAllowed\(process\.env\.NODE_ENV\)[\s\S]{0,120}sendJson\(res, 404/); // T5 C3: allowlist development/test
});

// ===========================================================================
// A3 - codigo: sne_eligible TRUE sem origem = sem dado; audit_status explicito
// ===========================================================================
test('T5 A3: sne_eligible TRUE so vale com origem INFORMADO; TRUE sem origem (ou legado) = sem dado', () => {
  assert.equal(effectiveSneEligible(true, 'INFORMADO'), true);
  assert.equal(effectiveSneEligible(true, null), null);
  assert.equal(effectiveSneEligible(true, undefined), null);
  assert.equal(effectiveSneEligible(true, 'LEGADO_PADRAO'), null);
  assert.equal(effectiveSneEligible(false, null), false);
  assert.equal(effectiveSneEligible(null, 'INFORMADO'), null);
});

function settlePool(fine) {
  return createPool({ fineById: [fine] });
}
const SETTLE_FINE = (over = {}) => ({
  id: 'fin_1', plate: 'ABC1D23', ait_number: 'AIT-1', original_amount_cents: 10000, sne_eligible: true, sne_eligible_source: 'INFORMADO',
  sne_deadline: iso(NOW + 5 * DAY), sne_deadline_source: 'INFORMADO', infraction_date: iso(NOW - 10 * DAY), status: 'OPEN', ...over,
});

test('T5 A3: liquidar SNE com sne_eligible TRUE e origem nula NAO credita; com INFORMADO credita com audit_status AUDITADA explicito', async () => {
  const sem = settlePool(SETTLE_FINE({ sne_eligible_source: null }));
  const r1 = await settleFinePg(sem.pool, 135, 'usr', 'fin_1', { mode: 'PAID_SNE', nowMs: NOW });
  assert.equal(r1.auditedRescuedCents, 0);
  assert.equal(sem.insertOf('audited_savings'), undefined);

  const ok = settlePool(SETTLE_FINE());
  const r2 = await settleFinePg(ok.pool, 135, 'usr', 'fin_1', { mode: 'PAID_SNE', nowMs: NOW });
  assert.equal(r2.auditedRescuedCents, 4000);
  assert.match(ok.insertOf('audited_savings').q, /audit_status\s*\) VALUES \(.*'AUDITADA'\)/, 'AUDITADA gravado de forma explicita');
});

test('T5 A3: todo INSERT em audited_savings do app grava audit_status explicito (estatico)', () => {
  const dir = path.join(ROOT, 'apps/api/src');
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.ts$/.test(e.name)) {
        const src = fs.readFileSync(p, 'utf8');
        for (const m of src.matchAll(/INSERT INTO (?:frotas\.)?audited_savings\s*\(([^)]*)\)/g)) hits.push({ file: e.name, cols: m[1] });
      }
    }
  };
  walk(dir);
  assert.ok(hits.length >= 2, 'esperava os 2 inserts (SNE e NIC)');
  for (const h of hits) assert.match(h.cols, /audit_status/, `${h.file}: INSERT sem audit_status explicito`);
});

// ===========================================================================
// A4 - nenhuma edicao grava prazo/CRLV/CNH/categoria/telefone sem o usuario ter informado
// ===========================================================================
test('T5 A4: editar motorista sem categoria/telefone/CNH nova preserva o gravado (nada de B, nada de apagar)', async () => {
  const f = createPool();
  await updateDriverPg(f.pool, 135, 'usr', 'drv_1', { name: 'Fulano', cnhNumber: '*******3847', cnhExpiresAt: '2027-06-30' });
  const u = f.updateOf('drivers');
  assert.match(u.q, /cnh_category = COALESCE\(\$5::text, cnh_category\)/);
  assert.equal(u.params[4], null, 'categoria ausente -> nao muda (antes virava B)');
  assert.match(u.q, /cnh_number = COALESCE\(\$4::text, cnh_number\)/);
  assert.equal(u.params[3], null, 'CNH mascarada -> nao grava os 4 digitos como se fosse o numero');
  assert.equal(u.params[6], false, 'telefone ausente -> nao apaga');
  assert.match(u.q, /cnh_expires_at = CASE WHEN \(cnh_expires_at AT TIME ZONE 'America\/Sao_Paulo'\)::date = \(\$6::timestamptz AT TIME ZONE 'America\/Sao_Paulo'\)::date THEN cnh_expires_at/);
  assert.equal(u.params[8], null, 'status ausente -> preserva');

  const g = createPool();
  await updateDriverPg(g.pool, 135, 'usr', 'drv_1', { name: 'Fulano', cnhNumber: '04829103847', cnhExpiresAt: '2027-06-30', phoneWhatsapp: '(**) *****-8885' });
  assert.equal(g.updateOf('drivers').params[6], false, 'telefone mascarado devolvido pela tela nao sobrescreve o numero');
  assert.equal(g.updateOf('drivers').params[3], '04829103847');

  const h = createPool();
  await updateDriverPg(h.pool, 135, 'usr', 'drv_1', { name: 'Fulano', cnhNumber: '04829103847', cnhExpiresAt: '2027-06-30', phoneWhatsapp: '67 98888-7777', cnhCategory: 'c' });
  const uh = h.updateOf('drivers');
  assert.deepEqual([uh.params[4], uh.params[6], uh.params[7]], ['C', true, '67988887777']);
});

test('T5 A4: editar multa sem condutor/status/prazos no corpo preserva todos (nada vira null nem OPEN)', async () => {
  const f = createPool({ vehicles: [VEH] });
  await updateFinePg(f.pool, 135, 'usr', 'fin_1', { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 100 });
  const u = f.updateOf('traffic_fines');
  assert.match(u.q, /nominated_driver_id = CASE WHEN \$23::boolean THEN \$24::text ELSE nominated_driver_id END/);
  assert.equal(u.params[22], false, 'condutor nao enviado -> preserva');
  assert.match(u.q, /status = COALESCE\(\$25::text, status\)/);
  assert.equal(u.params[24], null, 'status nao enviado -> preserva');
  // prazos: nenhuma chave -> nenhum flag "provided" (valor e origem preservados)
  assert.deepEqual([u.params[14], u.params[16], u.params[19]], [false, false, false]);
  // data igual a gravada preserva origem (o SQL compara o dia civil de SP)
  assert.match(u.q, /driver_id_deadline_source = CASE WHEN NOT \$17::boolean THEN driver_id_deadline_source/);
  assert.match(u.q, /sne_deadline_source = CASE WHEN NOT \$20::boolean THEN sne_deadline_source/);

  const v = createPool();
  await updateVehiclePg(v.pool, 135, 'usr', 'veh_1', { plate: 'ABC1D23', renavam: '01234567890', uf: 'SP' });
  const uv = v.updateOf('vehicles');
  assert.equal(uv.params[5], false, 'CRLV ausente -> preserva valor e origem');
  assert.match(uv.q, /crlv_expires_at = CASE WHEN NOT \$6::boolean THEN crlv_expires_at/);
});

test('T5 A4: documento CRLV enviado pelo usuario grava origem INFORMADO junto da validade (estatico)', () => {
  const src = read('apps/api/src/infra/fleet-operations-pg.ts');
  assert.match(src, /SET crlv_expires_at = \$2, crlv_expires_at_source = 'INFORMADO'/);
});

test('T5 A4: telas de edicao nao cortam a validade por UTC (slice(0, 10)) e deixam validade/CNH/telefone em branco = manter', () => {
  const veh = read('apps/web/src/components/crud/modules/VehiclesCrud.tsx');
  const drv = read('apps/web/src/components/crud/modules/DriversCrud.tsx');
  assert.equal(/crlvExpiresAt\.slice\(0, 10\)|cnhExpiresAt\.slice\(0, 10\)/.test(veh + drv), false);
  assert.match(veh, /civilDayOfIsoSP\(v\.crlvExpiresAt\)/);
  assert.match(veh, /\.\.\.\(draft\.crlvValidUntil \? \{ crlvExpiresAt: draft\.crlvValidUntil \} : \{\}\)/);
  assert.match(drv, /phoneWhatsapp: draft\.whatsapp \}/);
  assert.match(drv, /draft\.cnhCurrentMasked/);
});

// ===========================================================================
// A5 - aba antiga
// ===========================================================================
test('T5 A5: contrato novo de multas exige cabecalho X-Frotas-App-Version e as chaves admiteIndicacao/notificationDate (podem ser null)', () => {
  const h = { 'x-frotas-app-version': '1.1.0' };
  assert.equal(hasFineContractV2({ headers: h }, { admiteIndicacao: null, notificationDate: null }), true);
  assert.equal(hasFineContractV2({ headers: h }, { admiteIndicacao: true, notificationDate: '2026-12-01' }), true);
  assert.equal(hasFineContractV2({ headers: {} }, { admiteIndicacao: null, notificationDate: null }), false, 'sem cabecalho');
  assert.equal(hasFineContractV2({ headers: { 'x-frotas-app-version': ' ' } }, { admiteIndicacao: null, notificationDate: null }), false);
  assert.equal(hasFineContractV2({ headers: h }, { notificationDate: null }), false, 'sem admiteIndicacao (aba antiga)');
  assert.equal(hasFineContractV2({ headers: h }, { admiteIndicacao: null }), false, 'sem notificationDate (aba antiga)');
  assert.equal(hasFineContractV2({ headers: h }, null), false);
  assert.equal(STALE_APP_VERSION_MESSAGE, 'Versão do app desatualizada: atualize a página');
});

test('T5 A5: POST e PUT /fines recusam com 409 antes de ler campos; front envia o cabecalho em todas as chamadas; link publico e webhooks intactos (estatico)', () => {
  const srv = read('apps/api/src/server.ts');
  const post = srv.indexOf("if (method === 'POST' && pathname === '/api/v1/fines') {");
  const put = srv.indexOf("if (method === 'PUT' && fineIdMatch) {");
  for (const at of [post, put]) {
    assert.ok(at > 0);
    const seg = srv.slice(at, at + 1400);
    assert.match(seg, /!hasFineContractV2\(req, body\)[\s\S]{0,60}sendJson\(res, 409, \{ error: STALE_APP_VERSION_MESSAGE/);
  }
  assert.match(srv, /Access-Control-Allow-Headers[^\n]*X-Frotas-App-Version/);
  // o gate vive so dentro das rotas autenticadas de multa: webhooks e /m/ nao passam por hasFineContractV2
  const gateUses = [...srv.matchAll(/hasFineContractV2\(/g)].length;
  assert.equal(gateUses, 3, 'definicao + POST + PUT');
  const api = read('apps/web/src/lib/apiClient.ts');
  assert.equal(/await fetch\(/.test(api), false, 'toda chamada passa por apiFetch');
  assert.match(api, /headers\.set\('X-Frotas-App-Version'/);
  assert.match(api, /admiteIndicacao: payload\.admiteIndicacao \?\? null,\s*notificationDate: payload\.notificationDate \?\? null/);
});

// ===========================================================================
// M1 - risco NIC unico
// ===========================================================================
test('T5 M1: card, prazos, ranking por placa e serie usam o risco ABERTO AGORA; o periodo nao muda o risco', async () => {
  const mk = (id, over) => fineRow({ id, ait_number: id, plate: 'ABC1D23', original_amount_cents: 10000, ...over });
  const fake = createPool({
    vehicles: [VEH],
    drivers: [mkDriver('drv_1', 'Um')],
    fines: [
      mk('recente', { infraction_date: iso(NOW - 5 * DAY) }),
      mk('antiga_aberta', { infraction_date: iso(NOW - 200 * DAY) }), // fora de 30d/90d, mas continua pendente de indicacao
      mk('contestada', { infraction_date: iso(NOW - 5 * DAY), status: 'DRIVER_CONTESTED', driver_id_pending: true }),
      mk('cancelada', { infraction_date: iso(NOW - 5 * DAY), status: 'CANCELLED', driver_id_pending: false }),
      mk('nao_cabe', { infraction_date: iso(NOW - 5 * DAY), admite_indicacao: false }),
      mk('sem_dado', { infraction_date: iso(NOW - 5 * DAY), admite_indicacao: null }),
    ],
  });
  const p30 = await getControlTowerOverviewPg(fake.pool, 135, { period: '30d', nowMs: NOW });
  const p90 = await getControlTowerOverviewPg(fake.pool, 135, { period: '90d', nowMs: NOW });
  // 2 multas com risco (recente + antiga aberta) x 2x10000 = 40000 centavos
  for (const ov of [p30, p90]) {
    const risco = ov.periodReport.blocos.riscoNic;
    assert.equal(risco.exposicaoNicCents, 40000, 'a multa aberta de 200 dias entra em qualquer periodo');
    assert.equal(risco.multasComRisco, 2);
    assert.equal(risco.multasNaoCabe, 1);
    assert.deepEqual(risco.multasSemDadoIds, ['sem_dado']);
    assert.equal(ov.kpis.monitoredNicRisk * 100, risco.exposicaoNicCents, 'card (kpis) e bloco do periodo = a MESMA definicao');
    assert.equal(ov.kpis.openRiskCount, 4, 'contestada e cancelada ficam fora');
    const placa = ov.periodReport.blocos.rankingPlacas.itens.find((i) => i.plate === 'ABC1D23');
    assert.equal(placa.nicExposicaoCents, 40000);
    assert.equal(ov.periodReport.blocos.prazos.noPrazo.count, 4, 'prazos tambem sobre as abertas agora');
  }
  // o periodo filtra so contagem/serie de multas e economia
  const pYear = await getControlTowerOverviewPg(fake.pool, 135, { period: 'year', nowMs: NOW });
  assert.equal(p30.periodReport.blocos.multas.total, 5);
  assert.equal(p90.periodReport.blocos.multas.total, 5);
  assert.equal(pYear.periodReport.blocos.multas.total, 6, 'o periodo muda a contagem de multas...');
  assert.equal(pYear.periodReport.blocos.riscoNic.exposicaoNicCents, 40000, '...mas nao o risco aberto');
  assert.match(p30.periodReport.blocos.riscoNic.formula, /em aberto agora/);
  const web = read('apps/web/src/components/ControlTower.tsx');
  assert.match(web, /em aberto agora/);
});

// ===========================================================================
// M2 - editar nao regride status nem deriva driver_id_pending
// ===========================================================================
test('T5 M2: updateFinePg nao deriva driver_id_pending do status, preserva status fechado e recusa regredir multa encerrada', async () => {
  const f = createPool({ vehicles: [VEH] });
  await updateFinePg(f.pool, 135, 'usr', 'fin_1', { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 100 });
  // T5 (I6): driver_id_pending acompanha o status SO quando o status e gravado; sem status o CASE preserva o valor gravado
  assert.match(f.updateOf('traffic_fines').q, /driver_id_pending = CASE WHEN \$25::text IS NULL THEN driver_id_pending ELSE/);
  assert.equal(f.updateOf('traffic_fines').params[24], null);

  // multa paga + formulario antigo pedindo OPEN = bloqueado
  const paid = createPool({ vehicles: [VEH], fineById: [{ status: 'PAID_FULL' }] });
  await assert.rejects(
    () => updateFinePg(paid.pool, 135, 'usr', 'fin_1', { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 100, status: 'OPEN' }),
    (e) => e instanceof FineFlowBlockedError && e.code === 'MULTA_ENCERRADA',
  );
  assert.equal(paid.updateOf('traffic_fines'), undefined);
  // pagar/cancelar nao se faz por edicao
  for (const st of ['PAID_SNE', 'PAID_FULL', 'CANCELLED', 'XYZ']) {
    const g = createPool({ vehicles: [VEH] });
    await assert.rejects(() => updateFinePg(g.pool, 135, 'usr', 'fin_1', { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 100, status: st }), /nao e permitido/i);
    assert.equal(g.updateOf('traffic_fines'), undefined);
  }
  // mudanca explicita permitida
  const ok = createPool({ vehicles: [VEH], fineById: [{ status: 'OPEN' }] });
  await updateFinePg(ok.pool, 135, 'usr', 'fin_1', { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 100, status: 'DRIVER_CONTESTED' });
  assert.equal(ok.updateOf('traffic_fines').params[24], 'DRIVER_CONTESTED');
});

test('T5 M2: FinesCrud so envia status e condutor quando o gestor os mudou (estatico)', () => {
  const src = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  assert.match(src, /\.\.\.\(driverChanged \? \{ driverId: matchedDriver\?\.id \?\? null \} : \{\}\)/);
  assert.match(src, /\.\.\.\(statusChanged && draft\.status !== 'Cancelada' \? \{ status: mapFineFlowToDbStatus\(draft\.status\) \} : \{\}\)/);
});

// ===========================================================================
// M3 - motor de alertas
// ===========================================================================
test('T5 M3: alerta NIC vencido diz VENCIDO (nunca "0h restantes"); CRLV sem origem de fonte vira "a confirmar", nunca vencimento', async () => {
  const mkFine = (id, deadlineMs) => ({
    id, plate: 'ABC1D23', ait_number: id, driver_id_deadline: iso(deadlineMs), driver_id_deadline_source: 'INFORMADO',
    sne_deadline: null, sne_deadline_source: null, driver_id_pending: true, status: 'OPEN',
  });
  const mkVeh = (id, plate, source, offsetDays) => ({ id, plate, crlv_expires_at: iso(NOW + offsetDays * DAY), crlv_expires_at_source: source, status: 'ACTIVE' });
  const fake = createPool({
    fines: [mkFine('venceu', NOW - 30 * 60 * 1000), mkFine('urgente', NOW + 5 * HOUR)],
    vehicles: [
      mkVeh('v1', 'AAA1A11', 'LEGADO_PADRAO', -3),
      mkVeh('v2', 'BBB2B22', null, 5),
      mkVeh('v3', 'CCC3C33', 'INFORMADO', -3),
      mkVeh('v4', 'DDD4D44', 'NOTIFICACAO', 5),
    ],
  });
  const out = await runAlertSweepForTenantPg(fake.pool, 135, 'usr', { dryRun: true, nowMs: NOW });
  const nic = Object.fromEntries(out.candidates.filter((c) => c.category === 'NIC_72H').map((c) => [c.entityId, c]));
  assert.match(nic.venceu.messageText, /VENCIDO/);
  assert.equal(/0h/.test(nic.venceu.messageText), false);
  assert.match(nic.venceu.dedupKey, /EXPIRED$/);
  assert.match(nic.urgente.messageText, /5h restantes/);
  assert.match(nic.urgente.dedupKey, /URGENT$/);

  const crlv = Object.fromEntries(out.candidates.filter((c) => c.category === 'CRLV_E').map((c) => [c.entityId, c]));
  for (const id of ['v1', 'v2']) {
    assert.match(crlv[id].dedupKey, /A_CONFIRMAR$/);
    assert.match(crlv[id].messageText, /a confirmar/);
    assert.equal(/VENCIDO|vence em/.test(crlv[id].messageText), false, `${id}: valor padrao antigo nao gera aviso de vencimento`);
  }
  assert.match(crlv.v3.messageText, /VENCIDO/);
  assert.match(crlv.v4.messageText, /vence em/);
});

// ===========================================================================
// M4 / M5 - aceite publico e dispatch
// ===========================================================================
const TOKEN = '135.AbCdEfGhIjKlMnOpQrStUvWxYz123456';
function publicPool(over = {}, extraTables = {}) {
  const row = {
    term_id: 'trm_1', fine_id: 'fin_1', driver_id: 'drv_1', decision: 'PENDING', expires_at: iso(NOW + 5 * DAY), driver_cpf: '12345674821',
    plate: 'ABC1D23', ait_number: 'AIT-1', original_amount_cents: 10000, admite_indicacao: true, driver_id_deadline: iso(NOW + 5 * DAY),
    driver_id_deadline_source: 'INFORMADO', fine_status: 'OPEN', nominated_driver_id: 'drv_1', ...over,
  };
  return { fake: createPool({ publicTerm: [row], ...extraTables }), row };
}
const decide = (pool) => decidePublicNominationPg(pool, TOKEN, { decision: 'ACCEPTED', cpfLast4: '4821', ipAddress: '1.1.1.1', userAgent: 'ua', nowMs: NOW });

test('T5 M4: aceite exige term.driver_id = condutor da multa e multa em aberto; nunca sobrescreve PAID_*; UPDATE da multa so se OPEN', async () => {
  const outro = publicPool({ nominated_driver_id: 'drv_2' }); // gestor trocou o condutor depois de enviar o link
  await assert.rejects(() => decide(outro.fake.pool), (e) => e instanceof PublicZeroAppError && e.code === 'NOT_AVAILABLE');
  assert.equal(outro.fake.updateOf('traffic_fines'), undefined);
  assert.equal(outro.fake.insertOf('audited_savings'), undefined);

  const semCondutor = publicPool({ nominated_driver_id: null });
  await assert.rejects(() => decide(semCondutor.fake.pool), (e) => e.code === 'NOT_AVAILABLE');

  for (const st of ['PAID_FULL', 'PAID_SNE', 'CANCELLED', 'DRIVER_NOMINATED', 'DRIVER_CONTESTED']) {
    const p = publicPool({ fine_status: st });
    await assert.rejects(() => decide(p.fake.pool), (e) => e.code === 'NOT_AVAILABLE', st);
    assert.equal(p.fake.updateOf('traffic_fines'), undefined, `${st}: nada gravado na multa`);
    assert.equal(p.fake.writes.length, 0, `${st}: nada gravado`);
  }
  // contestar multa paga tambem nao
  const c = publicPool({ fine_status: 'PAID_FULL' });
  await assert.rejects(() => decidePublicNominationPg(c.fake.pool, TOKEN, { decision: 'CONTESTED', contestReason: 'motivo', ipAddress: 'x', userAgent: 'y', nowMs: NOW }), (e) => e.code === 'NOT_AVAILABLE');

  const ok = publicPool();
  const res = await decide(ok.fake.pool);
  assert.equal(res.decision, 'ACCEPTED');
  assert.match(ok.fake.updateOf('traffic_fines').q, /WHERE id = \$1 AND status = 'OPEN'/);
  assert.match(ok.fake.insertOf('audited_savings').q, /audit_status\s*\) VALUES \(.*'AUDITADA'\)/);
});

test('T5 M4: link recolhido por envio novo (expires_at vencido, prazo legal vivo) responde "substituido", nao "prazo encerrado"', async () => {
  // T5 (C2): "substituido" agora exige termo PENDING mais novo para a multa (antes bastava expires_at vencido)
  const old = publicPool({ expires_at: iso(NOW - 1000), driver_id_deadline: iso(NOW + 5 * DAY) }, { terms: [{ id: 'trm_novo', decision: 'PENDING' }] });
  await assert.rejects(() => decide(old.fake.pool), (e) => e.code === 'NOT_AVAILABLE' && /substituido/.test(e.message));
  const expired = publicPool({ expires_at: iso(NOW - 1000), driver_id_deadline: iso(NOW - 1000) });
  await assert.rejects(() => decide(expired.fake.pool), (e) => e.code === 'EXPIRED');
});

test('T5 M4: cada novo envio revoga (expires_at = agora, sem apagar) os termos PENDING anteriores da multa, antes de criar o novo', async () => {
  const fake = createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_1' })], driverById: [mkDriver('drv_1', 'Um')] });
  await dispatchZeroAppLinkPg(fake.pool, 135, 'usr', 'fin_1');
  const iRevoke = fake.writes.findIndex((w) => /^UPDATE frotas\.driver_nomination_terms SET expires_at = NOW\(\)/.test(w.q));
  const iInsert = fake.writes.findIndex((w) => w.q.startsWith('INSERT INTO frotas.driver_nomination_terms'));
  assert.ok(iRevoke >= 0, 'sem revogacao dos termos anteriores');
  assert.ok(iRevoke < iInsert, 'revoga ANTES de criar o novo termo');
  assert.deepEqual(fake.writes[iRevoke].params, ['fin_1']);
  assert.match(fake.writes[iRevoke].q, /decision = 'PENDING'/);
  assert.equal(fake.writes.some((w) => /^DELETE/.test(w.q)), false, 'nada e apagado');
});

test('T5 M5: dispatch-link recusa (409) multa que nao admite indicacao ou que nao esta em aberto', async () => {
  const nao = createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_1', admite_indicacao: false })], driverById: [mkDriver('drv_1', 'Um')] });
  await assert.rejects(() => dispatchZeroAppLinkPg(nao.pool, 135, 'usr', 'fin_1'), (e) => e instanceof FineFlowBlockedError && e.code === 'NAO_ADMITE_INDICACAO' && e.statusCode === 409);
  assert.equal(nao.insertOf('driver_nomination_terms'), undefined);
  for (const st of ['PAID_FULL', 'PAID_SNE', 'CANCELLED', 'DRIVER_NOMINATED', 'DRIVER_CONTESTED']) {
    const f = createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_1', status: st })], driverById: [mkDriver('drv_1', 'Um')] });
    await assert.rejects(() => dispatchZeroAppLinkPg(f.pool, 135, 'usr', 'fin_1'), (e) => e instanceof FineFlowBlockedError && e.code === 'MULTA_ENCERRADA', st);
    assert.equal(f.writes.length, 0);
  }
  // admite_indicacao nulo (sem dado) NAO bloqueia: so false bloqueia
  const sd = createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_1', admite_indicacao: null })], driverById: [mkDriver('drv_1', 'Um')] });
  await dispatchZeroAppLinkPg(sd.pool, 135, 'usr', 'fin_1');
  assert.ok(sd.insertOf('driver_nomination_terms'));
});

// ===========================================================================
// M6 - SNE: prazo no formulario; data de pagamento
// ===========================================================================
test('T5 M6: paidAtIso futuro ou anterior a infracao e recusado; sem paidAtIso vale o instante do servidor; WORM guarda os dois instantes', async () => {
  const run = (over, nowMs = NOW) => {
    const f = settlePool(SETTLE_FINE());
    return { f, p: settleFinePg(f.pool, 135, 'usr', 'fin_1', { mode: 'PAID_SNE', nowMs, ...over }) };
  };
  const fut = run({ paidAtIso: iso(NOW + HOUR) });
  await assert.rejects(() => fut.p, /nao pode ser futura/);
  assert.equal(fut.f.updateOf('traffic_fines'), undefined);
  assert.equal(fut.f.insertOf('audited_savings'), undefined);
  const ant = run({ paidAtIso: iso(NOW - 11 * DAY) }); // infracao foi ha 10 dias
  await assert.rejects(() => ant.p, /anterior a data da infracao/);
  assert.equal(ant.f.insertOf('audited_savings'), undefined);
  const lixo = run({ paidAtIso: 'ontem' });
  await assert.rejects(() => lixo.p, /invalida/);

  const agora = run({});
  const r = await agora.p;
  assert.equal(r.paidAtIso, iso(NOW), 'sem data informada = instante do servidor');
  assert.equal(agora.f.insertOf('audited_savings').params[4], iso(NOW));
  const retro = run({ paidAtIso: iso(NOW - 2 * DAY) });
  const r2 = await retro.p;
  assert.equal(r2.paidAtIso, iso(NOW - 2 * DAY));
  const worm = retro.f.writes.find((w) => w.q.startsWith('INSERT INTO frotas.audit_events'));
  const payload = JSON.parse(worm.params[5]);
  assert.equal(payload.registeredAtIso, iso(NOW), 'o instante em que o servidor registrou fica na trilha');
  assert.equal(payload.paidAtIso, iso(NOW - 2 * DAY));
});

test('T5 M6: FinesCrud tem o campo de prazo SNE com origem e envia sneDeadlineIso (estatico)', () => {
  const src = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  assert.match(src, /sneDeadlineMode: SneDeadlineMode/);
  assert.match(src, /sneDeadlineIso: sneValue/);
  assert.match(src, /id="fine-sne-deadline"/);
  const app = read('apps/web/src/lib/apiClient.ts');
  assert.match(app, /sneDeadlineIso\?: string \| null/);
});

// ===========================================================================
// B1 - codigo morto removido
// ===========================================================================
test('T5 B1: zero-app-nic.ts e forensic-reporting.ts (caminho morto sem as regras D-52) foram removidos e ninguem os importa', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'apps/api/src/infra/zero-app-nic.ts')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'apps/api/src/infra/forensic-reporting.ts')), false);
  const walk = (d, out = []) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && e.name !== 'node_modules') walk(p, out);
      else if (/\.(ts|tsx|mjs)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  for (const f of [...walk(path.join(ROOT, 'apps')), ...walk(path.join(ROOT, 'tests')), ...walk(path.join(ROOT, 'scripts'))]) {
    if (f.endsWith('fase51-t5-correcoes.test.mjs')) continue;
    const src = fs.readFileSync(f, 'utf8');
    assert.equal(/zero-app-nic|forensic-reporting/.test(src), false, `${path.relative(ROOT, f)} ainda referencia o codigo removido`);
  }
});

// ===========================================================================
// B3 - cancelar auto
// ===========================================================================
test('T5 B3: cancelar auto exige motivo, grava CANCELLED + evento de auditoria, recolhe links e sai do risco e da fila (fica no historico)', async () => {
  const none = createPool({ fineById: [{ id: 'fin_1', ait_number: 'AIT-1', status: 'OPEN' }] });
  await assert.rejects(() => cancelFinePg(none.pool, 135, 'usr', 'fin_1', { reason: '  ' }), /motivo/i);
  assert.equal(none.writes.length, 0);

  const f = createPool({ fineById: [{ id: 'fin_1', ait_number: 'AIT-1', status: 'DRIVER_NOMINATED' }] });
  const r = await cancelFinePg(f.pool, 135, 'usr', 'fin_1', { reason: 'Auto cancelado pelo orgao' });
  assert.equal(r.status, 'CANCELLED');
  assert.match(f.updateOf('traffic_fines').q, /SET status = 'CANCELLED'/);
  assert.match(f.updateOf('driver_nomination_terms').q, /SET expires_at = NOW\(\)/);
  assert.deepEqual(f.wormActions(), ['FINE_CANCELLED']);
  assert.equal(JSON.parse(f.writes.find((w) => w.q.startsWith('INSERT INTO frotas.audit_events')).params[5]).reason, 'Auto cancelado pelo orgao');
  assert.equal(f.writes.some((w) => /^DELETE/.test(w.q)), false, 'cancelar nao apaga nada');

  for (const st of ['CANCELLED', 'PAID_SNE', 'PAID_FULL']) {
    const g = createPool({ fineById: [{ id: 'fin_1', ait_number: 'AIT-1', status: st }] });
    await assert.rejects(() => cancelFinePg(g.pool, 135, 'usr', 'fin_1', { reason: 'xxx' }), (e) => e instanceof FineFlowBlockedError && e.code === 'MULTA_ENCERRADA');
  }

  // fica no historico (lista) mas fora do risco e da fila
  const ov = createPool({ vehicles: [VEH], drivers: [mkDriver('drv_1', 'Um')], fines: [fineRow({ id: 'cancelada', status: 'CANCELLED', driver_id_pending: false }), fineRow({ id: 'aberta' })] });
  const out = await getControlTowerOverviewPg(ov.pool, 135, { nowMs: NOW });
  assert.equal(out.infractions.find((i) => i.id === 'cancelada').status, 'cancelled');
  assert.equal(out.kpis.openRiskCount, 1);
  assert.equal(out.periodReport.blocos.riscoNic.multasComRisco, 1);

  const srv = read('apps/api/src/server.ts');
  assert.match(srv, /\/fines\\\/\(\[\^\/\]\+\)\\\/cancel\$/);
  const crud = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  assert.match(crud, /Cancelar auto/);
  assert.match(read('apps/web/src/components/ControlTower.tsx'), /i\.status !== 'cancelled'/);
});

// ===========================================================================
// B4 - LGPD
// ===========================================================================
test('T5 B4: telefone e CNH saem mascarados (so os 4 ultimos digitos) em /overview, /fines, /drivers e nos textos de alerta', async () => {
  assert.equal(maskPhone('67999998885'), '(**) *****-8885');
  assert.equal(maskPhone('(67) 99999-8885'), '(**) *****-8885');
  assert.equal(maskPhone(null), '');
  assert.equal(maskCnh('04829103847'), '*******3847');

  const fake = createPool({
    vehicles: [VEH],
    drivers: [mkDriver('drv_1', 'Um', { cnh_expires_at: iso(NOW + 5 * DAY) })],
    assignments: [{ vehicle_id: 'veh_1', driver_id: 'drv_1', source: 'LOCAL', started_at: '2026-01-01T00:00:00Z', ended_at: null }],
    fines: [fineRow({ nominated_driver_id: 'drv_1' })],
  });
  const ov = await getControlTowerOverviewPg(fake.pool, 135, { nowMs: NOW });
  const dump = JSON.stringify(ov);
  assert.equal(dump.includes('67999998885'), false, 'telefone inteiro em /overview');
  assert.equal(dump.includes('04829103847'), false, 'CNH inteira em /overview');
  assert.equal(ov.drivers[0].phoneWhatsapp, '(**) *****-8885');
  assert.equal(ov.drivers[0].cnhNumber, '*******3847');
  assert.equal(ov.infractions[0].driverPhone, '(**) *****-8885');
  const cnhAlert = ov.complianceAlerts.find((a) => a.type === 'CNH');
  assert.match(cnhAlert.identifier, /CNH \*+3847/);

  const drivers = await listDriversPg(fake.pool, 135);
  assert.equal(JSON.stringify(drivers).includes('67999998885'), false);
  assert.equal(JSON.stringify(drivers).includes('04829103847'), false);
  const fines = await listFinesPg(fake.pool, 135, NOW);
  assert.equal(JSON.stringify(fines).includes('67999998885'), false);

  // o envio do WhatsApp continua lendo o telefone INTEIRO, so no servidor
  const disp = createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_1' })], driverById: [mkDriver('drv_1', 'Um')] });
  await dispatchZeroAppLinkPg(disp.pool, 135, 'usr', 'fin_1');
  assert.ok(disp.log.some((l) => /SELECT name, phone_whatsapp FROM frotas\.drivers/.test(l.q)));
});

// ===========================================================================
// B5 - doc de deploy
// ===========================================================================
test('T5 B5: DEPLOY-PASSO-A-PASSO manda trocar o dist e reiniciar a API no MESMO passo (front novo exige API nova)', () => {
  const doc = read('DEPLOY-PASSO-A-PASSO.md');
  assert.match(doc, /MESMO passo/);
  assert.match(doc, /front novo exige API nova/i);
  assert.match(doc, /X-Frotas-App-Version/);
});

// ===========================================================================
// B6 - sem categoria padrao 'B'
// ===========================================================================
test("T5 B6: motorista sem categoria nao vira categoria 'B' (nulo = sem dado)", async () => {
  const f = createPool();
  const out = await createDriverPg(f.pool, 135, 'usr', { name: 'Sem Cat', cpf: '12345674821', cnhNumber: '04829103847', cnhExpiresAt: '2027-06-30' });
  assert.equal(out.cnhCategory, '');
  assert.equal(f.insertOf('drivers').params[5], '');
  const src = read('apps/api/src/infra/control-tower-pg.ts');
  assert.equal(/cnhCategory \?\? 'B'/.test(src), false);
  const srv = read('apps/api/src/server.ts');
  assert.equal(/cnhCategory \?\? 'B'/.test(srv), false);
});

// ===========================================================================
// B7 / B8 - FinesCrud
// ===========================================================================
test('T5 B7: FinesCrud nao calcula dinheiro (sem * 2 nem * 0.6 / 0.4); usa as funcoes do shared-domain', () => {
  const src = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  assert.equal(/\*\s*0\.[46]\b/.test(src), false, 'multiplicacao por 0.6/0.4');
  assert.equal(/parsedBaseValue\s*\*\s*2|originalValue\s*\*\s*2/.test(src), false);
  assert.match(src, /import \{ nicExposureCents, sneAmountToPayCents \} from '.*shared-domain\/src\/fine-rules\.ts'/);
  assert.match(src, /nicExposureCents\(toCents\(parsedBaseValue\)\)/);
});

test('T5 B8: edicao de multa com origem NOTIFICACAO abre no modo "notificacao"; mudar a data recalcula o prazo no servidor', async () => {
  const src = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  assert.match(src, /record\.deadlineSource === 'NOTIFICACAO' && record\.notificationDate\s*\?\s*'notificacao'/);
  const f = createPool({ vehicles: [VEH] });
  await updateFinePg(f.pool, 135, 'usr', 'fin_1', { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 100, notificationDate: '2026-12-01', driverIdDeadlineIso: null });
  const u = f.updateOf('traffic_fines');
  assert.equal(u.params[16], true);
  assert.equal(u.params[17], '2027-01-01T02:59:59.999Z', 'notificacao 01/12 + 30 dias = fim do dia 31/12 em SP');
  assert.equal(u.params[18], 'NOTIFICACAO');
});

// ===========================================================================
// Migration 015 (D-61) - teste estatico
// ===========================================================================
test('T5 migration 015: REVOKE UPDATE/DELETE, DEFAULT NAO_AUDITADA, pos-checagem e RLS/FORCE; down devolve; sem DELETE nem controle de transacao', () => {
  const up = read('database/migrations/015_frotas_economia_so_inclusao.sql');
  const down = read('database/migrations/015_frotas_economia_so_inclusao.down.sql');
  assert.match(up, /REVOKE UPDATE, DELETE ON frotas\.audited_savings FROM frotas_app;/);
  assert.match(up, /ALTER TABLE frotas\.audited_savings ALTER COLUMN audit_status SET DEFAULT 'NAO_AUDITADA';/);
  // pre-checagens
  assert.match(up, /RAISE EXCEPTION 'M015 abortada: frotas\.audited_savings ausente/);
  assert.match(up, /RAISE EXCEPTION 'M015 abortada: audited_savings\.audit_status ausente \(014 nao aplicada\)/);
  // pos-checagens
  assert.match(up, /has_table_privilege\('frotas_app', 'frotas\.audited_savings', 'UPDATE'\)/);
  assert.match(up, /has_table_privilege\('frotas_app', 'frotas\.audited_savings', 'DELETE'\)/);
  assert.match(up, /relrowsecurity AND relforcerowsecurity/);
  // so retira permissao e troca default: nenhum DELETE de dado, nenhum DROP, nada de transacao propria
  const code = up.replace(/--[^\n]*/g, '');
  assert.equal(/\bDELETE\s+FROM\b|\bDROP\s+(TABLE|COLUMN|POLICY)\b|\bTRUNCATE\b|\bUPDATE\s+frotas\./i.test(code), false);
  assert.equal(/^\s*(BEGIN\s*(;|TRANSACTION)|COMMIT\s*;|ROLLBACK\s*;)/im.test(code), false);
  assert.match(up, /SET LOCAL lock_timeout/);
  // down
  assert.match(down, /GRANT UPDATE, DELETE ON frotas\.audited_savings TO frotas_app;/);
  assert.match(down, /SET DEFAULT 'AUDITADA';/);
  assert.equal(/^\s*(BEGIN\s*(;|TRANSACTION)|COMMIT\s*;|ROLLBACK\s*;)/im.test(down.replace(/--[^\n]*/g, '')), false);
  assert.equal(/\bDELETE\s+FROM\b/i.test(down.replace(/--[^\n]*/g, '')), false);

  // o app nunca faz UPDATE/DELETE em audited_savings e so insere com ON CONFLICT DO NOTHING (o REVOKE nao quebra nada)
  const dir = path.join(ROOT, 'apps/api/src');
  const offenders = [];
  let inserts = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.ts$/.test(e.name)) {
        const src = fs.readFileSync(p, 'utf8');
        if (/UPDATE\s+(frotas\.)?audited_savings|DELETE\s+FROM\s+(frotas\.)?audited_savings/i.test(src)) offenders.push(`${e.name}: UPDATE/DELETE`);
        for (const m of src.matchAll(/INSERT INTO frotas\.audited_savings[\s\S]*?`/g)) {
          inserts += 1;
          if (/DO UPDATE/i.test(m[0])) offenders.push(`${e.name}: ON CONFLICT DO UPDATE`);
        }
      }
    }
  };
  walk(dir);
  assert.ok(inserts >= 2);
  assert.deepEqual(offenders, []);
});
