import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  parseOnboardArgs,
  provisionTenantTx,
  validateOnboardInput,
} from '../../scripts/onboard-tenant.mjs';
import {
  cleanupDemoNichesTx,
  seedDemoNichesTx,
} from '../../scripts/seed-demo-niches.mjs';
import {
  DEMO_TENANTS_BY_NICHE,
  DEMO_TENANT_ID_MAX,
  DEMO_TENANT_ID_MIN,
  computeSyntheticCnpj,
} from '../../apps/api/src/infra/demo-niches-catalog.ts';
import { isValidCnpj } from '../../packages/shared-domain/src/value-objects/br-validators.ts';
import { validateCnaeForNiches } from '../../packages/shared-domain/src/niches-catalog.ts';

function createMockTxClient() {
  const queries = [];
  return {
    queries,
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      queries.push({ sql: normalized, params });
      return { rows: [], rowCount: 1 };
    },
  };
}

test('Fase 21 (N6) — T1: onboard-tenant valida CNPJ/UF/CNAE, bloqueia 135 e nunca escreve em salesmasters_master (D-24)', () => {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'scripts/onboard-tenant.mjs'), 'utf8');
  assert.equal(/INSERT\s+INTO\s+public\.empresas/i.test(source), false);
  assert.equal(/UPDATE\s+public\.empresas/i.test(source), false);

  const validCnpj = computeSyntheticCnpj('990040040001');

  // A-07: UF obrigatoria
  assert.throws(
    () =>
      validateOnboardInput({
        cnpj: validCnpj,
        razao: 'Revenda Teste Ltda',
        nome: 'Ana',
        sobrenome: 'Souza',
        senha: 'SenhaForte@2026',
      }),
    /UF obrigatoria/i,
  );

  // CNAE 7490-1/04 bloqueado
  assert.throws(
    () =>
      validateOnboardInput({
        cnpj: validCnpj,
        razao: 'Revenda Teste Ltda',
        uf: 'PE',
        niche: 'REVENDA_USADOS',
        cnae: '7490-1/04',
        nome: 'Ana',
        sobrenome: 'Souza',
        senha: 'SenhaForte@2026',
      }),
    /CNAE incompativel/i,
  );

  // Protecao anti-135
  assert.throws(
    () =>
      validateOnboardInput({
        'empresa-id': '135',
        cnpj: validCnpj,
        razao: 'Nao Tocar 135 Ltda',
        uf: 'PE',
        niche: 'REVENDA_USADOS',
        nome: 'Ana',
        sobrenome: 'Souza',
        senha: 'SenhaForte@2026',
      }),
    /empresa_id 135/i,
  );

  const parsed = parseOnboardArgs([
    '--empresa-id',
    '9100',
    '--cnpj',
    validCnpj,
    '--razao',
    'Garagem Nova Recife Ltda',
    '--uf',
    'pe',
    '--niche',
    'REVENDA_USADOS',
    '--nome',
    'Carlos',
    '--sobrenome',
    'Lima',
    '--senha',
    'SenhaForte@2026',
  ]);
  const validated = validateOnboardInput(parsed);
  assert.equal(validated.empresaId, 9100);
  assert.equal(validated.uf, 'PE');
  assert.equal(validated.primaryCnae, '4511-1/02');
  assert.equal(validated.businessProfile, 'GARAGEM_RENAVE');
  assert.equal(validated.deveTrocarSenha, true); // B-V3-06
  assert.equal(validated.confirmApply, false); // dry-run por padrao
});

