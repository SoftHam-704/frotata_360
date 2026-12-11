import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// H1 do v6 (itens 1, 2, 7-13 e textos C2/C3/C5/C6/C7): varredura estatica dos literais que mentem ou inventam dado.
const root = new URL('../../', import.meta.url);
const read = (rel) => fs.readFileSync(new URL(rel, root), 'utf8');
const renaveDir = fileURLDir('apps/web/src/components/renave');
function fileURLDir(rel) {
  const abs = fileURLToPath(new URL(`../../${rel}`, import.meta.url));
  return fs.readdirSync(abs).filter((f) => f.endsWith('.tsx')).map((f) => `${rel}/${f}`);
}
const garageFiles = [
  ...renaveDir,
  'apps/api/src/infra/renave-dealer-pg.ts',
  'apps/api/src/infra/renave-dealer-panel.ts',
];

const FORBIDDEN = [
  [/'PE'|"PE"/, "literal 'PE'"],
  [/useState\(\s*'[0-9]/, 'useState numerico para dinheiro'],
  [/\b1\.12\b/, 'multiplicador 1.12'],
  [/'Prata'/, "cor padrao 'Prata'"],
  [/\b25000\b/, 'km padrao 25000'],
  [/Recife/, 'Recife fixo'],
  [/bastidores/i, 'bastidores'],
  [/enviadas à integradora/, 'enviadas a integradora'],
  [/RENAVE ✓/, 'RENAVE com check'],
  [/Margem Líquida/, 'Margem Liquida'],
  [/detect[aá]vel no SPED/i, 'detectavel no SPED'],
  [/e-CNPJ A1/, 'e-CNPJ A1'],
  [/aptidão prévia/i, 'aptidao previa'],
  [/comunicação de venda feita/i, 'comunicacao de venda feita'],
];

test('H1 textos: nenhum literal proibido nos arquivos da garagem', () => {
  for (const rel of garageFiles) {
    const txt = read(rel);
    for (const [re, label] of FORBIDDEN) {
      assert.ok(!re.test(txt), `${rel}: ${label}`);
    }
  }
});

test('H1 textos: nada de "comunicado" nos textos de venda da tela', () => {
  const txt = read('apps/web/src/components/renave/GarageOperationsViews.tsx');
  assert.ok(!/comunicado/i.test(txt), 'a venda nao diz "comunicado"');
  assert.ok(!/transferido/i.test(txt), 'a venda nao diz "transferido"');
});

test('H1 textos: os textos honestos novos (C2, C3, C5, C6, C7, cofre) estao presentes', () => {
  const ops = read('apps/web/src/components/renave/GarageOperationsViews.tsx');
  const stock = read('apps/web/src/components/renave/GarageStockCrud.tsx');
  const pg = read('apps/api/src/infra/renave-dealer-pg.ts');
  assert.ok(ops.includes('Veículo próprio da loja (art. 16'), 'C2');
  assert.ok(ops.includes('obrigação fiscal a confirmar com o contador'), 'C2 contador');
  assert.ok(ops.includes('RENAVE simulado, não enviado'), 'registro interno honesto');
  assert.ok(stock.includes('art. 11, § 2º'), 'C3 debitos e restricoes');
  assert.ok(pg.includes('art. 5º, VI'), 'C6');
  assert.ok(pg.includes('Certificado digital e-CNPJ ICP-Brasil válido (arts. 10 e 30)'), 'C7');
  assert.ok(pg.includes('Certificado ativo no cofre de certificados'), 'cofre');
  assert.ok(pg.includes('Envie o arquivo .pfx/.p12 válido no cofre de certificados.'), 'cofre pendente');
});

test('H1 textos: prefixos de registro interno SIM-* nos dois modos e nada de RENAVE-ENT/SAI no servidor', () => {
  const pg = read('apps/api/src/infra/renave-dealer-pg.ts');
  for (const p of ['SIM-ENT-', 'SIM-SAI-', 'SIM-EST-', 'SIM-APT-']) assert.ok(pg.includes(p), p);
  assert.ok(!/RENAVE-(ENT|SAI|EST|APT)-/.test(pg), 'prefixo antigo que parecia protocolo oficial');
});

test('H1 textos: a venda nao soma nem multiplica dinheiro no cliente (margem bruta so quando ha custo)', () => {
  const ops = read('apps/web/src/components/renave/GarageOperationsViews.tsx');
  assert.ok(ops.includes('Margem bruta estimada (venda − compra − preparação)'));
  assert.ok(!/Margem l[ií]quida/i.test(ops));
});
