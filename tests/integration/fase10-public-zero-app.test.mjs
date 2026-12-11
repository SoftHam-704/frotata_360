import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  PublicZeroAppError,
  decidePublicNominationPg,
  getPublicNominationPreviewPg,
  parsePublicNominationToken,
} from '../../apps/api/src/infra/public-zero-app-pg.ts';

function createFakePublicPool(rawToken) {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const term = {
    term_id: 'trm_001',
    fine_id: 'fin_999001',
    driver_id: 'drv_001',
    token_hash_sha256: tokenHash,
    decision: 'PENDING',
    expires_at: new Date(Date.now() + 72 * 3600000).toISOString(),
    term_hash_sha256: null,
    signed_at_ntp: null,
    contest_reason: null,
    company_name: 'SoftHam Logistica Ltda',
    driver_name: 'Carlos Eduardo Mendes',
    driver_cpf: '12345674821',
    plate: 'HRN0F12',
    ait_number: 'PRF-2026-8841',
    issuing_agency: 'PRF',
    description: 'Art. 218, I CTB — Excesso de velocidade',
    infraction_date: new Date().toISOString(),
    driver_id_deadline: new Date(Date.now() + 10 * 86400000).toISOString(),
    // T2 (D-52 a): o credito exige multa que admite indicacao e prazo com origem de fonte
    driver_id_deadline_source: 'INFORMADO',
    admite_indicacao: true,
    original_amount_cents: 19523,
    sne_eligible: true,
    sne_eligible_source: 'INFORMADO',
    // T5 (M4): o aceite exige multa em aberto e termo do condutor indicado na multa
    fine_status: 'OPEN',
    nominated_driver_id: 'drv_001',
    term_driver_id: 'drv_001',
  };
  const savings = [];
  const audits = [];

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
        return { rows: [] };
      }
      if (/FROM frotas\.driver_nomination_terms t/i.test(normalized)) {
        return { rows: params[0] === term.token_hash_sha256 ? [term] : [] };
      }
      if (/UPDATE frotas\.driver_nomination_terms SET decision = 'ACCEPTED'/i.test(normalized)) {
        term.decision = 'ACCEPTED';
        term.signed_at_ntp = params[1];
        term.term_hash_sha256 = params[4];
        return { rows: [], rowCount: 1 }; // T5 (I2): o servico confere as linhas afetadas
      }
      if (/UPDATE frotas\.driver_nomination_terms SET decision = 'CONTESTED'/i.test(normalized)) {
        term.decision = 'CONTESTED';
        term.contest_reason = params[1];
        term.signed_at_ntp = params[2];
        return { rows: [], rowCount: 1 }; // T5 (I2): o servico confere as linhas afetadas
      }
      if (/UPDATE frotas\.traffic_fines/i.test(normalized)) {
        return { rows: [], rowCount: 1 }; // T5 (I2)
      }
      if (/INSERT INTO frotas\.audited_savings/i.test(normalized)) {
        savings.push({ fineId: params[2], avoidedCostCents: params[3] });
        return { rows: [] };
      }
      if (/SELECT event_hash FROM frotas\.audit_events/i.test(normalized)) {
        return { rows: audits.length ? [{ event_hash: audits[audits.length - 1].event_hash }] : [] };
      }
      if (/INSERT INTO frotas\.audit_events/i.test(normalized)) {
        audits.push({ action: params[2], event_hash: params[8] });
        return { rows: [] };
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
    term,
    savings,
    audits,
  };
}

test('Fase 11: parsePublicNominationToken valida formato <empresaId>.<secret> e rejeita malformados', () => {
  const parsed = parsePublicNominationToken('135.AbCdEfGhIjKlMnOpQrStUvWx');
  assert.equal(parsed.empresaId, 135);
  assert.equal(parsed.tokenHash.length, 64);

  assert.throws(
    () => parsePublicNominationToken('invalid-token'),
    (err) => err instanceof PublicZeroAppError && err.code === 'INVALID_TOKEN',
  );
});

test('Fase 11: Fluxo publico Zero-App valida CPF 4 digitos, grava WORM + ROI honesto e bloqueia reenvio', async () => {
  const rawToken = '135.AbCdEfGhIjKlMnOpQrStUvWxYz123456';
  const { pool, savings, audits } = createFakePublicPool(rawToken);

  const preview = await getPublicNominationPreviewPg(pool, rawToken);
  assert.equal(preview.driverFirstName, 'Carlos');
  assert.equal(preview.plate, 'HRN0F12');
  assert.equal('driver_cpf' in preview, false);

  await assert.rejects(
    () =>
      decidePublicNominationPg(pool, rawToken, {
        decision: 'ACCEPTED',
        cpfLast4: '0000',
        ipAddress: '127.0.0.1',
        userAgent: 'TestAgent',
      }),
    (err) => err instanceof PublicZeroAppError && err.code === 'INVALID_CPF_LAST4',
  );

  const accepted = await decidePublicNominationPg(pool, rawToken, {
    decision: 'ACCEPTED',
    cpfLast4: '4821',
    ipAddress: '127.0.0.1',
    userAgent: 'TestAgent',
  });
  assert.equal(accepted.decision, 'ACCEPTED');
  assert.ok(accepted.termHashSha256 && accepted.termHashSha256.length === 64);
  assert.equal(savings.length, 1);
  assert.equal(savings[0].avoidedCostCents, 19523 * 2);
  assert.ok(audits.some((a) => a.action === 'PUBLIC_DRIVER_NOMINATION_ACCEPTED'));

  await assert.rejects(
    () =>
      decidePublicNominationPg(pool, rawToken, {
        decision: 'ACCEPTED',
        cpfLast4: '4821',
        ipAddress: '127.0.0.1',
        userAgent: 'TestAgent',
      }),
    (err) => err instanceof PublicZeroAppError && err.code === 'ALREADY_DECIDED',
  );
});

test('Fase 11: Contestacao publica exige motivo e grava WORM', async () => {
  const rawToken = '135.ZzYyXxWwVvUuTtSsRrQqPpOoNnMm1234';
  const { pool, audits } = createFakePublicPool(rawToken);

  await assert.rejects(
    () =>
      decidePublicNominationPg(pool, rawToken, {
        decision: 'CONTESTED',
        contestReason: '',
        ipAddress: '127.0.0.1',
        userAgent: 'TestAgent',
      }),
    (err) => err instanceof PublicZeroAppError && err.code === 'CONTEST_REASON_REQUIRED',
  );

  const res = await decidePublicNominationPg(pool, rawToken, {
    decision: 'CONTESTED',
    contestReason: 'Veiculo estava na oficina neste horario',
    ipAddress: '127.0.0.1',
    userAgent: 'TestAgent',
  });
  assert.equal(res.decision, 'CONTESTED');
  assert.ok(audits.some((a) => a.action === 'PUBLIC_DRIVER_NOMINATION_CONTESTED'));
});

test('Fase 11: UI PublicDriverZeroAppView e rota /m/ em App.tsx estao integradas', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'apps/web/src/App.tsx'), 'utf8');
  const viewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/PublicDriverZeroAppView.tsx'),
    'utf8',
  );
  assert.ok(appSource.includes('<PublicDriverZeroAppView'));
  assert.ok(appSource.includes('/^\\/m\\/([^/]+)$/'));
  assert.ok(viewSource.includes('ZERO-APP · SEM LOGIN'));
  assert.ok(viewSource.includes('Confirmar que eu dirigia'));
});
