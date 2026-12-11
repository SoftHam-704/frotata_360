import {
  calculateFleetRiskAndSavings,
  type AuditedSavingsEvent,
  type FleetRiskAndSavingsSummary,
  type OpenFineSnapshot,
} from '../../../../packages/shared-domain/src/roi-engine.ts';
import { nicRiskForFine } from '../../../../packages/shared-domain/src/fine-rules.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

export interface CostRankingEntry {
  key: string;
  label: string;
  finesCount: number;
  totalOriginalCents: number;
  pendingNicRiskCents: number;
  /** Multas pendentes de indicacao sem dado de cabimento (admite_indicacao nulo): fora do risco, nunca zero silencioso. */
  nicSemDadoCount: number;
}

export interface ForensicFleetReport {
  financialSummary: FleetRiskAndSavingsSummary;
  rankings: {
    byDriver: CostRankingEntry[];
    byPlate: CostRankingEntry[];
  };
}

interface FineReportRow {
  plate: string;
  original_amount_cents: number;
  sne_eligible: boolean;
  sne_deadline: string | null;
  driver_id_pending: boolean;
  driver_id_deadline: string | null;
  /** D-56: ausente no schema legado por tenant = sem dado. */
  admite_indicacao?: boolean | null;
  status: string;
  nominated_driver_id: string | null;
  nominated_driver_name: string | null;
}

function daysBetween(targetIso: string | null, nowMs: number): number | undefined {
  if (!targetIso) return undefined;
  return Math.ceil((new Date(targetIso).getTime() - nowMs) / 86_400_000);
}

/**
 * Constroi o Extrato Forense de Economia Real + Rankings de Custo por Motorista e Placa.
 * Garante honestidade financeira: nunca credita ao software o desconto SNE 40% do governo.
 */
export async function buildForensicFleetReportPg(
  pool: PgPoolLike,
  schemaName: string,
  params: {
    activeVehiclesCount: number;
    pricePerVehicleCents: number;
    criticalDaysThreshold?: number;
    nowMs?: number;
  },
): Promise<ForensicFleetReport> {
  const nowMs = params.nowMs ?? Date.now();

  const { fines, savings } = await withTenantSchema(pool, schemaName, async (client) => {
    const finesRes = await client.query<FineReportRow>(
      `SELECT f.plate,
              f.original_amount_cents,
              f.sne_eligible,
              f.sne_deadline,
              f.driver_id_pending,
              f.driver_id_deadline,
              f.status,
              f.nominated_driver_id,
              d.name AS nominated_driver_name
         FROM traffic_fines f
         LEFT JOIN drivers d ON d.id = f.nominated_driver_id`,
    );

    const savingsRes = await client.query<{
      event_type: 'SNE_DEADLINE_RESCUED' | 'NIC_AVOIDED_BY_NOMINATION';
      avoided_cost_cents: number;
    }>('SELECT event_type, avoided_cost_cents FROM audited_savings');

    return {
      fines: finesRes.rows,
      savings: savingsRes.rows,
    };
  });

  const openFines: OpenFineSnapshot[] = fines
    .filter((f) => f.status !== 'PAID_SNE' && f.status !== 'PAID_FULL' && f.status !== 'CANCELLED')
    .map((f) => ({
      originalAmountCents: Number(f.original_amount_cents),
      sneDiscount40Eligible: Boolean(f.sne_eligible),
      daysToSneDeadline: daysBetween(f.sne_deadline, nowMs),
      admiteIndicacao: f.admite_indicacao,
      driverIdentificationPending: Boolean(f.driver_id_pending),
      daysToDriverIdDeadline: daysBetween(f.driver_id_deadline, nowMs),
    }));

  const auditedEvents: AuditedSavingsEvent[] = savings.map((s) => ({
    type: s.event_type,
    avoidedCostCents: Number(s.avoided_cost_cents),
  }));

  const financialSummary = calculateFleetRiskAndSavings({
    activeVehiclesCount: params.activeVehiclesCount,
    pricePerVehicleCents: params.pricePerVehicleCents,
    criticalDaysThreshold: params.criticalDaysThreshold ?? 7,
    openFines,
    auditedEvents,
  });

  const driverMap = new Map<string, CostRankingEntry>();
  const plateMap = new Map<string, CostRankingEntry>();

  for (const fine of fines) {
    const amount = Number(fine.original_amount_cents);
    // D-56: NIC so para multa que admite indicacao; sem dado entra na contagem propria
    const nicResult = fine.driver_id_pending
      ? nicRiskForFine({ originalCents: amount, admiteIndicacao: fine.admite_indicacao })
      : null;
    const nicRisk = nicResult?.status === 'RISCO' ? nicResult.nicCents : 0;
    const nicSemDado = nicResult?.status === 'SEM_DADO' ? 1 : 0;

    // Ranking por Placa
    const plateEntry = plateMap.get(fine.plate) ?? {
      key: fine.plate,
      label: fine.plate,
      finesCount: 0,
      totalOriginalCents: 0,
      pendingNicRiskCents: 0,
      nicSemDadoCount: 0,
    };
    plateEntry.finesCount += 1;
    plateEntry.totalOriginalCents += amount;
    plateEntry.pendingNicRiskCents += nicRisk;
    plateEntry.nicSemDadoCount += nicSemDado;
    plateMap.set(fine.plate, plateEntry);

    // Ranking por Motorista
    const driverKey = fine.nominated_driver_id ?? 'UNASSIGNED';
    const driverLabel = fine.nominated_driver_name ?? 'Sem condutor indicado';
    const driverEntry = driverMap.get(driverKey) ?? {
      key: driverKey,
      label: driverLabel,
      finesCount: 0,
      totalOriginalCents: 0,
      pendingNicRiskCents: 0,
      nicSemDadoCount: 0,
    };
    driverEntry.finesCount += 1;
    driverEntry.totalOriginalCents += amount;
    driverEntry.pendingNicRiskCents += nicRisk;
    driverEntry.nicSemDadoCount += nicSemDado;
    driverMap.set(driverKey, driverEntry);
  }

  const sortByCostDesc = (a: CostRankingEntry, b: CostRankingEntry) =>
    b.totalOriginalCents - a.totalOriginalCents;

  return {
    financialSummary,
    rankings: {
      byDriver: [...driverMap.values()].sort(sortByCostDesc),
      byPlate: [...plateMap.values()].sort(sortByCostDesc),
    },
  };
}
