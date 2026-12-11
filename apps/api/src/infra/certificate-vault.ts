import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { appendWormEventTx, createFinePg } from './control-tower-pg.ts';
import { getClockHealthSummary } from './ntp-health.ts';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedEnvelope,
} from './security.ts';
import { withTenantContext, withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

export type CertificateAlertTier = 'NONE' | '60D' | '30D' | '15D' | '7D' | '1D' | 'EXPIRED';

export interface X509CertificateMetadata {
  validFromIso: string;
  validToIso: string;
  thumbprintSha256: string;
  subject: string;
  issuer: string;
  subjectCnpj: string | null;
}

export interface CertificateComplianceEvaluation {
  status: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';
  daysRemaining: number;
  alertTier: CertificateAlertTier;
  operationAllowed: boolean;
}

export interface StoredCertificateA1 {
  id: string;
  legalEntityId: string;
  thumbprintSha256: string;
  subjectCnpj: string;
  validFromIso: string;
  validToIso: string;
  envelope: EncryptedEnvelope;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  createdAtIso: string;
}

export class CertificateComplianceError extends Error {
  readonly code:
    | 'INVALID_CERTIFICATE'
    | 'INVALID_PASSPHRASE'
    | 'CERTIFICATE_EXPIRED'
    | 'CERTIFICATE_REVOKED'
    | 'CNPJ_MISMATCH'
    | 'VAULT_INTEGRITY_ERROR';

  constructor(
    code:
      | 'INVALID_CERTIFICATE'
      | 'INVALID_PASSPHRASE'
      | 'CERTIFICATE_EXPIRED'
      | 'CERTIFICATE_REVOKED'
      | 'CNPJ_MISMATCH'
      | 'VAULT_INTEGRITY_ERROR',
    message: string,
  ) {
    super(message);
    this.name = 'CertificateComplianceError';
    this.code = code;
  }
}

function extractCnpjFromX509(cert: crypto.X509Certificate): string | null {
  const candidates = [cert.subject, cert.subjectAltName ?? ''].join(' ');
  const afterColon = /:(\d{14})\b/.exec(candidates);
  if (afterColon?.[1]) {
    return afterColon[1];
  }
  const standalone = /\b(\d{14})\b/.exec(candidates);
  return standalone?.[1] ?? null;
}

export function parseX509CertificateMetadata(
  certPemOrDer: Buffer | string,
): X509CertificateMetadata {
  try {
    const cert = new crypto.X509Certificate(certPemOrDer);
    return {
      validFromIso: new Date(cert.validFrom).toISOString(),
      validToIso: new Date(cert.validTo).toISOString(),
      thumbprintSha256: cert.fingerprint256.replace(/:/g, '').toUpperCase(),
      subject: cert.subject,
      issuer: cert.issuer,
      subjectCnpj: extractCnpjFromX509(cert),
    };
  } catch {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Certificado X.509 invalido ou corrompido.',
    );
  }
}

export function evaluateCertificateCompliance(
  validToIso: string,
  nowMs = Date.now(),
): CertificateComplianceEvaluation {
  const validToMs = new Date(validToIso).getTime();
  if (Number.isNaN(validToMs)) {
    throw new CertificateComplianceError('INVALID_CERTIFICATE', 'Data validToIso invalida.');
  }

  // Art. 30 Res. CONTRAN 1.026/2026: bloqueio no segundo exato da expiracao
  const operationAllowed = validToMs > nowMs;
  const daysRemaining = Math.floor((validToMs - nowMs) / 86_400_000);

  if (!operationAllowed) {
    return {
      status: 'EXPIRED',
      daysRemaining,
      alertTier: 'EXPIRED',
      operationAllowed: false,
    };
  }

  let alertTier: CertificateAlertTier = 'NONE';
  if (daysRemaining <= 1) alertTier = '1D';
  else if (daysRemaining <= 7) alertTier = '7D';
  else if (daysRemaining <= 15) alertTier = '15D';
  else if (daysRemaining <= 30) alertTier = '30D';
  else if (daysRemaining <= 60) alertTier = '60D';

  return {
    status: daysRemaining <= 30 ? 'EXPIRING_SOON' : 'VALID',
    daysRemaining,
    alertTier,
    operationAllowed: true,
  };
}

