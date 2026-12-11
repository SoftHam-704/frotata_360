import {
  RENAVE_ELIGIBLE_PRIMARY_CNAES,
  RENAVE_REJECTED_COMMON_CNAES,
  UF_CAPABILITIES_2026,
  normalizeCnae,
  type BrazilianUf,
} from './uf-capabilities.ts';
import { formatCnaeCode } from './value-objects/br-validators.ts';

export type MarketNicheId = 'REVENDA_USADOS' | 'CONCESSIONARIA' | 'FROTA';
export type LegacyBusinessProfile = 'FROTA' | 'GARAGEM_RENAVE' | 'HIBRIDO';
export type AppModuleId =
  | 'GARAGE_SALES'
  | 'GARAGE_RENAVE_DOCS'
  | 'FLEET_EXECUTIVE'
  | 'FLEET_CRUDS'
  | 'FLEET_DEMOBILIZATION'
  | 'FISCAL'
  | 'SYSTEM_COMPLIANCE';
export type HomeViewId = 'renave-dealer-dashboard' | 'control-tower';

export type ReadinessPrerequisiteId =
  | 'CNAE_VALIDO'
  | 'CERTIFICADO_A1'
  | 'UF_DEFINIDA'
  | 'INTEGRADORA_RENAVE'
  | 'CREDENCIA_STATUS'
  | 'MARCAS_REPRESENTADAS'
  | 'WHATSAPP_CONECTADO'
  | 'FROTA_MINIMA';

export interface ModuleDefinition {
  id: AppModuleId;
  label: string;
  menuViewIds: readonly string[];
  apiRoutePrefixes: readonly string[];
}

export interface NicheVocabulary {
  assetSingular: string;
  assetPlural: string;
  inventoryLabel: string;
  counterpartyLabel: string;
}

export interface NicheDefinition {
  id: MarketNicheId;
  label: string;
  shortLabel: string;
  description: string;
  modules: readonly AppModuleId[];
  homeView: HomeViewId;
  routePrefixes: readonly string[];
  acceptedPrimaryCnaes: readonly string[] | null;
  cnaeListProvisional: boolean;
  cnaeListReviewedAt: string;
  prerequisites: readonly ReadinessPrerequisiteId[];
  vocabulary: NicheVocabulary;
  requiresRepresentedBrands: boolean;
  zeroKmDisclaimer: string | null;
}

export interface CnaeValidationResult {
  valid: boolean;
  reason: string;
  matchedCnae: string | null;
  provisionalNote: string | null;
}

export interface ReadinessCheckItem {
  id: ReadinessPrerequisiteId;
  label: string;
  status: 'ok' | 'warning' | 'missing';
  reason: string;
}

export interface ReadinessSummary {
  scorePct: number;
  readyCount: number;
  totalCount: number;
  isReady: boolean;
  items: ReadinessCheckItem[];
}

export const ALL_MARKET_NICHE_IDS: readonly MarketNicheId[] = [
  'REVENDA_USADOS',
  'CONCESSIONARIA',
  'FROTA',
];

export const APP_MODULES_CATALOG: Record<AppModuleId, ModuleDefinition> = {
  GARAGE_SALES: {
    id: 'GARAGE_SALES',
    label: 'Garagem & Vendas',
    menuViewIds: [
      'renave-dealer-dashboard',
      'dealer-stock',
      'dealer-entry',
      'dealer-sale',
      'dealer-people',
      'renave-dealer-ops',
    ],
    apiRoutePrefixes: ['/api/v1/renave-dealer'],
  },
  GARAGE_RENAVE_DOCS: {
    id: 'GARAGE_RENAVE_DOCS',
    label: 'Documentação & RENAVE',
    menuViewIds: ['dealer-renave-book', 'demobilization', 'crud-users'],
    apiRoutePrefixes: ['/api/v1/renave-dealer', '/api/v1/demobilization'],
  },
  FLEET_EXECUTIVE: {
    id: 'FLEET_EXECUTIVE',
    label: 'Operação Executiva',
    menuViewIds: ['control-tower', 'driver-zero-app', 'scale-docs', 'tco-ops'],
    apiRoutePrefixes: [
      '/api/v1/control-tower',
      '/api/v1/assignments',
      '/api/v1/tco',
      '/api/v1/fines',
    ],
  },
  FLEET_CRUDS: {
    id: 'FLEET_CRUDS',
    label: 'Cadastros (2 Abas)',
    menuViewIds: ['crud-vehicles', 'crud-drivers', 'crud-fines', 'crud-users'],
    apiRoutePrefixes: ['/api/v1/vehicles', '/api/v1/drivers', '/api/v1/fines'],
  },
  FLEET_DEMOBILIZATION: {
    id: 'FLEET_DEMOBILIZATION',
    label: 'Desmobilização',
    menuViewIds: ['demobilization'],
    apiRoutePrefixes: ['/api/v1/demobilization'],
  },
  FISCAL: {
    id: 'FISCAL',
    label: 'Fiscal (documentos, matriz e conciliacao)',
    menuViewIds: [],
    apiRoutePrefixes: ['/api/v1/fiscal'],
  },
  SYSTEM_COMPLIANCE: {
    id: 'SYSTEM_COMPLIANCE',
    label: 'Sistema & Compliance',
    menuViewIds: [
      'whatsapp-channel',
      'certificates-serpro',
      'audit-worm',
      'alert-engine',
      'company-settings',
      'design-system',
    ],
    apiRoutePrefixes: [
      '/api/v1/settings',
      '/api/v1/certificates',
      '/api/v1/whatsapp',
      '/api/v1/audit',
      '/api/v1/alerts',
      '/api/v1/users',
    ],
  },
};

