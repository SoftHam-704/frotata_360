import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const dash = readFileSync('apps/web/src/components/renave/RenaveDealerDashboardView.tsx', 'utf8');

test('G1: painel da garagem nao contem conteudo fabricado retirado', () => {
  for (const term of ['splineHistory', '12000', 'Meta Loja', 'runRenaveAptitudeApi', 'ÓTIMO', 'Integrado · Regular']) {
    assert.equal(dash.includes(term), false, `painel ainda contem: ${term}`);
  }
});

test('G1/G7: a tela fiscal de demonstracao da garagem foi aposentada em favor do modulo Fiscal', () => {
  assert.equal(existsSync('apps/web/src/components/renave/GarageNfeFiscalView.tsx'), false);
  const app = readFileSync('apps/web/src/App.tsx', 'utf8');
  assert.equal(app.includes('GarageNfeFiscalView'), false);
  assert.equal(app.includes('dealer-nfe-fiscal'), false);
  assert.ok(app.includes("tabId === 'fiscal'"));
});
