import test from 'node:test';
import assert from 'node:assert/strict';
import { centsToReaisText, maskBrlInput, parseBrlToCents } from '../../packages/shared-domain/src/brl-money.ts';

// H1 do v6, item 4: moeda BR por funcao pura unica. Armadilha: Number("85.000") vira 85.

const cents = (raw) => {
  const r = parseBrlToCents(raw);
  assert.equal(r.ok, true, `"${raw}" deveria ser aceito: ${JSON.stringify(r)}`);
  return r.vazio ? 'vazio' : r.cents;
};
const refused = (raw, pattern) => {
  const r = parseBrlToCents(raw);
  assert.equal(r.ok, false, `"${raw}" deveria ser recusado`);
  if (pattern) assert.match(r.error, pattern, `mensagem de "${raw}"`);
};

test('H1 moeda: aceita os formatos brasileiros e devolve centavos inteiros', () => {
  assert.equal(cents('R$ 1.234,56'), 123456);
  assert.equal(cents(' 85 '), 8500);
  assert.equal(cents('85.000'), 8_500_000);
  assert.equal(cents('85.000,00'), 8_500_000);
  assert.equal(cents('85000'), 8_500_000);
  assert.equal(cents('85000,5'), 8_500_050);
  assert.equal(cents('0,01'), 1);
  assert.equal(cents('1,5'), 150);
  assert.equal(cents('1.500'), 150_000);
  assert.equal(cents('r$85,00'), 8500);
  assert.equal(cents('99.999.999,99'), 9_999_999_999);
  // espaco nao separavel (colado de PDF/WhatsApp)
  assert.equal(cents('R$ 85.000,00'), 8_500_000);
  assert.equal(cents('85 000'), 8_500_000);
});

test('H1 moeda: ponto que nao e milhar nunca vira centavo ("1500.50" nao e 1.500,50 nem 15,00)', () => {
  refused('1500.50', /vírgula/);
  refused('85.5', /vírgula/);
  refused('1.50', /vírgula/);
  refused('1.5000', /vírgula/);
  refused('85,000.00', /Ponto depois da vírgula/);
});

test('H1 moeda: recusas (negativo, 3 casas, lixo, duas virgulas, teto)', () => {
  refused('-1', /negativo não é aceito/);
  refused('R$ -10,00', /negativo/);
  refused('0,001', /No máximo 2 casas/);
  refused('abc', /só números/);
  refused('1,2,3', /única vírgula/);
  refused('100.000.000,00', /teto/);
  refused('99999999999', /teto/);
  refused(',50');
  refused('85,');
  refused(85000); // so texto: numero JS nunca entra por aqui
});

test('H1 moeda: vazio devolve vazio (quem chama decide: preparo pode, venda nao)', () => {
  assert.deepEqual(parseBrlToCents(''), { ok: true, vazio: true, cents: null });
  assert.deepEqual(parseBrlToCents('   '), { ok: true, vazio: true, cents: null });
  assert.deepEqual(parseBrlToCents('R$'), { ok: true, vazio: true, cents: null });
});

test('H1 moeda: ida e volta sem ponto flutuante e mascara de digitacao', () => {
  for (const c of [0, 1, 99, 100, 123456, 8_500_050, 9_999_999_999]) {
    assert.equal(cents(centsToReaisText(c)), c, `ida e volta de ${c}`);
  }
  assert.equal(centsToReaisText(8_500_050), '85000,50');
  assert.equal(centsToReaisText(-1), '');
  assert.equal(maskBrlInput('R$ 1.234,5-6,7'), '1.234,567');
  assert.equal(maskBrlInput('abc'), '');
});