test('Fase 21 (N6) — T2: provisionTenantTx cria empresa, legal_entities com UF/is_primary, company_settings e ADMIN com troca de senha', async () => {
  const client = createMockTxClient();
  const validCnpj = computeSyntheticCnpj('990050050001');
  const input = validateOnboardInput({
    'empresa-id': '9101',
    cnpj: validCnpj,
    razao: 'Concessionaria Sol Nascente Ltda',
    uf: 'PE',
    niche: 'CONCESSIONARIA',
    brands: 'Toyota,Lexus',
    nome: 'Marina',
    sobrenome: 'Costa',
    senha: 'SenhaForte@2026',
  });

  const summary = await provisionTenantTx(client, input);
  assert.equal(summary.ok, true);
  assert.equal(summary.empresaId, 9101);
  assert.equal(summary.uf, 'PE');
  assert.equal(summary.businessProfile, 'GARAGEM_RENAVE');
  assert.equal(summary.deveTrocarSenha, true);

  const sqlAll = client.queries.map((q) => q.sql).join('\n');
  assert.ok(sqlAll.includes("set_config('app.empresa_id', $1, true)"));
  assert.ok(sqlAll.includes('INSERT INTO frotas.empresa'));
  assert.ok(sqlAll.includes('INSERT INTO frotas.legal_entities'));
  assert.ok(sqlAll.includes('is_primary'));
  assert.ok(sqlAll.includes('INSERT INTO frotas.company_settings'));
  assert.ok(sqlAll.includes('INSERT INTO frotas.usuarios'));
  // Garante que a senha em texto puro nunca vai nos params nem no summary
  assert.equal(JSON.stringify(summary).includes('SenhaForte@2026'), false);
  const userInsert = client.queries.find((q) => q.sql.includes('INSERT INTO frotas.usuarios'));
  assert.ok(userInsert);
  assert.equal(userInsert.params.includes('SenhaForte@2026'), false);
});

test('Fase 21 (N6) — T3: 3 empresas demo (9001..9003) cobrem os 3 nichos com CNPJs/CNAEs validos e seed+cleanup idempotentes', async () => {
  assert.equal(DEMO_TENANTS_BY_NICHE.length, 3);
  const niches = new Set(DEMO_TENANTS_BY_NICHE.map((t) => t.niche));
  assert.deepEqual(niches, new Set(['FROTA', 'REVENDA_USADOS', 'CONCESSIONARIA']));

  for (const t of DEMO_TENANTS_BY_NICHE) {
    assert.ok(t.empresaId >= DEMO_TENANT_ID_MIN && t.empresaId <= DEMO_TENANT_ID_MAX);
    assert.notEqual(t.empresaId, 135);
    assert.equal(isValidCnpj(t.cnpj), true, `CNPJ invalido para demo ${t.empresaId}`);
    const cnaeCheck = validateCnaeForNiches({
      niches: t.activeNiches,
      primaryCnae: t.primaryCnae,
      secondaryCnaes: [],
      isIteBodybuilder: false,
    });
    assert.equal(cnaeCheck.valid, true, `CNAE invalido para demo ${t.niche}: ${cnaeCheck.reason}`);
    if (t.niche === 'CONCESSIONARIA') {
      assert.ok(t.representedBrands.length > 0);
    }
    assert.ok(t.users.some((u) => u.role === 'ADMIN'));
    assert.ok(t.users.some((u) => u.role === 'OPERATOR'));
  }

  const client = createMockTxClient();
  const seeded = await seedDemoNichesTx(client);
  assert.equal(seeded.length, 3);

  const cleanupClient = createMockTxClient();
  const cleaned = await cleanupDemoNichesTx(cleanupClient);
  assert.deepEqual(cleaned.range, [9001, 9003]);
  assert.ok(cleanupClient.queries.some((q) => q.sql.includes('DELETE FROM frotas.empresa WHERE id BETWEEN $1 AND $2')));
});

test('Fase 21 (N6) — T4: App.tsx exibe banner Complete o cadastro da empresa condicionado a ADMIN e prontidao incompleta', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'apps/web/src/App.tsx'), 'utf8');
  assert.ok(appSource.includes('Complete o cadastro da empresa'));
  assert.ok(appSource.includes('showCompleteProfileBanner'));
  assert.ok(appSource.includes('Completar cadastro'));
});
