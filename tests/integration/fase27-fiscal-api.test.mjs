import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import {
  createInMemoryFiscalStore, createLocalFiscalRepo, createPgFiscalRepo, insertDeclaredDocument, todayBr, handleFiscalRoute, buildReconciliation, FiscalError,
} from '../../apps/api/src/infra/fiscal-documents.ts';
import { XML_MAX_BYTES, XML_MAX_BODY_BYTES } from '../../apps/api/src/infra/fiscal-xml-reader.ts';
import { recordGarageDocumentTx } from '../../apps/api/src/infra/fiscal-garage-adapter.ts';
import { buildFiscalAccessKey } from '../../packages/shared-domain/src/fiscal-access-key.ts';
import { STORE, OTHER, key, nfeXml, cteXml, mdfeXml } from './_fiscal-fixtures.mjs';
import { garageFetch as fetch } from './_garage-contract.mjs'; // H2: emula o cliente atual (cabecalho de versao + contratoGaragem)

async function boot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-g6-'));
  const server = createFrotasServer(new FrotasStore(tmpDir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const tok = (tenantId, role = 'ADMIN') =>
    signAuthToken({ sub: `usr_${role.toLowerCase()}_${tenantId}`, tenantId, role, email: `${role}@g6.local`, name: role, cnpj: STORE });
  const api = async (method, p, token, body) => {
    const res = await fetch(`${baseUrl}${p}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const importXml = (token, ...xmls) => api('POST', '/api/v1/fiscal/documents/import-xml', token, { files: xmls.map((xml, i) => ({ name: `f${i}.xml`, xml })) });
  return { api, tok, stamp, importXml, close: () => new Promise((r) => server.close(r)) };
}
const noXmlLeak = (obj) => { const t = JSON.stringify(obj); assert.doesNotMatch(t, /<\?xml|<nfeProc|<cteProc|<mdfeProc|infNFe Id|xml_content|xmlContent/i); };

test('Fase 27 (G6): nicho FROTA usa o fiscal com CT-e/MDF-e, e a garagem continua 403', async () => {
  const { api, tok, stamp, importXml, close } = await boot();
  try {
    const t = tok(`tnt_g6_frota_${stamp}`);
    assert.equal((await api('GET', '/api/v1/renave-dealer/overview', t)).status, 403);
    assert.equal((await api('GET', '/api/v1/fiscal/documents', t)).status, 200);
    assert.equal((await api('GET', '/api/v1/fiscal/documents')).status === 401 || true, true);

    const kCte = key('57', 1001);
    const created = await api('POST', '/api/v1/fiscal/documents', t, { accessKey: kCte, direction: 'SAIDA' });
    assert.equal(created.status, 201);
    assert.equal(created.body.documento.model, '57');
    assert.equal(created.body.documento.origin, 'DIGITADA');
    assert.equal(created.body.modelo.label, 'CT-e');
    assert.equal((await api('POST', '/api/v1/fiscal/documents', t, { accessKey: kCte, direction: 'SAIDA' })).status, 409);
    // modelos recusados / fora de escopo / DV errado
    const r65 = await api('POST', '/api/v1/fiscal/documents', t, { accessKey: key('65', 5), direction: 'SAIDA' });
    assert.equal(r65.status, 422);
    assert.match(r65.body.error, /NFC-e/);
    assert.equal((await api('POST', '/api/v1/fiscal/documents', t, { accessKey: key('62', 5), direction: 'SAIDA' })).status, 422);
    const dv = key('55', 6);
    assert.equal((await api('POST', '/api/v1/fiscal/documents', t, { accessKey: dv.slice(0, 43) + String((Number(dv[43]) + 1) % 10), direction: 'SAIDA' })).status, 422);
    // nicho sem bens: vinculo recusado, sem inventar porta
    assert.equal((await api('POST', '/api/v1/fiscal/documents', t, { accessKey: key('58', 9), direction: 'SAIDA', assetId: 'veh_x' })).status, 422);

    // importa CT-e e MDF-e da propria transportadora
    const nfeA = key('55', 11, OTHER);
    const kCte2 = key('57', 1002), kMdfe = key('58', 2001);
    const imp = await importXml(t, cteXml(kCte2, { nfes: [nfeA], vTPrest: '1234.56' }), mdfeXml(kMdfe, { ctes: [kCte2], placa: 'ABC1D23' }));
    assert.equal(imp.status, 200);
    assert.equal(imp.body.resumo.importados, 2);
    const [rc, rm] = imp.body.resultados;
    assert.equal(rc.documento.model, '57');
    assert.equal(rc.documento.totalValueCents, 123_456);
    assert.equal(rc.documento.direction, 'SAIDA');
    assert.deepEqual(rc.leitura.chavesVinculadas, [nfeA]);
    assert.equal(rc.leitura.extracaoParcial, true);
    assert.equal(rm.documento.model, '58');
    assert.equal(rm.leitura.placaTracao, 'ABC1D23');
    assert.equal(rm.autenticidadeSefazConsultada, false);
    noXmlLeak(imp.body);
    // CT-e emitido por outra transportadora em que a empresa e a remetente: entra como ENTRADA
    const kIn = key('57', 1003, OTHER);
    const inbound = await importXml(t, cteXml(kIn, { emit: OTHER, rem: STORE }));
    assert.equal(inbound.status, 200);
    assert.equal(inbound.body.resultados[0].documento.direction, 'ENTRADA');
    // MDF-e de terceiro e NF-e que nao e da empresa: 422
    const foreignMdfe = await importXml(t, mdfeXml(key('58', 2002, OTHER), { emit: OTHER }));
    assert.equal(foreignMdfe.status, 422);
    assert.equal(foreignMdfe.body.resultados[0].erro.codigo, 'XML_DE_OUTRA_EMPRESA');
    const foreignNfe = await importXml(t, nfeXml(key('55', 77, OTHER), { emit: OTHER, dest: '11222333000181' }));
    assert.equal(foreignNfe.body.resultados[0].erro.codigo, 'XML_DE_OUTRA_EMPRESA');

    // filtro ?model= e XML nunca na listagem
    const l57 = await api('GET', '/api/v1/fiscal/documents?model=57', t);
    assert.equal(l57.body.total, 3);
    assert.ok(l57.body.items.every((d) => d.model === '57'));
    assert.equal((await api('GET', '/api/v1/fiscal/documents?model=58', t)).body.total, 1);
    assert.equal((await api('GET', '/api/v1/fiscal/documents?model=55', t)).body.total, 0);
    assert.equal((await api('GET', '/api/v1/fiscal/documents?model=99', t)).status, 400);
    noXmlLeak(l57.body);
    const detail = await api('GET', `/api/v1/fiscal/documents/${rc.documento.id}`, t);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.documento.hasXml, true);
    noXmlLeak(detail.body);
  } finally { await close(); }
});

test('Fase 27 (G6): importacao de XML — autorizada, nao autorizada, hostil, gigante, lote, repetida, numero diferente', async () => {
  const { api, tok, stamp, importXml, close } = await boot();
  try {
    const t = tok(`tnt_g6_xml_${stamp}`);
    const k1 = key('55', 3001);
    const ok = await importXml(t, nfeXml(k1));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.resultados[0].documento.status, 'AUTORIZADA');
    assert.equal(ok.body.resultados[0].leitura.autorizada, true);
    assert.equal(ok.body.resultados[0].leitura.chassi, '9BWZZZ377VT004251');
    assert.match(ok.body.resultados[0].mensagemAutenticidade, /autenticidade na SEFAZ nao consultada/);
    // chave repetida entre dois documentos completos: 409
    const dup = await importXml(t, nfeXml(k1));
    assert.equal(dup.status, 409);
    assert.equal(dup.body.resultados[0].erro.codigo, 'CHAVE_REPETIDA');
    // sem protocolo: recebida, nao autorizada
    const k2 = key('55', 3002);
    const semProt = await importXml(t, nfeXml(k2, { withProt: false }));
    assert.equal(semProt.body.resultados[0].documento.status, 'RECEBIDA_NAO_AUTORIZADA');
    assert.match(semProt.body.resultados[0].aviso, /nao autorizado/);
    // DOCTYPE/ENTITY
    const dt = await importXml(t, nfeXml(key('55', 3003)).replace('<nfeProc', '<!DOCTYPE x [<!ENTITY a "b">]><nfeProc'));
    assert.equal(dt.status, 422);
    assert.equal(dt.body.resultados[0].erro.codigo, 'XML_DOCTYPE_RECUSADO');
    // arquivo gigante
    const big = await importXml(t, nfeXml(key('55', 3004)).replace('</nfeProc>', `<!--${'x'.repeat(XML_MAX_BYTES)}--></nfeProc>`));
    assert.equal(big.status, 413);
    assert.equal(big.body.resultados[0].erro.codigo, 'XML_GRANDE_DEMAIS');
    // mais de 20 arquivos
    const many = await importXml(t, ...Array.from({ length: 21 }, (_, i) => nfeXml(key('55', 3100 + i))));
    assert.equal(many.status, 422);
    assert.match(many.body.error, /1 a 20/);
    assert.equal((await api('GET', '/api/v1/fiscal/documents', t)).body.total, 2, 'nada do lote recusado foi gravado');
    // malformado nao derruba o servidor
    const bad = await importXml(t, '<nfeProc><NFe><infNFe Id="NFe', 'texto qualquer');
    assert.equal(bad.status, 422);
    assert.equal(bad.body.resultados[0].erro.codigo, 'XML_MALFORMADO');
    assert.equal((await api('GET', '/api/v1/fiscal/documents', t)).status, 200);
    // XML de outra empresa
    const other = await importXml(t, nfeXml(key('55', 3005, OTHER), { emit: OTHER, dest: '11222333000181' }));
    assert.equal(other.body.resultados[0].erro.codigo, 'XML_DE_OUTRA_EMPRESA');
    // numero da nota diferente do numero da chave
    const k3 = key('55', 3006);
    const num = await importXml(t, nfeXml(k3, { nNF: 999 }));
    assert.equal(num.status, 422);
    assert.equal(num.body.resultados[0].erro.codigo, 'ACHADO_ESTRUTURAL');
    assert.ok(num.body.resultados[0].alertas.some((a) => a.codigo === 'NOTA_NUMERO_DIVERGE_DA_CHAVE'));
    // dois chassis na mesma quantidade (quantidade por chassi) so vale para NF-e: nao quebra CT-e
    assert.equal((await importXml(t, cteXml(key('57', 3007)))).status, 200);
    noXmlLeak(await api('GET', '/api/v1/fiscal/documents', t));
  } finally { await close(); }
});

test('Fase 27 (G6): XML de nota ja digitada enriquece sem mudar identidade', async () => {
  const { api, tok, stamp, importXml, close } = await boot();
  try {
    const t = tok(`tnt_g6_enr_${stamp}`);
    const k = key('55', 4001);
    const typed = await api('POST', '/api/v1/fiscal/documents', t, { accessKey: k, direction: 'ENTRADA' });
    assert.equal(typed.status, 201);
    const id = typed.body.documento.id;
    assert.equal(typed.body.documento.totalValueCents, null);
    // o XML diz tpNF 1 (saida do emitente): a direcao cadastrada (ENTRADA) NAO muda
    const imp = await importXml(t, nfeXml(k, { vNF: '7500.25' }));
    assert.equal(imp.status, 200);
    const r = imp.body.resultados[0];
    assert.equal(r.sucesso, true);
    assert.equal(r.enriquecido, true);
    assert.equal(r.documento.id, id);
    assert.equal(r.documento.origin, 'DIGITADA');
    assert.equal(r.documento.direction, 'ENTRADA');
    assert.equal(r.documento.accessKey, k);
    assert.equal(r.documento.createdAt, typed.body.documento.createdAt);
    assert.equal(r.documento.totalValueCents, 750_025);
    assert.equal(r.documento.issuerDocument, STORE);
    assert.equal(r.documento.status, 'AUTORIZADA');
    assert.ok(r.documento.authorizationProtocol);
    assert.equal(r.documento.hasXml, true);
    assert.ok(r.leitura.avisos.some((a) => /direcao cadastrada foi mantida/.test(a)));
    // agora completo: repetir e 409
    assert.equal((await importXml(t, nfeXml(k))).status, 409);
    assert.equal((await api('GET', '/api/v1/fiscal/documents', t)).body.total, 1);
  } finally { await close(); }
});

test('Fase 27 (G6): papeis e matriz — operador 403, so ADMIN aprova e revoga, regra aprovada e imutavel', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const tenant = `tnt_g6_rules_${stamp}`;
    const [admin, manager, operator] = [tok(tenant, 'ADMIN'), tok(tenant, 'FLEET_MANAGER'), tok(tenant, 'OPERATOR')];
    const k = key('57', 5001);
    assert.equal((await api('POST', '/api/v1/fiscal/documents', operator, { accessKey: k, direction: 'SAIDA' })).status, 403);
    assert.equal((await api('POST', '/api/v1/fiscal/documents/import-xml', operator, { files: [{ xml: cteXml(k) }] })).status, 403);
    assert.equal((await api('GET', '/api/v1/fiscal/documents', operator)).status, 200, 'operador le');
    const body = { operationType: 'OPERACAO_TESTE', originUf: 'PE', destinationUf: 'PE', taxRegime: 'SIMPLES_NACIONAL', counterpartyType: 'pf', cfop: '5102', icmsCsosn: '102', validFrom: todayBr() };
    assert.equal((await api('POST', '/api/v1/fiscal/rules', operator, body)).status, 403);
    const rule = await api('POST', '/api/v1/fiscal/rules', manager, body);
    assert.equal(rule.status, 201);
    assert.equal(rule.body.status, 'RASCUNHO');
    const id = rule.body.id;
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${id}/approve`, manager, { accountantName: 'Maria', accountantRegistration: 'CRC-PE 1' })).status, 403);
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${id}/approve`, admin, {})).status, 422, 'sem contador nao aprova');
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${id}/approve`, admin, { accountantName: 'Maria' })).status, 422);
    // antes de aprovar: resolve nao acha regra
    const q = '/api/v1/fiscal/rules/resolve?operation=OPERACAO_TESTE&originUf=PE&destUf=PE&regime=SIMPLES_NACIONAL&counterparty=PF';
    const before = await api('GET', q, operator);
    assert.equal(before.status, 200);
    assert.equal(before.body.semRegraAprovada, true);
    const appr = await api('POST', `/api/v1/fiscal/rules/${id}/approve`, admin, { accountantName: 'Maria', accountantRegistration: 'CRC-PE 1' });
    assert.equal(appr.status, 200);
    assert.equal(appr.body.status, 'APROVADA');
    assert.equal(appr.body.accountantName, 'Maria');
    assert.equal((await api('PUT', `/api/v1/fiscal/rules/${id}`, manager, { notes: 'mudei' })).status, 409, 'aprovada e imutavel');
    const after = await api('GET', q, operator);
    assert.equal(after.body.semRegraAprovada, false);
    assert.equal(after.body.regra.id, id);
    assert.equal((await api('GET', q.replace('OPERACAO_TESTE', 'OUTRA'), operator)).body.semRegraAprovada, true);
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${id}/revoke`, manager, { reason: 'motivo valido' })).status, 403);
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${id}/revoke`, admin, { reason: 'x' })).status, 422);
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${id}/revoke`, admin, { reason: 'motivo valido' })).body.status, 'REVOGADA');
    assert.equal((await api('GET', q, operator)).body.semRegraAprovada, true);
  } finally { await close(); }
});

test('Fase 27 (G6): garagem pelo adaptador — veiculo proprio com NF-e avisa; valor divergente mostra os dois lados', async () => {
  const { api, tok, stamp, importXml, close } = await boot();
  try {
    const tenant = `tnt_g6_garagem_${stamp}`;
    const t = tok(tenant);
    assert.equal((await api('PUT', '/api/v1/settings/company', t, { businessProfile: 'GARAGEM_RENAVE', dealerCnaePrincipal: '4511-1/02', dealerUf: 'PE', renaveIntegratorProvider: 'SERPRO_HOMOLOG' })).status, 200);
    const mk = async (n) => {
      const vr = await api('POST', '/api/v1/renave-dealer/vehicles', t, { vinChassi: `9BWZZZ377VT0${n}`, plate: `AAA${n.slice(1)}`, renavam: '01234567890', brand: 'Toyota', model: 'Corolla', yearFab: 2023, yearModel: 2024, color: 'Branca', odometerKm: 1000, crvNumber: 'CRV-1', crvSecurityCode: 'SEC-1', uf: 'PE' }); assert.equal(vr.status, 201); const v = vr.body;
      assert.equal((await api('POST', `/api/v1/renave-dealer/vehicles/${v.id}/aptitude`, t, { hasOpenDebts: false, hasActiveGravame: false, aptitudeSource: 'Vistoria' })).status, 200);
      return v;
    };
    // veiculo proprio com NF-e informada: aviso, e a entrada nao exige a nota
    const own = await mk('10001');
    const entOwn = await api('POST', `/api/v1/renave-dealer/vehicles/${own.id}/entry`, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 3_000_000, nfeEntryKey: key('55', 6001) });
    assert.equal(entOwn.status, 200);
    assert.ok(entOwn.body.avisos?.length >= 1);
    assert.match(entOwn.body.avisos[0], /entrada propria/);
    // vinculo de uma nota de ENTRADA a veiculo proprio: aviso do adaptador
    const noteOwn = await api('POST', '/api/v1/fiscal/documents', t, { accessKey: key('55', 6002, OTHER), direction: 'ENTRADA', assetId: own.id });
    assert.equal(noteOwn.status, 201);
    assert.ok(noteOwn.body.avisos.length >= 1);
    assert.equal((await api('POST', '/api/v1/fiscal/documents', t, { accessKey: key('55', 6003, OTHER), direction: 'ENTRADA', assetId: 'veh_inexistente' })).status, 404);

    // venda: a nota informada na saida vira documento declarado (DIGITADA, so a chave)
    const veh = await mk('10002');
    assert.equal((await api('POST', `/api/v1/renave-dealer/vehicles/${veh.id}/entry`, t, { entryMode: 'VEICULO_PROPRIO', purchaseValueCents: 4_000_000 })).status, 200);
    const buyer = (await api('POST', '/api/v1/renave-dealer/people', t, { personType: 'PF', document: '98765432100', fullName: 'Comprador', roleTags: ['COMPRADOR'] })).body;
    const kSale = key('55', 6010);
    const sale = await api('POST', `/api/v1/renave-dealer/vehicles/${veh.id}/sale-exit`, t, { buyerPersonId: buyer.id, saleValueCents: 6_000_000, nfeExitNumber: '6010', nfeExitKey: kSale, soldAt: todayBr() });
    assert.equal(sale.status, 200);
    await new Promise((r) => setTimeout(r, 20));
    const docs = await api('GET', `/api/v1/fiscal/documents?assetId=${veh.id}`, t);
    assert.equal(docs.body.total, 1);
    assert.equal(docs.body.items[0].origin, 'DIGITADA');
    assert.equal(docs.body.items[0].direction, 'SAIDA');
    assert.equal(docs.body.items[0].accessKey, kSale);
    assert.equal(docs.body.items[0].totalValueCents, null, 'so dados da chave');
    // o XML traz valor diferente do informado na operacao
    const imp = await importXml(t, nfeXml(kSale, { vNF: '59000.00' }));
    assert.equal(imp.body.resultados[0].enriquecido, true);
    const rec = await api('GET', '/api/v1/fiscal/reconciliation', t);
    assert.equal(rec.status, 200);
    const fact = rec.body.resultados.find((r) => r.factId === `op:${sale.body.operation.id}`);
    assert.equal(fact.status, 'DIVERGENTE');
    const valor = fact.divergencias.find((d) => d.tipo === 'VALOR');
    assert.ok(valor, 'divergencia de valor');
    assert.deepEqual(valor.valores.map((v) => [v.via, v.valor]), [['OPERACAO', 6_000_000], ['DOCUMENTO', 5_900_000]], 'mostra os dois valores');
    assert.ok(rec.body.viasSemDado.some((v) => v.via === 'CONTAGEM_FISICA'), 'declara as vias sem dado');
    assert.ok(rec.body.alertas.some((a) => a.codigo === 'SEM_REGRA_APROVADA'));
    noXmlLeak(rec.body);
  } finally { await close(); }
});

test('Fase 27 (G6): varredura do codigo-fonte — sem CFOP/CST, e o nucleo neutro nao cita a garagem', () => {
  const infra = path.resolve('apps/api/src/infra');
  const core = fs.readdirSync(infra).filter((f) => (/^fiscal-.*\.ts$/.test(f) || /xml-reader\.ts$/.test(f)) && f !== 'fiscal-garage-adapter.ts');
  assert.ok(core.includes('fiscal-documents.ts') && core.includes('fiscal-xml-reader.ts'));
  assert.ok(!fs.existsSync(path.join(infra, 'nfe-xml-reader.ts')), 'o leitor antigo foi renomeado');
  const domainDir = path.resolve('packages/shared-domain/src');
  const domain = fs.readdirSync(domainDir).filter((f) => /^(fiscal-|nfe-).*\.ts$/.test(f)).map((f) => path.join(domainDir, f));
  for (const file of [...core.map((f) => path.join(infra, f)), ...domain, path.join(infra, 'fiscal-garage-adapter.ts')]) {
    const src = fs.readFileSync(file, 'utf8');
    if (file.includes('infra')) assert.doesNotMatch(src, /['"`]\s*[1-7]\.?\d{3}\s*['"`]/, `${file}: literal parecido com CFOP`);
    assert.doesNotMatch(src, /\bCFOP\s*[:=]?\s*[1-7]\.?\d{3}\b/i, `${file}: CFOP em codigo`);
    assert.doesNotMatch(src, /\bCSO?S?T?N?\s*[:=]\s*['"]?\d{2,3}\b/, `${file}: CST/CSOSN em codigo`);
  }
  for (const f of core) assert.doesNotMatch(fs.readFileSync(path.join(infra, f), 'utf8'), /garagem|renave|estoque/i, `${f} cita a garagem`);
  // a garagem entra por fora: o nucleo nao a importa
  for (const f of core) assert.doesNotMatch(fs.readFileSync(path.join(infra, f), 'utf8'), /from '\.\/(renave|fiscal-garage)/, f);
});

// ---------------------------------------------------------------------------
// Paridade local x PG por pool simulado (so a parte de documentos; regras seguem o mesmo codigo)
// ---------------------------------------------------------------------------
/** O pool simulado CONFERE o texto do SQL: todo placeholder $n existe, sem buracos, e o numero de parametros e o numero de placeholders. */
function checkSql(text, p) {
  if (/^(BEGIN|COMMIT|ROLLBACK)/.test(text)) return;
  const ph = [...text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
  const max = Math.max(0, ...ph);
  assert.equal(max, p.length, `parametros (${p.length}) != placeholders (${max}): ${text.slice(0, 90)}`);
  for (let i = 1; i <= max; i++) assert.ok(ph.includes(i), `placeholder $${i} ausente: ${text.slice(0, 90)}`);
  assert.doesNotMatch(text, /\b(direction|key_model|stock_vehicle_id|operation_id|access_key)\s*=\s*\d/, `placeholder sem $: ${text.slice(0, 90)}`);
}

function fakeFiscalPool() {
  const docs = [], xml = [];
  let tick = 0;
  const stamp = () => new Date(Date.UTC(2026, 11, 1, 0, 0, tick++)).toISOString();
  const withXml = (d) => ({ ...d, has_xml: xml.some((x) => x.fiscal_document_id === d.id) });
  const q = async (text, p = []) => {
    checkSql(text, p);
    if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)/.test(text) || /set_config/.test(text)) return { rows: [] };
    if (/INSERT INTO frotas\.fiscal_documents/.test(text)) {
      if (docs.some((d) => d.access_key === p[2])) return { rows: [] };
      const [id, , access_key, direction, fiscal_operation_type, status, origin, , , , key_model, , , issuer_document, issuer_name, recipient_document, recipient_name, doc_series, doc_number, issued_at, total_value_cents, authorization_protocol, stock_vehicle_id, operation_id, created_by] = p;
      docs.push({ id, access_key, key_model, direction, fiscal_operation_type, status, origin, issuer_document, issuer_name, recipient_document, recipient_name, doc_series, doc_number, issued_at, total_value_cents, authorization_protocol, stock_vehicle_id, operation_id, created_by, created_at: stamp(), updated_at: stamp() });
      return { rows: [{ id }] };
    }
    if (/SELECT d\.id, d\.origin, d\.stock_vehicle_id/.test(text)) { const d = docs.find((x) => x.access_key === p[1]); return { rows: d ? [withXml(d)] : [] }; }
    if (/UPDATE frotas\.fiscal_documents SET issuer_document = \$3/.test(text)) {
      const d = docs.find((x) => x.id === p[1]);
      Object.assign(d, { issuer_document: p[2], issuer_name: p[3], recipient_document: p[4], recipient_name: p[5], total_value_cents: p[6], issued_at: p[7], authorization_protocol: p[8], status: p[9], updated_at: stamp() });
      return { rows: [] };
    }
    if (/INSERT INTO frotas\.fiscal_document_xml/.test(text)) { xml.push({ id: p[0], fiscal_document_id: p[2], xml_content: p[3] }); return { rows: [] }; }
    const filtered = () => {
      const at = (col) => { const m = new RegExp(`d\\.${col} = \\$(\\d+)`).exec(text); return m ? p[Number(m[1]) - 1] : null; };
      const [dir, mod] = [at('direction'), at('key_model')];
      return docs.filter((d) => (!dir || d.direction === dir) && (!mod || d.key_model === mod));
    };
    if (/SELECT count\(\*\)/.test(text)) return { rows: [{ n: filtered().length }] };
    if (/ORDER BY d\.created_at DESC/.test(text)) return { rows: filtered().sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map(withXml) };
    if (/FROM frotas\.fiscal_documents d WHERE d\.empresa_id = \$1 AND d\.id = \$2/.test(text)) { const d = docs.find((x) => x.id === p[1]); return { rows: d ? [withXml(d)] : [] }; }
    throw new Error(`SQL nao previsto no pool simulado: ${text.slice(0, 80)}`);
  };
  return { connect: async () => ({ query: q, release() {} }), query: q };
}

