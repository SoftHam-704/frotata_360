export type BrazilianUf =
  | 'AC' | 'AL' | 'AM' | 'AP' | 'BA' | 'CE' | 'DF' | 'ES' | 'GO'
  | 'MA' | 'MG' | 'MS' | 'MT' | 'PA' | 'PB' | 'PE' | 'PI' | 'PR'
  | 'RJ' | 'RN' | 'RO' | 'RR' | 'RS' | 'SC' | 'SE' | 'SP' | 'TO';

export type RenaveAdhesionStatus = 'ACTIVE' | 'HOMOLOGATION' | 'NOT_ADHERED';

export interface UfCapability {
  uf: BrazilianUf;
  stateName: string;
  renaveUsedStatus: RenaveAdhesionStatus;
  atpvDigitalSupported: boolean;
  dispensesPhysicalEntryInspection: boolean;
}

export type DemobilizationTrack = 'RENAVE_PARTNER' | 'ATPV_E_DIGITAL';

export interface DemobilizationRoutingDecision {
  track: DemobilizationTrack;
  reason: string;
  dispensesPhysicalEntryInspection: boolean;
}

/**
 * CNAEs principais de comercio de veiculos elegiveis ao RENAVE (Res. CONTRAN 1.026/2026 Art. 7o).
 * Frotas circulantes e locadoras sem estabelecimento revendedor seguem pela trilha ATPV-e Digital.
 */
export const RENAVE_ELIGIBLE_PRIMARY_CNAES = new Set<string>([
  '4511101', // Comercio a varejo de automoveis, camionetas e utilitarios novos
  '4511102', // Comercio a varejo de automoveis, camionetas e utilitarios usados
  '4511103', // Comercio por atacado de automoveis, camionetas e utilitarios novos e usados
  '4511104', // Comercio por atacado de caminhoes novos e usados
  '4511105', // Comercio por atacado de reboques e semi-reboques novos e usados
  '4511106', // Comercio por atacado de onibus e micro-onibus novos e usados
  '4512902', // Comercio sob consignacao de veiculos automotores
  '4541203', // Comercio a varejo de motocicletas e motonetas novas
  '4541204', // Comercio a varejo de motocicletas e motonetas usadas
]);

/**
 * CNAEs comuns de intermediacao que NAO sao aceitos no credenciamento RENAVE.
 */
export const RENAVE_REJECTED_COMMON_CNAES = new Set<string>([
  '7490104', // Intermediacao e agenciamento de servicos e negocios em geral
]);

/**
 * Prazo geral de referencia para comunicacao/notificacao de venda (varia conforme Detran estadual).
 */
export const DEFAULT_SALE_NOTIFICATION_DAYS = 30;

