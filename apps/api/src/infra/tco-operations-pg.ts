import crypto from 'node:crypto';
import { appendWormEventTx } from './control-tower-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';

export type FuelType =
  | 'DIESEL_S10'
  | 'DIESEL_S500'
  | 'GASOLINA'
  | 'ETANOL'
  | 'GNV'
  | 'ELETRICO'
  | 'ARLA32';

export type MaintenanceOrderType =
  | 'PREVENTIVA'
  | 'CORRETIVA'
  | 'PNEUS'
  | 'SINISTRO'
  | 'DOCUMENTACAO';

export type MaintenanceOrderStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface FuelLogItem {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  driverId: string | null;
  driverName: string | null;
  fueledAtIso: string;
  odometerKm: number;
  fuelType: FuelType;
  liters: number;
  totalCostCents: number;
  pricePerLiterCents: number;
  stationName: string | null;
  notes: string | null;
}

export interface MaintenanceOrderItem {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  orderType: MaintenanceOrderType;
  status: MaintenanceOrderStatus;
  description: string;
  providerName: string | null;
  odometerKm: number;
  nextDueKm: number | null;
  nextDueDateIso: string | null;
  costCents: number;
  openedAtIso: string;
  completedAtIso: string | null;
}

export interface TcoVehicleMetric {
  vehicleId: string;
  plate: string;
  modelName: string;
  status: string;
  minKm: number | null;
  maxKm: number | null;
  kmDriven: number;
  litersTotal: number;
  fuelCents: number;
  maintenanceCents: number;
  finesCents: number;
  totalTcoCents: number;
  avgKmPerLiter: number | null;
  costPerKmCents: number | null;
  corretivaCount: number;
  sellTriggerAlert: boolean;
}

export interface TcoOverviewResponse {
  summary: {
    totalFuelCents: number;
    totalMaintenanceCents: number;
    totalFinesCents: number;
    totalTcoCents: number;
    totalLiters: number;
    avgPricePerLiterCents: number;
    fleetAvgKmPerLiter: number | null;
    openMaintenanceCount: number;
    sellTriggerCount: number;
  };
  byVehicle: TcoVehicleMetric[];
  fuelLogs: FuelLogItem[];
  maintenanceOrders: MaintenanceOrderItem[];
}