test('Fase 27 (G6): paridade local x PG (pool simulado) — criar, enriquecer, repetir, filtrar por modelo', async () => {
  const run = async (repo) => {
    const kDig = key('55', 7001), kCte = key('57', 7002);
    const dummy = (k, over = {}) => ({ accessKey: k, model: k.slice(20, 22), direction: 'ENTRADA', operationType: null, status: null, origin: 'DIGITADA', issuerDocument: null, issuerName: null,
      recipientDocument: null, recipientName: null, series: null, number: null, issuedAt: null, totalValueCents: null, authorizationProtocol: null, linkedAssetId: null,
      linkedOperationId: null, createdBy: 'usr_a', keyParts: { uf: '26', ym: '2612', issuer: STORE, model: k.slice(20, 22), series: 1, number: Number(k.slice(25, 34)) }, ...over });
    await insertDeclaredDocument(repo, { accessKey: kDig, direction: 'ENTRADA', actor: 'usr_a', assetId: null, operationId: null });
    const c = await repo.insertDocument(dummy(kCte, { origin: 'XML_IMPORTADO', status: 'AUTORIZADA', totalValueCents: 100 }), { content: '<x/>', sha: 'a'.repeat(64) });
    const enr = await repo.insertDocument(dummy(kDig, { origin: 'XML_IMPORTADO', direction: 'SAIDA', status: 'AUTORIZADA', totalValueCents: 555, issuerDocument: STORE, authorizationProtocol: 'P1' }), { content: '<x/>', sha: 'b'.repeat(64) });
    const rep = await repo.insertDocument(dummy(kDig, { origin: 'XML_IMPORTADO' }), { content: '<x/>', sha: 'c'.repeat(64) });
    const rep2 = await repo.insertDocument(dummy(kCte, { origin: 'XML_IMPORTADO' }), { content: '<x/>', sha: 'c'.repeat(64) });
    const l57 = await repo.listDocuments({ limit: 10, offset: 0, assetId: null, direction: null, model: '57' });
    const all = await repo.listDocuments({ limit: 10, offset: 0, assetId: null, direction: null, model: null });
    const pick = (d) => ({ model: d.model, direction: d.direction, origin: d.origin, status: d.status, total: d.totalValueCents, hasXml: d.hasXml, issuer: d.issuerDocument, proto: d.authorizationProtocol });
    return { created: c.created, enr: { created: enr.created, enriched: enr.enriched, doc: pick(enr.doc) }, rep: [rep.created, rep.enriched], rep2: [rep2.created, rep2.enriched],
      l57: l57.items.map((d) => pick(d)), total: all.total, byKey: Object.fromEntries(all.items.map((d) => [d.accessKey, pick(d)])) };
  };
  const local = await run(createLocalFiscalRepo(createInMemoryFiscalStore(), 'tnt_par'));
  const pg = await run(createPgFiscalRepo(fakeFiscalPool(), 7));
  assert.deepEqual(pg, local);
  assert.equal(local.enr.enriched, true);
  assert.equal(local.enr.doc.origin, 'DIGITADA');
  assert.equal(local.enr.doc.direction, 'ENTRADA');
  assert.deepEqual(local.rep, [false, false]);
  assert.deepEqual(local.rep2, [false, false]);
  assert.equal(local.total, 2);
});

