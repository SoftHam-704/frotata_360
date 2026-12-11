/**
 * Fase T4 (war game v5) — CRUDs de frota e Zero-App honestos: textos da A4 (NIC = 2x, exposicao total = 3x),
 * simulador so em desenvolvimento (D-49), CRUDs sem valores padrao nem data fixa, CPF mascarado na edicao,
 * exclusao de multa recusada quando ha trilha de economia/indicacao e mensagem do link publico.
 * Fontes: project-war-game/specs/TF-fontes-juridicas.md (CTB art. 257 par. 8o). Testes estaticos e pool falso; nenhum banco real.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { FineFlowBlockedError, deleteFinePg } from '../../apps/api/src/infra/control-tower-pg.ts';
import {
  PUBLIC_MESSAGE_EXPIRED,
  PUBLIC_MESSAGE_NOT_ELIGIBLE,
  getPublicNominationPreviewPg,
} from '../../apps/api/src/infra/public-zero-app-pg.ts';
import { computeDateValidityStatus, todayCivilDaySP } from '../../apps/web/src/data/crudSeedData.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(entry.name)) continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Varredura de texto proibido (A4) em apps/api, apps/web e docs (RECADO-* sao de terceiros)
// ---------------------------------------------------------------------------
const SCAN_EXT = /\.(ts|tsx|md|html)$/;
const scanFiles = [...walk('apps/api/src'), ...walk('apps/web/src'), ...walk('docs')].filter(
  (f) => SCAN_EXT.test(f) && !path.basename(f).startsWith('RECADO'),
);

const FORBIDDEN = [
  { re: /multa multiplicada|multiplica(m)? (o|a) (valor|multa)|multiplica(da)? pelo n[uú]mero de infra/i, why: 'redacao antiga do art. 257 par. 8o (revogada)' },
  { re: /multa NIC dobrada|NIC dobrad|NIC em dobro|cobran[cç]a em dobro|dobra o valor da autua/i, why: 'NIC e 2x a multa original, nao "dobrada"' },
  { re: /prova gps/i, why: 'nao ha prova GPS (R-101)' },
  { re: /timestamp NTP\.br|prova NTP\.br/i, why: 'o carimbo e a hora do servidor, nao NTP.br' },
];

test('T4 varredura: nenhum texto da redacao antiga do NIC, "Prova GPS" ou NTP.br em apps/api, apps/web e docs', () => {
  const hits = [];
  for (const file of scanFiles) {
    read(file).split(/\r?\n/).forEach((line, i) => {
      for (const { re, why } of FORBIDDEN) if (re.test(line)) hits.push(`${file}:${i + 1} (${why})`);
    });
  }
  assert.deepEqual(hits, []);
});

test('T4 varredura: "tempo real" so onde ha calculo em tempo real (desconto SNE do formulario)', () => {
  const hits = [];
  for (const file of scanFiles) {
    read(file).split(/\r?\n/).forEach((line, i) => {
      if (/tempo real|real-time/i.test(line)) hits.push(`${file}:${i + 1}`);
    });
  }
  // unica ocorrencia aceita: o desconto SNE do formulario de multas recalcula a cada tecla digitada (real)
  assert.deepEqual(hits.filter((h) => !h.startsWith('apps/web/src/components/crud/modules/FinesCrud.tsx')), []);
});

test('T4 A4: WhatsApp, IRIS e tela do motorista dizem 2x a multa original; WhatsApp informa o prazo legal, nunca 72 h', () => {
  const pg = read('apps/api/src/infra/control-tower-pg.ts');
  const from = pg.indexOf('SoftHam Frotas 360 — Indicação de Condutor (NIC)');
  const wpp = pg.slice(from, pg.indexOf('].join', from));
  assert.match(wpp, /multa NIC, que é 2× a multa original \(CTB art\. 257, § 8º\)/);
  assert.match(wpp, /vale até o prazo legal informado: \$\{formatDateSP\(baseResult\.linkExpiresAt\)\}/);
  assert.doesNotMatch(wpp, /72/);

  const iris = read('apps/api/src/infra/iris-phase-a.ts');
  assert.match(iris, /vale 2x a multa original/);
  assert.match(iris, /exposicao total \(multa \+ NIC\) e 3x a multa original/);

  const zero = read('apps/web/src/components/DriverZeroApp.tsx');
  assert.match(zero, /2× a multa original/);
  assert.doesNotMatch(zero, /nicMultiplier/);

  const pub = read('apps/web/src/components/PublicDriverZeroAppView.tsx');
  assert.match(pub, /vale até o prazo legal para indicar o condutor/);
  assert.doesNotMatch(pub, /72 ?h|multiplicada|Prova WORM/);
});

// ---------------------------------------------------------------------------
// 2. D-49: simulador so em desenvolvimento
// ---------------------------------------------------------------------------
test('T4 D-49: simulador "Fluxo Zero-App (390px)" so existe com import.meta.env.DEV (menu, aba, atalhos, IRIS e teste de CPF)', () => {
  const app = read('apps/web/src/App.tsx');
  const navStart = app.indexOf('...(import.meta.env.DEV');
  assert.ok(navStart > 0, 'menu do simulador precisa estar atras de import.meta.env.DEV');
  const navBlock = app.slice(navStart, app.indexOf(': []),', navStart));
  assert.match(navBlock, /driver-zero-app/);
  assert.match(navBlock, /Fluxo Zero-App \(390px\)/);
  assert.equal(app.split('Fluxo Zero-App (390px)').length - 1, 1, 'o rotulo do menu nao aparece fora do guard');
  assert.match(app, /import\.meta\.env\.DEV && tabId === 'driver-zero-app'/);
  // "Abrir Zero-App" (telas da T3) nao abre o simulador em producao
  assert.match(app, /openViewTab\(import\.meta\.env\.DEV \? 'driver-zero-app' : 'control-tower'\)/);

  const iris = read('apps/web/src/components/IrisAssistantDrawer.tsx');
  assert.equal((iris.match(/import\.meta\.env\.DEV && apiReply\.suggestedView === 'driver-zero-app'/g) ?? []).length, 2);

  const zero = read('apps/web/src/components/DriverZeroApp.tsx');
  const sim = zero.indexOf('Preencher dígito de teste');
  assert.ok(sim > 0);
  assert.match(zero.slice(sim - 700, sim), /import\.meta\.env\.DEV \?/);
});

test('T4 D-49: a rota publica /m/:token existe e nao depende do simulador', () => {
  const main = read('apps/web/src/main.tsx') + read('apps/web/src/App.tsx');
  assert.match(main, /PublicDriverZeroAppView/);
  assert.match(main, /\/m\//);
});

// ---------------------------------------------------------------------------
// 3. CRUDs: sem valor padrao inventado, sem data fixa, urgencia coerente
// ---------------------------------------------------------------------------
const CRUD_FILES = walk('apps/web/src/components/crud').filter((f) => /\.tsx?$/.test(f));

test('T4 CRUDs: nenhuma data fixa de referencia (2026-12-09 etc.) em crud/** nem em crudSeedData', () => {
  for (const file of CRUD_FILES) {
    assert.doesNotMatch(read(file), /['"]20\d\d-\d\d-\d\d['"]|new Date\(['"]20\d\d/, `${file} tem data fixa`);
  }
  const seed = read('apps/web/src/data/crudSeedData.ts');
  assert.doesNotMatch(seed, /new Date\('20\d\d/);
  assert.doesNotMatch(seed, /'20\d\d-\d\d-\d\d'/, 'sem sementes de frota com datas fixas');
  assert.match(seed, /timeZone: 'America\/Sao_Paulo'/);
});

test('T4 CRUDs: rascunhos de veiculo, motorista e multa vazios (sem UF, categoria, filial, validade ou ano padrao)', () => {
  const veh = read('apps/web/src/components/crud/modules/VehiclesCrud.tsx');
  const draftV = veh.slice(veh.indexOf('function createEmptyVehicleDraft'), veh.indexOf('function toDraft'));
  for (const field of ["uf: ''", "crlvValidUntil: ''", "exerciseYear: ''", "filialName: ''", "filialCnpj: ''"]) {
    assert.ok(draftV.includes(field), `veiculo: ${field}`);
  }
  assert.doesNotMatch(veh, /Campinas|14\.892\.310|'Veículo da frota'/);

  const drv = read('apps/web/src/components/crud/modules/DriversCrud.tsx');
  const draftD = drv.slice(drv.indexOf('function createEmptyDriverDraft'), drv.indexOf('function toDraft'));
  for (const field of ["cnhCategory: ''", "cnhValidUntil: ''", "filial: ''"]) {
    assert.ok(draftD.includes(field), `motorista: ${field}`);
  }
  assert.doesNotMatch(drv, /Campinas|2028-06-30|cnhPoints|toxicol/i);

  const fines = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  const draftF = fines.slice(fines.indexOf('function createEmptyFineDraft'), fines.indexOf('function toDraft'));
  for (const field of ["originalValue: ''", "ctbCode: ''", "dateTime: ''", "sneEligible: 'nao_sei'", "deadlineMode: 'none'"]) {
    assert.ok(draftF.includes(field), `multa: ${field}`);
  }
  assert.doesNotMatch(fines, /745-50/);
});

test('T4 CRUDs: "urgente" usa a faixa de 72 h do prazo real, vencido e sem prazo ficam separados e visiveis', () => {
  const fines = read('apps/web/src/components/crud/modules/FinesCrud.tsx');
  assert.match(fines, /deadlineState === 'URGENTE'/);
  assert.match(fines, /deadlineState === 'VENCIDO'/);
  assert.match(fines, /DESCONHECIDO/);
  assert.match(fines, /A_CONFIRMAR/);
  assert.match(fines, /sem prazo confirmado/);
  assert.doesNotMatch(fines, /draftNicDaysLeft <= 3/, 'o badge do formulario nao usa mais "<= 3 dias"');
  assert.match(fines, /draftHoursLeft <= 72/);
  assert.match(read('apps/web/src/App.tsx'), /nominationDeadline\?\.state === 'URGENTE'/);
});

test('T4 computeDateValidityStatus usa o dia civil de hoje em Sao Paulo (nao uma data de referencia)', () => {
  const noon = Date.parse('2026-12-11T15:00:00Z');
  assert.equal(todayCivilDaySP(Date.parse('2026-12-11T02:30:00Z')), '2026-12-10', '23:30 em SP ainda e dia 10');
  assert.equal(todayCivilDaySP(noon), '2026-12-11');
  const expired = computeDateValidityStatus('2026-12-10', noon);
  assert.deepEqual([expired.label, expired.tone], ['Vencido há 1d', 'critical']);
  assert.equal(computeDateValidityStatus('2026-12-11', noon).label, 'Vence em 0d', 'vale ate o fim do dia da validade');
  assert.equal(computeDateValidityStatus('2027-06-01', noon).label, 'Regular');
  assert.equal(computeDateValidityStatus('', noon).label, 'Sem data');
  // o resultado muda com o relogio (nao ha referencia fixa)
  assert.equal(computeDateValidityStatus('2026-12-10', Date.parse('2026-12-09T15:00:00Z')).label, 'Vence em 1d');
});

// ---------------------------------------------------------------------------
// 4. DriversCrud: CPF so obrigatorio na criacao; nunca inteiro
// ---------------------------------------------------------------------------
test('T4 DriversCrud: CPF obrigatorio so na criacao; edicao vazia = manter; nunca mostra o CPF inteiro', () => {
  const drv = read('apps/web/src/components/crud/modules/DriversCrud.tsx');
  assert.match(drv, /if \(!editingId && cpfDigits < 11\)/);
  assert.match(drv, /editingId && cpfDigits > 0 && cpfDigits < 11/);
  assert.match(drv, /required=\{!editingId\}/);
  assert.match(drv, /cpf: '',\r?\n\s+cpfCurrentMasked: record\.cpf/, 'na edicao o campo comeca vazio');
  assert.match(drv, /\.\.\.\(draft\.cpf\.replace\(\/\\D\/g, ''\)\.length === 11 \? \{ cpf: draft\.cpf \} : \{\}\)/, 'o PUT so leva cpf completo');
  assert.match(drv, /cpf: d\.cpfMasked \|\| \(d\.cpf \? maskCpfPrivacy\(d\.cpf\) : ''\)/, 'a lista usa o CPF mascarado');
  assert.doesNotMatch(drv, /maskCpf\(d\.cpf/);
  const api = read('apps/web/src/lib/apiClient.ts');
  assert.match(api.slice(api.indexOf('export function updateDriverApi')), /cpf\?: string;/);
  // a API aceita o PUT sem CPF (COALESCE) e ignora CPF mascarado
  const pg = read('apps/api/src/infra/control-tower-pg.ts');
  assert.match(pg, /cpf = COALESCE\(\$3, cpf\)/);
  assert.match(pg, /input\.cpf && !input\.cpf\.includes\('\*'\)/);
});

// ---------------------------------------------------------------------------
// 5. Exclusao de multa: trilha so de inclusao
// ---------------------------------------------------------------------------
function deletePool({ savings = false, terms = false, exists = true } = {}) {
  const writes = [];
  const client = {
    async query(sql, params = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL|SELECT set_config|SELECT pg_advisory_xact_lock)/i.test(q)) return { rows: [], rowCount: 0 };
      if (/EXISTS \(SELECT 1 FROM frotas\.audited_savings/.test(q)) {
        return { rows: [{ has_savings: savings, has_terms: terms }], rowCount: 1 };
      }
      if (/^(INSERT|UPDATE|DELETE)/i.test(q)) writes.push({ q, params });
      if (/^DELETE FROM frotas\.traffic_fines/i.test(q)) {
        return { rows: exists ? [{ id: params[0], ait_number: 'AIT-1' }] : [], rowCount: exists ? 1 : 0 };
      }
      if (/count\(\*\)::int AS total FROM frotas\.audit_events/.test(q)) return { rows: [{ total: 0 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  return { pool: { async connect() { return client; }, async query(s, p) { return client.query(s, p); } }, writes };
}

for (const [name, opts] of [
  ['economia registrada', { savings: true }],
  ['termo de indicacao', { terms: true }],
  ['economia e termo', { savings: true, terms: true }],
]) {
  test(`T4 deleteFinePg recusa com 409 quando a multa tem ${name} e nao apaga nada`, async () => {
    const p = deletePool(opts);
    await assert.rejects(
      () => deleteFinePg(p.pool, 135, 'usr_1', 'fin_1'),
      (err) => {
        assert.ok(err instanceof FineFlowBlockedError);
        assert.equal(err.statusCode, 409);
        assert.equal(err.code, 'MULTA_COM_TRILHA');
        assert.equal(
          err.message,
          'Multa com indicação ou economia registrada não pode ser excluída; registre a contestação/cancelamento.',
        );
        return true;
      },
    );
    assert.equal(p.writes.filter((w) => /^DELETE/i.test(w.q)).length, 0, 'nenhum DELETE (nem de termos nem de economia nem da multa)');
    assert.equal(p.writes.length, 0, 'nada gravado, nem evento de exclusao');
  });
}

test('T4 deleteFinePg: multa sem vinculo e excluida (so a multa, com evento de auditoria); inexistente continua erro', async () => {
  const p = deletePool();
  const out = await deleteFinePg(p.pool, 135, 'usr_1', 'fin_1');
  assert.deepEqual(out, { deleted: true, id: 'fin_1' });
  const deletes = p.writes.filter((w) => /^DELETE/i.test(w.q));
  assert.equal(deletes.length, 1);
  assert.match(deletes[0].q, /DELETE FROM frotas\.traffic_fines/);
  assert.ok(p.writes.some((w) => /INSERT INTO frotas\.audit_events/.test(w.q)), 'FINE_DELETED auditado');
  await assert.rejects(() => deleteFinePg(deletePool({ exists: false }).pool, 135, 'usr_1', 'nope'), /Multa nao encontrada/);
});

test('T4 servidor: o 409 da exclusao sai pelo tratamento de FineFlowBlockedError, com mensagem e codigo', () => {
  const server = read('apps/api/src/server.ts');
  assert.match(server, /err instanceof FineFlowBlockedError\) \{\s*sendJson\(res, err\.statusCode, \{ error: err\.message, code: err\.code \}\)/);
  const pg = read('apps/api/src/infra/control-tower-pg.ts');
  const body = pg.slice(pg.indexOf('export async function deleteFinePg'));
  assert.doesNotMatch(body.slice(0, body.indexOf('\n}\n')), /DELETE FROM frotas\.(audited_savings|driver_nomination_terms)/);
});

// ---------------------------------------------------------------------------
// 6. Link publico: mensagem sem jargao quando expirou ou nao admite indicacao
// ---------------------------------------------------------------------------
function previewPool({ expiresMs, admite = true, decision = 'PENDING' }) {
  const token = '135.AbCdEfGhIjKlMnOpQrStUvWxYz123456';
  const row = {
    term_id: 'trm_1', decision, expires_at: new Date(expiresMs).toISOString(), term_hash_sha256: null,
    signed_at_ntp: null, contest_reason: null, company_name: 'Empresa Teste Ltda', driver_name: 'Carlos Mendes',
    plate: 'ABC1D23', ait_number: 'PRF-1', issuing_agency: 'PRF', description: 'Excesso de velocidade',
    infraction_date: '2026-12-01T12:00:00Z', driver_id_deadline: new Date(expiresMs).toISOString(),
    original_amount_cents: 19523, sne_eligible: null, admite_indicacao: admite,
    // T5 (M4): multa em aberto e termo do condutor indicado
    fine_status: 'OPEN', nominated_driver_id: 'drv_1', term_driver_id: 'drv_1',
  };
  const client = {
    async query(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      if (/FROM frotas\.driver_nomination_terms t/.test(q)) return { rows: [row], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    release() {},
  };
  return { token, pool: { async connect() { return client; } } };
}

test('T4 link publico: prazo legal encerrado e multa que nao admite indicacao devolvem mensagem pronta, sem jargao', async () => {
  const now = Date.parse('2026-12-11T15:00:00Z');
  const expired = previewPool({ expiresMs: now - 3_600_000 });
  const a = await getPublicNominationPreviewPg(expired.pool, expired.token, now);
  assert.equal(a.unavailableReason, 'PRAZO_LEGAL_ENCERRADO');
  assert.equal(a.unavailableMessage, PUBLIC_MESSAGE_EXPIRED);
  assert.equal(a.expired, true);

  const notEligible = previewPool({ expiresMs: now + 86_400_000, admite: false });
  const b = await getPublicNominationPreviewPg(notEligible.pool, notEligible.token, now);
  assert.equal(b.unavailableReason, 'NAO_ADMITE_INDICACAO');
  assert.equal(b.unavailableMessage, PUBLIC_MESSAGE_NOT_ELIGIBLE);

  // sem dado de cabimento (null) NAO bloqueia; ja decidido nao mostra mensagem de indisponivel
  const unknown = previewPool({ expiresMs: now + 86_400_000, admite: null });
  assert.equal((await getPublicNominationPreviewPg(unknown.pool, unknown.token, now)).unavailableReason, null);
  const decided = previewPool({ expiresMs: now - 3_600_000, decision: 'ACCEPTED' });
  assert.equal((await getPublicNominationPreviewPg(decided.pool, decided.token, now)).unavailableReason, null);

  for (const msg of [PUBLIC_MESSAGE_EXPIRED, PUBLIC_MESSAGE_NOT_ELIGIBLE]) {
    assert.doesNotMatch(msg, /NIC|SNE|CTB|WORM|SHA|token|72/i);
  }
  assert.match(PUBLIC_MESSAGE_EXPIRED, /prazo legal/);
});

test('T4 pagina publica: mostra a mensagem do servidor e a validade "ate o prazo legal" em horario de Sao Paulo', () => {
  const pub = read('apps/web/src/components/PublicDriverZeroAppView.tsx');
  assert.match(pub, /data\.unavailableMessage/);
  assert.match(pub, /data\.unavailableReason \|\| data\.expired/);
  assert.match(pub, /timeZone: 'America\/Sao_Paulo'/);
});
