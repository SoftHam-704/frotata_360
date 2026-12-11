import crypto from 'node:crypto';
import {
  evaluateSneCredit,
  sneAmountToPayCents,
} from '../../../../packages/shared-domain/src/fine-rules.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { effectiveSneEligible, toDeadline } from './control-tower-domain.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';

export type AssignmentSource = 'LOCAL' | 'TYRESCONTROL' | 'MEUDFE';
export type VehicleDocType = 'CRLV_E' | 'APOLICE_SEGURO' | 'LAUDO_VISTORIA' | 'OUTRO';

const ALLOWED_DOC_MIMES = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);
const MAX_DOC_BYTES = 3 * 1024 * 1024; // 3 MB

export interface VehicleDriverAssignmentItem {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  driverId: string;
  driverName: string;
  startedAtIso: string;
  endedAtIso: string | null;
  source: AssignmentSource;
  active: boolean;
}

export async function listAssignmentsPg(
  pool: PgPoolLike,
  empresaId: number,
): Promise<VehicleDriverAssignmentItem[]> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      id: string;
      vehicle_id: string;
      plate: string;
      model_name: string | null;
      driver_id: string;
      driver_name: string;
      started_at: string;
      ended_at: string | null;
      source: AssignmentSource;
    }>(
      `SELECT a.id,
              a.vehicle_id,
              v.plate,
              v.model_name,
              a.driver_id,
              d.name AS driver_name,
              a.started_at,
              a.ended_at,
              a.source
         FROM frotas.vehicle_driver_assignments a
         JOIN frotas.vehicles v ON v.id = a.vehicle_id
         JOIN frotas.drivers d ON d.id = a.driver_id
        ORDER BY (a.ended_at IS NULL) DESC, a.started_at DESC
        LIMIT 200`,
    );

    return res.rows.map((r) => ({
      id: r.id,
      vehicleId: r.vehicle_id,
      plate: r.plate,
      modelName: r.model_name ?? 'Veículo',
      driverId: r.driver_id,
      driverName: r.driver_name,
      startedAtIso: new Date(r.started_at).toISOString(),
      endedAtIso: r.ended_at ? new Date(r.ended_at).toISOString() : null,
      source: r.source,
      active: r.ended_at === null,
    }));
  });
}

