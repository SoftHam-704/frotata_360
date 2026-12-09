import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  connectWhatsappQrPg,
  disconnectWhatsappPg,
  estadoAposErroDeConsulta,
  handleEvolutionWebhookPg,
  normalizeBrWhatsappNumber,
  resolveAuthorizedInstanceName,
  sendWhatsappTextPg,
  validateEvolutionWebhookSecret,
} from '../../apps/api/src/infra/whatsapp-evolution.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

function createWppMockPools() {
  const canais = new Map();
  const auditEvents = [];

  const masterPool = {
    async connect() {
      return { query: (s, p) => this.query(s, p), release() {} };
    },
    async query(sql, params = []) {
      if (sql.includes("db_nome = 'renave'") && String(params[0]) === '55360360000196') {
        return { rows: [{ id: 135 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  const appPool = {
    canais,
    auditEvents,
    async connect() {
      let currentEmpresaId = null;
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          if (
            q === 'BEGIN' ||
            q === 'COMMIT' ||
            q === 'ROLLBACK' ||
            q.startsWith('SET LOCAL') ||
            q.startsWith('SELECT pg_advisory_xact_lock')
          ) {
            if (q === 'COMMIT' || q === 'ROLLBACK') currentEmpresaId = null;
            return { rows: [], rowCount: 0 };
          }
          if (q.startsWith("SELECT set_config('app.empresa_id'")) {
            currentEmpresaId = Number(params[0]);
            return { rows: [{ set_config: String(params[0]) }], rowCount: 1 };
          }
          if (q.startsWith('INSERT INTO frotas.wpp_canal')) {
            const key = `${params[0]}:${params[1]}`;
            const prev = canais.get(key);
            canais.set(key, {
              empresa_id: params[0],
              instancia: params[1],
              numero_vinculado: params[2] ?? prev?.numero_vinculado ?? null,
              status: params[3],
              ultima_conexao_at: params[4] ?? prev?.ultima_conexao_at ?? null,
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.wpp_canal')) {
            const row = canais.get(`${currentEmpresaId}:${params[0]}`);
            return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
          }
          if (q.includes('SELECT event_hash FROM frotas.audit_events')) {
            const last = auditEvents[auditEvents.length - 1];
            return { rows: last ? [{ event_hash: last.event_hash }] : [], rowCount: last ? 1 : 0 };
          }
          if (q.startsWith('INSERT INTO frotas.audit_events')) {
            auditEvents.push({
              action: params[2],
              entity_type: params[3],
              entity_id: params[4],
              payload_json: params[5],
              event_hash: params[8],
            });
            return { rows: [], rowCount: 1 };
          }
          throw new Error(`Query nao suportada no mock WPP: ${q}`);
        },
        release() {},
      };
    },
    async query() {
      return { rows: [], rowCount: 0 };
    },
  };

  return { masterPool, appPool };
}

test('Fase 7 — WhatsApp Evolution API (Padrao RepOne: cicatriz 404, autocura webhook, RLS e WORM)', async (t) => {
  await t.test('T1 (Cicatriz NDS REP): estadoAposErroDeConsulta retorna not_found SOMENTE em HTTP 404', () => {
    assert.equal(estadoAposErroDeConsulta(404), 'not_found');
    assert.equal(estadoAposErroDeConsulta(500), null);
    assert.equal(estadoAposErroDeConsulta(503), null);
    assert.equal(estadoAposErroDeConsulta(null), null);
    assert.equal(estadoAposErroDeConsulta(undefined), null);
  });

  await t.test('T2: normalizeBrWhatsappNumber, resolveAuthorizedInstanceName (403) e validateEvolutionWebhookSecret', () => {
    assert.equal(normalizeBrWhatsappNumber('(67) 99842-7710'), '5567998427710');
    assert.equal(normalizeBrWhatsappNumber('5511987143302'), '5511987143302');
    assert.equal(resolveAuthorizedInstanceName('55.360.360/0001-96'), '55360360000196');
    assert.throws(
      () => resolveAuthorizedInstanceName('55.360.360/0001-96', '12345678000195'),
      /Acesso nao autorizado/,
    );

    const prevSecret = process.env.EVOLUTION_WEBHOOK_SECRET;
    process.env.EVOLUTION_WEBHOOK_SECRET = 'segredo-teste-123';
    try {
      assert.equal(validateEvolutionWebhookSecret({ 'x-webhook-secret': 'segredo-teste-123' }), true);
      assert.equal(validateEvolutionWebhookSecret({}, 'segredo-teste-123'), true);
      assert.equal(validateEvolutionWebhookSecret({}, 'errado'), false);
    } finally {
      if (prevSecret === undefined) delete process.env.EVOLUTION_WEBHOOK_SECRET;
      else process.env.EVOLUTION_WEBHOOK_SECRET = prevSecret;
    }
  });

  await t.test('T3: connectWhatsappQrPg cria instancia SOMENTE em 404, nunca em 503, e reafirma webhook', async () => {
    const prevUrl = process.env.EVOLUTION_API_URL;
    const prevKey = process.env.EVOLUTION_API_KEY;
    const prevWh = process.env.WPP_WEBHOOK_URL;
    process.env.EVOLUTION_API_URL = 'https://evo.mock.local';
    process.env.EVOLUTION_API_KEY = 'mock-key';
    process.env.WPP_WEBHOOK_URL = 'https://frotas360.softham.com.br/api/v1/webhooks/evolution';

    try {
      const { appPool } = createWppMockPools();
      const calls404 = [];
      const mockFetch404 = async (url, init) => {
        const u = String(url);
        calls404.push(`${init?.method ?? 'GET'} ${u.replace('https://evo.mock.local', '')}`);
        if (u.includes('/instance/connectionState/')) {
          return { ok: false, status: 404, text: async () => 'Not found' };
        }
        if (u.includes('/instance/connect/')) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA' }),
          };
        }
        return { ok: true, status: 200, text: async () => '{}' };
      };

      const qrRes = await connectWhatsappQrPg(
        appPool,
        135,
        'usr_hamilton_admin',
        '55.360.360/0001-96',
        mockFetch404,
      );
      assert.equal(qrRes.status, 'QR_CODE');
      assert.ok(qrRes.qrcode?.startsWith('data:image/png;base64,'));
      assert.ok(calls404.some((c) => c.startsWith('POST /instance/create')));
      assert.ok(calls404.some((c) => c.startsWith('POST /webhook/set/55360360000196')));

      // Em erro 503, NAO pode chamar /instance/create
      const calls503 = [];
      const mockFetch503 = async (url, init) => {
        const u = String(url);
        calls503.push(`${init?.method ?? 'GET'} ${u.replace('https://evo.mock.local', '')}`);
        if (u.includes('/instance/connectionState/')) {
          return { ok: false, status: 503, text: async () => 'Gateway busy' };
        }
        if (u.includes('/instance/connect/')) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ base64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA' }),
          };
        }
        return { ok: true, status: 200, text: async () => '{}' };
      };

      await connectWhatsappQrPg(
        appPool,
        135,
        'usr_hamilton_admin',
        '55.360.360/0001-96',
        mockFetch503,
      );
      assert.equal(calls503.some((c) => c.includes('/instance/create')), false);

      // sendWhatsappTextPg envia { number: '55...', text, delay: 1000 } e grava WORM
      let sentBody = null;
      const sendRes = await sendWhatsappTextPg(
        appPool,
        135,
        'usr_hamilton_admin',
        '55.360.360/0001-96',
        { number: '(67) 99842-7710', text: 'Teste Zero-App' },
        async (_url, init) => {
          sentBody = JSON.parse(String(init?.body ?? '{}'));
          return { ok: true, status: 200, text: async () => '{"key":{"id":"msg1"}}' };
        },
      );
      assert.equal(sendRes.success, true);
      assert.equal(sentBody.number, '5567998427710');
      assert.equal(sentBody.delay, 1000);
      assert.ok(appPool.auditEvents.some((e) => e.action === 'WPP_MESSAGE_SENT'));

      // disconnectWhatsappPg trata 404 como desconectado
      const disc = await disconnectWhatsappPg(
        appPool,
        135,
        'usr_hamilton_admin',
        '55.360.360/0001-96',
        async () => ({ ok: false, status: 404, text: async () => 'not found' }),
      );
      assert.equal(disc.status, 'DISCONNECTED');
    } finally {
      if (prevUrl === undefined) delete process.env.EVOLUTION_API_URL;
      else process.env.EVOLUTION_API_URL = prevUrl;
      if (prevKey === undefined) delete process.env.EVOLUTION_API_KEY;
      else process.env.EVOLUTION_API_KEY = prevKey;
      if (prevWh === undefined) delete process.env.WPP_WEBHOOK_URL;
      else process.env.WPP_WEBHOOK_URL = prevWh;
    }
  });

  await t.test('T4: Webhook connection.update filtra db_nome=renave e salva numero_vinculado; Migration 003 tem RLS+FORCE', async () => {
    const { masterPool, appPool } = createWppMockPools();
    const handled = await handleEvolutionWebhookPg(masterPool, appPool, {
      event: 'connection.update',
      instance: '55360360000196',
      data: { state: 'open', ownerJid: '5567999991234@s.whatsapp.net' },
    });
    assert.equal(handled.handled, true);
    assert.equal(handled.empresaId, 135);
    assert.equal(appPool.canais.get('135:55360360000196')?.numero_vinculado, '5567999991234');

    const ignored = await handleEvolutionWebhookPg(masterPool, appPool, {
      event: 'connection.update',
      instance: '99999999000199',
      data: { state: 'open' },
    });
    assert.equal(ignored.handled, false);

    const mig = fs.readFileSync(
      path.join(ROOT_DIR, 'database', 'migrations', '003_frotas_wpp_canal.sql'),
      'utf8',
    );
    assert.match(mig, /ENABLE ROW LEVEL SECURITY/);
    assert.match(mig, /FORCE ROW LEVEL SECURITY/);
    assert.match(mig, /TO frotas_app/);
  });
});
