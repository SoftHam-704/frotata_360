import { appendWormEventTx } from './control-tower-pg.ts';
import { withTenantContext, type PgClientLike, type PgPoolLike } from './tenant-schema.ts';
import { nichesFromLegacyProfile } from '../../../../packages/shared-domain/src/niches-catalog.ts';

export type BusinessProfile = 'FROTA' | 'GARAGEM_RENAVE' | 'HIBRIDO';
export type RenaveIntegratorProvider = 'SERPRO_HOMOLOG' | 'DATASTOCK_TRILLIA' | 'B3' | 'OUTRA';

export interface CompanySettingsRecord {
  empresaId: string;
  businessProfile: BusinessProfile;
  brandSubtitle: string;
  dealerCnaePrincipal: string | null;
  dealerUf: string | null;
  renaveIntegratorProvider: RenaveIntegratorProvider;
  showDealerPrepCosts: boolean;
  updatedByUserId: string | null;
  updatedAt: string;
  isDefault: boolean;
}

export interface UpdateCompanySettingsInput {
  businessProfile: BusinessProfile;
  brandSubtitle?: string;
  dealerCnaePrincipal?: string | null;
  dealerUf?: string | null;
  renaveIntegratorProvider?: RenaveIntegratorProvider;
  showDealerPrepCosts?: boolean;
}

export class CompanySettingsValidationError extends Error {
  readonly statusCode = 422;
  constructor(message: string) {
    super(message);
    this.name = 'CompanySettingsValidationError';
  }
}

const VALID_PROFILES: readonly BusinessProfile[] = ['FROTA', 'GARAGEM_RENAVE', 'HIBRIDO'];
const VALID_PROVIDERS: readonly RenaveIntegratorProvider[] = [
  'SERPRO_HOMOLOG',
  'DATASTOCK_TRILLIA',
  'B3',
  'OUTRA',
];

export function defaultSubtitleForProfile(profile: BusinessProfile): string {
  if (profile === 'GARAGEM_RENAVE') {
    return 'RENAVE · Garagens de Veículos & Concessionárias';
  }
  if (profile === 'HIBRIDO') {
    return 'Frotas 360° & Loja de Seminovos RENAVE';
  }
  return 'Gestão de Frotas & Compliance CONTRAN';
}

export function buildDefaultCompanySettings(empresaId: string | number): CompanySettingsRecord {
  return {
    empresaId: String(empresaId),
    businessProfile: 'FROTA',
    brandSubtitle: defaultSubtitleForProfile('FROTA'),
    dealerCnaePrincipal: null,
    dealerUf: null,
    renaveIntegratorProvider: 'SERPRO_HOMOLOG',
    showDealerPrepCosts: true,
    updatedByUserId: null,
    updatedAt: new Date().toISOString(),
    isDefault: true,
  };
}

