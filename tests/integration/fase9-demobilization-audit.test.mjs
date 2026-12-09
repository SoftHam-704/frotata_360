import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createDemobilizationCasePg,
  getAuditTrailWithVerificationPg,
  updateDemobilizationCaseStatusPg,
} from '../../apps/api/src/infra/demobilization-audit-pg.ts';

function createFakeDemobPool(vehicles) {
  const cases = [];
  const audits = [];

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
        return { rows: [] };
      }
      if (/FROM frotas\.vehicles WHERE id = \$1/i.test(normalized)) {
        const v = vehicles.find((item) => item.id === params[0]);
        return { rows: v ? [v] : [] };
      }
      if (/FROM frotas\.legal_entities/i.test(normalized)) {
        return {
          rows: [
            {
              id: 'le_135',
              cnpj: '55360360000196',
              primary_cnae: '4930202',
              secondary_cnaes: [],
              is_ite_bodybuilder: false,
            },
          ],
        };
      }
      if (/FROM frotas\.certificates_a1/i.test(normalized)) {
        return { rows: [] };
      }
      if (/INSERT INTO frotas\.demobilization_cases/i.test(normalized)) {
        cases.push({ id: params[0], vehicle_id: params[2], plate: params[3], status: 'READY_FOR_DISPATCH' });
        return { rows: [] };
      }
      if (/UPDATE frotas\.demobilization_cases SET status = \$2/i.test(normalized)) {
        const found = cases.find((c) => c.id === params[0]);
        if (!found) return { rows: [] };
        found.status = params[1];
        return { rows: [{ id: found.id, vehicle_id: found.vehicle_id, plate: found.plate }] };
      }
      if (/UPDATE frotas\.vehicles SET status =/i.test(normalized)) {
        return { rows: [] };
      }
      if (/SELECT event_hash FROM frotas\.audit_events/i.test(normalized)) {
        return { rows: audits.length ? [{ event_hash: audits[audits.length - 1].event_hash }] : [] };
      }
      if (/INSERT INTO frotas\.audit_events/i.test(normalized)) {
        audits.push({
          id: audits.length + 1,
          actor_user_id: params[1],
          action: params[2],
          entity_type: params[3],
          entity_id: params[4],
          payload_json: JSON.parse(params[5]),
          occurred_at_ntp: params[6],
          prev_hash: params[7],
          event_hash: params[8],
        });
        return { rows: [] };
      }
      if (/FROM frotas\.audit_events ORDER BY id ASC/i.test(normalized)) {
        return { rows: audits };
      }
      return { rows: [] };
    },
    release() {},
  };

  return {
    pool: {
      async connect() {
        return client;
      },
      async query(sql, params) {
        return client.query(sql, params);
      },
    },
    audits,
  };
}

test('Fase 10: Migration 004 possui RLS + FORCE, FK composta e grants frotas_app', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'database/migrations/004_frotas_demobilization_cases.sql'),
    'utf8',
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS frotas.demobilization_cases'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('FORCE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('FOREIGN KEY (empresa_id, vehicle_id)'));
  assert.ok(sql.includes('TO frotas_app'));
});

test('Fase 10: Desmobilizacao roteia MS+4511102 para RENAVE_PARTNER, 4930202 para ATPV_E_DIGITAL e bloqueia gravame', async () => {
  const { pool, audits } = createFakeDemobPool([
    { id: 'v_cherokee', plate: 'HRN0F12', uf: 'MS', has_active_gravame: false, status: 'ACTIVE' },
    { id: 'v_gravame', plate: 'ABC1D23', uf: 'SP', has_active_gravame: true, status: 'ACTIVE' },
  ]);

  const renaveCase = await createDemobilizationCasePg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    sellerPrimaryCnae: '4511-1/02',
    buyerName: 'Revenda Campo Grande',
    saleValueCents: 18500000,
  });
  assert.equal(renaveCase.recommendedTrack, 'RENAVE_PARTNER');
  assert.equal(renaveCase.dispensesPhysicalInspection, true);

  const atpvCase = await createDemobilizationCasePg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    sellerPrimaryCnae: '4930-2/02',
  });
  assert.equal(atpvCase.recommendedTrack, 'ATPV_E_DIGITAL');

  await assert.rejects(
    () =>
      createDemobilizationCasePg(pool, 135, 'usr_hamilton', {
        vehicleId: 'v_gravame',
        sellerPrimaryCnae: '4511-1/02',
      }),
    /gravame de financiamento ativo/i,
  );

  const completed = await updateDemobilizationCaseStatusPg(
    pool,
    135,
    'usr_hamilton',
    renaveCase.id,
    'COMPLETED',
  );
  assert.equal(completed.status, 'COMPLETED');

  // Verifica cadeia WORM integra e deteccao de adulteracao
  const okChain = await getAuditTrailWithVerificationPg(pool, 135);
  assert.equal(okChain.valid, true);
  assert.equal(okChain.totalEvents, 3);

  audits[1].prev_hash = 'TAMPERED_HASH';
  const brokenChain = await getAuditTrailWithVerificationPg(pool, 135);
  assert.equal(brokenChain.valid, false);
  assert.equal(brokenChain.brokenEventId, 2);
});

test('Fase 10: UI DemobilizationView, AuditWormView e App.tsx estao integrados', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'apps/web/src/App.tsx'), 'utf8');
  const demobSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/DemobilizationView.tsx'),
    'utf8',
  );
  const auditSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/AuditWormView.tsx'),
    'utf8',
  );
  assert.ok(appSource.includes("id: 'demobilization'"));
  assert.ok(appSource.includes("id: 'audit-worm'"));
  assert.ok(demobSource.includes('Simular Trilha CONTRAN'));
  assert.ok(auditSource.includes('CADEIA WORM SHA-256 ÍNTEGRA'));
});
