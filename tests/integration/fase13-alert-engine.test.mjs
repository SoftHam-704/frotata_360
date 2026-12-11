import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  acknowledgeAlertDispatchPg,
  runAlertSweepForTenantPg,
} from '../../apps/api/src/infra/alert-engine-pg.ts';

function createFakeAlertPool() {
  const dispatches = [];
  const audits = [];
  const now = Date.now();

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
        return { rows: [] };
      }
      if (/FROM frotas\.alert_rules_config/i.test(normalized)) {
        return {
          rows: [
            {
              enabled: true,
              manager_whatsapp: '5567999990000',
              notify_drivers_whatsapp: true,
              alert_days_tiers: [60, 30, 15, 7, 1],
              nic_urgent_hours: 72,
            },
          ],
        };
      }
      if (/FROM frotas\.drivers WHERE status = 'ACTIVE'/i.test(normalized)) {
        return {
          rows: [
            {
              id: 'drv_1',
              name: 'Carlos Mendes',
              cnh_expires_at: new Date(now + 10 * 86_400_000).toISOString(),
              phone_whatsapp: '5567999991111',
            },
          ],
        };
      }
      if (/FROM frotas\.vehicles WHERE status = 'ACTIVE'/i.test(normalized)) {
        return {
          rows: [
            {
              id: 'veh_1',
              plate: 'HRN0F12',
              crlv_expires_at: new Date(now - 2 * 86_400_000).toISOString(),
            },
          ],
        };
      }
      if (/FROM frotas\.certificates_a1 WHERE status = 'ACTIVE'/i.test(normalized)) {
        return {
          rows: [
            {
              id: 'cert_1',
              subject_cnpj: '55360360000196',
              valid_to: new Date(now + 5 * 86_400_000).toISOString(),
            },
          ],
        };
      }
      if (/FROM frotas\.traffic_fines/i.test(normalized)) {
        return {
          rows: [
            {
              id: 'fin_1',
              plate: 'HRN0F12',
              ait_number: 'PRF-2026-9999',
              driver_id_deadline: new Date(now + 24 * 3_600_000).toISOString(),
              driver_id_deadline_source: 'INFORMADO', // T2: so prazo com origem de fonte gera contagem de horas
              sne_deadline: new Date(now + 5 * 86_400_000).toISOString(),
              sne_deadline_source: 'INFORMADO',
              driver_id_pending: true,
              status: 'OPEN',
            },
          ],
        };
      }
      if (/FROM frotas\.maintenance_orders/i.test(normalized)) {
        return { rows: [] };
      }
      if (/SELECT dedup_key FROM frotas\.alert_dispatches/i.test(normalized)) {
        return { rows: dispatches.map((d) => ({ dedup_key: d.dedup_key })) };
      }
      if (/FROM frotas\.wpp_canal/i.test(normalized)) {
        return { rows: [] };
      }
      if (/INSERT INTO frotas\.alert_dispatches/i.test(normalized)) {
        if (dispatches.some((d) => d.dedup_key === params[2])) return { rows: [] };
        dispatches.push({ id: params[0], dedup_key: params[2], status: params[9] });
        return { rows: [{ id: params[0] }] };
      }
      if (/UPDATE frotas\.alert_dispatches SET status = 'ACKNOWLEDGED'/i.test(normalized)) {
        const found = dispatches.find((d) => d.id === params[0]);
        if (!found) return { rows: [] };
        found.status = 'ACKNOWLEDGED';
        return { rows: [{ id: found.id }] };
      }
      if (/INSERT INTO frotas\.alert_rules_config/i.test(normalized)) {
        return { rows: [] };
      }
      if (/SELECT event_hash FROM frotas\.audit_events/i.test(normalized)) {
        return { rows: audits.length ? [{ event_hash: audits[audits.length - 1].event_hash }] : [] };
      }
      if (/INSERT INTO frotas\.audit_events/i.test(normalized)) {
        audits.push({ action: params[2], event_hash: params[8] });
        return { rows: [] };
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
    dispatches,
    audits,
  };
}

test('Fase 14: Migration 007 possui RLS + FORCE, UNIQUE (empresa_id, dedup_key) e grants frotas_app', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'database/migrations/007_frotas_alert_automation.sql'),
    'utf8',
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS frotas.alert_rules_config'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS frotas.alert_dispatches'));
  assert.ok(sql.includes('UNIQUE (empresa_id, dedup_key)'));
  assert.ok(sql.includes('ALTER TABLE frotas.alert_dispatches FORCE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('TO frotas_app'));
});

test('Fase 14: Motor de alertas detecta CNH, CRLV-e, e-CNPJ, NIC 72h e SNE 7d com deduplicacao anti-spam', async () => {
  const { pool, dispatches, audits } = createFakeAlertPool();

  // Dry-run detecta 5 alertas sem gravar nada
  const dry = await runAlertSweepForTenantPg(pool, 135, 'usr_hamilton', { dryRun: true });
  assert.equal(dry.detectedCount, 5);
  assert.equal(dispatches.length, 0);

  // 1a execucao real grava os 5 alertas na fila
  const run1 = await runAlertSweepForTenantPg(pool, 135, 'usr_hamilton', { dryRun: false });
  assert.equal(run1.newDispatchesCount, 5);
  assert.equal(run1.queuedCount, 5);
  assert.equal(dispatches.length, 5);

  // 2a execucao imediata: anti-spam garante ZERO duplicatas
  const run2 = await runAlertSweepForTenantPg(pool, 135, 'usr_hamilton', { dryRun: false });
  assert.equal(run2.detectedCount, 0);
  assert.equal(run2.newDispatchesCount, 0);

  // Dar ciencia no primeiro alerta
  const ack = await acknowledgeAlertDispatchPg(pool, 135, 'usr_hamilton', dispatches[0].id);
  assert.equal(ack.status, 'ACKNOWLEDGED');
  assert.ok(audits.some((a) => a.action === 'ALERT_SWEEP_EXECUTED'));
  assert.ok(audits.some((a) => a.action === 'ALERT_ACKNOWLEDGED'));
});

test('Fase 14: UI AlertAutomationView e App.tsx estao integrados', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'apps/web/src/App.tsx'), 'utf8');
  const viewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/AlertAutomationView.tsx'),
    'utf8',
  );
  assert.ok(appSource.includes("id: 'alert-engine'"));
  assert.ok(appSource.includes('<AlertAutomationView'));
  assert.ok(viewSource.includes('Simular Varredura (Dry-Run)'));
  assert.ok(viewSource.includes('Robô de Alertas Automáticos'));
});
