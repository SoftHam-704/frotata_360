import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, newBuyer, newVehicle, nfeKey, toYard, vehicleBody } from './fase53-h1-helpers.mjs';
import { garageFetch } from './_garage-contract.mjs';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { GARAGE_CANCEL_NOTICE, effectiveOperations } from '../../packages/shared-domain/src/garage-operations.ts';

// H3 do v6 no modo memoria (HTTP): estorno, cancelamento, desfazer, edicao, regularizacao, Livro, fiscal e pessoas.

const G = '/api/v1/renave-dealer';
const REASON = 'Lancamento feito no veiculo errado';

async function garage(name) {
  const env = await boot();
  const tenant = `tnt_h3_${name}_${env.stamp}`;
  await env.activate(tenant);
  const admin = env.tok(tenant, 'ADMIN');
  const manager = env.tok(tenant, 'FLEET_MANAGER');
  const operator = env.tok(tenant, 'OPERATOR');
  const ok = async (method, p, token, body) => {
    const r = await env.api(method, p, token, body);
    assert.ok(r.status === 200 || r.status === 201, `${method} ${p}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  return { ...env, tenant, admin, manager, operator, ok };
}

const sale = (buyerId, key, extra = {}) => ({ buyerPersonId: buyerId, saleValueCents: 5_000_000, nfeExitNumber: '10', nfeExitKey: key, ...extra });
const crv = () => ({ newCrvIssuedAt: '2026-01-10', evidenceNote: 'CRLV-e novo conferido no balcao' });
const bookOf = async (ctx) => (await ctx.ok('GET', `${G}/book?pageSize=200`, ctx.admin)).items;

test('H3: vender, cancelar e vender de novo com a mesma nota (documento religado, sem chave repetida, Livro com os dois)', async () => {
  const ctx = await garage('ciclo');
  try {
    const { ok, api, admin, manager, operator } = ctx;
    const v = await newVehicle(api, manager);
    await toYard(api, manager, v.id);
    const buyer = await newBuyer(api, admin);
    const key = nfeKey(9001);
    const S = `${G}/vehicles/${v.id}/sale-exit`;
    const first = await ok('POST', S, admin, sale(buyer.id, key));

    const today = new Date().toISOString().slice(0, 10);
    const panelNow = async () => JSON.stringify(await ok('GET', `${G}/panel?from=2026-01-01&to=${today}`, admin));
    assert.ok((await panelNow()).includes('5000000'), 'a venda aparece no painel do periodo');

    const C = `${G}/vehicles/${v.id}/cancel-sale`;
    assert.equal((await api('POST', C, manager, { reason: REASON })).status, 403, 'cancelar venda e so do dono');
    assert.equal((await api('POST', C, operator, { reason: REASON })).status, 403);
    assert.equal((await api('POST', C, admin, {})).status, 422, 'motivo obrigatorio');
    assert.equal((await api('POST', C, admin, { reason: 'cpf 529.982.247-25 do comprador' })).status, 422, 'motivo sem documento');
    const cancelled = await ok('POST', C, admin, { reason: REASON });
    assert.equal(cancelled.aviso, GARAGE_CANCEL_NOTICE);
    assert.equal(cancelled.cancelledOperationId, first.operation.id);
    assert.equal(cancelled.operation.operationType, 'CANCELAMENTO');
    assert.equal(cancelled.operation.idempotencyKey, `cnc_${first.operation.id}`);
    const after = cancelled.vehicle;
    assert.equal(after.stockState, 'EM_ESTOQUE');
    for (const f of ['buyerPersonId', 'saleValueCents', 'nfeExitNumber', 'nfeExitKey', 'soldAt', 'soldAtSource', 'renaveExitProtocol', 'newCrvIssuedAt']) {
      assert.equal(after[f], null, f);
    }
    assert.equal(after.purchaseValueCents, 4_000_000, 'o custo da entrada continua');
    assert.equal((await api('POST', C, admin, { reason: REASON })).status, 409, 'duplo clique: um so cancelamento');

    // venda cancelada nao conta no painel do periodo
    assert.ok(!(await panelNow()).includes('5000000'), 'o valor da venda cancelada sumiu do painel');

    let docs = (await ok('GET', '/api/v1/fiscal/documents', admin)).items.filter((d) => d.accessKey === key);
    assert.equal(docs.length, 1);
    assert.equal(docs[0].linkedOperationId, null, 'o cancelamento solta a nota');

    const second = await ok('POST', S, admin, sale(buyer.id, key));
    assert.notEqual(second.operation.id, first.operation.id);
    assert.equal(second.operation.idempotencyKey, `${first.operation.idempotencyKey}_n2`);
    docs = (await ok('GET', '/api/v1/fiscal/documents', admin)).items.filter((d) => d.accessKey === key);
    assert.equal(docs[0].linkedOperationId, second.operation.id);
    const rec = await ok('GET', '/api/v1/fiscal/reconciliation', admin);
    assert.ok(!JSON.stringify(rec).includes('CHAVE_REPETIDA'), JSON.stringify(rec).slice(0, 600));
    assert.ok(!JSON.stringify(rec).includes(first.operation.id), 'a operacao cancelada nao vira fato');

    const book = await bookOf(ctx);
    const original = book.find((e) => e.id === first.operation.id);
    const cancel = book.find((e) => e.id === cancelled.operation.id);
    assert.match(original.situation, /^cancelada por usuário da loja em \d{2}\/\d{2}\/\d{4}/);
    assert.match(cancel.situation, /^cancela a venda de \d{2}\/\d{2}\/\d{4}/);
    assert.ok(!/rop_|usr_/.test(original.situation + cancel.situation), 'sem identificador interno');
    assert.equal(original.occurredAt, first.operation.occurredAt, 'a data original fica');
    assert.equal(book.find((e) => e.id === second.operation.id).situation, null);
    const electronic = await ok('GET', `${G}/electronic-book`, admin);
    assert.equal(electronic.totalOperations, book.length);
    const overview = await ok('GET', `${G}/overview`, admin);
    assert.equal(overview.operations.find((o) => o.id === first.operation.id).cancelledByOperationId, cancelled.operation.id);
    assert.equal(effectiveOperations(overview.operations).filter((o) => o.operationType === 'SAIDA_VENDA').length, 1);
  } finally {
    await ctx.close();
  }
});

test('H3: estornar a entrada limpa o ciclo, nao deixa operacao contando e a nova entrada usa outra chave', async () => {
  const ctx = await garage('estorno');
  try {
    const { ok, api, admin, manager } = ctx;
    const v = await newVehicle(api, manager);
    const entry = await toYard(api, manager, v.id, { prepCostCents: 100_000 });
    const E = `${G}/vehicles/${v.id}/cancel-entry`;
    assert.equal((await api('POST', E, manager, { reason: REASON })).status, 403);

    // com venda: recusa
    const buyer = await newBuyer(api, admin);
    await ok('POST', `${G}/vehicles/${v.id}/sale-exit`, admin, sale(buyer.id, nfeKey(9101)));
    const sold = await api('POST', E, admin, { reason: REASON });
    assert.equal(sold.status, 409);
    assert.match(sold.body.error, /Cancele a venda/);
    await ok('POST', `${G}/vehicles/${v.id}/cancel-sale`, admin, { reason: REASON });

    const done = await ok('POST', E, admin, { reason: REASON });
    assert.equal(done.vehicle.stockState, 'APTIDAO_CONSULTADA');
    for (const f of ['entryTitle', 'sellerPersonId', 'nfeEntryKey', 'nfeEntryNumber', 'stockEntryAt', 'stockEntryAtSource', 'readyForSaleAt', 'renaveStockCode', 'renaveEntryProtocol', 'renaveAnnotation']) {
      assert.equal(done.vehicle[f], null, f);
    }
    assert.equal(done.vehicle.purchaseValueCents, 0);
    assert.equal(done.vehicle.prepCostCents, 0);
    assert.equal((await api('POST', E, admin, { reason: REASON })).status, 409, 'um estorno so');
    const ops = (await ok('GET', `${G}/overview`, admin)).operations;
    assert.equal(effectiveOperations(ops).filter((o) => /^(ENTRADA|SAIDA)/.test(o.operationType)).length, 0);

    const again = await ok('POST', `${G}/vehicles/${v.id}/entry`, manager, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 3_000_000 });
    assert.equal(again.operation.idempotencyKey, `${entry.operation.idempotencyKey}_n2`);

    // estoque vinculado: regularizar antes
    await ok('POST', `${G}/vehicles/${v.id}/flag-linked`, manager, { reason: 'Restricao apontada', kind: 'OUTRA' });
    const linked = await api('POST', E, admin, { reason: REASON });
    assert.equal(linked.status, 409);
    assert.match(linked.body.error, /Regularize/);
  } finally {
    await ctx.close();
  }
});

test('H3: confirmar transferencia pede data e comprovante; desfazer (dono) e cancelar na ordem certa', async () => {
  const ctx = await garage('crv');
  try {
    const { ok, api, admin, manager, operator } = ctx;
    const v = await newVehicle(api, manager);
    await toYard(api, manager, v.id);
    const buyer = await newBuyer(api, admin);
    await ok('POST', `${G}/vehicles/${v.id}/sale-exit`, admin, sale(buyer.id, nfeKey(9201)));
    const C = `${G}/vehicles/${v.id}/confirm-crv`;
    assert.equal((await api('POST', C, operator, {})).status, 422);
    assert.equal((await api('POST', C, operator, { ...crv(), newCrvIssuedAt: '2099-01-01' })).status, 422, 'data no futuro');
    assert.equal((await api('POST', C, operator, { ...crv(), evidenceNote: 'curto' })).status, 422);
    const confirmed = await ok('POST', C, operator, crv());
    assert.equal(confirmed.newCrvIssuedAt, '2026-01-10T03:00:00.000Z', 'vale a data informada');

    const cancelSale = await api('POST', `${G}/vehicles/${v.id}/cancel-sale`, admin, { reason: REASON });
    assert.equal(cancelSale.status, 409);
    assert.match(cancelSale.body.error, /Desfaça a confirmação/);
    const U = `${G}/vehicles/${v.id}/undo-crv`;
    assert.equal((await api('POST', U, manager, { reason: REASON })).status, 403);
    const undone = await ok('POST', U, admin, { reason: REASON });
    assert.equal(undone.vehicle.stockState, 'VENDIDO_AGUARDANDO_CRV');
    assert.equal(undone.vehicle.newCrvIssuedAt, null);
    assert.equal(undone.vehicle.saleValueCents, 5_000_000, 'desfazer a confirmacao nao mexe na venda');
    assert.equal((await api('POST', U, admin, { reason: REASON })).status, 409);
    await ok('POST', C, operator, crv());
    await ok('POST', U, admin, { reason: REASON });
    await ok('POST', `${G}/vehicles/${v.id}/cancel-sale`, admin, { reason: REASON });
  } finally {
    await ctx.close();
  }
});

test('H3: editar cadastro (matriz, aptidao zerada, retrato no Livro, codigo so escrita) e preparacao', async () => {
  const ctx = await garage('editar');
  try {
    const { ok, api, admin, manager, operator } = ctx;
    const v = await newVehicle(api, operator, { crvNumber: null, crvSecurityCode: null });
    const P = `${G}/vehicles/${v.id}`;
    await ok('POST', `${P}/aptitude`, operator, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria da loja' });

    // balcao antes da entrada: sem motivo; preenche o CRV vazio; nao troca o ja informado
    const colored = await ok('PATCH', P, operator, { color: 'Azul', crvNumber: 'CRV-9', crvSecurityCode: 'COD-SECRETO-1' });
    assert.equal(colored.color, 'Azul');
    assert.equal(colored.aptitudeStatus, 'APTO', 'cor nao zera a aptidao');
    assert.equal(colored.crvSecurityCodeInformed, true);
    assert.ok(!JSON.stringify(colored).includes('COD-SECRETO'));
    assert.equal((await api('PATCH', P, operator, { crvNumber: 'CRV-OUTRO' })).status, 403);
    assert.equal((await api('PATCH', P, manager, { crvNumber: 'CRV-OUTRO' })).status, 422, 'gerente precisa de motivo');
    assert.equal((await api('PATCH', P, operator, {})).status, 422, 'nada a alterar');

    // identidade do veiculo pede motivo de qualquer papel, mesmo antes da entrada
    for (const patch of [{ plate: 'XYZ1A23' }, { vinChassi: '9BWZZZ377VT888888' }, { renavam: '09876543210' }, { brand: 'Fiat' }, { model: 'Uno' }]) {
      assert.equal((await api('PATCH', P, operator, patch)).status, 422, JSON.stringify(patch));
    }
    const replated = await ok('PATCH', P, operator, { plate: 'XYZ1A23', reason: 'Placa digitada errada' });
    assert.equal(replated.aptitudeStatus, 'NAO_CONSULTADA');
    assert.equal(replated.stockState, 'EM_AVALIACAO');
    assert.equal(replated.aptitudeSource, null);

    await toYard(api, manager, v.id);
    assert.equal((await api('PATCH', P, operator, { color: 'Verde' })).status, 403, 'depois da entrada o balcao nao edita');
    assert.equal((await api('PATCH', P, admin, { vinChassi: '9BWZZZ377VT999999', reason: REASON })).status, 409, 'chassi so antes da entrada');
    const edited = await ok('PATCH', P, manager, { plate: 'QQQ2B34', brand: 'Honda', version: 'EXL', reason: 'Correcao conforme documento' });
    assert.equal(edited.plate, 'QQQ2B34');
    assert.equal(edited.version, 'EXL');
    assert.equal(edited.stockState, 'EM_ESTOQUE');

    const book = await bookOf(ctx);
    const entry = book.find((e) => e.operationType === 'ENTRADA_PROPRIO');
    assert.equal(entry.plate, 'XYZ1A23', 'o Livro mostra o retrato da epoca');
    assert.equal(entry.model, 'Toyota Corolla');

    const K = `${P}/costs`;
    assert.equal((await api('PATCH', K, operator, { prepCostCents: 1, reason: REASON })).status, 403);
    assert.equal((await api('PATCH', K, manager, { prepCostCents: 1 })).status, 422);
    assert.equal((await api('PATCH', K, manager, { prepCostCents: 1, purchaseValueCents: 2, reason: REASON })).status, 422);
    assert.equal((await api('PATCH', K, manager, { prepCostCents: '1', reason: REASON })).status, 422);
    const prep = await ok('PATCH', K, manager, { prepCostCents: 250_000, reason: 'Pintura do para-choque' });
    assert.equal(prep.vehicle.prepCostCents, 250_000);
    assert.equal(prep.avisos, undefined);
    const buyer = await newBuyer(api, admin);
    await ok('POST', `${P}/sale-exit`, admin, sale(buyer.id, nfeKey(9301)));
    const late = await ok('PATCH', K, manager, { prepCostCents: 260_000, reason: 'Nota da oficina chegou depois' });
    assert.deepEqual(late.avisos, ['Muda a margem da venda já registrada.']);
  } finally {
    await ctx.close();
  }
});

test('H3: sair do vinculado grava o declarado; marcar pede o tipo e nao apaga a nota da aptidao', async () => {
  const ctx = await garage('vinculado');
  try {
    const { ok, api, manager, operator } = ctx;
    const v = await newVehicle(api, manager);
    const entry = await toYard(api, manager, v.id);
    const F = `${G}/vehicles/${v.id}/flag-linked`;
    assert.equal((await api('POST', F, manager, { reason: 'Multa nova' })).status, 422, 'tipo obrigatorio');
    const linked = await ok('POST', F, manager, { reason: 'Gravame apontado', kind: 'RESTRICAO' });
    assert.equal(linked.hasActiveGravame, true);
    assert.equal(linked.hasOpenDebts, false, 'nao grava debito por conta propria');
    assert.equal(linked.aptitudeNotes, entry.vehicle.aptitudeNotes);

    const R = `${G}/vehicles/${v.id}/regularize-linked`;
    const body = { source: 'Documento apresentado', proofDate: '2026-01-05', proofDescription: 'Baixa do gravame apresentada', hasOpenDebts: true, hasActiveGravame: false };
    assert.equal((await api('POST', R, operator, body)).status, 403);
    assert.equal((await api('POST', R, manager, { ...body, hasOpenDebts: undefined })).status, 422);
    assert.equal((await api('POST', R, manager, { ...body, proofDate: '2099-01-01' })).status, 422);
    // com debito ou gravame declarado o veiculo continua retido
    const kept = await ok('POST', R, manager, body);
    assert.equal(kept.stockState, 'ESTOQUE_VINCULADO');
    assert.match(kept.aviso, /continua em estoque vinculado/);
    assert.equal(kept.hasOpenDebts, true);
    assert.equal(kept.hasActiveGravame, false);
    assert.equal(kept.aptitudeStatus, 'BLOQUEADO_DEBITO');
    const back = await ok('POST', R, manager, { ...body, hasOpenDebts: false });
    assert.equal(back.stockState, 'EM_ESTOQUE');
    assert.equal(back.aviso, undefined);
    assert.equal(back.aptitudeSource, 'Documento apresentado');
    assert.equal((await api('POST', R, manager, body)).status, 409);
  } finally {
    await ctx.close();
  }
});

test('H3 item 9: chave de saida de outra venda efetiva = 409; emitente fora dos CNPJs da loja = 422', async () => {
  const ctx = await garage('chave');
  try {
    const { api, admin, manager, tenant, baseUrl, ok } = ctx;
    const a = await newVehicle(api, manager);
    const b = await newVehicle(api, manager);
    await toYard(api, manager, a.id);
    await toYard(api, manager, b.id);
    const buyer = await newBuyer(api, admin);
    const key = nfeKey(9401);
    const sellAs = async (cnpj, vehicleId) => {
      const token = signAuthToken({ sub: 'usr_admin_cnpj', tenantId: tenant, role: 'ADMIN', email: 'a@h3.local', name: 'A', cnpj });
      const res = await garageFetch(`${baseUrl}${G}/vehicles/${vehicleId}/sale-exit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(sale(buyer.id, key)),
      });
      return { status: res.status, body: await res.json() };
    };
    const foreign = await sellAs('11222333000181', a.id);
    assert.equal(foreign.status, 422, JSON.stringify(foreign.body));
    assert.match(foreign.body.error, /emitente/);
    assert.equal((await sellAs('55360360000196', a.id)).status, 200);
    const dup = await api('POST', `${G}/vehicles/${b.id}/sale-exit`, admin, sale(buyer.id, key));
    assert.equal(dup.status, 409, JSON.stringify(dup.body));
    assert.match(dup.body.error, /já está ligada/);
    await ok('POST', `${G}/vehicles/${a.id}/cancel-sale`, admin, { reason: REASON });
    await ok('POST', `${G}/vehicles/${b.id}/sale-exit`, admin, sale(buyer.id, key));
  } finally {
    await ctx.close();
  }
});

