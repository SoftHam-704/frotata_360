import crypto from 'node:crypto';
import { appendWormEventTx } from './control-tower-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';

export type FetchLike = (
  input: string | URL,
  init?: RequestInit,
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

/**
 * Cicatriz NDS REP (RepOne whatsapp-estado.ts):
 * - HTTP 404 -> 'not_found' (a instancia comprovadamente nao existe: pode criar)
 * - qualquer outro erro (timeout, 5xx, rede) -> null (NUNCA apaga nem recria pareamento saudavel)
 */
export function estadoAposErroDeConsulta(statusCode?: number | null): 'not_found' | null {
  return statusCode === 404 ? 'not_found' : null;
}

export function normalizeBrWhatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export function resolveAuthorizedInstanceName(
  tenantCnpj: string,
  requestedInstance?: string,
): string {
  const cnpjDigits = tenantCnpj.replace(/\D/g, '');
  if (cnpjDigits.length !== 14) {
    throw new Error('CNPJ do tenant invalido para instancia WhatsApp.');
  }
  if (requestedInstance) {
    const reqDigits = requestedInstance.replace(/\D/g, '');
    if (requestedInstance !== cnpjDigits && reqDigits !== cnpjDigits) {
      throw new Error('Acesso nao autorizado a esta instancia.');
    }
  }
  return cnpjDigits;
}

export function isEvolutionConfigured(): boolean {
  return Boolean(process.env.EVOLUTION_API_URL?.trim() && process.env.EVOLUTION_API_KEY?.trim());
}

export function validateEvolutionWebhookSecret(
  headers: Record<string, string | string[] | undefined>,
  queryToken?: string | null,
): boolean {
  const secret = process.env.EVOLUTION_WEBHOOK_SECRET?.trim();
  if (!secret) return true;
  const hSecret = String(headers['x-webhook-secret'] ?? '').trim();
  const hApiKey = String(headers['apikey'] ?? '').trim();
  const qToken = String(queryToken ?? '').trim();
  const sent = hSecret || hApiKey || qToken;
  if (!sent) return false;
  const a = Buffer.from(sent, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

interface EvolutionError extends Error {
  status?: number;
}

async function evolutionRequest<T = Record<string, unknown>>(
  endpoint: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {},
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const base = (process.env.EVOLUTION_API_URL ?? '').trim().replace(/\/+$/, '');
  const apiKey = (process.env.EVOLUTION_API_KEY ?? '').trim();
  if (!base || !apiKey) {
    throw new Error('Evolution API nao configurada no .env (EVOLUTION_API_URL / EVOLUTION_API_KEY).');
  }

  const res = await fetchImpl(`${base}${endpoint}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: {
      apikey: apiKey,
      'Content-Type': 'application/json',
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text().catch(() => '');
  if (!res.ok) {
    const err: EvolutionError = new Error(`Evolution HTTP ${res.status}: ${text.slice(0, 180)}`);
    err.status = res.status;
    throw err;
  }
  if (!text.trim()) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return {} as T;
  }
}

async function upsertWppCanalPg(
  appPool: PgPoolLike,
  empresaId: number,
  data: {
    instancia: string;
    status: 'desconectado' | 'pareando' | 'conectado' | 'erro';
    numeroVinculado?: string | null;
    connectedNow?: boolean;
  },
): Promise<void> {
  await withTenantContext(appPool, empresaId, async (client) => {
    await client.query(
      `INSERT INTO frotas.wpp_canal (
         empresa_id, provedor, instancia, numero_vinculado, status, ultima_conexao_at, updated_at
       ) VALUES ($1, 'evolution', $2, $3, $4, $5, NOW())
       ON CONFLICT (empresa_id, instancia) DO UPDATE SET
         status = EXCLUDED.status,
         numero_vinculado = COALESCE(EXCLUDED.numero_vinculado, frotas.wpp_canal.numero_vinculado),
         ultima_conexao_at = COALESCE(EXCLUDED.ultima_conexao_at, frotas.wpp_canal.ultima_conexao_at),
         updated_at = NOW()`,
      [
        empresaId,
        data.instancia,
        data.numeroVinculado ?? null,
        data.status,
        data.connectedNow ? new Date().toISOString() : null,
      ],
    );
  });
}

export async function getWhatsappStatusPg(
  appPool: PgPoolLike,
  empresaId: number,
  tenantCnpj: string,
  fetchImpl: FetchLike = fetch,
) {
  const instance = resolveAuthorizedInstanceName(tenantCnpj);
  const configured = isEvolutionConfigured();

  const saved = await withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query<{
      status: string;
      numero_vinculado: string | null;
      ultima_conexao_at: string | null;
    }>(
      `SELECT status, numero_vinculado, ultima_conexao_at
         FROM frotas.wpp_canal
        WHERE instancia = $1
        LIMIT 1`,
      [instance],
    );
    return res.rows[0] ?? null;
  });

  let state: string | null = null;
  let status: 'desconectado' | 'pareando' | 'conectado' | 'erro' =
    (saved?.status as 'desconectado' | 'pareando' | 'conectado' | 'erro') ?? 'desconectado';

  if (configured) {
    try {
      const stateRes = await evolutionRequest<{ instance?: { state?: string }; state?: string }>(
        `/instance/connectionState/${instance}`,
        { method: 'GET' },
        fetchImpl,
      );
      state = stateRes?.instance?.state ?? stateRes?.state ?? null;
      if (state === 'open' || state === 'connected') {
        status = 'conectado';
        await upsertWppCanalPg(appPool, empresaId, {
          instancia: instance,
          status: 'conectado',
          connectedNow: true,
        });
      } else if (state === 'connecting') {
        status = 'pareando';
      } else if (state === 'close') {
        status = 'desconectado';
      }
    } catch (err) {
      const code = (err as EvolutionError)?.status ?? null;
      const resolvedErr = estadoAposErroDeConsulta(code);
      if (resolvedErr === 'not_found') {
        state = 'not_found';
        status = 'desconectado';
      } else {
        state = 'unreachable';
      }
    }
  }

  return {
    instance,
    provider: 'evolution',
    configured,
    state,
    status,
    numeroVinculado: saved?.numero_vinculado ?? null,
    ultimaConexaoAt: saved?.ultima_conexao_at ?? null,
  };
}

export async function connectWhatsappQrPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  tenantCnpj: string,
  fetchImpl: FetchLike = fetch,
) {
  const instance = resolveAuthorizedInstanceName(tenantCnpj);

  // 1. Checa estado atual
  let state: string | null = null;
  try {
    const stateRes = await evolutionRequest<{ instance?: { state?: string }; state?: string }>(
      `/instance/connectionState/${instance}`,
      { method: 'GET' },
      fetchImpl,
    );
    state = stateRes?.instance?.state ?? stateRes?.state ?? null;
  } catch (err) {
    state = estadoAposErroDeConsulta((err as EvolutionError)?.status ?? null);
  }

  // 2. Se ja conectado, retorna sem gerar QR
  if (state === 'open' || state === 'connected') {
    await upsertWppCanalPg(appPool, empresaId, {
      instancia: instance,
      status: 'conectado',
      connectedNow: true,
    });
    return { success: true, status: 'CONNECTED' as const, instance };
  }

  // 3. Cicatriz NDS REP: cria SOMENTE quando 404 (not_found). Nunca deleta pareamento existente.
  if (state === 'not_found') {
    try {
      await evolutionRequest(
        '/instance/create',
        {
          method: 'POST',
          body: {
            instanceName: instance,
            qrcode: true,
            integration: 'WHATSAPP-BAILEYS',
          },
        },
        fetchImpl,
      );
      if (fetchImpl === fetch) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    } catch {
      // Prossegue para connect/QR se a instancia acabou de ser criada em corrida
    }
  }

  // 3.5. Autocura do webhook (Defeito #27 do Corpus) quando WPP_WEBHOOK_URL esta configurado
  const webhookBase = process.env.WPP_WEBHOOK_URL?.trim();
  if (webhookBase) {
    const secret = process.env.EVOLUTION_WEBHOOK_SECRET?.trim() ?? '';
    try {
      await evolutionRequest(
        `/webhook/set/${instance}`,
        {
          method: 'POST',
          body: {
            webhook: {
              enabled: true,
              url: webhookBase + (secret ? `?token=${secret}` : ''),
              webhookByEvents: false,
              webhookBase64: false,
              events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'],
            },
          },
        },
        fetchImpl,
      );
    } catch {
      // Nao bloqueia geracao do QR se webhook/set oscilar
    }
  }

  // 4. Solicita QR Code (extracao multiversao RepOne)
  const d = await evolutionRequest<Record<string, unknown>>(
    `/instance/connect/${instance}`,
    { method: 'GET' },
    fetchImpl,
  );

  const nestedQrcode = d?.qrcode as Record<string, unknown> | undefined;
  const nestedInstance = d?.instance as Record<string, unknown> | undefined;
  const nestedData = d?.data as Record<string, unknown> | undefined;
  const nestedDataQr = nestedData?.qrcode as Record<string, unknown> | undefined;

  const candidates = [
    d?.base64,
    d?.code,
    nestedQrcode?.base64,
    nestedInstance?.base64,
    nestedData?.base64,
    nestedDataQr?.base64,
  ];
  const rawQr = candidates.find((v) => typeof v === 'string' && v.trim().length > 20) as
    | string
    | undefined;
  const qrcode = rawQr
    ? rawQr.startsWith('data:')
      ? rawQr
      : `data:image/png;base64,${rawQr}`
    : null;

  await upsertWppCanalPg(appPool, empresaId, {
    instancia: instance,
    status: 'pareando',
  });

  await withTenantContext(appPool, empresaId, async (client) => {
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'WPP_QR_REQUESTED',
      entityType: 'wpp_canal',
      entityId: instance,
      payload: { hasQr: Boolean(qrcode) },
    });
  });

  if (qrcode) {
    return { success: true, status: 'QR_CODE' as const, qrcode, instance };
  }
  return {
    success: false,
    status: 'BUSY' as const,
    message: 'Instância em inicialização. Aguarde alguns segundos e clique em Gerar QR Code novamente.',
    instance,
  };
}

export async function disconnectWhatsappPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  tenantCnpj: string,
  fetchImpl: FetchLike = fetch,
) {
  const instance = resolveAuthorizedInstanceName(tenantCnpj);
  try {
    await evolutionRequest(`/instance/logout/${instance}`, { method: 'DELETE' }, fetchImpl);
  } catch (err) {
    const st = (err as EvolutionError)?.status;
    if (st !== 404 && st !== 400) {
      throw err;
    }
  }

  await upsertWppCanalPg(appPool, empresaId, {
    instancia: instance,
    status: 'desconectado',
  });

  await withTenantContext(appPool, empresaId, async (client) => {
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'WPP_DISCONNECTED',
      entityType: 'wpp_canal',
      entityId: instance,
      payload: { status: 'desconectado' },
    });
  });

  return { success: true, status: 'DISCONNECTED' as const, instance };
}

export async function sendWhatsappTextPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  tenantCnpj: string,
  input: { number: string; text: string; fineId?: string },
  fetchImpl: FetchLike = fetch,
) {
  const instance = resolveAuthorizedInstanceName(tenantCnpj);
  const number = normalizeBrWhatsappNumber(input.number);
  if (number.length < 10 || !input.text.trim()) {
    throw new Error('Informe numero WhatsApp valido e mensagem.');
  }

  const data = await evolutionRequest(
    `/message/sendText/${instance}`,
    {
      method: 'POST',
      body: {
        number,
        text: input.text,
        delay: 1000,
      },
    },
    fetchImpl,
  );

  await withTenantContext(appPool, empresaId, async (client) => {
    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'WPP_MESSAGE_SENT',
      entityType: input.fineId ? 'traffic_fine' : 'wpp_canal',
      entityId: input.fineId ?? instance,
      payload: { phoneLast4: number.slice(-4), provider: 'evolution' },
    });
  });

  return { success: true, instance, phoneLast4: number.slice(-4), data };
}

/**
 * Webhook Evolution (RepOne pattern): processa connection.update (open) filtrando
 * estritamente por db_nome = 'renave' no porteiro para nunca tocar outros produtos SoftHam.
 */
export async function handleEvolutionWebhookPg(
  masterPool: PgPoolLike,
  appPool: PgPoolLike,
  body: { event?: string; instance?: string; data?: Record<string, unknown> },
): Promise<{ handled: boolean; empresaId?: number }> {
  if (body.event !== 'connection.update' || !body.instance) {
    return { handled: false };
  }
  const data = body.data ?? {};
  const nestedInstance = data.instance as Record<string, unknown> | undefined;
  const state = (data.state ?? nestedInstance?.state) as string | undefined;
  if (state !== 'open') {
    return { handled: false };
  }

  const cnpjDigits = body.instance.replace(/\D/g, '');
  if (cnpjDigits.length !== 14) {
    return { handled: false };
  }

  const masterRes = await masterPool.query<{ id: number }>(
    `SELECT id
       FROM public.empresas
      WHERE regexp_replace(cnpj, '[^0-9]', '', 'g') = $1
        AND status = 'ATIVO'
        AND db_nome = 'renave'
      LIMIT 1`,
    [cnpjDigits],
  );
  const empresaId = Number(masterRes.rows[0]?.id ?? 0);
  if (!empresaId) {
    return { handled: false };
  }

  const me = data.me as Record<string, unknown> | undefined;
  const instMe = nestedInstance?.me as Record<string, unknown> | undefined;
  const rawJid = String(
    me?.id ??
      instMe?.id ??
      data.ownerJid ??
      data.owner ??
      nestedInstance?.ownerJid ??
      nestedInstance?.owner ??
      '',
  );
  const phone = rawJid.replace(/@s\.whatsapp\.net.*/, '').replace(/\D/g, '') || null;

  await upsertWppCanalPg(appPool, empresaId, {
    instancia: cnpjDigits,
    status: 'conectado',
    numeroVinculado: phone,
    connectedNow: true,
  });

  return { handled: true, empresaId };
}