/**
 * Catálogo único de nichos de mercado (War Game v3 — D-14, D-15, B-V3-03).
 * ATENÇÃO (B-V3-03): listas de CNAE por nicho são provisórias, derivadas de
 * RENAVE_ELIGIBLE_PRIMARY_CNAES (uf-capabilities.ts), até conferência primária no Credencia.
 */
export const MARKET_NICHES_CATALOG: Record<MarketNicheId, NicheDefinition> = {
  REVENDA_USADOS: {
    id: 'REVENDA_USADOS',
    label: 'Revenda de Usados & Garagens',
    shortLabel: 'Revenda de Usados',
    description:
      'Garagens, lojas multimarcas e revendas de seminovos com gestão de pátio, margem real e escrituração RENAVE automática.',
    modules: ['GARAGE_SALES', 'GARAGE_RENAVE_DOCS', 'SYSTEM_COMPLIANCE', 'FISCAL'],
    homeView: 'renave-dealer-dashboard',
    routePrefixes: ['/api/v1/renave-dealer'],
    acceptedPrimaryCnaes: [
      '4511102',
      '4511103',
      '4511104',
      '4511105',
      '4511106',
      '4512902',
      '4541204',
    ],
    cnaeListProvisional: true,
    cnaeListReviewedAt: '2026-12-09',
    prerequisites: [
      'CNAE_VALIDO',
      'CERTIFICADO_A1',
      'UF_DEFINIDA',
      'INTEGRADORA_RENAVE',
      'CREDENCIA_STATUS',
    ],
    vocabulary: {
      assetSingular: 'veículo',
      assetPlural: 'veículos',
      inventoryLabel: 'Pátio & Estoque',
      counterpartyLabel: 'Cliente',
    },
    requiresRepresentedBrands: false,
    zeroKmDisclaimer: null,
  },
  CONCESSIONARIA: {
    id: 'CONCESSIONARIA',
    label: 'Concessionária de Marca',
    shortLabel: 'Concessionária',
    description:
      'Concessionárias autorizadas operando estoque de seminovos com controle de marcas representadas e escrituração RENAVE.',
    modules: ['GARAGE_SALES', 'GARAGE_RENAVE_DOCS', 'SYSTEM_COMPLIANCE', 'FISCAL'],
    homeView: 'renave-dealer-dashboard',
    routePrefixes: ['/api/v1/renave-dealer'],
    acceptedPrimaryCnaes: [
      '4511101',
      '4511102',
      '4511103',
      '4511104',
      '4511105',
      '4511106',
      '4541203',
      '4541204',
    ],
    cnaeListProvisional: true,
    cnaeListReviewedAt: '2026-12-09',
    prerequisites: [
      'CNAE_VALIDO',
      'CERTIFICADO_A1',
      'UF_DEFINIDA',
      'INTEGRADORA_RENAVE',
      'CREDENCIA_STATUS',
      'MARCAS_REPRESENTADAS',
    ],
    vocabulary: {
      assetSingular: 'veículo',
      assetPlural: 'veículos',
      inventoryLabel: 'Pátio de Seminovos',
      counterpartyLabel: 'Cliente',
    },
    requiresRepresentedBrands: true,
    zeroKmDisclaimer:
      'Operação habilitada para seminovos. O fluxo de veículos zero-quilômetro (faturamento direto de montadora) ainda não está disponível nesta versão.',
  },
  FROTA: {
    id: 'FROTA',
    label: 'Frota Própria & Transportadora',
    shortLabel: 'Frota & Transportadora',
    description:
      'Transportadoras e frotas corporativas com Torre de Controle 360°, multas SNE/NIC, escala de motoristas, TCO e alertas.',
    modules: ['FLEET_EXECUTIVE', 'FLEET_CRUDS', 'FLEET_DEMOBILIZATION', 'SYSTEM_COMPLIANCE', 'FISCAL'],
    homeView: 'control-tower',
    routePrefixes: [
      '/api/v1/control-tower',
      '/api/v1/vehicles',
      '/api/v1/drivers',
      '/api/v1/fines',
      '/api/v1/tco',
      '/api/v1/assignments',
      '/api/v1/demobilization',
    ],
    acceptedPrimaryCnaes: null,
    cnaeListProvisional: false,
    cnaeListReviewedAt: '2026-12-09',
    prerequisites: ['CERTIFICADO_A1', 'WHATSAPP_CONECTADO', 'FROTA_MINIMA'],
    vocabulary: {
      assetSingular: 'veículo da frota',
      assetPlural: 'frota',
      inventoryLabel: 'Frota Ativa',
      counterpartyLabel: 'Motorista',
    },
    requiresRepresentedBrands: false,
    zeroKmDisclaimer: null,
  },
};

