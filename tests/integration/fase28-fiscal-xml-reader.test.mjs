import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readFiscalXml, assertXmlSafe, decimalTextToCents, XML_MAX_BYTES, XML_MAX_FILES, XmlReadError,
} from '../../apps/api/src/infra/fiscal-xml-reader.ts';
import { STORE, OTHER, CHASSIS, key, nfeXml, cteXml, mdfeXml } from './_fiscal-fixtures.mjs';
import { readFiscalAccessKey, FISCAL_DOCUMENT_MODELS } from '../../packages/shared-domain/src/fiscal-access-key.ts';
import { readNfeAccessKey } from '../../packages/shared-domain/src/nfe-access-key.ts';

test('Fase 28 (G6): chave generica — registro de modelos, DV e recusas', () => {
  assert.deepEqual(Object.keys(FISCAL_DOCUMENT_MODELS).sort(), ['55', '57', '58', '62', '65', '67']);
  for (const m of ['55', '57', '58']) {
    const r = readFiscalAccessKey(key(m, 7));
    assert.equal(r.structurallyValid, true, m);
    assert.equal(r.parts.model, m);
    assert.equal(r.dv, 'OK');
  }
  const r65 = readFiscalAccessKey(key('65', 1));
  assert.equal(r65.structurallyValid, false);
  assert.equal(r65.errors[0].code, 'CHAVE_MODELO_RECUSADO');
  assert.match(r65.errors[0].message, /NFC-e/);
  for (const m of ['62', '67']) assert.equal(readFiscalAccessKey(key(m, 1)).errors[0].code, 'CHAVE_MODELO_FORA_DE_ESCOPO');
  assert.equal(readFiscalAccessKey(key('99', 1)).errors[0].code, 'CHAVE_MODELO_DESCONHECIDO');
  const dvOk = key('57', 5);
  const dvBad = dvOk.slice(0, 43) + String((Number(dvOk[43]) + 1) % 10);
  assert.equal(readFiscalAccessKey(dvBad).errors[0].code, 'CHAVE_DV_INVALIDO');
  // alfanumerico: DV nao verificado, nunca aprovado nem reprovado
  const alnum = readFiscalAccessKey(`2612${'12345678' + 'AB' + '0195'}5701000000007112345678`.padEnd(43, '0') + '0');
  assert.equal(alnum.dv, 'NAO_VERIFICADO_ALFANUMERICO');
  // funcoes da NF-e (G3) seguem funcionando
  assert.equal(readNfeAccessKey(key('55', 9)).structurallyValid, true);
  assert.equal(readNfeAccessKey(key('57', 9)).errors[0].code, 'CHAVE_MODELO_NAO_55');
});

test('Fase 28 (G6): NF-e autorizada, sem protocolo e cStat que nao autoriza', () => {
  const k = key('55', 100);
  const ok = readFiscalXml(nfeXml(k));
  assert.equal(ok.modeloDetectado, '55');
  assert.equal(ok.chave, k);
  assert.equal(ok.autorizada, true);
  assert.equal(ok.situacao, 'AUTORIZADA');
  assert.equal(ok.valorTotalCents, 5_000_000);
  assert.equal(ok.chassi, CHASSIS);
  assert.equal(ok.extracaoParcial, false);
  assert.equal(ok.autenticidadeSefazConsultada, false);
  assert.match(ok.mensagemAutenticidade, /autenticidade na SEFAZ nao consultada/);
  const sem = readFiscalXml(nfeXml(k, { withProt: false }));
  assert.equal(sem.autorizada, false);
  assert.equal(sem.situacao, 'RECEBIDA_NAO_AUTORIZADA');
  assert.equal(readFiscalXml(nfeXml(k, { cStat: 110 })).autorizada, false);
  assert.equal(readFiscalXml(nfeXml(k, { cStat: 120 })).autorizada, true, '120 vale na NF-e');
});

