import crypto from 'node:crypto';
import { nicExposureCents } from '../../../../packages/shared-domain/src/fine-rules.ts';
import { appendAuditEventPg } from './audit-worm.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

export class ZeroAppError extends Error {
  readonly code:
    | 'LINK_NOT_FOUND'
    | 'LINK_EXPIRED'
    | 'ALREADY_DECIDED'
    | 'INVALID_CPF_LAST4'
    | 'CONTEST_REASON_REQUIRED';

  constructor(
    code:
      | 'LINK_NOT_FOUND'
      | 'LINK_EXPIRED'
      | 'ALREADY_DECIDED'
      | 'INVALID_CPF_LAST4'
      | 'CONTEST_REASON_REQUIRED',
    message: string,
  ) {
    super(message);
    this.name = 'ZeroAppError';
    this.code = code;
  }
}

export interface CreatedNominationLink {
  termId: string;
  rawToken: string;
  driverUrl: string;
  expiresAtIso: string;
}

export interface DriverNominationPreview {
  termId: string;
  driverFirstName: string;
  plate: string;
  aitNumber: string;
  issuingAgency: string;
  description: string;
  infractionDateIso: string;
  driverIdDeadlineIso: string | null;
  originalAmountCents: number;
  sneDiscountedAmountCents: number;
  decision: 'PENDING' | 'ACCEPTED' | 'CONTESTED';
  expired: boolean;
}

export interface NominationDecisionResult {
  termId: string;
  fineId: string;
  decision: 'ACCEPTED' | 'CONTESTED';
  termHashSha256: string | null;
  avoidedCostCents: number;
  savedAuditSavings: boolean;
}

export function hashNominationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function createDriverNominationLinkPg(
  pool: PgPoolLike,
  schemaName: string,
  params: {
    fineId: string;
    driverId: string;
    baseUrl: string;
    ttlHours?: number;
    nowMs?: number;
  },
): Promise<CreatedNominationLink> {
  const ttlHours = params.ttlHours ?? 72;
  const nowMs = params.nowMs ?? Date.now();
  const expiresAtIso = new Date(nowMs + ttlHours * 3_600_000).toISOString();
  const termId = `trm_${crypto.randomUUID()}`;
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashNominationToken(rawToken);

  await withTenantSchema(pool, schemaName, async (client) => {
    await client.query(
      `INSERT INTO driver_nomination_terms (
         id, fine_id, driver_id, token_hash_sha256, decision, expires_at
       ) VALUES ($1, $2, $3, $4, 'PENDING', $5)`,
      [termId, params.fineId, params.driverId, tokenHash, expiresAtIso],
    );
  });

  const cleanBase = params.baseUrl.replace(/\/$/, '');
  return {
    termId,
    rawToken,
    driverUrl: `${cleanBase}/m/${rawToken}`,
    expiresAtIso,
  };
}

export async function getDriverNominationPreviewPg(
  pool: PgPoolLike,
  schemaName: string,
  rawToken: string,
  nowMs = Date.now(),
): Promise<DriverNominationPreview> {
  const tokenHash = hashNominationToken(rawToken);

  const row = await withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      term_id: string;
      decision: 'PENDING' | 'ACCEPTED' | 'CONTESTED';
      expires_at: string;
      driver_name: string;
      plate: string;
      ait_number: string;
      issuing_agency: string;
      description: string;
      infraction_date: string;
      driver_id_deadline: string | null;
      original_amount_cents: number;
      sne_eligible: boolean;
    }>(
      `SELECT t.id AS term_id,
              t.decision,
              t.expires_at,
              d.name AS driver_name,
              f.plate,
              f.ait_number,
              f.issuing_agency,
              f.description,
              f.infraction_date,
              f.driver_id_deadline,
              f.original_amount_cents,
              f.sne_eligible
         FROM driver_nomination_terms t
         JOIN traffic_fines f ON f.id = t.fine_id
         JOIN drivers d ON d.id = t.driver_id
        WHERE t.token_hash_sha256 = $1
        LIMIT 1`,
      [tokenHash],
    );
    return res.rows[0] ?? null;
  });

  if (!row) {
    throw new ZeroAppError('LINK_NOT_FOUND', 'Link de indicacao de condutor nao encontrado.');
  }

  const original = Number(row.original_amount_cents);
  const sneDiscounted = row.sne_eligible ? Math.round(original * 0.6) : original;

  return {
    termId: row.term_id,
    driverFirstName: row.driver_name.split(' ')[0] ?? row.driver_name,
    plate: row.plate,
    aitNumber: row.ait_number,
    issuingAgency: row.issuing_agency,
    description: row.description,
    infractionDateIso: new Date(row.infraction_date).toISOString(),
    driverIdDeadlineIso: row.driver_id_deadline
      ? new Date(row.driver_id_deadline).toISOString()
      : null,
    originalAmountCents: original,
    sneDiscountedAmountCents: sneDiscounted,
    decision: row.decision,
    expired: new Date(row.expires_at).getTime() <= nowMs,
  };
}

