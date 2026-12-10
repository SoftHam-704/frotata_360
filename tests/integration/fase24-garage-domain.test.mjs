import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as ind from '../../packages/shared-domain/src/garage-indicators.ts';
import { readNfeAccessKey, computeNfeKeyDvNumeric } from '../../packages/shared-domain/src/nfe-access-key.ts';
import { FISCAL_OPERATION_TYPES, getFiscalOperationType } from '../../packages/shared-domain/src/fiscal-operation-types.ts';
import * as rules from '../../packages/shared-domain/src/nfe-structural-rules.ts';
import { reconcileFiscalFacts } from '../../packages/shared-domain/src/fiscal-reconciliation.ts';

const GARAGE_FILES = ['garage-indicators.ts', 'nfe-access-key.ts', 'fiscal-operation-types.ts', 'nfe-structural-rules.ts', 'fiscal-reconciliation.ts'];
const NOW = '2026-12-10T12:00:00Z';
const PERIOD = { start: '2026-11-10T00:00:00Z', end: '2026-12-10T00:00:00Z' };
const veh = (o) => ({ situation: 'ESTOQUE', stockEntryAtSource: 'INFORMADA', acquisitionCostCents: 5_000_000, preparationCostCents: 500_000, retained: false, ...o });

function makeKey({ uf = '35', aamm = '2611', cnpj = '12345678000195', mod = '55', serie = '001', num = '000000123', tp = '1', cnf = '12345678' } = {}) {
  const base = uf + aamm + cnpj + mod + serie + num + tp + cnf;
  return base + (/[A-Z]/.test(base) ? '0' : computeNfeKeyDvNumeric(base));
}