export async function createAssignmentPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    vehicleId: string;
    driverId: string;
    startedAtIso?: string | undefined;
    endedAtIso?: string | null | undefined;
    source?: AssignmentSource | undefined;
    closePreviousActive?: boolean | undefined;
  },
): Promise<{ id: string; vehicleId: string; driverId: string; startedAtIso: string }> {
  const startedAtIso = input.startedAtIso
    ? new Date(input.startedAtIso).toISOString()
    : new Date().toISOString();
  const endedAtIso = input.endedAtIso ? new Date(input.endedAtIso).toISOString() : null;
  const source: AssignmentSource = input.source ?? 'LOCAL';

  return withTenantContext(pool, empresaId, async (client) => {
    const vRes = await client.query<{ id: string; plate: string }>(
      'SELECT id, plate FROM frotas.vehicles WHERE id = $1 LIMIT 1',
      [input.vehicleId],
    );
    const vehicle = vRes.rows[0];
    if (!vehicle) {
      throw new Error('Veiculo nao encontrado neste tenant.');
    }

    const dRes = await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM frotas.drivers WHERE id = $1 LIMIT 1',
      [input.driverId],
    );
    const driver = dRes.rows[0];
    if (!driver) {
      throw new Error('Motorista nao encontrado neste tenant.');
    }

    // Encerra vinculo aberto anterior do mesmo veiculo para evitar 2 condutores simultaneos
    if (input.closePreviousActive !== false && endedAtIso === null) {
      await client.query(
        `UPDATE frotas.vehicle_driver_assignments
            SET ended_at = $2
          WHERE vehicle_id = $1 AND ended_at IS NULL`,
        [vehicle.id, startedAtIso],
      );
    }

    const id = `asg_${crypto.randomUUID().slice(0, 12)}`;
    await client.query(
      `INSERT INTO frotas.vehicle_driver_assignments (
         id, empresa_id, vehicle_id, driver_id, started_at, ended_at, source
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, empresaId, vehicle.id, driver.id, startedAtIso, endedAtIso, source],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_DRIVER_ASSIGNED',
      entityType: 'vehicle_driver_assignment',
      entityId: id,
      payload: {
        vehicleId: vehicle.id,
        plate: vehicle.plate,
        driverId: driver.id,
        driverName: driver.name,
        startedAtIso,
        endedAtIso,
        source,
      },
    });

    return { id, vehicleId: vehicle.id, driverId: driver.id, startedAtIso };
  });
}

export async function closeAssignmentPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  assignmentId: string,
  endedAtIso?: string,
): Promise<{ id: string; endedAtIso: string }> {
  const endIso = endedAtIso ? new Date(endedAtIso).toISOString() : new Date().toISOString();

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string; vehicle_id: string; driver_id: string }>(
      `UPDATE frotas.vehicle_driver_assignments
          SET ended_at = $2
        WHERE id = $1 AND ended_at IS NULL
        RETURNING id, vehicle_id, driver_id`,
      [assignmentId, endIso],
    );
    const updated = res.rows[0];
    if (!updated) {
      throw new Error('Vinculo ativo nao encontrado ou ja encerrado.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_DRIVER_UNASSIGNED',
      entityType: 'vehicle_driver_assignment',
      entityId: updated.id,
      payload: {
        vehicleId: updated.vehicle_id,
        driverId: updated.driver_id,
        endedAtIso: endIso,
      },
    });

    return { id: updated.id, endedAtIso: endIso };
  });
}

export async function findDriverAtTimestampPg(
  pool: PgPoolLike,
  empresaId: number,
  vehicleId: string,
  atIso: string,
): Promise<{ driverId: string; driverName: string; assignmentId: string } | null> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string; driver_id: string; driver_name: string }>(
      `SELECT a.id, a.driver_id, d.name AS driver_name
         FROM frotas.vehicle_driver_assignments a
         JOIN frotas.drivers d ON d.id = a.driver_id
        WHERE a.vehicle_id = $1
          AND a.started_at <= $2::timestamptz
          AND (a.ended_at IS NULL OR a.ended_at >= $2::timestamptz)
        ORDER BY a.started_at DESC
        LIMIT 1`,
      [vehicleId, atIso],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      assignmentId: row.id,
      driverId: row.driver_id,
      driverName: row.driver_name,
    };
  });
}

/** I1: tolerancia entre a data de pagamento informada e o instante do servidor para a economia valer como AUDITADA. */
const RETROACTIVE_PAYMENT_TOLERANCE_MS = 10 * 60 * 1000;
const RETROACTIVE_REASON = 'DATA_DE_PAGAMENTO_RETROATIVA: data de pagamento informada pelo gestor, anterior ao registro no servidor em mais de 10 minutos';

export async function settleFinePg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  fineId: string,
  input: {
    mode: 'PAID_SNE' | 'PAID_FULL';
    paidAmountCents?: number | undefined;
    paidAtIso?: string | undefined;
    receiptRef?: string | undefined;
    nowMs?: number | undefined;
  },
): Promise<{
  fineId: string;
  status: 'PAID_SNE' | 'PAID_FULL';
  paidAmountCents: number;
  paidAtIso: string;
  sneSavingsReferenceCents: number;
  auditedRescuedCents: number;
  /** I1: AUDITADA so quando o pagamento vale pelo instante do servidor; data retroativa informada = NAO_AUDITADA. */
  savingAuditStatus: 'AUDITADA' | 'NAO_AUDITADA' | null;
}> {
  if (input.mode !== 'PAID_SNE' && input.mode !== 'PAID_FULL') {
    throw new Error('Modo de liquidacao invalido (use PAID_SNE ou PAID_FULL).');
  }

  const nowMs = input.nowMs ?? Date.now();
  // M6 (regra): sem paidAtIso o pagamento e "registrado agora" e vale o INSTANTE DO SERVIDOR (tambem para o credito do SNE).
  // paidAtIso informado pelo cliente so e aceito se for uma data valida, nao futura (> agora do servidor) e nao anterior
  // a data da infracao; o instante em que o servidor registrou fica no evento WORM (registeredAtIso).
  // I1: data informada anterior ao servidor em mais de 10 min e "retroativa": a economia que ela gerar nasce NAO_AUDITADA.
  let paidAtIso = new Date(nowMs).toISOString();
  let retroactiveByManager = false;
  if (input.paidAtIso !== undefined && input.paidAtIso !== null && input.paidAtIso !== '') {
    const informedMs = Date.parse(input.paidAtIso);
    if (!Number.isFinite(informedMs)) {
      throw new Error('Data de pagamento invalida.');
    }
    if (informedMs > nowMs) {
      throw new Error('Data de pagamento invalida: nao pode ser futura.');
    }
    paidAtIso = new Date(informedMs).toISOString();
    retroactiveByManager = informedMs < nowMs - RETROACTIVE_PAYMENT_TOLERANCE_MS;
  }

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      id: string;
      plate: string;
      ait_number: string;
      original_amount_cents: string | number;
      sne_eligible: boolean | null;
      sne_eligible_source: string | null;
      sne_deadline: string | null;
      sne_deadline_source: string | null;
      infraction_date: string;
      status: string;
    }>(
      `SELECT id, plate, ait_number, original_amount_cents, sne_eligible, sne_eligible_source, sne_deadline, sne_deadline_source,
              infraction_date, status
         FROM frotas.traffic_fines
        WHERE id = $1
        LIMIT 1`,
      [fineId],
    );
    const fine = res.rows[0];
    if (!fine) {
      throw new Error('Multa nao encontrada neste tenant.');
    }
    if (fine.status === 'PAID_SNE' || fine.status === 'PAID_FULL' || fine.status === 'CANCELLED') {
      throw new Error(`Multa ja foi liquidada ou cancelada (${fine.status}).`);
    }

    if (Date.parse(paidAtIso) < new Date(fine.infraction_date).getTime()) {
      throw new Error('Data de pagamento invalida: anterior a data da infracao.');
    }

    const originalCents = Number(fine.original_amount_cents ?? 0);
    const defaultPaid =
      input.mode === 'PAID_SNE' ? sneAmountToPayCents(originalCents) : originalCents;
    const paidAmountCents =
      input.paidAmountCents !== undefined && Number.isFinite(input.paidAmountCents)
        ? Math.max(0, Math.round(input.paidAmountCents))
        : defaultPaid;

    const sneSavingsReferenceCents =
      input.mode === 'PAID_SNE' ? Math.max(0, originalCents - paidAmountCents) : 0;

    // D-52 (a): SNE so credita com sne_eligible = true, pagamento COM desconto (valor pago <= 60% da multa) ate o
    // vencimento de fonte. A regra e a funcao do dominio; elegibilidade desconhecida/legado e prazo sem origem nao creditam.
    let auditedRescuedCents = 0;
    let savingAuditStatus: 'AUDITADA' | 'NAO_AUDITADA' | null = null;
    if (input.mode === 'PAID_SNE') {
      const credit = evaluateSneCredit({
        originalCents,
        sneEligible: effectiveSneEligible(fine.sne_eligible, fine.sne_eligible_source),
        sneDeadline: toDeadline(fine.sne_deadline, fine.sne_deadline_source),
        paidWithDiscountAtMs: paidAmountCents <= sneAmountToPayCents(originalCents) ? Date.parse(paidAtIso) : null,
      });
      if (credit.creditavel && retroactiveByManager) {
        // I1: elegibilidade avaliada pela data informada, mas a economia nao entra nos totais auditados
        savingAuditStatus = 'NAO_AUDITADA';
        await client.query(
          `INSERT INTO frotas.audited_savings (
             id, empresa_id, fine_id, event_type, avoided_cost_cents, occurred_at, audit_status, audit_status_reason
           ) VALUES ($1, $2, $3, 'SNE_DEADLINE_RESCUED', $4, $5, 'NAO_AUDITADA', $6)
           ON CONFLICT (empresa_id, fine_id, event_type) DO NOTHING`,
          [
            `sav_${crypto.randomUUID().slice(0, 12)}`,
            empresaId,
            fine.id,
            credit.valorCents,
            paidAtIso,
            RETROACTIVE_REASON,
          ],
        );
      } else if (credit.creditavel) {
        auditedRescuedCents = credit.valorCents;
        savingAuditStatus = 'AUDITADA';
        await client.query(
          `INSERT INTO frotas.audited_savings (
             id, empresa_id, fine_id, event_type, avoided_cost_cents, occurred_at, audit_status
           ) VALUES ($1, $2, $3, 'SNE_DEADLINE_RESCUED', $4, $5, 'AUDITADA')
           ON CONFLICT (empresa_id, fine_id, event_type) DO NOTHING`,
          [
            `sav_${crypto.randomUUID().slice(0, 12)}`,
            empresaId,
            fine.id,
            auditedRescuedCents,
            paidAtIso,
          ],
        );
      }
    }

    await client.query(
      `UPDATE frotas.traffic_fines
          SET status = $2,
              driver_id_pending = FALSE,
              paid_amount_cents = $3,
              paid_at = $4,
              updated_at = NOW()
        WHERE id = $1`,
      [fine.id, input.mode, paidAmountCents, paidAtIso],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'FINE_SETTLED',
      entityType: 'traffic_fine',
      entityId: fine.id,
      payload: {
        plate: fine.plate,
        aitNumber: fine.ait_number,
        mode: input.mode,
        originalCents,
        paidAmountCents,
        sneSavingsReferenceCents,
        auditedRescuedCents,
        receiptRef: input.receiptRef?.trim() || null,
        paidAtIso,
        registeredAtIso: new Date(nowMs).toISOString(),
        paidAtInformedByManager: input.paidAtIso !== undefined && input.paidAtIso !== null && input.paidAtIso !== '',
        auditStatus: savingAuditStatus,
      },
    });

    return {
      fineId: fine.id,
      status: input.mode,
      paidAmountCents,
      paidAtIso,
      sneSavingsReferenceCents,
      auditedRescuedCents,
      savingAuditStatus,
    };
  });
}

export interface VehicleDocumentMeta {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  docType: VehicleDocType;
  exerciseYear: number | null;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  expiresAtIso: string | null;
  uploadedBy: string;
  createdAtIso: string;
}

export async function listVehicleDocumentsPg(
  pool: PgPoolLike,
  empresaId: number,
  vehicleId?: string,
): Promise<VehicleDocumentMeta[]> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      id: string;
      vehicle_id: string;
      plate: string;
      model_name: string | null;
      doc_type: VehicleDocType;
      exercise_year: number | null;
      file_name: string;
      mime_type: string;
      file_size_bytes: number;
      expires_at: string | null;
      uploaded_by: string;
      created_at: string;
    }>(
      vehicleId
        ? `SELECT d.id, d.vehicle_id, v.plate, v.model_name, d.doc_type, d.exercise_year,
                  d.file_name, d.mime_type, d.file_size_bytes, d.expires_at, d.uploaded_by, d.created_at
             FROM frotas.vehicle_documents d
             JOIN frotas.vehicles v ON v.id = d.vehicle_id
            WHERE d.vehicle_id = $1
            ORDER BY d.created_at DESC`
        : `SELECT d.id, d.vehicle_id, v.plate, v.model_name, d.doc_type, d.exercise_year,
                  d.file_name, d.mime_type, d.file_size_bytes, d.expires_at, d.uploaded_by, d.created_at
             FROM frotas.vehicle_documents d
             JOIN frotas.vehicles v ON v.id = d.vehicle_id
            ORDER BY d.created_at DESC
            LIMIT 200`,
      vehicleId ? [vehicleId] : [],
    );

    return res.rows.map((r) => ({
      id: r.id,
      vehicleId: r.vehicle_id,
      plate: r.plate,
      modelName: r.model_name ?? 'Veículo',
      docType: r.doc_type,
      exerciseYear: r.exercise_year,
      fileName: r.file_name,
      mimeType: r.mime_type,
      fileSizeBytes: Number(r.file_size_bytes),
      expiresAtIso: r.expires_at ? new Date(r.expires_at).toISOString() : null,
      uploadedBy: r.uploaded_by,
      createdAtIso: new Date(r.created_at).toISOString(),
    }));
  });
}

export async function uploadVehicleDocumentPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    vehicleId: string;
    docType: VehicleDocType;
    exerciseYear?: number | null | undefined;
    fileName: string;
    mimeType: string;
    contentBase64: string;
    expiresAtIso?: string | null | undefined;
  },
): Promise<{ id: string; fileName: string; fileSizeBytes: number }> {
  if (!ALLOWED_DOC_MIMES.has(input.mimeType)) {
    throw new Error('Tipo de arquivo invalido. Envie PDF, PNG, JPG ou WEBP.');
  }
  const cleanB64 = input.contentBase64.replace(/^data:[^;]+;base64,/i, '').trim();
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > MAX_DOC_BYTES) {
    throw new Error('Tamanho do documento invalido (maximo 3 MB).');
  }

  const expiresAtIso = input.expiresAtIso ? new Date(input.expiresAtIso).toISOString() : null;

  return withTenantContext(pool, empresaId, async (client) => {
    const vRes = await client.query<{ id: string; plate: string }>(
      'SELECT id, plate FROM frotas.vehicles WHERE id = $1 LIMIT 1',
      [input.vehicleId],
    );
    const vehicle = vRes.rows[0];
    if (!vehicle) {
      throw new Error('Veiculo nao encontrado neste tenant.');
    }

    const id = `doc_${crypto.randomUUID().slice(0, 12)}`;
    await client.query(
      `INSERT INTO frotas.vehicle_documents (
         id, empresa_id, vehicle_id, doc_type, exercise_year, file_name,
         mime_type, file_size_bytes, content_base64, expires_at, uploaded_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        id,
        empresaId,
        vehicle.id,
        input.docType,
        input.exerciseYear ?? null,
        input.fileName.trim().slice(0, 180),
        input.mimeType,
        buf.length,
        cleanB64,
        expiresAtIso,
        actorUserId,
      ],
    );

    // Se for CRLV-e com data de validade, atualiza o veiculo automaticamente
    if (input.docType === 'CRLV_E' && expiresAtIso) {
      await client.query(
        `UPDATE frotas.vehicles
            SET crlv_expires_at = $2, crlv_expires_at_source = 'INFORMADO', updated_at = NOW()
          WHERE id = $1`,
        [vehicle.id, expiresAtIso],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_DOCUMENT_UPLOADED',
      entityType: 'vehicle_document',
      entityId: id,
      payload: {
        vehicleId: vehicle.id,
        plate: vehicle.plate,
        docType: input.docType,
        fileName: input.fileName,
        fileSizeBytes: buf.length,
        expiresAtIso,
      },
    });

    return { id, fileName: input.fileName, fileSizeBytes: buf.length };
  });
}

