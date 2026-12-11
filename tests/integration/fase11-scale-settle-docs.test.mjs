import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  closeAssignmentPg,
  createAssignmentPg,
  deleteVehicleDocumentPg,
  downloadVehicleDocumentPg,
  settleFinePg,
  uploadVehicleDocumentPg,
} from '../../apps/api/src/infra/fleet-operations-pg.ts';

function createFakeOpsPool() {
  const assignments = [];
  const fines = [
    {
      id: 'fin_urgent',
      plate: 'HRN0F12',
      ait_number: 'PRF-2026-1001',
      original_amount_cents: 10000,
      sne_eligible: true,
      sne_eligible_source: 'INFORMADO', // T5 (A3): TRUE so vale com origem INFORMADO
      infraction_date: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      sne_deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(), // 3 dias
      sne_deadline_source: 'INFORMADO',
      status: 'OPEN',
    },
    {
      id: 'fin_normal',
      plate: 'HRN0F12',
      ait_number: 'PRF-2026-1002',
      original_amount_cents: 10000,
      sne_eligible: true,
      sne_eligible_source: 'INFORMADO', // T5 (A3): TRUE so vale com origem INFORMADO
      infraction_date: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      sne_deadline: new Date(Date.now() + 25 * 86_400_000).toISOString(), // 25 dias
      sne_deadline_source: 'INFORMADO',
      status: 'OPEN',
    },
    {
      // elegibilidade desconhecida (legado/sem dado): nunca credita (D-52 a, adendo 01 ajuste 6)
      id: 'fin_unknown',
      plate: 'HRN0F12',
      ait_number: 'PRF-2026-1003',
      original_amount_cents: 10000,
      sne_eligible: null,
      infraction_date: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      sne_deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      sne_deadline_source: 'INFORMADO',
      status: 'OPEN',
    },
    {
      // prazo padrao antigo (LEGADO_PADRAO) nao e prazo de fonte: nao credita
      id: 'fin_legacy',
      plate: 'HRN0F12',
      ait_number: 'PRF-2026-1004',
      original_amount_cents: 10000,
      sne_eligible: true,
      sne_eligible_source: 'INFORMADO', // T5 (A3): TRUE so vale com origem INFORMADO
      infraction_date: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      sne_deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      sne_deadline_source: 'LEGADO_PADRAO',
      status: 'OPEN',
    },
  ];
  const docs = [];
  const savings = [];
  const audits = [];
  let updatedCrlvAt = null;

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(normalized)) {
        return { rows: [] };
      }
      if (/SELECT id, plate FROM frotas\.vehicles WHERE id = \$1/i.test(normalized)) {
        return { rows: params[0] === 'v_cherokee' ? [{ id: 'v_cherokee', plate: 'HRN0F12' }] : [] };
      }
      if (/SELECT id, name FROM frotas\.drivers WHERE id = \$1/i.test(normalized)) {
        return { rows: [{ id: params[0], name: 'Hamilton Silva' }] };
      }
      if (/UPDATE frotas\.vehicle_driver_assignments SET ended_at = \$2 WHERE vehicle_id = \$1/i.test(normalized)) {
        for (const a of assignments) {
          if (a.vehicle_id === params[0] && a.ended_at === null) a.ended_at = params[1];
        }
        return { rows: [] };
      }
      if (/INSERT INTO frotas\.vehicle_driver_assignments/i.test(normalized)) {
        assignments.push({
          id: params[0],
          vehicle_id: params[2],
          driver_id: params[3],
          started_at: params[4],
          ended_at: params[5],
        });
        return { rows: [] };
      }
      if (/UPDATE frotas\.vehicle_driver_assignments SET ended_at = \$2 WHERE id = \$1/i.test(normalized)) {
        const found = assignments.find((a) => a.id === params[0] && a.ended_at === null);
        if (!found) return { rows: [] };
        found.ended_at = params[1];
        return { rows: [found] };
      }
      if (/FROM frotas\.traffic_fines WHERE id = \$1/i.test(normalized)) {
        const f = fines.find((item) => item.id === params[0]);
        return { rows: f ? [f] : [] };
      }
      if (/UPDATE frotas\.traffic_fines SET status = \$2/i.test(normalized)) {
        const f = fines.find((item) => item.id === params[0]);
        if (f) f.status = params[1];
        return { rows: [] };
      }
      if (/INSERT INTO frotas\.audited_savings/i.test(normalized)) {
        savings.push({ fineId: params[2], avoidedCostCents: params[3] });
        return { rows: [] };
      }
      if (/INSERT INTO frotas\.vehicle_documents/i.test(normalized)) {
        docs.push({
          id: params[0],
          vehicle_id: params[2],
          doc_type: params[3],
          file_name: params[5],
          mime_type: params[6],
          file_size_bytes: params[7],
          content_base64: params[8],
        });
        return { rows: [] };
      }
      if (/UPDATE frotas\.vehicles SET crlv_expires_at = \$2/i.test(normalized)) {
        updatedCrlvAt = params[1];
        return { rows: [] };
      }
      if (/FROM frotas\.vehicle_documents WHERE id = \$1/i.test(normalized)) {
        const d = docs.find((item) => item.id === params[0]);
        return { rows: d ? [d] : [] };
      }
      if (/DELETE FROM frotas\.vehicle_documents WHERE id = \$1/i.test(normalized)) {
        const idx = docs.findIndex((item) => item.id === params[0]);
        if (idx === -1) return { rows: [] };
        const [removed] = docs.splice(idx, 1);
        return { rows: [removed] };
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
    assignments,
    savings,
    audits,
    getUpdatedCrlvAt: () => updatedCrlvAt,
  };
}