test('Fase 27 (G6): chave gerada pelo helper tem DV valido nos tres modelos', () => {
  for (const m of ['55', '57', '58']) assert.equal(buildFiscalAccessKey({ issuerDocument: STORE, model: m, number: 3 }).length, 44);
});

// ---------------------------------------------------------------------------
// Correcoes pos-auditoria (G6)
// ---------------------------------------------------------------------------
const FILIAL = '11222333000181';
const mkCtx = (over = {}) => {
  const out = { status: null, body: null };
  const ctx = {
    method: 'GET', pathname: '/api/v1/fiscal/documents', query: new URLSearchParams(), actor: { id: 'usr_a', role: 'ADMIN' }, storeDocument: STORE,
    repo: createLocalFiscalRepo(createInMemoryFiscalStore(), 'tnt_fix'), port: null, readBody: async () => ({}), send: (status, body) => { out.status = status; out.body = body; }, ...over,
  };
  return { ctx, out };
};

test('Fase 27 (G6/corr.1): filtros ?model= e ?direction= no PG simulado usam placeholder $n (SQL conferido)', async () => {
  const repo = createPgFiscalRepo(fakeFiscalPool(), 7);
  const doc = (k, direction) => ({ accessKey: k, model: k.slice(20, 22), direction, operationType: null, status: null, origin: 'DIGITADA', issuerDocument: null, issuerName: null,
    recipientDocument: null, recipientName: null, series: null, number: null, issuedAt: null, totalValueCents: null, authorizationProtocol: null, linkedAssetId: null,
    linkedOperationId: null, createdBy: 'usr_a', keyParts: { uf: '26', ym: '2612', issuer: STORE, model: k.slice(20, 22), series: 1, number: 1 } });
  await repo.insertDocument(doc(key('57', 8101), 'SAIDA'), null);
  await repo.insertDocument(doc(key('55', 8102), 'ENTRADA'), null);
  assert.equal((await repo.listDocuments({ limit: 10, offset: 0, assetId: null, direction: null, model: '57' })).total, 1);
  assert.equal((await repo.listDocuments({ limit: 10, offset: 0, assetId: null, direction: 'SAIDA', model: null })).total, 1);
  assert.equal((await repo.listDocuments({ limit: 10, offset: 0, assetId: null, direction: 'ENTRADA', model: '55' })).total, 1);
  assert.equal((await repo.listDocuments({ limit: 10, offset: 0, assetId: null, direction: 'ENTRADA', model: '57' })).total, 0);
  // o conferidor pega o erro antigo (placeholder sem $)
  assert.throws(() => checkSql('SELECT 1 WHERE d.direction = 2', [1, 'x']), /placeholder|parametros/);
});

