import {
  MARKET_NICHES_CATALOG,
  deriveBusinessProfile,
  evaluateReadiness,
  isCommerceNiche,
  isRouteAllowedForNiches,
  nichesFromLegacyProfile,
  firstNiche,
  normalizeNicheList,
  resolveEnabledModules,
  resolveHomeView,
  validateCnaeForNiches,
  type AppModuleId,
  type HomeViewId,
  type MarketNicheId,
  type ReadinessSummary,
} from '../../../../packages/shared-domain/src/niches-catalog.ts';
import {
  formatCnaeCode,
  isValidCep,
  isValidCpf,
} from '../../../../packages/shared-domain/src/value-objects/br-validators.ts';
import {
  buildDefaultCompanySettings,
  defaultSubtitleForProfile,
  getCompanySettingsPg,
  upsertCompanySettingsTx,
  type BusinessProfile,
  type CompanySettingsRecord,
  type RenaveIntegratorProvider,
} from './company-settings-pg.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { rollbackToSavepointInTenant, withTenantContext, type PgPoolLike } from './tenant-schema.ts';

export type TaxRegime = 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL' | 'MEI' | 'OUTRO';
export type CredenciaStatus = 'NAO_INICIADO' | 'EM_ANALISE' | 'HABILITADO' | 'SUSPENSO';
export type NfeIssuerProvider = 'NAO_CONFIGURADO' | 'MEUDFE' | 'SEFAZ_PROPRIO' | 'OUTRO';

export interface CompanyEstablishmentProfile {
  id: string;
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  stateRegistration: string | null;
  stateRegistrationExempt: boolean;
  municipalRegistration: string | null;
  taxRegime: TaxRegime | null;
  primaryCnae: string | null;
  secondaryCnaes: string[];
  isIteBodybuilder: boolean;
  representedBrands: string[];
  cep: string | null;
  addressStreet: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  addressDistrict: string | null;
  addressCity: string | null;
  addressIbgeCode: string | null;
  uf: string | null;
  ufPending: boolean;
  phone: string | null;
  whatsapp: string | null;
  emailGeneral: string | null;
  emailFiscal: string | null;
  legalRepName: string | null;
  legalRepCpf: string | null;
  legalRepRole: string | null;
  legalRepEmail: string | null;
  legalRepPhone: string | null;
  credenciaStatus: CredenciaStatus;
  nfeIssuerProvider: NfeIssuerProvider;
  isPrimary: boolean;
}

export interface CompanySettingsFullRecord extends CompanySettingsRecord {
  activeNiches: MarketNicheId[];
  primaryNiche: MarketNicheId;
  enabledModules: AppModuleId[];
  homeView: HomeViewId;
  profile: CompanyEstablishmentProfile;
  readiness: ReadinessSummary;
  nichesCatalog: typeof MARKET_NICHES_CATALOG;
}

export interface UpdateFullCompanySettingsInput {
  businessProfile?: BusinessProfile;
  activeNiches?: string[];
  primaryNiche?: string;
  brandSubtitle?: string;
  dealerCnaePrincipal?: string | null;
  dealerUf?: string | null;
  renaveIntegratorProvider?: RenaveIntegratorProvider;
  showDealerPrepCosts?: boolean;
  profile?: Partial<Omit<CompanyEstablishmentProfile, 'id' | 'cnpj' | 'isPrimary'>>;
}

export interface NicheSwitchPreview {
  currentNiches: MarketNicheId[];
  targetNiches: MarketNicheId[];
  targetPrimaryNiche: MarketNicheId;
  targetBusinessProfile: BusinessProfile;
  targetHomeView: HomeViewId;
  addedModules: AppModuleId[];
  removedModules: AppModuleId[];
  hiddenRecords: {
    garageVehicles: number;
    fleetVehicles: number;
    fleetFines: number;
  };
  blocked: boolean;
  blockReason: string | null;
}

export interface TenantOperationalCounts {
  pendingRenaveOps: number;
  garageVehicles: number;
  fleetVehicles: number;
  fleetDrivers: number;
  fleetFines: number;
  whatsappConnected: boolean;
  certHasActive: boolean;
  certIsExpired: boolean;
  certDaysRemaining: number | null;
}

export class CompanyProfileError extends Error {
  readonly statusCode: 409 | 422;
  constructor(statusCode: 409 | 422, message: string) {
    super(message);
    this.name = 'CompanyProfileError';
    this.statusCode = statusCode;
  }
}