test('H3 D-71r: POST so cria; PATCH muda so o enviado; vazio nao apaga; troca de documento e de gerente ou dono', async () => {
  const ctx = await garage('pessoas');
  try {
    const { ok, api, admin, manager, operator } = ctx;
    const first = await ok('POST', `${G}/people`, operator, {
      personType: 'PF', document: '52998224725', fullName: 'Maria Teste', phone: '81999990000', email: 'm@x.test', city: 'Olinda', uf: 'PE',
    });
    const dup = await api('POST', `${G}/people`, admin, { personType: 'PF', document: '529.982.247-25', fullName: 'Outro Nome' });
    assert.equal(dup.status, 409);
    assert.match(dup.body.error, /abra a ficha/);

    const P = `${G}/people/${first.id}`;
    await ok('PATCH', P, operator, { email: 'novo@x.test', phone: '' });
    let full = await ok('GET', P, admin);
    assert.equal(full.fullName, 'Maria Teste');
    assert.equal(full.email, 'novo@x.test');
    assert.equal(full.phone, '81999990000', 'vazio nao apaga');
    await ok('PATCH', P, operator, { remover: ['phone'] });
    full = await ok('GET', P, admin);
    assert.equal(full.phone, null);
    assert.equal(full.city, 'Olinda');

    const swap = { document: '11144477735', reason: 'Documento digitado errado no cadastro' };
    assert.equal((await api('PATCH', P, operator, swap)).status, 403);
    assert.equal((await api('PATCH', P, manager, { document: '11144477735' })).status, 422, 'motivo');
    assert.equal((await api('PATCH', P, manager, { ...swap, document: '11111111112' })).status, 422, 'DV');
    assert.equal((await api('PATCH', P, manager, { ...swap, document: '***.***.777-35' })).status, 422);
    const other = await ok('POST', `${G}/people`, admin, { personType: 'PF', document: '12345678909', fullName: 'Joao Teste' });
    assert.equal((await api('PATCH', P, manager, { ...swap, document: '12345678909' })).status, 409, 'colisao');
    const changed = await ok('PATCH', P, manager, swap);
    assert.match(changed.document, /^\*\*\*/, 'a resposta sai mascarada');
    assert.equal((await ok('GET', P, admin)).document, '11144477735');
    assert.equal((await api('PATCH', `${G}/people/rnp_nao_existe`, admin, { fullName: 'X Y Z' })).status, 404);
    assert.ok(other.id);
  } finally {
    await ctx.close();
  }
});

