import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// H1 do v6: teste nao registrado no `npm test` nao roda. Todo *.test.mjs precisa estar em scripts.test.
test('H1 registro: todo arquivo *.test.mjs esta em scripts.test do package.json', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const script = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts.test;
  const missing = [];
  for (const dir of ['tests/contract', 'tests/integration']) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.test.mjs'))) {
      if (!script.includes(`${dir}/${f}`)) missing.push(`${dir}/${f}`);
    }
  }
  assert.deepEqual(missing, []);
});