const VALID_TAX_REGIMES = new Set<string>([
  'SIMPLES_NACIONAL',
  'LUCRO_PRESUMIDO',
  'LUCRO_REAL',
  'MEI',
  'OUTRO',
]);
const VALID_CREDENCIA = new Set<string>(['NAO_INICIADO', 'EM_ANALISE', 'HABILITADO', 'SUSPENSO']);
const VALID_NFE_ISSUERS = new Set<string>(['NAO_CONFIGURADO', 'MEUDFE', 'SEFAZ_PROPRIO', 'OUTRO']);
const VALID_PROVIDERS = new Set<string>(['SERPRO_HOMOLOG', 'DATASTOCK_TRILLIA', 'B3', 'OUTRA']);

export function checkModuleAccess(
  activeNiches: readonly MarketNicheId[],
  pathname: string,
): { ok: true } | { ok: false; statusCode: 403; error: string } {
  if (isRouteAllowedForNiches(activeNiches, pathname)) {
    return { ok: true };
  }
  return {
    ok: false,
    statusCode: 403,
    error:
      'Modulo nao habilitado para o nicho atual da empresa. Ative o nicho correspondente em Configuracoes da Empresa.',
  };
}

export function buildDefaultEstablishmentProfile(
  empresaId: string | number,
  defaults?: {
    cnpj?: string | null | undefined;
    legalName?: string | null | undefined;
    uf?: string | null | undefined;
    primaryCnae?: string | null | undefined;
  },
): CompanyEstablishmentProfile {
  return {
    id: `le_primary_${empresaId}`,
    cnpj: (defaults?.cnpj ?? '00000000000000').replace(/\D/g, ''),
    legalName: defaults?.legalName?.trim() || 'Empresa SoftHam Frotas 360',
    tradeName: null,
    stateRegistration: null,
    stateRegistrationExempt: false,
    municipalRegistration: null,
    taxRegime: null,
    primaryCnae: defaults?.primaryCnae ?? null,
    secondaryCnaes: [],
    isIteBodybuilder: false,
    representedBrands: [],
    cep: null,
    addressStreet: null,
    addressNumber: null,
    addressComplement: null,
    addressDistrict: null,
    addressCity: null,
    addressIbgeCode: null,
    uf: defaults?.uf ?? null,
    ufPending: !defaults?.uf,
    phone: null,
    whatsapp: null,
    emailGeneral: null,
    emailFiscal: null,
    legalRepName: null,
    legalRepCpf: null,
    legalRepRole: null,
    legalRepEmail: null,
    legalRepPhone: null,
    credenciaStatus: 'NAO_INICIADO',
    nfeIssuerProvider: 'NAO_CONFIGURADO',
    isPrimary: true,
  };
}

export function computeNicheSwitchPreview(params: {
  currentNiches: readonly MarketNicheId[];
  targetNiches: readonly string[];
  targetPrimaryNiche?: string | undefined;
  counts: Pick<
    TenantOperationalCounts,
    'pendingRenaveOps' | 'garageVehicles' | 'fleetVehicles' | 'fleetFines'
  >;
}): NicheSwitchPreview {
  let normalizedTarget: MarketNicheId[];
  try {
    normalizedTarget = normalizeNicheList(params.targetNiches);
  } catch (err) {
    throw new CompanyProfileError(422, err instanceof Error ? err.message : 'Nichos invalidos.');
  }

  const targetPrimary: MarketNicheId =
    params.targetPrimaryNiche && normalizedTarget.includes(params.targetPrimaryNiche as MarketNicheId)
      ? (params.targetPrimaryNiche as MarketNicheId)
      : firstNiche(normalizedTarget);

  const currentMods = new Set(resolveEnabledModules(params.currentNiches));
  const targetMods = new Set(resolveEnabledModules(normalizedTarget));

  const addedModules = [...targetMods].filter((m) => !currentMods.has(m));
  const removedModules = [...currentMods].filter((m) => !targetMods.has(m));

  const hadCommerce = params.currentNiches.some(isCommerceNiche);
  const willHaveCommerce = normalizedTarget.some(isCommerceNiche);
  const hadFleet = params.currentNiches.includes('FROTA');
  const willHaveFleet = normalizedTarget.includes('FROTA');

  const blocked = hadCommerce && !willHaveCommerce && params.counts.pendingRenaveOps > 0;
  const blockReason = blocked
    ? `Nao e possivel desativar o nicho de comercio enquanto houver ${params.counts.pendingRenaveOps} operacao(oes) RENAVE pendente(s) na fila.`
    : null;

  return {
    currentNiches: [...params.currentNiches],
    targetNiches: normalizedTarget,
    targetPrimaryNiche: targetPrimary,
    targetBusinessProfile: deriveBusinessProfile(normalizedTarget),
    targetHomeView: resolveHomeView(targetPrimary),
    addedModules,
    removedModules,
    hiddenRecords: {
      garageVehicles: hadCommerce && !willHaveCommerce ? params.counts.garageVehicles : 0,
      fleetVehicles: hadFleet && !willHaveFleet ? params.counts.fleetVehicles : 0,
      fleetFines: hadFleet && !willHaveFleet ? params.counts.fleetFines : 0,
    },
    blocked,
    blockReason,
  };
}