export async function getTcoOverviewPg(
  pool: PgPoolLike,
  empresaId: number,
): Promise<TcoOverviewResponse> {
  return withTenantContext(pool, empresaId, async (client) => {
    const [vehiclesRes, fuelRes, maintRes, finesRes] = await Promise.all([
      client.query<{ id: string; plate: string; model_name: string | null; status: string }>(
        `SELECT id, plate, model_name, status FROM frotas.vehicles ORDER BY plate ASC`,
      ),
      client.query<{
        id: string;
        vehicle_id: string;
        plate: string;
        model_name: string | null;
        driver_id: string | null;
        driver_name: string | null;
        fueled_at: string;
        odometer_km: number;
        fuel_type: FuelType;
        liters: string | number;
        total_cost_cents: string | number;
        station_name: string | null;
        notes: string | null;
      }>(
        `SELECT f.id, f.vehicle_id, v.plate, v.model_name, f.driver_id, d.name AS driver_name,
                f.fueled_at, f.odometer_km, f.fuel_type, f.liters, f.total_cost_cents,
                f.station_name, f.notes
           FROM frotas.fuel_logs f
           JOIN frotas.vehicles v ON v.id = f.vehicle_id
           LEFT JOIN frotas.drivers d ON d.id = f.driver_id
          ORDER BY f.fueled_at DESC
          LIMIT 200`,
      ),
      client.query<{
        id: string;
        vehicle_id: string;
        plate: string;
        model_name: string | null;
        order_type: MaintenanceOrderType;
        status: MaintenanceOrderStatus;
        description: string;
        provider_name: string | null;
        odometer_km: number;
        next_due_km: number | null;
        next_due_date: string | null;
        cost_cents: string | number;
        opened_at: string;
        completed_at: string | null;
      }>(
        `SELECT m.id, m.vehicle_id, v.plate, v.model_name, m.order_type, m.status,
                m.description, m.provider_name, m.odometer_km, m.next_due_km, m.next_due_date,
                m.cost_cents, m.opened_at, m.completed_at
           FROM frotas.maintenance_orders m
           JOIN frotas.vehicles v ON v.id = m.vehicle_id
          ORDER BY m.opened_at DESC
          LIMIT 200`,
      ),
      client.query<{
        vehicle_id: string | null;
        plate: string;
        original_amount_cents: string | number;
        paid_amount_cents: string | number | null;
        status: string;
      }>(
        `SELECT vehicle_id, plate, original_amount_cents, paid_amount_cents, status
           FROM frotas.traffic_fines
          WHERE status <> 'CANCELLED'`,
      ),
    ]);

    const fuelLogs: FuelLogItem[] = fuelRes.rows.map((r) => {
      const liters = Number(r.liters);
      const totalCostCents = Number(r.total_cost_cents);
      return {
        id: r.id,
        vehicleId: r.vehicle_id,
        plate: r.plate,
        modelName: r.model_name ?? 'Veículo',
        driverId: r.driver_id,
        driverName: r.driver_name,
        fueledAtIso: new Date(r.fueled_at).toISOString(),
        odometerKm: Number(r.odometer_km),
        fuelType: r.fuel_type,
        liters,
        totalCostCents,
        pricePerLiterCents: liters > 0 ? Math.round(totalCostCents / liters) : 0,
        stationName: r.station_name,
        notes: r.notes,
      };
    });

    const maintenanceOrders: MaintenanceOrderItem[] = maintRes.rows.map((r) => ({
      id: r.id,
      vehicleId: r.vehicle_id,
      plate: r.plate,
      modelName: r.model_name ?? 'Veículo',
      orderType: r.order_type,
      status: r.status,
      description: r.description,
      providerName: r.provider_name,
      odometerKm: Number(r.odometer_km ?? 0),
      nextDueKm: r.next_due_km !== null ? Number(r.next_due_km) : null,
      nextDueDateIso: r.next_due_date ? new Date(r.next_due_date).toISOString() : null,
      costCents: Number(r.cost_cents ?? 0),
      openedAtIso: new Date(r.opened_at).toISOString(),
      completedAtIso: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    }));

    let totalFuelCents = 0;
    let totalMaintenanceCents = 0;
    let totalFinesCents = 0;
    let totalLiters = 0;
    let totalKmDrivenForAvg = 0;
    let totalLitersForAvg = 0;

    const byVehicle: TcoVehicleMetric[] = vehiclesRes.rows.map((v) => {
      const vFuel = fuelLogs
        .filter((f) => f.vehicleId === v.id)
        .sort((a, b) => a.odometerKm - b.odometerKm);
      const vMaint = maintenanceOrders.filter(
        (m) => m.vehicleId === v.id && m.status !== 'CANCELLED',
      );
      const vFines = finesRes.rows.filter(
        (f) => f.vehicle_id === v.id || f.plate === v.plate,
      );

      const fuelCents = vFuel.reduce((acc, f) => acc + f.totalCostCents, 0);
      const litersTotal = vFuel.reduce((acc, f) => acc + f.liters, 0);
      const maintenanceCents = vMaint.reduce((acc, m) => acc + m.costCents, 0);
      const finesCents = vFines.reduce(
        (acc, f) => acc + Number(f.paid_amount_cents ?? f.original_amount_cents ?? 0),
        0,
      );
      const totalTcoCents = fuelCents + maintenanceCents + finesCents;

      const kms = [
        ...vFuel.map((f) => f.odometerKm),
        ...vMaint.map((m) => m.odometerKm).filter((k) => k > 0),
      ];
      const minKm = kms.length > 0 ? Math.min(...kms) : null;
      const maxKm = kms.length > 0 ? Math.max(...kms) : null;
      const kmDriven = minKm !== null && maxKm !== null && maxKm > minKm ? maxKm - minKm : 0;

      // Consumo km/L usa litros abastecidos apos o primeiro hodometro de referencia
      const litersAfterFirst =
        vFuel.length >= 2 ? vFuel.slice(1).reduce((acc, f) => acc + f.liters, 0) : 0;
      const avgKmPerLiter =
        kmDriven > 0 && litersAfterFirst > 0
          ? Number((kmDriven / litersAfterFirst).toFixed(2))
          : null;
      const costPerKmCents = kmDriven > 0 ? Math.round(totalTcoCents / kmDriven) : null;

      if (kmDriven > 0 && litersAfterFirst > 0) {
        totalKmDrivenForAvg += kmDriven;
        totalLitersForAvg += litersAfterFirst;
      }

      const corretivaCount = vMaint.filter((m) => m.orderType === 'CORRETIVA').length;
      const sellTriggerAlert =
        corretivaCount >= 3 ||
        (maintenanceCents > 0 && totalTcoCents > 0 && maintenanceCents / totalTcoCents > 0.55);

      totalFuelCents += fuelCents;
      totalMaintenanceCents += maintenanceCents;
      totalFinesCents += finesCents;
      totalLiters += litersTotal;

      return {
        vehicleId: v.id,
        plate: v.plate,
        modelName: v.model_name ?? 'Veículo',
        status: v.status,
        minKm,
        maxKm,
        kmDriven,
        litersTotal: Number(litersTotal.toFixed(2)),
        fuelCents,
        maintenanceCents,
        finesCents,
        totalTcoCents,
        avgKmPerLiter,
        costPerKmCents,
        corretivaCount,
        sellTriggerAlert,
      };
    });

    byVehicle.sort((a, b) => b.totalTcoCents - a.totalTcoCents);

    const totalTcoCents = totalFuelCents + totalMaintenanceCents + totalFinesCents;
    const avgPricePerLiterCents = totalLiters > 0 ? Math.round(totalFuelCents / totalLiters) : 0;
    const fleetAvgKmPerLiter =
      totalKmDrivenForAvg > 0 && totalLitersForAvg > 0
        ? Number((totalKmDrivenForAvg / totalLitersForAvg).toFixed(2))
        : null;

    return {
      summary: {
        totalFuelCents,
        totalMaintenanceCents,
        totalFinesCents,
        totalTcoCents,
        totalLiters: Number(totalLiters.toFixed(2)),
        avgPricePerLiterCents,
        fleetAvgKmPerLiter,
        openMaintenanceCount: maintenanceOrders.filter(
          (m) => m.status === 'OPEN' || m.status === 'IN_PROGRESS',
        ).length,
        sellTriggerCount: byVehicle.filter((v) => v.sellTriggerAlert).length,
      },
      byVehicle,
      fuelLogs,
      maintenanceOrders,
    };
  });
}