export const UF_CAPABILITIES_2026: Record<BrazilianUf, UfCapability> = {
  // 11 UFs ativas no RENAVE Usados
  ES: { uf: 'ES', stateName: 'Espirito Santo', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  GO: { uf: 'GO', stateName: 'Goias', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  MG: { uf: 'MG', stateName: 'Minas Gerais', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  MS: { uf: 'MS', stateName: 'Mato Grosso do Sul', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  MT: { uf: 'MT', stateName: 'Mato Grosso', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  PE: { uf: 'PE', stateName: 'Pernambuco', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  PR: { uf: 'PR', stateName: 'Parana', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  RS: { uf: 'RS', stateName: 'Rio Grande do Sul', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  SC: { uf: 'SC', stateName: 'Santa Catarina', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  SE: { uf: 'SE', stateName: 'Sergipe', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },
  SP: { uf: 'SP', stateName: 'Sao Paulo', renaveUsedStatus: 'ACTIVE', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: true },

  // 3 UFs em homologacao
  BA: { uf: 'BA', stateName: 'Bahia', renaveUsedStatus: 'HOMOLOGATION', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  PB: { uf: 'PB', stateName: 'Paraiba', renaveUsedStatus: 'HOMOLOGATION', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  RO: { uf: 'RO', stateName: 'Rondonia', renaveUsedStatus: 'HOMOLOGATION', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },

  // 13 UFs nao aderidas ao RENAVE Usados
  AC: { uf: 'AC', stateName: 'Acre', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  AL: { uf: 'AL', stateName: 'Alagoas', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  AM: { uf: 'AM', stateName: 'Amazonas', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  AP: { uf: 'AP', stateName: 'Amapa', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  CE: { uf: 'CE', stateName: 'Ceara', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  DF: { uf: 'DF', stateName: 'Distrito Federal', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  MA: { uf: 'MA', stateName: 'Maranhao', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  PA: { uf: 'PA', stateName: 'Para', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  PI: { uf: 'PI', stateName: 'Piaui', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  RJ: { uf: 'RJ', stateName: 'Rio de Janeiro', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  RN: { uf: 'RN', stateName: 'Rio Grande do Norte', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  RR: { uf: 'RR', stateName: 'Roraima', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
  TO: { uf: 'TO', stateName: 'Tocantins', renaveUsedStatus: 'NOT_ADHERED', atpvDigitalSupported: true, dispensesPhysicalEntryInspection: false },
};

export function normalizeCnae(rawCnae: string): string {
  return rawCnae.replace(/\D/g, '');
}

export function decideDemobilizationTrack(params: {
  vehicleUf: BrazilianUf;
  sellerPrimaryCnae: string;
  sellerSecondaryCnaes?: string[] | undefined;
  isIteBodybuilder?: boolean | undefined;
  hasActiveFinancingGravame: boolean;
  isCertificateExpired: boolean;
}): DemobilizationRoutingDecision {
  if (params.isCertificateExpired) {
    throw new Error('Operacao bloqueada: certificado digital e-CNPJ vencido (Res. CONTRAN 1.026/2026 Art. 30).');
  }

  if (params.hasActiveFinancingGravame) {
    throw new Error('Operacao bloqueada: veiculo possui gravame de financiamento ativo (Circular SENATRAN 2/2026).');
  }

  const normalizedCnae = normalizeCnae(params.sellerPrimaryCnae);
  const normalizedSecondary = (params.sellerSecondaryCnaes ?? []).map(normalizeCnae);
  const ufCap = UF_CAPABILITIES_2026[params.vehicleUf];

  const primaryEligible = RENAVE_ELIGIBLE_PRIMARY_CNAES.has(normalizedCnae);
  const iteSecondaryEligible =
    Boolean(params.isIteBodybuilder) &&
    normalizedSecondary.some((cnae) => RENAVE_ELIGIBLE_PRIMARY_CNAES.has(cnae));
  const isCnaeEligible = primaryEligible || iteSecondaryEligible;

  if (isCnaeEligible && ufCap.renaveUsedStatus === 'ACTIVE') {
    const matchedCnae = primaryEligible
      ? normalizedCnae
      : normalizedSecondary.find((cnae) => RENAVE_ELIGIBLE_PRIMARY_CNAES.has(cnae)) ?? normalizedCnae;
    return {
      track: 'RENAVE_PARTNER',
      reason: primaryEligible
        ? `UF ${ufCap.uf} ativa no RENAVE Usados e CNPJ vendedor com CNAE principal elegivel (${matchedCnae}).`
        : `UF ${ufCap.uf} ativa no RENAVE Usados e ITE habilitada por CNAE secundario elegivel (${matchedCnae}).`,
      dispensesPhysicalEntryInspection: ufCap.dispensesPhysicalEntryInspection,
    };
  }

  const fallbackCause = !isCnaeEligible
    ? RENAVE_REJECTED_COMMON_CNAES.has(normalizedCnae)
      ? `CNAE ${normalizedCnae} (intermediacao generica) e explicitamente recusado no RENAVE (Art. 7o Res. 1.026/2026; use 4512-9/02 para consignacao)`
      : `CNPJ vendedor com CNAE ${normalizedCnae} nao enquadrado em comercio de veiculos (Art. 7o Res. 1.026/2026)`
    : `UF ${ufCap.uf} com status ${ufCap.renaveUsedStatus} no RENAVE Usados`;

  return {
    track: 'ATPV_E_DIGITAL',
    reason: `${fallbackCause}; roteado automaticamente para ATPV-e Digital com assinatura qualificada (Res. CONTRAN 1.027/2026).`,
    dispensesPhysicalEntryInspection: false,
  };
}