function normalizeAndValidateUpdate(
  current: CompanySettingsFullRecord,
  input: UpdateFullCompanySettingsInput,
  counts: TenantOperationalCounts,
): {
  next: CompanySettingsFullRecord;
  changedFields: string[];
} {
  let activeNiches: MarketNicheId[];
  let primaryNiche: MarketNicheId;

  if (input.activeNiches && input.activeNiches.length > 0) {
    try {
      activeNiches = normalizeNicheList(input.activeNiches);
    } catch (err) {
      throw new CompanyProfileError(422, err instanceof Error ? err.message : 'Nichos invalidos.');
    }
    primaryNiche =
      input.primaryNiche && activeNiches.includes(input.primaryNiche as MarketNicheId)
        ? (input.primaryNiche as MarketNicheId)
        : firstNiche(activeNiches);
  } else if (input.businessProfile) {
    if (!['FROTA', 'GARAGEM_RENAVE', 'HIBRIDO'].includes(input.businessProfile)) {
      throw new CompanyProfileError(
        422,
        'Ramo de atividade invalido. Use FROTA, GARAGEM_RENAVE ou HIBRIDO.',
      );
    }
    const mapped = nichesFromLegacyProfile(input.businessProfile);
    activeNiches = mapped.activeNiches;
    primaryNiche = mapped.primaryNiche;
  } else {
    activeNiches = current.activeNiches;
    primaryNiche = current.primaryNiche;
  }

  // Bloqueio D-21: nao desativar comercio com operacao RENAVE pendente
  const preview = computeNicheSwitchPreview({
    currentNiches: current.activeNiches,
    targetNiches: activeNiches,
    targetPrimaryNiche: primaryNiche,
    counts,
  });
  if (preview.blocked) {
    throw new CompanyProfileError(409, preview.blockReason!);
  }

  const provider = input.renaveIntegratorProvider ?? current.renaveIntegratorProvider;
  if (!VALID_PROVIDERS.has(provider)) {
    throw new CompanyProfileError(422, 'Integradora RENAVE invalida.');
  }

  const incomingProfile = input.profile ?? {};
  const nextProfile: CompanyEstablishmentProfile = {
    ...current.profile,
    ...incomingProfile,
    id: current.profile.id,
    cnpj: current.profile.cnpj,
    isPrimary: true,
  };

  // Sincronizar campos legados dealerCnaePrincipal / dealerUf com o estabelecimento principal (A-09)
  if (incomingProfile.primaryCnae !== undefined) {
    nextProfile.primaryCnae = incomingProfile.primaryCnae?.trim() || null;
  } else if (input.dealerCnaePrincipal !== undefined) {
    nextProfile.primaryCnae = input.dealerCnaePrincipal?.trim() || null;
  }

  if (incomingProfile.uf !== undefined) {
    nextProfile.uf = incomingProfile.uf?.trim().toUpperCase() || null;
    nextProfile.ufPending = !nextProfile.uf;
  } else if (input.dealerUf !== undefined) {
    nextProfile.uf = input.dealerUf?.trim().toUpperCase() || null;
    nextProfile.ufPending = !nextProfile.uf;
  }

  if (nextProfile.uf && !/^[A-Z]{2}$/.test(nextProfile.uf)) {
    throw new CompanyProfileError(422, 'UF invalida. Informe 2 letras (ex.: PE, SP, MS).');
  }
  if (nextProfile.taxRegime && !VALID_TAX_REGIMES.has(nextProfile.taxRegime)) {
    throw new CompanyProfileError(422, 'Regime tributario invalido.');
  }
  if (!VALID_CREDENCIA.has(nextProfile.credenciaStatus)) {
    throw new CompanyProfileError(422, 'Situacao no Credencia invalida.');
  }
  if (!VALID_NFE_ISSUERS.has(nextProfile.nfeIssuerProvider)) {
    throw new CompanyProfileError(422, 'Emissor de NF-e invalido.');
  }
  if (nextProfile.legalRepCpf && nextProfile.legalRepCpf.trim()) {
    if (!isValidCpf(nextProfile.legalRepCpf)) {
      throw new CompanyProfileError(422, 'CPF do responsavel legal invalido.');
    }
    nextProfile.legalRepCpf = nextProfile.legalRepCpf.replace(/\D/g, '');
  } else {
    nextProfile.legalRepCpf = null;
  }
  if (nextProfile.cep && nextProfile.cep.trim()) {
    if (!isValidCep(nextProfile.cep)) {
      throw new CompanyProfileError(422, 'CEP invalido. Informe 8 digitos.');
    }
    nextProfile.cep = nextProfile.cep.replace(/\D/g, '');
  } else {
    nextProfile.cep = null;
  }

  // Validacao de CNAE por nicho: recusa 7490-1/04 e secundario sem ITE; CNAE vazio e permitido como rascunho
  if (nextProfile.primaryCnae || (nextProfile.secondaryCnaes?.length ?? 0) > 0) {
    const cnaeCheck = validateCnaeForNiches({
      niches: activeNiches,
      primaryCnae: nextProfile.primaryCnae,
      secondaryCnaes: nextProfile.secondaryCnaes,
      isIteBodybuilder: nextProfile.isIteBodybuilder,
    });
    if (!cnaeCheck.valid && (nextProfile.primaryCnae || nextProfile.secondaryCnaes.length > 0)) {
      throw new CompanyProfileError(422, cnaeCheck.reason);
    }
    if (nextProfile.primaryCnae) {
      nextProfile.primaryCnae = formatCnaeCode(nextProfile.primaryCnae);
    }
  }

  const businessProfile = deriveBusinessProfile(activeNiches);
  const brandSubtitle =
    input.brandSubtitle?.trim() || defaultSubtitleForProfile(businessProfile);
  const showDealerPrepCosts = input.showDealerPrepCosts ?? current.showDealerPrepCosts;

  const readiness = evaluateReadiness({
    niches: activeNiches,
    profile: {
      primaryCnae: nextProfile.primaryCnae,
      secondaryCnaes: nextProfile.secondaryCnaes,
      isIteBodybuilder: nextProfile.isIteBodybuilder,
      uf: nextProfile.uf,
      ufPending: nextProfile.ufPending,
      renaveIntegratorProvider: provider,
      credenciaStatus: nextProfile.credenciaStatus,
      representedBrands: nextProfile.representedBrands,
    },
    certificate: {
      hasActive: counts.certHasActive,
      isExpired: counts.certIsExpired,
      daysRemaining: counts.certDaysRemaining,
    },
    fleetStats: {
      whatsappConnected: counts.whatsappConnected,
      vehiclesCount: counts.fleetVehicles,
      driversCount: counts.fleetDrivers,
    },
  });

  const changedFields: string[] = [];
  if (JSON.stringify(current.activeNiches) !== JSON.stringify(activeNiches)) {
    changedFields.push('activeNiches');
  }
  if (current.primaryNiche !== primaryNiche) changedFields.push('primaryNiche');
  if (current.renaveIntegratorProvider !== provider) changedFields.push('renaveIntegratorProvider');
  for (const key of Object.keys(incomingProfile)) {
    changedFields.push(`profile.${key}`);
  }

  return {
    changedFields,
    next: {
      empresaId: current.empresaId,
      businessProfile,
      brandSubtitle,
      dealerCnaePrincipal: nextProfile.primaryCnae,
      dealerUf: nextProfile.uf,
      renaveIntegratorProvider: provider,
      showDealerPrepCosts,
      updatedByUserId: current.updatedByUserId,
      updatedAt: new Date().toISOString(),
      isDefault: false,
      activeNiches,
      primaryNiche,
      enabledModules: resolveEnabledModules(activeNiches),
      homeView: resolveHomeView(primaryNiche),
      profile: nextProfile,
      readiness,
      nichesCatalog: MARKET_NICHES_CATALOG,
    },
  };
}