test('Fase 24 (War Game v4 G3) — dominio puro da garagem e da NF-e', async (t) => {
  await t.test('indicadores: loja vazia devolve sem dado, nunca numero', () => {
    const cap = ind.computeGarageCapital([]);
    assert.equal(cap.totalCents, null); assert.equal(cap.freeCents, null); assert.equal(cap.retainedCents, null);
    assert.equal(ind.computeDaysInStock([], { now: NOW, milestone: 'stockEntryAt' }).items, null);
    const bands = [{ label: 'a', minDays: 0, maxDays: 30 }];
    assert.equal(ind.computeAging([], { now: NOW, milestone: 'stockEntryAt', bands }).buckets, null);
    assert.equal(ind.computeIdleCapital([], { now: NOW, milestone: 'stockEntryAt', thresholdDays: 30 }).idleCents, null);
    const g = ind.computeTurnover([], { period: PERIOD, milestone: 'stockEntryAt' });
    assert.deepEqual([g.turnover, g.averageStock, g.averageDays], [null, null, null]);
    const m = ind.computeUnitMargins([], { period: PERIOD, worstCount: 3 });
    assert.deepEqual([m.items, m.totalCents, m.medianCents], [null, null, null]);
    assert.equal(ind.computeListingDiscount([], { period: PERIOD }).items, null);
    assert.equal(ind.computeDaysSinceSaleWithoutTransfer([], { now: NOW }).items, null);
  });

  await t.test('capital: livre x retido, e veiculo sem custo vai para semDado', () => {
    const r = ind.computeGarageCapital([
      veh({ id: 'a', retained: false }), veh({ id: 'b', retained: true }), veh({ id: 'c', retained: null }),
      veh({ id: 'd', preparationCostCents: null }), veh({ id: 'e', acquisitionCostCents: 10.5 }),
      veh({ id: 'f', situation: 'VENDIDO' }),
    ]);
    assert.equal(r.totalCents, 3 * 5_500_000);
    assert.equal(r.freeCents, 5_500_000); assert.equal(r.retainedCents, 5_500_000);
    assert.equal(r.semDado, 2); assert.equal(r.semDadoRetencao, 1);
  });

  await t.test('dias em estoque: data sem origem ou nula fica fora; marco obrigatorio', () => {
    const vs = [
      veh({ id: 'a', stockEntryAt: '2026-11-10T12:00:00Z' }),
      veh({ id: 'b', stockEntryAt: '2026-11-10T12:00:00Z', stockEntryAtSource: null }),
      veh({ id: 'c', stockEntryAt: null }),
      veh({ id: 'd', stockEntryAt: '2027-01-01T00:00:00Z' }),
    ];
    const r = ind.computeDaysInStock(vs, { now: NOW, milestone: 'stockEntryAt' });
    assert.deepEqual(r.items, [{ id: 'a', days: 30 }]);
    assert.equal(r.semDado, 3);
    assert.throws(() => ind.computeDaysInStock(vs, { now: NOW }), /marco/);
    assert.throws(() => ind.computeDaysInStock(vs, { milestone: 'stockEntryAt' }), /now/);
  });

  await t.test('aging: sem faixas exige faixas; sobreposicao e erro; faixas recebidas sao usadas', () => {
    const vs = [veh({ id: 'a', stockEntryAt: '2026-12-01T12:00:00Z' }), veh({ id: 'b', stockEntryAt: '2026-09-01T12:00:00Z' })];
    const base = { now: NOW, milestone: 'stockEntryAt' };
    assert.throws(() => ind.computeAging(vs, base), /obrigatorias/);
    assert.throws(() => ind.computeAging(vs, { ...base, bands: [] }), /obrigatorias/);
    assert.throws(() => ind.computeAging(vs, { ...base, bands: [{ label: 'x', minDays: 0, maxDays: 50 }, { label: 'y', minDays: 40, maxDays: null }] }), /sobrepoem/);
    const r = ind.computeAging(vs, { ...base, bands: [{ label: 'novo', minDays: 0, maxDays: 15 }, { label: 'velho', minDays: 60, maxDays: null }] });
    assert.deepEqual(r.buckets.map((b) => b.count), [1, 1]);
    assert.equal(r.buckets[1].capitalCents, 5_500_000);
    const gap = ind.computeAging(vs, { ...base, bands: [{ label: 'novo', minDays: 0, maxDays: 5 }] });
    assert.equal(gap.outsideBands, 2);
  });

  await t.test('capital parado exige marco e soma so acima dele', () => {
    const vs = [veh({ id: 'a', stockEntryAt: '2026-12-01T12:00:00Z' }), veh({ id: 'b', stockEntryAt: '2026-09-01T12:00:00Z' })];
    assert.throws(() => ind.computeIdleCapital(vs, { now: NOW, milestone: 'stockEntryAt' }), /marco/);
    const r = ind.computeIdleCapital(vs, { now: NOW, milestone: 'stockEntryAt', thresholdDays: 60 });
    assert.equal(r.idleCents, 5_500_000); assert.equal(r.idleCount, 1);
    assert.equal(ind.computeIdleCapital(vs, { now: NOW, milestone: 'stockEntryAt', thresholdDays: 999 }).idleCents, null);
  });

  await t.test('giro e dias medios', () => {
    const vs = [
      veh({ id: 'a', stockEntryAt: '2026-10-01T00:00:00Z' }),
      veh({ id: 'b', stockEntryAt: '2026-10-01T00:00:00Z', situation: 'VENDIDO', soldAt: '2026-11-25T00:00:00Z', soldAtSource: 'INFORMADA' }),
      veh({ id: 'c', stockEntryAt: null }),
    ];
    const r = ind.computeTurnover(vs, { period: PERIOD, milestone: 'stockEntryAt' });
    // a: 30 dias; b: 15 dias no periodo => estoque medio 1.5; 1 vendido
    assert.equal(r.soldInPeriod, 1); assert.equal(r.averageStock, 1.5);
    assert.ok(Math.abs(r.turnover - 1 / 1.5) < 1e-9);
    assert.ok(Math.abs(r.averageDays - 45) < 1e-9);
    assert.equal(r.semDado, 1);
    assert.throws(() => ind.computeTurnover(vs, { period: { start: PERIOD.end, end: PERIOD.start }, milestone: 'stockEntryAt' }), /periodo/);
  });

  await t.test('margem: unidade negativa nao some na media; mediana; piores; dinheiro inteiro', () => {
    const sold = (id, sale, acq = 5_000_000, prep = 100_000, extra = {}) => veh({ id, situation: 'VENDIDO', soldAt: '2026-12-01T00:00:00Z', soldAtSource: 'INFORMADA', saleValueCents: sale, acquisitionCostCents: acq, preparationCostCents: prep, ...extra });
    const r = ind.computeUnitMargins([
      sold('a', 6_000_000), sold('b', 4_000_000), sold('c', 5_400_000),
      sold('d', null), sold('e', 5_000_000, 5_000_000, 0.5),
      sold('f', 9_000_000, 1, 1, { soldAt: '2026-01-01T00:00:00Z' }),
    ], { period: PERIOD, worstCount: 2 });
    assert.deepEqual(r.items.map((i) => i.marginCents), [900_000, -1_100_000, 300_000]);
    assert.equal(r.medianCents, 300_000); assert.equal(r.negativeCount, 1);
    assert.deepEqual(r.worst.map((w) => w.id), ['b', 'c']);
    assert.equal(r.semDado, 2);
    for (const i of r.items) assert.ok(Number.isInteger(i.marginCents));
    assert.equal(ind.computeUnitMargins([sold('a', 100_000, 10_000, 0), sold('b', 100_000, 10_001, 0)], { period: PERIOD, worstCount: 0 }).medianCents, 89_999); // mediana de 90000 e 89999 = piso, centavos inteiros
  });

  await t.test('desconto anuncio->fechamento e dias sem transferencia', () => {
    const s = (o) => veh({ situation: 'VENDIDO', soldAt: '2026-12-01T00:00:00Z', soldAtSource: 'INFORMADA', ...o });
    const d = ind.computeListingDiscount([
      s({ id: 'a', listedPriceCents: 6_000_000, saleValueCents: 5_700_000 }),
      s({ id: 'b', listedPriceCents: null, saleValueCents: 5_000_000 }),
    ], { period: PERIOD });
    assert.equal(d.items.length, 1); assert.equal(d.items[0].discountCents, 300_000); assert.equal(d.items[0].discountBasisPoints, 500); assert.equal(d.semDado, 1);
    const x = ind.computeDaysSinceSaleWithoutTransfer([
      s({ id: 'a', transferStatus: 'PENDENTE' }), s({ id: 'b', transferStatus: 'TRANSFERIDO' }), s({ id: 'c', transferStatus: null }),
      s({ id: 'd', transferStatus: 'PENDENTE', soldAtSource: null }),
    ], { now: NOW });
    assert.deepEqual(x.items, [{ id: 'a', days: 9 }]); assert.equal(x.semDado, 2);
  });

  await t.test('chave de NF-e: decompoe e valida DV numerico', () => {
    const key = makeKey();
    const r = readNfeAccessKey(key);
    assert.equal(r.structurallyValid, true); assert.equal(r.dv, 'OK');
    assert.deepEqual([r.parts.ufCode, r.parts.yearMonth, r.parts.issuerDocument, r.parts.model, r.parts.series, r.parts.number, r.parts.emissionType, r.parts.randomCode],
      ['35', '2611', '12345678000195', '55', 1, 123, '1', '12345678']);
    // modulo 11 conferido a mao: 43 digitos de 1 => soma com pesos 2..9
    let s = 0, w = 2; for (let i = 42; i >= 0; i--) { s += w; w = w === 9 ? 2 : w + 1; }
    assert.equal(computeNfeKeyDvNumeric('1'.repeat(43)), String(s % 11 < 2 ? 0 : 11 - (s % 11)));
  });

  await t.test('chave de NF-e: casos negativos com mensagem em portugues', () => {
    const codes = (k) => readNfeAccessKey(k).errors.map((e) => e.code);
    assert.ok(codes('123').includes('CHAVE_TAMANHO'));
    assert.ok(codes(makeKey({ uf: '99' })).includes('CHAVE_UF_INEXISTENTE'));
    assert.ok(codes(makeKey({ aamm: '2613' })).includes('CHAVE_MES_INVALIDO'));
    assert.ok(codes(makeKey({ mod: '65' })).includes('CHAVE_MODELO_NAO_55'));
    assert.ok(codes(makeKey({ num: '000000000' })).includes('CHAVE_NUMERO_INVALIDO'));
    assert.ok(codes(makeKey({ tp: '0' })).includes('CHAVE_TIPO_EMISSAO_INVALIDO'));
    const bad = makeKey(); const wrong = bad.slice(0, 43) + String((Number(bad[43]) + 1) % 10);
    const rd = readNfeAccessKey(wrong);
    assert.equal(rd.dv, 'INVALIDO'); assert.equal(rd.structurallyValid, false);
    assert.match(rd.errors[0].message, /digito verificador/);
    assert.ok(readNfeAccessKey(makeKey({ cnf: '1234567A' })).errors.some((e) => e.code === 'CHAVE_LETRA_FORA_DO_EMITENTE')); // letra fora do emitente
  });

  await t.test('chave de NF-e: emitente alfanumerico nao e aprovado nem reprovado no DV (B-V4-05)', () => {
    const key = makeKey({ cnpj: '12ABC678000195' });
    const r = readNfeAccessKey(key);
    assert.equal(r.dv, 'NAO_VERIFICADO_ALFANUMERICO'); assert.equal(r.dvExpected, null);
    assert.equal(r.structurallyValid, true); assert.equal(r.parts.issuerDocument, '12ABC678000195');
  });

  await t.test('catalogo de operacoes: cobertura, troca em duas, fora do escopo, sem codigo fiscal', () => {
    const ids = FISCAL_OPERATION_TYPES.map((x) => x.id);
    for (const id of ['COMPRA_PF', 'COMPRA_PJ', 'VENDA_USADO', 'TROCA_ENTRADA', 'TROCA_SAIDA', 'CONSIGNACAO_ENTRADA', 'CONSIGNACAO_VENDA', 'CONSIGNACAO_DEVOLUCAO', 'VEICULO_PROPRIO', 'TRANSFERENCIA_SAIDA', 'DEVOLUCAO']) assert.ok(ids.includes(id), id);
    assert.ok(!ids.includes('TROCA'));
    assert.equal(getFiscalOperationType('TROCA_ENTRADA').pairedWith, 'TROCA_SAIDA');
    assert.equal(getFiscalOperationType('COMPRA_PF').storeIsIssuer, true);
    assert.equal(getFiscalOperationType('COMPRA_PJ').storeIsIssuer, false);
    assert.equal(getFiscalOperationType('DEVOLUCAO').referencesOtherNote, true);
    assert.equal(getFiscalOperationType('VEICULO_PROPRIO').requiresNfe, false);
    assert.equal(getFiscalOperationType('ZERO_KM').foraDoEscopo, true);
    assert.equal(getFiscalOperationType('FATURAMENTO_DIRETO').foraDoEscopo, true);
    assert.equal(getFiscalOperationType('inexistente'), null);
    for (const x of FISCAL_OPERATION_TYPES) assert.deepEqual(Object.keys(x).filter((k) => /cfop|cst|csosn|aliq|ncm/i.test(k)), []);
  });

  await t.test('regras estruturais: numero/serie, emitente (alerta), quantidade, troca, devolucao, chave unica', () => {
    const key = makeKey();
    assert.deepEqual(rules.checkNumberAndSeriesMatchKey({ accessKey: key, series: 1, number: 123 }), []);
    const bad = rules.checkNumberAndSeriesMatchKey({ accessKey: key, series: 2, number: 124 });
    assert.deepEqual(bad.map((b) => b.codigo).sort(), ['NOTA_NUMERO_DIVERGE_DA_CHAVE', 'NOTA_SERIE_DIVERGE_DA_CHAVE']);
    assert.equal(rules.checkNumberAndSeriesMatchKey({ accessKey: key, series: null, number: 123 })[0].severidade, 'SEM_DADO');

    const loja = '12345678000195', outro = '98765432000100';
    const base = { accessKey: key, storeDocument: loja, counterpartyDocument: outro };
    assert.deepEqual(rules.checkIssuerCoherence({ ...base, operationTypeId: 'COMPRA_PF' }), []);
    assert.deepEqual(rules.checkIssuerCoherence({ ...base, operationTypeId: 'VENDA_USADO' }), []);
    const pj = rules.checkIssuerCoherence({ ...base, operationTypeId: 'COMPRA_PJ' });
    assert.equal(pj[0].severidade, 'ALERTA'); assert.equal(pj[0].codigo, 'EMITENTE_INCOERENTE_COM_OPERACAO');
    assert.deepEqual(rules.checkIssuerCoherence({ ...base, operationTypeId: 'COMPRA_PJ', accessKey: makeKey({ cnpj: outro }) }), []);
    assert.equal(rules.checkIssuerCoherence({ ...base, operationTypeId: 'TROCA_ENTRADA' })[0].severidade, 'SEM_DADO');
    assert.deepEqual(rules.checkIssuerCoherence({ ...base, operationTypeId: 'TROCA_ENTRADA', counterpartyKind: 'PF' }), []);
    assert.equal(rules.checkIssuerCoherence({ ...base, operationTypeId: 'XPTO' })[0].severidade, 'SEM_DADO');

    assert.deepEqual(rules.checkQuantityPerChassis([{ chassis: 'A', quantity: 1 }, { chassis: 'B', quantity: 1 }]), []);
    assert.equal(rules.checkQuantityPerChassis([{ chassis: 'A', quantity: 2 }])[0].codigo, 'ITEM_QUANTIDADE_DIFERENTE_DE_1');
    assert.equal(rules.checkQuantityPerChassis([{ chassis: 'A', quantity: 1 }, { chassis: 'a', quantity: 1 }])[0].codigo, 'ITEM_CHASSI_REPETIDO');

    const k2 = makeKey({ num: '000000124' });
    assert.deepEqual(rules.checkExchangeIsTwoOperations([{ id: '1', operationTypeId: 'TROCA_ENTRADA', exchangeGroupId: 'g', accessKey: key }, { id: '2', operationTypeId: 'TROCA_SAIDA', exchangeGroupId: 'g', accessKey: k2 }]), []);
    assert.equal(rules.checkExchangeIsTwoOperations([{ id: '1', operationTypeId: 'TROCA_ENTRADA', exchangeGroupId: 'g', accessKey: key }])[0].codigo, 'TROCA_NAO_TEM_DUAS_OPERACOES');
    assert.ok(rules.checkExchangeIsTwoOperations([{ id: '1', operationTypeId: 'TROCA_ENTRADA', exchangeGroupId: 'g', accessKey: key }, { id: '2', operationTypeId: 'TROCA_SAIDA', exchangeGroupId: 'g', accessKey: key }]).some((f) => f.codigo === 'TROCA_NOTA_UNICA'));

    assert.equal(rules.checkReturnReferencesOriginal({ operationTypeId: 'DEVOLUCAO', accessKey: k2, referencedKey: null })[0].codigo, 'DEVOLUCAO_SEM_CHAVE_REFERENCIADA');
    assert.equal(rules.checkReturnReferencesOriginal({ operationTypeId: 'DEVOLUCAO', accessKey: k2, referencedKey: '123' })[0].codigo, 'DEVOLUCAO_CHAVE_REFERENCIADA_INVALIDA');
    assert.deepEqual(rules.checkReturnReferencesOriginal({ operationTypeId: 'DEVOLUCAO', accessKey: k2, referencedKey: key }), []);
    assert.deepEqual(rules.checkReturnReferencesOriginal({ operationTypeId: 'VENDA_USADO', referencedKey: null }), []);

    const rep = rules.findRepeatedAccessKeys([{ companyId: 1, accessKey: key }, { companyId: 1, accessKey: key.toLowerCase() }, { companyId: 2, accessKey: key }, { companyId: 1, accessKey: k2 }]);
    assert.deepEqual(rep, [{ companyId: 1, accessKey: key, count: 2 }]);
  });

  await t.test('conciliacao: nulo nunca e igual; conciliado exige campo comparado; fisica sempre sem dado', () => {
    const key = makeKey();
    const full = (o = {}) => ({
      factId: 'f1', vehicleId: 'v1', companyId: 1,
      operation: { typeId: 'VENDA_USADO', valueCents: 5_000_000, date: '2026-12-01', buyerDocument: '111', sellerDocument: '222', chassis: '9BWZZZ377VT004251', accessKey: key },
      document: { accessKey: key, totalValueCents: 5_000_000, issuedAt: '2026-12-01T15:00:00Z', issuerDocument: '222', recipientDocument: '111', chassis: '9bwzzz377vt004251' },
      renave: null, ...o,
    });
    const ok = reconcileFiscalFacts([full()])[0];
    assert.equal(ok.status, 'CONCILIADO'); assert.deepEqual(ok.divergencias, []);
    assert.ok(ok.viasComparadas.length >= 4);
    assert.ok(ok.viasSemDado.some((v) => v.via === 'CONTAGEM_FISICA'));
    assert.ok(ok.viasSemDado.some((v) => v.via === 'RENAVE' && v.campo === null));

    const divergente = reconcileFiscalFacts([full({ document: { ...full().document, totalValueCents: 4_999_999, issuedAt: '2026-12-03', recipientDocument: '999', chassis: 'OUTRO' } })])[0];
    assert.equal(divergente.status, 'DIVERGENTE');
    assert.deepEqual(divergente.divergencias.map((d) => d.tipo).sort(), ['CHASSI', 'DATA', 'PARTES', 'VALOR']);

    // documento com campos nulos: nao e "igual", e sem dado
    const nulos = reconcileFiscalFacts([full({ document: { accessKey: null } })])[0];
    assert.equal(nulos.status, 'SEM_DADO');
    assert.notEqual(nulos.status, 'CONCILIADO');
    assert.ok(nulos.viasSemDado.filter((v) => v.via === 'DOCUMENTO' && v.campo).length >= 4);
    assert.equal(nulos.viasComparadas.length, 0);

    const vazio = reconcileFiscalFacts([{ factId: 'x', vehicleId: 'v', companyId: 1 }])[0];
    assert.equal(vazio.status, 'SEM_DADO'); assert.deepEqual(vazio.viasComparadas, []);

    const ausente = reconcileFiscalFacts([{ factId: 'x', vehicleId: 'v', companyId: 1, operation: { typeId: 'COMPRA_PF', valueCents: 1 } }])[0];
    assert.equal(ausente.status, 'DIVERGENTE'); assert.equal(ausente.divergencias[0].tipo, 'CHAVE_AUSENTE');
    const propria = reconcileFiscalFacts([{ factId: 'x', vehicleId: 'v', companyId: 1, operation: { typeId: 'VEICULO_PROPRIO', valueCents: 1 } }])[0];
    assert.equal(propria.divergencias.length, 0);

    const renave = reconcileFiscalFacts([full({ renave: { valueCents: 5_000_000, date: '2026-12-01', buyerDocument: '111', sellerDocument: '222', chassis: '9BWZZZ377VT004251' } })])[0];
    assert.equal(renave.status, 'CONCILIADO'); assert.ok(renave.viasComparadas.some((c) => c.vias.includes('RENAVE') && c.simulado));

    const rep = reconcileFiscalFacts([full(), full({ factId: 'f2', vehicleId: 'v2' })]);
    assert.ok(rep.every((r) => r.status === 'DIVERGENTE' && r.divergencias.some((d) => d.tipo === 'CHAVE_REPETIDA')));
    const diffCompany = reconcileFiscalFacts([full(), full({ factId: 'f2', vehicleId: 'v2', companyId: 2 })]);
    assert.ok(diffCompany.every((r) => r.status === 'CONCILIADO'));
  });

  await t.test('varredura do pacote: sem codigo fiscal, aliquota, faixa/meta padrao; dinheiro nunca float', () => {
    const dir = join(process.cwd(), 'packages', 'shared-domain', 'src');
    const files = [];
    (function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) && files.push(p); } })(dir);
    assert.ok(files.length >= 8);
    const problems = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      text.split('\n').forEach((line, i) => {
        const where = `${f}:${i + 1}`;
        if (/\b(cfop|csosn|cst)\b[^\n]{0,40}\b[1256]\.?\d{3}\b/i.test(line)) problems.push(`${where} codigo fiscal`);
        if (/'(CFOP|CSOSN)[A-Z_]*'\s*[:=,]\s*['"]?\d/.test(line) || /\b(CFOP|CSOSN)\w*\s*[:=]\s*['"]?\d/.test(line)) problems.push(`${where} CFOP/CSOSN com valor`);
        if (/['"]\s*[1256]\.?\d{3}\s*['"]/.test(line) && /cfop|cst|csosn|fiscal/i.test(line)) problems.push(`${where} codigo de 4 digitos em contexto fiscal`);
        if (/(icms|pis|cofins|ipi|ibs|cbs|aliq\w*|tribut\w*)[^\n]{0,40}\d+([.,]\d+)?\s*%/i.test(line)) problems.push(`${where} percentual tributario`);
        if (/benchmark|meta\s+padrao/i.test(line)) problems.push(`${where} benchmark/meta padrao`);
        if (GARAGE_FILES.some((g) => f.endsWith(g)) && (/(?:Cents|cents)\w*\s*[:=]\s*-?\d+\.\d+/.test(line) || /parseFloat|toFixed/.test(line))) problems.push(`${where} dinheiro em float`);
      });
    }
    assert.deepEqual(problems, []);
  });

  await t.test('varredura: o proprio detector pega os casos proibidos', () => {
    const re = /\b(cfop|csosn|cst)\b[^\n]{0,40}\b[1256]\.?\d{3}\b/i;
    assert.ok(re.test('const cfop = 5102'));
    assert.ok(re.test('CST 6.102'));
    assert.ok(!re.test('sem CFOP, CST ou aliquota'));
  });
});