export async function downloadVehicleDocumentPg(
  pool: PgPoolLike,
  empresaId: number,
  docId: string,
): Promise<{ id: string; fileName: string; mimeType: string; contentBase64: string }> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      id: string;
      file_name: string;
      mime_type: string;
      content_base64: string;
    }>(
      `SELECT id, file_name, mime_type, content_base64
         FROM frotas.vehicle_documents
        WHERE id = $1
        LIMIT 1`,
      [docId],
    );
    const row = res.rows[0];
    if (!row) {
      throw new Error('Documento nao encontrado neste tenant.');
    }
    return {
      id: row.id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      contentBase64: row.content_base64,
    };
  });
}

export async function deleteVehicleDocumentPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  docId: string,
): Promise<{ deleted: true; id: string }> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string; file_name: string; doc_type: string }>(
      `DELETE FROM frotas.vehicle_documents
        WHERE id = $1
        RETURNING id, file_name, doc_type`,
      [docId],
    );
    const deleted = res.rows[0];
    if (!deleted) {
      throw new Error('Documento nao encontrado neste tenant.');
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'VEHICLE_DOCUMENT_DELETED',
      entityType: 'vehicle_document',
      entityId: deleted.id,
      payload: {
        fileName: deleted.file_name,
        docType: deleted.doc_type,
      },
    });

    return { deleted: true, id: deleted.id };
  });
}
