import crypto from 'node:crypto';
import {
  normalizeCnpj,
  normalizeCpf,
  normalizePlate,
  normalizeRenavam,
} from '../../../../packages/shared-domain/src/value-objects/br-identifiers.ts';
import type { BrazilianUf } from '../../../../packages/shared-domain/src/uf-capabilities.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

export type CnhStatus = 'VALIDA' | 'VENCENDO_30D' | 'VENCIDA';

export interface PgLegalEntityInput {
  id?: string;
  cnpj: string;
  legalName: string;
  uf: BrazilianUf;
  primaryCnae: string;
  secondaryCnaes?: string[];
  isIteBodybuilder?: boolean;
}

export interface PgVehicleInput {
  id?: string;
  legalEntityId: string;
  plate: string;
  renavam: string;
  uf: BrazilianUf;
  modelName?: string;
  crlvExpiresAtIso?: string | null;
  hasActiveGravame?: boolean;
}

export interface PgDriverInput {
  id?: string;
  name: string;
  cpf: string;
  cnhNumber: string;
  cnhCategory: string;
  cnhExpiresAtIso: string;
  phoneWhatsapp?: string | null;
}

export interface PgDriverAssignmentInput {
  id?: string;
  vehicleId: string;
  driverId: string;
  startedAtIso: string;
  endedAtIso?: string | null;
  source?: 'LOCAL' | 'TYRESCONTROL' | 'MEUDFE';
}

export function computeCnhStatus(cnhExpiresAtIso: string, nowMs = Date.now()): CnhStatus {
  const diffDays = Math.ceil((new Date(cnhExpiresAtIso).getTime() - nowMs) / 86_400_000);
  if (diffDays < 0) return 'VENCIDA';
  if (diffDays <= 30) return 'VENCENDO_30D';
  return 'VALIDA';
}

export async function upsertLegalEntityPg(
  pool: PgPoolLike,
  schemaName: string,
  input: PgLegalEntityInput,
) {
  const cnpj = normalizeCnpj(input.cnpj);
  const id = input.id ?? `le_${crypto.randomUUID()}`;
  const secondaryCnaes = input.secondaryCnaes ?? [];
  const isIte = input.isIteBodybuilder ?? false;

  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      id: string;
      cnpj: string;
      legal_name: string;
      uf: BrazilianUf;
      primary_cnae: string;
    }>(
      `INSERT INTO legal_entities (
         id, cnpj, legal_name, uf, primary_cnae, secondary_cnaes, is_ite_bodybuilder
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (cnpj) DO UPDATE SET
         legal_name = EXCLUDED.legal_name,
         uf = EXCLUDED.uf,
         primary_cnae = EXCLUDED.primary_cnae,
         secondary_cnaes = EXCLUDED.secondary_cnaes,
         is_ite_bodybuilder = EXCLUDED.is_ite_bodybuilder,
         updated_at = NOW()
       RETURNING id, cnpj, legal_name, uf, primary_cnae`,
      [id, cnpj, input.legalName.trim(), input.uf, input.primaryCnae.trim(), secondaryCnaes, isIte],
    );
    return res.rows[0];
  });
}

export async function createVehiclePg(
  pool: PgPoolLike,
  schemaName: string,
  input: PgVehicleInput,
) {
  const plate = normalizePlate(input.plate);
  const renavam = normalizeRenavam(input.renavam);
  const id = input.id ?? `veh_${crypto.randomUUID()}`;

  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      id: string;
      legal_entity_id: string;
      plate: string;
      renavam: string;
      uf: BrazilianUf;
      status: string;
    }>(
      `INSERT INTO vehicles (
         id, legal_entity_id, plate, renavam, uf, model_name, crlv_expires_at, has_active_gravame
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, legal_entity_id, plate, renavam, uf, status`,
      [
        id,
        input.legalEntityId,
        plate,
        renavam,
        input.uf,
        input.modelName ?? null,
        input.crlvExpiresAtIso ?? null,
        input.hasActiveGravame ?? false,
      ],
    );
    return res.rows[0];
  });
}

