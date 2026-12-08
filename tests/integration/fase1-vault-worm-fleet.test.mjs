import test from 'node:test';
import assert from 'node:assert/strict';
import { assertProductionSecurityConfig } from '../../apps/api/src/infra/security.ts';
import {
  CertificateComplianceError,
  evaluateCertificateCompliance,
  getActiveCertificateForLegalEntityPg,
  parseX509CertificateMetadata,
  saveCertificateA1Pg,
  sealCertificateForVault,
  unsealCertificateInMemory,
} from '../../apps/api/src/infra/certificate-vault.ts';
import {
  appendAuditEventPg,
  verifyAuditEventChain,
} from '../../apps/api/src/infra/audit-worm.ts';
import {
  assignDriverToVehiclePg,
  createDriverPg,
  createVehiclePg,
  findSuggestedDriverForVehicleAtPg,
  findVehicleByPlatePg,
  listDriversWithCnhStatusPg,
  upsertLegalEntityPg,
} from '../../apps/api/src/infra/fleet-repository.ts';

// Certificado X.509 PUBLICO autoassinado de teste (sem chave privada — gerado apenas para validar parsing CN/CNPJ/validade)
const PUBLIC_TEST_CERT_PEM = `-----BEGIN CERTIFICATE-----
MIIDnzCCAoegAwIBAgIUTS2mQVMjc3QHjzMKmbzpBH/l8nkwDQYJKoZIhvcNAQEL
BQAwXzE5MDcGA1UEAwwwVFJBTlNQT1JUQURPUkEgTU9ERUxPIEJSQVNJTCBMVERB
OjEyMzQ1Njc4MDAwMTk1MRUwEwYDVQQKDAxTb2Z0SGFtIFRlc3QxCzAJBgNVBAYT
AkJSMB4XDTI2MTIwODIwNTExM1oXDTM2MTIwNTIwNTExM1owXzE5MDcGA1UEAwww
VFJBTlNQT1JUQURPUkEgTU9ERUxPIEJSQVNJTCBMVERBOjEyMzQ1Njc4MDAwMTk1
MRUwEwYDVQQKDAxTb2Z0SGFtIFRlc3QxCzAJBgNVBAYTAkJSMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtcMrbSuMNsXGRcizlOeidCWYcYPSjMe9Exde
/WG4nfB6LePY5HQLg8tueirasb10O05yJu40GMZi1lSEglVZUkaDIxXmoE85LiN7
UKv6hPfT/aNGBoiOvgzQOQHaUdwgFKluzzS2wvYBtoYz/xnYi0BwQgmkdKx30jfc
a1qRt6sJlHZNAHQsq8Jrv1LBmjhx+JPZhUXgu+4o6TcGh9cO8cln8R8oep4lC5c7
vB5Ial8cVXKAWCMRCgGEY43MsMMtwwSWBEuS5/6x4rjuWHXVzHJT7PpHd3Tf+pyU
/DIDSG6QPYoghbY1VpmnrblW96x9b5lg8fpoVWFUQiuM2kUEQQIDAQABo1MwUTAd
BgNVHQ4EFgQU/m1K2s7xCGEsEEMe4cVentQuXHIwHwYDVR0jBBgwFoAU/m1K2s7x
CGEsEEMe4cVentQuXHIwDwYDVR0TAQH/BAUwAwEB/zANBgkqhkiG9w0BAQsFAAOC
AQEAXY5RA4g/b8SJciQJqV0MJFwCqp7E/MsPvBGmC0VDXJI9gvGK9wgmPFPFBeTs
0wGHEtozqrxtcEVccjL52NhtqKG25Q0/eC8o19WDlBQvjRVF6eUHCDQYhY+cliLb
HgMHMbFFWKpxdDvk1Ua8Asf0zTLrIKBpswfswJzDXbMsV40C4xV9GnKwmbgkd0Xh
J5RLSvc7o3AOBy3Ly7Fi7+AoDnwjXkxvmkkd6Ie06xo4Ya8ZQUykwKFs39qLTd4d
+FfH7Yibux7Fmd/MDz9YXG2xiu3bLgE1vKN0yi9RVCKCTYe6/1FvUKXnpehtF+Mn
Ik8PT0LkPaokGlsoeCoCavgRTA==
-----END CERTIFICATE-----`;

