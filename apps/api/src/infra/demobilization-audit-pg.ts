import crypto from 'node:crypto';
import {
  DEFAULT_SALE_NOTIFICATION_DAYS,
  UF_CAPABILITIES_2026,
  decideDemobilizationTrack,
  normalizeCnae,
  type BrazilianUf,
  type DemobilizationTrack,
} from '../../../../packages/shared-domain/src/uf-capabilities.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';

export type DemobilizationCaseStatus =
  | 'READY_FOR_DISPATCH'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export interface DemobilizationCaseRecord {
  id: string;
  vehicleId: string;
  plate: string;
  vehicleUf: BrazilianUf;
  sellerCnpj: string;
  sellerPrimaryCnae: string;
  buyerName: string | null;
  buyerDocument: string | null;
  saleValueCents: number;
  recommendedTrack: DemobilizationTrack;
  routingReason: string;
  dispensesPhysicalInspection: boolean;
  saleNotificationDeadlineDays: number;
  status: DemobilizationCaseStatus;
  createdAtIso: string;
  updatedAtIso: string;
}

interface DemobRow {
  id: string;
  vehicle_id: string;
  plate: string;
  vehicle_uf: string;
  seller_cnpj: string;
  seller_primary_cnae: string;
  buyer_name: string | null;
  buyer_document: string | null;
  sale_value_cents: string | number;
  recommended_track: DemobilizationTrack;
  routing_reason: string;
  dispenses_physical_inspection: boolean;
  sale_notification_deadline_days: number;
  status: DemobilizationCaseStatus;
  created_at: string;
  updated_at: string;
}

function mapDemobRow(row: DemobRow): DemobilizationCaseRecord {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    plate: row.plate,
    vehicleUf: row.vehicle_uf.trim() as BrazilianUf,
    sellerCnpj: row.seller_cnpj,
    sellerPrimaryCnae: row.seller_primary_cnae,
    buyerName: row.buyer_name,
    buyerDocument: row.buyer_document,
    saleValueCents: Number(row.sale_value_cents ?? 0),
    recommendedTrack: row.recommended_track,
    routingReason: row.routing_reason,
    dispensesPhysicalInspection: Boolean(row.dispenses_physical_inspection),
    saleNotificationDeadlineDays: Number(row.sale_notification_deadline_days ?? DEFAULT_SALE_NOTIFICATION_DAYS),
    status: row.status,
    createdAtIso: new Date(row.created_at).toISOString(),
    updatedAtIso: new Date(row.updated_at).toISOString(),
  };
}

export async function listDemobilizationCasesPg(pool: PgPoolLike, empresaId: number) {
  const items = await withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<DemobRow>(
      `SELECT id, vehicle_id, plate, vehicle_uf, seller_cnpj, seller_primary_cnae,
              buyer_name, buyer_document, sale_value_cents, recommended_track,
              routing_reason, dispenses_physical_inspection, sale_notification_deadline_days,
              status, created_at, updated_at
         FROM frotas.demobilization_cases
        ORDER BY created_at DESC`,
    );
    return res.rows.map(mapDemobRow);
  });

  return {
    items,
    ufCapabilities: UF_CAPABILITIES_2026,
  };
}

