import crypto from 'node:crypto';
import {
  evaluateNicAvoidedCredit,
  sneAmountToPayCents,
} from '../../../../packages/shared-domain/src/fine-rules.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { effectiveSneEligible, toDeadline } from './control-tower-domain.ts';
import { withTenantContext, type PgClientLike, type PgPoolLike } from './tenant-schema.ts';

export class PublicZeroAppError extends Error {
  readonly code:
    | 'INVALID_TOKEN'
    | 'NOT_FOUND'
    | 'EXPIRED'
    | 'ALREADY_DECIDED'
    | 'INVALID_CPF_LAST4'
    | 'CONTEST_REASON_REQUIRED'
    | 'NOT_AVAILABLE';

  constructor(
    code:
      | 'INVALID_TOKEN'
      | 'NOT_FOUND'
      | 'EXPIRED'
      | 'ALREADY_DECIDED'
        | 'INVALID_CPF_LAST4'
      | 'CONTEST_REASON_REQUIRED'
      | 'NOT_AVAILABLE',
    message: string,
  ) {
    super(message);
    this.name = 'PublicZeroAppError';
    this.code = code;
  }
}

export function parsePublicNominationToken(rawToken: string): {
  empresaId: number;
  tokenHash: string;
} {
  const clean = (rawToken ?? '').trim();
  const match = /^(\d{1,9})\.([A-Za-z0-9_-]{16,128})$/.exec(clean);
  if (!match) {
    throw new PublicZeroAppError(
      'INVALID_TOKEN',
      'Link de indicacao invalido ou malformado.',
    );
  }
  const empresaId = Number(match[1]);
  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    throw new PublicZeroAppError('INVALID_TOKEN', 'Identificador do link invalido.');
  }
  const tokenHash = crypto.createHash('sha256').update(clean).digest('hex');
  return { empresaId, tokenHash };
}

/** Por que o link nao permite mais indicar (T4/item 6). null = pode responder (ou ja respondeu). */
export type PublicNominationUnavailableReason =
  | 'PRAZO_LEGAL_ENCERRADO'
  | 'NAO_ADMITE_INDICACAO'
  | 'LINK_SUBSTITUIDO'
  | 'LINK_EXPIRADO'
  | 'MULTA_ENCERRADA';

/** M4: so multa em aberto aceita resposta pelo link (PAID_*, CANCELLED, DRIVER_NOMINATED, contestada nunca sao sobrescritas). */
export const PUBLIC_OPEN_FINE_STATUSES = ['OPEN'] as const;
export const PUBLIC_MESSAGE_SUPERSEDED =
  'Este link foi substituido por um mais recente. Use o link novo que o gestor da frota enviou, ou peca um novo a ele.';
export const PUBLIC_MESSAGE_LINK_EXPIRED =
  'Este link expirou. O prazo para indicar o condutor ainda nao terminou: peca ao gestor da frota que envie um link novo.';
/** I2: a corrida foi perdida (outra resposta, cancelamento ou novo envio chegaram antes). */
export const PUBLIC_MESSAGE_UNAVAILABLE_NOW =
  'Este link nao esta mais disponivel para resposta. Se tiver duvida, fale com o gestor da frota.';
export const PUBLIC_MESSAGE_CLOSED =
  'Esta multa ja foi resolvida ou encerrada pelo gestor, e este link nao precisa mais de resposta. Se tiver duvida, fale com o gestor da frota.';

export const PUBLIC_MESSAGE_EXPIRED =
  'O prazo legal para indicar o condutor desta multa terminou, e este link nao vale mais. Fale com o gestor da frota.';
export const PUBLIC_MESSAGE_NOT_ELIGIBLE =
  'Esta multa nao permite indicar condutor por este link. Nao e preciso fazer nada aqui; se tiver duvida, fale com o gestor da frota.';

export interface PublicNominationPreview {
  termId: string;
  companyName: string;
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
  /** Motivo de o link nao aceitar resposta (so quando ainda PENDING); null caso contrario. */
  unavailableReason: PublicNominationUnavailableReason | null;
  /** Texto pronto, sem jargao, para o motorista; null quando unavailableReason e null. */
  unavailableMessage: string | null;
  termHashSha256: string | null;
  signedAtIso: string | null;
  contestReason: string | null;
}