export function assertCertificateOperational(
  record: StoredCertificateA1,
  nowMs = Date.now(),
): CertificateComplianceEvaluation {
  if (record.status === 'REVOKED') {
    throw new CertificateComplianceError(
      'CERTIFICATE_REVOKED',
      `Certificado A1 ${record.id} revogado — operacao externa bloqueada.`,
    );
  }

  const evaluation = evaluateCertificateCompliance(record.validToIso, nowMs);
  if (!evaluation.operationAllowed) {
    throw new CertificateComplianceError(
      'CERTIFICATE_EXPIRED',
      `Certificado e-CNPJ A1 ${record.id} vencido em ${record.validToIso} (Art. 30 Res. CONTRAN 1.026/2026).`,
    );
  }
  return evaluation;
}

export function sealCertificateForVault(params: {
  id?: string;
  legalEntityId: string;
  certPemOrDer: Buffer | string;
  rawPfxBytes: Buffer;
  passphrase: string;
  subjectCnpjOverride?: string;
  nowMs?: number;
}): StoredCertificateA1 {
  if (!Buffer.isBuffer(params.rawPfxBytes) || params.rawPfxBytes.length === 0) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Binario do certificado A1 (.pfx/.p12) obrigatorio.',
    );
  }
  if (!params.passphrase || params.passphrase.trim().length === 0) {
    throw new CertificateComplianceError(
      'INVALID_PASSPHRASE',
      'Senha do certificado A1 obrigatoria.',
    );
  }

  const metadata = parseX509CertificateMetadata(params.certPemOrDer);
  const resolvedCnpj = (
    metadata.subjectCnpj ??
    params.subjectCnpjOverride?.replace(/\D/g, '') ??
    ''
  ).trim();
  if (resolvedCnpj.length !== 14) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Nao foi possivel extrair CNPJ de 14 digitos do certificado e-CNPJ A1.',
    );
  }

  const evaluation = evaluateCertificateCompliance(metadata.validToIso, params.nowMs);
  const sensitiveBundle = Buffer.from(
    JSON.stringify({
      pfxBase64: params.rawPfxBytes.toString('base64'),
      passphrase: params.passphrase,
    }),
    'utf8',
  );
  const envelope = encryptVaultPayload(sensitiveBundle);

  return {
    id: params.id ?? `cert_${crypto.randomUUID()}`,
    legalEntityId: params.legalEntityId,
    thumbprintSha256: metadata.thumbprintSha256,
    subjectCnpj: resolvedCnpj,
    validFromIso: metadata.validFromIso,
    validToIso: metadata.validToIso,
    envelope,
    status: evaluation.operationAllowed ? 'ACTIVE' : 'EXPIRED',
    createdAtIso: new Date(params.nowMs ?? Date.now()).toISOString(),
  };
}

export function unsealCertificateInMemory(
  record: StoredCertificateA1,
  nowMs = Date.now(),
): { pfxBytes: Buffer; passphrase: string } {
  // Gate Art. 30 ANTES de decifrar qualquer byte
  assertCertificateOperational(record, nowMs);

  try {
    const plainBuf = decryptVaultPayload(record.envelope);
    const parsed = JSON.parse(plainBuf.toString('utf8')) as {
      pfxBase64?: string;
      passphrase?: string;
    };
    if (!parsed.pfxBase64 || !parsed.passphrase) {
      throw new Error('Envelope incompleto');
    }
    return {
      pfxBytes: Buffer.from(parsed.pfxBase64, 'base64'),
      passphrase: parsed.passphrase,
    };
  } catch (err) {
    if (err instanceof CertificateComplianceError) throw err;
    throw new CertificateComplianceError(
      'VAULT_INTEGRITY_ERROR',
      'Falha de integridade ao decifrar certificado no cofre AES-256-GCM.',
    );
  }
}