export class LocalCompanyProfileStore {
  private readonly records = new Map<string, CompanySettingsFullRecord>();
  readonly wormEvents: Array<{ tenantId: string; action: string; payload: Record<string, unknown> }> = [];

  getFull(
    tenantId: string,
    defaults?: { cnpj?: string | null | undefined; legalName?: string | null | undefined },
    counts?: Partial<TenantOperationalCounts>,
  ): CompanySettingsFullRecord {
    const existing = this.records.get(tenantId);
    const safeCounts: TenantOperationalCounts = {
      pendingRenaveOps: counts?.pendingRenaveOps ?? 0,
      garageVehicles: counts?.garageVehicles ?? 0,
      fleetVehicles: counts?.fleetVehicles ?? 0,
      fleetDrivers: counts?.fleetDrivers ?? 0,
      fleetFines: counts?.fleetFines ?? 0,
      whatsappConnected: counts?.whatsappConnected ?? false,
      certHasActive: counts?.certHasActive ?? false,
      certIsExpired: counts?.certIsExpired ?? false,
      certDaysRemaining: counts?.certDaysRemaining ?? null,
    };

    if (existing) {
      const readiness = evaluateReadiness({
        niches: existing.activeNiches,
        profile: {
          primaryCnae: existing.profile.primaryCnae,
          secondaryCnaes: existing.profile.secondaryCnaes,
          isIteBodybuilder: existing.profile.isIteBodybuilder,
          uf: existing.profile.uf,
          ufPending: existing.profile.ufPending,
          renaveIntegratorProvider: existing.renaveIntegratorProvider,
          credenciaStatus: existing.profile.credenciaStatus,
          representedBrands: existing.profile.representedBrands,
        },
        certificate: {
          hasActive: safeCounts.certHasActive,
          isExpired: safeCounts.certIsExpired,
          daysRemaining: safeCounts.certDaysRemaining,
        },
        fleetStats: {
          whatsappConnected: safeCounts.whatsappConnected,
          vehiclesCount: safeCounts.fleetVehicles,
          driversCount: safeCounts.fleetDrivers,
        },
      });
      return { ...existing, readiness };
    }

    const base = buildDefaultCompanySettings(tenantId);
    const { activeNiches, primaryNiche } = nichesFromLegacyProfile(base.businessProfile);
    const profile = buildDefaultEstablishmentProfile(tenantId, defaults);
    const readiness = evaluateReadiness({
      niches: activeNiches,
      profile: {
        primaryCnae: profile.primaryCnae,
        uf: profile.uf,
        ufPending: profile.ufPending,
        renaveIntegratorProvider: base.renaveIntegratorProvider,
        credenciaStatus: profile.credenciaStatus,
      },
      certificate: { hasActive: safeCounts.certHasActive, isExpired: safeCounts.certIsExpired },
      fleetStats: {
        whatsappConnected: safeCounts.whatsappConnected,
        vehiclesCount: safeCounts.fleetVehicles,
        driversCount: safeCounts.fleetDrivers,
      },
    });

    return {
      ...base,
      activeNiches,
      primaryNiche,
      enabledModules: resolveEnabledModules(activeNiches),
      homeView: resolveHomeView(primaryNiche),
      profile,
      readiness,
      nichesCatalog: MARKET_NICHES_CATALOG,
    };
  }

