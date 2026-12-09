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
  });
});