test('Fase 28 (G6): CT-e lido (centavos, partes, NF-e vinculadas) e MDF-e lido', () => {
  const nfeA = key('55', 11), nfeB = key('55', 12, OTHER);
  const k = key('57', 200);
  const c = readFiscalXml(cteXml(k, { nfes: [nfeA, nfeB, nfeA], vTPrest: '1234.56' }));
  assert.equal(c.modeloDetectado, '57');
  assert.equal(c.valorTotalCents, 123_456);
  assert.equal(c.numero, 200);
  assert.deepEqual(c.chavesVinculadas, [nfeA, nfeB]);
  assert.equal(c.remetente.documento, OTHER);
  assert.equal(c.destinatario.documento, '11222333000181');
  assert.equal(c.tomador.documento, OTHER, 'toma3=0 aponta para o remetente');
  assert.equal(readFiscalXml(cteXml(k, { toma: '3' })).tomador.documento, '11222333000181');
  assert.equal(c.ufInicio, 'PE');
  assert.equal(c.ufFim, 'SP');
  assert.equal(c.autorizada, true);
  assert.equal(c.extracaoParcial, true);
  assert.equal(c.tipoNota, null);
  assert.equal(readFiscalXml(cteXml(k, { withProt: false })).autorizada, false);

  const km = key('58', 300);
  const m = readFiscalXml(mdfeXml(km, { ctes: [k], nfes: [nfeA] }));
  assert.equal(m.modeloDetectado, '58');
  assert.equal(m.ufInicio, 'PE');
  assert.equal(m.ufFim, 'BA');
  assert.equal(m.placaTracao, 'ABC1D23');
  assert.deepEqual(m.chavesVinculadas.sort(), [k, nfeA].sort());
  assert.equal(m.valorTotalCents, null, 'o que nao e extraido fica nulo');
  assert.equal(m.extracaoParcial, true);
  assert.equal(m.autorizada, true);
});

test('Fase 28 (G6): XML hostil — DOCTYPE/ENTITY, gigante, vazio, malformado, evento, outro documento', () => {
  const k = key('55', 1);
  const code = (fn) => { try { fn(); return null; } catch (e) { assert.ok(e instanceof XmlReadError); return e.code; } };
  const doctype = nfeXml(k).replace('<nfeProc', '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><nfeProc');
  assert.equal(code(() => readFiscalXml(doctype)), 'XML_DOCTYPE_RECUSADO');
  assert.equal(code(() => readFiscalXml('<a><!ENTITY x "y"></a>')), 'XML_DOCTYPE_RECUSADO');
  const big = nfeXml(k).replace('</nfeProc>', `<!-- ${'x'.repeat(XML_MAX_BYTES)} --></nfeProc>`);
  assert.equal(code(() => readFiscalXml(big)), 'XML_GRANDE_DEMAIS');
  assert.equal(code(() => readFiscalXml('')), 'XML_VAZIO');
  assert.equal(code(() => readFiscalXml(null)), 'XML_VAZIO');
  assert.equal(code(() => readFiscalXml('<nfeProc><NFe><infNFe>')), 'XML_MALFORMADO');
  assert.equal(code(() => readFiscalXml('isto nao e xml')), 'XML_MALFORMADO');
  assert.equal(code(() => readFiscalXml('<procEventoNFe><evento/></procEventoNFe>')), 'XML_EVENTO');
  assert.equal(code(() => readFiscalXml('<danfe><x/></danfe>')), 'XML_NAO_SUPORTADO');
  // protocolo de outra chave
  assert.equal(code(() => readFiscalXml(nfeXml(k).replace(`<chNFe>${k}</chNFe>`, `<chNFe>${key('55', 2)}</chNFe>`))), 'XML_PROTOCOLO_DE_OUTRA_CHAVE');
  // a mensagem de erro nunca ecoa o conteudo do arquivo
  try { readFiscalXml('<segredo-do-cliente>valor-sigiloso</segredo-do-cliente>'); } catch (e) { assert.doesNotMatch(e.message, /sigiloso|segredo/); }
  assert.equal(XML_MAX_FILES, 20);
  assert.throws(() => assertXmlSafe(`<?xml version="1.0"?><!doctype x><a/>`), /DOCTYPE/);
});

