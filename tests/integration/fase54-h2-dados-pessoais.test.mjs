import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import { isValidCpf } from '../../packages/shared-domain/src/value-objects/br-validators.ts';
import {
  checkOptionalReason,
  checkReason,
  maskCpfDocumentFields,
  maskCpfPrivacy,
  maskPersonDocument,
  reasonContainsPersonalDocument,
} from '../../packages/shared-domain/src/personal-data.ts';
import { STORE, key, nfeXml } from './_fiscal-fixtures.mjs';
import { boot, newBuyer, newVehicle, toYard, nfeKey } from './fase53-h1-helpers.mjs';

// H2 do v6: D-70r (lista mascarada, ficha, exportacao pelo servidor), D-87 (Fiscal) e achado 10 (motivo sem documento).

const CPF_A = '52998224725'; // DV valido
const CPF_B = '11144477735'; // DV valido
const NAO_CPF_11 = '12345678900'; // 11 digitos, DV invalido

test('H2 dados pessoais: mascaras puras', () => {
  assert.equal(maskCpfPrivacy(CPF_A), '***.***.247-25');
  assert.equal(maskCpfPrivacy('529.982.247-25'), '***.***.247-25');
  assert.equal(maskCpfPrivacy('123'), '123', 'curto demais volta como veio');
  assert.equal(maskPersonDocument('PF', CPF_A), '***.***.247-25');
  assert.equal(maskPersonDocument('PJ', '11222333000181'), '11222333000181', 'CNPJ e publico');
  const masked = maskCpfDocumentFields({ recipientDocument: CPF_A, issuerDocument: '11222333000181', nota: CPF_A, lista: [{ documento: '529.982.247-25' }] });
  assert.equal(masked.recipientDocument, '***.***.247-25');
  assert.equal(masked.issuerDocument, '11222333000181');
  assert.equal(masked.nota, CPF_A, 'so campos de documento sao mascarados (RENAVAM/chassi nao)');
  assert.equal(masked.lista[0].documento, '***.***.247-25');
});

test('H2 motivo sem documento: 11 ou 14 digitos seguidos (ignorando pontuacao) ou CPF/CNPJ de DV valido sao recusados', () => {
  const recusados = [
    CPF_A, '529.982.247-25', '529 982 247 25', `cliente ${CPF_A} pediu`, NAO_CPF_11, '123.456.789-00',
    '11222333000181', '11.222.333/0001-81', '12.ABC.345/01DE-35', '12345678000199',
  ];
  for (const t of recusados) assert.equal(reasonContainsPersonalDocument(t), true, `deveria recusar: ${t}`);
  const aceitos = ['Venda abaixo do custo por giro lento do estoque', 'Cliente antigo, 3 parcelas, carro de 2021', 'Ano 2021 km 45000 preço 85000', 'Veículo com avaria, 10 dias parado'];
  for (const t of aceitos) assert.equal(reasonContainsPersonalDocument(t), false, `deveria aceitar: ${t}`);
  assert.equal(checkReason('curto', 'Teste').ok, false);
  assert.equal(checkReason('a'.repeat(501), 'Teste').ok, false);
  assert.equal(checkReason(`motivo do cliente ${CPF_A} ok`, 'Teste').ok, false);
  assert.equal(checkReason(undefined, 'Teste').ok, false);
  assert.deepEqual(checkReason('  Giro lento do estoque  ', 'Teste'), { ok: true, reason: 'Giro lento do estoque' });
  assert.deepEqual(checkOptionalReason('', 'Teste'), { ok: true, reason: '' });
  assert.equal(checkOptionalReason(`cpf ${CPF_A}`, 'Teste').ok, false);
});