  previewNicheChange(
    tenantId: string,
    targetNiches: readonly string[],
    targetPrimaryNiche: string | undefined,
    counts: Partial<TenantOperationalCounts>,
  ): NicheSwitchPreview {
    const current = this.getFull(tenantId);
    return computeNicheSwitchPreview({
      currentNiches: current.activeNiches,
      targetNiches,
      targetPrimaryNiche,
      counts: {
        pendingRenaveOps: counts.pendingRenaveOps ?? 0,
        garageVehicles: counts.garageVehicles ?? 0,
        fleetVehicles: counts.fleetVehicles ?? 0,
        fleetFines: counts.fleetFines ?? 0,
      },
    });
  }

  upsertFull(
    tenantId: string,
    actorUserId: string,
    input: UpdateFullCompanySettingsInput,
    defaults?: { cnpj?: string | null | undefined; legalName?: string | null | undefined },
    counts?: Partial<TenantOperationalCounts>,
  ): CompanySettingsFullRecord {
    const safeCounts: TenantOperationalCounts = {
      pendingRenaveOps: counts?.pendingRenaveOps ?? 0,
      garageVehicles: counts?.garageVehicles ?? 0,
      fleetVehicles: counts?.fleetVehicles ?? 0,
      fleetDrivers: counts?.fleetDrivers ?? 0,
      fleetFines: counts?.fleetFines ?? 0,
      whatsappConnected: counts?.whatsappConnected ?? false,
      certHasActive: counts?.certHasActive ?? false,
      certIsExpired: counts?.certIsExpired ?? false,
      certDaysRemaining: counts?.certDaysRemaining ?? null,
    };
    const current = this.getFull(tenantId, defaults, safeCounts);
    const { next, changedFields } = normalizeAndValidateUpdate(current, input, safeCounts);
    const saved: CompanySettingsFullRecord = { ...next, updatedByUserId: actorUserId };
    this.records.set(tenantId, saved);
    // WORM sem dados sensiveis (sem CPF, senha ou blob)
    this.wormEvents.push({
      tenantId,
      action: 'COMPANY_PROFILE_UPDATED',
      payload: {
        businessProfile: saved.businessProfile,
        activeNiches: saved.activeNiches,
        primaryNiche: saved.primaryNiche,
        changedFields,
      },
    });
    return saved;
  }
}