export async function findVehicleByPlatePg(
  pool: PgPoolLike,
  schemaName: string,
  rawPlate: string,
) {
  const plate = normalizePlate(rawPlate);
  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      id: string;
      legal_entity_id: string;
      plate: string;
      renavam: string;
      uf: BrazilianUf;
      status: string;
    }>(
      `SELECT id, legal_entity_id, plate, renavam, uf, status
         FROM vehicles
        WHERE plate = $1
        LIMIT 1`,
      [plate],
    );
    return res.rows[0] ?? null;
  });
}

export async function createDriverPg(
  pool: PgPoolLike,
  schemaName: string,
  input: PgDriverInput,
) {
  const cpf = normalizeCpf(input.cpf);
  const id = input.id ?? `drv_${crypto.randomUUID()}`;

  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      id: string;
      name: string;
      cpf: string;
      cnh_number: string;
      cnh_category: string;
      cnh_expires_at: string;
      phone_whatsapp: string | null;
      status: string;
    }>(
      `INSERT INTO drivers (
         id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status`,
      [
        id,
        input.name.trim(),
        cpf,
        input.cnhNumber.trim(),
        input.cnhCategory.trim().toUpperCase(),
        input.cnhExpiresAtIso,
        input.phoneWhatsapp ?? null,
      ],
    );
    return res.rows[0];
  });
}

export async function listDriversWithCnhStatusPg(
  pool: PgPoolLike,
  schemaName: string,
  nowMs = Date.now(),
) {
  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      id: string;
      name: string;
      cpf: string;
      cnh_number: string;
      cnh_category: string;
      cnh_expires_at: string;
      phone_whatsapp: string | null;
      status: string;
    }>(
      `SELECT id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status
         FROM drivers
        ORDER BY name ASC`,
    );
    return res.rows.map((row) => ({
      ...row,
      cnhStatus: computeCnhStatus(row.cnh_expires_at, nowMs),
    }));
  });
}

export async function assignDriverToVehiclePg(
  pool: PgPoolLike,
  schemaName: string,
  input: PgDriverAssignmentInput,
) {
  const id = input.id ?? `asg_${crypto.randomUUID()}`;
  const source = input.source ?? 'LOCAL';

  return withTenantSchema(pool, schemaName, async (client) => {
    if (source === 'LOCAL') {
      await client.query(
        `UPDATE vehicle_driver_assignments
            SET ended_at = $2
          WHERE vehicle_id = $1 AND ended_at IS NULL AND source = 'LOCAL'`,
        [input.vehicleId, input.startedAtIso],
      );
    }

    const res = await client.query<{
      id: string;
      vehicle_id: string;
      driver_id: string;
      started_at: string;
      ended_at: string | null;
      source: string;
    }>(
      `INSERT INTO vehicle_driver_assignments (
         id, vehicle_id, driver_id, started_at, ended_at, source
       ) VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, vehicle_id, driver_id, started_at, ended_at, source`,
      [id, input.vehicleId, input.driverId, input.startedAtIso, input.endedAtIso ?? null, source],
    );
    return res.rows[0];
  });
}

export async function findSuggestedDriverForVehicleAtPg(
  pool: PgPoolLike,
  schemaName: string,
  vehicleId: string,
  infractionDateIso: string,
) {
  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      assignment_id: string;
      driver_id: string;
      driver_name: string;
      driver_cpf: string;
      phone_whatsapp: string | null;
      source: string;
    }>(
      `SELECT a.id AS assignment_id,
              d.id AS driver_id,
              d.name AS driver_name,
              d.cpf AS driver_cpf,
              d.phone_whatsapp,
              a.source
         FROM vehicle_driver_assignments a
         JOIN drivers d ON d.id = a.driver_id
        WHERE a.vehicle_id = $1
          AND a.started_at <= $2
          AND (a.ended_at IS NULL OR a.ended_at >= $2)
        ORDER BY a.started_at DESC
        LIMIT 1`,
      [vehicleId, infractionDateIso],
    );
    return res.rows[0] ?? null;
  });
}
