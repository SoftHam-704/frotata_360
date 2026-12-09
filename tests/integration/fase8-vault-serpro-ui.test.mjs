import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CertificateComplianceError,
  extractX509PemFromPfx,
  getSerproHomologReadinessPg,
  listCertificatesA1RlsPg,
  parseX509CertificateMetadata,
  revokeCertificateA1RlsPg,
  uploadCertificateA1RlsPg,
} from '../../apps/api/src/infra/certificate-vault.ts';

function resolveOpenSsl() {
  const candidates = [
    process.env.OPENSSL_BIN,
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'openssl',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (bin === 'openssl' || fs.existsSync(bin)) return bin;
  }
  return 'openssl';
}

function createTempSelfSignedPfx(passphrase) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-pfx-'));
  const keyPath = path.join(dir, 'key.pem');
  const certPath = path.join(dir, 'cert.pem');
  const pfxPath = path.join(dir, 'cert.pfx');
  const bin = resolveOpenSsl();

  const req = spawnSync(
    bin,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '180',
      '-nodes',
      '-subj',
      '/CN=SOFTHAM FROTAS 360:55360360000196/O=SoftHam/C=BR',
    ],
    { windowsHide: true },
  );
  assert.equal(req.status, 0, `openssl req failed: ${req.stderr?.toString('utf8')}`);

  const pkcs12 = spawnSync(
    bin,
    [
      'pkcs12',
      '-export',
      '-out',
      pfxPath,
      '-inkey',
      keyPath,
      '-in',
      certPath,
      '-passout',
      'env:PFX_PASS',
    ],
    { env: { ...process.env, PFX_PASS: passphrase }, windowsHide: true },
  );
  assert.equal(pkcs12.status, 0, `openssl pkcs12 failed: ${pkcs12.stderr?.toString('utf8')}`);

  const pfxBytes = fs.readFileSync(pfxPath);
  fs.rmSync(dir, { recursive: true, force: true });
  return pfxBytes;
}

function createFakeRlsPool() {
  const certs = [];
  const audits = [];
  const inbox = [];

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
        return { rows: [] };
      }
      if (/FROM frotas\.legal_entities/i.test(normalized)) {
        return { rows: [{ id: 'le_135', cnpj: '55360360000196' }] };
      }
      if (/UPDATE frotas\.certificates_a1 SET status = 'REVOKED' WHERE legal_entity_id/i.test(normalized)) {
        for (const c of certs) {
          if (c.legal_entity_id === params[0] && c.status === 'ACTIVE') c.status = 'REVOKED';
        }
        return { rows: [] };
      }
      if (/INSERT INTO frotas\.certificates_a1/i.test(normalized)) {
        certs.unshift({
          id: params[0],
          empresa_id: params[1],
          legal_entity_id: params[2],
          thumbprint_sha256: params[3],
          subject_cnpj: params[4],
          valid_from: params[5],
          valid_to: params[6],
          encrypted_pfx_blob: params[7],
          dek_encrypted: params[8],
          iv_hex: params[9],
          auth_tag_hex: params[10],
          status: params[11],
          created_at: params[12],
        });
        return { rows: [] };
      }
      if (/FROM frotas\.certificates_a1/i.test(normalized)) {
        return { rows: certs };
      }
      if (/UPDATE frotas\.certificates_a1 SET status = 'REVOKED' WHERE id = \$1/i.test(normalized)) {
        const found = certs.find((c) => c.id === params[0]);
        if (!found) return { rows: [] };
        found.status = 'REVOKED';
        return { rows: [{ id: found.id, thumbprint_sha256: found.thumbprint_sha256 }] };
      }
      if (/SELECT event_hash FROM frotas\.audit_events/i.test(normalized)) {
        return { rows: audits.length ? [{ event_hash: audits[audits.length - 1].event_hash }] : [] };
      }
      if (/INSERT INTO frotas\.audit_events/i.test(normalized)) {
        audits.push({ action: params[2], event_hash: params[8] });
        return { rows: [] };
      }
      if (/FROM frotas\.efrotas_webhook_inbox/i.test(normalized)) {
        return { rows: [{ total: String(inbox.length), last_at: null }] };
      }
      return { rows: [] };
    },
    release() {},
  };

  return {
    pool: {
      async connect() {
        return client;
      },
      async query(sql, params) {
        return client.query(sql, params);
      },
    },
    certs,
    audits,
  };
}

test('Fase 9: extractX509PemFromPfx extrai PEM com senha correta e rejeita senha errada', () => {
  const pfx = createTempSelfSignedPfx('TesteFrotas360!');
  const pem = extractX509PemFromPfx(pfx, 'TesteFrotas360!');
  assert.ok(pem.toString('utf8').includes('-----BEGIN CERTIFICATE-----'));

  const meta = parseX509CertificateMetadata(pem);
  assert.equal(meta.subjectCnpj, '55360360000196');
  assert.equal(meta.thumbprintSha256.length, 64);

  assert.throws(
    () => extractX509PemFromPfx(pfx, 'SenhaIncorreta999'),
    (err) => err instanceof CertificateComplianceError && err.code === 'INVALID_PASSPHRASE',
  );
});

test('Fase 9: upload/list/revoke RLS+FORCE nao vaza segredos e atualiza readiness SERPRO', async () => {
  const pfx = createTempSelfSignedPfx('CofreFrotas360!');
  const { pool, audits } = createFakeRlsPool();

  const uploaded = await uploadCertificateA1RlsPg(pool, 135, 'usr_hamilton', {
    pfxBase64: pfx.toString('base64'),
    passphrase: 'CofreFrotas360!',
    fileName: 'ecnpj-softham.pfx',
  });

  assert.equal(uploaded.status, 'ACTIVE');
  assert.equal(uploaded.subjectCnpj, '55360360000196');
  assert.equal(uploaded.compliance.operationAllowed, true);
  assert.equal('envelope' in uploaded, false);
  assert.equal('encrypted_pfx_blob' in uploaded, false);
  assert.equal('passphrase' in uploaded, false);

  const list = await listCertificatesA1RlsPg(pool, 135);
  assert.equal(list.length, 1);
  assert.equal('encrypted_pfx_blob' in list[0], false);

  const readiness = await getSerproHomologReadinessPg(pool, 135);
  assert.equal(readiness.activeCertificate?.id, uploaded.id);
  assert.equal(readiness.steps.length, 5);
  assert.equal(readiness.steps[0].ok, true);

  const revoked = await revokeCertificateA1RlsPg(pool, 135, 'usr_hamilton', uploaded.id);
  assert.equal(revoked.status, 'REVOKED');
  assert.ok(audits.some((a) => a.action === 'CERTIFICATE_A1_UPLOADED'));
  assert.ok(audits.some((a) => a.action === 'CERTIFICATE_A1_REVOKED'));
});

test('Fase 9: UI CertificateVaultView e App.tsx estao integrados', () => {
  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/App.tsx'),
    'utf8',
  );
  const viewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/CertificateVaultView.tsx'),
    'utf8',
  );
  assert.ok(appSource.includes("id: 'certificates-serpro'"));
  assert.ok(appSource.includes('<CertificateVaultView'));
  assert.ok(viewSource.includes('Testar Ingestão e-Frotas (<1s)'));
  assert.ok(viewSource.includes('Validar e Selar no Cofre A1'));
});