// varredura do achado 24: sequencia isolada de 11 digitos com DV de CPF valido, EXCLUIDOS os campos de RENAVAM (11 digitos tambem) e a chave NF-e (44)
const hasFullValidCpf = (raw) => {
  const text = raw.replace(/"renavam":"\d*"/gi, '"renavam":""');
  return (text.match(/(?<!\d)\d{11}(?!\d)/g) ?? []).some((d) => isValidCpf(d))
    || (text.match(/(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/g) ?? []).some((d) => isValidCpf(d));
};

test('H2 pessoas (HTTP): lista mascarada para TODOS; ficha com CPF inteiro so para gerente e dono; exportacao so do dono', async () => {
  const { api, baseUrl, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_pes_${stamp}`;
    await activate(tenant);
    const [op, mgr, adm] = [tok(tenant, 'OPERATOR'), tok(tenant, 'FLEET_MANAGER'), tok(tenant, 'ADMIN')];
    const created = await api('POST', '/api/v1/renave-dealer/people', op, { personType: 'PF', document: CPF_A, fullName: 'Pessoa Fisica Teste', roleTags: ['COMPRADOR'] });
    assert.equal(created.status, 201);
    assert.equal(created.body.document, '***.***.247-25', 'a resposta da criacao nao devolve o CPF inteiro');
    const pj = await api('POST', '/api/v1/renave-dealer/people', adm, { personType: 'PJ', document: '11222333000181', fullName: 'Empresa Teste LTDA', roleTags: ['VENDEDOR'] });
    assert.equal(pj.status, 201);
    assert.equal(pj.body.document, '11222333000181');
    const id = created.body.id;

    for (const t of [op, mgr, adm]) {
      const list = await api('GET', '/api/v1/renave-dealer/people', t);
      assert.equal(list.status, 200);
      assert.ok(!hasFullValidCpf(JSON.stringify(list.body)), 'lista sem CPF inteiro para nenhum papel');
      assert.ok(list.body.some((p) => p.document === '***.***.247-25'));
      assert.ok(list.body.some((p) => p.document === '11222333000181'), 'CNPJ inteiro');
    }

    const fichaOp = await api('GET', `/api/v1/renave-dealer/people/${id}`, op);
    assert.equal(fichaOp.status, 200);
    assert.equal(fichaOp.body.document, '***.***.247-25', 'balcao ve mascarado na ficha');
    for (const t of [mgr, adm]) {
      const ficha = await api('GET', `/api/v1/renave-dealer/people/${id}`, t);
      assert.equal(ficha.status, 200);
      assert.equal(ficha.body.document, CPF_A, 'gerente e dono veem inteiro');
    }
    assert.equal((await api('GET', '/api/v1/renave-dealer/people/rnp_naoexiste', adm)).status, 404);

    // exportacao: so ADMIN; CSV montado no servidor, com BOM, ; e documento mascarado
    for (const t of [op, mgr]) {
      const denied = await fetch(`${baseUrl}/api/v1/renave-dealer/people/export`, { headers: { Authorization: `Bearer ${t}` } });
      assert.equal(denied.status, 403);
    }
    const exp = await fetch(`${baseUrl}/api/v1/renave-dealer/people/export`, { headers: { Authorization: `Bearer ${adm}` } });
    assert.equal(exp.status, 200);
    assert.match(exp.headers.get('content-type') ?? '', /text\/csv/);
    const bytes = Buffer.from(await exp.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'BOM UTF-8 para o Excel');
    const csv = bytes.toString('utf8').replace(/^﻿/, '');
    assert.ok(csv.startsWith('Tipo;CPF / CNPJ;'), 'cabecalho em portugues, separador ponto e virgula');
    assert.ok(csv.includes('***.***.247-25') && csv.includes('Pessoa Fisica Teste'));
    assert.ok(!hasFullValidCpf(csv), 'exportacao sem CPF inteiro');
  } finally {
    await close();
  }
});

test('H2 motivo com documento (HTTP): vinculado e preco anunciado recusam 422; motivo limpo passa', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_mot_${stamp}`;
    await activate(tenant);
    const mgr = tok(tenant, 'FLEET_MANAGER');
    const v = await newVehicle(api, mgr);
    await toYard(api, mgr, v.id);
    const L = `/api/v1/renave-dealer/vehicles/${v.id}/listed-price`;
    assert.equal((await api('PUT', L, mgr, { priceCents: 5_000_000, reason: `ajuste pedido pelo cliente ${CPF_A}` })).status, 422);
    assert.equal((await api('PUT', L, mgr, { priceCents: 5_000_000, reason: 'Ajuste pelo giro do estoque' })).status, 200);
    const F = `/api/v1/renave-dealer/vehicles/${v.id}/flag-linked`;
    const bad = await api('POST', F, mgr, { reason: 'cpf do dono 529.982.247-25 com restricao' });
    assert.equal(bad.status, 422);
    assert.match(JSON.stringify(bad.body), /não pode conter CPF, CNPJ, telefone ou outro número longo/);
    assert.ok(!JSON.stringify(bad.body).includes('247'), 'a recusa nao ecoa o documento');
    assert.equal((await api('POST', F, mgr, { reason: 'Restricao superveniente apontada no sistema', kind: 'RESTRICAO' })).status, 200);
  } finally {
    await close();
  }
});

// ---------------- Fiscal (D-87) ----------------
async function bootFiscal() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2-fx-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tok = (tenantId, role) => signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@h2.local`, name: role, cnpj: STORE });
  const api = async (method, p, token, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { api, tok, close: () => new Promise((r) => server.close(r)) };
}

test('H2 Fiscal (HTTP): CPF de pessoa fisica mascarado para OPERATOR em listagem, ficha e importacao; gerente e dono veem inteiro', async () => {
  const { api, tok, close } = await bootFiscal();
  try {
    const tenant = `tnt_h2_fiscal_${Date.now()}`;
    const [op, mgr, adm] = [tok(tenant, 'OPERATOR'), tok(tenant, 'FLEET_MANAGER'), tok(tenant, 'ADMIN')];
    const k = key('55', 7001);
    const xml = nfeXml(k).replace(/<dest><CNPJ>\d+<\/CNPJ>/, `<dest><CPF>${CPF_A}</CPF>`);
    // OPERATOR nao importa; o gerente importa
    assert.equal((await api('POST', '/api/v1/fiscal/documents/import-xml', op, { files: [{ name: 'a.xml', xml }] })).status, 403);
    const imp = await api('POST', '/api/v1/fiscal/documents/import-xml', mgr, { files: [{ name: 'a.xml', xml }] });
    assert.equal(imp.status, 200, JSON.stringify(imp.body).slice(0, 300));
    assert.equal(imp.body.resultados[0].documento.recipientDocument, CPF_A, 'gerente ve inteiro');

    const listOp = await api('GET', '/api/v1/fiscal/documents', op);
    assert.equal(listOp.status, 200);
    const docOp = listOp.body.items?.[0] ?? listOp.body.documentos?.[0] ?? listOp.body.data?.[0];
    const jsonOp = JSON.stringify(listOp.body);
    assert.ok(docOp, 'a lista traz o documento');
    assert.ok(!jsonOp.includes(CPF_A), 'OPERATOR nao recebe o CPF inteiro na lista');
    assert.ok(jsonOp.includes('***.***.247-25'));
    const fichaOp = await api('GET', `/api/v1/fiscal/documents/${docOp.id}`, op);
    assert.equal(fichaOp.status, 200);
    assert.ok(!JSON.stringify(fichaOp.body).includes(CPF_A), 'OPERATOR nao recebe o CPF inteiro na ficha');

    for (const t of [mgr, adm]) {
      const list = await api('GET', '/api/v1/fiscal/documents', t);
      assert.ok(JSON.stringify(list.body).includes(CPF_A), 'gerente e dono veem o CPF inteiro');
    }
    // conciliacao tambem passa pelo mesmo filtro
    const rec = await api('GET', '/api/v1/fiscal/reconciliation', op);
    assert.equal(rec.status, 200);
    assert.ok(!JSON.stringify(rec.body).includes(CPF_A));
    // CNPJ segue inteiro para o operador (e publico)
    assert.ok(JSON.stringify(listOp.body).includes(STORE), 'CNPJ do emitente inteiro');
  } finally {
    await close();
  }
});

test('H2 varredura (HTTP): nenhuma resposta da garagem nem do Fiscal entrega CPF de DV valido ao OPERATOR', async () => {
  const { api, tok, stamp, activate, close } = await boot();
  try {
    const tenant = `tnt_h2_var_${stamp}`;
    await activate(tenant);
    const [op, mgr] = [tok(tenant, 'OPERATOR'), tok(tenant, 'FLEET_MANAGER')];
    const buyer = await newBuyer(api, mgr); // CPF 52998224725 (DV valido)
    const v = await newVehicle(api, mgr);
    await toYard(api, mgr, v.id);
    const sold = await api('POST', `/api/v1/renave-dealer/vehicles/${v.id}/sale-exit`, mgr, {
      buyerPersonId: buyer.id, saleValueCents: 5_000_000, nfeExitNumber: '1', nfeExitKey: nfeKey(7101),
    });
    assert.equal(sold.status, 200, JSON.stringify(sold.body));
    const respostas = [];
    for (const p of ['overview', 'people', `people/${buyer.id}`, 'electronic-book', 'book', 'book/export', 'panel?from=2026-01-01&to=2026-12-31', 'panel/vehicles', 'panel-settings']) {
      const r = await api('GET', `/api/v1/renave-dealer/${p}`, op);
      assert.equal(r.status, 200, p);
      respostas.push(JSON.stringify(r.body));
    }
    respostas.push(JSON.stringify(sold.body));
    for (const p of ['documents', 'reconciliation', 'rules']) {
      const r = await api('GET', `/api/v1/fiscal/${p}`, op);
      assert.equal(r.status, 200, p);
      respostas.push(JSON.stringify(r.body));
    }
    const nasRespostas = respostas.join('\n');
    assert.ok(!hasFullValidCpf(nasRespostas), 'zero CPF de DV valido completo nas respostas do OPERATOR');
    // (a venda feita pelo gerente nao e do OPERATOR: o corpo da venda traz so o id do comprador)
    assert.ok(!nasRespostas.includes('52998224725'));
  } finally {
    await close();
  }
});
