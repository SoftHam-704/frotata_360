import crypto from 'node:crypto';
import type { UserRole } from '../domain/types.ts';

export interface AuthTokenPayload {
  sub: string;
  tenantId: string;
  tenantName?: string;
  cnpj?: string;
  role: UserRole;
  email: string;
  name: string;
  exp: number;
}

const DEFAULT_DEV_JWT_SECRET = 'softham-frotas360-dev-jwt-secret-trocar-em-producao-64chars-min';
const DEFAULT_DEV_VAULT_KEY_HEX =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

function getJwtSecret(): string {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < 64 || secret === DEFAULT_DEV_JWT_SECRET) {
      throw new Error(
        'JWT_ACCESS_SECRET obrigatoria em producao (minimo 64 caracteres e diferente do default de dev).',
      );
    }
    return secret;
  }
  return secret || DEFAULT_DEV_JWT_SECRET;
}

function getVaultMasterKey(): Buffer {
  const envHex = process.env.VAULT_MASTER_KEY_HEX;
  if (process.env.NODE_ENV === 'production') {
    if (
      !envHex ||
      !/^[0-9a-fA-F]{64}$/.test(envHex) ||
      envHex === DEFAULT_DEV_VAULT_KEY_HEX ||
      /^0+$/.test(envHex)
    ) {
      throw new Error(
        'VAULT_MASTER_KEY_HEX obrigatoria em producao (64 hex chars de 256 bits, nao-zero e diferente do default).',
      );
    }
    return Buffer.from(envHex, 'hex');
  }

  const hex = envHex || DEFAULT_DEV_VAULT_KEY_HEX;
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error('VAULT_MASTER_KEY_HEX invalida: informe 64 caracteres hexadecimais (256 bits).');
  }
  return Buffer.from(hex, 'hex');
}

export function assertProductionSecurityConfig(): void {
  getJwtSecret();
  getVaultMasterKey();
}

export function hashPassword(plain: string, saltHex?: string): string {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const candidate = crypto.scryptSync(plain, salt, 32);
  const expected = Buffer.from(keyHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

export function signAuthToken(payload: Omit<AuthTokenPayload, 'exp'>, ttlSeconds = 8 * 3600): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const fullPayload: AuthTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest(),
  );
  return `${header}.${body}.${signature}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  if (header === undefined || body === undefined || sig === undefined) return null;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest(),
  );
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(base64UrlDecode(body)) as AuthTokenPayload;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!parsed.sub || !parsed.tenantId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function computeWebhookHmac(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function verifyWebhookHmac(rawBody: string, signatureHeader: string, secret: string): boolean {
  const expected = computeWebhookHmac(rawBody, secret);
  const cleanHeader = signatureHeader.replace(/^sha256=/i, '').trim();
  const a = Buffer.from(cleanHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface EncryptedEnvelope {
  algorithm: 'AES-256-GCM';
  encryptedDekHex: string;
  dekIvHex: string;
  dekAuthTagHex: string;
  ciphertextHex: string;
  dataIvHex: string;
  dataAuthTagHex: string;
}

/**
 * Envelope Encryption real (ADR-005):
 * Gera DEK aleatoria de 256 bits por certificado, cifra o segredo com a DEK e cifra a DEK com a Master Key.
 */
export function encryptVaultPayload(plaintext: Buffer): EncryptedEnvelope {
  const masterKey = getVaultMasterKey();
  const dek = crypto.randomBytes(32);

  const dataIv = crypto.randomBytes(12);
  const dataCipher = crypto.createCipheriv('aes-256-gcm', dek, dataIv);
  const ciphertext = Buffer.concat([dataCipher.update(plaintext), dataCipher.final()]);
  const dataAuthTag = dataCipher.getAuthTag();

  const dekIv = crypto.randomBytes(12);
  const dekCipher = crypto.createCipheriv('aes-256-gcm', masterKey, dekIv);
  const encryptedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
  const dekAuthTag = dekCipher.getAuthTag();

  return {
    algorithm: 'AES-256-GCM',
    encryptedDekHex: encryptedDek.toString('hex'),
    dekIvHex: dekIv.toString('hex'),
    dekAuthTagHex: dekAuthTag.toString('hex'),
    ciphertextHex: ciphertext.toString('hex'),
    dataIvHex: dataIv.toString('hex'),
    dataAuthTagHex: dataAuthTag.toString('hex'),
  };
}

export function decryptVaultPayload(envelope: EncryptedEnvelope): Buffer {
  const masterKey = getVaultMasterKey();
  const dekDecipher = crypto.createDecipheriv(
    'aes-256-gcm',
    masterKey,
    Buffer.from(envelope.dekIvHex, 'hex'),
  );
  dekDecipher.setAuthTag(Buffer.from(envelope.dekAuthTagHex, 'hex'));
  const dek = Buffer.concat([
    dekDecipher.update(Buffer.from(envelope.encryptedDekHex, 'hex')),
    dekDecipher.final(),
  ]);

  const dataDecipher = crypto.createDecipheriv(
    'aes-256-gcm',
    dek,
    Buffer.from(envelope.dataIvHex, 'hex'),
  );
  dataDecipher.setAuthTag(Buffer.from(envelope.dataAuthTagHex, 'hex'));
  return Buffer.concat([
    dataDecipher.update(Buffer.from(envelope.ciphertextHex, 'hex')),
    dataDecipher.final(),
  ]);
}

export function computeAuditHash(params: {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  payloadJson: string;
  occurredAtIso: string;
  prevHash: string;
}): string {
  const canonical = [
    params.tenantId,
    params.actorUserId,
    params.action,
    params.entityType,
    params.entityId,
    params.payloadJson,
    params.occurredAtIso,
    params.prevHash,
  ].join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