export async function createFuelLogPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    vehicleId: string;
    driverId?: string | null | undefined;
    fueledAtIso?: string | undefined;
    odometerKm: number;
    fuelType: FuelType;
    liters: number;
    totalCostCents: number;
    stationName?: string | null | undefined;
    notes?: string | null | undefined;
  },
): Promise<{ id: string }> {
  if (!Number.isFinite(input.odometerKm) || input.odometerKm < 0) {
    throw new Error('Hodometro invalido.');
  }
  if (!Number.isFinite(input.liters) || input.liters <= 0) {
    throw new Error('Quantidade de litros deve ser maior que zero.');
  }
  if (!Number.isFinite(input.totalCostCents) || input.totalCostCents < 0) {
    throw new Error('Valor total do abastecimento invalido.');
  }

  const fueledAtIso = input.fueledAtIso
    ? new Date(input.fueledAtIso).toISOString()
    : new Date().toISOString();

  return withTenantContext(pool, empresaId, async (client) => {
    const vRes = await client.query<{ id: string; plate: string }>(
      'SELECT id, plate FROM frotas.vehicles WHERE id = $1 LIMIT 1',
      [input.vehicleId],
    );
    const vehicle = vRes.rows[0];
    if (!vehicle) throw new Error('Veiculo nao encontrado neste tenant.');

    const id = `fuel_${crypto.randomUUID().slice(0, 12)}`;
    await client.query(
      `INSERT INTO frotas.fuel_logs (
         id, empresa_id, vehicle_id, driver_id, fueled_at, odometer_km,
         fuel_type, liters, total_cost_cents, station_name, notes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        empresaId,
        vehicle.id,
        input.driverId || null,
        fueledAtIso,
        Math.round(input.odometerKm),
        input.fuelType,
        input.liters,
        Math.round(input.totalCostCents),
        input.stationName?.trim() || null,
        input.notes?.trim() || null,
      ],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FUEL_LOG_CREATED',
      entityType: 'fuel_log',
      entityId: id,
      payload: {
        plate: vehicle.plate,
        odometerKm: Math.round(input.odometerKm),
        liters: input.liters,
        totalCostCents: Math.round(input.totalCostCents),
        fuelType: input.fuelType,
      },
    });

    return { id };
  });
}

export async function deleteFuelLogPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fuelLogId: string,
): Promise<{ deleted: true; id: string }> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      'DELETE FROM frotas.fuel_logs WHERE id = $1 RETURNING id',
      [fuelLogId],
    );
    if (!res.rows[0]) throw new Error('Abastecimento nao encontrado.');

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FUEL_LOG_DELETED',
      entityType: 'fuel_log',
      entityId: fuelLogId,
      payload: { id: fuelLogId },
    });

    return { deleted: true, id: fuelLogId };
  });
}

export async function createMaintenanceOrderPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    vehicleId: string;
    orderType: MaintenanceOrderType;
    status?: MaintenanceOrderStatus | undefined;
    description: string;
    providerName?: string | null | undefined;
    odometerKm?: number | undefined;
    nextDueKm?: number | null | undefined;
    nextDueDateIso?: string | null | undefined;
    costCents?: number | undefined;
  },
): Promise<{ id: string }> {
  if (!input.description?.trim()) {
    throw new Error('Descricao da manutencao obrigatoria.');
  }
  const status: MaintenanceOrderStatus = input.status ?? 'OPEN';

  return withTenantContext(pool, empresaId, async (client) => {
    const vRes = await client.query<{ id: string; plate: string }>(
      'SELECT id, plate FROM frotas.vehicles WHERE id = $1 LIMIT 1',
      [input.vehicleId],
    );
    const vehicle = vRes.rows[0];
    if (!vehicle) throw new Error('Veiculo nao encontrado neste tenant.');

    const id = `os_${crypto.randomUUID().slice(0, 12)}`;
    const nextDueDateIso = input.nextDueDateIso
      ? new Date(input.nextDueDateIso).toISOString()
      : null;

    await client.query(
      `INSERT INTO frotas.maintenance_orders (
         id, empresa_id, vehicle_id, order_type, status, description,
         provider_name, odometer_km, next_due_km, next_due_date, cost_cents
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        empresaId,
        vehicle.id,
        input.orderType,
        status,
        input.description.trim(),
        input.providerName?.trim() || null,
        Math.max(0, Math.round(Number(input.odometerKm ?? 0))),
        input.nextDueKm ? Math.round(input.nextDueKm) : null,
        nextDueDateIso,
        Math.max(0, Math.round(Number(input.costCents ?? 0))),
      ],
    );

    if (status === 'IN_PROGRESS') {
      await client.query(
        `UPDATE frotas.vehicles SET status = 'MAINTENANCE', updated_at = NOW() WHERE id = $1`,
        [vehicle.id],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'MAINTENANCE_ORDER_CREATED',
      entityType: 'maintenance_order',
      entityId: id,
      payload: {
        plate: vehicle.plate,
        orderType: input.orderType,
        status,
        costCents: Math.max(0, Math.round(Number(input.costCents ?? 0))),
      },
    });

    return { id };
  });
}

