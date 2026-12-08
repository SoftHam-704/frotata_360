import { performance } from 'node:perf_hooks';
import type {
  EfrotasWebhookEnvelope,
  EfrotasWebhookEventType,
} from '../../../../packages/efrotas-contract/src/index.ts';
import { verifyWebhookHmac } from './security.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

const VALID_EVENT_TYPES = new Set<EfrotasWebhookEventType>([
  'NOVA_INFRACAO_RENAINF',
  'ATUALIZACAO_SNE',
  'ATUALIZACAO_CRLV_E',
  'NOVA_RESTRICAO_RENAJUD',
  'ATUALIZACAO_GRAVAME',
  'NOVO_RECALL',
]);

export class WebhookValidationError extends Error {
  readonly code: 'INVALID_SIGNATURE' | 'MALFORMED_PAYLOAD';

  constructor(code: 'INVALID_SIGNATURE' | 'MALFORMED_PAYLOAD', message: string) {
    super(message);
    this.name = 'WebhookValidationError';
    this.code = code;
  }
}

export interface IngestWebhookResult {
  accepted: true;
  duplicate: boolean;
  inboxId: number | null;
  eventId: string;
  eventType: EfrotasWebhookEventType;
  durationMs: number;
}

export function parseEfrotasWebhookEnvelope(rawBody: string): EfrotasWebhookEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new WebhookValidationError('MALFORMED_PAYLOAD', 'JSON invalido no webhook e-Frotas.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new WebhookValidationError('MALFORMED_PAYLOAD', 'Envelope de webhook deve ser um objeto JSON.');
  }

  const obj = parsed as Record<string, unknown>;
  const eventId = typeof obj.eventId === 'string' ? obj.eventId.trim() : '';
  const eventType = typeof obj.eventType === 'string' ? obj.eventType.trim() : '';
  const placa = typeof obj.placa === 'string' ? obj.placa.trim() : '';
  const payload = obj.payload;

  if (!eventId) {
    throw new WebhookValidationError('MALFORMED_PAYLOAD', 'Campo eventId obrigatorio no webhook.');
  }
  if (!VALID_EVENT_TYPES.has(eventType as EfrotasWebhookEventType)) {
    throw new WebhookValidationError(
      'MALFORMED_PAYLOAD',
      `Campo eventType invalido ou nao suportado: "${eventType}".`,
    );
  }
  if (!placa) {
    throw new WebhookValidationError('MALFORMED_PAYLOAD', 'Campo placa obrigatorio no webhook.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new WebhookValidationError('MALFORMED_PAYLOAD', 'Campo payload deve ser um objeto.');
  }

  return {
    eventId,
    eventType: eventType as EfrotasWebhookEventType,
    occurredAtIso:
      typeof obj.occurredAtIso === 'string' && obj.occurredAtIso.trim()
        ? obj.occurredAtIso
        : new Date().toISOString(),
    cnpjProprietario: typeof obj.cnpjProprietario === 'string' ? obj.cnpjProprietario : '',
    placa,
    renavam: typeof obj.renavam === 'string' ? obj.renavam : '',
    payload: payload as Record<string, unknown>,
  };
}

/**
 * Ingestao sincrona ultrarrapida (SLA SERPRO < 1s, meta p99 < 150ms — ADR-003 rev. 2).
 * Executa apenas 3 passos: HMAC -> validacao minima -> INSERT ON CONFLICT DO NOTHING na inbox.
 */
export async function ingestEfrotasWebhookPg(
  pool: PgPoolLike,
  schemaName: string,
  params: {
    rawBody: string;
    signatureHeader: string;
    webhookSecret: string;
  },
): Promise<IngestWebhookResult> {
  const start = performance.now();

  if (!verifyWebhookHmac(params.rawBody, params.signatureHeader, params.webhookSecret)) {
    throw new WebhookValidationError(
      'INVALID_SIGNATURE',
      'Assinatura HMAC do webhook SERPRO e-Frotas invalida.',
    );
  }

  const envelope = parseEfrotasWebhookEnvelope(params.rawBody);

  const res = await withTenantSchema(pool, schemaName, async (client) => {
    return client.query<{ id: number }>(
      `INSERT INTO efrotas_webhook_inbox (
         external_event_id, event_type, payload_json, signature_valid, status
       ) VALUES ($1, $2, $3::jsonb, TRUE, 'RECEIVED')
       ON CONFLICT (external_event_id) DO NOTHING
       RETURNING id`,
      [envelope.eventId, envelope.eventType, JSON.stringify(envelope)],
    );
  });

  const inserted = res.rows[0];
  return {
    accepted: true,
    duplicate: !inserted,
    inboxId: inserted?.id ?? null,
    eventId: envelope.eventId,
    eventType: envelope.eventType,
    durationMs: Number((performance.now() - start).toFixed(2)),
  };
}

export async function reprocessDeadLetterEventPg(
  pool: PgPoolLike,
  schemaName: string,
  inboxId: number,
): Promise<boolean> {
  const res = await withTenantSchema(pool, schemaName, async (client) => {
    return client.query<{ id: number }>(
      `UPDATE efrotas_webhook_inbox
          SET status = 'RECEIVED',
              attempts = 0,
              next_retry_at = NOW(),
              last_error = NULL
        WHERE id = $1 AND status = 'DEAD_LETTER'
        RETURNING id`,
      [inboxId],
    );
  });
  return res.rows.length > 0;
}