test('H3 auditoria: balcao que envia documento ou tipo recebe 403, certo ou errado; POST de pessoa conta no teto de consultas', async () => {
  const ctx = await garage('oraculo');
  try {
    const { ok, api, admin, operator } = ctx;
    const person = { personType: 'PF', document: '52998224725', fullName: 'Maria Teste' };
    const created = await ok('POST', `${G}/people`, operator, person);
    const P = `${G}/people/${created.id}`;
    const answers = [];
    for (const body of [{ document: '52998224725' }, { document: '11144477735' }, { document: '1' }, { personType: 'PF' }, { document: '' }]) {
      const r = await api('PATCH', P, operator, body);
      assert.equal(r.status, 403, JSON.stringify(body));
      answers.push(r.body.error);
    }
    assert.equal(new Set(answers).size, 1, 'a mesma resposta para o numero certo e o errado');

    for (let i = 1; i < 20; i += 1) assert.equal((await api('POST', `${G}/people`, operator, person)).status, 409);
    assert.equal((await api('POST', `${G}/people`, operator, person)).status, 429);
    assert.equal((await api('POST', `${G}/people/lookup`, operator, { documento: person.document })).status, 429, 'o mesmo teto');
    assert.equal((await api('POST', `${G}/people`, admin, person)).status, 409);
  } finally {
    await ctx.close();
  }
});

