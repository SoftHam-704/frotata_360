import crypto from 'node:crypto';
import { computeAuditHash } from './security.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

export interface WormAuditRow {
  id: number;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  payloadJson: string;
  occurredAtNtpIso: string;
  prevHash: string;
  eventHash: string;
}

export function computeTenantAuditLockKey(schemaName: string): number {
  const digest = crypto.createHash('sha256').update(`worm_audit_lock:${schemaName}`).digest();
  return digest.readInt32BE(0);
}

/**
 * Grava evento imutavel na trilha WORM com serializacao via pg_advisory_xact_lock,
 * garantindo ausencia de bifurcacoo (fork) da cadeia SHA-256 sob escritas simultaneas (risco R-12).
 */
export async function appendAuditEventPg(
  pool: PgPoolLike,
  schemaName: string,
  input: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    payload: unknown;
    occurredAtNtpIso?: string;
  },
): Promise<WormAuditRow> {
  const lockKey = computeTenantAuditLockKey(schemaName);

  return withTenantSchema(pool, schemaName, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [lockKey]);

    const lastRes = await client.query<{ event_hash: string }>(
      'SELECT event_hash FROM audit_events ORDER BY id DESC LIMIT 1',
    );
    const prevHash = lastRes.rows[0]?.event_hash ?? 'GENESIS';
    const occurredAtNtpIso = input.occurredAtNtpIso ?? new Date().toISOString();
    const payloadJson = JSON.stringify(input.payload);

    const eventHash = computeAuditHash({
      tenantId: schemaName,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      payloadJson,
      occurredAtIso: occurredAtNtpIso,
      prevHash,
    });

    const insertRes = await client.query<{ id: number }>(
      `INSERT INTO audit_events (
         actor_user_id, action, entity_type, entity_id,
         payload_json, occurred_at_ntp, prev_hash, event_hash
       ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
       RETURNING id`,
      [
        input.actorUserId,
        input.action,
        input.entityType,
        input.entityId,
        payloadJson,
        occurredAtNtpIso,
        prevHash,
        eventHash,
      ],
    );

    return {
      id: insertRes.rows[0]?.id ?? 0,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      payloadJson,
      occurredAtNtpIso,
      prevHash,
      eventHash,
    };
  });
}

export function verifyAuditEventChain(
  schemaName: string,
  events: WormAuditRow[],
): { valid: boolean; count: number; brokenAtIndex?: number } {
  let expectedPrevHash = 'GENESIS';

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (!ev || ev.prevHash !== expectedPrevHash) {
      return { valid: false, count: events.length, brokenAtIndex: i };
    }
    const recomputed = computeAuditHash({
      tenantId: schemaName,
      actorUserId: ev.actorUserId,
      action: ev.action,
      entityType: ev.entityType,
      entityId: ev.entityId,
      payloadJson: ev.payloadJson,
      occurredAtIso: ev.occurredAtNtpIso,
      prevHash: ev.prevHash,
    });
    if (recomputed !== ev.eventHash) {
      return { valid: false, count: events.length, brokenAtIndex: i };
    }
    expectedPrevHash = ev.eventHash;
  }

  return { valid: true, count: events.length };
}
