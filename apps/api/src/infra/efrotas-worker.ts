import crypto from 'node:crypto';
import type { EfrotasWebhookEnvelope } from '../../../../packages/efrotas-contract/src/index.ts';
import { normalizePlate } from '../../../../packages/shared-domain/src/value-objects/br-identifiers.ts';
import { appendAuditEventPg } from './audit-worm.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

export interface InboxWorkerBatchSummary {
  claimed: number;
  processed: number;
  unmatchedPlate: number;
  retried: number;
  deadLettered: number;
}

interface ClaimedInboxRow {
  id: number;
  external_event_id: string;
  event_type: string;
  payload_json: string | EfrotasWebhookEnvelope;
  attempts: number;
}

export function computeBackoffDelayMs(attempt: number): number {
  const exp = Math.max(0, attempt - 1);
  return Math.min(300_000, Math.pow(2, exp) * 1000);
}

function parseEnvelopeFromRow(raw: string | EfrotasWebhookEnvelope): EfrotasWebhookEnvelope {
  return typeof raw === 'string' ? (JSON.parse(raw) as EfrotasWebhookEnvelope) : raw;
}

/**
 * Worker assincrono baseado em PostgreSQL FOR UPDATE SKIP LOCKED (sem Redis — ADR-003 rev. 2).
 * Isola falhas por item: erro em 1 evento nao aborta os demais itens do lote.
 */