export async function saveCertificateA1Pg(
  pool: PgPoolLike,
  schemaName: string,
  record: StoredCertificateA1,
): Promise<StoredCertificateA1> {
  return withTenantSchema(pool, schemaName, async (client) => {
    await client.query(
      `INSERT INTO certificates_a1 (
         id, legal_entity_id, thumbprint_sha256, subject_cnpj,
         valid_from, valid_to, encrypted_pfx_blob, dek_encrypted,
         iv_hex, auth_tag_hex, status, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        record.id,
        record.legalEntityId,
        record.thumbprintSha256,
        record.subjectCnpj,
        record.validFromIso,
        record.validToIso,
        JSON.stringify(record.envelope),
        record.envelope.encryptedDekHex,
        record.envelope.dataIvHex,
        record.envelope.dataAuthTagHex,
        record.status,
        record.createdAtIso,
      ],
    );
    return record;
  });
}

export async function getActiveCertificateForLegalEntityPg(
  pool: PgPoolLike,
  schemaName: string,
  legalEntityId: string,
): Promise<StoredCertificateA1 | null> {
  return withTenantSchema(pool, schemaName, async (client) => {
    const res = await client.query<{
      id: string;
      legal_entity_id: string;
      thumbprint_sha256: string;
      subject_cnpj: string;
      valid_from: string;
      valid_to: string;
      encrypted_pfx_blob: string;
      status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
      created_at: string;
    }>(
      `SELECT id, legal_entity_id, thumbprint_sha256, subject_cnpj,
              valid_from, valid_to, encrypted_pfx_blob, status, created_at
         FROM certificates_a1
        WHERE legal_entity_id = $1 AND status = 'ACTIVE'
        ORDER BY created_at DESC
        LIMIT 1`,
      [legalEntityId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      legalEntityId: row.legal_entity_id,
      thumbprintSha256: row.thumbprint_sha256,
      subjectCnpj: row.subject_cnpj,
      validFromIso: new Date(row.valid_from).toISOString(),
      validToIso: new Date(row.valid_to).toISOString(),
      envelope: JSON.parse(row.encrypted_pfx_blob) as EncryptedEnvelope,
      status: row.status,
      createdAtIso: new Date(row.created_at).toISOString(),
    };
  });
}

// ============================================================================
// FASE 9 — Extracao PKCS#12 (.pfx/.p12) + Cofre RLS+FORCE + Homologacao SERPRO
// ============================================================================

const MAX_CERT_BYTES = 512 * 1024; // 512 KB

function resolveOpenSslBinary(): string {
  const candidates = [
    process.env.OPENSSL_BIN,
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\OpenSSL-Win64\\bin\\openssl.exe',
    'openssl',
  ].filter((v): v is string => Boolean(v && v.trim()));

  for (const bin of candidates) {
    if (bin === 'openssl' || fs.existsSync(bin)) {
      return bin;
    }
  }
  return 'openssl';
}

function runOpenSslPkcs12(
  bin: string,
  pfxBytes: Buffer,
  passphrase: string,
  legacy: boolean,
) {
  const args = ['pkcs12', '-clcerts', '-nokeys', '-passin', 'env:PFX_PASS'];
  if (legacy) {
    args.push('-legacy');
  }
  return spawnSync(bin, args, {
    input: pfxBytes,
    env: { ...process.env, PFX_PASS: passphrase },
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  });
}

/**
 * Extrai o certificado X.509 em PEM de um arquivo .pfx/.p12 (PKCS#12)
 * ou devolve o proprio buffer se ja estiver em formato PEM.
 * A senha e passada apenas via variavel de ambiente do processo filho (nunca em CLI args/logs).
 */
export function extractX509PemFromPfx(pfxBytes: Buffer, passphrase: string): Buffer {
  if (!Buffer.isBuffer(pfxBytes) || pfxBytes.length === 0) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Arquivo do certificado A1 vazio ou invalido.',
    );
  }
  if (pfxBytes.length > MAX_CERT_BYTES) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Arquivo do certificado excede o limite de 512 KB.',
    );
  }

  const head = pfxBytes.subarray(0, 64).toString('utf8');
  if (head.includes('-----BEGIN CERTIFICATE-----')) {
    return pfxBytes;
  }

  if (!passphrase || passphrase.trim().length === 0) {
    throw new CertificateComplianceError(
      'INVALID_PASSPHRASE',
      'Senha do certificado e-CNPJ A1 obrigatoria.',
    );
  }

  const bin = resolveOpenSslBinary();
  let res = runOpenSslPkcs12(bin, pfxBytes, passphrase, false);
  let stderrText = (res.stderr ? res.stderr.toString('utf8') : '').trim();

  // Certificados ICP-Brasil antigos frequentemente usam RC2/3DES (-legacy no OpenSSL 3)
  if (res.status !== 0 && /unsupported|legacy|RC2|PKCS12_parse/i.test(stderrText)) {
    res = runOpenSslPkcs12(bin, pfxBytes, passphrase, true);
    stderrText = (res.stderr ? res.stderr.toString('utf8') : '').trim();
  }

  if (res.error) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'OpenSSL indisponivel no servidor para leitura de PKCS#12 (.pfx/.p12).',
    );
  }

  if (res.status !== 0) {
    if (/mac verify failure|invalid password|bad decrypt|wrong password/i.test(stderrText)) {
      throw new CertificateComplianceError(
        'INVALID_PASSPHRASE',
        'Senha incorreta para o certificado e-CNPJ A1 (.pfx/.p12).',
      );
    }
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Nao foi possivel ler o arquivo .pfx/.p12. Verifique se o certificado ICP-Brasil e valido.',
    );
  }

  const stdoutBuf = Buffer.isBuffer(res.stdout) ? res.stdout : Buffer.from(res.stdout ?? '');
  const pemMatch = stdoutBuf
    .toString('utf8')
    .match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/);

  if (!pemMatch) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Nenhum certificado X.509 encontrado dentro do arquivo .pfx/.p12.',
    );
  }

  return Buffer.from(pemMatch[0], 'utf8');
}

export interface SafeCertificateA1Item {
  id: string;
  legalEntityId: string;
  thumbprintSha256: string;
  subjectCnpj: string;
  validFromIso: string;
  validToIso: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  createdAtIso: string;
  compliance: CertificateComplianceEvaluation;
}

export async function listCertificatesA1RlsPg(
  pool: PgPoolLike,
  empresaId: number,
): Promise<SafeCertificateA1Item[]> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{
      id: string;
      legal_entity_id: string;
      thumbprint_sha256: string;
      subject_cnpj: string;
      valid_from: string;
      valid_to: string;
      status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
      created_at: string;
    }>(
      `SELECT id, legal_entity_id, thumbprint_sha256, subject_cnpj,
              valid_from, valid_to, status, created_at
         FROM frotas.certificates_a1
        ORDER BY created_at DESC`,
    );

    return res.rows.map((row) => {
      const validFromIso = new Date(row.valid_from).toISOString();
      const validToIso = new Date(row.valid_to).toISOString();
      const compliance = evaluateCertificateCompliance(validToIso);
      return {
        id: row.id,
        legalEntityId: row.legal_entity_id,
        thumbprintSha256: row.thumbprint_sha256,
        subjectCnpj: row.subject_cnpj,
        validFromIso,
        validToIso,
        status: row.status === 'ACTIVE' && !compliance.operationAllowed ? 'EXPIRED' : row.status,
        createdAtIso: new Date(row.created_at).toISOString(),
        compliance,
      };
    });
  });
}

export async function uploadCertificateA1RlsPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: {
    pfxBase64: string;
    passphrase: string;
    subjectCnpjOverride?: string | undefined;
    fileName?: string | undefined;
  },
): Promise<SafeCertificateA1Item> {
  if (!input.pfxBase64 || typeof input.pfxBase64 !== 'string') {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Envie o arquivo .pfx/.p12 em Base64.',
    );
  }
  const cleanB64 = input.pfxBase64.replace(/^data:[^;]+;base64,/i, '').trim();
  const rawPfxBytes = Buffer.from(cleanB64, 'base64');
  if (rawPfxBytes.length === 0 || rawPfxBytes.length > MAX_CERT_BYTES) {
    throw new CertificateComplianceError(
      'INVALID_CERTIFICATE',
      'Tamanho do certificado invalido (maximo 512 KB).',
    );
  }

  const certPem = extractX509PemFromPfx(rawPfxBytes, input.passphrase);

  return withTenantContext(pool, empresaId, async (client) => {
    const leRes = await client.query<{ id: string; cnpj: string }>(
      `SELECT id, cnpj FROM frotas.legal_entities ORDER BY created_at ASC LIMIT 1`,
    );
    const legalEntity = leRes.rows[0];
    if (!legalEntity) {
      throw new CertificateComplianceError(
        'INVALID_CERTIFICATE',
        'Nenhuma entidade juridica (CNPJ) cadastrada para este tenant.',
      );
    }

    const sealed = sealCertificateForVault({
      legalEntityId: legalEntity.id,
      certPemOrDer: certPem,
      rawPfxBytes,
      passphrase: input.passphrase,
      subjectCnpjOverride: input.subjectCnpjOverride ?? legalEntity.cnpj,
    });

    const certCnpjDigits = sealed.subjectCnpj.replace(/\D/g, '');
    const entityCnpjDigits = legalEntity.cnpj.replace(/\D/g, '');
    if (certCnpjDigits !== entityCnpjDigits) {
      throw new CertificateComplianceError(
        'CNPJ_MISMATCH',
        'O CNPJ do certificado digital nao confere com o CNPJ do estabelecimento.',
      );
    }

    // Revoga certificados ACTIVE anteriores da mesma entidade juridica
    await client.query(
      `UPDATE frotas.certificates_a1
          SET status = 'REVOKED'
        WHERE legal_entity_id = $1 AND status = 'ACTIVE'`,
      [legalEntity.id],
    );

    await client.query(
      `INSERT INTO frotas.certificates_a1 (
         id, empresa_id, legal_entity_id, thumbprint_sha256, subject_cnpj,
         valid_from, valid_to, encrypted_pfx_blob, dek_encrypted,
         iv_hex, auth_tag_hex, status, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        sealed.id,
        empresaId,
        sealed.legalEntityId,
        sealed.thumbprintSha256,
        sealed.subjectCnpj,
        sealed.validFromIso,
        sealed.validToIso,
        JSON.stringify(sealed.envelope),
        sealed.envelope.encryptedDekHex,
        sealed.envelope.dataIvHex,
        sealed.envelope.dataAuthTagHex,
        sealed.status,
        sealed.createdAtIso,
      ],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'CERTIFICATE_A1_UPLOADED',
      entityType: 'CERTIFICATE_A1',
      entityId: sealed.id,
      payload: {
        thumbprintSha256: sealed.thumbprintSha256,
        subjectCnpj: sealed.subjectCnpj,
        validToIso: sealed.validToIso,
        status: sealed.status,
        fileName: input.fileName ?? null,
      },
    });

    const compliance = evaluateCertificateCompliance(sealed.validToIso);
    return {
      id: sealed.id,
      legalEntityId: sealed.legalEntityId,
      thumbprintSha256: sealed.thumbprintSha256,
      subjectCnpj: sealed.subjectCnpj,
      validFromIso: sealed.validFromIso,
      validToIso: sealed.validToIso,
      status: sealed.status,
      createdAtIso: sealed.createdAtIso,
      compliance,
    };
  });
}