test('Fase 12: Migration 005 possui RLS + FORCE, FK composta e grants frotas_app', () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'database/migrations/005_frotas_vehicle_documents.sql'),
    'utf8',
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS frotas.vehicle_documents'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('FORCE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('FOREIGN KEY (empresa_id, vehicle_id)'));
  assert.ok(sql.includes('TO frotas_app'));
});

test('Fase 12: Escala encerra vinculo anterior, SNE respeita ROI honesto e CRLV-e atualiza validade', async () => {
  const { pool, assignments, savings, audits, getUpdatedCrlvAt } = createFakeOpsPool();

  const a1 = await createAssignmentPg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    driverId: 'drv_1',
  });
  const a2 = await createAssignmentPg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    driverId: 'drv_2',
  });
  assert.ok(assignments[0].ended_at !== null, 'vinculo anterior deve ser encerrado');
  assert.equal(assignments[1].ended_at, null);

  await closeAssignmentPg(pool, 135, 'usr_hamilton', a2.id);
  assert.ok(assignments[1].ended_at !== null);

  // Liquidacao SNE com desconto, elegibilidade confirmada e prazo de fonte ainda aberto -> audita (D-52 a)
  const sUrgent = await settleFinePg(pool, 135, 'usr_hamilton', 'fin_urgent', {
    mode: 'PAID_SNE',
    receiptRef: 'PIX-001',
  });
  assert.equal(sUrgent.paidAmountCents, 6000);
  assert.equal(sUrgent.sneSavingsReferenceCents, 4000);
  assert.equal(sUrgent.auditedRescuedCents, 4000);
  assert.equal(savings.length, 1);

  // Regra antiga ("so na janela de 7 dias do prazo") foi substituida pelo D-52 revisado (adendo 01 §3; T1.md):
  // paga com desconto antes do vencimento de fonte credita, mesmo a 25 dias do prazo. Fonte: CTB art. 284 par. 1o.
  const sNormal = await settleFinePg(pool, 135, 'usr_hamilton', 'fin_normal', {
    mode: 'PAID_SNE',
  });
  assert.equal(sNormal.sneSavingsReferenceCents, 4000);
  assert.equal(sNormal.auditedRescuedCents, 4000);
  assert.equal(savings.length, 2);

  // Elegibilidade desconhecida ou prazo LEGADO_PADRAO: referencia informativa sim, credito NAO
  const sUnknown = await settleFinePg(pool, 135, 'usr_hamilton', 'fin_unknown', { mode: 'PAID_SNE' });
  assert.equal(sUnknown.sneSavingsReferenceCents, 4000);
  assert.equal(sUnknown.auditedRescuedCents, 0);
  const sLegacy = await settleFinePg(pool, 135, 'usr_hamilton', 'fin_legacy', { mode: 'PAID_SNE' });
  assert.equal(sLegacy.auditedRescuedCents, 0);
  assert.equal(savings.length, 2);

  // Dupla liquidacao bloqueada
  await assert.rejects(
    () => settleFinePg(pool, 135, 'usr_hamilton', 'fin_urgent', { mode: 'PAID_FULL' }),
    /ja foi liquidada/i,
  );

  // Upload CRLV-e atualiza crlv_expires_at e permite download + delete
  const pdfBase64 = Buffer.from('%PDF-1.4 CRLV-e TEST', 'utf8').toString('base64');
  const doc = await uploadVehicleDocumentPg(pool, 135, 'usr_hamilton', {
    vehicleId: 'v_cherokee',
    docType: 'CRLV_E',
    exerciseYear: 2026,
    fileName: 'crlve-hrn0f12.pdf',
    mimeType: 'application/pdf',
    contentBase64: pdfBase64,
    expiresAtIso: '2027-06-30T23:59:59.000Z',
  });
  assert.equal(getUpdatedCrlvAt(), '2027-06-30T23:59:59.000Z');

  const downloaded = await downloadVehicleDocumentPg(pool, 135, doc.id);
  assert.equal(downloaded.contentBase64, pdfBase64);

  const deleted = await deleteVehicleDocumentPg(pool, 135, 'usr_hamilton', doc.id);
  assert.equal(deleted.deleted, true);
  assert.ok(audits.some((a) => a.action === 'VEHICLE_DOCUMENT_UPLOADED'));
  assert.ok(audits.some((a) => a.action === 'FINE_SETTLED'));
  assert.ok(a1.id.startsWith('asg_'));
});

test('Fase 12: UI FleetScaleAndDocsView e App.tsx estao integrados', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'apps/web/src/App.tsx'), 'utf8');
  const viewSource = fs.readFileSync(
    path.resolve(process.cwd(), 'apps/web/src/components/FleetScaleAndDocsView.tsx'),
    'utf8',
  );
  assert.ok(appSource.includes("id: 'scale-docs'"));
  assert.ok(appSource.includes('<FleetScaleAndDocsView'));
  assert.ok(viewSource.includes('Liquidar SNE 40%'));
  assert.ok(viewSource.includes('Salvar no Cofre de Documentos'));
});