export function normalizeNicheList(niches: readonly string[]): MarketNicheId[] {
  const unique: MarketNicheId[] = [];
  for (const raw of niches) {
    const id = String(raw ?? '').trim().toUpperCase() as MarketNicheId;
    if (!(id in MARKET_NICHES_CATALOG)) {
      throw new Error(`Nicho de mercado invalido: "${raw}".`);
    }
    if (!unique.includes(id)) {
      unique.push(id);
    }
  }
  if (unique.length === 0) {
    throw new Error('Selecione ao menos um nicho de mercado.');
  }
  return unique;
}

/** Primeiro nicho de uma lista ja normalizada (normalizeNicheList garante lista nao vazia). */
export function firstNiche(niches: readonly MarketNicheId[]): MarketNicheId {
  const first = niches[0];
  if (first === undefined) {
    throw new Error('Selecione ao menos um nicho de mercado.');
  }
  return first;
}

export function isCommerceNiche(niche: MarketNicheId): boolean {
  return niche === 'REVENDA_USADOS' || niche === 'CONCESSIONARIA';
}

export function deriveBusinessProfile(niches: readonly MarketNicheId[]): LegacyBusinessProfile {
  const normalized = normalizeNicheList(niches);
  const hasCommerce = normalized.some(isCommerceNiche);
  const hasFleet = normalized.includes('FROTA');
  if (hasCommerce && hasFleet) return 'HIBRIDO';
  if (hasCommerce) return 'GARAGEM_RENAVE';
  return 'FROTA';
}

export function nichesFromLegacyProfile(profile: LegacyBusinessProfile): {
  activeNiches: MarketNicheId[];
  primaryNiche: MarketNicheId;
} {
  if (profile === 'GARAGEM_RENAVE') {
    return { activeNiches: ['REVENDA_USADOS'], primaryNiche: 'REVENDA_USADOS' };
  }
  if (profile === 'HIBRIDO') {
    return { activeNiches: ['REVENDA_USADOS', 'FROTA'], primaryNiche: 'REVENDA_USADOS' };
  }
  return { activeNiches: ['FROTA'], primaryNiche: 'FROTA' };
}

export function resolveEnabledModules(niches: readonly MarketNicheId[]): AppModuleId[] {
  const normalized = normalizeNicheList(niches);
  // Fiscal serve a todos os nichos (inclusive os que vierem): sempre habilitado.
  const set = new Set<AppModuleId>(['FISCAL']);
  for (const id of normalized) {
    for (const mod of MARKET_NICHES_CATALOG[id].modules) {
      set.add(mod);
    }
  }
  return [...set];
}

export function resolveHomeView(primaryNiche: MarketNicheId): HomeViewId {
  return MARKET_NICHES_CATALOG[primaryNiche].homeView;
}

export function isRouteAllowedForNiches(
  niches: readonly MarketNicheId[],
  pathname: string,
): boolean {
  const enabledModules = resolveEnabledModules(niches);
  for (const modId of enabledModules) {
    const prefixes = APP_MODULES_CATALOG[modId].apiRoutePrefixes;
    if (prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
      return true;
    }
  }
  return false;
}