export async function processNextInboxBatchPg(
  pool: PgPoolLike,
  schemaName: string,
  options?: {
    batchSize?: number;
    maxAttempts?: number;
    nowMs?: number;
  },
): Promise<InboxWorkerBatchSummary> {
  const batchSize = options?.batchSize ?? 20;
  const maxAttempts = options?.maxAttempts ?? 5;
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Passo A: Claim atomico com FOR UPDATE SKIP LOCKED
  const claimedRows = await withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<ClaimedInboxRow>(
      `SELECT id, external_event_id, event_type, payload_json, attempts
         FROM efrotas_webhook_inbox
        WHERE status = 'RECEIVED'
          AND next_retry_at <= $1
        ORDER BY id ASC
        LIMIT $2
        FOR UPDATE SKIP LOCKED`,
      [nowIso, batchSize],
    );

    for (const row of res.rows) {
      await client.query(
        `UPDATE efrotas_webhook_inbox SET status = 'PROCESSING' WHERE id = $1`,
        [row.id],
      );
    }
    return res.rows;
  });

  const summary: InboxWorkerBatchSummary = {
    claimed: claimedRows.length,
    processed: 0,
    unmatchedPlate: 0,
    retried: 0,
    deadLettered: 0,
  };

  // Passo B: Processamento isolado por item
  for (const row of claimedRows) {
    try {
      const envelope = parseEnvelopeFromRow(row.payload_json);
      let isUnmatchedPlate = false;

      await withTenantSchema(pool, schemaName, async (client) => {
        const plate = normalizePlate(envelope.placa);
        const payload = envelope.payload ?? {};

        if (envelope.eventType === 'NOVA_INFRACAO_RENAINF') {
          const numeroAit = typeof payload.numeroAit === 'string' ? payload.numeroAit.trim() : '';
          const valorCentavos = Number(payload.valorOriginalCentavos);

          if (!numeroAit || !Number.isFinite(valorCentavos) || valorCentavos < 0) {
            throw new Error(
              'Payload NOVA_INFRACAO_RENAINF invalido: numeroAit e valorOriginalCentavos sao obrigatorios.',
            );
          }

          const vehRes = await client.query<{ id: string }>(
            'SELECT id FROM vehicles WHERE plate = $1 LIMIT 1',
            [plate],
          );
          const vehicleId = vehRes.rows[0]?.id ?? null;
          const fineStatus = vehicleId ? 'OPEN' : 'UNMATCHED_PLATE';
          if (!vehicleId) isUnmatchedPlate = true;

          await client.query(
            `INSERT INTO traffic_fines (
               id, vehicle_id, plate, ait_number, issuing_agency, infraction_code,
               description, infraction_date, sne_deadline, driver_id_deadline,
               original_amount_cents, sne_eligible, driver_id_pending, status, external_event_id
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, $13, $14)
             ON CONFLICT (ait_number) DO NOTHING`,
            [
              `fin_${crypto.randomUUID()}`,
              vehicleId,
              plate,
              numeroAit,
              typeof payload.orgaoAutuador === 'string' ? payload.orgaoAutuador : 'ORGAO_AUTUADOR',
              typeof payload.codigoInfracao === 'string' ? payload.codigoInfracao : null,
              typeof payload.descricaoInfracao === 'string'
                ? payload.descricaoInfracao
                : 'Infracao recebida via SERPRO e-Frotas',
              typeof payload.dataHoraInfracaoIso === 'string'
                ? payload.dataHoraInfracaoIso
                : envelope.occurredAtIso,
              typeof payload.dataVencimentoIso === 'string' ? payload.dataVencimentoIso : null,
              typeof payload.prazoIndicacaoCondutorIso === 'string'
                ? payload.prazoIndicacaoCondutorIso
                : null,
              Math.round(valorCentavos),
              Boolean(payload.elegivelDescontoSne40),
              fineStatus,
              envelope.eventId,
            ],
          );
        } else if (envelope.eventType === 'ATUALIZACAO_SNE') {
          const numeroAit = typeof payload.numeroAit === 'string' ? payload.numeroAit.trim() : '';
          if (!numeroAit) {
            throw new Error('Payload ATUALIZACAO_SNE exige numeroAit.');
          }
          await client.query(
            `UPDATE traffic_fines
                SET sne_eligible = $2,
                    sne_deadline = COALESCE($3, sne_deadline),
                    updated_at = NOW()
              WHERE ait_number = $1`,
            [
              numeroAit,
              Boolean(payload.elegivelDescontoSne40),
              typeof payload.dataVencimentoIso === 'string' ? payload.dataVencimentoIso : null,
            ],
          );
        } else if (envelope.eventType === 'ATUALIZACAO_CRLV_E') {
          const expiresAt =
            typeof payload.crlvExpiresAtIso === 'string' ? payload.crlvExpiresAtIso : null;
          if (!expiresAt) {
            throw new Error('Payload ATUALIZACAO_CRLV_E exige crlvExpiresAtIso.');
          }
          await client.query(
            `UPDATE vehicles
                SET crlv_expires_at = $2,
                    updated_at = NOW()
              WHERE plate = $1`,
            [plate, expiresAt],
          );
        } else if (envelope.eventType === 'ATUALIZACAO_GRAVAME') {
          await client.query(
            `UPDATE vehicles
                SET has_active_gravame = $2,
                    updated_at = NOW()
              WHERE plate = $1`,
            [plate, Boolean(payload.possuiGravameAtivo)],
          );
        }

        await client.query(
          `UPDATE efrotas_webhook_inbox
              SET status = 'PROCESSED',
                  processed_at = $2,
                  last_error = NULL
            WHERE id = $1`,
          [row.id, nowIso],
        );
      });

      await appendAuditEventPg(pool, schemaName, {
        actorUserId: 'system:efrotas-worker',
        action: isUnmatchedPlate ? 'EFROTAS_UNMATCHED_PLATE' : 'EFROTAS_WEBHOOK_PROCESSED',
        entityType: 'efrotas_webhook_inbox',
        entityId: String(row.id),
        payload: { eventId: row.external_event_id, eventType: row.event_type },
        occurredAtNtpIso: nowIso,
      });

      summary.processed += 1;
      if (isUnmatchedPlate) summary.unmatchedPlate += 1;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const nextAttempt = row.attempts + 1;
      const isDeadLetter = nextAttempt >= maxAttempts;

      await withTenantSchema(pool, schemaName, async (client) => {
        if (isDeadLetter) {
          await client.query(
            `UPDATE efrotas_webhook_inbox
                SET status = 'DEAD_LETTER',
                    attempts = $2,
                    last_error = $3
              WHERE id = $1`,
            [row.id, nextAttempt, errorMessage],
          );
        } else {
          const nextRetryIso = new Date(nowMs + computeBackoffDelayMs(nextAttempt)).toISOString();
          await client.query(
            `UPDATE efrotas_webhook_inbox
                SET status = 'RECEIVED',
                    attempts = $2,
                    next_retry_at = $3,
                    last_error = $4
              WHERE id = $1`,
            [row.id, nextAttempt, nextRetryIso, errorMessage],
          );
        }
      });

      if (isDeadLetter) {
        await appendAuditEventPg(pool, schemaName, {
          actorUserId: 'system:efrotas-worker',
          action: 'EFROTAS_WEBHOOK_DEAD_LETTER',
          entityType: 'efrotas_webhook_inbox',
          entityId: String(row.id),
          payload: { eventId: row.external_event_id, attempts: nextAttempt, error: errorMessage },
          occurredAtNtpIso: nowIso,
        });
        summary.deadLettered += 1;
      } else {
        summary.retried += 1;
      }
    }
  }

  return summary;
}