export async function revokeCertificateA1RlsPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  certId: string,
): Promise<{ id: string; status: 'REVOKED' }> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string; thumbprint_sha256: string }>(
      `UPDATE frotas.certificates_a1
          SET status = 'REVOKED'
        WHERE id = $1
        RETURNING id, thumbprint_sha256`,
      [certId],
    );
    const row = res.rows[0];
    if (!row) {
      throw new CertificateComplianceError(
        'INVALID_CERTIFICATE',
        'Certificado A1 nao encontrado neste tenant.',
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'CERTIFICATE_A1_REVOKED',
      entityType: 'CERTIFICATE_A1',
      entityId: row.id,
      payload: {
        thumbprintSha256: row.thumbprint_sha256,
      },
    });

    return { id: row.id, status: 'REVOKED' };
  });
}

export interface SerproReadinessStep {
  id: string;
  label: string;
  detail: string;
  ok: boolean;
}

export interface SerproHomologReadiness {
  readyForHomologation: boolean;
  mode: 'SIMULATED_HOMOLOG' | 'SERPRO_CONNECTED';
  activeCertificate: SafeCertificateA1Item | null;
  clockHealth: ReturnType<typeof getClockHealthSummary>;
  credentials: {
    serproClientConfigured: boolean;
    serproWebhookSecretConfigured: boolean;
  };
  inboxCount: number;
  lastWebhookAtIso: string | null;
  steps: SerproReadinessStep[];
}