export async function updateMaintenanceStatusPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  orderId: string,
  input: { status: MaintenanceOrderStatus; costCents?: number | undefined },
): Promise<{ id: string; status: MaintenanceOrderStatus }> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string; vehicle_id: string }>(
      `UPDATE frotas.maintenance_orders
          SET status = $2,
              cost_cents = COALESCE($3, cost_cents),
              completed_at = CASE WHEN $2 = 'COMPLETED' THEN NOW() ELSE completed_at END,
              updated_at = NOW()
        WHERE id = $1
        RETURNING id, vehicle_id`,
      [
        orderId,
        input.status,
        input.costCents !== undefined ? Math.max(0, Math.round(input.costCents)) : null,
      ],
    );
    const updated = res.rows[0];
    if (!updated) throw new Error('Ordem de manutencao nao encontrada.');

    if (input.status === 'IN_PROGRESS') {
      await client.query(
        `UPDATE frotas.vehicles SET status = 'MAINTENANCE', updated_at = NOW() WHERE id = $1`,
        [updated.vehicle_id],
      );
    } else if (input.status === 'COMPLETED' || input.status === 'CANCELLED') {
      await client.query(
        `UPDATE frotas.vehicles SET status = 'ACTIVE', updated_at = NOW() WHERE id = $1 AND status = 'MAINTENANCE'`,
        [updated.vehicle_id],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'MAINTENANCE_ORDER_UPDATED',
      entityType: 'maintenance_order',
      entityId: updated.id,
      payload: {
        status: input.status,
        costCents: input.costCents ?? null,
      },
    });

    return { id: updated.id, status: input.status };
  });
}