export function validateCompanySettingsInput(input: UpdateCompanySettingsInput): {
  businessProfile: BusinessProfile;
  brandSubtitle: string;
  dealerCnaePrincipal: string | null;
  dealerUf: string | null;
  renaveIntegratorProvider: RenaveIntegratorProvider;
  showDealerPrepCosts: boolean;
} {
  if (!VALID_PROFILES.includes(input.businessProfile)) {
    throw new CompanySettingsValidationError(
      'Ramo de atividade invalido. Use FROTA, GARAGEM_RENAVE ou HIBRIDO.',
    );
  }

  const provider = input.renaveIntegratorProvider ?? 'SERPRO_HOMOLOG';
  if (!VALID_PROVIDERS.includes(provider)) {
    throw new CompanySettingsValidationError(
      'Integradora RENAVE invalida. Use SERPRO_HOMOLOG, DATASTOCK_TRILLIA, B3 ou OUTRA.',
    );
  }

  const rawCnae = input.dealerCnaePrincipal?.trim() || null;
  if (rawCnae) {
    const digits = rawCnae.replace(/\D/g, '');
    if (
      (input.businessProfile === 'GARAGEM_RENAVE' || input.businessProfile === 'HIBRIDO') &&
      digits === '7490104'
    ) {
      throw new CompanySettingsValidationError(
        'O CNAE 7490-1/04 (Intermediacao Generica) e vetado pela Resolucao CONTRAN 1.026/2026 para credenciamento RENAVE. Use 4511-1/02 (Usados) ou 4512-9/02 (Consignacao) como atividade principal.',
      );
    }
  }

  const rawUf = input.dealerUf?.trim().toUpperCase() || null;
  if (rawUf && !/^[A-Z]{2}$/.test(rawUf)) {
    throw new CompanySettingsValidationError('UF da loja invalida. Informe 2 letras (ex.: SP, MS, PR).');
  }

  const brandSubtitle =
    input.brandSubtitle?.trim() || defaultSubtitleForProfile(input.businessProfile);

  return {
    businessProfile: input.businessProfile,
    brandSubtitle,
    dealerCnaePrincipal: rawCnae,
    dealerUf: rawUf,
    renaveIntegratorProvider: provider,
    showDealerPrepCosts: input.showDealerPrepCosts ?? true,
  };
}

export async function getCompanySettingsPg(
  appPool: PgPoolLike,
  empresaId: number,
): Promise<CompanySettingsRecord> {
  return withTenantContext(appPool, empresaId, async (client) => {
    const res = await client.query<{
      empresa_id: number;
      business_profile: BusinessProfile;
      brand_subtitle: string;
      dealer_cnae_principal: string | null;
      dealer_uf: string | null;
      renave_integrator_provider: RenaveIntegratorProvider;
      show_dealer_prep_costs: boolean;
      updated_by_user_id: string | null;
      updated_at: string;
    }>(
      `SELECT empresa_id, business_profile, brand_subtitle, dealer_cnae_principal,
              dealer_uf, renave_integrator_provider, show_dealer_prep_costs,
              updated_by_user_id, updated_at
         FROM frotas.company_settings
        WHERE empresa_id = $1
        LIMIT 1`,
      [empresaId],
    );

    if (!res?.rows || res.rows.length === 0) {
      return buildDefaultCompanySettings(empresaId);
    }

    const row = res.rows[0];
    if (!row) {
      return buildDefaultCompanySettings(empresaId);
    }
    return {
      empresaId: String(row.empresa_id),
      businessProfile: row.business_profile,
      brandSubtitle: row.brand_subtitle,
      dealerCnaePrincipal: row.dealer_cnae_principal,
      dealerUf: row.dealer_uf,
      renaveIntegratorProvider: row.renave_integrator_provider,
      showDealerPrepCosts: row.show_dealer_prep_costs,
      updatedByUserId: row.updated_by_user_id,
      updatedAt: new Date(row.updated_at).toISOString(),
      isDefault: false,
    };
  });
}

/** Nichos gravados junto com o tipo de perfil (a regra chk_company_settings_profile_consistent exige coerencia). */
export interface CompanySettingsNiches {
  activeNiches: string[];
  primaryNiche: string;
}

export async function upsertCompanySettingsPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: UpdateCompanySettingsInput,
  niches?: CompanySettingsNiches,
): Promise<CompanySettingsRecord> {
  return withTenantContext(appPool, empresaId, (client) => upsertCompanySettingsTx(client, empresaId, actorUserId, input, niches));
}

/**
 * Grava as configuracoes DENTRO de uma transacao de tenant ja aberta.
 * O Postgres confere as regras CHECK na linha PROPOSTA do INSERT antes de resolver o ON CONFLICT: se a linha
 * proposta nao trouxer nichos, entra o padrao ARRAY['FROTA'] e garagem/hibrido violam
 * chk_company_settings_profile_consistent mesmo quando a linha ja existe (bug achado em 2026-12-11).
 * Por isso a linha proposta sempre leva nichos coerentes: os informados, ou os derivados do tipo de perfil.
 * Sem nichos informados, uma linha existente MANTEM os nichos dela (nao troca CONCESSIONARIA por REVENDA_USADOS).
 */
