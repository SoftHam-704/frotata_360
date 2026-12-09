import { appendWormEventTx } from './control-tower-pg.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';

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
  try {
    return await withTenantContext(appPool, empresaId, async (client) => {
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
  } catch {
    return buildDefaultCompanySettings(empresaId);
  }
}

export async function upsertCompanySettingsPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: UpdateCompanySettingsInput,
): Promise<CompanySettingsRecord> {
  const clean = validateCompanySettingsInput(input);

  const saved = await withTenantContext(appPool, empresaId, async (client) => {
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
         updated_by_user_id, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (empresa_id) DO UPDATE SET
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
      ],
    );

    const row = res.rows[0];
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
  });

  return saved;
}
