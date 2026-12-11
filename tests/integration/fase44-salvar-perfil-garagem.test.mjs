import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { upsertCompanySettingsTx } from '../../apps/api/src/infra/company-settings-pg.ts';

// Bug achado em 2026-12-11 (provado no banco real): o INSERT ... ON CONFLICT das configuracoes nao levava os nichos.
// O Postgres confere a regra chk_company_settings_profile_consistent na linha PROPOSTA antes do ON CONFLICT; sem
// nichos entra o padrao ARRAY['FROTA'] e garagem/hibrido nunca conseguiam salvar. A linha proposta agora leva nichos.

function recordingClient() {
  const log = [];
  return {
    log,
    async query(sql, params = []) {
      log.push({ sql, params });
      if (/INSERT INTO frotas\.company_settings/.test(sql)) {
        return { rows: [{ empresa_id: 7, business_profile: params[1], brand_subtitle: 'x', dealer_cnae_principal: null, dealer_uf: 'PE',
          renave_integrator_provider: 'SERPRO_HOMOLOG', show_dealer_prep_costs: false, updated_by_user_id: 'u', updated_at: new Date().toISOString() }], rowCount: 1 };
      }
      if (/audit_events/.test(sql) && /SELECT/i.test(sql)) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 0 };
    },
  };
}

test('Fase 44: a linha proposta das configuracoes leva nichos coerentes com o perfil (garagem)', async () => {
  const c = recordingClient();
  await upsertCompanySettingsTx(c, 7, 'u', { businessProfile: 'GARAGEM_RENAVE', dealerUf: 'PE', dealerCnaePrincipal: '4511-1/02', renaveIntegratorProvider: 'SERPRO_HOMOLOG' });
  const ins = c.log.find((l) => /INSERT INTO frotas\.company_settings/.test(l.sql));
  assert.ok(ins, 'INSERT feito');
  assert.match(ins.sql, /active_niches, primary_niche/);
  assert.deepEqual(ins.params[8], ['REVENDA_USADOS']);
  assert.equal(ins.params[9], 'REVENDA_USADOS');
  assert.equal(ins.params[10], false, 'sem nichos informados, a linha existente mantem os seus');
  assert.match(ins.sql, /CASE WHEN \$11::boolean THEN EXCLUDED\.active_niches ELSE frotas\.company_settings\.active_niches END/);
});

test('Fase 44: nichos informados sao gravados tambem na atualizacao', async () => {
  const c = recordingClient();
  await upsertCompanySettingsTx(c, 7, 'u', { businessProfile: 'HIBRIDO', dealerUf: 'PE', dealerCnaePrincipal: '4511-1/02', renaveIntegratorProvider: 'SERPRO_HOMOLOG' },
    { activeNiches: ['CONCESSIONARIA', 'FROTA'], primaryNiche: 'CONCESSIONARIA' });
  const ins = c.log.find((l) => /INSERT INTO frotas\.company_settings/.test(l.sql));
  assert.deepEqual(ins.params[8], ['CONCESSIONARIA', 'FROTA']);
  assert.equal(ins.params[9], 'CONCESSIONARIA');
  assert.equal(ins.params[10], true);
});

test('Fase 44: o perfil completo e salvo numa transacao so e sem catch que engula erro', () => {
  const src = readFileSync('apps/api/src/infra/company-profile-service.ts', 'utf8');
  const fn = src.slice(src.indexOf('export async function upsertFullCompanySettingsPg'));
  const body = fn.slice(0, fn.indexOf('\nexport ') > 0 ? fn.indexOf('\nexport ') : fn.length);
  assert.equal((body.match(/withTenantContext\(/g) ?? []).length, 1, 'uma transacao so para gravar');
  assert.ok(body.includes('upsertCompanySettingsTx('), 'configuracoes gravadas dentro da mesma transacao');
  assert.equal(/catch\s*\{/.test(body), false, 'nenhum catch silencioso');
  assert.ok(body.includes("appendWormEventTx(client, empresaId,"), 'auditoria com empresaId');
});