test('H3 auditoria: formato e tamanho errados respondem 422 em portugues, nunca 500', async () => {
  const ctx = await garage('formato');
  try {
    const { ok, api, admin, manager } = ctx;
    const person = { personType: 'PF', document: '52998224725', fullName: 'Maria Teste' };
    const badPerson = [{ uf: 'ZZ' }, { uf: 12 }, { phone: '9'.repeat(25) }, { phone: 81999990000 }, { phone: 'ligar depois' }, { roleTags: 'COMPRADOR' },
      { roleTags: [1] }, { fullName: 123 }, { email: {} }, { city: [] }, { document: 52998224725 }, { personType: 'XX' }];
    for (const extra of badPerson) {
      const r = await api('POST', `${G}/people`, admin, { ...person, ...extra });
      assert.equal(r.status, 422, `POST ${JSON.stringify(extra)}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const created = await ok('POST', `${G}/people`, admin, person);
    for (const extra of badPerson.slice(0, 10)) {
      assert.equal((await api('PATCH', `${G}/people/${created.id}`, admin, extra)).status, 422, `PATCH ${JSON.stringify(extra)}`);
    }

    const badVehicle = [{ uf: 'ZZ' }, { crvNumber: 'N'.repeat(33) }, { crvSecurityCode: 'C'.repeat(33) }, { crvSecurityCode: 99 }, { brand: 7 }, { brand: ' ' },
      { model: null }, { plate: 1234567 }, { version: {} }, { crvType: 'OUTRO' }];
    for (const extra of badVehicle) {
      const r = await api('POST', `${G}/vehicles`, manager, vehicleBody(extra));
      assert.equal(r.status, 422, `POST ${JSON.stringify(extra)}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const v = await newVehicle(api, manager);
    for (const extra of [{ uf: 'ZZ' }, { crvNumber: 'N'.repeat(33) }, { brand: 7 }, { version: {} }]) {
      assert.equal((await api('PATCH', `${G}/vehicles/${v.id}`, manager, { ...extra, reason: REASON })).status, 422, JSON.stringify(extra));
    }

    await toYard(api, manager, v.id);
    const buyer = created;
    for (const extra of [{ nfeExitNumber: '1'.repeat(33) }, { nfeExitNumber: 10 }, { crvNumber: 7 }]) {
      const r = await api('POST', `${G}/vehicles/${v.id}/sale-exit`, admin, sale(buyer.id, nfeKey(9501), extra));
      assert.equal(r.status, 422, `${JSON.stringify(extra)}: ${r.status}`);
    }
  } finally {
    await ctx.close();
  }
});

test('H3 navegador: editar nao grava a placa de outro veiculo da loja; comprovante curto cita o campo', async () => {
  const ctx = await garage('placa');
  try {
    const { ok, api, manager } = ctx;
    const a = await newVehicle(api, manager);
    const b = await newVehicle(api, manager);
    const dup = await api('PATCH', `${G}/vehicles/${b.id}`, manager, { plate: a.plate, reason: REASON });
    assert.equal(dup.status, 409, JSON.stringify(dup.body));
    assert.match(dup.body.error, /Placa já cadastrada/);
    assert.equal((await ok('PATCH', `${G}/vehicles/${b.id}`, manager, { plate: b.plate, color: 'Azul', reason: REASON })).color, 'Azul');

    await toYard(api, manager, a.id);
    await ok('POST', `${G}/vehicles/${a.id}/flag-linked`, manager, { reason: 'Multa apontada', kind: 'DEBITO' });
    const short = await api('POST', `${G}/vehicles/${a.id}/regularize-linked`, manager,
      { source: 'Documento apresentado', proofDate: '2026-01-05', proofDescription: 'curto', hasOpenDebts: false, hasActiveGravame: false });
    assert.equal(short.status, 422);
    assert.match(short.body.error, /^Descrição do comprovante/);
  } finally {
    await ctx.close();
  }
});