/** C2: existe termo PENDING mais novo para a mesma multa (o link consultado foi trocado por um envio novo). */
async function existsNewerPendingTerm(
  client: PgClientLike,
  fineId: string,
  termId: string,
  createdAt: string | null | undefined,
): Promise<boolean> {
  const res = await client.query<{ id: string }>(
    `SELECT nt.id FROM frotas.driver_nomination_terms nt
      WHERE nt.fine_id = $1 AND nt.decision = 'PENDING' AND nt.id <> $2 AND nt.created_at > $3::timestamptz
      LIMIT 1`,
    [fineId, termId, createdAt ?? null],
  );
  return res.rows.length > 0;
}

export async function getPublicNominationPreviewPg(
  pool: PgPoolLike,
  rawToken: string,
  nowMs = Date.now(),
): Promise<PublicNominationPreview> {
  const { empresaId, tokenHash } = parsePublicNominationToken(rawToken);

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      term_id: string;
      fine_id: string;
      created_at: string;
      decision: 'PENDING' | 'ACCEPTED' | 'CONTESTED';
      expires_at: string;
      term_hash_sha256: string | null;
      signed_at_ntp: string | null;
      contest_reason: string | null;
      company_name: string;
      driver_name: string;
      plate: string;
      ait_number: string;
      issuing_agency: string;
      description: string;
      infraction_date: string;
      driver_id_deadline: string | null;
      original_amount_cents: string | number;
      sne_eligible: boolean | null;
      sne_eligible_source: string | null;
      admite_indicacao?: boolean | null;
      fine_status: string;
      nominated_driver_id: string | null;
      term_driver_id: string;
    }>(
      `SELECT t.id AS term_id,
              t.fine_id,
              t.created_at,
              t.decision,
              t.expires_at,
              t.term_hash_sha256,
              t.signed_at_ntp,
              t.contest_reason,
              e.razao_social AS company_name,
              d.name AS driver_name,
              f.plate,
              f.ait_number,
              f.issuing_agency,
              f.description,
              f.infraction_date,
              f.driver_id_deadline,
              f.original_amount_cents,
              f.sne_eligible,
              f.sne_eligible_source,
              f.admite_indicacao,
              f.status AS fine_status,
              f.nominated_driver_id,
              t.driver_id AS term_driver_id
         FROM frotas.driver_nomination_terms t
         JOIN frotas.traffic_fines f ON f.id = t.fine_id
         JOIN frotas.drivers d ON d.id = t.driver_id
         JOIN frotas.empresa e ON e.id = t.empresa_id
        WHERE t.token_hash_sha256 = $1
        LIMIT 1`,
      [tokenHash],
    );

    const row = res.rows[0];
    if (!row) {
      throw new PublicZeroAppError(
        'NOT_FOUND',
        'Link de indicacao nao encontrado ou revogado.',
      );
    }

    const originalCents = Number(row.original_amount_cents ?? 0);
    // so mostra desconto SNE quando a elegibilidade esta confirmada (true); null/false = valor integral
    const sneDiscountedCents = effectiveSneEligible(row.sne_eligible, row.sne_eligible_source) === true ? sneAmountToPayCents(originalCents) : originalCents;
    const expired = new Date(row.expires_at).getTime() <= nowMs;
    const firstName = (row.driver_name || 'Condutor').trim().split(/\s+/)[0] || 'Condutor';
    // prazo legal encerrado tem prioridade; admite_indicacao nulo (sem dado) NAO bloqueia, so false bloqueia
    // M4: link substituido (expires_at recolhido por um envio novo, com o prazo legal ainda correndo), condutor que nao e mais
    // o indicado e multa que nao esta mais em aberto tambem nao aceitam resposta.
    const deadlineMs = row.driver_id_deadline ? new Date(row.driver_id_deadline).getTime() : null;
    // C2: tres casos distintos. "substituido" = ja existe termo PENDING mais novo para a multa (ou o condutor mudou);
    // "prazo encerrado" = o prazo legal da multa venceu; "link expirado" = so a validade do link passou (prazo ainda vivo).
    const hasNewerPending =
      row.decision === 'PENDING' && (await existsNewerPendingTerm(client, row.fine_id, row.term_id, row.created_at));
    const superseded = hasNewerPending || row.nominated_driver_id !== row.term_driver_id;
    const deadlineOver = deadlineMs !== null && deadlineMs <= nowMs;
    const unavailableReason: PublicNominationUnavailableReason | null =
      row.decision !== 'PENDING'
        ? null
        : superseded
          ? 'LINK_SUBSTITUIDO'
          : deadlineOver
            ? 'PRAZO_LEGAL_ENCERRADO'
            : expired
              ? 'LINK_EXPIRADO'
              : !(PUBLIC_OPEN_FINE_STATUSES as readonly string[]).includes(row.fine_status)
                ? 'MULTA_ENCERRADA'
                : row.admite_indicacao === false
                  ? 'NAO_ADMITE_INDICACAO'
                  : null;

    return {
      termId: row.term_id,
      companyName: row.company_name,
      driverFirstName: firstName,
      plate: row.plate,
      aitNumber: row.ait_number,
      issuingAgency: row.issuing_agency,
      description: row.description,
      infractionDateIso: new Date(row.infraction_date).toISOString(),
      driverIdDeadlineIso: row.driver_id_deadline
        ? new Date(row.driver_id_deadline).toISOString()
        : null,
      originalAmountCents: originalCents,
      sneDiscountedAmountCents: sneDiscountedCents,
      decision: row.decision,
      expired,
      unavailableReason,
      unavailableMessage:
        unavailableReason === 'PRAZO_LEGAL_ENCERRADO'
          ? PUBLIC_MESSAGE_EXPIRED
          : unavailableReason === 'NAO_ADMITE_INDICACAO'
            ? PUBLIC_MESSAGE_NOT_ELIGIBLE
            : unavailableReason === 'LINK_SUBSTITUIDO'
              ? PUBLIC_MESSAGE_SUPERSEDED
              : unavailableReason === 'LINK_EXPIRADO'
                ? PUBLIC_MESSAGE_LINK_EXPIRED
                : unavailableReason === 'MULTA_ENCERRADA'
                  ? PUBLIC_MESSAGE_CLOSED
                  : null,
      termHashSha256: row.term_hash_sha256,
      signedAtIso: row.signed_at_ntp ? new Date(row.signed_at_ntp).toISOString() : null,
      contestReason: row.contest_reason,
    };
  });
}