export function validateCnaeForNiches(params: {
  niches: readonly MarketNicheId[];
  primaryCnae?: string | null | undefined;
  secondaryCnaes?: readonly string[] | undefined;
  isIteBodybuilder?: boolean | undefined;
}): CnaeValidationResult {
  const normalized = normalizeNicheList(params.niches);
  const commerceNiches = normalized.filter(isCommerceNiche);

  if (commerceNiches.length === 0) {
    return {
      valid: true,
      reason: 'Nicho de frota nao exige CNAE de comercio de veiculos.',
      matchedCnae: null,
      provisionalNote: null,
    };
  }

  const allowedSet = new Set<string>();
  for (const nid of commerceNiches) {
    for (const c of MARKET_NICHES_CATALOG[nid].acceptedPrimaryCnaes ?? []) {
      allowedSet.add(c);
    }
  }

  const primaryDigits = normalizeCnae(params.primaryCnae ?? '');
  const secondaryDigits = (params.secondaryCnaes ?? []).map(normalizeCnae).filter(Boolean);
  const provisionalNote =
    'Lista provisoria (2026-12-09) baseada em uf-capabilities.ts; conferir no Credencia (B-V3-03).';

  if (primaryDigits && RENAVE_REJECTED_COMMON_CNAES.has(primaryDigits)) {
    return {
      valid: false,
      reason: `CNAE ${formatCnaeCode(primaryDigits)} (intermediacao generica) nao e aceito no credenciamento RENAVE (Res. CONTRAN 1.026/2026 Art. 7o).`,
      matchedCnae: null,
      provisionalNote,
    };
  }

  if (primaryDigits && allowedSet.has(primaryDigits)) {
    return {
      valid: true,
      reason: `CNAE principal ${formatCnaeCode(primaryDigits)} compativel com o nicho selecionado.`,
      matchedCnae: primaryDigits,
      provisionalNote,
    };
  }

  const matchedSecondary = secondaryDigits.find(
    (c) => allowedSet.has(c) && RENAVE_ELIGIBLE_PRIMARY_CNAES.has(c),
  );
  if (matchedSecondary) {
    if (params.isIteBodybuilder) {
      return {
        valid: true,
        reason: `CNAE secundario ${formatCnaeCode(matchedSecondary)} aceito pela excecao de encarroçador/transformador (ITE).`,
        matchedCnae: matchedSecondary,
        provisionalNote,
      };
    }
    return {
      valid: false,
      reason: `CNAE ${formatCnaeCode(matchedSecondary)} consta apenas como secundario. O RENAVE exige CNAE de comercio como atividade principal (salvo excecao ITE).`,
      matchedCnae: null,
      provisionalNote,
    };
  }

  return {
    valid: false,
    reason: primaryDigits
      ? `CNAE principal ${formatCnaeCode(primaryDigits)} nao pertence a lista aceita para o nicho selecionado.`
      : 'Informe um CNAE principal de comercio de veiculos compativel com o nicho.',
    matchedCnae: null,
    provisionalNote,
  };
}