/**
 * strict=true (padrao): usado onde a DECISAO depende do numero (previa e gravacao da troca de nicho, D-21):
 * qualquer erro de consulta propaga (nunca vira zero em silencio, padrao A-08).
 * strict=false: apenas leitura informativa no boot (/auth/me, prontidao): uma falha isolada de contagem
 * nao derruba o login; a consulta e isolada por SAVEPOINT e o campo fica 0.
 */
export async function loadOperationalCountsPg(
  appPool: PgPoolLike,
  empresaId: number,
  opts: { strict?: boolean } = {},
): Promise<TenantOperationalCounts> {
  const strict = opts.strict !== false;
  return withTenantContext(appPool, empresaId, async (client) => {
    // Contagens que alimentam a trava da D-21: erro NAO vira zero em silencio (padrao A-08).
    // Sequenciais no mesmo cliente: uma falha nao contamina as demais por concorrencia.
    const optional = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      let saved = true;
      try {
        await client.query('SAVEPOINT opt_counts');
      } catch {
        saved = false;
      }
      try {
        const out = await fn();
        if (saved) await client.query('RELEASE SAVEPOINT opt_counts');
        return out;
      } catch {
        if (saved) {
          try {
            // volta + set_config de novo: sem isso o Pgpool manda as contagens seguintes ao standby (RLS = 0 em silencio)
            await rollbackToSavepointInTenant(client, 'opt_counts', empresaId);
          } catch {
            // transacao ja inutilizavel: o chamador seguira com o valor padrao informativo
          }
        }
        return null;
      }
    };
    const count = async (sql: string): Promise<number> => {
      if (strict) {
        const r = await client.query<{ c: number }>(sql);
        return Number(r.rows?.[0]?.c ?? 0);
      }
      const r = await optional(() => client.query<{ c: number }>(sql));
      return Number(r?.rows?.[0]?.c ?? 0);
    };
    const pendingRenaveOps = await count(
      `SELECT COUNT(*)::int AS c FROM frotas.renave_operations_queue WHERE status IN ('PENDENTE', 'ENVIADA')`,
    );
    const garageVehicles = await count(`SELECT COUNT(*)::int AS c FROM frotas.renave_stock_vehicles`);
    const fleetVehicles = await count(`SELECT COUNT(*)::int AS c FROM frotas.vehicles`);
    const fleetDrivers = await count(`SELECT COUNT(*)::int AS c FROM frotas.drivers`);
    const fleetFines = await count(`SELECT COUNT(*)::int AS c FROM frotas.traffic_fines`);

    let certHasActive = false;
    let certIsExpired = false;
    let certDaysRemaining: number | null = null;
    {
      const cRes = await optional(() =>
        client.query<{ valid_to: string; status: string }>(
          `SELECT valid_to, status FROM frotas.certificates_a1 WHERE status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1`,
        ),
      );
      if (cRes?.rows?.[0]) {
        const diffDays = Math.ceil(
          (new Date(cRes.rows[0].valid_to).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
        );
        certHasActive = true;
        certIsExpired = diffDays < 0;
        certDaysRemaining = diffDays;
      }
    }

    let whatsappConnected = false;
    {
      const wRes = await optional(() =>
        client.query<{ status: string }>(`SELECT status FROM frotas.wpp_canal LIMIT 1`),
      );
      whatsappConnected = String(wRes?.rows?.[0]?.status ?? '').toUpperCase() === 'CONNECTED';
    }

    return {
      pendingRenaveOps,
      garageVehicles,
      fleetVehicles,
      fleetDrivers,
      fleetFines,
      whatsappConnected,
      certHasActive,
      certIsExpired,
      certDaysRemaining,
    };
  });
}