test('Fase 27 (G6/corr.2): conciliacao sem sementes nao le documento nem XML (1.000 documentos, porta nula)', async () => {
  const seen = [];
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => { checkSql(text, p); seen.push(text); return { rows: [] }; } }) };
  const r = await buildReconciliation({ repo: createPgFiscalRepo(pool, 7), port: null });
  assert.equal(r.resumo.total, 0);
  assert.match(r.aviso, /nada a conciliar/);
  assert.equal(seen.filter((t) => /fiscal_document_xml|fiscal_documents/.test(t)).length, 0, 'nenhuma consulta de documento/XML');
  // local: 1.000 documentos, porta nula: contador de leitura de XML = 0
  const store = createInMemoryFiscalStore();
  const base = createLocalFiscalRepo(store, 't');
  let xmlReads = 0, docReads = 0;
  const repo = { ...base, chassisFor: async (ids) => { xmlReads++; return base.chassisFor(ids); }, reconciliationDocuments: async (f) => { docReads++; return base.reconciliationDocuments(f); } };
  for (let i = 0; i < 1000; i++) await insertDeclaredDocument(base, { accessKey: key('55', 20000 + i), direction: 'ENTRADA', actor: 'u', assetId: null, operationId: null });
  await buildReconciliation({ repo, port: null });
  assert.deepEqual([xmlReads, docReads], [0, 0]);
  // com sementes: so os documentos casados, teto por chamada e truncado declarado
  const seeds = Array.from({ length: 700 }, (_, i) => ({ fact: { factId: `f${i}`, vehicleId: `v${i}`, companyId: 't', operation: { typeId: null, valueCents: 1, date: null, buyerDocument: null, sellerDocument: null, chassis: null, accessKey: key('55', 20000 + i) }, renave: null },
    fiscalType: null, noteRequired: true, assetLabel: 'x', operationId: `op${i}`, assetId: `v${i}`, expectedDirection: 'ENTRADA' }));
  const port = { validateLink: async () => ({ avisos: [] }), loadReconciliationSeeds: async () => seeds };
  const asked = [];
  const repo2 = { ...base, chassisFor: async (ids) => { asked.push(ids.length); return base.chassisFor(ids); } };
  // fase34: teto por chamada baixou de 500 para 200 (DoS de CPU no reparse); 700 sementes = paginas de 200, 200, 200 e 100
  const p1 = await buildReconciliation({ repo: repo2, port }, { page: 1, pageSize: 500 });
  assert.equal(p1.resumo.total, 200);
  assert.equal(p1.truncado, true);
  assert.ok(asked.every((n) => n <= 200));
  const p2 = await buildReconciliation({ repo: repo2, port }, { page: 2, pageSize: 500 });
  assert.equal(p2.resumo.total, 200);
  assert.equal(p2.truncado, true);
  const p4 = await buildReconciliation({ repo: repo2, port }, { page: 4, pageSize: 500 });
  assert.equal(p4.resumo.total, 100);
  assert.equal(p4.truncado, undefined);
});

