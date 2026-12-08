import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EfrotasWebhookEnvelope } from '../../../../packages/efrotas-contract/src/index.ts';
import { computeWebhookHmac } from './security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WIREMOCK_MAPPINGS_DIR = path.resolve(
  __dirname,
  '../../../../infra/docker/wiremock/mappings',
);

export interface WiremockMappingFile {
  request: {
    method: string;
    urlPath: string;
  };
  response: {
    status: number;
    headers?: Record<string, string>;
    jsonBody: Record<string, unknown>;
  };
}

export function loadWiremockMapping(filename: string): WiremockMappingFile {
  const fullPath = path.join(WIREMOCK_MAPPINGS_DIR, filename);
  const raw = fs.readFileSync(fullPath, 'utf8');
  return JSON.parse(raw) as WiremockMappingFile;
}

export function buildSignedEfrotasWebhookRequest(
  envelope: EfrotasWebhookEnvelope,
  secret: string,
): { rawBody: string; signatureHeader: string } {
  const rawBody = JSON.stringify(envelope);
  const signatureHeader = `sha256=${computeWebhookHmac(rawBody, secret)}`;
  return { rawBody, signatureHeader };
}
