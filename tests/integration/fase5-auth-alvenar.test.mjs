import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AuthServiceError,
  buildLoginKey,
  createUserPg,
  loginByCnpjAndNamePg,
  normalizeLoginPart,
} from '../../apps/api/src/infra/auth-service.ts';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

function createAuthTestPools() {
  const usuarios = [];
  const loginAttempts = [];
  const masterEmpresas = new Map([
    [
      '12345678000195',
      {
        id: 104,
        cnpj: '12345678000195',
        razao_social: 'Transportadora Modelo Ltda',
        status: 'ATIVO',
        bloqueio_ativo: 'N',
        db_nome: 'renave',
        db_schema: 'frotas',
      },
    ],
  ]);

  const masterPool = {
    async connect() {
      return { query: (sql, params) => this.query(sql, params), release() {} };
    },
    async query(sql, params = []) {
      if (sql.includes('FROM public.empresas')) {
        const row = masterEmpresas.get(String(params[0]));
        return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  const appPool = {
    usuarios,
    loginAttempts,
    async connect() {
      let currentEmpresaId = null;
      return {
        async query(sql, params = []) {
          const q = sql.trim();
          if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK' || q.startsWith('SET LOCAL')) {
            if (q === 'COMMIT' || q === 'ROLLBACK') currentEmpresaId = null;
            return { rows: [], rowCount: 0 };
          }
          if (q.startsWith("SELECT set_config('app.empresa_id'")) {
            currentEmpresaId = Number(params[0]);
            return { rows: [{ set_config: String(params[0]) }], rowCount: 1 };
          }
          if (q.includes('SELECT id FROM frotas.usuarios')) {
            const found = usuarios.find(
              (u) =>
                u.empresa_id === currentEmpresaId &&
                u.nome_normalizado === params[1] &&
                u.sobrenome_normalizado === params[2],
            );
            return { rows: found ? [{ id: found.id }] : [], rowCount: found ? 1 : 0 };
          }
          if (q.startsWith('INSERT INTO frotas.usuarios')) {
            usuarios.push({
              id: params[0],
              empresa_id: params[1],
              nome: params[2],
              sobrenome: params[3],
              nome_normalizado: params[4],
              sobrenome_normalizado: params[5],
              email: params[6],
              senha_hash: params[7],
              role: params[8],
              deve_trocar_senha: params[9],
              ativo: true,
              ultimo_login_em: null,
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.login_attempts')) {
            const sinceMs = new Date(params[2]).getTime();
            const failed = loginAttempts.filter(
              (a) =>
                a.empresa_id === currentEmpresaId &&
                a.login_key === params[1] &&
                a.success === false &&
                new Date(a.attempted_at).getTime() >= sinceMs,
            ).length;
            return { rows: [{ failed_count: failed }], rowCount: 1 };
          }
          if (q.includes('FROM frotas.usuarios') && q.includes('senha_hash')) {
            const found = usuarios.find(
              (u) =>
                u.empresa_id === currentEmpresaId &&
                u.nome_normalizado === params[1] &&
                u.sobrenome_normalizado === params[2],
            );
            return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
          }
          if (q.startsWith('INSERT INTO frotas.login_attempts')) {
            const isSuccess = q.includes('TRUE');
            loginAttempts.push({
              empresa_id: params[0],
              login_key: params[1],
              ip_address: params[2],
              success: isSuccess,
              attempted_at: params[3],
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('UPDATE frotas.usuarios SET ultimo_login_em')) {
            const u = usuarios.find((x) => x.id === params[0]);
            if (u) u.ultimo_login_em = params[1];
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.company_settings')) {
            return { rows: [], rowCount: 0 };
          }
          throw new Error(`Query nao suportada no pool auth: ${q}`);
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

test('Fase 5 — Autenticacao Padrao Alvenar (CNPJ + Nome + Sobrenome + Senha, Missao 131)', async (t) => {
  await t.test('T1 (Missao 131): Login ignora acento/caixa e bloqueia cadastro de gemeo de acento', async () => {
    assert.equal(normalizeLoginPart('  José  '), 'jose');
    assert.equal(buildLoginKey('JOSÉ', 'Valadares'), 'jose|valadares');

    const { masterPool, appPool } = createAuthTestPools();
    await createUserPg(appPool, 104, {
      nome: 'José',
      sobrenome: 'Valadares',
      email: 'financeiro@transp.com.br',
      senha: 'SenhaForte#2026',
      role: 'ADMIN',
      deveTrocarSenha: true,
    });

    // Gemeo sem acento bloqueado
    await assert.rejects(
      () =>
        createUserPg(appPool, 104, {
          nome: 'Jose',
          sobrenome: 'VALADARES',
          email: 'outro@transp.com.br',
          senha: 'OutraSenha#2026',
        }),
      (err) => err instanceof AuthServiceError && err.code === 'DUPLICATE_USER_NAME',
    );

    // Variacoes sem acento e caixa entram normalmente
    for (const [n, s] of [
      ['JOSE', 'VALADARES'],
      ['josé', 'valadares'],
      ['  José ', 'Valadarés'],
    ]) {
      const res = await loginByCnpjAndNamePg({
        masterPool,
        appPool,
        cnpj: '12.345.678/0001-95',
        nome: n,
        sobrenome: s,
        senha: 'SenhaForte#2026',
        ipAddress: '127.0.0.1',
      });
      assert.ok(res.accessToken);
      assert.equal(res.tenant.empresaId, 104);
      assert.equal(res.user.deveTrocarSenha, true);
    }
  });

  await t.test('T2: Dois usuarios da mesma empresa compartilham o mesmo e-mail corporativo sem conflito', async () => {
    const { masterPool, appPool } = createAuthTestPools();

    await createUserPg(appPool, 104, {
      nome: 'Carlos',
      sobrenome: 'Mendes',
      email: 'financeiro@transp.com.br',
      senha: 'SenhaCarlos#1',
      role: 'FLEET_MANAGER',
    });
    await createUserPg(appPool, 104, {
      nome: 'Ana',
      sobrenome: 'Paula',
      email: 'financeiro@transp.com.br',
      senha: 'SenhaAna#2',
      role: 'OPERATOR',
    });

    const r1 = await loginByCnpjAndNamePg({
      masterPool,
      appPool,
      cnpj: '12345678000195',
      nome: 'Carlos',
      sobrenome: 'Mendes',
      senha: 'SenhaCarlos#1',
      ipAddress: '127.0.0.1',
    });
    const r2 = await loginByCnpjAndNamePg({
      masterPool,
      appPool,
      cnpj: '12345678000195',
      nome: 'Ana',
      sobrenome: 'Paula',
      senha: 'SenhaAna#2',
      ipAddress: '127.0.0.1',
    });

    assert.equal(r1.user.nome, 'Carlos');
    assert.equal(r2.user.nome, 'Ana');
    assert.equal(r1.user.email, r2.user.email);
  });

  await t.test('T3: Rate-limit unificado conta JOSE e JOSÉ como a mesma chave e bloqueia apos 5 erros', async () => {
    const { masterPool, appPool } = createAuthTestPools();
    const nowMs = new Date('2026-12-09T08:00:00.000Z').getTime();

    await createUserPg(appPool, 104, {
      nome: 'José',
      sobrenome: 'Silva',
      senha: 'Correta#2026',
    });

    const variants = ['JOSE', 'José', 'josé', 'Jose', 'JOSÉ'];
    for (let i = 0; i < 5; i += 1) {
      await assert.rejects(
        () =>
          loginByCnpjAndNamePg({
            masterPool,
            appPool,
            cnpj: '12345678000195',
            nome: variants[i],
            sobrenome: 'Silva',
            senha: 'errada',
            ipAddress: '127.0.0.1',
            nowMs: nowMs + i * 1000,
          }),
        (err) => err instanceof AuthServiceError && err.code === 'INVALID_CREDENTIALS',
      );
    }

    await assert.rejects(
      () =>
        loginByCnpjAndNamePg({
          masterPool,
          appPool,
          cnpj: '12345678000195',
          nome: 'José',
          sobrenome: 'Silva',
          senha: 'Correta#2026',
          ipAddress: '127.0.0.1',
          nowMs: nowMs + 10_000,
        }),
      (err) => err instanceof AuthServiceError && err.code === 'TOO_MANY_ATTEMPTS',
    );
  });

  await t.test('T4: POST /api/v1/auth/login aceita payload Alvenar { cnpj, nome, sobrenome, senha }', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-auth-'));
    const store = new FrotasStore(tmpDir);
    const server = createFrotasServer(store);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cnpj: '12.345.678/0001-95',
          nome: 'Gestor',
          sobrenome: 'Frota',
          senha: 'Frotas@2026',
        }),
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.accessToken);
    } finally {
      await new Promise((r) => server.close(r));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await t.test('T5: Tela LoginScreen.tsx segue o modelo Alvenar (4 campos, Lembrar sem senha, Caps Lock e Telemetria)', () => {
    const loginPath = path.join(ROOT_DIR, 'apps', 'web', 'src', 'components', 'LoginScreen.tsx');
    assert.equal(fs.existsSync(loginPath), true);
    const src = fs.readFileSync(loginPath, 'utf8');

    assert.match(src, /name="cnpj"/);
    assert.match(src, /name="nome"/);
    assert.match(src, /name="sobrenome"/);
    assert.match(src, /name="senha"/);
    assert.match(src, /autoComplete="off"/);
    assert.match(src, /Lembrar meus dados neste computador/);
    assert.match(src, /Caps Lock/);
    assert.match(src, /Servidor:/);
    assert.match(src, /Relógio:/);
    assert.match(src, /Endereço:/);
    assert.match(src, /Tela:/);
    assert.match(src, /<SoftHamLogo compact \/>/);
    assert.match(src, /data-mode/);
    assert.match(src, /frotas-blade/);
    assert.match(src, /frotas-blade-edge/);
    assert.match(src, /frotas-blade-sucesso/);
    assert.match(src, /prefers-reduced-motion/);
    assert.match(src, /Carregando ambiente de trabalho/);
  });

  await t.test('T6 (Runtime Postgres RLS): createFrotasServer com authPools valida 200/401/403/429, /health e /auth/me', async () => {
    const { masterPool, appPool } = createAuthTestPools();
    // Adiciona empresa bloqueada para testar HTTP 403
    const baseQuery = masterPool.query.bind(masterPool);
    masterPool.query = async (sql, params = []) => {
      if (sql.includes('FROM public.empresas') && String(params[0]) === '99999999000199') {
        return {
          rows: [
            {
              id: 105,
              cnpj: '99999999000199',
              razao_social: 'Empresa Bloqueada Ltda',
              status: 'ATIVO',
              bloqueio_ativo: 'S',
              db_nome: 'renave',
              db_schema: 'frotas',
            },
          ],
          rowCount: 1,
        };
      }
      return baseQuery(sql, params);
    };

    await createUserPg(appPool, 104, {
      nome: 'Hamilton',
      sobrenome: 'Silva',
      email: 'gestao@transp.com.br',
      senha: 'SenhaReal#2026',
      role: 'ADMIN',
      deveTrocarSenha: false,
    });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-pgauth-'));
    const store = new FrotasStore(tmpDir);
    const server = createFrotasServer(store, {
      authPools: { masterPool, appPool, dbRoleName: 'frotas_app' },
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/health`);
      assert.equal(healthRes.status, 200);
      const health = await healthRes.json();
      assert.equal(health.authBackend, 'postgres-rls');
      assert.equal(health.dbRole, 'frotas_app');

      // Login valido -> 200 + JWT com tenantName
      const okRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cnpj: '12.345.678/0001-95',
          nome: 'hamilton',
          sobrenome: 'SILVA',
          senha: 'SenhaReal#2026',
        }),
      });
      assert.equal(okRes.status, 200);
      const okData = await okRes.json();
      assert.ok(okData.accessToken);
      assert.equal(okData.user.tenantId, '104');
      assert.equal(okData.user.tenantName, 'Transportadora Modelo Ltda');
      assert.equal(okData.user.cnpj, '12345678000195');

      // /api/v1/auth/me retorna tenantName e cnpj direto do JWT
      const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${okData.accessToken}` },
      });
      assert.equal(meRes.status, 200);
      const me = await meRes.json();
      assert.equal(me.tenantId, '104');
      assert.equal(me.tenantName, 'Transportadora Modelo Ltda');
      assert.equal(me.cnpj, '12345678000195');

      // Empresa bloqueada no porteiro -> 403
      const blockedRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cnpj: '99.999.999/0001-99',
          nome: 'Hamilton',
          sobrenome: 'Silva',
          senha: 'SenhaReal#2026',
        }),
      });
      assert.equal(blockedRes.status, 403);

      // 5 erros -> 401; 6a tentativa -> 429
      for (let i = 0; i < 5; i += 1) {
        const badRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cnpj: '12.345.678/0001-95',
            nome: 'Hamilton',
            sobrenome: 'Silva',
            senha: 'errada',
          }),
        });
        assert.equal(badRes.status, 401);
      }

      const lockRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cnpj: '12.345.678/0001-95',
          nome: 'Hamilton',
          sobrenome: 'Silva',
          senha: 'SenhaReal#2026',
        }),
      });
      assert.equal(lockRes.status, 429);
    } finally {
      await new Promise((r) => server.close(r));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await t.test('T7 (Portal Web Gate): App.tsx exige LoginBladeView, persiste em sessionStorage, oferece Sair e passa authToken para IRIS', () => {
    const appPath = path.join(ROOT_DIR, 'apps', 'web', 'src', 'App.tsx');
    const src = fs.readFileSync(appPath, 'utf8');
    assert.match(src, /LoginBladeView/);
    assert.match(src, /sessionStorage/);
    assert.match(src, /LogOut/);
    assert.match(src, /if \(!session\)/);
    assert.match(src, /authToken=\{session\.accessToken\}/);
  });
});