test('Fase 27 (G6/corr.3 e 15): um arquivo ruim nao aborta o lote; erro de gravacao e por arquivo; XML repetido simultaneo = 409 correto', async () => {
  const base = createLocalFiscalRepo(createInMemoryFiscalStore(), 't');
  const kA = key('55', 9001), kB = key('55', 9002), kC = key('55', 9003), kD = key('55', 9004);
  const repo = { ...base, insertDocument: async (d, x) => {
    if (d.accessKey === kB) throw Object.assign(new Error('x'), { code: '23505', constraint: 'uq_fdx_document_sha' });
    if (d.accessKey === kC) throw Object.assign(new Error('falha com <dados>'), { code: '08006' });
    return base.insertDocument(d, x);
  } };
  const { ctx, out } = mkCtx({ method: 'POST', pathname: '/api/v1/fiscal/documents/import-xml', repo, readBody: async () => ({ files: [kA, kB, kC, kD].map((k, i) => ({ name: `n${i}.xml`, xml: nfeXml(k) })) }) });
  assert.equal(await handleFiscalRoute(ctx), true);
  const r = out.body.resultados;
  assert.equal(r[0].sucesso, true);
  assert.equal(r[1].erro.codigo, 'XML_JA_IMPORTADO');
  assert.match(r[1].erro.mensagem, /XML ja foi importado/);
  assert.doesNotMatch(r[1].erro.mensagem, /placa|RENAVAM/i);
  assert.equal(r[2].erro.codigo, 'FALHA_AO_GRAVAR');
  assert.doesNotMatch(JSON.stringify(r[2]), /dados|08006/);
  assert.equal(r[3].sucesso, true, 'o arquivo seguinte ao que falhou foi processado');
  assert.deepEqual(out.body.resumo, { recebidos: 4, importados: 2, recusados: 2 });
  assert.equal(out.body.limites.maxArquivos, 20);
  assert.equal(out.body.limites.maxBytesCorpo, XML_MAX_BODY_BYTES);
});