/**
 * Pool concorrente em memoria que implementa:
 * - isolamento schema-per-tenant via SET LOCAL search_path;
 * - pg_advisory_xact_lock serializando escritas WORM no mesmo tenant;
 * - tabelas da Fase 1: certificates_a1, audit_events, legal_entities, vehicles, drivers, vehicle_driver_assignments.
 */
function createFase1ConcurrentPool(maxConnections = 4) {
  const dbBySchema = new Map();
  const advisoryLocks = new Map(); // lockKey -> { held: boolean, queue: Array<() => void> }

  function getSchemaDb(schema) {
    if (!dbBySchema.has(schema)) {
      dbBySchema.set(schema, {
        certificates_a1: [],
        audit_events: [],
        legal_entities: [],
        vehicles: [],
        drivers: [],
        vehicle_driver_assignments: [],
        auditSeq: 0,
      });
    }
    return dbBySchema.get(schema);
  }

  function acquireAdvisoryLock(lockKey) {
    if (!advisoryLocks.has(lockKey)) {
      advisoryLocks.set(lockKey, { held: false, queue: [] });
    }
    const lock = advisoryLocks.get(lockKey);
    if (!lock.held) {
      lock.held = true;
      return Promise.resolve();
    }
    return new Promise((resolve) => lock.queue.push(resolve));
  }

  function releaseAdvisoryLocks(keys) {
    for (const key of keys) {
      const lock = advisoryLocks.get(key);
      if (!lock) continue;
      if (lock.queue.length > 0) {
        const next = lock.queue.shift();
        next();
      } else {
        lock.held = false;
      }
    }
  }

  const connections = Array.from({ length: maxConnections }, (_, i) => ({
    id: i + 1,
    busy: false,
    inTx: false,
    searchPath: 'public',
    heldLocks: [],
  }));
  const waiters = [];

  function acquireConn() {
    const free = connections.find((c) => !c.busy);
    if (free) {
      free.busy = true;
      return Promise.resolve(free);
    }
    return new Promise((resolve) => waiters.push(resolve));
  }

  function releaseConn(conn) {
    if (waiters.length > 0) {
      waiters.shift()(conn);
    } else {
      conn.busy = false;
    }
  }

  async function exec(conn, sql, params = []) {
    const q = sql.trim();

    if (q === 'BEGIN') {
      conn.inTx = true;
      conn.heldLocks = [];
      return { rows: [], rowCount: 0 };
    }
    if (q === 'COMMIT' || q === 'ROLLBACK') {
      conn.inTx = false;
      conn.searchPath = 'public';
      releaseAdvisoryLocks(conn.heldLocks);
      conn.heldLocks = [];
      return { rows: [], rowCount: 0 };
    }

    const spMatch = /^SET LOCAL search_path TO "([^"]+)", public$/i.exec(q);
    if (spMatch) {
      assert.equal(conn.inTx, true);
      conn.searchPath = spMatch[1];
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT pg_advisory_xact_lock($1)')) {
      const key = Number(params[0]);
      await acquireAdvisoryLock(key);
      conn.heldLocks.push(key);
      return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
    }

    const db = getSchemaDb(conn.searchPath);

    // --- audit_events ---
    if (q.startsWith('SELECT event_hash FROM audit_events ORDER BY id DESC LIMIT 1')) {
      // Latencia proposital para provar que o advisory lock impede race condition
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 6) + 1));
      const last = db.audit_events[db.audit_events.length - 1];
      return { rows: last ? [{ event_hash: last.event_hash }] : [], rowCount: last ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO audit_events')) {
      db.auditSeq += 1;
      const row = {
        id: db.auditSeq,
        actor_user_id: params[0],
        action: params[1],
        entity_type: params[2],
        entity_id: params[3],
        payload_json: params[4],
        occurred_at_ntp: params[5],
        prev_hash: params[6],
        event_hash: params[7],
      };
      db.audit_events.push(row);
      return { rows: [{ id: row.id }], rowCount: 1 };
    }

    // --- certificates_a1 ---
    if (q.startsWith('INSERT INTO certificates_a1')) {
      db.certificates_a1.push({
        id: params[0],
        legal_entity_id: params[1],
        thumbprint_sha256: params[2],
        subject_cnpj: params[3],
        valid_from: params[4],
        valid_to: params[5],
        encrypted_pfx_blob: params[6],
        dek_encrypted: params[7],
        iv_hex: params[8],
        auth_tag_hex: params[9],
        status: params[10],
        created_at: params[11],
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.includes('FROM certificates_a1')) {
      const matching = db.certificates_a1
        .filter((c) => c.legal_entity_id === params[0] && c.status === 'ACTIVE')
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return { rows: matching.slice(0, 1), rowCount: matching.length > 0 ? 1 : 0 };
    }

    // --- legal_entities ---
    if (q.startsWith('INSERT INTO legal_entities')) {
      const existingIdx = db.legal_entities.findIndex((e) => e.cnpj === params[1]);
      const row = {
        id: existingIdx >= 0 ? db.legal_entities[existingIdx].id : params[0],
        cnpj: params[1],
        legal_name: params[2],
        uf: params[3],
        primary_cnae: params[4],
        secondary_cnaes: params[5],
        is_ite_bodybuilder: params[6],
      };
      if (existingIdx >= 0) db.legal_entities[existingIdx] = row;
      else db.legal_entities.push(row);
      return { rows: [row], rowCount: 1 };
    }

    // --- vehicles ---
    if (q.startsWith('INSERT INTO vehicles')) {
      const row = {
        id: params[0],
        legal_entity_id: params[1],
        plate: params[2],
        renavam: params[3],
        uf: params[4],
        model_name: params[5],
        crlv_expires_at: params[6],
        has_active_gravame: params[7],
        status: 'ACTIVE',
      };
      db.vehicles.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (q.includes('FROM vehicles') && q.includes('WHERE plate = $1')) {
      const found = db.vehicles.find((v) => v.plate === params[0]);
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    // --- drivers ---
    if (q.startsWith('INSERT INTO drivers')) {
      const row = {
        id: params[0],
        name: params[1],
        cpf: params[2],
        cnh_number: params[3],
        cnh_category: params[4],
        cnh_expires_at: params[5],
        phone_whatsapp: params[6],
        status: 'ACTIVE',
      };
      db.drivers.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (q.includes('FROM drivers') && q.includes('ORDER BY name ASC')) {
      const rows = [...db.drivers].sort((a, b) => a.name.localeCompare(b.name));
      return { rows, rowCount: rows.length };
    }

    // --- vehicle_driver_assignments ---
    if (q.startsWith('UPDATE vehicle_driver_assignments')) {
      for (const a of db.vehicle_driver_assignments) {
        if (a.vehicle_id === params[0] && a.ended_at === null && a.source === 'LOCAL') {
          a.ended_at = params[1];
        }
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO vehicle_driver_assignments')) {
      const row = {
        id: params[0],
        vehicle_id: params[1],
        driver_id: params[2],
        started_at: params[3],
        ended_at: params[4],
        source: params[5],
      };
      db.vehicle_driver_assignments.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (q.includes('FROM vehicle_driver_assignments a')) {
      const vehicleId = params[0];
      const targetMs = new Date(params[1]).getTime();
      const matches = db.vehicle_driver_assignments
        .filter((a) => {
          if (a.vehicle_id !== vehicleId) return false;
          const startMs = new Date(a.started_at).getTime();
          const endMs = a.ended_at ? new Date(a.ended_at).getTime() : Infinity;
          return startMs <= targetMs && targetMs <= endMs;
        })
        .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());

      const best = matches[0];
      if (!best) return { rows: [], rowCount: 0 };
      const drv = db.drivers.find((d) => d.id === best.driver_id);
      if (!drv) return { rows: [], rowCount: 0 };
      return {
        rows: [
          {
            assignment_id: best.id,
            driver_id: drv.id,
            driver_name: drv.name,
            driver_cpf: drv.cpf,
            phone_whatsapp: drv.phone_whatsapp,
            source: best.source,
          },
        ],
        rowCount: 1,
      };
    }

    throw new Error(`Query nao suportada no pool de teste: ${q}`);
  }

  return {
    getSchemaDb,
    async connect() {
      const conn = await acquireConn();
      return {
        query: (sql, params) => exec(conn, sql, params),
        release: () => releaseConn(conn),
      };
    },
    async query(sql, params) {
      const conn = await acquireConn();
      try {
        return await exec(conn, sql, params);
      } finally {
        releaseConn(conn);
      }
    },
  };
}

test('Fase 1 — Cofre A1 X.509, Fail-Closed, Auditoria WORM Concorrente e Cadastros Base', async (t) => {
  await t.test('T1 (R-06): Boot de producao e fail-closed para JWT_ACCESS_SECRET e VAULT_MASTER_KEY_HEX', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevJwt = process.env.JWT_ACCESS_SECRET;
    const prevVault = process.env.VAULT_MASTER_KEY_HEX;

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_ACCESS_SECRET;
      delete process.env.VAULT_MASTER_KEY_HEX;
      assert.throws(() => assertProductionSecurityConfig(), /JWT_ACCESS_SECRET/);

      process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
      process.env.VAULT_MASTER_KEY_HEX = '0'.repeat(64);
      assert.throws(() => assertProductionSecurityConfig(), /VAULT_MASTER_KEY_HEX/);

      process.env.VAULT_MASTER_KEY_HEX = 'f1e2d3c4b5a697887766554433221100aabbccddeeff00112233445566778899';
      assert.doesNotThrow(() => assertProductionSecurityConfig());
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevJwt === undefined) delete process.env.JWT_ACCESS_SECRET;
      else process.env.JWT_ACCESS_SECRET = prevJwt;
      if (prevVault === undefined) delete process.env.VAULT_MASTER_KEY_HEX;
      else process.env.VAULT_MASTER_KEY_HEX = prevVault;
    }
  });

  await t.test('T2 (R-07): Cofre A1 extrai X.509/CNPJ, cifra AES-256-GCM e bloqueia no segundo exato da expiracao (Art. 30)', () => {
    const meta = parseX509CertificateMetadata(PUBLIC_TEST_CERT_PEM);
    assert.equal(meta.subjectCnpj, '12345678000195');
    assert.match(meta.thumbprintSha256, /^[0-9A-F]{64}$/);

    const validToMs = new Date(meta.validToIso).getTime();
    const rawPfx = Buffer.from('MOCK-PFX-BINARY-FOR-UNIT-TEST');
    const secretPass = 'SenhaUltraSecreta#2026';

    const sealed = sealCertificateForVault({
      legalEntityId: 'le_01',
      certPemOrDer: PUBLIC_TEST_CERT_PEM,
      rawPfxBytes: rawPfx,
      passphrase: secretPass,
      nowMs: validToMs - 90 * 86_400_000,
    });

    // Zero exposicao de texto claro no objeto armazenado
    const serialized = JSON.stringify(sealed);
    assert.equal(serialized.includes(secretPass), false);
    assert.equal(serialized.includes('MOCK-PFX-BINARY-FOR-UNIT-TEST'), false);

    // Faixas de alerta 60/30/15/7/1d e EXPIRED
    assert.equal(evaluateCertificateCompliance(meta.validToIso, validToMs - 55 * 86_400_000).alertTier, '60D');
    assert.equal(evaluateCertificateCompliance(meta.validToIso, validToMs - 25 * 86_400_000).alertTier, '30D');
    assert.equal(evaluateCertificateCompliance(meta.validToIso, validToMs - 10 * 86_400_000).alertTier, '15D');
    assert.equal(evaluateCertificateCompliance(meta.validToIso, validToMs - 5 * 86_400_000).alertTier, '7D');
    assert.equal(evaluateCertificateCompliance(meta.validToIso, validToMs - 12 * 3_600_000).alertTier, '1D');

    // Decifragem valida antes do vencimento
    const unsealed = unsealCertificateInMemory(sealed, validToMs - 1000);
    assert.equal(unsealed.passphrase, secretPass);
    assert.equal(unsealed.pfxBytes.toString('utf8'), 'MOCK-PFX-BINARY-FOR-UNIT-TEST');

    // Bloqueio no SEGUNDO EXATO da expiracao (Art. 30 Res. CONTRAN 1.026/2026)
    assert.throws(
      () => unsealCertificateInMemory(sealed, validToMs),
      (err) => err instanceof CertificateComplianceError && err.code === 'CERTIFICATE_EXPIRED',
    );
    assert.throws(
      () => unsealCertificateInMemory(sealed, validToMs + 1000),
      (err) => err instanceof CertificateComplianceError && err.code === 'CERTIFICATE_EXPIRED',
    );

    // Integridade AES-256-GCM: adulteracao do ciphertext falha
    const tampered = {
      ...sealed,
      envelope: {
        ...sealed.envelope,
        ciphertextHex:
          (sealed.envelope.ciphertextHex[0] === 'a' ? 'b' : 'a') +
          sealed.envelope.ciphertextHex.slice(1),
      },
    };
    assert.throws(
      () => unsealCertificateInMemory(tampered, validToMs - 1000),
      (err) => err instanceof CertificateComplianceError && err.code === 'VAULT_INTEGRITY_ERROR',
    );
  });

  await t.test('T3 (R-12): Auditoria WORM serializada por pg_advisory_xact_lock mantem cadeia SHA-256 integra sob 10 escritas concorrentes', async () => {
    const pool = createFase1ConcurrentPool(4);

    const writes = Array.from({ length: 10 }, (_, idx) =>
      appendAuditEventPg(pool, 'tenant_a', {
        actorUserId: 'usr_admin',
        action: `EVENT_${idx + 1}`,
        entityType: 'vehicle',
        entityId: `veh_${idx + 1}`,
        payload: { seq: idx + 1 },
        occurredAtNtpIso: `2026-12-08T18:00:${String(idx).padStart(2, '0')}.000Z`,
      }),
    );

    const saved = await Promise.all(writes);
    const ordered = [...saved].sort((a, b) => a.id - b.id);

    const verification = verifyAuditEventChain('tenant_a', ordered);
    assert.equal(verification.valid, true);
    assert.equal(verification.count, 10);
    assert.equal(ordered[0].prevHash, 'GENESIS');
  });

  await t.test('T4: Cadastros base (empresa, veiculo, motorista/CNH) + sugestao de condutor por periodo + isolamento entre tenants', async () => {
    const pool = createFase1ConcurrentPool(2);
    const nowMs = new Date('2026-12-08T12:00:00.000Z').getTime();

    const le = await upsertLegalEntityPg(pool, 'tenant_a', {
      cnpj: '12.345.678/0001-95',
      legalName: 'Transportadora Modelo Ltda',
      uf: 'SP',
      primaryCnae: '4930202',
    });
    assert.equal(le.cnpj, '12345678000195');

    const veh = await createVehiclePg(pool, 'tenant_a', {
      legalEntityId: le.id,
      plate: 'abc-1d23',
      renavam: '00123456789',
      uf: 'SP',
      modelName: 'Volvo FH 540',
    });
    assert.equal(veh.plate, 'ABC1D23');

    const d1 = await createDriverPg(pool, 'tenant_a', {
      name: 'Carlos Mendes',
      cpf: '321.654.987-01',
      cnhNumber: '04829173654',
      cnhCategory: 'ae',
      cnhExpiresAtIso: '2026-12-20T00:00:00.000Z', // 12 dias -> VENCENDO_30D
      phoneWhatsapp: '5511988776655',
    });
    const d2 = await createDriverPg(pool, 'tenant_a', {
      name: 'Joao Pereira',
      cpf: '987.654.321-09',
      cnhNumber: '09988776655',
      cnhCategory: 'e',
      cnhExpiresAtIso: '2026-11-01T00:00:00.000Z', // vencida -> VENCIDA
      phoneWhatsapp: '5511977665544',
    });

    const drivers = await listDriversWithCnhStatusPg(pool, 'tenant_a', nowMs);
    assert.equal(drivers.find((d) => d.id === d1.id).cnhStatus, 'VENCENDO_30D');
    assert.equal(drivers.find((d) => d.id === d2.id).cnhStatus, 'VENCIDA');

    // Escala: d1 dirigiu de 01/12 ate 05/12; d2 assumiu em 05/12 em diante
    await assignDriverToVehiclePg(pool, 'tenant_a', {
      vehicleId: veh.id,
      driverId: d1.id,
      startedAtIso: '2026-12-01T08:00:00.000Z',
    });
    await assignDriverToVehiclePg(pool, 'tenant_a', {
      vehicleId: veh.id,
      driverId: d2.id,
      startedAtIso: '2026-12-05T08:00:00.000Z',
    });

    const suggestedOnDec3 = await findSuggestedDriverForVehicleAtPg(
      pool,
      'tenant_a',
      veh.id,
      '2026-12-03T14:30:00.000Z',
    );
    assert.equal(suggestedOnDec3.driver_id, d1.id);

    const suggestedOnDec7 = await findSuggestedDriverForVehicleAtPg(
      pool,
      'tenant_a',
      veh.id,
      '2026-12-07T09:15:00.000Z',
    );
    assert.equal(suggestedOnDec7.driver_id, d2.id);

    // Isolamento: tenant_b nao enxerga veiculo do tenant_a
    const leakCheck = await findVehicleByPlatePg(pool, 'tenant_b', 'ABC1D23');
    assert.equal(leakCheck, null);
  });

  await t.test('T5: Persistencia PG do Cofre A1 salva e recupera certificado ativo isolado por schema', async () => {
    const pool = createFase1ConcurrentPool(2);
    const meta = parseX509CertificateMetadata(PUBLIC_TEST_CERT_PEM);
    const validToMs = new Date(meta.validToIso).getTime();

    const sealed = sealCertificateForVault({
      legalEntityId: 'le_pg_01',
      certPemOrDer: PUBLIC_TEST_CERT_PEM,
      rawPfxBytes: Buffer.from('PG-PFX-BYTES'),
      passphrase: 'PgSecret#2026',
      nowMs: validToMs - 100 * 86_400_000,
    });

    await saveCertificateA1Pg(pool, 'tenant_a', sealed);

    const loadedA = await getActiveCertificateForLegalEntityPg(pool, 'tenant_a', 'le_pg_01');
    assert.ok(loadedA);
    assert.equal(loadedA.thumbprintSha256, sealed.thumbprintSha256);

    const loadedB = await getActiveCertificateForLegalEntityPg(pool, 'tenant_b', 'le_pg_01');
    assert.equal(loadedB, null);
  });
});