export async function getFullCompanySettingsPg(
  appPool: PgPoolLike,
  empresaId: number,
  defaults?: { cnpj?: string | null | undefined; legalName?: string | null | undefined },
): Promise<CompanySettingsFullRecord> {
  const base = await getCompanySettingsPg(appPool, empresaId);
  const counts = await loadOperationalCountsPg(appPool, empresaId, { strict: false });

  let activeNiches: MarketNicheId[] = nichesFromLegacyProfile(base.businessProfile).activeNiches;
  let primaryNiche: MarketNicheId = nichesFromLegacyProfile(base.businessProfile).primaryNiche;
  let profile = buildDefaultEstablishmentProfile(empresaId, {
    cnpj: defaults?.cnpj,
    legalName: defaults?.legalName,
    uf: base.dealerUf,
    primaryCnae: base.dealerCnaePrincipal,
  });

  await withTenantContext(appPool, empresaId, async (client) => {
    try {
      const csNiche = await client.query<{
        active_niches: MarketNicheId[] | null;
        primary_niche: MarketNicheId | null;
      }>(`SELECT active_niches, primary_niche FROM frotas.company_settings WHERE empresa_id = $1 LIMIT 1`, [
        empresaId,
      ]);
      if (csNiche.rows?.[0]?.active_niches?.length) {
        activeNiches = normalizeNicheList(csNiche.rows[0].active_niches);
        primaryNiche = csNiche.rows[0].primary_niche ?? firstNiche(activeNiches);
      }
    } catch {
      // Migration 010 ainda nao aplicada na nuvem: deriva do business_profile
    }

    try {
      const leRes = await client.query<Record<string, unknown>>(
        `SELECT * FROM frotas.legal_entities ORDER BY created_at ASC LIMIT 1`,
      );
      const row = leRes.rows?.[0];
      if (row) {
        profile = {
          ...profile,
          id: String(row.id ?? profile.id),
          cnpj: String(row.cnpj ?? profile.cnpj).replace(/\D/g, ''),
          legalName: String(row.legal_name ?? profile.legalName),
          tradeName: (row.trade_name as string | null) ?? null,
          stateRegistration: (row.state_registration as string | null) ?? null,
          stateRegistrationExempt: Boolean(row.state_registration_exempt ?? false),
          municipalRegistration: (row.municipal_registration as string | null) ?? null,
          taxRegime: (row.tax_regime as TaxRegime | null) ?? null,
          primaryCnae: (row.primary_cnae as string | null) ?? base.dealerCnaePrincipal,
          secondaryCnaes: Array.isArray(row.secondary_cnaes) ? (row.secondary_cnaes as string[]) : [],
          isIteBodybuilder: Boolean(row.is_ite_bodybuilder ?? false),
          representedBrands: Array.isArray(row.represented_brands)
            ? (row.represented_brands as string[])
            : [],
          cep: (row.cep as string | null) ?? null,
          addressStreet: (row.address_street as string | null) ?? null,
          addressNumber: (row.address_number as string | null) ?? null,
          addressComplement: (row.address_complement as string | null) ?? null,
          addressDistrict: (row.address_district as string | null) ?? null,
          addressCity: (row.address_city as string | null) ?? null,
          addressIbgeCode: (row.address_ibge_code as string | null) ?? null,
          uf: (row.uf as string | null) ?? base.dealerUf,
          ufPending: Boolean(row.uf_pending ?? !row.uf),
          phone: (row.phone as string | null) ?? null,
          whatsapp: (row.whatsapp as string | null) ?? null,
          emailGeneral: (row.email_general as string | null) ?? null,
          emailFiscal: (row.email_fiscal as string | null) ?? null,
          legalRepName: (row.legal_rep_name as string | null) ?? null,
          legalRepCpf: (row.legal_rep_cpf as string | null) ?? null,
          legalRepRole: (row.legal_rep_role as string | null) ?? null,
          legalRepEmail: (row.legal_rep_email as string | null) ?? null,
          legalRepPhone: (row.legal_rep_phone as string | null) ?? null,
          credenciaStatus: ((row.credencia_status as CredenciaStatus) ?? 'NAO_INICIADO'),
          nfeIssuerProvider: ((row.nfe_issuer_provider as NfeIssuerProvider) ?? 'NAO_CONFIGURADO'),
          isPrimary: Boolean(row.is_primary ?? true),
        };
      }
    } catch {
      // fallback seguro em mocks sem legal_entities
    }
  });

  const readiness = evaluateReadiness({
    niches: activeNiches,
    profile: {
      primaryCnae: profile.primaryCnae,
      secondaryCnaes: profile.secondaryCnaes,
      isIteBodybuilder: profile.isIteBodybuilder,
      uf: profile.uf,
      ufPending: profile.ufPending,
      renaveIntegratorProvider: base.renaveIntegratorProvider,
      credenciaStatus: profile.credenciaStatus,
      representedBrands: profile.representedBrands,
    },
    certificate: {
      hasActive: counts.certHasActive,
      isExpired: counts.certIsExpired,
      daysRemaining: counts.certDaysRemaining,
    },
    fleetStats: {
      whatsappConnected: counts.whatsappConnected,
      vehiclesCount: counts.fleetVehicles,
      driversCount: counts.fleetDrivers,
    },
  });

  return {
    ...base,
    dealerCnaePrincipal: profile.primaryCnae ?? base.dealerCnaePrincipal,
    dealerUf: profile.uf ?? base.dealerUf,
    activeNiches,
    primaryNiche,
    enabledModules: resolveEnabledModules(activeNiches),
    homeView: resolveHomeView(primaryNiche),
    profile,
    readiness,
    nichesCatalog: MARKET_NICHES_CATALOG,
  };
}