export async function submitDriverNominationDecisionPg(
  pool: PgPoolLike,
  schemaName: string,
  params: {
    rawToken: string;
    cpfLast4: string;
    decision: 'ACCEPTED' | 'CONTESTED';
    contestReason?: string;
    ipAddress: string;
    userAgent: string;
    nowMs?: number;
  },
): Promise<NominationDecisionResult> {
  const nowMs = params.nowMs ?? Date.now();
  const signedAtNtp = new Date(nowMs).toISOString();
  const tokenHash = hashNominationToken(params.rawToken);
  const cleanCpfLast4 = params.cpfLast4.replace(/\D/g, '');

  // objeto-suporte: a atribuicao ocorre dentro do callback e o TS nao a enxerga em variavel solta
  const cpfMismatch: { audit: { termId: string; fineId: string; driverId: string } | null } = { audit: null };

  const outcome = await withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      term_id: string;
      fine_id: string;
      driver_id: string;
      decision: 'PENDING' | 'ACCEPTED' | 'CONTESTED';
      expires_at: string;
      driver_cpf: string;
      original_amount_cents: number;
    }>(
      `SELECT t.id AS term_id,
              t.fine_id,
              t.driver_id,
              t.decision,
              t.expires_at,
              d.cpf AS driver_cpf,
              f.original_amount_cents
         FROM driver_nomination_terms t
         JOIN drivers d ON d.id = t.driver_id
         JOIN traffic_fines f ON f.id = t.fine_id
        WHERE t.token_hash_sha256 = $1
        FOR UPDATE`,
      [tokenHash],
    );

    const row = res.rows[0];
    if (!row) {
      throw new ZeroAppError('LINK_NOT_FOUND', 'Link de indicacao nao encontrado.');
    }
    if (row.decision !== 'PENDING') {
      throw new ZeroAppError('ALREADY_DECIDED', 'Esta indicacao de condutor ja foi respondida.');
    }
    if (new Date(row.expires_at).getTime() <= nowMs) {
      throw new ZeroAppError('LINK_EXPIRED', 'Link de indicacao expirado. Solicite novo link ao gestor.');
    }

    const expectedLast4 = row.driver_cpf.replace(/\D/g, '').slice(-4);
    if (cleanCpfLast4.length !== 4 || cleanCpfLast4 !== expectedLast4) {
      cpfMismatch.audit = { termId: row.term_id, fineId: row.fine_id, driverId: row.driver_id };
      return null;
    }

    if (params.decision === 'CONTESTED') {
      const reason = params.contestReason?.trim() ?? '';
      if (!reason) {
        throw new ZeroAppError(
          'CONTEST_REASON_REQUIRED',
          'Informe o motivo da contestacao para notificar o gestor.',
        );
      }

      await client.query(
        `UPDATE driver_nomination_terms
            SET decision = 'CONTESTED',
                contest_reason = $2,
                cpf_last4_verified = TRUE,
                signed_at_ntp = $3,
                ip_address = $4,
                user_agent = $5
          WHERE id = $1`,
        [row.term_id, reason, signedAtNtp, params.ipAddress, params.userAgent],
      );

      await client.query(
        `UPDATE traffic_fines
            SET status = 'DRIVER_CONTESTED',
                updated_at = NOW()
          WHERE id = $1`,
        [row.fine_id],
      );

      return {
        termId: row.term_id,
        fineId: row.fine_id,
        driverId: row.driver_id,
        decision: 'CONTESTED' as const,
        termHashSha256: null,
        avoidedCostCents: 0,
        savedAuditSavings: false,
      };
    }

    const termHashSha256 = crypto
      .createHash('sha256')
      .update(
        [
          row.fine_id,
          row.driver_id,
          signedAtNtp,
          params.ipAddress,
          params.userAgent,
          'ACCEPTED',
        ].join('|'),
      )
      .digest('hex');

    await client.query(
      `UPDATE driver_nomination_terms
          SET decision = 'ACCEPTED',
              cpf_last4_verified = TRUE,
              signed_at_ntp = $2,
              ip_address = $3,
              user_agent = $4,
              term_hash_sha256 = $5
        WHERE id = $1`,
      [row.term_id, signedAtNtp, params.ipAddress, params.userAgent, termHashSha256],
    );

    await client.query(
      `UPDATE traffic_fines
          SET status = 'DRIVER_NOMINATED',
              driver_id_pending = FALSE,
              nominated_driver_id = $2,
              updated_at = NOW()
        WHERE id = $1`,
      [row.fine_id, row.driver_id],
    );

    // NIC evitada = 2x a multa originaria (CTB 257 par. 8o, Lei 14.229/2021), mesma funcao do dominio
    const originalCents = nicExposureCents(Number(row.original_amount_cents));
    const savingsRes = await client.query<{ id: string }>(
      `INSERT INTO audited_savings (id, fine_id, event_type, avoided_cost_cents, occurred_at)
       VALUES ($1, $2, 'NIC_AVOIDED_BY_NOMINATION', $3, $4)
       ON CONFLICT (fine_id, event_type) DO NOTHING
       RETURNING id`,
      [`sav_${crypto.randomUUID()}`, row.fine_id, originalCents, signedAtNtp],
    );

    return {
      termId: row.term_id,
      fineId: row.fine_id,
      driverId: row.driver_id,
      decision: 'ACCEPTED' as const,
      termHashSha256,
      avoidedCostCents: originalCents,
      savedAuditSavings: savingsRes.rows.length > 0,
    };
  });

  const cpfMismatchAudit = cpfMismatch.audit;
  if (cpfMismatchAudit) {
    await appendAuditEventPg(pool, schemaName, {
      actorUserId: `driver:${cpfMismatchAudit.driverId}`,
      action: 'DRIVER_NIC_CPF_MISMATCH',
      entityType: 'driver_nomination_terms',
      entityId: cpfMismatchAudit.termId,
      payload: { fineId: cpfMismatchAudit.fineId, ipAddress: params.ipAddress },
      occurredAtNtpIso: signedAtNtp,
    });
    throw new ZeroAppError('INVALID_CPF_LAST4', 'Ultimos 4 digitos do CPF nao conferem.');
  }

  if (!outcome) {
    throw new ZeroAppError('LINK_NOT_FOUND', 'Link de indicacao nao encontrado.');
  }

  await appendAuditEventPg(pool, schemaName, {
    actorUserId: `driver:${outcome.driverId}`,
    action: outcome.decision === 'ACCEPTED' ? 'DRIVER_NIC_ACCEPTED' : 'DRIVER_NIC_CONTESTED',
    entityType: 'driver_nomination_terms',
    entityId: outcome.termId,
    payload: {
      fineId: outcome.fineId,
      termHashSha256: outcome.termHashSha256,
      avoidedCostCents: outcome.avoidedCostCents,
      ipAddress: params.ipAddress,
    },
    occurredAtNtpIso: signedAtNtp,
  });

  return {
    termId: outcome.termId,
    fineId: outcome.fineId,
    decision: outcome.decision,
    termHashSha256: outcome.termHashSha256,
    avoidedCostCents: outcome.avoidedCostCents,
    savedAuditSavings: outcome.savedAuditSavings,
  };
}
