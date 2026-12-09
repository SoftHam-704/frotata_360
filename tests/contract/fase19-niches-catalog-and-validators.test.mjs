import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_MARKET_NICHE_IDS,
  MARKET_NICHES_CATALOG,
  deriveBusinessProfile,
  evaluateReadiness,
  getNicheConcreteSignature,
  isRouteAllowedForNiches,
  nichesFromLegacyProfile,
  normalizeNicheList,
  resolveEnabledModules,
  resolveHomeView,
  validateCnaeForNiches,
} from '../../packages/shared-domain/src/niches-catalog.ts';
import { RENAVE_ELIGIBLE_PRIMARY_CNAES } from '../../packages/shared-domain/src/uf-capabilities.ts';
import {
  formatCnaeCode,
  isValidCep,
  isValidCnpj,
  isValidCpf,
  normalizeCep,
} from '../../packages/shared-domain/src/value-objects/br-validators.ts';

test('Fase 19 (War Game v3 N3) — Catalogo de Nichos e Validacoes Puras', async (t) => {
  await t.test('T1 (Anti-nicho decorativo): nenhum par de nichos e identico nos 6 pontos concretos', () => {
    const signatures = new Map();
    for (const id of ALL_MARKET_NICHE_IDS) {
      const sig = getNicheConcreteSignature(id);
      assert.equal(
        signatures.has(sig),
        false,
        `Nicho ${id} possui os 6 pontos identicos a ${signatures.get(sig)}`,
      );
      signatures.set(sig, id);

      const cnaes = MARKET_NICHES_CATALOG[id].acceptedPrimaryCnaes;
      if (cnaes) {
        for (const c of cnaes) {
          assert.ok(
            RENAVE_ELIGIBLE_PRIMARY_CNAES.has(c),
            `CNAE ${c} do nicho ${id} nao existe em RENAVE_ELIGIBLE_PRIMARY_CNAES`,
          );
        }
      }
    }
  });

  await t.test('T2: deriveBusinessProfile, nichesFromLegacyProfile e erros em entradas invalidas', () => {
    assert.equal(deriveBusinessProfile(['FROTA']), 'FROTA');
    assert.equal(deriveBusinessProfile(['REVENDA_USADOS']), 'GARAGEM_RENAVE');
    assert.equal(deriveBusinessProfile(['CONCESSIONARIA']), 'GARAGEM_RENAVE');
    assert.equal(deriveBusinessProfile(['REVENDA_USADOS', 'CONCESSIONARIA']), 'GARAGEM_RENAVE');
    assert.equal(deriveBusinessProfile(['REVENDA_USADOS', 'FROTA']), 'HIBRIDO');
    assert.equal(deriveBusinessProfile(['CONCESSIONARIA', 'FROTA']), 'HIBRIDO');

    assert.deepEqual(nichesFromLegacyProfile('FROTA'), {
      activeNiches: ['FROTA'],
      primaryNiche: 'FROTA',
    });
    assert.deepEqual(nichesFromLegacyProfile('GARAGEM_RENAVE'), {
      activeNiches: ['REVENDA_USADOS'],
      primaryNiche: 'REVENDA_USADOS',
    });
    assert.deepEqual(nichesFromLegacyProfile('HIBRIDO'), {
      activeNiches: ['REVENDA_USADOS', 'FROTA'],
      primaryNiche: 'REVENDA_USADOS',
    });

    assert.throws(() => normalizeNicheList([]), /ao menos um nicho/i);
    assert.throws(() => normalizeNicheList(['LOCADORA_FAKE']), /invalido/i);
  });

  await t.test('T3: resolveEnabledModules, resolveHomeView e isRouteAllowedForNiches', () => {
    assert.equal(resolveHomeView('REVENDA_USADOS'), 'renave-dealer-dashboard');
    assert.equal(resolveHomeView('CONCESSIONARIA'), 'renave-dealer-dashboard');
    assert.equal(resolveHomeView('FROTA'), 'control-tower');

    const modsRevenda = resolveEnabledModules(['REVENDA_USADOS']);
    assert.ok(modsRevenda.includes('GARAGE_SALES'));
    assert.ok(!modsRevenda.includes('FLEET_EXECUTIVE'));

    assert.equal(isRouteAllowedForNiches(['FROTA'], '/api/v1/renave-dealer/overview'), false);
    assert.equal(isRouteAllowedForNiches(['REVENDA_USADOS'], '/api/v1/renave-dealer/overview'), true);
    assert.equal(isRouteAllowedForNiches(['REVENDA_USADOS', 'FROTA'], '/api/v1/control-tower/overview'), true);
    assert.equal(isRouteAllowedForNiches(['REVENDA_USADOS'], '/api/v1/settings/company'), true);
  });

  await t.test('T4: validateCnaeForNiches aplica regras por nicho, bloqueia 7490-1/04 e trata excecao ITE', () => {
    // Usados aceita 4511-1/02
    assert.equal(
      validateCnaeForNiches({ niches: ['REVENDA_USADOS'], primaryCnae: '4511-1/02' }).valid,
      true,
    );
    // Usados recusa 4511-1/01 (novos)
    assert.equal(
      validateCnaeForNiches({ niches: ['REVENDA_USADOS'], primaryCnae: '4511-1/01' }).valid,
      false,
    );
    // Concessionaria aceita 4511-1/01 (novos)
    assert.equal(
      validateCnaeForNiches({ niches: ['CONCESSIONARIA'], primaryCnae: '4511-1/01' }).valid,
      true,
    );
    // 7490-1/04 sempre recusado em comercio
    const r7490 = validateCnaeForNiches({ niches: ['REVENDA_USADOS'], primaryCnae: '7490-1/04' });
    assert.equal(r7490.valid, false);
    assert.match(r7490.reason, /intermediacao generica/i);

    // Secundario bloqueado sem ITE, aceito com ITE
    const secBlocked = validateCnaeForNiches({
      niches: ['REVENDA_USADOS'],
      primaryCnae: '4930-2/02',
      secondaryCnaes: ['4511-1/02'],
      isIteBodybuilder: false,
    });
    assert.equal(secBlocked.valid, false);
    assert.match(secBlocked.reason, /secundario/i);

    const secIte = validateCnaeForNiches({
      niches: ['REVENDA_USADOS'],
      primaryCnae: '4930-2/02',
      secondaryCnaes: ['4511-1/02'],
      isIteBodybuilder: true,
    });
    assert.equal(secIte.valid, true);

    // Frota nao exige CNAE de comercio
    assert.equal(
      validateCnaeForNiches({ niches: ['FROTA'], primaryCnae: '4930-2/02' }).valid,
      true,
    );
  });

  await t.test('T5: evaluateReadiness calcula prontidao por nicho e exigencia de marca na Concessionaria', () => {
    const revendaPronta = evaluateReadiness({
      niches: ['REVENDA_USADOS'],
      profile: {
        primaryCnae: '4511-1/02',
        uf: 'PE',
        renaveIntegratorProvider: 'SERPRO_HOMOLOG',
        credenciaStatus: 'HABILITADO',
      },
      certificate: { hasActive: true, isExpired: false, daysRemaining: 120 },
    });
    assert.equal(revendaPronta.isReady, true);
    assert.equal(revendaPronta.scorePct, 100);

    const concSemMarca = evaluateReadiness({
      niches: ['CONCESSIONARIA'],
      profile: {
        primaryCnae: '4511-1/01',
        uf: 'PE',
        renaveIntegratorProvider: 'SERPRO_HOMOLOG',
        credenciaStatus: 'HABILITADO',
        representedBrands: [],
      },
      certificate: { hasActive: true, isExpired: false, daysRemaining: 120 },
    });
    assert.equal(concSemMarca.isReady, false);
    assert.ok(
      concSemMarca.items.some((i) => i.id === 'MARCAS_REPRESENTADAS' && i.status === 'missing'),
    );
  });

  await t.test('T6: Validadores de CPF, CNPJ (digito verificador), CEP e CNAE', () => {
    // CPF valido / invalido / repetido
    assert.equal(isValidCpf('52998224725'), true);
    assert.equal(isValidCpf('529.982.247-25'), true);
    assert.equal(isValidCpf('52998224726'), false);
    assert.equal(isValidCpf('111.111.111-11'), false);

    // CNPJ valido / invalido / repetido
    assert.equal(isValidCnpj('11.222.333/0001-81'), true);
    assert.equal(isValidCnpj('11222333000182'), false);
    assert.equal(isValidCnpj('00.000.000/0000-00'), false);

    // CEP e CNAE
    assert.equal(isValidCep('50010-000'), true);
    assert.equal(isValidCep('5001'), false);
    assert.equal(normalizeCep('50010-000'), '50010000');
    assert.throws(() => normalizeCep('123'), /CEP invalido/i);
    assert.equal(formatCnaeCode('4511102'), '4511-1/02');
  });
});
