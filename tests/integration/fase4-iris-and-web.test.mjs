import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

function createTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-fase4-'));
  const store = new FrotasStore(tmpDir);
  const server = createFrotasServer(store);
  return { server, tmpDir };
}

async function loginDemo(baseUrl) {
  const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@frotas360.local',
      password: 'Frotas@2026',
    }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  return data.accessToken ?? data.token;
}

test('Fase 4 — IRIS Fase A (Conhecimento/Fronteira) + Rankings API + Portal Web Design System', async (t) => {
  const { server, tmpDir } = createTestServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await t.test('T1 (PLY-006): /health e /api/v1/iris/health reportam Fase A, mode disk, tools 0 e corpusLoaded', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.iris.phase, 'A');
    assert.equal(body.iris.mode, 'disk');
    assert.equal(body.iris.toolsEnabled, 0);
    assert.equal(body.iris.corpusLoaded, true);

    const token = await loginDemo(baseUrl);
    const irisHealth = await fetch(`${baseUrl}/api/v1/iris/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(irisHealth.status, 200);
    const hBody = await irisHealth.json();
    assert.equal(hBody.mode, 'disk');
  });

  await t.test('T2 (Seguranca JWT): POST /api/v1/iris/ask exige token JWT valido', async () => {
    const res = await fetch(`${baseUrl}/api/v1/iris/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Como funciona o SNE?' }),
    });
    assert.equal(res.status, 401);
  });

  await t.test('T3 (Fronteira R-14): IRIS Fase A recusa inventar numeros vivos da frota do cliente', async () => {
    const token = await loginDemo(baseUrl);

    for (const q of [
      'Quantas multas eu tenho abertas hoje?',
      'Quanto economizei neste mes?',
      'Qual motorista gerou maior custo?',
    ]) {
      const res = await fetch(`${baseUrl}/api/v1/iris/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question: q }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.refusedDataGuess, true, `Deveria recusar inventar dado para: "${q}"`);
      assert.equal(data.category, 'DATA_BOUNDARY_REFUSAL');
      assert.match(data.answer, /Fase A/i);
    }
  });

  await t.test('T4 (Conhecimento & Fronteiras §7): Responde SNE, NIC, Art. 30 e encaminha MeuDFe / TyresControl', async () => {
    const token = await loginDemo(baseUrl);
    const ask = async (question) => {
      const res = await fetch(`${baseUrl}/api/v1/iris/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question }),
      });
      assert.equal(res.status, 200);
      return res.json();
    };

    const sne = await ask('Como funciona o desconto SNE de 40%?');
    assert.equal(sne.refusedDataGuess, false);
    assert.match(sne.answer, /governo/i);

    const nic = await ask('O que gera multa NIC e como funciona o Zero-App?');
    assert.equal(nic.refusedDataGuess, false);
    assert.match(nic.answer, /CPF/i);

    const nfe = await ask('O Frotas 360 emite NF-e ou MDF-e?');
    assert.equal(nfe.category, 'PRODUCT_BOUNDARY');
    assert.match(nfe.answer, /MeuDFe/);

    const pneus = await ask('O sistema faz gestao de pneus e recapagem?');
    assert.equal(pneus.category, 'PRODUCT_BOUNDARY');
    assert.match(pneus.answer, /TyresControl/);
  });

  await t.test('T5 (Rankings & CORS): GET /api/v1/reports/rankings retorna rankings e header CORS', async () => {
    const token = await loginDemo(baseUrl);
    // CORS restrito (11/12/2026): a origem conhecida recebe o proprio valor de volta; nada de '*'
    const res = await fetch(`${baseUrl}/api/v1/reports/rankings`, {
      headers: { Authorization: `Bearer ${token}`, Origin: 'http://localhost:5173' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const alheio = await fetch(`${baseUrl}/api/v1/reports/rankings`, { headers: { Authorization: `Bearer ${token}`, Origin: 'https://site-alheio.example' } });
    assert.equal(alheio.headers.get('access-control-allow-origin'), null);
    const data = await res.json();
    assert.ok(data.financialSummary);
    assert.ok(Array.isArray(data.rankings.byDriver));
    assert.ok(Array.isArray(data.rankings.byPlate));
    assert.ok(data.rankings.byPlate.length > 0);
  });

  await t.test('T6 (Integridade apps/web): Design System migrado limpo sem dependencias do sandbox AI Studio', () => {
    const webDir = path.join(ROOT_DIR, 'apps', 'web');
    assert.equal(fs.existsSync(path.join(webDir, 'src', 'components', 'ControlTower.tsx')), true);
    assert.equal(fs.existsSync(path.join(webDir, 'src', 'components', 'DriverZeroApp.tsx')), true);
    assert.equal(fs.existsSync(path.join(webDir, 'src', 'components', 'IrisAssistantDrawer.tsx')), true);
    assert.equal(fs.existsSync(path.join(webDir, 'src', 'lib', 'apiClient.ts')), true);

    const pkg = JSON.parse(fs.readFileSync(path.join(webDir, 'package.json'), 'utf8'));
    assert.equal(Boolean(pkg.dependencies['@google/genai']), false);
    assert.equal(Boolean(pkg.dependencies.express), false);

    // Imagem rascunho nao foi copiada
    assert.equal(
      fs.existsSync(path.join(webDir, 'public', 'assets', 'aistudio', 'Tela_Parkink_854e6705.JPG')),
      false,
    );

    // IrisAssistantDrawer usa apiClient real (/api/v1/iris/ask)
    const drawerSrc = fs.readFileSync(
      path.join(webDir, 'src', 'components', 'IrisAssistantDrawer.tsx'),
      'utf8',
    );
    assert.match(drawerSrc, /askIrisPhaseAApi/);
    assert.match(drawerSrc, /Fase A \(Conhecimento/);
  });
});
