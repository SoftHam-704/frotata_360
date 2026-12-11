import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dispatchDriverAlertWithFallbackPg,
  MockNotificationAdapter,
} from '../../apps/api/src/infra/notification-port.ts';
import { resolveSuggestedDriverForFinePg } from '../../apps/api/src/infra/fleet-edges.ts';

function createFase3Pool(maxConnections = 4) {
  const dbBySchema = new Map();
  const rowLocks = new Map(); // tokenHash -> { held, queue }
  const advisoryLocks = new Map();

  function getDb(schema) {
    if (!dbBySchema.has(schema)) {
      dbBySchema.set(schema, {
        auditSeq: 0,
        drivers: [
          {
            id: 'drv_01',
            name: 'Carlos Eduardo Mendes',
            cpf: '32165498701',
            phone_whatsapp: '5511988776655',
          },
          {
            id: 'drv_02',
            name: 'Rafael Augusto Silveira',
            cpf: '98765432109',
            phone_whatsapp: '5511977665544',
          },
        ],
        vehicle_driver_assignments: [
          {
            id: 'asg_01',
            vehicle_id: 'veh_01',
            driver_id: 'drv_01',
            started_at: '2026-12-01T00:00:00.000Z',
            ended_at: null,
            source: 'LOCAL',
          },
        ],
        traffic_fines: [
          {
            id: 'fin_01',
            vehicle_id: 'veh_01',
            plate: 'RJT4E82',
            ait_number: 'PRF-2026-8841209',
            issuing_agency: 'PRF',
            description: 'Excesso de velocidade ate 20%',
            infraction_date: '2026-12-08T14:22:00.000Z',
            sne_deadline: '2026-12-12T23:59:59.000Z',
            driver_id_deadline: '2026-12-15T23:59:59.000Z',
            original_amount_cents: 19523,
            sne_eligible: true,
            driver_id_pending: true,
            nominated_driver_id: null,
            status: 'OPEN',
          },
          {
            id: 'fin_02',
            vehicle_id: 'veh_02',
            plate: 'FQA9C15',
            ait_number: 'DER-SP-2026-441092',
            issuing_agency: 'DER-SP',
            description: 'Ultrapassagem pela contramao',
            infraction_date: '2026-12-07T06:48:00.000Z',
            sne_deadline: '2026-12-25T23:59:59.000Z',
            driver_id_deadline: '2026-12-20T23:59:59.000Z',
            original_amount_cents: 146735,
            sne_eligible: true,
            driver_id_pending: false,
            nominated_driver_id: 'drv_02',
            status: 'DRIVER_NOMINATED',
          },
        ],
        driver_nomination_terms: [],
        audited_savings: [],
        audit_events: [],
      });
    }
    return dbBySchema.get(schema);
  }

  function acquireLockMap(map, key) {
    if (!map.has(key)) map.set(key, { held: false, queue: [] });
    const lock = map.get(key);
    if (!lock.held) {
      lock.held = true;
      return Promise.resolve();
    }
    return new Promise((r) => lock.queue.push(r));
  }

  function releaseLockMap(map, keys) {
    for (const key of keys) {
      const lock = map.get(key);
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
    heldAdvisoryLocks: [],
    heldRowLocks: [],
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
      conn.heldAdvisoryLocks = [];
      conn.heldRowLocks = [];
      return { rows: [], rowCount: 0 };
    }
    if (q === 'COMMIT' || q === 'ROLLBACK') {
      conn.inTx = false;
      conn.searchPath = 'public';
      releaseLockMap(advisoryLocks, conn.heldAdvisoryLocks);
      releaseLockMap(rowLocks, conn.heldRowLocks);
      conn.heldAdvisoryLocks = [];
      conn.heldRowLocks = [];
      return { rows: [], rowCount: 0 };
    }

    const spMatch = /^SET LOCAL search_path TO "([^"]+)", public$/i.exec(q);
    if (spMatch) {
      conn.searchPath = spMatch[1];
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('SELECT pg_advisory_xact_lock($1)')) {
      const key = Number(params[0]);
      await acquireLockMap(advisoryLocks, key);
      conn.heldAdvisoryLocks.push(key);
      return { rows: [{ pg_advisory_xact_lock: '' }], rowCount: 1 };
    }

    const db = getDb(conn.searchPath);

    // --- driver_nomination_terms ---
    if (q.startsWith('INSERT INTO driver_nomination_terms')) {
      db.driver_nomination_terms.push({
        id: params[0],
        fine_id: params[1],
        driver_id: params[2],
        token_hash_sha256: params[3],
        decision: 'PENDING',
        contest_reason: null,
        cpf_last4_verified: false,
        signed_at_ntp: null,
        ip_address: null,
        user_agent: null,
        term_hash_sha256: null,
        expires_at: params[4],
      });
      return { rows: [], rowCount: 1 };
    }

    if (q.includes('FROM driver_nomination_terms t') && q.includes('FOR UPDATE')) {
      const tokenHash = String(params[0]);
      await acquireLockMap(rowLocks, tokenHash);
      conn.heldRowLocks.push(tokenHash);
      await new Promise((r) => setTimeout(r, 3));
      const term = db.driver_nomination_terms.find((t) => t.token_hash_sha256 === tokenHash);
      if (!term) return { rows: [], rowCount: 0 };
      const drv = db.drivers.find((d) => d.id === term.driver_id);
      const fine = db.traffic_fines.find((f) => f.id === term.fine_id);
      return {
        rows: [
          {
            term_id: term.id,
            fine_id: term.fine_id,
            driver_id: term.driver_id,
            decision: term.decision,
            expires_at: term.expires_at,
            driver_cpf: drv.cpf,
            original_amount_cents: fine.original_amount_cents,
          },
        ],
        rowCount: 1,
      };
    }

    if (q.includes('FROM driver_nomination_terms t') && q.includes('LIMIT 1')) {
      const term = db.driver_nomination_terms.find((t) => t.token_hash_sha256 === params[0]);
      if (!term) return { rows: [], rowCount: 0 };
      const drv = db.drivers.find((d) => d.id === term.driver_id);
      const fine = db.traffic_fines.find((f) => f.id === term.fine_id);
      return {
        rows: [
          {
            term_id: term.id,
            decision: term.decision,
            expires_at: term.expires_at,
            driver_name: drv.name,
            plate: fine.plate,
            ait_number: fine.ait_number,
            issuing_agency: fine.issuing_agency,
            description: fine.description,
            infraction_date: fine.infraction_date,
            driver_id_deadline: fine.driver_id_deadline,
            original_amount_cents: fine.original_amount_cents,
            sne_eligible: fine.sne_eligible,
          },
        ],
        rowCount: 1,
      };
    }

    if (q.startsWith('UPDATE driver_nomination_terms') && q.includes("decision = 'CONTESTED'")) {
      const term = db.driver_nomination_terms.find((t) => t.id === params[0]);
      if (term) {
        term.decision = 'CONTESTED';
        term.contest_reason = params[1];
        term.cpf_last4_verified = true;
        term.signed_at_ntp = params[2];
        term.ip_address = params[3];
        term.user_agent = params[4];
      }
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('UPDATE driver_nomination_terms') && q.includes("decision = 'ACCEPTED'")) {
      const term = db.driver_nomination_terms.find((t) => t.id === params[0]);
      if (term) {
        term.decision = 'ACCEPTED';
        term.cpf_last4_verified = true;
        term.signed_at_ntp = params[1];
        term.ip_address = params[2];
        term.user_agent = params[3];
        term.term_hash_sha256 = params[4];
      }
      return { rows: [], rowCount: 1 };
    }

    // --- traffic_fines ---
    if (q.startsWith('UPDATE traffic_fines') && q.includes("status = 'DRIVER_CONTESTED'")) {
      const fine = db.traffic_fines.find((f) => f.id === params[0]);
      if (fine) fine.status = 'DRIVER_CONTESTED';
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('UPDATE traffic_fines') && q.includes("status = 'DRIVER_NOMINATED'")) {
      const fine = db.traffic_fines.find((f) => f.id === params[0]);
      if (fine) {
        fine.status = 'DRIVER_NOMINATED';
        fine.driver_id_pending = false;
        fine.nominated_driver_id = params[1];
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.includes('FROM traffic_fines f') && q.includes('LEFT JOIN drivers d')) {
      const rows = db.traffic_fines.map((f) => {
        const drv = db.drivers.find((d) => d.id === f.nominated_driver_id);
        return {
          ...f,
          nominated_driver_name: drv?.name ?? null,
        };
      });
      return { rows, rowCount: rows.length };
    }

    // --- audited_savings ---
    if (q.startsWith('INSERT INTO audited_savings')) {
      const dup = db.audited_savings.some(
        (s) => s.fine_id === params[1] && s.event_type === 'NIC_AVOIDED_BY_NOMINATION',
      );
      if (dup) return { rows: [], rowCount: 0 };
      const row = {
        id: params[0],
        fine_id: params[1],
        event_type: 'NIC_AVOIDED_BY_NOMINATION',
        avoided_cost_cents: params[2],
        occurred_at: params[3],
      };
      db.audited_savings.push(row);
      return { rows: [{ id: row.id }], rowCount: 1 };
    }
    if (q === 'SELECT event_type, avoided_cost_cents FROM audited_savings') {
      return { rows: [...db.audited_savings], rowCount: db.audited_savings.length };
    }

    // --- vehicle_driver_assignments ---
    if (q.includes('FROM vehicle_driver_assignments a')) {
      const targetMs = new Date(params[1]).getTime();
      const match = db.vehicle_driver_assignments.find((a) => {
        if (a.vehicle_id !== params[0]) return false;
        const s = new Date(a.started_at).getTime();
        const e = a.ended_at ? new Date(a.ended_at).getTime() : Infinity;
        return s <= targetMs && targetMs <= e;
      });
      if (!match) return { rows: [], rowCount: 0 };
      const drv = db.drivers.find((d) => d.id === match.driver_id);
      return {
        rows: [
          {
            assignment_id: match.id,
            driver_id: drv.id,
            driver_name: drv.name,
            driver_cpf: drv.cpf,
            phone_whatsapp: drv.phone_whatsapp,
            source: match.source,
          },
        ],
        rowCount: 1,
      };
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

    throw new Error(`Query nao suportada no pool Fase 3: ${q}`);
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

test('Fase 3 — Diferenciais Competitivos (Zero-App NIC, Arestas SoftHam, Fallback WhatsApp e Extrato Forense)', async (t) => {
  // T5 war game v5 (B1): os subtestes T1/T2/T3 (Zero-App NIC por tenant_schema) e T6 (Extrato Forense legado) exerciam
  // os modulos Zero-App NIC por tenant_schema e Extrato Forense legado, que nenhuma rota usava (caminho morto, sem as regras
  // D-52: gravavam economia sem admite_indicacao/prazo de fonte/audit_status). Os modulos foram removidos; o fluxo vivo
  // (link publico, aceite, economia) e coberto por fase10, fase47 e fase51.

  await t.test('T4: Auto-sugestao de condutor prioriza Escala Local -> MeuDFe (MDF-e) -> TyresControl (Viagens)', async () => {
    const pool = createFase3Pool(2);

    const meuDfeEdge = {
      source: 'MEUDFE',
      async findDriverByPlateAndDate({ plate }) {
        if (plate === 'FQA9C15') {
          return {
            driverName: 'Rafael Augusto Silveira',
            driverCpf: '98765432109',
            phoneWhatsapp: '5511977665544',
            evidenceRef: 'mdfe:1654',
          };
        }
        return null;
      },
    };

    const tyresEdge = {
      source: 'TYRESCONTROL',
      async findDriverByPlateAndDate({ plate }) {
        if (plate === 'QXP2H90') {
          return {
            driverName: 'Marcos Vinicius Antunes',
            driverCpf: '11122233344',
            phoneWhatsapp: '5541999887766',
            evidenceRef: 'viagem:curitiba-sp-901',
          };
        }
        return null;
      },
    };

    // 1) Local
    const mLocal = await resolveSuggestedDriverForFinePg(pool, 'tenant_a', {
      vehicleId: 'veh_01',
      plate: 'RJT4E82',
      infractionDateIso: '2026-12-08T14:22:00.000Z',
      meuDfeEdge,
      tyresControlEdge: tyresEdge,
    });
    assert.equal(mLocal.source, 'LOCAL');
    assert.equal(mLocal.sourceBadge, 'Escala Local');

    // 2) MeuDFe MDF-e
    const mMdfe = await resolveSuggestedDriverForFinePg(pool, 'tenant_a', {
      vehicleId: null,
      plate: 'FQA9C15',
      infractionDateIso: '2026-12-07T06:48:00.000Z',
      meuDfeEdge,
      tyresControlEdge: tyresEdge,
    });
    assert.equal(mMdfe.source, 'MEUDFE');
    assert.equal(mMdfe.sourceBadge, 'Via MDF-e · MeuDFe');
    assert.equal(mMdfe.evidenceRef, 'mdfe:1654');

    // 3) TyresControl Viagens
    const mTyres = await resolveSuggestedDriverForFinePg(pool, 'tenant_a', {
      vehicleId: null,
      plate: 'QXP2H90',
      infractionDateIso: '2026-12-08T10:00:00.000Z',
      meuDfeEdge,
      tyresControlEdge: tyresEdge,
    });
    assert.equal(mTyres.source, 'TYRESCONTROL');
    assert.equal(mTyres.sourceBadge, 'Via Viagem · TyresControl');
  });

  await t.test('T5 (R-10): Queda da API WhatsApp aciona fallback automatico para E-mail com auditoria WORM', async () => {
    const pool = createFase3Pool(2);
    const whatsappDown = new MockNotificationAdapter('WHATSAPP', true);
    const emailUp = new MockNotificationAdapter('EMAIL', false);

    const res = await dispatchDriverAlertWithFallbackPg(pool, 'tenant_a', {
      primaryWhatsapp: whatsappDown,
      fallbackEmail: emailUp,
      payload: {
        tenantSchema: 'tenant_a',
        driverName: 'Carlos Mendes',
        phoneWhatsapp: '5511988776655',
        email: 'carlos@transp.com.br',
        plate: 'RJT4E82',
        aitNumber: 'PRF-2026-8841209',
        driverUrl: 'https://frotas360.softham.com.br/m/abc',
        deadlineIso: '2026-12-15T23:59:59.000Z',
      },
    });

    assert.equal(res.channelUsed, 'EMAIL');
    assert.equal(res.usedFallback, true);
    assert.equal(emailUp.sent.length, 1);
    assert.ok(pool.getDb('tenant_a').audit_events.some((e) => e.action === 'NOTIFICATION_FALLBACK_EMAIL'));
  });
});
