import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelRenaveOperationPg,
  computeNfeCheckDigit,
  confirmNewCrvIssuedPg,
  editPrepCostPg,
  editStockVehiclePg,
  flagLinkedStockPg,
  regularizeLinkedStockPg,
  submitRenaveSaleExitPg,
  submitRenaveStockEntryPg,
  updateDealerPersonPg,
} from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { isValidCpf } from '../../packages/shared-domain/src/value-objects/br-validators.ts';

// H3 do v6 no PostgreSQL com pool simulado (nenhum banco): ordem do SQL, fila so inclusao, ciclo com a mesma nota e trilha.

const nfeKey = (seq) => {
  const base = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base}${computeNfeCheckDigit(base)}`;
};
const REASON = 'Lancamento feito no veiculo errado';
const CPF = '52998224725';

/** Um veiculo, uma pessoa, a fila (so inclusao, como a 016), o documento fiscal e a trilha. */
function mkPool() {
  const row = {
    id: 'rnv_x', empresa_id: 1, uf: 'PE', vin_chassi: '9BWZZZ377VT000001', plate: 'HAA0001', renavam: '01234567890', brand: 'Toyota', model: 'Corolla',
    year_fab: 2023, year_model: 2024, color: 'Branca', odometer_km: 10, stock_state: 'APTIDAO_CONSULTADA', aptitude_status: 'APTO',
    purchase_value_cents: 0, prep_cost_cents: 0, crv_number: 'CRV-1', crv_security_code: 'SEG-777', has_open_debts: false, has_active_gravame: false,
    stock_entry_at: null, stock_entry_at_source: null, ready_for_sale_at: null, ready_for_sale_at_source: null, sold_at: null, sold_at_source: null,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  };
  const person = { id: 'rnp_1', person_type: 'PF', document: CPF, full_name: 'Pessoa Teste', phone: null, email: null, city: null, uf: null, role_tags: ['COMPRADOR'], created_at: '2026-01-01T00:00:00Z' };
  const ops = [];
  const docs = [];
  const worm = [];
  const log = [];
  const state = { vehicleUpdateMisses: false };
  const cancelledBy = (id) => ops.find((o) => o.cancels_operation_id === id);
  const effective = (o) => o.status === 'CONFIRMADA' && o.operation_type !== 'CANCELAMENTO' && !cancelledBy(o.id);
  const some = (rows) => ({ rows, rowCount: rows.length });

  function addOp(data) {
    if (data.cancels_operation_id && cancelledBy(data.cancels_operation_id)) throw Object.assign(new Error('dup'), { code: '23505', constraint: 'uq_renave_ops_cancels' });
    if (ops.some((o) => o.idempotency_key === data.idempotency_key)) throw Object.assign(new Error('dup'), { code: '23505', constraint: 'idempotency_key' });
    const n = ops.length + 1;
    const op = {
      id: `rop_${n}`, status: 'CONFIRMADA', provider_id: 'SERPRO_HOMOLOG', operator_user_id: 'u1', cancels_operation_id: null, legal_title: null, nfe_key: null,
      operation_value_cents: 0, occurred_at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(), updated_at: '2026-01-01T00:00:00Z', ...data,
    };
    ops.push(op);
    return op;
  }

  const client = {
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      log.push({ sql: q, params });
      if (/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)/i.test(q) || /set_config|SET LOCAL|pg_advisory/i.test(q)) return some([]);
      if (q.startsWith('SELECT event_hash FROM frotas.audit_events')) return some([]);
      if (q.startsWith('INSERT INTO frotas.audit_events')) {
        worm.push({ action: params[2], entityId: params[4], payload: JSON.parse(params[5]) });
        return some([]);
      }
      if (q.startsWith('SELECT * FROM frotas.renave_stock_vehicles')) return some([{ ...row }]);
      if (q.startsWith('UPDATE frotas.renave_stock_vehicles')) {
        if (state.vehicleUpdateMisses) return some([]);
        if (q.includes('seller_person_id = NULL')) Object.assign(row, { stock_state: 'APTIDAO_CONSULTADA', purchase_value_cents: 0, prep_cost_cents: 0, nfe_entry_key: null, entry_title: null, stock_entry_at: null, stock_entry_at_source: null });
        else if (q.includes('buyer_person_id = NULL')) Object.assign(row, { stock_state: 'EM_ESTOQUE', sale_value_cents: null, nfe_exit_key: null, sold_at: null, sold_at_source: null });
        else if (q.includes("stock_state = 'BAIXADO_CRV_EMITIDO'")) Object.assign(row, { stock_state: 'BAIXADO_CRV_EMITIDO', new_crv_issued_at: params[2] });
        else if (q.includes("SET stock_state = 'VENDIDO_AGUARDANDO_CRV', renave_annotation")) Object.assign(row, { stock_state: 'VENDIDO_AGUARDANDO_CRV', new_crv_issued_at: null });
        else if (q.includes("SET stock_state = 'VENDIDO_AGUARDANDO_CRV'")) Object.assign(row, { stock_state: 'VENDIDO_AGUARDANDO_CRV', sale_value_cents: params[3], nfe_exit_key: params[5] });
        else if (q.includes("SET stock_state = 'ESTOQUE_VINCULADO'")) Object.assign(row, { stock_state: 'ESTOQUE_VINCULADO', has_open_debts: row.has_open_debts || params[2], has_active_gravame: row.has_active_gravame || params[3] });
        else if (q.includes("stock_state = 'ESTOQUE_VINCULADO' RETURNING")) Object.assign(row, { stock_state: 'EM_ESTOQUE', has_open_debts: params[2], has_active_gravame: params[3], aptitude_status: params[4] });
        else if (q.includes('SET vin_chassi = $3')) Object.assign(row, { plate: params[3], color: params[10] });
        else if (q.includes('SET prep_cost_cents = $3')) row.prep_cost_cents = params[2];
        else if (q.includes("SET stock_state = 'EM_ESTOQUE'")) Object.assign(row, { stock_state: 'EM_ESTOQUE', purchase_value_cents: params[4], prep_cost_cents: params[5], nfe_entry_key: params[7] });
        else throw new Error(`UPDATE nao previsto: ${q.slice(0, 120)}`);
        return some([{ ...row }]);
      }
      if (q.includes('frotas.renave_operations_queue')) {
        if (q.startsWith('INSERT')) {
          const [, , stock_vehicle_id, idempotency_key] = params;
          if (q.includes("'CANCELAMENTO'")) return some([addOp({ stock_vehicle_id, idempotency_key, operation_type: 'CANCELAMENTO', legal_title: params[4], cancels_operation_id: params[8] })]);
          if (q.includes("'SAIDA_VENDA'")) return some([addOp({ stock_vehicle_id, idempotency_key, operation_type: 'SAIDA_VENDA', operation_value_cents: params[4], nfe_key: params[6] })]);
          if (q.includes("'CONFIRMACAO_CRV'")) return some([addOp({ stock_vehicle_id, idempotency_key, operation_type: 'CONFIRMACAO_CRV', request_payload: JSON.parse(params[5]) })]);
          return some([addOp({ stock_vehicle_id, idempotency_key, operation_type: params[4], operation_value_cents: params[6], nfe_key: params[8] })]);
        }
        assert.ok(q.startsWith('SELECT'), `a fila e so inclusao: ${q.slice(0, 80)}`);
        assert.ok(!/FOR (NO KEY )?(UPDATE|SHARE)/.test(q), 'a linha da fila nunca e travada');
        const mine = ops.filter((o) => o.stock_vehicle_id === params[1]);
        if (q.startsWith('SELECT COUNT(*) AS n')) {
          const wanted = q.includes("'SAIDA_VENDA'") ? /^SAIDA/ : /^ENTRADA/;
          return some([{ n: String(mine.filter((o) => wanted.test(o.operation_type)).length) }]);
        }
        if (q.includes('idempotency_key = $2')) return some(ops.filter((o) => o.idempotency_key === params[1]));
        if (q.includes('WHERE empresa_id = $1 AND cancels_operation_id = $2')) return some(ops.filter((o) => o.cancels_operation_id === params[1]));
        if (q.includes('o.nfe_key = $2')) return some(ops.filter((o) => o.nfe_key === params[1] && o.operation_type === 'SAIDA_VENDA' && effective(o)));
        if (q.includes('o.id = $2')) return some(ops.filter((o) => o.id === params[1] && effective(o)));
        if (q.includes("o.operation_type = 'SAIDA_VENDA'")) return some(mine.filter((o) => o.operation_type === 'SAIDA_VENDA' && effective(o)));
        if (q.includes('o.operation_type = ANY($3)')) return some(mine.filter((o) => params[2].includes(o.operation_type) && effective(o)).reverse().slice(0, 1));
        throw new Error(`SELECT da fila nao previsto: ${q.slice(0, 120)}`);
      }
      if (q.includes('frotas.fiscal_documents')) {
        if (q.startsWith('INSERT')) {
          if (!docs.some((d) => d.access_key === params[2])) docs.push({ id: params[0], access_key: params[2], direction: params[3], stock_vehicle_id: params[10], operation_id: params[11] });
          return some([]);
        }
        if (q.startsWith('UPDATE frotas.fiscal_documents SET operation_id = NULL')) {
          const hit = docs.filter((d) => d.operation_id === params[1]);
          for (const d of hit) Object.assign(d, { operation_id: null, stock_vehicle_id: null });
          return some(hit.map((d) => ({ id: d.id })));
        }
        if (q.startsWith('UPDATE')) {
          const hit = docs.filter((d) => d.access_key === params[1] && !d.stock_vehicle_id && !d.operation_id);
          for (const d of hit) Object.assign(d, { stock_vehicle_id: params[2], operation_id: params[3] });
          return { rows: [], rowCount: hit.length };
        }
        const key = docs.filter((d) => d.access_key === params[1]);
        return some(q.includes("direction = 'SAIDA'") ? key.filter((d) => d.direction === 'SAIDA') : key);
      }
      if (q.startsWith('SELECT * FROM frotas.renave_dealer_people')) return some([{ ...person }]);
      if (q.startsWith('SELECT 1 FROM frotas.renave_dealer_people')) return some([]);
      if (q.startsWith('UPDATE frotas.renave_dealer_people')) {
        Object.assign(person, { document: params[3], full_name: params[4], phone: params[5], email: params[6] });
        return some([{ ...person }]);
      }
      throw new Error(`SQL nao previsto: ${q.slice(0, 120)}`);
    },
    release() {},
  };
  return { row, ops, docs, worm, log, state, pool: { async connect() { return client; }, async query(sql, p) { return client.query(sql, p); } } };
}

const entryInput = { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 1000 };
const saleInput = (key) => ({ buyerPersonId: 'rnp_1', saleValueCents: 5000, nfeExitNumber: '10', nfeExitKey: key });

test('H3 (PG simulado): vender -> cancelar -> vender com a mesma nota; trava do veiculo antes de gravar; documento religado', async () => {
  const m = mkPool();
  await submitRenaveStockEntryPg(m.pool, 1, 'u1', 'rnv_x', entryInput);
  const key = nfeKey(7001);
  const first = await submitRenaveSaleExitPg(m.pool, 1, 'u1', 'rnv_x', saleInput(key), { storeDocuments: ['55360360000196'] });
  assert.equal(m.docs[0].operation_id, first.operation.id);

  m.log.length = 0;
  const cancelled = await cancelRenaveOperationPg(m.pool, 1, 'u1', 'rnv_x', 'VENDA', { reason: REASON });
  const at = (re) => m.log.findIndex((l) => re.test(l.sql));
  const lock = at(/FROM frotas.renave_stock_vehicles .* FOR NO KEY UPDATE/);
  assert.ok(lock >= 0 && lock < at(/^UPDATE frotas.renave_stock_vehicles/), 'trava antes do UPDATE');
  assert.ok(lock < at(/^SELECT \* FROM frotas.renave_operations_queue o/), 'le a fila depois da trava');
  assert.ok(at(/^UPDATE frotas.renave_stock_vehicles/) < at(/^INSERT INTO frotas.renave_operations_queue/));
  const insert = m.log[at(/^INSERT INTO frotas.renave_operations_queue/)];
  assert.ok(!/snapshot/.test(insert.sql), 'o retrato e do gatilho: o app nao envia');
  assert.equal(insert.params[3], `cnc_${first.operation.id}`);
  assert.equal(cancelled.operation.cancelsOperationId, first.operation.id);
  assert.equal(m.docs[0].operation_id, null);
  const unlinked = m.worm.find((w) => w.action === 'FISCAL_DOCUMENT_UNLINKED_BY_CANCEL');
  assert.deepEqual(unlinked.payload, { documentId: m.docs[0].id, operationId: first.operation.id, cancellationId: cancelled.operation.id });

  const second = await submitRenaveSaleExitPg(m.pool, 1, 'u1', 'rnv_x', saleInput(key));
  assert.equal(second.operation.idempotencyKey, `${first.operation.idempotencyKey}_n2`);
  assert.equal(m.docs[0].operation_id, second.operation.id);
  assert.equal(second.avisos, undefined);
  await assert.rejects(() => cancelRenaveOperationPg(m.pool, 1, 'u1', 'rnv_x', 'ENTRADA', { reason: REASON }), (e) => e.statusCode === 409);
});

test('H3 (PG simulado): UPDATE do veiculo sem linha = 409 e nada entra na fila', async () => {
  const m = mkPool();
  await submitRenaveStockEntryPg(m.pool, 1, 'u1', 'rnv_x', entryInput);
  m.state.vehicleUpdateMisses = true;
  await assert.rejects(() => cancelRenaveOperationPg(m.pool, 1, 'u1', 'rnv_x', 'ENTRADA', { reason: REASON }), (e) => e.statusCode === 409);
  assert.equal(m.ops.length, 1);
});

test('H3 (PG simulado): a trilha das acoes da H3 nao leva documento de pessoa nem o codigo do CRV', async () => {
  const m = mkPool();
  await submitRenaveStockEntryPg(m.pool, 1, 'u1', 'rnv_x', entryInput);
  await editStockVehiclePg(m.pool, 1, 'u1', 'ADMIN', 'rnv_x', { color: 'Azul', crvSecurityCode: 'SEG-NOVO-999', reason: REASON });
  await editPrepCostPg(m.pool, 1, 'u1', 'rnv_x', { prepCostCents: 500, reason: REASON });
  await flagLinkedStockPg(m.pool, 1, 'u1', 'rnv_x', 'Gravame apontado', 'RESTRICAO');
  await regularizeLinkedStockPg(m.pool, 1, 'u1', 'rnv_x', {
    source: 'Documento apresentado', proofDate: '2026-01-05', proofDescription: 'Baixa do gravame apresentada', hasOpenDebts: false, hasActiveGravame: false,
  });
  await submitRenaveSaleExitPg(m.pool, 1, 'u1', 'rnv_x', saleInput(nfeKey(7101)));
  await confirmNewCrvIssuedPg(m.pool, 1, 'u1', 'rnv_x', { newCrvIssuedAt: '2026-01-10', evidenceNote: 'CRLV-e novo conferido' });
  const confirmation = m.ops.find((o) => o.operation_type === 'CONFIRMACAO_CRV');
  assert.deepEqual(Object.keys(confirmation.request_payload), ['newCrvIssuedAt', 'evidenceNote']);
  await cancelRenaveOperationPg(m.pool, 1, 'u1', 'rnv_x', 'CONFIRMACAO', { reason: REASON });
  await cancelRenaveOperationPg(m.pool, 1, 'u1', 'rnv_x', 'VENDA', { reason: REASON });
  await cancelRenaveOperationPg(m.pool, 1, 'u1', 'rnv_x', 'ENTRADA', { reason: REASON });
  await updateDealerPersonPg(m.pool, 1, 'u1', 'ADMIN', 'rnp_1', { document: '11144477735', phone: '81999990000', reason: 'Documento digitado errado' });

  const actions = new Set(m.worm.map((w) => w.action));
  for (const a of ['RENAVE_VEHICLE_EDITED', 'RENAVE_PREP_COST_EDITED', 'RENAVE_STOCK_LINKED_FLAGGED', 'RENAVE_STOCK_LINKED_REGULARIZED', 'RENAVE_NEW_CRV_ISSUED', 'RENAVE_OPERATION_CANCELLED', 'RENAVE_PERSON_DOCUMENT_CHANGED']) {
    assert.ok(actions.has(a), a);
  }
  // chave de NF-e e RENAVAM sao numeros longos legitimos; fora deles, nenhum CPF de DV valido
  const text = JSON.stringify(m.worm.map((w) => w.payload), (k, v) => (['nfeEntryKey', 'nfeExitKey', 'renavam'].includes(k) ? undefined : v));
  for (const run of text.match(/(?<!\d)\d{11}(?!\d)/g) ?? []) assert.ok(!isValidCpf(run), `CPF na trilha: ${run}`);
  assert.ok(!text.includes('SEG-'), 'codigo de seguranca na trilha');
  assert.ok(!text.includes('81999990000') && !text.includes('Pessoa Teste'), 'dado pessoal na trilha');
  const edited = m.worm.find((w) => w.action === 'RENAVE_VEHICLE_EDITED').payload;
  assert.deepEqual(edited.changes.crvSecurityCode, { alterado: true });
  assert.deepEqual(edited.changes.color, { antes: 'Branca', depois: 'Azul' });
});