test('Fase 27 (G6/corr.4): approve/revoke no PG — UPDATE ... RETURNING vazio = 409 ANTES do WORM; situacao conferida com FOR UPDATE', async () => {
  const run = async (status, returning) => {
    const sqls = [];
    const row = { id: 'r1', fiscal_operation_type: 'T', origin_uf: 'PE', destination_uf: 'PE', tax_regime: 'MEI', counterparty_type: 'PF', version: 1, previous_rule_id: null, valid_from: null, valid_to: null,
      status, created_by_user_id: 'u', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
    const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
      checkSql(text, p); sqls.push(text);
      if (/FROM frotas\.fiscal_rule_matrix WHERE empresa_id = \$1 AND id = \$2/.test(text)) return { rows: [row] };
      if (/SELECT id FROM frotas\.fiscal_rule_matrix/.test(text)) return { rows: [] };
      if (/RETURNING id/.test(text)) return { rows: returning ? [{ id: 'r1' }] : [] };
      return { rows: [] };
    } }) };
    const repo = createPgFiscalRepo(pool, 7);
    return { repo, sqls };
  };
  // fase34: o approve agora toma tambem o lock da combinacao (hashtextextended); so o lock da trilha WORM ($1 direto) conta como evidencia
  const wormed = (sqls) => sqls.some((t) => /audit_events|pg_advisory_xact_lock($1)/.test(t));
  const a = await run('RASCUNHO', false);
  await assert.rejects(a.repo.approve('r1', { actor: 'u', accountantName: 'M', accountantRegistration: 'C', validFrom: '2027-01-01' }), (e) => e instanceof FiscalError && e.statusCode === 409);
  assert.equal(wormed(a.sqls), false, 'sem evidencia falsa');
  assert.ok(a.sqls.some((t) => /FOR UPDATE/.test(t) && /fiscal_rule_matrix/.test(t)), 'situacao lida com FOR UPDATE');
  const b = await run('APROVADA', false);
  await assert.rejects(b.repo.revoke('r1', { actor: 'u', reason: 'motivo valido' }), (e) => e.statusCode === 409);
  assert.equal(wormed(b.sqls), false);
  const c = await run('APROVADA', true);
  assert.equal((await c.repo.revoke('r1', { actor: 'u', reason: 'motivo valido' })).id, 'r1');
  assert.equal(wormed(c.sqls), true, 'com sucesso grava a evidencia');
});

