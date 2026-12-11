// Apoio dos testes da H1 do v6 (Verdade e higiene no balcao). Nao e teste: so ferramentas.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { computeNfeCheckDigit } from '../../apps/api/src/infra/renave-dealer-pg.ts';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

export function nfeKey(seq) {
  const base43 = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

/** Servidor HTTP em modo memoria (o modo dos testes); `activate` liga o nicho da garagem com a UF informada. */
export async function boot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h1-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const tok = (tenantId, role = 'ADMIN') =>
    signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@h1.local`, name: role });
  const api = async (method, p, token, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const activate = async (tenantId, dealerUf = 'PE') => {
    const r = await api('PUT', '/api/v1/settings/company', tok(tenantId), {
      businessProfile: 'GARAGEM_RENAVE',
      dealerCnaePrincipal: '4511-1/02',
      ...(dealerUf ? { dealerUf } : {}),
      renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    });
    assert.equal(r.status, 200);
  };
  return { api, tok, stamp, activate, baseUrl, close: () => new Promise((r) => server.close(r)) };
}

let seq = 0;
export const vehicleBody = (extra = {}) => {
  seq += 1;
  const n = String(seq).padStart(6, '0');
  return {
    vinChassi: `9BWZZZ377VT${n}`,
    plate: `HAA${String(seq).padStart(4, '0')}`,
    renavam: '01234567890',
    brand: 'Toyota',
    model: 'Corolla',
    yearFab: 2023,
    yearModel: 2024,
    color: 'Branca',
    odometerKm: 12000,
    crvNumber: 'CRV-1',
    crvSecurityCode: 'SEGREDO-CRV-777',
    uf: 'PE',
    ...extra,
  };
};

export async function newVehicle(api, token, extra = {}) {
  const r = await api('POST', '/api/v1/renave-dealer/vehicles', token, vehicleBody(extra));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

export async function toYard(api, token, vehicleId, entry = {}) {
  const apt = await api('POST', `/api/v1/renave-dealer/vehicles/${vehicleId}/aptitude`, token, {
    hasOpenDebts: false,
    hasActiveGravame: false,
    aptitudeSource: 'Vistoria da loja',
  });
  assert.equal(apt.status, 200, JSON.stringify(apt.body));
  const ent = await api('POST', `/api/v1/renave-dealer/vehicles/${vehicleId}/entry`, token, {
    entryMode: 'VEICULO_PROPRIO',
    purchaseValueCents: 4_000_000,
    ...entry,
  });
  assert.equal(ent.status, 200, JSON.stringify(ent.body));
  return ent.body;
}

export async function newBuyer(api, token) {
  const r = await api('POST', '/api/v1/renave-dealer/people', token, {
    personType: 'PF',
    document: '52998224725',
    fullName: 'Comprador Teste',
    roleTags: ['COMPRADOR'],
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

/**
 * Pool simulado do PG com estado (um veiculo + a fila): mesma ideia do fase37, para provar a ORDEM do SQL
 * (trava antes de qualquer UPDATE) e o que foi (ou nao) gravado.
 */
export function mkPool(initial, { extraOps = [] } = {}) {
  const row = {
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', id: 'rnv_x', empresa_id: 1, uf: 'PE',
    aptitude_status: 'APTO', purchase_value_cents: 1000, prep_cost_cents: 0, crv_number: null, crv_security_code: null, has_open_debts: false, has_active_gravame: false,
    stock_entry_at: null, stock_entry_at_source: null, ready_for_sale_at: null, ready_for_sale_at_source: null,
    sold_at: null, sold_at_source: null, ...initial,
  };
  const log = [];
  const ops = [...extraOps];
  const client = {
    async query(sql, params) {
      log.push({ sql, params });
      if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(sql) || /set_config|SET LOCAL/i.test(sql)) return { rows: [], rowCount: 0 };
      if (/FROM frotas.renave_operations_queue WHERE empresa_id = \$1 AND idempotency_key/.test(sql)) {
        const found = ops.find((o) => o.idempotency_key === params[1]);
        return found ? { rows: [found], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (/SELECT COUNT\(\*\) AS n FROM frotas.renave_operations_queue/.test(sql)) {
        return { rows: [{ n: String(ops.filter((o) => o.stock_vehicle_id === params[1] && /^ENTRADA/.test(o.operation_type)).length) }], rowCount: 1 };
      }
      if (/SELECT id, direction FROM frotas.fiscal_documents/.test(sql)) return { rows: [], rowCount: 0 };
      if (/SELECT \* FROM frotas.renave_stock_vehicles/.test(sql)) return { rows: [{ ...row }], rowCount: 1 };
      if (/UPDATE frotas.renave_stock_vehicles/.test(sql)) {
        if (/SET stock_state = 'EM_ESTOQUE'/.test(sql)) {
          Object.assign(row, { stock_state: 'EM_ESTOQUE', purchase_value_cents: params[4], prep_cost_cents: params[5] });
        } else {
          Object.assign(row, { stock_state: 'VENDIDO_AGUARDANDO_CRV', sale_value_cents: params[3], crv_number: params[6], crv_security_code: params[7] });
        }
        return { rows: [{ ...row }], rowCount: 1 };
      }
      if (/INSERT INTO frotas.renave_operations_queue/.test(sql)) {
        const op = { id: `rop_${ops.length + 1}`, stock_vehicle_id: params[2], idempotency_key: params[3], operation_type: /'SAIDA_VENDA'/.test(sql) ? 'SAIDA_VENDA' : params[4], status: 'CONFIRMADA', occurred_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', operator_user_id: 'u1' };
        ops.push(op);
        return { rows: [op], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  return { row, log, ops, pool: { async connect() { return client; }, async query(sql, p) { return client.query(sql, p); } } };
}

/** Pool que nunca pode ser tocado: a recusa tem de vir ANTES de abrir transacao. */
export const untouchedPool = {
  async connect() { throw new Error('o pool nao deveria ser usado: a validacao vem antes da transacao'); },
  async query() { throw new Error('o pool nao deveria ser usado: a validacao vem antes da transacao'); },
};