export async function previewNicheChangePg(
  appPool: PgPoolLike,
  empresaId: number,
  targetNiches: readonly string[],
  targetPrimaryNiche?: string | undefined,
): Promise<NicheSwitchPreview> {
  const current = await getFullCompanySettingsPg(appPool, empresaId);
  const counts = await loadOperationalCountsPg(appPool, empresaId);
  return computeNicheSwitchPreview({
    currentNiches: current.activeNiches,
    targetNiches,
    targetPrimaryNiche,
    counts,
  });
}

export async function upsertFullCompanySettingsPg(
  appPool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: UpdateFullCompanySettingsInput,
  defaults?: { cnpj?: string | null | undefined; legalName?: string | null | undefined },
): Promise<CompanySettingsFullRecord> {
  const current = await getFullCompanySettingsPg(appPool, empresaId, defaults);
  const counts = await loadOperationalCountsPg(appPool, empresaId);
  const { next, changedFields } = normalizeAndValidateUpdate(current, input, counts);

  // Uma transacao so (antes eram duas: a primeira confirmava e a segunda podia falhar, gravando pela metade).
  // Sem catch silencioso: a 010 ja esta aplicada, e engolir erro dentro da transacao a deixa inutilizavel.
  await withTenantContext(appPool, empresaId, async (client) => {
    await upsertCompanySettingsTx(
      client,
      empresaId,
      actorUserId,
      {
        businessProfile: next.businessProfile,
        brandSubtitle: next.brandSubtitle,
        dealerCnaePrincipal: next.profile.primaryCnae,
        dealerUf: next.profile.uf,
        renaveIntegratorProvider: next.renaveIntegratorProvider,
        showDealerPrepCosts: next.showDealerPrepCosts,
      },
      { activeNiches: next.activeNiches, primaryNiche: next.primaryNiche },
    );

    {
      await client.query(
        `UPDATE frotas.legal_entities
            SET legal_name = $2,
                trade_name = $3,
                state_registration = $4,
                state_registration_exempt = $5,
                municipal_registration = $6,
                tax_regime = $7,
                primary_cnae = COALESCE($8, primary_cnae),
                secondary_cnaes = $9,
                is_ite_bodybuilder = $10,
                represented_brands = $11,
                cep = $12,
                address_street = $13,
                address_number = $14,
                address_complement = $15,
                address_district = $16,
                address_city = $17,
                address_ibge_code = $18,
                uf = COALESCE($19, uf),
                uf_pending = $20,
                phone = $21,
                whatsapp = $22,
                email_general = $23,
                email_fiscal = $24,
                legal_rep_name = $25,
                legal_rep_cpf = $26,
                legal_rep_role = $27,
                legal_rep_email = $28,
                legal_rep_phone = $29,
                credencia_status = $30,
                nfe_issuer_provider = $31,
                updated_at = NOW()
          WHERE id = $1`,
        [
          next.profile.id,
          next.profile.legalName,
          next.profile.tradeName,
          next.profile.stateRegistration,
          next.profile.stateRegistrationExempt,
          next.profile.municipalRegistration,
          next.profile.taxRegime,
          next.profile.primaryCnae,
          next.profile.secondaryCnaes,
          next.profile.isIteBodybuilder,
          next.profile.representedBrands,
          next.profile.cep,
          next.profile.addressStreet,
          next.profile.addressNumber,
          next.profile.addressComplement,
          next.profile.addressDistrict,
          next.profile.addressCity,
          next.profile.addressIbgeCode,
          next.profile.uf,
          next.profile.ufPending,
          next.profile.phone,
          next.profile.whatsapp,
          next.profile.emailGeneral,
          next.profile.emailFiscal,
          next.profile.legalRepName,
          next.profile.legalRepCpf,
          next.profile.legalRepRole,
          next.profile.legalRepEmail,
          next.profile.legalRepPhone,
          next.profile.credenciaStatus,
          next.profile.nfeIssuerProvider,
        ],
      );
    }

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'COMPANY_PROFILE_UPDATED',
      entityType: 'company_settings',
      entityId: String(empresaId),
      payload: {
        businessProfile: next.businessProfile,
        activeNiches: next.activeNiches,
        primaryNiche: next.primaryNiche,
        changedFields,
      },
    });
  });

  return { ...next, updatedByUserId: actorUserId };
}