export async function upsertCompanySettingsTx(
  client: PgClientLike,
  empresaId: number,
  actorUserId: string,
  input: UpdateCompanySettingsInput,
  niches?: CompanySettingsNiches,
): Promise<CompanySettingsRecord> {
  const clean = validateCompanySettingsInput(input);
  const proposed = niches ?? nichesFromLegacyProfile(clean.businessProfile);
  {
    const res = await client.query<{
      empresa_id: number;
      business_profile: BusinessProfile;
      brand_subtitle: string;
      dealer_cnae_principal: string | null;
      dealer_uf: string | null;
      renave_integrator_provider: RenaveIntegratorProvider;
      show_dealer_prep_costs: boolean;
      updated_by_user_id: string | null;
      updated_at: string;
    }>(
      `INSERT INTO frotas.company_settings (
         empresa_id, business_profile, brand_subtitle, dealer_cnae_principal,
         dealer_uf, renave_integrator_provider, show_dealer_prep_costs,
         updated_by_user_id, updated_at, active_niches, primary_niche
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9::text[], $10)
       ON CONFLICT (empresa_id) DO UPDATE SET
         active_niches = CASE WHEN $11::boolean THEN EXCLUDED.active_niches ELSE frotas.company_settings.active_niches END,
         primary_niche = CASE WHEN $11::boolean THEN EXCLUDED.primary_niche ELSE frotas.company_settings.primary_niche END,
         business_profile = EXCLUDED.business_profile,
         brand_subtitle = EXCLUDED.brand_subtitle,
         dealer_cnae_principal = EXCLUDED.dealer_cnae_principal,
         dealer_uf = EXCLUDED.dealer_uf,
         renave_integrator_provider = EXCLUDED.renave_integrator_provider,
         show_dealer_prep_costs = EXCLUDED.show_dealer_prep_costs,
         updated_by_user_id = EXCLUDED.updated_by_user_id,
         updated_at = NOW()
       RETURNING empresa_id, business_profile, brand_subtitle, dealer_cnae_principal,
                 dealer_uf, renave_integrator_provider, show_dealer_prep_costs,
                 updated_by_user_id, updated_at`,
      [
        empresaId,
        clean.businessProfile,
        clean.brandSubtitle,
        clean.dealerCnaePrincipal,
        clean.dealerUf,
        clean.renaveIntegratorProvider,
        clean.showDealerPrepCosts,
        actorUserId,
        proposed.activeNiches,
        proposed.primaryNiche,
        niches !== undefined,
      ],
    );

    const row = res.rows[0];
    if (!row) {
      throw new Error('Falha ao gravar as configuracoes da empresa (nenhuma linha retornada).');
    }
    const record: CompanySettingsRecord = {
      empresaId: String(row.empresa_id),
      businessProfile: row.business_profile,
      brandSubtitle: row.brand_subtitle,
      dealerCnaePrincipal: row.dealer_cnae_principal,
      dealerUf: row.dealer_uf,
      renaveIntegratorProvider: row.renave_integrator_provider,
      showDealerPrepCosts: row.show_dealer_prep_costs,
      updatedByUserId: row.updated_by_user_id,
      updatedAt: new Date(row.updated_at).toISOString(),
      isDefault: false,
    };

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'COMPANY_SETTINGS_UPDATED',
      entityType: 'company_settings',
      entityId: String(empresaId),
      payload: {
        businessProfile: record.businessProfile,
        dealerCnaePrincipal: record.dealerCnaePrincipal,
        dealerUf: record.dealerUf,
        renaveIntegratorProvider: record.renaveIntegratorProvider,
        showDealerPrepCosts: record.showDealerPrepCosts,
      },
    });

    return record;
  }
}
