import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createUserPg } from '../../apps/api/src/infra/auth-service.ts';
import { FrotasStore } from '../../apps/api/src/infra/store.ts';
import { createFrotasServer } from '../../apps/api/src/server.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

function createFullRlsMockPools() {
  const empresa = { id: 135, cnpj: '55360360000196', razao_social: 'Empresa Homologacao Frotas 360 Ltda' };
  const legalEntities = [{ id: 'le_homolog_matriz', empresa_id: 135 }];
  const usuarios = [];
  const loginAttempts = [];
  const vehicles = [];
  const drivers = [];
  const assignments = [];
  const fines = [];
  const terms = [];
  const savings = [];
  const certs = [];
  const auditEvents = [];

  const masterPool = {
    async connect() {
      return { query: (s, p) => this.query(s, p), release() {} };
    },
    async query(sql, params = []) {
      if (sql.includes('FROM public.empresas') && String(params[0]) === '55360360000196') {
        return {
          rows: [
            {
              id: 135,
              cnpj: '55360360000196',
              razao_social: empresa.razao_social,
              status: 'ATIVO',
              bloqueio_ativo: 'N',
              db_nome: 'renave',
              db_schema: 'frotas',
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  const appPool = {
    auditEvents,
    savings,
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
          if (q.includes('FROM frotas.empresa')) {
            return { rows: currentEmpresaId === 135 ? [empresa] : [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.legal_entities')) {
            const rows = legalEntities.filter((r) => r.empresa_id === currentEmpresaId);
            return { rows, rowCount: rows.length };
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
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.login_attempts')) {
            return { rows: [{ failed_count: 0 }], rowCount: 1 };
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
            loginAttempts.push(params);
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('UPDATE frotas.usuarios SET ultimo_login_em')) {
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('INSERT INTO frotas.vehicles')) {
            vehicles.push({
              id: params[0],
              empresa_id: params[1],
              legal_entity_id: params[2],
              plate: params[3],
              renavam: params[4],
              uf: params[5],
              model_name: params[6],
              crlv_expires_at: params[7],
              crlv_expires_at_source: params[8],
              has_active_gravame: params[9],
              status: 'ACTIVE',
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.vehicles WHERE plate = $1')) {
            const found = vehicles.find((v) => v.empresa_id === currentEmpresaId && v.plate === params[0]);
            return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
          }
          if (q.includes('FROM frotas.vehicles')) {
            const rows = vehicles.filter((v) => v.empresa_id === currentEmpresaId);
            return { rows, rowCount: rows.length };
          }
          if (q.startsWith('INSERT INTO frotas.drivers')) {
            drivers.push({
              id: params[0],
              empresa_id: params[1],
              name: params[2],
              cpf: params[3],
              cnh_number: params[4],
              cnh_category: params[5],
              cnh_expires_at: params[6],
              phone_whatsapp: params[7],
              status: 'ACTIVE',
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.drivers WHERE id = $1')) {
            const found = drivers.find((d) => d.empresa_id === currentEmpresaId && d.id === params[0]);
            return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
          }
          if (q.includes('FROM frotas.drivers')) {
            const rows = drivers.filter((d) => d.empresa_id === currentEmpresaId);
            return { rows, rowCount: rows.length };
          }
          if (q.includes('FROM frotas.vehicle_driver_assignments')) {
            return { rows: assignments.filter((a) => a.empresa_id === currentEmpresaId), rowCount: 0 };
          }
          if (q.startsWith('INSERT INTO frotas.traffic_fines')) {
            fines.push({
              id: params[0],
              empresa_id: params[1],
              vehicle_id: params[2],
              plate: params[3],
              ait_number: params[4],
              issuing_agency: params[5],
              infraction_code: params[6],
              description: params[7],
              infraction_date: params[8],
              notification_date: params[9],
              sne_deadline: params[10],
              sne_deadline_source: params[11],
              driver_id_deadline: params[12],
              driver_id_deadline_source: params[13],
              original_amount_cents: params[14],
              sne_eligible: params[15],
              admite_indicacao: params[17],
              driver_id_pending: true,
              nominated_driver_id: params[18],
              status: 'OPEN',
              created_at: new Date().toISOString(),
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.traffic_fines WHERE id = $1')) {
            const found = fines.find((f) => f.empresa_id === currentEmpresaId && f.id === params[0]);
            return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
          }
          if (q.includes('FROM frotas.traffic_fines')) {
            const rows = fines.filter((f) => f.empresa_id === currentEmpresaId);
            return { rows, rowCount: rows.length };
          }
          if (q.startsWith('UPDATE frotas.traffic_fines')) {
            const f = fines.find((x) => x.id === params[0] && x.empresa_id === currentEmpresaId);
            if (f) {
              if (q.includes("status = 'DRIVER_NOMINATED'")) {
                f.status = 'DRIVER_NOMINATED';
                f.driver_id_pending = false;
                f.nominated_driver_id = params[1];
              } else if (q.includes("status = 'DRIVER_CONTESTED'")) {
                f.status = 'DRIVER_CONTESTED';
              } else if (q.includes('SET nominated_driver_id = $2')) {
                f.nominated_driver_id = params[1];
              }
            }
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('INSERT INTO frotas.driver_nomination_terms')) {
            terms.push({
              id: params[0],
              empresa_id: params[1],
              fine_id: params[2],
              driver_id: params[3],
              decision: q.includes("'ACCEPTED'")
                ? 'ACCEPTED'
                : q.includes("'CONTESTED'")
                  ? 'CONTESTED'
                  : 'PENDING',
              contest_reason: q.includes("'CONTESTED'") ? params[5] : null,
              signed_at_ntp: new Date().toISOString(),
              created_at: new Date().toISOString(),
            });
            return { rows: [], rowCount: 1 };
          }
          if (q.includes("FROM frotas.driver_nomination_terms") && q.includes("decision = 'PENDING'")) {
            const found = terms.find(
              (t) => t.empresa_id === currentEmpresaId && t.fine_id === params[0] && t.decision === 'PENDING',
            );
            return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
          }
          if (q.includes('FROM frotas.driver_nomination_terms')) {
            const rows = terms.filter((t) => t.empresa_id === currentEmpresaId);
            return { rows, rowCount: rows.length };
          }
          if (q.startsWith('UPDATE frotas.driver_nomination_terms')) {
            const t = terms.find((x) => x.id === params[0]);
            if (t) {
              t.decision = q.includes("'ACCEPTED'") ? 'ACCEPTED' : 'CONTESTED';
              if (t.decision === 'CONTESTED') t.contest_reason = params[1];
            }
            return { rows: [], rowCount: 1 };
          }
          if (q.startsWith('INSERT INTO frotas.audited_savings')) {
            const exists = savings.some(
              (s) => s.empresa_id === params[1] && s.fine_id === params[2] && s.event_type === 'NIC_AVOIDED_BY_NOMINATION',
            );
            if (!exists) {
              savings.push({
                id: params[0],
                empresa_id: params[1],
                fine_id: params[2],
                event_type: 'NIC_AVOIDED_BY_NOMINATION',
                avoided_cost_cents: params[3],
                occurred_at: params[4],
              });
            }
            return { rows: [], rowCount: 1 };
          }
          if (q.includes('FROM frotas.audited_savings')) {
            const rows = savings.filter((s) => s.empresa_id === currentEmpresaId);
            return { rows, rowCount: rows.length };
          }
          if (q.includes('FROM frotas.company_settings')) {
            return { rows: [], rowCount: 0 };
          }
          if (q.includes('FROM frotas.certificates_a1')) {
            return { rows: certs, rowCount: certs.length };
          }
          if (q.includes('FROM frotas.wpp_canal')) {
            return { rows: [], rowCount: 0 };
          }
          if (q.includes('SELECT count(*)::int AS total FROM frotas.audit_events')) {
            const n = auditEvents.filter((e) => e.empresa_id === currentEmpresaId).length;
            return { rows: [{ total: n }], rowCount: 1 };
          }
          if (q.includes('SELECT event_hash FROM frotas.audit_events')) {
            const list = auditEvents.filter((e) => e.empresa_id === currentEmpresaId);
            const last = list[list.length - 1];
            return { rows: last ? [{ event_hash: last.event_hash }] : [], rowCount: last ? 1 : 0 };
          }
          if (q.startsWith('INSERT INTO frotas.audit_events')) {
            auditEvents.push({
              id: auditEvents.length + 1,
              empresa_id: params[0],
              actor_user_id: params[1],
              action: params[2],
              entity_type: params[3],
              entity_id: params[4],
              payload_json: params[5],
              occurred_at_ntp: params[6],
              prev_hash: params[7],
              event_hash: params[8],
            });
            return { rows: [], rowCount: 1 };
          }
          throw new Error(`Query nao suportada no mock RLS: ${q}`);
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

test('Fase 6 — Torre de Controle 360 conectada ao PostgreSQL RLS+FORCE (CRUD + NIC + ROI Honesto + WORM)', async (t) => {
  const { masterPool, appPool } = createFullRlsMockPools();
  await createUserPg(appPool, 135, {
    nome: 'Hamilton',
    sobrenome: 'Silva',
    senha: 'SenhaForte#2026',
    role: 'ADMIN',
    deveTrocarSenha: false,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frotas360-fase6-'));
  const store = new FrotasStore(tmpDir);
  const server = createFrotasServer(store, {
    authPools: { masterPool, appPool, dbRoleName: 'frotas_app' },
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((r) => server.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cnpj: '55.360.360/0001-96',
      nome: 'Hamilton',
      sobrenome: 'Silva',
      senha: 'SenhaForte#2026',
    }),
  });
  assert.equal(loginRes.status, 200);
  const { accessToken } = await loginRes.json();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${accessToken}`,
    // T5 (A5): gravar multa exige o cabecalho da versao do app (o front novo sempre o envia)
    'X-Frotas-App-Version': 'teste',
  };

  await t.test('T1: CRUD Veiculo + Motorista + Multa + Dispatch Link + Confirmacao NIC valida CPF e grava WORM/ROI', async () => {
    const vehRes = await fetch(`${baseUrl}/api/v1/vehicles`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        plate: 'ABC1D23',
        renavam: '01234567890',
        uf: 'SP',
        modelName: 'Volvo FH 540',
      }),
    });
    assert.equal(vehRes.status, 201);

    const drvRes = await fetch(`${baseUrl}/api/v1/drivers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Carlos Eduardo',
        cpf: '38492018219',
        cnhNumber: '04829103847',
        cnhCategory: 'AE',
        cnhExpiresAt: '2027-12-31',
        phoneWhatsapp: '19998427710',
      }),
    });
    assert.equal(drvRes.status, 201);
    const drv = await drvRes.json();

    const fineRes = await fetch(`${baseUrl}/api/v1/fines`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        plate: 'ABC1D23',
        aitNumber: 'PRF-2026-10001',
        issuingAgency: 'PRF',
        infractionDateIso: new Date().toISOString(),
        // T2 (D-44 c): sem prazo informado nem notificacao nao ha prazo; aqui o prazo vem da data de notificacao
        notificationDate: new Date().toISOString().slice(0, 10),
        admiteIndicacao: true,
        description: 'Excesso de velocidade',
        originalAmountCents: 19523,
        driverId: drv.id,
      }),
    });
    assert.equal(fineRes.status, 201);
    const fine = await fineRes.json();
    assert.equal(fine.nominationDeadline.source, 'NOTIFICACAO');
    assert.equal(fine.sneDeadline.source, null);
    assert.equal(fine.sneEligible, null);

    // Dispatch Zero-App link
    const dispRes = await fetch(`${baseUrl}/api/v1/fines/${fine.id}/dispatch-link`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    assert.equal(dispRes.status, 200);

    // Confirmacao com 4 digitos errados -> 422
    const badConfirm = await fetch(`${baseUrl}/api/v1/fines/${fine.id}/confirm-indication`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ cpfLast4: '0000' }),
    });
    assert.equal(badConfirm.status, 422);

    // Confirmacao com 4 digitos corretos (8219) -> 200 + ROI + WORM
    const okConfirm = await fetch(`${baseUrl}/api/v1/fines/${fine.id}/confirm-indication`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ cpfLast4: '8219' }),
    });
    assert.equal(okConfirm.status, 200);

    const ovRes = await fetch(`${baseUrl}/api/v1/control-tower/overview`, { headers });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.company.name, 'Empresa Homologacao Frotas 360 Ltda');
    assert.equal(ov.vehicles.length, 1);
    assert.equal(ov.drivers.length, 1);
    assert.equal(ov.infractions.length, 1);
    assert.equal(ov.infractions[0].status, 'driver_confirmed');
    // D-52 (a): o clique do gestor registra a indicacao mas NAO credita economia (so o aceite do condutor pelo link)
    assert.equal(ov.kpis.auditedNic, 0);
    assert.equal(ov.drivers[0].cpf, undefined, 'M2: nenhuma lista devolve CPF inteiro');
    assert.equal(ov.drivers[0].cpfMasked, '***.***.182-19');
    assert.ok(ov.periodReport.blocos.prazos.fonte);
    assert.equal(ov.auditCount, 5); // vehicle + driver + fine + dispatch + confirm
  });

  await t.test('T2: Frontend App.tsx, ControlTower.tsx e 4 CRUDs em 2 abas consomem API real sem lixo AI Studio', () => {
    const webDir = path.join(ROOT_DIR, 'apps', 'web');
    const appSrc = fs.readFileSync(path.join(webDir, 'src', 'App.tsx'), 'utf8');
    const towerSrc = fs.readFileSync(
      path.join(webDir, 'src', 'components', 'ControlTower.tsx'),
      'utf8',
    );
    assert.match(appSrc, /fetchControlTowerOverviewApi/);
    assert.match(appSrc, /SaveInCloud RLS\+FORCE/);
    assert.match(appSrc, /VehiclesCrud/);
    assert.match(appSrc, /DriversCrud/);
    assert.match(appSrc, /FinesCrud/);
    assert.match(appSrc, /UsersCrud/);
    assert.doesNotMatch(towerSrc, /COMPANY_PROFILE/);
    assert.match(towerSrc, /CockpitArcGauge/);
    assert.match(towerSrc, /TacticalDossierPanel/);

    for (const rel of [
      'src/components/crud/CrudTwoTabShell.tsx',
      'src/components/crud/CrudFormSection.tsx',
      'src/components/dashboard/DashboardVisuals.tsx',
      'src/components/dashboard/TacticalDossierPanel.tsx',
      'src/components/auth/LoginBladeView.tsx',
    ]) {
      assert.equal(fs.existsSync(path.join(webDir, rel)), true, `Missing ${rel}`);
    }

    const pkg = JSON.parse(fs.readFileSync(path.join(webDir, 'package.json'), 'utf8'));
    assert.equal(Boolean(pkg.dependencies['@google/genai']), false);
    assert.equal(Boolean(pkg.dependencies.express), false);
  });
});