export function evaluateReadiness(params: {
  niches: readonly MarketNicheId[];
  profile: {
    primaryCnae?: string | null;
    secondaryCnaes?: readonly string[];
    isIteBodybuilder?: boolean;
    uf?: string | null;
    ufPending?: boolean;
    renaveIntegratorProvider?: string | null;
    credenciaStatus?: string | null;
    representedBrands?: readonly string[];
  };
  certificate: {
    hasActive: boolean;
    isExpired?: boolean;
    daysRemaining?: number | null;
  };
  fleetStats?: {
    whatsappConnected?: boolean;
    vehiclesCount?: number;
    driversCount?: number;
  };
}): ReadinessSummary {
  const normalized = normalizeNicheList(params.niches);
  const reqSet = new Set<ReadinessPrerequisiteId>();
  for (const nid of normalized) {
    for (const p of MARKET_NICHES_CATALOG[nid].prerequisites) {
      reqSet.add(p);
    }
  }

  const items: ReadinessCheckItem[] = [];

  for (const req of reqSet) {
    if (req === 'CNAE_VALIDO') {
      const cnaeCheck = validateCnaeForNiches({
        niches: normalized,
        primaryCnae: params.profile.primaryCnae,
        secondaryCnaes: params.profile.secondaryCnaes,
        isIteBodybuilder: params.profile.isIteBodybuilder,
      });
      items.push({
        id: req,
        label: 'CNAE Principal compativel',
        status: cnaeCheck.valid ? 'ok' : 'missing',
        reason: cnaeCheck.reason,
      });
    } else if (req === 'CERTIFICADO_A1') {
      const ok = params.certificate.hasActive && !params.certificate.isExpired;
      items.push({
        id: req,
        label: 'Certificado Digital e-CNPJ A1',
        status: ok ? 'ok' : 'missing',
        reason: ok
          ? `Certificado ativo (${params.certificate.daysRemaining ?? '—'} dias restantes).`
          : params.certificate.isExpired
            ? 'Certificado vencido — operacoes externas bloqueadas (Art. 30 Res. 1.026).'
            : 'Envie o arquivo .pfx/.p12 na aba Certificado Digital.',
      });
    } else if (req === 'UF_DEFINIDA') {
      const uf = String(params.profile.uf ?? '').toUpperCase() as BrazilianUf;
      const validUf = uf in UF_CAPABILITIES_2026 && !params.profile.ufPending;
      items.push({
        id: req,
        label: 'UF do Estabelecimento',
        status: validUf ? 'ok' : 'missing',
        reason: validUf
          ? `UF ${uf} configurada (${UF_CAPABILITIES_2026[uf].renaveUsedStatus}).`
          : 'Confirme o endereco e a UF do estabelecimento.',
      });
    } else if (req === 'INTEGRADORA_RENAVE') {
      const ok = Boolean(params.profile.renaveIntegratorProvider);
      items.push({
        id: req,
        label: 'Integradora RENAVE indicada',
        status: ok ? 'ok' : 'missing',
        reason: ok
          ? `Provedor configurado: ${params.profile.renaveIntegratorProvider}.`
          : 'Indique a integradora RENAVE autorizada na aba Parametros.',
      });
    } else if (req === 'CREDENCIA_STATUS') {
      const st = params.profile.credenciaStatus ?? 'NAO_INICIADO';
      items.push({
        id: req,
        label: 'Situacao no Credencia (SENATRAN)',
        status: st === 'HABILITADO' ? 'ok' : st === 'EM_ANALISE' ? 'warning' : 'missing',
        reason:
          st === 'HABILITADO'
            ? 'Estabelecimento habilitado no Credencia.'
            : `Situacao atual: ${st}. Atualize quando a adesao for homologada.`,
      });
    } else if (req === 'MARCAS_REPRESENTADAS') {
      const brands = (params.profile.representedBrands ?? []).filter((b) => b.trim().length > 0);
      items.push({
        id: req,
        label: 'Marca(s) representada(s)',
        status: brands.length > 0 ? 'ok' : 'missing',
        reason:
          brands.length > 0
            ? `Marcas: ${brands.join(', ')}.`
            : 'Informe ao menos uma marca representada pela concessionaria.',
      });
    } else if (req === 'WHATSAPP_CONECTADO') {
      const ok = Boolean(params.fleetStats?.whatsappConnected);
      items.push({
        id: req,
        label: 'Canal WhatsApp conectado',
        status: ok ? 'ok' : 'warning',
        reason: ok
          ? 'Canal WhatsApp pronto para notificacao Zero-App de motoristas.'
          : 'Conecte o WhatsApp para disparar indicacao de condutor (NIC).',
      });
    } else if (req === 'FROTA_MINIMA') {
      const vCount = params.fleetStats?.vehiclesCount ?? 0;
      const dCount = params.fleetStats?.driversCount ?? 0;
      const ok = vCount >= 1 && dCount >= 1;
      items.push({
        id: req,
        label: 'Cadastro minimo da frota',
        status: ok ? 'ok' : 'warning',
        reason: ok
          ? `${vCount} veiculo(s) e ${dCount} motorista(s) cadastrados.`
          : 'Cadastre ao menos 1 veiculo e 1 motorista para ativar a Torre 360°.',
      });
    }
  }

  const readyCount = items.filter((i) => i.status === 'ok').length;
  const totalCount = items.length;
  const scorePct = totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 100;

  return {
    scorePct,
    readyCount,
    totalCount,
    isReady: items.every((i) => i.status === 'ok'),
    items,
  };
}

/**
 * Serializa os 6 pontos concretos de um nicho para garantir que nenhum nicho
 * seja meramente decorativo (teste automatizado da Fase N3).
 */
export function getNicheConcreteSignature(nicheId: MarketNicheId): string {
  const n = MARKET_NICHES_CATALOG[nicheId];
  return JSON.stringify({
    modules: [...n.modules].sort(),
    homeView: n.homeView,
    routePrefixes: [...n.routePrefixes].sort(),
    acceptedPrimaryCnaes: n.acceptedPrimaryCnaes ? [...n.acceptedPrimaryCnaes].sort() : null,
    prerequisites: [...n.prerequisites].sort(),
    vocabulary: n.vocabulary,
  });
}
