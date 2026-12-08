import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ingestEfrotasWebhookPg,
  reprocessDeadLetterEventPg,
  WebhookValidationError,
} from '../../apps/api/src/infra/efrotas-inbox.ts';
import { processNextInboxBatchPg } from '../../apps/api/src/infra/efrotas-worker.ts';
import {
  buildSignedEfrotasWebhookRequest,
  loadWiremockMapping,
} from '../../apps/api/src/infra/serpro-wiremock-client.ts';

const WEBHOOK_SECRET = 'efrotas-test-hmac-secret-2026';

/**
 * Pool concorrente em memoria para Fase 2:
 * - suporta schema-per-tenant (SET LOCAL search_path);
 * - suporta efrotas_webhook_inbox (UNIQUE external_event_id + FOR UPDATE SKIP LOCKED);
 * - suporta vehicles, traffic_fines (UNIQUE ait_number) e audit_events (WORM + advisory lock).
 */
function createFase2Pool(maxConnections = 4) {
  const dbBySchema = new Map();
  const advisoryLocks = new Map();

  function getDb(schema) {
    if (!dbBySchema.has(schema)) {
      dbBySchema.set(schema, {
        inboxSeq: 0,
        auditSeq: 0,
        efrotas_webhook_inbox: [],
        vehicles: [
          {
            id: 'veh_rjt4e82',
            plate: 'RJT4E82',
            crlv_expires_at: '2026-12-31T23:59:59.000Z',
            has_active_gravame: false,
          },
        ],
        traffic_fines: [],
        audit_events: [],
      });
    }
    return dbBySchema.get(schema);
  }

  function acquireLock(key) {
    if (!advisoryLocks.has(key)) advisoryLocks.set(key, { held: false, queue: [] });
    const lock = advisoryLocks.get(key);
    if (!lock.held) {
      lock.held = true;
      return Promise.resolve();
    }
    return new Promise((r) => lock.queue.push(r));
  }

  function releaseLocks(keys) {
    for (const key of keys) {
      const lock = advisoryLocks.get(key);
      if (!lock) continue;
      if (lock.queue.length > 0) lock.queue.shift()();
      else lock.held = false;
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
    return new Promise((r) => waiters.push(r));
  }

  function releaseConn(conn) {
    if (waiters.length > 0) waiters.shift()(conn);
    else conn.busy = false;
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
      releaseLocks(conn.heldLocks);
      conn.heldLocks = [];
      return { rows: [], rowCount: 0 };
    }

    const spMatch = /^SET LOCAL search_path TO "([^"]+)", public$/i.exec(q);
    if (spMatch) {
      conn.searchPath = spMatch[1];
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT pg_advisory_xact_lock($1)')) {
      const key = Number(params[0]);
      await acquireLock(key);
      conn.heldLocks.push(key);
      return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
    }

    const db = getDb(conn.searchPath);

    // --- efrotas_webhook_inbox ---
    if (q.startsWith('INSERT INTO efrotas_webhook_inbox')) {
      const exists = db.efrotas_webhook_inbox.some((r) => r.external_event_id === params[0]);
      if (exists) {
        return { rows: [], rowCount: 0 };
      }
      db.inboxSeq += 1;
      const row = {
        id: db.inboxSeq,
        external_event_id: params[0],
        event_type: params[1],
        payload_json: params[2],
        signature_valid: true,
        status: 'RECEIVED',
        attempts: 0,
        next_retry_at: new Date(0).toISOString(),
        last_error: null,
        processed_at: null,
      };
      db.efrotas_webhook_inbox.push(row);
      return { rows: [{ id: row.id }], rowCount: 1 };
    }

    if (q.includes('FROM efrotas_webhook_inbox') && q.includes('FOR UPDATE SKIP LOCKED')) {
      const nowMs = new Date(params[0]).getTime();
      const limit = Number(params[1]);
      const eligible = db.efrotas_webhook_inbox
        .filter((r) => r.status === 'RECEIVED' && new Date(r.next_retry_at).getTime() <= nowMs)
        .sort((a, b) => a.id - b.id)
        .slice(0, limit);
      return { rows: eligible.map((r) => ({ ...r })), rowCount: eligible.length };
    }

    if (q.startsWith("UPDATE efrotas_webhook_inbox SET status = 'PROCESSING'")) {
      const row = db.efrotas_webhook_inbox.find((r) => r.id === params[0]);
      if (row) row.status = 'PROCESSING';
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    if (q.startsWith('UPDATE efrotas_webhook_inbox') && q.includes("SET status = 'PROCESSED'")) {
      const row = db.efrotas_webhook_inbox.find((r) => r.id === params[0]);
      if (row) {
        row.status = 'PROCESSED';
        row.processed_at = params[1];
        row.last_error = null;
      }
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    if (q.startsWith('UPDATE efrotas_webhook_inbox') && q.includes("SET status = 'DEAD_LETTER'")) {
      const row = db.efrotas_webhook_inbox.find((r) => r.id === params[0]);
      if (row) {
        row.status = 'DEAD_LETTER';
        row.attempts = params[1];
        row.last_error = params[2];
      }
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    if (q.startsWith('UPDATE efrotas_webhook_inbox') && q.includes('attempts = 0')) {
      const row = db.efrotas_webhook_inbox.find((r) => r.id === params[0] && r.status === 'DEAD_LETTER');
      if (!row) return { rows: [], rowCount: 0 };
      row.status = 'RECEIVED';
      row.attempts = 0;
      row.next_retry_at = new Date(0).toISOString();
      row.last_error = null;
      return { rows: [{ id: row.id }], rowCount: 1 };
    }

    if (q.startsWith('UPDATE efrotas_webhook_inbox') && q.includes("SET status = 'RECEIVED'")) {
      const row = db.efrotas_webhook_inbox.find((r) => r.id === params[0]);
      if (row) {
        row.status = 'RECEIVED';
        row.attempts = params[1];
        row.next_retry_at = params[2];
        row.last_error = params[3];
      }
      return { rows: [], rowCount: row ? 1 : 0 };
    }

    // --- vehicles ---
    if (q.startsWith('SELECT id FROM vehicles WHERE plate = $1')) {
      const v = db.vehicles.find((item) => item.plate === params[0]);
      return { rows: v ? [{ id: v.id }] : [], rowCount: v ? 1 : 0 };
    }
    if (q.startsWith('UPDATE vehicles') && q.includes('crlv_expires_at = $2')) {
      const v = db.vehicles.find((item) => item.plate === params[0]);
      if (v) v.crlv_expires_at = params[1];
      return { rows: [], rowCount: v ? 1 : 0 };
    }
    if (q.startsWith('UPDATE vehicles') && q.includes('has_active_gravame = $2')) {
      const v = db.vehicles.find((item) => item.plate === params[0]);
      if (v) v.has_active_gravame = params[1];
      return { rows: [], rowCount: v ? 1 : 0 };
    }

    // --- traffic_fines ---
    if (q.startsWith('INSERT INTO traffic_fines')) {
      const exists = db.traffic_fines.some((f) => f.ait_number === params[3]);
      if (exists) return { rows: [], rowCount: 0 };
      db.traffic_fines.push({
        id: params[0],
        vehicle_id: params[1],
        plate: params[2],
        ait_number: params[3],
        issuing_agency: params[4],
        infraction_code: params[5],
        description: params[6],
        infraction_date: params[7],
        sne_deadline: params[8],
        driver_id_deadline: params[9],
        original_amount_cents: params[10],
        sne_eligible: params[11],
        status: params[12],
        external_event_id: params[13],
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE traffic_fines') && q.includes('sne_eligible = $2')) {
      const f = db.traffic_fines.find((item) => item.ait_number === params[0]);
      if (f) {
        f.sne_eligible = params[1];
        if (params[2]) f.sne_deadline = params[2];
      }
      return { rows: [], rowCount: f ? 1 : 0 };
    }

    // --- audit_events ---
    if (q.startsWith('SELECT event_hash FROM audit_events ORDER BY id DESC LIMIT 1')) {
      const last = db.audit_events[db.audit_events.length - 1];
      return { rows: last ? [{ event_hash: last.event_hash }] : [], rowCount: last ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO audit_events')) {
      db.auditSeq += 1;
      db.audit_events.push({
        id: db.auditSeq,
        action: params[1],
        prev_hash: params[6],
        event_hash: params[7],
      });
      return { rows: [{ id: db.auditSeq }], rowCount: 1 };
    }

    throw new Error(`Query nao suportada no pool Fase 2: ${q}`);
  }

  return {
    getDb,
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

test('Fase 2 — Ingestao SERPRO e-Frotas (<1s), Worker SKIP LOCKED, DLQ e WireMock', async (t) => {
  await t.test('T1 (Hostil): Rejeita assinatura HMAC invalida e payload malformado sem poluir a inbox', async () => {
    const pool = createFase2Pool(2);
    const sample = loadWiremockMapping('efrotas-nova-infracao-renainf.json').response.jsonBody;
    const { rawBody } = buildSignedEfrotasWebhookRequest(sample, WEBHOOK_SECRET);

    await assert.rejects(
      () =>
        ingestEfrotasWebhookPg(pool, 'tenant_a', {
          rawBody,
          signatureHeader: 'sha256=assinatura_falsa',
          webhookSecret: WEBHOOK_SECRET,
        }),
      (err) => err instanceof WebhookValidationError && err.code === 'INVALID_SIGNATURE',
    );

    const badJson = '{invalido';
    const { signatureHeader: badJsonSig } = buildSignedEfrotasWebhookRequest(
      { eventId: 'x', eventType: 'NOVA_INFRACAO_RENAINF', occurredAtIso: '', cnpjProprietario: '', placa: 'AAA1A11', renavam: '', payload: {} },
      WEBHOOK_SECRET,
    );
    // Assina o proprio JSON invalido para testar especificamente MALFORMED_PAYLOAD
    const crypto = await import('node:crypto');
    const validSigForBadJson = `sha256=${crypto.createHmac('sha256', WEBHOOK_SECRET).update(badJson).digest('hex')}`;
    assert.ok(badJsonSig);

    await assert.rejects(
      () =>
        ingestEfrotasWebhookPg(pool, 'tenant_a', {
          rawBody: badJson,
          signatureHeader: validSigForBadJson,
          webhookSecret: WEBHOOK_SECRET,
        }),
      (err) => err instanceof WebhookValidationError && err.code === 'MALFORMED_PAYLOAD',
    );

    assert.equal(pool.getDb('tenant_a').efrotas_webhook_inbox.length, 0);
  });

  await t.test('T2 (Hostil): Idempotencia exata absorve evento duplicado 3x e cria exatamente 1 multa', async () => {
    const pool = createFase2Pool(2);
    const sample = loadWiremockMapping('efrotas-nova-infracao-renainf.json').response.jsonBody;
    const req = buildSignedEfrotasWebhookRequest(sample, WEBHOOK_SECRET);

    const r1 = await ingestEfrotasWebhookPg(pool, 'tenant_a', { ...req, webhookSecret: WEBHOOK_SECRET });
    const r2 = await ingestEfrotasWebhookPg(pool, 'tenant_a', { ...req, webhookSecret: WEBHOOK_SECRET });
    const r3 = await ingestEfrotasWebhookPg(pool, 'tenant_a', { ...req, webhookSecret: WEBHOOK_SECRET });

    assert.equal(r1.duplicate, false);
    assert.equal(r2.duplicate, true);
    assert.equal(r3.duplicate, true);
    assert.equal(pool.getDb('tenant_a').efrotas_webhook_inbox.length, 1);

    const batch = await processNextInboxBatchPg(pool, 'tenant_a');
    assert.equal(batch.processed, 1);
    assert.equal(pool.getDb('tenant_a').traffic_fines.length, 1);
    assert.equal(pool.getDb('tenant_a').traffic_fines[0].status, 'OPEN');
    assert.equal(pool.getDb('tenant_a').traffic_fines[0].vehicle_id, 'veh_rjt4e82');
  });

  await t.test('T3 (Hostil): Placa desconhecida nao trava o worker e salva multa como UNMATCHED_PLATE', async () => {
    const pool = createFase2Pool(2);
    const envelope = {
      eventId: 'evt_unmatched_001',
      eventType: 'NOVA_INFRACAO_RENAINF',
      occurredAtIso: '2026-12-08T16:00:00.000Z',
      cnpjProprietario: '12345678000195',
      placa: 'ZZZ9Z99',
      renavam: '99999999999',
      payload: {
        numeroAit: 'DER-SP-2026-999999',
        orgaoAutuador: 'DER-SP',
        valorOriginalCentavos: 29347,
        elegivelDescontoSne40: true,
      },
    };
    const req = buildSignedEfrotasWebhookRequest(envelope, WEBHOOK_SECRET);
    await ingestEfrotasWebhookPg(pool, 'tenant_a', { ...req, webhookSecret: WEBHOOK_SECRET });

    const batch = await processNextInboxBatchPg(pool, 'tenant_a');
    assert.equal(batch.processed, 1);
    assert.equal(batch.unmatchedPlate, 1);
    assert.equal(pool.getDb('tenant_a').traffic_fines[0].status, 'UNMATCHED_PLATE');
    assert.equal(pool.getDb('tenant_a').traffic_fines[0].vehicle_id, null);
  });

  await t.test('T4 (Hostil): Erro em 1 item nao aborta o lote; vai para DEAD_LETTER apos maxAttempts e permite reprocessamento', async () => {
    const pool = createFase2Pool(2);

    // Item 1: quebrado (falta numeroAit)
    const brokenReq = buildSignedEfrotasWebhookRequest(
      {
        eventId: 'evt_broken_001',
        eventType: 'NOVA_INFRACAO_RENAINF',
        occurredAtIso: '2026-12-08T16:00:00.000Z',
        cnpjProprietario: '12345678000195',
        placa: 'RJT4E82',
        renavam: '00123456789',
        payload: { descricaoInfracao: 'Sem AIT' },
      },
      WEBHOOK_SECRET,
    );
    // Item 2: valido
    const validSample = loadWiremockMapping('efrotas-nova-infracao-renainf.json').response.jsonBody;
    const validReq = buildSignedEfrotasWebhookRequest(validSample, WEBHOOK_SECRET);

    const brokenIngest = await ingestEfrotasWebhookPg(pool, 'tenant_a', { ...brokenReq, webhookSecret: WEBHOOK_SECRET });
    await ingestEfrotasWebhookPg(pool, 'tenant_a', { ...validReq, webhookSecret: WEBHOOK_SECRET });

    // 1a rodada: valido processa, quebrado retenta
    const b1 = await processNextInboxBatchPg(pool, 'tenant_a', { maxAttempts: 3, nowMs: 1_796_760_000_000 });
    assert.equal(b1.processed, 1);
    assert.equal(b1.retried, 1);
    assert.equal(b1.deadLettered, 0);

    // 2a rodada (apos backoff)
    const b2 = await processNextInboxBatchPg(pool, 'tenant_a', { maxAttempts: 3, nowMs: 1_796_760_060_000 });
    assert.equal(b2.retried, 1);

    // 3a rodada -> DEAD_LETTER
    const b3 = await processNextInboxBatchPg(pool, 'tenant_a', { maxAttempts: 3, nowMs: 1_796_760_120_000 });
    assert.equal(b3.deadLettered, 1);

    const deadRow = pool.getDb('tenant_a').efrotas_webhook_inbox.find((r) => r.id === brokenIngest.inboxId);
    assert.equal(deadRow.status, 'DEAD_LETTER');
    assert.ok(deadRow.payload_json);

    // Reprocessamento manual recoloca em RECEIVED
    const requeued = await reprocessDeadLetterEventPg(pool, 'tenant_a', brokenIngest.inboxId);
    assert.equal(requeued, true);
    assert.equal(deadRow.status, 'RECEIVED');
    assert.equal(deadRow.attempts, 0);
  });

  await t.test('T5: Processa ATUALIZACAO_SNE, ATUALIZACAO_CRLV_E e ATUALIZACAO_GRAVAME no schema do tenant', async () => {
    const pool = createFase2Pool(2);
    const fineSample = loadWiremockMapping('efrotas-nova-infracao-renainf.json').response.jsonBody;
    const crlvSample = loadWiremockMapping('efrotas-atualizacao-crlv-e.json').response.jsonBody;

    await ingestEfrotasWebhookPg(pool, 'tenant_a', {
      ...buildSignedEfrotasWebhookRequest(fineSample, WEBHOOK_SECRET),
      webhookSecret: WEBHOOK_SECRET,
    });
    await ingestEfrotasWebhookPg(pool, 'tenant_a', {
      ...buildSignedEfrotasWebhookRequest(crlvSample, WEBHOOK_SECRET),
      webhookSecret: WEBHOOK_SECRET,
    });
    await ingestEfrotasWebhookPg(pool, 'tenant_a', {
      ...buildSignedEfrotasWebhookRequest(
        {
          eventId: 'evt_gravame_001',
          eventType: 'ATUALIZACAO_GRAVAME',
          occurredAtIso: '2026-12-08T16:10:00.000Z',
          cnpjProprietario: '12345678000195',
          placa: 'RJT4E82',
          renavam: '00123456789',
          payload: { possuiGravameAtivo: true },
        },
        WEBHOOK_SECRET,
      ),
      webhookSecret: WEBHOOK_SECRET,
    });

    const batch = await processNextInboxBatchPg(pool, 'tenant_a');
    assert.equal(batch.processed, 3);
    const veh = pool.getDb('tenant_a').vehicles[0];
    assert.equal(veh.crlv_expires_at, '2027-12-31T23:59:59.000Z');
    assert.equal(veh.has_active_gravame, true);
  });

  await t.test('T6 (Benchmark SLA < 1s): Rajada de 50 webhooks simultaneos mantem p99 < 200ms e processa 50/50 sem perda', async () => {
    const pool = createFase2Pool(4);
    const requests = Array.from({ length: 50 }, (_, i) =>
      buildSignedEfrotasWebhookRequest(
        {
          eventId: `evt_burst_${i + 1}`,
          eventType: 'NOVA_INFRACAO_RENAINF',
          occurredAtIso: '2026-12-08T17:00:00.000Z',
          cnpjProprietario: '12345678000195',
          placa: 'RJT4E82',
          renavam: '00123456789',
          payload: {
            numeroAit: `PRF-BURST-2026-${String(i + 1).padStart(4, '0')}`,
            orgaoAutuador: 'PRF',
            valorOriginalCentavos: 19523,
            elegivelDescontoSne40: true,
          },
        },
        WEBHOOK_SECRET,
      ),
    );

    const results = await Promise.all(
      requests.map((req) =>
        ingestEfrotasWebhookPg(pool, 'tenant_a', { ...req, webhookSecret: WEBHOOK_SECRET }),
      ),
    );

    const sortedDurations = results.map((r) => r.durationMs).sort((a, b) => a - b);
    const p99 = sortedDurations[Math.floor(sortedDurations.length * 0.99) - 1] ?? sortedDurations[sortedDurations.length - 1];
    assert.ok(p99 < 200, `Esperado p99 < 200ms, obtido ${p99}ms`);

    let totalProcessed = 0;
    for (let round = 0; round < 5; round += 1) {
      const b = await processNextInboxBatchPg(pool, 'tenant_a', { batchSize: 20 });
      totalProcessed += b.processed;
      if (b.claimed === 0) break;
    }

    assert.equal(totalProcessed, 50);
    assert.equal(pool.getDb('tenant_a').traffic_fines.length, 50);
  });

  await t.test('T7 (WireMock): Mappings oficiais SERPRO em infra/docker/wiremock/mappings sao validos', () => {
    const m1 = loadWiremockMapping('efrotas-nova-infracao-renainf.json');
    const m2 = loadWiremockMapping('efrotas-atualizacao-crlv-e.json');
    const m3 = loadWiremockMapping('efrotas-consulta-veiculo-sp.json');

    assert.equal(m1.response.status, 200);
    assert.equal(m1.response.jsonBody.eventType, 'NOVA_INFRACAO_RENAINF');
    assert.equal(m2.response.jsonBody.eventType, 'ATUALIZACAO_CRLV_E');
    assert.equal(m3.response.jsonBody.placa, 'RJT4E82');
  });
});
