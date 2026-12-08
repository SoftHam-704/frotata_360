import crypto from 'node:crypto';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  type EncryptedEnvelope,
} from './security.ts';
import { withTenantSchema, type PgPoolLike } from './tenant-schema.ts';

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
    | 'VAULT_INTEGRITY_ERROR';

  constructor(
    code:
      | 'INVALID_CERTIFICATE'
      | 'INVALID_PASSPHRASE'
      | 'CERTIFICATE_EXPIRED'
      | 'CERTIFICATE_REVOKED'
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
