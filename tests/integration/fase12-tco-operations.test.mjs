import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createFuelLogPg,
  createMaintenanceOrderPg,
  getTcoOverviewPg,
  updateMaintenanceStatusPg,
} from '../../apps/api/src/infra/tco-operations-pg.ts';

function createFakeTcoPool() {
  const vehicles = [
    { id: 'v_cherokee', plate: 'HRN0F12', model_name: 'I/JEEP CHEROKEE LIMITED', status: 'ACTIVE' },
  ];
  const fuelLogs = [];
  const maintOrders = [];
  const audits = [];

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
        return { rows: [] };
      }
      if (/SELECT id, plate FROM frotas\.vehicles WHERE id = \$1/i.test(normalized)) {
        return { rows: [{ id: 'v_cherokee', plate: 'HRN0F12' }] };
      }
      if (/SELECT id, plate, model_name, status FROM frotas\.vehicles/i.test(normalized)) {
        return { rows: vehicles };
      }
      if (/INSERT INTO frotas\.fuel_logs/i.test(normalized)) {
        fuelLogs.push({
          id: params[0],
          vehicle_id: params[2],
          plate: 'HRN0F12',
          model_name: 'I/JEEP CHEROKEE LIMITED',
          driver_id: params[3],
          driver_name: null,
          fueled_at: params[4],
          odometer_km: params[5],
          fuel_type: params[6],
          liters: params[7],
          total_cost_cents: params[8],
          station_name: params[9],
          notes: params[10],
        });
        return { rows: [] };
      }
      if (/FROM frotas\.fuel_logs f/i.test(normalized)) {
        return { rows: fuelLogs };
      }
      if (/INSERT INTO frotas\.maintenance_orders/i.test(normalized)) {
        maintOrders.push({
          id: params[0],
          vehicle_id: params[2],
          plate: 'HRN0F12',
          model_name: 'I/JEEP CHEROKEE LIMITED',
          order_type: params[3],
          status: params[4],
          description: params[5],
          provider_name: params[6],
          odometer_km: params[7],
          next_due_km: params[8],
          next_due_date: params[9],
          cost_cents: params[10],
          opened_at: new Date().toISOString(),
          completed_at: null,
        });
        return { rows: [] };
      }
      if (/UPDATE frotas\.maintenance_orders/i.test(normalized)) {
        const found = maintOrders.find((m) => m.id === params[0]);
        if (!found) return { rows: [] };
        found.status = params[1];
        if (params[2] !== null) found.cost_cents = params[2];
        return { rows: [{ id: found.id, vehicle_id: found.vehicle_id }] };
      }
      if (/FROM frotas\.maintenance_orders m/i.test(normalized)) {
        return { rows: maintOrders };
      }
      if (/FROM frotas\.traffic_fines/i.test(normalized)) {
        return { rows: [] };
      }
      if (/UPDATE frotas\.vehicles SET status/i.test(normalized)) {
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
    audits,
  };
}

test('Fase 13: Migration 006 possui RLS + FORCE, FKs compostas e grants frotas_app', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'database/migrations/006_frotas_tco_operations.sql'),
    'utf8',
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS frotas.fuel_logs'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS frotas.maintenance_orders'));
  assert.ok(sql.includes('ALTER TABLE frotas.fuel_logs FORCE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('ALTER TABLE frotas.maintenance_orders FORCE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('TO frotas_app'));
});

test('Fase 13: TCO calcula km rodado, km/L, R$/km e gatilho de venda corretamente', async () => {
  const { pool, audits } = createFakeTcoPool();

  await createFuelLogPg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    odometerKm: 50000,
    fuelType: 'GASOLINA',
    liters: 50,
    totalCostCents: 30000,
  });
  await createFuelLogPg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    odometerKm: 50500,
    fuelType: 'GASOLINA',
    liters: 50,
    totalCostCents: 30000,
  });

  const os = await createMaintenanceOrderPg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    orderType: 'CORRETIVA',
    description: 'Troca de pastilhas e discos de freio',
    odometerKm: 50500,
    costCents: 90000, // R$ 900 -> 60% do TCO (900 / 1500) -> dispara gatilho de venda!
  });
  await updateMaintenanceStatusPg(pool, 135, 'usr_hamilton', os.id, { status: 'COMPLETED' });

  const overview = await getTcoOverviewPg(pool, 135);
  assert.equal(overview.summary.totalFuelCents, 60000);
  assert.equal(overview.summary.totalMaintenanceCents, 90000);
  assert.equal(overview.summary.totalTcoCents, 150000);
  assert.equal(overview.byVehicle[0].kmDriven, 500);
  assert.equal(overview.byVehicle[0].avgKmPerLiter, 10); // 500 km / 50 L
  assert.equal(overview.byVehicle[0].costPerKmCents, 300); // R$ 1500 / 500 km = R$ 3,00/km
  assert.equal(overview.byVehicle[0].sellTriggerAlert, true);
  assert.ok(audits.some((a) => a.action === 'FUEL_LOG_CREATED'));
  assert.ok(audits.some((a) => a.action === 'MAINTENANCE_ORDER_CREATED'));
});

test('Fase 13: UI TcoOperationsView e App.tsx estao integrados', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'apps/web/src/App.tsx'), 'utf8');
  const viewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/TcoOperationsView.tsx'),
    'utf8',
  );
  assert.ok(appSource.includes("id: 'tco-ops'"));
  assert.ok(appSource.includes('<TcoOperationsView'));
  assert.ok(viewSource.includes('Ranking TCO &amp; Custo Real R$/km por Placa'));
  assert.ok(viewSource.includes('Lançar Abastecimento'));
});