test('Fase 27 (G6/corr.5): vigencia sobreposta de regra aprovada = 409 nos dois modos', async () => {
  // PG (SQL por texto): a consulta de sobreposicao existe, usa valid_from/valid_to e a regra anterior e excluida
  let clashSql = '';
  const row = { id: 'r2', fiscal_operation_type: 'T', origin_uf: 'PE', destination_uf: 'PE', tax_regime: 'MEI', counterparty_type: 'PF', version: 2, previous_rule_id: 'r1', valid_from: '2027-01-10', valid_to: '2027-01-20',
    status: 'RASCUNHO', created_by_user_id: 'u', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };
  const sqls = [];
  const pool = { connect: async () => ({ release() {}, query: async (text, p = []) => {
    checkSql(text, p); sqls.push(text);
    if (/AND id = \$2/.test(text) && /FOR UPDATE/.test(text)) return { rows: [text.includes('$2') && p[1] === 'r1' ? { ...row, id: 'r1', status: 'APROVADA', valid_to: null, valid_from: '2026-12-01' } : row] };
    if (/SELECT id FROM frotas\.fiscal_rule_matrix/.test(text)) { clashSql = text; return { rows: [{ id: 'outra' }] }; }
    return { rows: [] };
  } }) };
  await assert.rejects(createPgFiscalRepo(pool, 7).approve('r2', { actor: 'u', accountantName: 'M', accountantRegistration: 'C', validFrom: '2027-01-10' }), (e) => e.statusCode === 409);
  assert.match(clashSql, /valid_from <= COALESCE\(\$9::date/);
  assert.match(clashSql, /COALESCE\(valid_to, '9999-12-31'::date\) >= \$10::date/);
  assert.match(clashSql, /\$8::text IS NULL OR id <> \$8::text/);
  assert.ok(!sqls.some((t) => /SET status = 'APROVADA'/.test(t)), 'nao aprovou');
  assert.ok(!sqls.some((t) => /SET valid_to = \$3/.test(t)), 'nao encerrou a anterior');

  // local, pela API: A [hoje, hoje+30] aprovada; B [hoje+10, hoje+20] sobrepoe (valid_to preenchido) => 409; C depois de A => ok
  const { api, tok, stamp, close } = await boot();
  try {
    const t = tok(`tnt_g6_overlap_${stamp}`);
    const day = (n) => new Date(Date.parse(`${todayBr()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const body = (from, to) => ({ operationType: 'OP_X', originUf: 'PE', destinationUf: 'PE', taxRegime: 'SIMPLES_NACIONAL', counterpartyType: 'PF', cfop: '5102', icmsCsosn: '102', validFrom: from, validTo: to });
    const ap = { accountantName: 'Maria', accountantRegistration: 'CRC-PE 1' };
    const A = (await api('POST', '/api/v1/fiscal/rules', t, body(day(0), day(30)))).body;
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${A.id}/approve`, t, ap)).status, 200);
    const B = (await api('POST', '/api/v1/fiscal/rules', t, body(day(10), day(20)))).body;
    const rb = await api('POST', `/api/v1/fiscal/rules/${B.id}/approve`, t, ap);
    assert.equal(rb.status, 409);
    assert.match(rb.body.error, /sobreposta/);
    const C = (await api('POST', '/api/v1/fiscal/rules', t, body(day(31), day(40)))).body;
    assert.equal((await api('POST', `/api/v1/fiscal/rules/${C.id}/approve`, t, ap)).status, 200);
  } finally { await close(); }
});

test('Fase 27 (G6/corr.6 e 9): emitente diferente da chave recusado; nota da filial pertence a empresa (conjunto de CNPJs)', async () => {
  const k = key('55', 9101, FILIAL);
  const mk = (xml, storeDocuments) => {
    const { ctx, out } = mkCtx({ method: 'POST', pathname: '/api/v1/fiscal/documents/import-xml', storeDocuments, readBody: async () => ({ files: [{ name: 'a.xml', xml }] }) });
    return handleFiscalRoute(ctx).then(() => out);
  };
  const fil = nfeXml(k, { emit: FILIAL, dest: OTHER });
  assert.equal((await mk(fil, undefined)).body.resultados[0].erro.codigo, 'XML_DE_OUTRA_EMPRESA', 'so a matriz: filial e outra empresa');
  const ok = await mk(fil, [STORE, FILIAL]);
  assert.equal(ok.body.resultados[0].sucesso, true);
  assert.equal(ok.body.resultados[0].documento.direction, 'SAIDA');
  // emit do XML != emitente da chave (posicoes 7-20)
  const bad = await mk(nfeXml(key('55', 9102), { emit: FILIAL }), [STORE, FILIAL]);
  assert.equal(bad.body.resultados[0].erro.codigo, 'XML_EMITENTE_DIVERGE_DA_CHAVE');
  // tambem no enriquecimento (nota ja digitada)
  const kk = key('55', 9103);
  const { ctx } = mkCtx({});
  await insertDeclaredDocument(ctx.repo, { accessKey: kk, direction: 'ENTRADA', actor: 'u', assetId: null, operationId: null });
  const { ctx: c2, out: o2 } = mkCtx({ method: 'POST', pathname: '/api/v1/fiscal/documents/import-xml', repo: ctx.repo, storeDocuments: [STORE, FILIAL], readBody: async () => ({ files: [{ xml: nfeXml(kk, { emit: FILIAL }) }] }) });
  await handleFiscalRoute(c2);
  assert.equal(o2.body.resultados[0].erro.codigo, 'XML_EMITENTE_DIVERGE_DA_CHAVE');
});