test('Fase 28 (G6): dinheiro em centavos por texto, sem float', () => {
  assert.equal(decimalTextToCents('1234.50'), 123_450);
  assert.equal(decimalTextToCents('0.1'), 10);
  assert.equal(decimalTextToCents('10'), 1000);
  assert.equal(decimalTextToCents('1.234'), null);
  assert.equal(decimalTextToCents('-1'), null);
  assert.equal(decimalTextToCents(''), null);
});

test('Fase 28 (G6/corr.3 e 12): documento de parte limitado a 14 posicoes, caracteres de controle recusados, entidades predefinidas decodificadas', () => {
  const k = key('55', 300);
  const longDoc = readFiscalXml(nfeXml(k).replace(`<CNPJ>${OTHER}</CNPJ>`, `<idEstrangeiro>${'A'.repeat(20)}</idEstrangeiro>`));
  assert.equal(longDoc.destinatario.documento, null, 'idEstrangeiro maior que 14 = sem dado (nao trunca)');
  const okForeign = readFiscalXml(nfeXml(k).replace(`<CNPJ>${OTHER}</CNPJ>`, '<idEstrangeiro>AB12345</idEstrangeiro>'));
  assert.equal(okForeign.destinatario.documento, 'AB12345');
  assert.equal(readFiscalXml(nfeXml(k).replace(`<CNPJ>${OTHER}</CNPJ>`, `<CNPJ>${'9'.repeat(20)}</CNPJ>`)).destinatario.documento, null);
  for (const bad of ['\u0000', '\u0001', '\u001F']) {
    assert.throws(() => readFiscalXml(nfeXml(k).replace('Emitente SA', `Emitente${bad}SA`)), (e) => e instanceof XmlReadError && e.code === 'XML_CARACTERE_INVALIDO');
  }
  assert.equal(readFiscalXml(nfeXml(k).replace('Emitente SA', 'Emitente\tSA\n')).emitente.nome, 'Emitente\tSA');
  const ent = readFiscalXml(nfeXml(k).replace('Emitente SA', 'A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos; &amp;lt; &#65;'));
  assert.equal(ent.emitente.nome, `A & B <C> "D" 'E' &lt; &#65;`, 'so as 5 predefinidas, uma passada, sem expandir o resto');
});

test('Fase 28 (G6/corr.6 e 13): emitente do XML = emitente da chave; autorizada exige a chave no protocolo; uma unica raiz', () => {
  const k = key('55', 301);
  assert.throws(() => readFiscalXml(nfeXml(k, { emit: OTHER })), (e) => e instanceof XmlReadError && e.code === 'XML_EMITENTE_DIVERGE_DA_CHAVE');
  const kc = key('57', 302);
  assert.throws(() => readFiscalXml(cteXml(kc, { emit: OTHER })), (e) => e.code === 'XML_EMITENTE_DIVERGE_DA_CHAVE');
  const km = key('58', 303);
  assert.throws(() => readFiscalXml(mdfeXml(km, { emit: OTHER })), (e) => e.code === 'XML_EMITENTE_DIVERGE_DA_CHAVE');
  // protocolo sem a chave (chNFe ausente): nao autorizada
  const semChave = readFiscalXml(nfeXml(k).replace(`<chNFe>${k}</chNFe>`, ''));
  assert.equal(semChave.autorizada, false);
  assert.equal(semChave.situacao, 'RECEBIDA_NAO_AUTORIZADA');
  assert.ok(semChave.avisos.some((a) => /nao traz a chave/.test(a)));
  assert.equal(readFiscalXml(nfeXml(k)).autorizada, true);
  // duas raizes: recusado
  assert.throws(() => readFiscalXml(`${nfeXml(k)}<outraRaiz/>`), (e) => e instanceof XmlReadError && ['XML_MALFORMADO', 'XML_RAIZ_INVALIDA'].includes(e.code));
});
