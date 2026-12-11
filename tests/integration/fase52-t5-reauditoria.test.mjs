/**
 * Fase T5 (war game v5) - reauditoria do `revisor`: achados I1..I6 (importantes) e C1..C4 (complementares).
 * Pool falso no estilo do fase51: nenhuma conexao real; ele VERIFICA SQL/parametros (filtros por condutor, validade,
 * FOR NO KEY UPDATE, linhas afetadas = 0) em vez de devolver qualquer coisa. Cada teste FALHARIA antes da correcao.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  FineFlowBlockedError,
  confirmDriverNominationPg,
  getControlTowerOverviewPg,
  updateFinePg,
} from '../../apps/api/src/infra/control-tower-pg.ts';
import { settleFinePg } from '../../apps/api/src/infra/fleet-operations-pg.ts';
import { PublicZeroAppError, decidePublicNominationPg, getPublicNominationPreviewPg } from '../../apps/api/src/infra/public-zero-app-pg.ts';
import { runAlertSweepForTenantPg } from '../../apps/api/src/infra/alert-engine-pg.ts';
import { buildPeriodReport, resolveTowerPeriod, toDeadline } from '../../apps/api/src/infra/control-tower-domain.ts';
import { hasAppVersionHeader, isSerproSimulatorAllowed } from '../../apps/api/src/server.ts';
import { resolveBuildId } from '../../apps/web/build-id.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const NOW = Date.parse('2026-12-11T15:00:00Z');
const HOUR = 3_600_000;
const DAY = 86_400_000;
const MIN = 60_000;
const iso = (ms) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// Pool falso que verifica: termos filtrados pelo SQL (driver_id/decision/expires_at), linhas afetadas configuraveis
// ---------------------------------------------------------------------------
function createPool(tables = {}, { zeroRows } = {}) {
  const log = [];
  const writes = [];
  const rowsFor = (q, params) => {
    if (q.includes('FROM frotas.vehicle_driver_assignments')) {
      const at = Date.parse(params[1]);
      return (tables.assignments ?? [])
        .filter((a) => a.vehicle_id === params[0] && Date.parse(a.started_at) <= at && (a.ended_at == null || Date.parse(a.ended_at) > at))
        .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
        .slice(0, 1);
    }
    if (q.includes('FROM frotas.vehicles')) return tables.vehicles ?? [];
    if (q.includes('FROM frotas.drivers WHERE id')) return tables.driverById ?? [];
    if (q.includes('FROM frotas.drivers')) return tables.drivers ?? [];
    if (q.includes('FROM frotas.traffic_fines WHERE id')) return tables.fineById ?? [];
    if (q.includes('FROM frotas.traffic_fines')) return tables.fines ?? [];
    if (q.includes('FROM frotas.driver_nomination_terms t ')) return tables.publicTerm ?? [];
    if (q.includes('FROM frotas.driver_nomination_terms')) {
      let rows = tables.terms ?? [];
      const dec = /decision = '(\w+)'/.exec(q);
      if (dec) rows = rows.filter((t) => t.decision === dec[1]);
      if (q.includes('driver_id = $2')) rows = rows.filter((t) => t.driver_id === params[1]);
      if (q.includes('expires_at > NOW()')) rows = rows.filter((t) => Date.parse(t.expires_at) > NOW);
      return rows;
    }
    if (q.includes('FROM frotas.audited_savings')) {
      // o pool so exclui multa cancelada se o SQL de leitura declarar isso
      const rows = tables.savings ?? [];
      return /f\.status <> 'CANCELLED'/.test(q) ? rows.filter((s) => s.fine_status !== 'CANCELLED') : rows;
    }
    if (q.includes('FROM frotas.empresa')) return [{ id: 135, cnpj: '55360360000196', razao_social: 'Empresa Teste Ltda' }];
    return [];
  };
  const client = {
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      log.push({ q, params });
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(q)) return { rows: [], rowCount: 0 };
      if (/^(INSERT|UPDATE|DELETE)/i.test(q)) {
        writes.push({ q, params });
        if (zeroRows && zeroRows.test(q)) return { rows: [], rowCount: 0 };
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
    wormPayloads: () => writes.filter((w) => w.q.startsWith('INSERT INTO frotas.audit_events')).map((w) => JSON.parse(w.params[5])),
    wormActions: () => writes.filter((w) => w.q.startsWith('INSERT INTO frotas.audit_events')).map((w) => w.params[2]),
  };
}

const mkDriver = (id, name, over = {}) => ({ id, name, cpf: '12345674821', cnh_number: '04829103847', cnh_category: 'AE', cnh_expires_at: iso(NOW + 400 * DAY), phone_whatsapp: '67999998885', status: 'ACTIVE', created_at: iso(NOW - 300 * DAY), ...over });
const VEH = { id: 'veh_1', plate: 'ABC1D23', renavam: '01234567890', uf: 'SP', model_name: 'Volvo', crlv_expires_at: iso(NOW + 100 * DAY), crlv_expires_at_source: 'INFORMADO', has_active_gravame: false, status: 'ACTIVE', legal_entity_id: 'le_1', created_at: iso(NOW - 400 * DAY) };
const ASSIGNMENTS = [
  { vehicle_id: 'veh_1', driver_id: 'drv_new', source: 'LOCAL', started_at: '2026-12-01T00:00:00.000Z', ended_at: null },
  { vehicle_id: 'veh_1', driver_id: 'drv_old', source: 'LOCAL', started_at: '2026-11-01T00:00:00.000Z', ended_at: '2026-12-01T00:00:00.000Z' },
];
const fineRow = (over = {}) => ({
  id: 'fin_1', vehicle_id: 'veh_1', plate: 'ABC1D23', ait_number: 'AIT-1', issuing_agency: 'PRF', infraction_code: null,
  description: 'Excesso', infraction_date: '2026-11-15T12:00:00.000Z', sne_deadline: null, sne_deadline_source: null,
  driver_id_deadline: iso(NOW + 10 * DAY), driver_id_deadline_source: 'INFORMADO', notification_date: null,
  original_amount_cents: 10000, sne_eligible: null, sne_eligible_source: null, admite_indicacao: true, driver_id_pending: true,
  nominated_driver_id: null, status: 'OPEN', created_at: iso(NOW - 20 * DAY), ...over,
});

// ===========================================================================
// I1 - paidAtIso retroativo nao fabrica economia AUDITADA
// ===========================================================================
const SETTLE_FINE = (over = {}) => ({
  id: 'fin_1', plate: 'ABC1D23', ait_number: 'AIT-1', original_amount_cents: 10000, sne_eligible: true, sne_eligible_source: 'INFORMADO',
  sne_deadline: iso(NOW + 5 * DAY), sne_deadline_source: 'INFORMADO', infraction_date: iso(NOW - 10 * DAY), status: 'OPEN', ...over,
});
const settle = (fine, over = {}) => {
  const f = createPool({ fineById: [fine] });
  return { f, p: settleFinePg(f.pool, 135, 'usr', 'fin_1', { mode: 'PAID_SNE', nowMs: NOW, ...over }) };
};

test('T5 I1: paidAtIso retroativo (> 10 min antes do servidor) avalia pela data informada, mas a economia nasce NAO_AUDITADA com motivo', async () => {
  // prazo SNE venceu ha 1 dia; o gestor informa que pagou ha 2 dias (dentro do prazo): elegibilidade avaliada com a data informada
  const { f, p } = settle(SETTLE_FINE({ sne_deadline: iso(NOW - DAY) }), { paidAtIso: iso(NOW - 2 * DAY) });
  const r = await p;
  assert.equal(r.paidAtIso, iso(NOW - 2 * DAY));
  assert.equal(r.auditedRescuedCents, 0, 'nada entra como AUDITADO');
  const ins = f.insertOf('audited_savings');
  assert.ok(ins, 'a economia e registrada (rastro), so que nao auditada');
  assert.match(ins.q, /'NAO_AUDITADA'/);
  assert.doesNotMatch(ins.q, /'AUDITADA'/);
  assert.match(ins.q, /audit_status_reason/);
  assert.match(ins.params.join('|'), /data de pagamento informada pelo gestor/i);
  assert.equal(ins.params[4], iso(NOW - 2 * DAY), 'occurred_at = data informada');
  assert.equal(f.updateOf('traffic_fines').params[3], iso(NOW - 2 * DAY), 'paid_at = informado');
  const worm = f.wormPayloads()[0];
  assert.equal(worm.paidAtIso, iso(NOW - 2 * DAY));
  assert.equal(worm.registeredAtIso, iso(NOW), 'a trilha guarda os dois instantes');
  assert.equal(worm.auditStatus, 'NAO_AUDITADA');
});

test('T5 I1: retroativo com prazo ja vencido na data informada nao credita; sem paidAtIso a avaliacao usa o instante do servidor', async () => {
  const fora = settle(SETTLE_FINE({ sne_deadline: iso(NOW - 3 * DAY) }), { paidAtIso: iso(NOW - 2 * DAY) });
  assert.equal((await fora.p).auditedRescuedCents, 0);
  assert.equal(fora.f.insertOf('audited_savings'), undefined, 'prazo vencido na data informada: nem rastro');

  // sem paidAtIso: prazo venceu 1h antes do servidor -> nao credita
  const semData = settle(SETTLE_FINE({ sne_deadline: iso(NOW - HOUR) }));
  assert.equal((await semData.p).auditedRescuedCents, 0);
  assert.equal(semData.f.insertOf('audited_savings'), undefined);
});

test('T5 I1: paidAtIso dentro da janela de 10 min ou ausente segue AUDITADA (comportamento anterior)', async () => {
  const perto = settle(SETTLE_FINE(), { paidAtIso: iso(NOW - 9 * MIN) });
  assert.equal((await perto.p).auditedRescuedCents, 4000);
  assert.match(perto.f.insertOf('audited_savings').q, /'AUDITADA'\)/);
  const sem = settle(SETTLE_FINE());
  assert.equal((await sem.p).auditedRescuedCents, 4000);
  assert.match(sem.f.insertOf('audited_savings').q, /'AUDITADA'\)/);
  const limite = settle(SETTLE_FINE(), { paidAtIso: iso(NOW - 11 * MIN) });
  await limite.p;
  assert.match(limite.f.insertOf('audited_savings').q, /'NAO_AUDITADA'/);
});

test('T5 I1: economia NAO_AUDITADA nao entra nos totais auditados (so conta em "nao auditadas")', async () => {
  const f = createPool({
    vehicles: [VEH], drivers: [mkDriver('drv_1', 'Um')], fines: [fineRow({ id: 'fin_1', status: 'PAID_SNE', driver_id_pending: false })],
    savings: [
      { fine_id: 'fin_1', event_type: 'SNE_DEADLINE_RESCUED', avoided_cost_cents: 4000, occurred_at: iso(NOW - DAY), audit_status: 'NAO_AUDITADA', fine_status: 'PAID_SNE' },
    ],
  });
  const ov = await getControlTowerOverviewPg(f.pool, 135, { nowMs: NOW });
  assert.equal(ov.kpis.totalAuditedEconomy, 0);
  assert.equal(ov.kpis.economiaNaoAuditadaCount, 1);
  assert.equal(ov.periodReport.blocos.economia.totalCents, 0);
  assert.equal(ov.periodReport.blocos.economia.naoAuditadasCount, 1);
});

// ===========================================================================
// I2 - corrida no aceite publico
// ===========================================================================
const TOKEN = '135.AbCdEfGhIjKlMnOpQrStUvWxYz123456';
function publicPool(over = {}, opts, extra = {}) {
  const row = {
    term_id: 'trm_1', fine_id: 'fin_1', driver_id: 'drv_1', decision: 'PENDING', expires_at: iso(NOW + 5 * DAY), driver_cpf: '12345674821',
    plate: 'ABC1D23', ait_number: 'AIT-1', original_amount_cents: 10000, admite_indicacao: true, driver_id_deadline: iso(NOW + 5 * DAY),
    driver_id_deadline_source: 'INFORMADO', fine_status: 'OPEN', nominated_driver_id: 'drv_1', created_at: iso(NOW - DAY), ...over,
  };
  return createPool({ publicTerm: [row], ...extra }, opts);
}
const accept = (pool) => decidePublicNominationPg(pool, TOKEN, { decision: 'ACCEPTED', cpfLast4: '4821', ipAddress: '1.1.1.1', userAgent: 'ua', nowMs: NOW });
const contest = (pool) => decidePublicNominationPg(pool, TOKEN, { decision: 'CONTESTED', contestReason: 'motivo', ipAddress: '1.1.1.1', userAgent: 'ua', nowMs: NOW });

test('T5 I2: o aceite trava termo e multa com FOR NO KEY UPDATE na mesma transacao e o UPDATE do termo exige PENDING e nao expirado', async () => {
  const p = publicPool();
  await accept(p.pool);
  const sel = p.log.find((l) => l.q.includes('FROM frotas.driver_nomination_terms t '));
  assert.match(sel.q, /FOR NO KEY UPDATE OF t, f$/);
  assert.equal(/FOR UPDATE/.test(sel.q), false);
  const upd = p.updateOf('driver_nomination_terms');
  assert.match(upd.q, /WHERE id = \$1 AND decision = 'PENDING' AND expires_at > NOW\(\)/);
});

test('T5 I2: se o UPDATE do termo afeta 0 linhas (outra transacao recolheu/decidiu), aborta tudo: NOT_AVAILABLE, sem economia nem WORM', async () => {
  for (const run of [accept, contest]) {
    const p = publicPool({}, { zeroRows: /^UPDATE frotas\.driver_nomination_terms/ });
    await assert.rejects(() => run(p.pool), (e) => e instanceof PublicZeroAppError && e.code === 'NOT_AVAILABLE');
    assert.equal(p.insertOf('audited_savings'), undefined, 'nenhuma economia');
    assert.deepEqual(p.wormActions(), [], 'nenhum evento de aceite/contestacao');
    assert.equal(p.updateOf('traffic_fines'), undefined, 'a multa nem e tocada');
  }
});

test('T5 I2: se o UPDATE da multa afeta 0 linhas (cancelada/paga/reindicada na corrida), aborta: sem economia nem WORM nem COMMIT', async () => {
  for (const run of [accept, contest]) {
    const p = publicPool({}, { zeroRows: /^UPDATE frotas\.traffic_fines/ });
    await assert.rejects(() => run(p.pool), (e) => e instanceof PublicZeroAppError && e.code === 'NOT_AVAILABLE');
    assert.equal(p.insertOf('audited_savings'), undefined);
    assert.deepEqual(p.wormActions(), []);
    assert.equal(p.log.some((l) => /^COMMIT/i.test(l.q)), false, 'a excecao desfaz a transacao inteira (ROLLBACK)');
  }
});

// ===========================================================================
// I3 - editar a data da infracao recalcula o condutor sugerido
// ===========================================================================
const EDIT = { plate: 'ABC1D23', aitNumber: 'AIT-1', description: 'x', originalAmountCents: 10000 };
const editPool = (fine, terms = []) => createPool({ vehicles: [VEH], assignments: ASSIGNMENTS, fineById: [fine], terms });

test('T5 I3: mudar a data da infracao (sem driverId no corpo, multa OPEN, sem termo aceito) recalcula o condutor e recolhe links PENDING', async () => {
  const f = editPool({ status: 'OPEN', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: 'drv_old' });
  await updateFinePg(f.pool, 135, 'usr', 'fin_1', { ...EDIT, infractionDateIso: '2026-12-05T12:00:00.000Z' });
  const u = f.updateOf('traffic_fines');
  assert.equal(u.params[22], true, 'condutor passa a ser gravado');
  assert.equal(u.params[23], 'drv_new', 'quem dirigia em 05/12');
  const q = f.log.find((l) => l.q.includes('FROM frotas.vehicle_driver_assignments'));
  assert.deepEqual(q.params, ['veh_1', '2026-12-05T12:00:00.000Z']);
  const rev = f.updateOf('driver_nomination_terms');
  assert.match(rev.q, /SET expires_at = NOW\(\)/);
  assert.match(rev.q, /fine_id = \$1 AND decision = 'PENDING'/);
  assert.deepEqual(rev.params, ['fin_1']);
  assert.equal(f.writes.some((w) => /^DELETE/.test(w.q)), false);
});

test('T5 I3: data fora de qualquer atribuicao recalcula para "sem condutor" (null); data igual nao mexe em nada', async () => {
  const f = editPool({ status: 'OPEN', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: 'drv_old' });
  await updateFinePg(f.pool, 135, 'usr', 'fin_1', { ...EDIT, infractionDateIso: '2026-10-05T12:00:00.000Z' });
  assert.deepEqual([f.updateOf('traffic_fines').params[22], f.updateOf('traffic_fines').params[23]], [true, null]);

  const same = editPool({ status: 'OPEN', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: 'drv_old' });
  await updateFinePg(same.pool, 135, 'usr', 'fin_1', { ...EDIT, infractionDateIso: '2026-11-15T12:00:00.000Z' });
  assert.equal(same.updateOf('traffic_fines').params[22], false);
  assert.equal(same.updateOf('driver_nomination_terms'), undefined);
});

test('T5 I3: com driverId no corpo vale o escolhido; multa nao OPEN ou com termo ACCEPTED nao recalcula', async () => {
  const body = { ...EDIT, infractionDateIso: '2026-12-05T12:00:00.000Z' };
  const esc = editPool({ status: 'OPEN', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: 'drv_old' });
  await updateFinePg(esc.pool, 135, 'usr', 'fin_1', { ...body, driverId: 'drv_escolhido' });
  assert.deepEqual([esc.updateOf('traffic_fines').params[22], esc.updateOf('traffic_fines').params[23]], [true, 'drv_escolhido']);
  assert.equal(esc.log.some((l) => l.q.includes('vehicle_driver_assignments')), false);

  const nom = editPool({ status: 'DRIVER_NOMINATED', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: 'drv_old' });
  await updateFinePg(nom.pool, 135, 'usr', 'fin_1', body);
  assert.equal(nom.updateOf('traffic_fines').params[22], false);
  assert.equal(nom.updateOf('driver_nomination_terms'), undefined);

  const aceito = editPool({ status: 'OPEN', infraction_date: '2026-11-15T12:00:00.000Z', nominated_driver_id: 'drv_old' }, [{ id: 't', driver_id: 'drv_old', decision: 'ACCEPTED', expires_at: iso(NOW + DAY) }]);
  await updateFinePg(aceito.pool, 135, 'usr', 'fin_1', body);
  assert.equal(aceito.updateOf('traffic_fines').params[22], false);
  assert.equal(aceito.updateOf('driver_nomination_terms'), undefined);
});

// ===========================================================================
// I4 - confirmar indicacao so com link PENDING valido do condutor atual
// ===========================================================================
const confirmPool = (terms, fine = {}) =>
  createPool({ fineById: [fineRow({ nominated_driver_id: 'drv_2', ...fine })], driverById: [mkDriver('drv_2', 'Dois')], terms });
const T = (over) => ({ id: 'trm_x', fine_id: 'fin_1', driver_id: 'drv_2', decision: 'PENDING', expires_at: iso(NOW + DAY), ...over });

test('T5 I4: confirmar recusa (409) termo de outro condutor, termo recolhido (expirado) ou ausencia de termo; nada e gravado', async () => {
  for (const terms of [[T({ driver_id: 'drv_1' })], [T({ expires_at: iso(NOW - 1000) })], []]) {
    const f = confirmPool(terms);
    await assert.rejects(
      () => confirmDriverNominationPg(f.pool, 135, 'usr', 'fin_1', {}),
      (e) => e instanceof FineFlowBlockedError && e.statusCode === 409 && /nao ha link valido para o condutor atual; reenvie/i.test(e.message),
    );
    assert.equal(f.writes.length, 0, 'recusou antes de gravar qualquer coisa');
  }
});

test('T5 I4: o termo e buscado por multa + condutor atual + PENDING + nao expirado; nunca se cria termo ACCEPTED do nada', async () => {
  const f = confirmPool([T({})]);
  await confirmDriverNominationPg(f.pool, 135, 'usr', 'fin_1', {});
  const sel = f.log.find((l) => l.q.includes('FROM frotas.driver_nomination_terms'));
  assert.match(sel.q, /fine_id = \$1 AND driver_id = \$2 AND decision = 'PENDING' AND expires_at > NOW\(\)/);
  assert.deepEqual(sel.params, ['fin_1', 'drv_2']);
  assert.equal(f.insertOf('driver_nomination_terms'), undefined);
  assert.equal(f.updateOf('driver_nomination_terms').params[0], 'trm_x');
});

test('T5 I4: cpf_last4_verified so e TRUE se o cpfLast4 foi informado e conferido', async () => {
  const sem = confirmPool([T({})]);
  await confirmDriverNominationPg(sem.pool, 135, 'usr', 'fin_1', {});
  const us = sem.updateOf('driver_nomination_terms');
  assert.match(us.q, /cpf_last4_verified = \$5/);
  assert.equal(us.params[4], false);

  const com = confirmPool([T({})]);
  await confirmDriverNominationPg(com.pool, 135, 'usr', 'fin_1', { cpfLast4: '4821' });
  assert.equal(com.updateOf('driver_nomination_terms').params[4], true);

  const errado = confirmPool([T({})]);
  await assert.rejects(() => confirmDriverNominationPg(errado.pool, 135, 'usr', 'fin_1', { cpfLast4: '0000' }), /nao conferem/);
  assert.equal(errado.writes.length, 0);
});

// ===========================================================================
// I5 - auto cancelado nao soma economia
// ===========================================================================
test('T5 I5: economia AUDITADA de multa CANCELLED fica fora da Torre e do periodo; a leitura exclui (nada e apagado)', async () => {
  const sav = (fine_id, fine_status, cents) => ({ fine_id, event_type: 'NIC_AVOIDED_BY_NOMINATION', avoided_cost_cents: cents, occurred_at: iso(NOW - DAY), audit_status: 'AUDITADA', fine_status });
  const f = createPool({
    vehicles: [VEH], drivers: [mkDriver('drv_1', 'Um')],
    fines: [fineRow({ id: 'canc', status: 'CANCELLED', driver_id_pending: false, nominated_driver_id: 'drv_1' }), fineRow({ id: 'nom', status: 'DRIVER_NOMINATED', driver_id_pending: false, nominated_driver_id: 'drv_1' })],
    savings: [sav('canc', 'CANCELLED', 20000), sav('nom', 'DRIVER_NOMINATED', 5000)],
  });
  const ov = await getControlTowerOverviewPg(f.pool, 135, { nowMs: NOW });
  assert.equal(ov.kpis.totalAuditedEconomy, 50, 'so os R$ 50 da multa nao cancelada');
  assert.equal(ov.periodReport.blocos.economia.totalCents, 5000);
  const q = f.log.find((l) => l.q.includes('FROM frotas.audited_savings')).q;
  assert.match(q, /f\.status <> 'CANCELLED'/);
  assert.equal(f.writes.length, 0, 'leitura nao grava nada');
});

test('T5 I5: o dominio do periodo tambem ignora economia de multa cancelada (defesa independente do SQL)', () => {
  const fine = (id, status) => ({ id, status, plate: 'AAA1A11', aitNumber: id, infractionDate: iso(NOW - 3 * DAY), originalCents: 10000, driverIdPending: false, admiteIndicacao: true, sneEligible: null, driverIdDeadline: toDeadline(null, null), sneDeadline: toDeadline(null, null), driverId: null });
  const saving = (fineId) => ({ fineId, eventType: 'NIC_AVOIDED_BY_NOMINATION', avoidedCents: 20000, occurredAt: iso(NOW - DAY), auditStatus: 'AUDITADA' });
  const r = buildPeriodReport({
    nowMs: NOW, period: resolveTowerPeriod({ period: '30d' }, NOW),
    fines: [fine('canc', 'CANCELLED'), fine('ok', 'DRIVER_NOMINATED')], savings: [saving('canc'), saving('ok')], drivers: [], vehicles: [],
  });
  assert.equal(r.blocos.economia.totalCents, 20000);
});

// ===========================================================================
// I6 - driver_id_pending acompanha o status; alerta NIC usa a definicao unica
// ===========================================================================
test('T5 I6: toda gravacao de status acompanha driver_id_pending (OPEN/UNMATCHED_PLATE = true; resto = false); sem status, preserva', async () => {
  const f = createPool({ vehicles: [VEH], fineById: [{ status: 'OPEN' }] });
  await updateFinePg(f.pool, 135, 'usr', 'fin_1', { ...EDIT, status: 'DRIVER_CONTESTED' });
  const q = f.updateOf('traffic_fines').q;
  assert.match(q, /driver_id_pending = CASE WHEN \$25::text IS NULL THEN driver_id_pending ELSE \$25::text IN \('OPEN', 'UNMATCHED_PLATE'\) END/);
  const sem = createPool({ vehicles: [VEH] });
  await updateFinePg(sem.pool, 135, 'usr', 'fin_1', EDIT);
  assert.equal(sem.updateOf('traffic_fines').params[24], null, 'sem status = o CASE preserva driver_id_pending');

  // transicoes que encerram a multa fora da edicao tambem apagam o pendente (estatico)
  const pub = read('apps/api/src/infra/public-zero-app-pg.ts');
  const ct = read('apps/api/src/infra/control-tower-pg.ts');
  const fo = read('apps/api/src/infra/fleet-operations-pg.ts');
  assert.match(pub, /SET status = 'DRIVER_CONTESTED',\s*driver_id_pending = FALSE/);
  assert.match(ct, /SET status = 'DRIVER_CONTESTED',\s*driver_id_pending = FALSE/);
  assert.match(fo, /SET status = \$2,\s*driver_id_pending = FALSE/);
});

test('T5 I6: o motor de alertas usa isOpenNicRiskStatus: UNMATCHED_PLATE com driver_id_pending falso alerta; contestada com pendente "preso" nao alerta', async () => {
  const mk = (id, status, pending) => ({
    id, plate: 'ABC1D23', ait_number: id, driver_id_deadline: iso(NOW - 30 * MIN), driver_id_deadline_source: 'INFORMADO',
    sne_deadline: null, sne_deadline_source: null, driver_id_pending: pending, status,
  });
  const f = createPool({ fines: [mk('placa', 'UNMATCHED_PLATE', false), mk('contestada', 'DRIVER_CONTESTED', true), mk('aberta', 'OPEN', false)] });
  const out = await runAlertSweepForTenantPg(f.pool, 135, 'usr', { dryRun: true, nowMs: NOW });
  const ids = out.candidates.filter((c) => c.category === 'NIC_72H').map((c) => c.entityId).sort();
  assert.deepEqual(ids, ['aberta', 'placa']);
  const fineSql = f.log.find((l) => /FROM frotas\.traffic_fines/.test(l.q) && /driver_id_pending/.test(l.q));
  assert.match(fineSql.q, /'UNMATCHED_PLATE'/, 'a consulta do motor traz UNMATCHED_PLATE');
});

// ===========================================================================
// C1 - portao da aba antiga tambem em PUT drivers/vehicles
// ===========================================================================
test('T5 C1: PUT /drivers/:id e PUT /vehicles/:id exigem o cabecalho X-Frotas-App-Version (409 APP_DESATUALIZADO)', () => {
  assert.equal(hasAppVersionHeader({ headers: { 'x-frotas-app-version': '1.1.0' } }), true);
  assert.equal(hasAppVersionHeader({ headers: {} }), false);
  assert.equal(hasAppVersionHeader({ headers: { 'x-frotas-app-version': '  ' } }), false);
  const srv = read('apps/api/src/server.ts');
  for (const marker of ["if (method === 'PUT' && vehicleIdMatch) {", "if (method === 'PUT' && driverIdMatch) {"]) {
    const at = srv.indexOf(marker);
    assert.ok(at > 0, marker);
    assert.match(srv.slice(at, at + 400), /!hasAppVersionHeader\(req\)[\s\S]{0,80}sendJson\(res, 409, \{ error: STALE_APP_VERSION_MESSAGE, code: 'APP_DESATUALIZADO' \}/);
  }
});

// ===========================================================================
// C2 - mensagens do link publico
// ===========================================================================
function previewPool({ expiresMs, deadlineMs, newerPending = false }) {
  const row = {
    term_id: 'trm_1', fine_id: 'fin_1', created_at: iso(NOW - 3 * DAY), decision: 'PENDING', expires_at: iso(expiresMs), term_hash_sha256: null, signed_at_ntp: null, contest_reason: null,
    company_name: 'Empresa', driver_name: 'Carlos Mendes', plate: 'ABC1D23', ait_number: 'A', issuing_agency: 'PRF', description: 'x',
    infraction_date: '2026-12-01T12:00:00Z', driver_id_deadline: deadlineMs == null ? null : iso(deadlineMs), original_amount_cents: 10000,
    sne_eligible: null, admite_indicacao: true, fine_status: 'OPEN', nominated_driver_id: 'drv_1', term_driver_id: 'drv_1',
  };
  const client = {
    async query(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      if (/FROM frotas\.driver_nomination_terms t /.test(q)) return { rows: [row], rowCount: 1 };
      if (/FROM frotas\.driver_nomination_terms/.test(q)) {
        assert.match(q, /decision = 'PENDING'/);
        return { rows: newerPending ? [{ id: 'trm_2' }] : [], rowCount: newerPending ? 1 : 0 };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  return { pool: { async connect() { return client; } } };
}
const preview = (o) => getPublicNominationPreviewPg(previewPool(o).pool, TOKEN, NOW);

test('T5 C2: link publico distingue "substituido por um novo", "prazo encerrado" e "link expirado"', async () => {
  const subst = await preview({ expiresMs: NOW - HOUR, deadlineMs: NOW + 5 * DAY, newerPending: true });
  assert.equal(subst.unavailableReason, 'LINK_SUBSTITUIDO');
  assert.match(subst.unavailableMessage, /substituido por um mais recente/);

  const prazo = await preview({ expiresMs: NOW - HOUR, deadlineMs: NOW - HOUR });
  assert.equal(prazo.unavailableReason, 'PRAZO_LEGAL_ENCERRADO');
  assert.match(prazo.unavailableMessage, /prazo legal/);

  const exp = await preview({ expiresMs: NOW - HOUR, deadlineMs: NOW + 5 * DAY, newerPending: false });
  assert.equal(exp.unavailableReason, 'LINK_EXPIRADO');
  assert.match(exp.unavailableMessage, /expirou/);
  assert.notEqual(exp.unavailableMessage, subst.unavailableMessage);
  assert.notEqual(exp.unavailableMessage, prazo.unavailableMessage);

  const vivo = await preview({ expiresMs: NOW + DAY, deadlineMs: NOW + 5 * DAY });
  assert.equal(vivo.unavailableReason, null);
});

test('T5 C2: o aceite devolve a mesma distincao (NOT_AVAILABLE substituido; EXPIRED prazo; EXPIRED link expirado)', async () => {
  const run = (over, extra) => accept(publicPool(over, undefined, extra).pool);
  await assert.rejects(() => run({ expires_at: iso(NOW - 1000) }, { terms: [{ id: 'trm_2', decision: 'PENDING' }] }), (e) => e.code === 'NOT_AVAILABLE' && /substituido/.test(e.message));
  await assert.rejects(() => run({ expires_at: iso(NOW - 1000), driver_id_deadline: iso(NOW - 1000) }), (e) => e.code === 'EXPIRED' && /prazo legal/.test(e.message));
  await assert.rejects(() => run({ expires_at: iso(NOW - 1000) }), (e) => e.code === 'EXPIRED' && /expirou/.test(e.message));
});

// ===========================================================================
// C3 - simulador SERPRO so em development/test
// ===========================================================================
test('T5 C3: simulador SERPRO so com NODE_ENV development ou test; qualquer outro valor (inclusive ausente) bloqueia com 404', () => {
  assert.equal(isSerproSimulatorAllowed('development'), true);
  assert.equal(isSerproSimulatorAllowed('test'), true);
  for (const v of ['production', 'staging', 'prod', '', undefined, 'Development']) assert.equal(isSerproSimulatorAllowed(v), false, String(v));
  const srv = read('apps/api/src/server.ts');
  const at = srv.indexOf("pathname === '/api/v1/serpro/simulate-webhook'");
  assert.match(srv.slice(at, at + 500), /!isSerproSimulatorAllowed\(process\.env\.NODE_ENV\)[\s\S]{0,120}sendJson\(res, 404/);
});

// ===========================================================================
// C4 - buildId com sufixo -dirty / timestamp sem git
// ===========================================================================
test('T5 C4: buildId ganha -dirty com alteracoes nao commitadas; sem git usa o timestamp do build, nunca "sem-git"', () => {
  const T0 = '2026-12-11T15:00:00.000Z';
  const run = (map) => (cmd) => {
    if (!(cmd in map)) throw new Error('sem git');
    return map[cmd];
  };
  assert.equal(resolveBuildId(run({ 'git rev-parse --short HEAD': 'abc1234\n', 'git status --porcelain --untracked-files=no': '' }), T0), 'abc1234');
  assert.equal(resolveBuildId(run({ 'git rev-parse --short HEAD': 'abc1234\n', 'git status --porcelain --untracked-files=no': ' M a.ts\n' }), T0), 'abc1234-dirty');
  const semGit = resolveBuildId(run({}), T0);
  assert.equal(semGit, 'build-20261211T150000Z');
  assert.doesNotMatch(semGit, /sem-git/);
  const vite = read('apps/web/vite.config.ts');
  assert.match(vite, /resolveBuildId/);
  assert.equal(/sem-git/.test(vite), false);
});