export async function getSerproHomologReadinessPg(
  pool: PgPoolLike,
  empresaId: number,
): Promise<SerproHomologReadiness> {
  const certificates = await listCertificatesA1RlsPg(pool, empresaId);
  const activeCertificate =
    certificates.find((c) => c.status === 'ACTIVE' && c.compliance.operationAllowed) ?? null;

  const clockHealth = getClockHealthSummary();
  const serproClientConfigured = Boolean(
    process.env.SERPRO_CLIENT_ID?.trim() && process.env.SERPRO_CLIENT_SECRET?.trim(),
  );
  const serproWebhookSecretConfigured = Boolean(
    process.env.SERPRO_EFROTAS_WEBHOOK_SECRET?.trim(),
  );

  const inboxStats = await withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ total: string; last_at: string | null }>(
      `SELECT COUNT(*)::text AS total, MAX(received_at)::text AS last_at
         FROM frotas.efrotas_webhook_inbox`,
    );
    return {
      total: Number(res.rows[0]?.total ?? 0),
      lastAt: res.rows[0]?.last_at ? new Date(res.rows[0].last_at).toISOString() : null,
    };
  });

  const steps: SerproReadinessStep[] = [
    {
      id: 'ecnpj_a1',
      label: 'Certificado e-CNPJ A1 ativo (Art. 30 CONTRAN)',
      detail: activeCertificate
        ? `Thumbprint ${activeCertificate.thumbprintSha256.slice(0, 12)}... · ${activeCertificate.compliance.daysRemaining}d restantes`
        : 'Nenhum certificado A1 ativo no cofre AES-256-GCM.',
      ok: Boolean(activeCertificate),
    },
    {
      id: 'ntp_clock',
      label: 'Relogio NTP dentro do limite legal (<= 200ms)',
      detail: `Limite de drift: ${clockHealth.maxDriftMs}ms (${clockHealth.status})`,
      ok: clockHealth.status === 'OK',
    },
    {
      id: 'serpro_oauth',
      label: 'Credenciais OAuth2 SERPRO e-Frotas',
      detail: serproClientConfigured
        ? 'SERPRO_CLIENT_ID e SERPRO_CLIENT_SECRET configurados no ambiente.'
        : 'Aguardando contrato SERPRO (SERPRO_CLIENT_ID / SERPRO_CLIENT_SECRET no .env).',
      ok: serproClientConfigured,
    },
    {
      id: 'webhook_hmac',
      label: 'Segredo HMAC do Webhook e-Frotas (<1s)',
      detail: serproWebhookSecretConfigured
        ? 'SERPRO_EFROTAS_WEBHOOK_SECRET configurado para validacao HMAC-SHA256.'
        : 'Aguardando SERPRO_EFROTAS_WEBHOOK_SECRET no .env.',
      ok: serproWebhookSecretConfigured,
    },
    {
      id: 'inbox_test',
      label: 'Ingestao na Inbox e-Frotas (<1s)',
      detail:
        inboxStats.total > 0
          ? `${inboxStats.total} evento(s) ingerido(s) na inbox RLS.`
          : 'Nenhum evento ingerido ainda — use o simulador de homologacao abaixo.',
      ok: inboxStats.total > 0,
    },
  ];

  return {
    readyForHomologation: Boolean(activeCertificate) && clockHealth.status === 'OK',
    mode: serproClientConfigured ? 'SERPRO_CONNECTED' : 'SIMULATED_HOMOLOG',
    activeCertificate,
    clockHealth,
    credentials: {
      serproClientConfigured,
      serproWebhookSecretConfigured,
    },
    inboxCount: inboxStats.total,
    lastWebhookAtIso: inboxStats.lastAt,
    steps,
  };
}

