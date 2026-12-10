import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dash = readFileSync('apps/web/src/components/renave/RenaveDealerDashboardView.tsx', 'utf8');
const fiscal = readFileSync('apps/web/src/components/renave/GarageNfeFiscalView.tsx', 'utf8');

test('G1: painel da garagem nao contem conteudo fabricado retirado', () => {
  for (const term of ['splineHistory', '12000', 'Meta Loja', 'runRenaveAptitudeApi', 'ÓTIMO', 'Integrado · Regular']) {
    assert.equal(dash.includes(term), false, `painel ainda contem: ${term}`);
  }
});

test('G1: tela fiscal nao contem aprovacao, validacao ou calculo fabricados', () => {
  for (const term of [
    'approvedByAccountant: true',
    'XSD 4.00 OK',
    'Pronto MeuDFe',
    'Pronto p/ MeuDFe',
    'ibsTestCents',
    'cbsTestCents',
    'Conciliado ✓',
  ]) {
    assert.equal(fiscal.includes(term), false, `tela fiscal ainda contem: ${term}`);
  }
  assert.ok(fiscal.includes('Demonstração — não emite nem valida nota fiscal'));
});