export async function decidePublicNominationPg(
  pool: PgPoolLike,
  rawToken: string,
  input: {
    decision: 'ACCEPTED' | 'CONTESTED';
    cpfLast4?: string | undefined;
    contestReason?: string | undefined;
    ipAddress: string;
    userAgent: string;
    nowMs?: number | undefined;
  },
): Promise<{
  decision: 'ACCEPTED' | 'CONTESTED';
  termHashSha256?: string;
  contestReason?: string;
  signedAtIso: string;
  economyCredited?: boolean;
}> {
  const { empresaId, tokenHash } = parsePublicNominationToken(rawToken);
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      term_id: string;
      fine_id: string;
      driver_id: string;
      decision: 'PENDING' | 'ACCEPTED' | 'CONTESTED';
      expires_at: string;
      driver_cpf: string;
      plate: string;
      ait_number: string;
      original_amount_cents: string | number;
      admite_indicacao: boolean | null;
      driver_id_deadline: string | null;
      driver_id_deadline_source: string | null;
      fine_status: string;
      nominated_driver_id: string | null;
      created_at: string;
    }>(
      `SELECT t.id AS term_id,
              t.fine_id,
              t.created_at,
              t.driver_id,
              t.decision,
              t.expires_at,
              d.cpf AS driver_cpf,
              f.plate,
              f.ait_number,
              f.original_amount_cents,
              f.admite_indicacao,
              f.driver_id_deadline,
              f.driver_id_deadline_source,
              f.status AS fine_status,
              f.nominated_driver_id
         FROM frotas.driver_nomination_terms t
         JOIN frotas.drivers d ON d.id = t.driver_id
         JOIN frotas.traffic_fines f ON f.id = t.fine_id
        WHERE t.token_hash_sha256 = $1
        LIMIT 1
        FOR NO KEY UPDATE OF t, f`,
      [tokenHash],
    );

    const row = res.rows[0];
    if (!row) {
      throw new PublicZeroAppError('NOT_FOUND', 'Link de indicacao nao encontrado.');
    }
    if (row.decision !== 'PENDING') {
      throw new PublicZeroAppError(
        'ALREADY_DECIDED',
        `Este termo ja foi respondido anteriormente (${row.decision}).`,
      );
    }
    if (new Date(row.expires_at).getTime() <= nowMs) {
      // C2: substituido por envio novo (termo PENDING mais novo) x prazo legal encerrado x so o link expirou
      const deadlineMs = row.driver_id_deadline ? new Date(row.driver_id_deadline).getTime() : null;
      if (await existsNewerPendingTerm(client, row.fine_id, row.term_id, row.created_at)) {
        throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_SUPERSEDED);
      }
      if (deadlineMs !== null && deadlineMs <= nowMs) {
        throw new PublicZeroAppError('EXPIRED', PUBLIC_MESSAGE_EXPIRED);
      }
      throw new PublicZeroAppError('EXPIRED', PUBLIC_MESSAGE_LINK_EXPIRED);
    }
    // M4: o termo so vale para o condutor que a multa tem hoje e enquanto a multa estiver em aberto; o aceite nunca
    // sobrescreve PAID_*, CANCELLED, DRIVER_NOMINATED nem multa contestada.
    if (row.nominated_driver_id !== row.driver_id) {
      throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_SUPERSEDED);
    }
    if (!(PUBLIC_OPEN_FINE_STATUSES as readonly string[]).includes(row.fine_status)) {
      throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_CLOSED);
    }

    if (input.decision === 'ACCEPTED') {
      const provided = (input.cpfLast4 ?? '').replace(/\D/g, '');
      const expected = (row.driver_cpf ?? '').replace(/\D/g, '').slice(-4);
      if (provided.length !== 4 || provided !== expected) {
        throw new PublicZeroAppError(
          'INVALID_CPF_LAST4',
          'Os 4 ultimos digitos do CPF nao conferem com o condutor cadastrado.',
        );
      }

      const termHashSha256 = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            termId: row.term_id,
            fineId: row.fine_id,
            driverId: row.driver_id,
            plate: row.plate,
            aitNumber: row.ait_number,
            decision: 'ACCEPTED',
            signedAtIso: nowIso,
            ipAddress: input.ipAddress,
          }),
        )
        .digest('hex');

      // I2: as linhas do termo e da multa estao travadas (FOR NO KEY UPDATE); se ainda assim o UPDATE nao afetar nenhuma
      // linha, outra resposta/cancelamento/envio novo ganhou: a excecao desfaz a transacao inteira (sem economia nem WORM).
      const termUpd = await client.query(
        `UPDATE frotas.driver_nomination_terms
            SET decision = 'ACCEPTED',
                cpf_last4_verified = TRUE,
                signed_at_ntp = $2,
                ip_address = $3,
                user_agent = $4,
                term_hash_sha256 = $5
          WHERE id = $1 AND decision = 'PENDING' AND expires_at > NOW()`,
        [row.term_id, nowIso, input.ipAddress, input.userAgent.slice(0, 240), termHashSha256],
      );
      if ((termUpd.rowCount ?? termUpd.rows.length) === 0) {
        throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_UNAVAILABLE_NOW);
      }

      const fineUpd = await client.query(
        `UPDATE frotas.traffic_fines
            SET status = 'DRIVER_NOMINATED',
                driver_id_pending = FALSE,
                updated_at = NOW()
          WHERE id = $1 AND status = 'OPEN'`,
        [row.fine_id],
      );
      if ((fineUpd.rowCount ?? fineUpd.rows.length) === 0) {
        throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_UNAVAILABLE_NOW);
      }

      // A9/D-52 (a): so credita NIC evitada com aceite do proprio condutor dentro do prazo de fonte e multa que
      // admite indicacao. Fora do prazo o aceite fica registrado, mas nao credita. A regra e a funcao do dominio.
      const credit = evaluateNicAvoidedCredit({
        originalCents: Math.round(Number(row.original_amount_cents ?? 0)),
        admiteIndicacao: row.admite_indicacao,
        nominationDeadline: toDeadline(row.driver_id_deadline, row.driver_id_deadline_source),
        acceptance: { by: 'CONDUTOR_LINK_CPF', atMs: nowMs },
      });
      if (credit.creditavel) {
        await client.query(
          `INSERT INTO frotas.audited_savings (
             id, empresa_id, fine_id, event_type, avoided_cost_cents, occurred_at, audit_status
           ) VALUES ($1, $2, $3, 'NIC_AVOIDED_BY_NOMINATION', $4, $5, 'AUDITADA')
           ON CONFLICT (empresa_id, fine_id, event_type) DO NOTHING`,
          [`sav_${crypto.randomUUID().slice(0, 12)}`, empresaId, row.fine_id, credit.valorCents, nowIso],
        );
      }

      await appendWormEventTx(client, empresaId, {
        actorUserId: `driver:${row.driver_id}`,
        action: 'PUBLIC_DRIVER_NOMINATION_ACCEPTED',
        entityType: 'traffic_fine',
        entityId: row.fine_id,
        payload: {
          termId: row.term_id,
          plate: row.plate,
          aitNumber: row.ait_number,
          termHashSha256,
          economyCredit: { creditavel: credit.creditavel, motivo: credit.motivo, valorCents: credit.valorCents },
        },
      });

      // sem "protocolo SERPRO": nao ha integracao que o emita; o comprovante e o hash do termo
      return {
        decision: 'ACCEPTED',
        termHashSha256,
        signedAtIso: nowIso,
        economyCredited: credit.creditavel,
      };
    }

    const contestReason = (input.contestReason ?? '').trim();
    if (contestReason.length < 3) {
      throw new PublicZeroAppError(
        'CONTEST_REASON_REQUIRED',
        'Informe o motivo da contestacao (minimo 3 caracteres).',
      );
    }

    const termUpd = await client.query(
      `UPDATE frotas.driver_nomination_terms
          SET decision = 'CONTESTED',
              contest_reason = $2,
              signed_at_ntp = $3,
              ip_address = $4,
              user_agent = $5
        WHERE id = $1 AND decision = 'PENDING' AND expires_at > NOW()`,
      [row.term_id, contestReason, nowIso, input.ipAddress, input.userAgent.slice(0, 240)],
    );
    if ((termUpd.rowCount ?? termUpd.rows.length) === 0) {
      throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_UNAVAILABLE_NOW);
    }

    const fineUpd = await client.query(
      `UPDATE frotas.traffic_fines
          SET status = 'DRIVER_CONTESTED',
              driver_id_pending = FALSE,
              updated_at = NOW()
        WHERE id = $1 AND status = 'OPEN'`,
      [row.fine_id],
    );
    if ((fineUpd.rowCount ?? fineUpd.rows.length) === 0) {
      throw new PublicZeroAppError('NOT_AVAILABLE', PUBLIC_MESSAGE_UNAVAILABLE_NOW);
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId: `driver:${row.driver_id}`,
      action: 'PUBLIC_DRIVER_NOMINATION_CONTESTED',
      entityType: 'traffic_fine',
      entityId: row.fine_id,
      payload: {
        termId: row.term_id,
        plate: row.plate,
        aitNumber: row.ait_number,
        contestReason,
      },
    });

    return {
      decision: 'CONTESTED',
      contestReason,
      signedAtIso: nowIso,
    };
  });
}
