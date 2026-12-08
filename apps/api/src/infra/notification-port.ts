import crypto from 'node:crypto';
import { appendAuditEventPg } from './audit-worm.ts';
import type { PgPoolLike } from './tenant-schema.ts';

export interface DriverAlertPayload {
  tenantSchema: string;
  driverName: string;
  phoneWhatsapp?: string | null;
  email?: string | null;
  plate: string;
  aitNumber: string;
  driverUrl: string;
  deadlineIso: string | null;
}

export interface NotificationChannelAdapter {
  readonly channel: 'WHATSAPP' | 'EMAIL';
  send(payload: DriverAlertPayload): Promise<{ messageId: string }>;
}

export class MockNotificationAdapter implements NotificationChannelAdapter {
  readonly channel: 'WHATSAPP' | 'EMAIL';
  shouldFail: boolean;
  readonly sent: Array<{ messageId: string; payload: DriverAlertPayload }> = [];

  constructor(channel: 'WHATSAPP' | 'EMAIL', shouldFail = false) {
    this.channel = channel;
    this.shouldFail = shouldFail;
  }

  async send(payload: DriverAlertPayload): Promise<{ messageId: string }> {
    if (this.shouldFail) {
      throw new Error(`Falha simulada no canal ${this.channel}`);
    }
    const messageId = `msg_${this.channel.toLowerCase()}_${crypto.randomUUID()}`;
    this.sent.push({ messageId, payload });
    return { messageId };
  }
}

/**
 * Despacha alerta de indicacao NIC via WhatsApp com fallback automatico para E-mail (risco R-10).
 */
export async function dispatchDriverAlertWithFallbackPg(
  pool: PgPoolLike,
  schemaName: string,
  params: {
    primaryWhatsapp: NotificationChannelAdapter;
    fallbackEmail: NotificationChannelAdapter;
    payload: DriverAlertPayload;
  },
): Promise<{
  channelUsed: 'WHATSAPP' | 'EMAIL';
  messageId: string;
  usedFallback: boolean;
}> {
  try {
    const res = await params.primaryWhatsapp.send(params.payload);
    return {
      channelUsed: 'WHATSAPP',
      messageId: res.messageId,
      usedFallback: false,
    };
  } catch (whatsappErr) {
    const fallbackRes = await params.fallbackEmail.send(params.payload);
    await appendAuditEventPg(pool, schemaName, {
      actorUserId: 'system:notifications',
      action: 'NOTIFICATION_FALLBACK_EMAIL',
      entityType: 'traffic_fines',
      entityId: params.payload.aitNumber,
      payload: {
        plate: params.payload.plate,
        whatsappError: whatsappErr instanceof Error ? whatsappErr.message : String(whatsappErr),
        fallbackMessageId: fallbackRes.messageId,
      },
    });
    return {
      channelUsed: 'EMAIL',
      messageId: fallbackRes.messageId,
      usedFallback: true,
    };
  }
}
