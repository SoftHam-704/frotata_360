/**
 * Fase T2 (war game v5) — API da Torre sobre o dominio: sem prazo padrao, origem do prazo, cabimento da NIC,
 * sem condutor, link com validade de fonte, credito so pelas funcoes do T1, CPF mascarado, periodo real sem fator,
 * webhook e-Frotas nao integrado, formulario de multas sem valores pre-preenchidos e migration 014.
 * Fontes: project-war-game/specs/TF-fontes-juridicas.md e war-game-v5-addendum-01. Nenhum banco real e usado.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { computeWebhookHmac } from '../../apps/api/src/infra/security.ts';
import {
  FineFlowBlockedError,
  confirmDriverNominationPg,
  createFinePg,
  dispatchZeroAppLinkPg,
  getControlTowerOverviewPg,
  listDriversPg,
  listFinesPg,
} from '../../apps/api/src/infra/control-tower-pg.ts';
import {
  TowerPeriodError,
  buildPeriodReport,
  deadlineView,
  resolveTowerPeriod,
} from '../../apps/api/src/infra/control-tower-domain.ts';
import { decidePublicNominationPg } from '../../apps/api/src/infra/public-zero-app-pg.ts';
import { runAlertSweepForTenantPg } from '../../apps/api/src/infra/alert-engine-pg.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const NOW = Date.parse('2026-12-11T15:00:00Z'); // 12:00 em Sao Paulo
const HOUR = 3_600_000;
const DAY = 86_400_000;

// ---------------------------------------------------------------------------
// Pool falso por tabela (capta tudo que e escrito; nenhuma conexao real)
// ---------------------------------------------------------------------------
function createRowsPool(tables = {}) {
  const log = [];
  const writes = [];
  const rowsFor = (q) => {
    if (q.includes('FROM frotas.empresa')) return tables.empresa ?? [{ id: 135, cnpj: '55360360000196', razao_social: 'Empresa Teste Ltda' }];
    if (q.includes('FROM frotas.vehicles WHERE plate')) return (tables.vehicles ?? []).slice(0, 1);
    if (q.includes('FROM frotas.vehicles')) return tables.vehicles ?? [];
    if (q.includes('FROM frotas.drivers WHERE id')) return tables.driverById ?? tables.drivers ?? [];
    if (q.includes('FROM frotas.drivers')) return tables.drivers ?? [];
    if (q.includes('FROM frotas.vehicle_driver_assignments')) return tables.assignments ?? [];
    if (q.includes('FROM frotas.traffic_fines WHERE id')) return tables.fineById ?? [];
    if (q.includes('FROM frotas.traffic_fines')) return tables.fines ?? [];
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
      log.push(q);
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(q)) return { rows: [], rowCount: 0 };
      if (/^(INSERT|UPDATE|DELETE)/i.test(q)) {
        writes.push({ q, params });
        return { rows: [], rowCount: 1 };
      }
      return { rows: rowsFor(q), rowCount: 1 };
    },
    release() {},
  };
  return {
    pool: { async connect() { return client; }, async query(s, p) { return client.query(s, p); } },
    log,
    writes,
    insertOf: (table) => writes.find((w) => w.q.startsWith(`INSERT INTO frotas.${table}`)),
    savingsInserts: () => writes.filter((w) => w.q.startsWith('INSERT INTO frotas.audited_savings')),
  };
}

const iso = (ms) => new Date(ms).toISOString();

// ---------------------------------------------------------------------------
// 1. Periodo real (D-47): 30d / 90d / ano em dia civil de Sao Paulo, sem fator
// ---------------------------------------------------------------------------
test('T2 periodo: 30d, 90d e ano em dias civis de Sao Paulo (extremos inclusivos); from/to e validado', () => {
  const p30 = resolveTowerPeriod({ period: '30d' }, NOW);
  assert.deepEqual([p30.from, p30.to, p30.days], ['2026-11-12', '2026-12-11', 30]);
  const p90 = resolveTowerPeriod({ period: '90d' }, NOW);
  assert.deepEqual([p90.from, p90.to, p90.days], ['2026-09-13', '2026-12-11', 90]);
  const py = resolveTowerPeriod({ period: 'year' }, NOW);
  assert.deepEqual([py.from, py.to, py.days], ['2026-01-01', '2026-12-11', 345]);
  assert.equal(resolveTowerPeriod({ period: 'ano' }, NOW).from, '2026-01-01');
  assert.equal(resolveTowerPeriod({}, NOW).rotulo, '30d', 'sem parametro = 30d (nada de "tudo")');
  // 23:30 em Sao Paulo ainda e o dia 10, embora seja dia 11 em UTC
  assert.equal(resolveTowerPeriod({ period: '30d' }, Date.parse('2026-12-11T02:30:00Z')).to, '2026-12-10');
  const custom = resolveTowerPeriod({ from: '2026-10-01', to: '2026-10-31' }, NOW);
  assert.deepEqual([custom.from, custom.to, custom.days, custom.rotulo], ['2026-10-01', '2026-10-31', 31, 'personalizado']);
  assert.throws(() => resolveTowerPeriod({ from: '2026-10-31', to: '2026-10-01' }, NOW), TowerPeriodError);
  assert.throws(() => resolveTowerPeriod({ from: '2026-10-01' }, NOW), TowerPeriodError);
  assert.throws(() => resolveTowerPeriod({ period: '7d' }, NOW), TowerPeriodError);
});

function fineFact(over) {
  return {
    id: 'f',
    plate: 'AAA1A11',
    aitNumber: 'AIT',
    infractionDate: iso(NOW - 2 * DAY),
    originalCents: 10000,
    status: 'OPEN',
    driverIdPending: true,
    admiteIndicacao: true,
    sneEligible: true,
    driverIdDeadline: { at: iso(NOW + 10 * DAY), source: 'INFORMADO' },
    sneDeadline: { at: null, source: null },
    driverId: 'd1',
    ...over,
  };
}

test('T2 periodo: KPIs, ranking e serie vem das linhas do periodo, sem fator 0,36 / 3,45', () => {
  const fines = [
    fineFact({ id: 'a1', infractionDate: iso(NOW - 2 * DAY), originalCents: 10000 }),
    fineFact({ id: 'a2', infractionDate: iso(NOW - 10 * DAY), originalCents: 20000, plate: 'BBB2B22' }),
    fineFact({ id: 'a3', infractionDate: iso(NOW - 20 * DAY), originalCents: 30000 }),
    fineFact({ id: 'b1', infractionDate: iso(NOW - 45 * DAY), originalCents: 5000 }),
    fineFact({ id: 'b2', infractionDate: iso(NOW - 80 * DAY), originalCents: 7000 }),
    fineFact({ id: 'y1', infractionDate: '2026-02-15', originalCents: 9000 }),
    fineFact({ id: 'old', infractionDate: '2025-12-31', originalCents: 99999 }), // ano anterior: fora de todos
  ];
  const savings = [
    { fineId: 'a1', eventType: 'NIC_AVOIDED_BY_NOMINATION', avoidedCents: 20000, occurredAt: iso(NOW - DAY), auditStatus: 'AUDITADA' },
    { fineId: 'b1', eventType: 'SNE_DEADLINE_RESCUED', avoidedCents: 2000, occurredAt: iso(NOW - 45 * DAY), auditStatus: 'AUDITADA' },
    { fineId: 'old', eventType: 'NIC_AVOIDED_BY_NOMINATION', avoidedCents: 77777, occurredAt: iso(NOW - 3 * DAY), auditStatus: 'NAO_AUDITADA' },
  ];
  const base = { nowMs: NOW, fines, savings, drivers: [{ id: 'd1', name: 'Carlos', cnhExpiresAt: iso(NOW + 100 * DAY) }], vehicles: [] };
  const r30 = buildPeriodReport({ ...base, period: resolveTowerPeriod({ period: '30d' }, NOW) });
  const r90 = buildPeriodReport({ ...base, period: resolveTowerPeriod({ period: '90d' }, NOW) });
  const ry = buildPeriodReport({ ...base, period: resolveTowerPeriod({ period: 'year' }, NOW) });

  assert.equal(r30.blocos.multas.total, 3);
  assert.equal(r30.blocos.multas.valorOriginalCents, 60000);
  assert.equal(r90.blocos.multas.total, 5);
  assert.equal(r90.blocos.multas.valorOriginalCents, 72000);
  assert.equal(ry.blocos.multas.total, 6);
  assert.equal(ry.blocos.multas.valorOriginalCents, 81000);
  // o valor do periodo maior NAO e o do menor vezes um fator: e a soma das linhas
  assert.notEqual(r90.blocos.multas.valorOriginalCents, Math.round(r30.blocos.multas.valorOriginalCents / 0.36));
  assert.notEqual(ry.blocos.multas.valorOriginalCents, Math.round(r90.blocos.multas.valorOriginalCents * 3.45));

  // economia AUDITADA entra; a NAO_AUDITADA aparece em contagem propria, sem somar
  assert.equal(r30.blocos.economia.nicCents, 20000);
  assert.equal(r30.blocos.economia.sneCents, 0);
  assert.equal(r30.blocos.economia.naoAuditadasCount, 1);
  assert.equal(r90.blocos.economia.sneCents, 2000);
  assert.equal(r90.blocos.economia.totalCents, 22000);

  // ranking por placa e serie mensal a partir das linhas
  const plates = r30.blocos.rankingPlacas.itens;
  assert.deepEqual(plates.map((p) => [p.plate, p.multas, p.custoCents]), [['AAA1A11', 2, 40000], ['BBB2B22', 1, 20000]]);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  assert.equal(sum(ry.blocos.serieMensal.itens.map((m) => m.valorOriginalCents)), ry.blocos.multas.valorOriginalCents);
  assert.equal(ry.blocos.serieMensal.itens.length, 12);
  assert.equal(ry.blocos.serieMensal.itens[1].valorOriginalCents, 9000); // fevereiro
  assert.equal(r30.blocos.serieMensal.itens.length, 2); // nov/26 e dez/26

  // fonte / formula / periodo em todo bloco (padrao do /renave-dealer/panel)
  for (const [name, b] of Object.entries(ry.blocos)) {
    assert.ok(b.fonte && b.formula && b.periodo, `bloco ${name} sem fonte/formula/periodo`);
    assert.equal(typeof b.semDado, 'number', `bloco ${name} sem contagem de sem dado`);
  }
  assert.equal(ry.periodo.fuso, 'America/Sao_Paulo');
});

test('T2 NIC e prazos: admite_indicacao nulo fica fora do risco COM contagem; prazo nulo e a confirmar nunca somem; vencido separado de urgente', () => {
  const fines = [
    fineFact({ id: 'sim', admiteIndicacao: true, originalCents: 10000 }),
    fineFact({ id: 'nulo', admiteIndicacao: null, originalCents: 50000 }),
    fineFact({ id: 'nao', admiteIndicacao: false, originalCents: 70000 }),
    fineFact({ id: 'semprazo', driverIdDeadline: { at: null, source: null } }),
    fineFact({ id: 'legado', driverIdDeadline: { at: iso(NOW + 24 * HOUR), source: 'LEGADO_PADRAO' } }),
    fineFact({ id: 'vencido', driverIdDeadline: { at: iso(NOW - HOUR), source: 'INFORMADO' } }),
    fineFact({ id: 'urgente', driverIdDeadline: { at: iso(NOW + 5 * HOUR), source: 'NOTIFICACAO' } }),
    fineFact({ id: 'noprazo', driverIdDeadline: { at: iso(NOW + 100 * HOUR), source: 'NOTIFICACAO' } }),
  ];
  const rep = buildPeriodReport({
    nowMs: NOW,
    period: resolveTowerPeriod({ period: '30d' }, NOW),
    fines,
    savings: [],
    drivers: [],
    vehicles: [],
  });
  const nic = rep.blocos.riscoNic;
  // sim(10000) + 5 multas com admite true e valor 10000 (semprazo, legado, vencido, urgente, noprazo) = 6 x 20000
  assert.equal(nic.exposicaoNicCents, 6 * 20000);
  assert.equal(nic.multasComRisco, 6);
  assert.equal(nic.multasNaoCabe, 1);
  assert.deepEqual(nic.multasSemDadoIds, ['nulo']);
  assert.equal(nic.semDado, 1);

  const pz = rep.blocos.prazos;
  assert.deepEqual(pz.desconhecido.ids, ['semprazo']);
  assert.deepEqual(pz.aConfirmar.ids, ['legado']);
  assert.deepEqual(pz.vencido.ids, ['vencido']);
  assert.deepEqual(pz.urgente.ids, ['urgente']);
  assert.ok(pz.noPrazo.ids.includes('noprazo'));
  assert.equal(pz.semDado, 2);

  // a visao por prazo: LEGADO = "prazo a confirmar", sem horas; nulo = "prazo desconhecido"
  assert.equal(deadlineView(null, null, NOW).label, 'prazo desconhecido');
  assert.equal(deadlineView(iso(NOW + 24 * HOUR), null, NOW).label, 'prazo desconhecido', 'prazo sem origem nao e prazo');
  const leg = deadlineView(iso(NOW + 24 * HOUR), 'LEGADO_PADRAO', NOW);
  assert.equal(leg.label, 'prazo a confirmar');
  assert.equal(leg.hoursLeft, null);
  assert.equal(deadlineView(iso(NOW - HOUR), 'INFORMADO', NOW).label, 'vencido');
  assert.equal(deadlineView(iso(NOW + 5 * HOUR), 'INFORMADO', NOW).label, 'urgente');
});

test('T2 ranking por motorista: sem condutor fica em grupo proprio, nunca atribuido a motorista; sem pontos', () => {
  const rep = buildPeriodReport({
    nowMs: NOW,
    period: resolveTowerPeriod({ period: '30d' }, NOW),
    fines: [
      fineFact({ id: '1', driverId: 'd1', originalCents: 10000 }),
      fineFact({ id: '2', driverId: 'd1', originalCents: 5000 }),
      fineFact({ id: '3', driverId: null, originalCents: 30000 }),
    ],
    savings: [],
    drivers: [{ id: 'd1', name: 'Carlos', cnhExpiresAt: null }],
    vehicles: [],
  });
  const rk = rep.blocos.rankingMotoristas;
  assert.deepEqual(rk.itens, [{ driverId: 'd1', nome: 'Carlos', multas: 2, custoCents: 15000 }]);
  assert.deepEqual(rk.semCondutor, { multas: 1, custoCents: 30000 });
  assert.ok(rk.itens.every((i) => !('pontos' in i) && !('points' in i) && !('cnhPoints' in i)));
  // CNH sem data = sem dado, fora da conta
  assert.equal(rep.blocos.saude.componentes.cnhEmDia.semDado, 1);
  assert.equal(rep.blocos.saude.componentes.cnhEmDia.percent, null);
});

// ---------------------------------------------------------------------------
// 2. Criacao de multa: sem prazo padrao, origem gravada
// ---------------------------------------------------------------------------
const FINE_BASE = {
  plate: 'ABC1D23',
  aitNumber: 'prf-1',
  issuingAgency: 'PRF',
  description: 'Excesso de velocidade',
  originalAmountCents: 19523,
  infractionDateIso: '2026-12-01T13:00:00-03:00',
};

test('T2 createFinePg: sem prazo informado nem notificacao grava nulo + origem nula (nada de 48 h / 5 d / TRUE)', async () => {
  const fake = createRowsPool();
  const out = await createFinePg(fake.pool, 135, 'usr', { ...FINE_BASE });
  const ins = fake.insertOf('traffic_fines');
  assert.ok(ins, 'multa nao gravada');
  const sql = ins.q;
  assert.equal(/TRUE, TRUE/.test(sql), false, 'sne_eligible nao pode ser TRUE fixo no SQL');
  const p = ins.params;
  // [9]=notification_date [10]=sne_deadline [11]=sne_source [12]=driver_deadline [13]=driver_source [15]=sne_eligible [17]=admite
  assert.equal(p[9], null);
  assert.equal(p[10], null);
  assert.equal(p[11], null);
  assert.equal(p[12], null);
  assert.equal(p[13], null);
  assert.equal(p[15], null);
  assert.equal(p[16], null);
  assert.equal(p[17], null);
  assert.equal(p[6], null, 'sem codigo de infracao informado nao grava 745-50');
  assert.deepEqual(out.nominationDeadline, { at: null, source: null });
  assert.equal(out.sneEligible, null);
  assert.equal(out.admiteIndicacao, null);
});

test('T2 createFinePg: origem gravada (NOTIFICACAO calculada pelo dominio, INFORMADO como dia civil SP) e tri-estado', async () => {
  const f1 = createRowsPool();
  const a = await createFinePg(f1.pool, 135, 'usr', { ...FINE_BASE, notificationDate: '2026-12-01', admiteIndicacao: true, sneEligible: false });
  // 2026-12-01 + 30 dias = 2026-12-31, fim do dia civil SP = 2027-01-01T02:59:59.999Z
  assert.equal(a.nominationDeadline.source, 'NOTIFICACAO');
  assert.equal(a.nominationDeadline.at, '2027-01-01T02:59:59.999Z');
  const p1 = f1.insertOf('traffic_fines').params;
  assert.equal(p1[9], '2026-12-01');
  assert.equal(p1[13], 'NOTIFICACAO');
  assert.equal(p1[15], false);
  assert.equal(p1[16], 'INFORMADO');
  assert.equal(p1[17], true);

  const f2 = createRowsPool();
  const b = await createFinePg(f2.pool, 135, 'usr', { ...FINE_BASE, driverIdDeadlineIso: '2026-12-20', sneDeadlineIso: '2026-12-15', notificationDate: '2026-12-01' });
  // prazo da NA prevalece sobre o calculado; 'YYYY-MM-DD' e o fim do dia civil de Sao Paulo (nunca meia-noite UTC)
  assert.equal(b.nominationDeadline.source, 'INFORMADO');
  assert.equal(b.nominationDeadline.at, '2026-12-21T02:59:59.999Z');
  assert.equal(b.sneDeadline.source, 'INFORMADO');
  assert.equal(b.sneDeadline.at, '2026-12-16T02:59:59.999Z');
});

test('T2 createFinePg: data da infracao e orgao autuador sao obrigatorios (nada de "agora" nem orgao generico)', async () => {
  const fake = createRowsPool();
  await assert.rejects(() => createFinePg(fake.pool, 135, 'usr', { ...FINE_BASE, infractionDateIso: undefined }), /obrigatori/i);
  await assert.rejects(() => createFinePg(fake.pool, 135, 'usr', { ...FINE_BASE, issuingAgency: '  ' }), /obrigatori/i);
  await assert.rejects(() => createFinePg(fake.pool, 135, 'usr', { ...FINE_BASE, notificationDate: '01/12/2026' }), /invalida/i);
  assert.equal(fake.insertOf('traffic_fines'), undefined);
});

// ---------------------------------------------------------------------------
// 3. C2 e A9: sem condutor bloqueia; link vale ate o prazo legal de fonte
// ---------------------------------------------------------------------------
function dispatchPool({ fine, driver = { name: 'Carlos Mendes', phone_whatsapp: null }, assignments = [] }) {
  return createRowsPool({ fineById: [fine], assignments, driverById: [driver], drivers: [{ id: 'primeiro', name: 'Primeiro da empresa' }] });
}
const FINE_ROW = {
  id: 'fin_1',
  vehicle_id: 'veh_1',
  nominated_driver_id: 'drv_1',
  plate: 'ABC1D23',
  ait_number: 'PRF-1',
  // T5 (M5): o envio do link exige multa em aberto; infraction_date alimenta a sugestao pela data da infracao (A1)
  status: 'OPEN',
  admite_indicacao: true,
  infraction_date: iso(Date.now() - 3 * DAY),
  driver_id_deadline: iso(Date.now() + 10 * DAY),
  driver_id_deadline_source: 'INFORMADO',
};

test('T2 C2: multa sem condutor bloqueia o envio do link e NAO usa o primeiro motorista da empresa', async () => {
  const fake = dispatchPool({ fine: { ...FINE_ROW, nominated_driver_id: null }, assignments: [] });
  await assert.rejects(
    () => dispatchZeroAppLinkPg(fake.pool, 135, 'usr', 'fin_1'),
    (e) => e instanceof FineFlowBlockedError && e.code === 'SEM_CONDUTOR',
  );
  assert.equal(fake.writes.some((w) => /nomination_terms|SET nominated_driver_id/i.test(w.q)), false, 'nada pode ser gravado');
  assert.equal(fake.log.some((q) => /FROM frotas\.drivers ORDER BY created_at/i.test(q)), false, 'sem consulta de motorista reserva');

  const c = createRowsPool({ fineById: [{ ...FINE_ROW, nominated_driver_id: null, ait_number: 'PRF-1', original_amount_cents: 100, admite_indicacao: true }], assignments: [], drivers: [{ id: 'primeiro' }] });
  await assert.rejects(
    () => confirmDriverNominationPg(c.pool, 135, 'usr', 'fin_1', {}),
    (e) => e instanceof FineFlowBlockedError && e.code === 'SEM_CONDUTOR',
  );
  assert.equal(c.writes.length, 0);
});

test('T2 A9: o link expira no prazo legal de fonte (nao em 72 h); prazo desconhecido, a confirmar ou vencido bloqueiam', async () => {
  const deadline = iso(Date.now() + 20 * DAY);
  const ok = dispatchPool({ fine: { ...FINE_ROW, driver_id_deadline: deadline, driver_id_deadline_source: 'NOTIFICACAO' } });
  const out = await dispatchZeroAppLinkPg(ok.pool, 135, 'usr', 'fin_1');
  const term = ok.insertOf('driver_nomination_terms');
  assert.ok(term, 'termo nao gravado');
  assert.equal(new Date(term.params[5]).toISOString(), deadline, 'expires_at = prazo de fonte');
  assert.equal(out.linkExpiresAt, deadline);
  assert.ok(new Date(term.params[5]).getTime() - Date.now() > 72 * HOUR, 'nao pode ser a validade fixa de 72 h');

  const cases = [
    [{ driver_id_deadline: null, driver_id_deadline_source: null }, 'PRAZO_DESCONHECIDO'],
    [{ driver_id_deadline: iso(Date.now() + DAY), driver_id_deadline_source: null }, 'PRAZO_DESCONHECIDO'],
    [{ driver_id_deadline: iso(Date.now() + DAY), driver_id_deadline_source: 'LEGADO_PADRAO' }, 'PRAZO_A_CONFIRMAR'],
    [{ driver_id_deadline: iso(Date.now() - HOUR), driver_id_deadline_source: 'INFORMADO' }, 'PRAZO_VENCIDO'],
  ];
  for (const [over, code] of cases) {
    const f = dispatchPool({ fine: { ...FINE_ROW, ...over } });
    await assert.rejects(
      () => dispatchZeroAppLinkPg(f.pool, 135, 'usr', 'fin_1'),
      (e) => e instanceof FineFlowBlockedError && e.code === code,
      code,
    );
    assert.equal(f.insertOf('driver_nomination_terms'), undefined, `${code}: nenhum termo pode ser gravado`);
  }
});

// ---------------------------------------------------------------------------
// 4. C1 / D-52 (a): credito so pelas funcoes do T1
// ---------------------------------------------------------------------------
function publicPool({ deadlineMs, source = 'INFORMADO', admite = true, expiresMs }) {
  const token = '135.AbCdEfGhIjKlMnOpQrStUvWxYz123456';
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = {
    term_id: 'trm_1',
    fine_id: 'fin_1',
    driver_id: 'drv_1',
    decision: 'PENDING',
    expires_at: iso(expiresMs),
    driver_cpf: '12345674821',
    plate: 'ABC1D23',
    ait_number: 'PRF-1',
    original_amount_cents: 10000,
    admite_indicacao: admite,
    driver_id_deadline: deadlineMs === null ? null : iso(deadlineMs),
    driver_id_deadline_source: source,
    // T5 (M4): o termo so vale para o condutor da multa e com a multa em aberto
    fine_status: 'OPEN',
    nominated_driver_id: 'drv_1',
    term_driver_id: 'drv_1',
  };
  const fake = createRowsPool({ terms: [row] });
  const orig = fake.pool.connect;
  // devolve a linha do termo para a consulta publica por token
  const client = {
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      if (/FROM frotas\.driver_nomination_terms t/i.test(q)) return { rows: params[0] === tokenHash ? [row] : [], rowCount: 1 };
      return (await orig.call(fake.pool)).query(sql, params);
    },
    release() {},
  };
  return { ...fake, token, pool: { async connect() { return client; } } };
}
const ACCEPT = { decision: 'ACCEPTED', cpfLast4: '4821', ipAddress: '127.0.0.1', userAgent: 'T' };

test('T2 aceite do condutor dentro do prazo, multa que admite indicacao: credita 2x uma unica vez (funcao do T1)', async () => {
  const p = publicPool({ deadlineMs: Date.now() + 5 * DAY, expiresMs: Date.now() + 5 * DAY });
  const out = await decidePublicNominationPg(p.pool, p.token, ACCEPT);
  assert.equal(out.decision, 'ACCEPTED');
  assert.equal(out.economyCredited, true);
  assert.equal(p.savingsInserts().length, 1);
  assert.equal(p.savingsInserts()[0].params[3], 20000);
  assert.equal('protocolNumber' in out, false, 'sem protocolo SERPRO inventado');
});

test('T2 A9: aceite FORA do prazo de fonte (ou sem prazo de fonte, ou admite nulo) registra mas NAO credita', async () => {
  const late = publicPool({ deadlineMs: Date.now() - HOUR, expiresMs: Date.now() + 72 * HOUR }); // link de 72 h antigo, prazo ja passou
  const r1 = await decidePublicNominationPg(late.pool, late.token, ACCEPT);
  assert.equal(r1.decision, 'ACCEPTED');
  assert.equal(r1.economyCredited, false);
  assert.equal(late.savingsInserts().length, 0);

  const legacy = publicPool({ deadlineMs: Date.now() + DAY, source: 'LEGADO_PADRAO', expiresMs: Date.now() + DAY });
  await decidePublicNominationPg(legacy.pool, legacy.token, ACCEPT);
  assert.equal(legacy.savingsInserts().length, 0);

  const noData = publicPool({ deadlineMs: Date.now() + DAY, admite: null, expiresMs: Date.now() + DAY });
  await decidePublicNominationPg(noData.pool, noData.token, ACCEPT);
  assert.equal(noData.savingsInserts().length, 0);

  const notAdmit = publicPool({ deadlineMs: Date.now() + DAY, admite: false, expiresMs: Date.now() + DAY });
  await decidePublicNominationPg(notAdmit.pool, notAdmit.token, ACCEPT);
  assert.equal(notAdmit.savingsInserts().length, 0);
});

test('T2 C1: o clique do gestor registra a indicacao mas NAO credita economia; nao inventa protocolo', async () => {
  const fake = createRowsPool({
    fineById: [
      { id: 'fin_1', plate: 'ABC1D23', ait_number: 'PRF-1', original_amount_cents: 10000, nominated_driver_id: 'drv_1', vehicle_id: null, admite_indicacao: true, driver_id_deadline: iso(Date.now() + 5 * DAY), driver_id_deadline_source: 'INFORMADO' },
    ],
    driverById: [{ id: 'drv_1', name: 'Carlos', cpf: '12345674821' }],
    terms: [{ id: 'trm_1' }], // T5 (I4): o clique do gestor exige link PENDING valido do condutor atual
  });
  const out = await confirmDriverNominationPg(fake.pool, 135, 'usr', 'fin_1', {});
  assert.equal(fake.savingsInserts().length, 0);
  assert.equal(out.protocolNumber, null);
  assert.equal(out.economyCredit.creditavel, false);
  assert.equal(out.economyCredit.motivo, 'CLIQUE_DO_GESTOR_NAO_CREDITA');
});

// ---------------------------------------------------------------------------
// 5. Overview, listas e valores inventados
// ---------------------------------------------------------------------------
function overviewTables(extra = {}) {
  const v = (id, plate, over = {}) => ({
    id, legal_entity_id: 'le_1', plate, renavam: '01234567890', uf: 'SP', model_name: 'Volvo FH', crlv_expires_at: null,
    crlv_expires_at_source: null, has_active_gravame: false, status: 'ACTIVE', created_at: iso(NOW - 100 * DAY), ...over,
  });
  const d = (id, name, cpf) => ({
    id, name, cpf, cnh_number: '04829103847', cnh_category: 'AE', cnh_expires_at: iso(NOW + 200 * DAY),
    phone_whatsapp: null, status: 'ACTIVE', created_at: iso(NOW - 100 * DAY),
  });
  const f = (id, over = {}) => ({
    id, vehicle_id: 'veh_1', plate: 'ABC1D23', ait_number: id.toUpperCase(), issuing_agency: 'PRF', infraction_code: null,
    description: 'Excesso', infraction_date: iso(NOW - 3 * DAY), sne_deadline: null, sne_deadline_source: null,
    driver_id_deadline: null, driver_id_deadline_source: null, notification_date: null, original_amount_cents: 10000,
    sne_eligible: null, admite_indicacao: null, driver_id_pending: true, nominated_driver_id: null, status: 'OPEN',
    created_at: iso(NOW - 3 * DAY), ...over,
  });
  return {
    vehicles: [v('veh_1', 'ABC1D23', { crlv_expires_at: iso(NOW + 200 * DAY), crlv_expires_at_source: 'LEGADO_PADRAO' }), v('veh_2', 'DEF2E34')],
    drivers: [d('drv_a', 'Alvaro Primeiro', '12345674821'), d('drv_b', 'Beatriz Segunda', '98765432100')],
    assignments: [],
    fines: [
      f('sem-condutor'), // sem condutor, sem prazo, admite nulo
      f('com-condutor', { nominated_driver_id: 'drv_b', admite_indicacao: true, driver_id_deadline: iso(NOW + 5 * DAY), driver_id_deadline_source: 'INFORMADO' }),
    ],
    terms: [],
    savings: [],
    certs: [],
    ...extra,
  };
}

test('T2 overview: sem condutor nao vai para o primeiro motorista; fleetCode/filial/CRLV/e-CNPJ/saude sem valor inventado', async () => {
  const fake = createRowsPool(overviewTables());
  const ov = await getControlTowerOverviewPg(fake.pool, 135, { nowMs: NOW, period: '30d' });
  const sc = ov.infractions.find((i) => i.id === 'sem-condutor');
  assert.equal(sc.semCondutor, true);
  assert.equal(sc.driverId, null);
  assert.equal(sc.driverName, 'Sem condutor');
  assert.notEqual(sc.driverName, 'Alvaro Primeiro');
  assert.equal(sc.driverCpfMasked, '');
  assert.equal(sc.cnhCategory, 'Sem dado');
  assert.equal(sc.fleetCode, 'Sem dado');
  assert.equal(sc.nominationDeadline.label, 'prazo desconhecido');
  assert.equal(sc.initialSecondsRemaining, 0);
  assert.equal(sc.nicRiskStatus, 'SEM_DADO');
  assert.equal(sc.nicRiskValue, 0);
  assert.equal(sc.severity, null);
  assert.equal(sc.points, null);
  assert.equal(sc.crlv.chassi, 'Sem dado');
  assert.equal(sc.crlv.fuel, 'Sem dado');
  assert.equal(sc.crlv.expiresAt, 'A confirmar', 'CRLV LEGADO_PADRAO nao e data confirmada');
  assert.equal('protocolNumber' in sc, false);

  const cc = ov.infractions.find((i) => i.id === 'com-condutor');
  assert.equal(cc.driverName, 'Beatriz Segunda');
  assert.equal(cc.nicRiskValue, 200);
  assert.equal(cc.nicMultiplier, 2);

  // rankings legados: o ranking de motorista nao atribui a "sem condutor" a ninguem
  const rkNames = ov.driverRankings.map((r) => r.name).sort();
  assert.deepEqual(rkNames, ['Beatriz Segunda', 'Sem condutor']);
  assert.ok(ov.driverRankings.every((r) => r.cnhPoints === null));

  // KPIs: NIC so de quem admite; sem dado contado; prazo desconhecido listado
  assert.equal(ov.kpis.monitoredNicRisk, 200);
  assert.equal(ov.kpis.nicSemDadoCount, 1);
  assert.equal(ov.kpis.prazoDesconhecidoCount, 1);
  assert.equal(ov.kpis.healthScore, null);
  assert.equal(ov.company.serproAgreement, null);
  assert.equal(ov.company.ecnpjExpiryDays, null, 'sem certificado nao ha dias (nao 0)');
  assert.equal(ov.company.activeVehicles, 2);
  // CRLV LEGADO e ausente: sem dado na saude, nunca "em dia por +365 dias"
  assert.equal(ov.healthComponents.crlvEmDia.semDado, 2);
  assert.equal(ov.healthComponents.crlvEmDia.percent, null);
  const crlvAlerts = ov.complianceAlerts.filter((a) => a.type === 'CRLV-e');
  assert.equal(crlvAlerts.length, 2);
  assert.ok(crlvAlerts.every((a) => a.daysRemaining === null && a.status === 'warning'));
  const cert = ov.complianceAlerts.find((a) => a.type === 'e-CNPJ A1');
  assert.equal(cert.daysRemaining, null);
});

test('T2 overview: periodo 30d / 90d / ano muda as linhas, nao multiplica', async () => {
  const t = overviewTables({
    fines: [
      ...overviewTables().fines,
      { ...overviewTables().fines[0], id: 'f45', ait_number: 'F45', infraction_date: iso(NOW - 45 * DAY), original_amount_cents: 40000 },
      { ...overviewTables().fines[0], id: 'f200', ait_number: 'F200', infraction_date: iso(NOW - 200 * DAY), original_amount_cents: 80000 },
    ],
  });
  const get = async (period) => (await getControlTowerOverviewPg(createRowsPool(t).pool, 135, { nowMs: NOW, period })).periodReport;
  const [r30, r90, ry] = [await get('30d'), await get('90d'), await get('year')];
  assert.equal(r30.blocos.multas.valorOriginalCents, 20000);
  assert.equal(r90.blocos.multas.valorOriginalCents, 60000);
  assert.equal(ry.blocos.multas.valorOriginalCents, 140000);
  assert.equal(r30.periodo.rotulo, '30d');
  await assert.rejects(() => getControlTowerOverviewPg(createRowsPool(t).pool, 135, { nowMs: NOW, period: '7d' }), TowerPeriodError);
});

test('T2 M2: a lista de motoristas devolve CPF mascarado e nao recalcula o overview', async () => {
  const fake = createRowsPool(overviewTables());
  const items = await listDriversPg(fake.pool, 135);
  assert.equal(items.length, 2);
  for (const it of items) {
    assert.equal('cpf' in it, false, 'CPF inteiro nunca sai nas listas');
    assert.match(it.cpfMasked, /^\*\*\*\.\*\*\*\.\d{3}-\d{2}$/);
    assert.equal(it.cpfLast4.length, 4);
  }
  assert.equal(JSON.stringify(items).includes('12345674821'), false);
  assert.equal(fake.log.some((q) => /traffic_fines|audited_savings|certificates_a1|audit_events/.test(q)), false, 'a lista nao pode consultar multas/economia/certificados');

  const f2 = createRowsPool(overviewTables());
  const fines = await listFinesPg(f2.pool, 135, NOW);
  assert.equal(fines.length, 2);
  assert.equal(f2.log.some((q) => /audited_savings|certificates_a1|audit_events/.test(q)), false);
});

test('T2 fontes: nenhum valor inventado restante na API da Torre (arquivo e padrao)', () => {
  const pg = read('apps/api/src/infra/control-tower-pg.ts');
  const dom = read('apps/api/src/infra/control-tower-domain.ts');
  const srv = read('apps/api/src/server.ts');
  const pub = read('apps/api/src/infra/public-zero-app-pg.ts');
  const all = `${pg}\n${dom}`;
  for (const bad of [
    "'Matriz / SP'",
    'FROTA-${',
    "'FROTA-000'",
    'SERPRO e-Frotas · SNE Ativo',
    'CONSULTA-SERPRO-E-FROTAS',
    "'Diesel S10'",
    "'Frota Circulante'",
    "'00000000000'",
    '`SERPRO-IND-',
    'driversRes.rows[0]',
    'drivers ORDER BY created_at ASC LIMIT 1',
    '365 * 86400000',
    '48 * 3600000',
    '5 * 86400000',
    '72 * 3600000',
    '|| 365',
    ': 365',
    "'745-50'",
    'SERPRO e-Frotas / Órgão Autuador',
    '0.36',
    '3.45',
    'factor',
  ]) {
    assert.equal(all.includes(bad), false, `valor inventado ainda presente em control-tower: ${bad}`);
  }
  assert.equal(pub.includes('SERPRO-IND-'), false);
  assert.equal(srv.includes("'745-50'"), false);
  assert.equal(srv.includes('Matriz'), false);
  assert.equal(/factor|0\.36|3\.45/.test(srv), false);
  // toda consulta nova usa o pool ja embrulhado (pinPoolToPrimary) -- nenhum pool novo na camada da Torre
  assert.equal(/new\s+(pgModule\.)?Pool\(|createPgPoolFromEnv|from 'pg'/.test(all + pub), false);
});

// ---------------------------------------------------------------------------
// 6. A8: o motor de alertas nao esconde multa sem prazo
// ---------------------------------------------------------------------------
test('T2 A8: varredura de alertas conta multa sem prazo e com prazo a confirmar; so prazo de fonte gera horas', async () => {
  const now = Date.now();
  const mk = (id, over) => ({
    id, plate: 'ABC1D23', ait_number: id, driver_id_deadline: iso(now + 24 * HOUR), driver_id_deadline_source: 'INFORMADO',
    sne_deadline: null, sne_deadline_source: null, driver_id_pending: true, status: 'OPEN', ...over,
  });
  const fake = createRowsPool({
    fines: [
      mk('ok'),
      mk('semprazo', { driver_id_deadline: null, driver_id_deadline_source: null }),
      mk('legado', { driver_id_deadline_source: 'LEGADO_PADRAO' }),
    ],
  });
  // consultas de configuracao do motor: vazias/padrao
  const out = await runAlertSweepForTenantPg(fake.pool, 135, 'usr', { dryRun: true, nowMs: now });
  assert.equal(out.finesPrazoDesconhecido, 1);
  assert.equal(out.finesPrazoAConfirmar, 1);
  const nic = out.candidates.filter((c) => c.category === 'NIC_72H');
  assert.deepEqual(nic.map((c) => c.entityId), ['ok'], 'so a multa com prazo de fonte gera contagem de horas');
});

// ---------------------------------------------------------------------------
// 7. D-57: webhook e-Frotas nao integrado
// ---------------------------------------------------------------------------
test('T2 D-57: webhook e-Frotas sem assinatura valida = 401; com assinatura = 501 e nada gravado', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-t2-'));
  const store = new FrotasStore(tmp);
  const server = createFrotasServer(store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const savedSecret = process.env.SERPRO_EFROTAS_WEBHOOK_SECRET;
  t.after(async () => {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
    if (savedSecret === undefined) delete process.env.SERPRO_EFROTAS_WEBHOOK_SECRET;
    else process.env.SERPRO_EFROTAS_WEBHOOK_SECRET = savedSecret;
  });
  const body = JSON.stringify({ eventId: 'evt_t2', tenantId: 'tnt_softham_demo', plate: 'FTR1A26', aitNumber: 'X-1', originalAmountCents: 1000 });
  const post = (headers) => fetch(`${base}/api/v1/webhooks/efrotas`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });
  const fineCount = () => store.listFines('tnt_softham_demo').length;
  const before = fineCount();

  process.env.SERPRO_EFROTAS_WEBHOOK_SECRET = 's3gredo-de-teste';
  assert.equal((await post({})).status, 401, 'sem cabecalho = 401 (antes aceitava)');
  assert.equal((await post({ 'X-Efrotas-Signature': 'sha256=00' })).status, 401);
  assert.equal((await post({ 'X-Efrotas-Signature': computeWebhookHmac(body, 'outro-segredo') })).status, 401);
  const ok = await post({ 'X-Efrotas-Signature': computeWebhookHmac(body, 's3gredo-de-teste') });
  assert.equal(ok.status, 501);
  assert.equal((await ok.json()).code, 'NAO_INTEGRADO');
  assert.equal(fineCount(), before, 'o webhook nao pode gravar multa');

  // sem segredo configurado nenhuma assinatura vale
  delete process.env.SERPRO_EFROTAS_WEBHOOK_SECRET;
  assert.equal((await post({ 'X-Efrotas-Signature': computeWebhookHmac(body, '') })).status, 401);
  assert.equal(fineCount(), before);
});

// ---------------------------------------------------------------------------
// 8. FinesCrud sem valores pre-preenchidos (teste estatico do fonte)
// ---------------------------------------------------------------------------
test('T2 FinesCrud: rascunho vazio, sem fallback 745-50, com origem do prazo, data de notificacao e "admite indicacao"', () => {
  const src = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  const draft = src.slice(src.indexOf('function createEmptyFineDraft'), src.indexOf('function toDraft'));
  assert.ok(draft.length > 100);
  for (const bad of ["'2026-12-18'", "'195.23'", "'Art. 218, II'", "'09/12/2026", 'sneEligible: true', "organ: 'PRF'", "'2026-12-09"]) {
    assert.equal(src.includes(bad), false, `valor pre-preenchido ainda no formulario: ${bad}`);
  }
  assert.match(draft, /nicDeadline: ''/);
  assert.match(draft, /originalValue: ''/);
  assert.match(draft, /ctbCode: ''/);
  assert.match(draft, /dateTime: ''/);
  assert.match(draft, /sneEligible: 'nao_sei'/);
  assert.match(draft, /admiteIndicacao: 'nao_sei'/);
  assert.match(draft, /deadlineMode: 'none'/);
  assert.equal(src.includes('745-50'), false, 'sem fallback de codigo de infracao');
  assert.equal(/new Date\('2026-/.test(src), false, 'sem data de referencia fixa');
  assert.match(src, /Origem do prazo de indicação/);
  assert.match(src, /Data da notificação/);
  assert.match(src, /Cabe indicação de condutor/);
  assert.match(src, /Não sei/);
  assert.match(src, /prazo desconhecido|deadlineLabel/);
  // prazo ausente nunca vira numero: sem "daysUntil(null) = 365" nem 0 dias
  assert.match(src, /nicDaysLeft: number \| null/);
});

// ---------------------------------------------------------------------------
// 9. Migration 014 (teste estatico do SQL)
// ---------------------------------------------------------------------------
test('T2 migration 014: colunas, CHECKs, backfill por intervalo, RLS/FORCE preservados e down protegido', () => {
  const up = read('database/migrations/014_frotas_origem_prazos_cabimento.sql');
  const down = read('database/migrations/014_frotas_origem_prazos_cabimento.down.sql');
  const norm = (s) => s.replace(/\s+/g, ' ');
  const u = norm(up);
  const d = norm(down);

  for (const col of ['driver_id_deadline_source', 'sne_deadline_source', 'crlv_expires_at_source']) {
    assert.match(u, new RegExp(`${col} TEXT CONSTRAINT \\w+ CHECK \\(${col} IN \\('NOTIFICACAO', 'INFORMADO', 'LEGADO_PADRAO'\\)\\)`), col);
  }
  assert.match(u, /ADD COLUMN admite_indicacao BOOLEAN[,;]/);
  assert.match(u, /ADD COLUMN notification_date DATE/);
  assert.match(u, /ALTER COLUMN sne_eligible DROP NOT NULL/);
  assert.match(u, /ALTER COLUMN sne_eligible DROP DEFAULT/);
  assert.match(u, /sne_eligible_legacy = sne_eligible/);
  assert.match(u, /sne_eligible_source = 'LEGADO_PADRAO'/);
  assert.match(u, /sne_eligible = NULL/);
  assert.match(u, /audit_status TEXT NOT NULL DEFAULT 'AUDITADA'/);
  assert.match(u, /CHECK \(audit_status IN \('AUDITADA', 'NAO_AUDITADA'\)\)/);
  assert.match(u, /SET audit_status = 'NAO_AUDITADA'/);

  // backfill: comparacao de intervalo (48 h, 5 d, 365 d) e ELSE INFORMADO
  assert.match(u, /driver_id_deadline - created_at\)\) - 48 \* 3600\) <= v_tol THEN 'LEGADO_PADRAO' ELSE 'INFORMADO'/);
  assert.match(u, /sne_deadline - created_at\)\) - 5 \* 86400\) <= v_tol THEN 'LEGADO_PADRAO' ELSE 'INFORMADO'/);
  assert.match(u, /crlv_expires_at - created_at\)\) - 365 \* 86400\) <= v_tol/);
  assert.match(u, /v_tol constant numeric := 300/);
  assert.match(u, /REGRA DO BACKFILL/);

  // aditiva, sem DELETE nem DROP de tabela/politica; RLS+FORCE restaurados e conferidos
  assert.equal(/\bDELETE\b\s+FROM/i.test(up), false);
  assert.equal(/DROP TABLE|DROP POLICY|DISABLE ROW LEVEL/i.test(up), false);
  for (const t of ['traffic_fines', 'vehicles', 'audited_savings']) {
    assert.ok(u.includes(`ALTER TABLE frotas.${t} NO FORCE ROW LEVEL SECURITY`), `${t} NO FORCE`);
    assert.ok(u.includes(`ALTER TABLE frotas.${t} FORCE ROW LEVEL SECURITY`), `${t} FORCE`);
  }
  assert.match(u, /relrowsecurity AND relforcerowsecurity/);
  assert.match(u, /GRANT SELECT, INSERT, UPDATE, DELETE ON frotas\.traffic_fines, frotas\.vehicles, frotas\.audited_savings TO frotas_app/);
  assert.match(u, /trava de contagem/);
  assert.equal(/\b(BEGIN|COMMIT)\s*;/i.test(up), false, 'a transacao e do runner');

  // down: recusa se houver gravacao posterior; restaura a forma antiga; RLS/FORCE
  assert.match(d, /RAISE EXCEPTION 'M014 DOWN abortado/);
  assert.match(d, /driver_id_deadline_source = 'NOTIFICACAO'/);
  assert.match(d, /admite_indicacao IS NOT NULL/);
  assert.match(d, /sne_eligible_source = 'INFORMADO'/);
  assert.match(d, /schema_migrations WHERE version = '014'/);
  assert.match(d, /audit_status = 'AUDITADA'/);
  assert.match(d, /SET sne_eligible = coalesce\(sne_eligible_legacy, FALSE\)/);
  assert.match(d, /ALTER COLUMN sne_eligible SET NOT NULL/);
  assert.match(d, /DROP COLUMN IF EXISTS admite_indicacao/);
  assert.equal(/\bDELETE\b\s+FROM/i.test(down), false);
  assert.ok(d.includes('ALTER TABLE frotas.traffic_fines FORCE ROW LEVEL SECURITY'));
  // o guarda vem ANTES de qualquer DROP COLUMN
  assert.ok(down.indexOf('RAISE EXCEPTION') < down.indexOf('DROP COLUMN'));
});