export async function createDemobilizationCasePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    vehicleId: string;
    sellerPrimaryCnae?: string | undefined;
    sellerSecondaryCnaes?: string[] | undefined;
    isIteBodybuilder?: boolean | undefined;
    buyerName?: string | null | undefined;
    buyerDocument?: string | null | undefined;
    saleValueCents?: number | undefined;
  },
): Promise<DemobilizationCaseRecord> {
  return withTenantContext(pool, empresaId, async (client) => {
    const vRes = await client.query<{
      id: string;
      plate: string;
      uf: string;
      has_active_gravame: boolean;
      status: string;
    }>(
      `SELECT id, plate, uf, has_active_gravame, status
         FROM frotas.vehicles
        WHERE id = $1`,
      [input.vehicleId],
    );
    const vehicle = vRes.rows[0];
    if (!vehicle) {
      throw new Error('Veiculo nao encontrado neste tenant.');
    }

    const leRes = await client.query<{
      id: string;
      cnpj: string;
      primary_cnae: string;
      secondary_cnaes: string[] | null;
      is_ite_bodybuilder: boolean;
    }>(
      `SELECT id, cnpj, primary_cnae, secondary_cnaes, is_ite_bodybuilder
         FROM frotas.legal_entities
        ORDER BY created_at ASC
        LIMIT 1`,
    );
    const legalEntity = leRes.rows[0];
    const sellerCnpj = (legalEntity?.cnpj ?? '00000000000000').replace(/\D/g, '').slice(0, 14);
    const sellerPrimaryCnae = normalizeCnae(
      input.sellerPrimaryCnae?.trim() || legalEntity?.primary_cnae || '4930202',
    );
    const sellerSecondaryCnaes = input.sellerSecondaryCnaes ?? legalEntity?.secondary_cnaes ?? [];
    const isIteBodybuilder =
      input.isIteBodybuilder ?? Boolean(legalEntity?.is_ite_bodybuilder);

    // Art. 30 CONTRAN: se houver certificado A1 ACTIVE vencido, bloqueia operacao externa
    const certRes = await client.query<{ valid_to: string }>(
      `SELECT valid_to
         FROM frotas.certificates_a1
        WHERE status = 'ACTIVE'
        ORDER BY created_at DESC
        LIMIT 1`,
    );
    const activeCert = certRes.rows[0];
    const isCertificateExpired = activeCert
      ? new Date(activeCert.valid_to).getTime() <= Date.now()
      : false;

    const vehicleUf = vehicle.uf.trim().toUpperCase() as BrazilianUf;
    if (!(vehicleUf in UF_CAPABILITIES_2026)) {
      throw new Error(`UF invalida para desmobilizacao: ${vehicleUf}`);
    }

    const decision = decideDemobilizationTrack({
      vehicleUf,
      sellerPrimaryCnae,
      sellerSecondaryCnaes,
      isIteBodybuilder,
      hasActiveFinancingGravame: Boolean(vehicle.has_active_gravame),
      isCertificateExpired,
    });

    const id = `demob_${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const saleValueCents = Math.max(0, Math.round(Number(input.saleValueCents ?? 0)));

    await client.query(
      `INSERT INTO frotas.demobilization_cases (
         id, empresa_id, vehicle_id, plate, vehicle_uf, seller_cnpj,
         seller_primary_cnae, buyer_name, buyer_document, sale_value_cents,
         recommended_track, routing_reason, dispenses_physical_inspection,
         sale_notification_deadline_days, status, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'READY_FOR_DISPATCH', $15, $15)`,
      [
        id,
        empresaId,
        vehicle.id,
        vehicle.plate,
        vehicleUf,
        sellerCnpj,
        sellerPrimaryCnae,
        input.buyerName?.trim() || null,
        input.buyerDocument?.trim() || null,
        saleValueCents,
        decision.track,
        decision.reason,
        decision.dispensesPhysicalEntryInspection,
        DEFAULT_SALE_NOTIFICATION_DAYS,
        nowIso,
      ],
    );

    await client.query(
      `UPDATE frotas.vehicles
          SET status = 'DEMOBILIZING', updated_at = NOW()
        WHERE id = $1`,
      [vehicle.id],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DEMOBILIZATION_CASE_CREATED',
      entityType: 'DEMOBILIZATION_CASE',
      entityId: id,
      payload: {
        vehicleId: vehicle.id,
        plate: vehicle.plate,
        vehicleUf,
        sellerPrimaryCnae,
        recommendedTrack: decision.track,
        dispensesPhysicalInspection: decision.dispensesPhysicalEntryInspection,
        saleValueCents,
      },
    });

    return {
      id,
      vehicleId: vehicle.id,
      plate: vehicle.plate,
      vehicleUf,
      sellerCnpj,
      sellerPrimaryCnae,
      buyerName: input.buyerName?.trim() || null,
      buyerDocument: input.buyerDocument?.trim() || null,
      saleValueCents,
      recommendedTrack: decision.track,
      routingReason: decision.reason,
      dispensesPhysicalInspection: decision.dispensesPhysicalEntryInspection,
      saleNotificationDeadlineDays: DEFAULT_SALE_NOTIFICATION_DAYS,
      status: 'READY_FOR_DISPATCH',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
  });
}

export async function updateDemobilizationCaseStatusPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  caseId: string,
  nextStatus: DemobilizationCaseStatus,
): Promise<{ id: string; status: DemobilizationCaseStatus; vehicleId: string }> {
  const validStatuses = new Set<DemobilizationCaseStatus>([
    'READY_FOR_DISPATCH',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
  ]);
  if (!validStatuses.has(nextStatus)) {
    throw new Error(`Status de desmobilizacao invalido: ${nextStatus}`);
  }

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string; vehicle_id: string; plate: string }>(
      `UPDATE frotas.demobilization_cases
          SET status = $2, updated_at = NOW()
        WHERE id = $1
        RETURNING id, vehicle_id, plate`,
      [caseId, nextStatus],
    );
    const updated = res.rows[0];
    if (!updated) {
      throw new Error('Processo de desmobilizacao nao encontrado.');
    }

    if (nextStatus === 'COMPLETED') {
      await client.query(
        `UPDATE frotas.vehicles SET status = 'INACTIVE', updated_at = NOW() WHERE id = $1`,
        [updated.vehicle_id],
      );
    } else if (nextStatus === 'CANCELLED') {
      await client.query(
        `UPDATE frotas.vehicles SET status = 'ACTIVE', updated_at = NOW() WHERE id = $1`,
        [updated.vehicle_id],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'DEMOBILIZATION_STATUS_UPDATED',
      entityType: 'DEMOBILIZATION_CASE',
      entityId: updated.id,
      payload: {
        plate: updated.plate,
        nextStatus,
      },
    });

    return {
      id: updated.id,
      status: nextStatus,
      vehicleId: updated.vehicle_id,
    };
  });
}

export interface AuditEventRow {
  id: number;
  actor_user_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  payload_json: unknown;
  occurred_at_ntp: string;
  prev_hash: string;
  event_hash: string;
}

export interface VerifiedAuditTrailResponse {
  valid: boolean;
  totalEvents: number;
  latestHash: string | null;
  brokenEventId: number | null;
  items: AuditEventRow[];
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export async function getAuditTrailWithVerificationPg(
  pool: PgPoolLike,
  empresaId: number,
  limit = 100,
): Promise<VerifiedAuditTrailResponse> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<AuditEventRow>(
      `SELECT id, actor_user_id, action, entity_type, entity_id,
              payload_json, occurred_at_ntp, prev_hash, event_hash
         FROM frotas.audit_events
        ORDER BY id ASC`,
    );

    const rows = res.rows;
    let expectedPrevHash = 'GENESIS';
    let valid = true;
    let brokenEventId: number | null = null;

    for (const row of rows) {
      if (row.prev_hash !== expectedPrevHash || !SHA256_HEX_RE.test(row.event_hash)) {
        valid = false;
        brokenEventId = Number(row.id);
        break;
      }
      expectedPrevHash = row.event_hash;
    }

    const latestHash = rows[rows.length - 1]?.event_hash ?? null;
    const recentDesc = rows
      .slice(-Math.max(1, limit))
      .reverse()
      .map((r) => ({
        ...r,
        id: Number(r.id),
        occurred_at_ntp: new Date(r.occurred_at_ntp).toISOString(),
      }));

    return {
      valid,
      totalEvents: rows.length,
      latestHash,
      brokenEventId,
      items: recentDesc,
    };
  });
}
