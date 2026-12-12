import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';
import { signAuthToken } from '../../apps/api/src/infra/security.ts';
import * as personal from '../../packages/shared-domain/src/personal-data.ts';
import { isValidCnpj, isValidCpf } from '../../packages/shared-domain/src/value-objects/br-validators.ts';

// H2-fix2 do v6: I-B (numero de auto ORGAO-AAAA-NNNNNNN nao e documento) e decisao da direcao sobre o link publico
// (opcao a: la so CPF/CNPJ de DV valido e recusado).

const CPF = '52998224725';
const CNPJ_ALFA = '12ABC34501DE35';
const AUTOS = ['PRF-2026-8841209', 'DNIT-2026-5920144', 'PRF-2026-0098412', 'DER-SP-2026-441092', 'CET-SP-2026-773219'];
const DOCS_VALIDOS = [CPF, '529.982.247-25', '529 982 247 25', '11222333000181', '11.222.333/0001-81', CNPJ_ALFA, '12.ABC.345/01DE-35'];

test('H2-fix2 I-B: numero de auto passa no motivo; documento ao lado do auto continua recusado', () => {
  for (const auto of AUTOS) {
    for (const t of [`Auto em duplicidade com o AIT ${auto}`, `Duplicado: ${auto.toLowerCase()}.`, `${auto} e ${AUTOS[0]}`]) {
      assert.equal(personal.reasonContainsPersonalDocument(t), false, `deveria aceitar: ${t}`);
    }
    for (const doc of DOCS_VALIDOS) {
      assert.equal(personal.reasonContainsPersonalDocument(`Auto ${auto} do condutor ${doc}`), true, doc);
    }
  }
});

test('H2-fix2 I-B: fora do formato de auto a regra dos 11 digitos segue igual, e a mensagem explica', () => {
  for (const t of ['liguem 81 99999-0000', 'protocolo 202612345678', '12345678900', 'PRF 2026 8841209', 'PRF-2026-88412090']) {
    assert.equal(personal.reasonContainsPersonalDocument(t), true, `deveria recusar: ${t}`);
  }
  assert.match(personal.REASON_WITH_DOCUMENT_MESSAGE, /não pode conter CPF, CNPJ, telefone ou outro número longo/);
  assert.match(personal.REASON_WITH_DOCUMENT_MESSAGE, /sem o número/);
});

const RENAVAM = '01234567891'; // DV de CPF invalido
const LINK_ACEITOS = [
  'Não era eu, liguem 81 99999-0000',
  'telefone 81999990000',
  `veículo RENAVAM ${RENAVAM} vendido`,
  'protocolo do DETRAN 202612345678',
  ...AUTOS.map((a) => `Já contestei o auto ${a}`),
];

test('H2-fix2 link publico: so CPF/CNPJ de DV valido e recusado', () => {
  const refuses = personal.publicReasonContainsPersonalDocument;
  assert.ok(!isValidCpf(RENAVAM) && !isValidCpf('81999990000'));
  assert.ok(isValidCpf(CPF) && isValidCnpj(CNPJ_ALFA));
  for (const t of [...LINK_ACEITOS, 'numero 123.456.789-00']) assert.equal(refuses(t), false, `deveria aceitar: ${t}`);
  for (const doc of DOCS_VALIDOS) {
    assert.equal(refuses(`quem dirigia: ${doc}`), true, doc);
    assert.equal(refuses(`auto ${AUTOS[0]}, condutor ${doc}`), true, doc);
  }
  // auto cujo ano+numero por acaso fecha o DV de CPF: no link publico o auto passa
  let n = 0;
  while (!isValidCpf(`2026${String(n).padStart(7, '0')}`)) n += 1;
  assert.equal(refuses(`auto PRF-2026-${String(n).padStart(7, '0')}`), false);
});

test('H2-fix2 (HTTP): o link publico aceita telefone, recusa CPF falando so de CPF/CNPJ; o gestor mantem a regra', async () => {
  const log = [];
  const appPool = {
    async connect() {
      return {
        async query(sql) {
          const q = sql.trim();
          log.push(q);
          if (q.startsWith('SELECT role, ativo FROM frotas.usuarios')) return { rows: [{ role: 'ADMIN', ativo: true }], rowCount: 1 };
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
    async query(sql, params) { return (await this.connect()).query(sql, params); },
  };
  const server = createFrotasServer(new FrotasStore(fs.mkdtempSync(path.join(os.tmpdir(), 'frotas-h2fix2-m-'))), { authPools: { masterPool: appPool, appPool } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const token = signAuthToken({ sub: 'usr-1', tenantId: '135', email: 'u@h2fix2.local', name: 'U', role: 'ADMIN', cnpj: '55360360000196' });
  const post = async (p, body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${p}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Frotas-App-Version': 'teste' },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const decide = (contestReason) => post('/api/v1/public/m/135.tok1234567890abcdef/decide', { decision: 'CONTESTED', cpfLast4: '4725', contestReason });
  try {
    for (const t of LINK_ACEITOS) {
      log.length = 0;
      const r = await decide(t);
      assert.notEqual(r.status, 422, `${t}: ${JSON.stringify(r.body)}`);
      assert.ok(log.length > 0, `${t}: seguiu para o banco`);
    }
    log.length = 0;
    const bad = await decide(`meu CPF é 529.982.247-25`);
    assert.equal(bad.status, 422);
    assert.match(bad.body.error, /não pode conter CPF ou CNPJ/);
    assert.doesNotMatch(bad.body.error, /telefone|número longo/);
    assert.ok(!JSON.stringify(bad.body).includes('247'), 'a recusa nao ecoa o documento');
    assert.deepEqual(log, [], 'nada lido nem gravado');
    for (const p of ['/api/v1/fines/fin_1/contest', '/api/v1/fines/fin_1/cancel']) {
      const r = await post(p, { reason: 'liguem 81 99999-0000' });
      assert.equal(r.status, 422, p);
      assert.equal(r.body.error, personal.REASON_WITH_DOCUMENT_MESSAGE);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
});