export async function simulateSerproWebhookPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input?: { plate?: string | undefined; aitNumber?: string | undefined },
): Promise<{
  accepted: true;
  durationMs: number;
  withinSla1s: boolean;
  eventId: string;
  fineId: string;
  aitNumber: string;
  plate: string;
}> {
  const start = performance.now();
  const eventId = `homolog_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const aitNumber =
    input?.aitNumber?.trim() ||
    `SERPRO-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;

  const targetPlate = await withTenantContext(pool, empresaId, async (client) => {
    if (input?.plate?.trim()) {
      return input.plate.trim().toUpperCase();
    }
    const vRes = await client.query<{ plate: string }>(
      `SELECT plate FROM frotas.vehicles WHERE status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1`,
    );
    return vRes.rows[0]?.plate ?? '';
  });

  if (!targetPlate) {
    throw new Error('Cadastre ao menos um veiculo ativo antes de simular o webhook e-Frotas.');
  }

  const envelope = {
    eventId,
    eventType: 'NOVA_INFRACAO_RENAINF',
    occurredAtIso: new Date().toISOString(),
    placa: targetPlate,
    payload: {
      aitNumber,
      issuingAgency: 'PRF · Homologacao SERPRO',
      infractionCode: '745-50',
      description: 'Art. 218, I CTB — Transitar em velocidade superior a maxima (Simulacao SERPRO e-Frotas)',
      originalAmountCents: 13016,
    },
  };

  // A2: a multa e criada ANTES; so quando ela existe se grava a inbox e a prova WORM (antes, falha ao criar a multa deixava
  // inbox 'PROCESSED' e WORM de ingestao orfas).
  const fine = await createFinePg(pool, empresaId, actorUserId, {
    plate: targetPlate,
    aitNumber,
    issuingAgency: 'PRF · Homologacao SERPRO',
    infractionCode: '745-50',
    description: envelope.payload.description,
    originalAmountCents: 13016,
    infractionDateIso: envelope.occurredAtIso,
  });

  await withTenantContext(pool, empresaId, async (client) => {
    await client.query(
      `INSERT INTO frotas.efrotas_webhook_inbox (
         empresa_id, external_event_id, event_type, payload_json, signature_valid, status
       ) VALUES ($1, $2, $3, $4::jsonb, TRUE, 'PROCESSED')
       ON CONFLICT (empresa_id, external_event_id) DO NOTHING`,
      [empresaId, eventId, envelope.eventType, JSON.stringify(envelope)],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'SERPRO_HOMOLOG_INGESTED',
      entityType: 'EFROTAS_WEBHOOK',
      entityId: eventId,
      payload: {
        plate: targetPlate,
        aitNumber,
        eventType: envelope.eventType,
      },
    });
  });

  const durationMs = Number((performance.now() - start).toFixed(2));
  return {
    accepted: true,
    durationMs,
    withinSla1s: durationMs < 1000,
    eventId,
    fineId: fine.id,
    aitNumber,
    plate: targetPlate,
  };
}