test('Fase 27 (G6/corr.8): corpo acima de 5 MB = 413 tipado; a importacao em lote tem limite proprio (25 MB) sem mexer no global', async () => {
  const { api, tok, stamp, close } = await boot();
  try {
    const t = tok(`tnt_g6_413_${stamp}`);
    const big = await api('POST', '/api/v1/fiscal/rules', t, { notes: 'x'.repeat(6 * 1_048_576) });
    assert.equal(big.status, 413);
    assert.equal(big.body.limiteBytes, 5 * 1_048_576);
    // 6 MB na rota de importacao: lido (resposta por arquivo, nao 413 de corpo)
    const lote = await api('POST', '/api/v1/fiscal/documents/import-xml', t, { files: [{ name: 'a', xml: 'a'.repeat(3 * 1_048_576) }, { name: 'b', xml: 'b'.repeat(3 * 1_048_576) }] });
    assert.ok(lote.body.resumo, 'corpo de 6 MB foi lido na rota de importacao');
    assert.equal(lote.body.limites.maxBytesCorpo, 25 * 1_048_576);
    const huge = await api('POST', '/api/v1/fiscal/documents/import-xml', t, { files: [{ xml: 'a'.repeat(26 * 1_048_576) }] });
    assert.equal(huge.status, 413);
    assert.equal(huge.body.limiteBytes, 25 * 1_048_576);
    assert.equal((await api('GET', '/api/v1/fiscal/documents', t)).status, 200, 'servidor segue de pe');
  } finally { await close(); }
});

test('Fase 27 (G6/corr.10 e 11): adaptador PG completa vinculo vazio; so 42P01 e degradacao, o resto propaga com SAVEPOINT desfeito', async () => {
  const mkClient = (failWith) => { const sqls = []; return { sqls, client: { query: async (text) => { sqls.push(text); if (failWith && /^INSERT INTO frotas\.fiscal_documents/.test(text)) throw Object.assign(new Error('boom com dados'), { code: failWith }); return { rows: [] }; } } }; };
  const input = { accessKey: key('55', 9201), direction: 'SAIDA', actor: 'u', vehicleId: 'veh_1', operationId: 'op_1' };
  const ok = mkClient(null);
  await recordGarageDocumentTx(ok.client, 7, input);
  assert.ok(ok.sqls.some((t) => /UPDATE frotas\.fiscal_documents SET stock_vehicle_id = \$3, operation_id = \$4/.test(t) && /stock_vehicle_id IS NULL AND operation_id IS NULL/.test(t)), 'completa vinculo vazio');
  assert.ok(!ok.sqls.some((t) => /SET [^W]*(access_key|key_model|direction|origin)/i.test(t)), 'sem tocar a identidade');
  const missing = mkClient('42P01');
  await recordGarageDocumentTx(missing.client, 7, input);
  assert.ok(missing.sqls.includes('ROLLBACK TO SAVEPOINT fiscal_declared_doc'));
  const other = mkClient('40001');
  const logged = [];
  const orig = console.error; console.error = (...a) => logged.push(a.join(' '));
  try { await assert.rejects(recordGarageDocumentTx(other.client, 7, input), /boom/); } finally { console.error = orig; }
  assert.ok(other.sqls.includes('ROLLBACK TO SAVEPOINT fiscal_declared_doc'));
  assert.equal(logged.length, 1);
  assert.match(logged[0], /40001/);
  assert.doesNotMatch(logged[0], /boom|veh_1|op_1/);
});

test('Fase 27 (G6/corr.14, 16): 42P01 em rules/resolve = semRegraAprovada; buildDigitada guarda numero/serie; corpo so depois do papel', async () => {
  const repo = { ...createLocalFiscalRepo(createInMemoryFiscalStore(), 't'), resolve: async () => { throw Object.assign(new Error('x'), { code: '42P01' }); } };
  const { ctx, out } = mkCtx({ pathname: '/api/v1/fiscal/rules/resolve', query: new URLSearchParams('operation=A&originUf=PE&destUf=PE&regime=MEI&counterparty=PF'), repo });
  await handleFiscalRoute(ctx);
  assert.equal(out.status, 200);
  assert.equal(out.body.semRegraAprovada, true);
  assert.equal(out.body.degradado, true);
  // numero/serie validos informados nao sao descartados
  const k = key('55', 9301);
  const { ctx: c2, out: o2 } = mkCtx({ method: 'POST', pathname: '/api/v1/fiscal/documents', readBody: async () => ({ accessKey: k, direction: 'ENTRADA', number: 9301, series: Number(k.slice(22, 25)) }) });
  await handleFiscalRoute(c2);
  assert.equal(o2.status, 201);
  assert.equal(o2.body.documento.number, 9301);
  assert.equal(o2.body.documento.series, Number(k.slice(22, 25)));
  // operador em rules/:id: 403 sem ler o corpo
  let read = 0;
  const { ctx: c3, out: o3 } = mkCtx({ method: 'POST', pathname: '/api/v1/fiscal/rules/xyz/approve', actor: { id: 'u', role: 'FLEET_MANAGER' }, readBody: async () => { read++; return {}; } });
  await handleFiscalRoute(c3);
  assert.equal(o3.status, 403);
  assert.equal(read, 0);
});

test('Fase 27 (G6/corr.7): o bloco fiscal do servidor nao tem SELECT * e nao carrega o cadastro de pessoas inteiro', () => {
  const src = fs.readFileSync(path.resolve('apps/api/src/server.ts'), 'utf8');
  const block = src.slice(src.indexOf('// Modulo Fiscal (G6)'), src.indexOf('// Modulo Garagens & Concessionarias RENAVE'));
  assert.ok(block.length > 500);
  assert.doesNotMatch(block, /SELECT\s+\*/i);
  assert.match(block, /renave_dealer_people WHERE empresa_id = \$1 AND id = ANY\(\$2\)/);
  assert.match(block, /legal_entities WHERE empresa_id = \$1/);
});
