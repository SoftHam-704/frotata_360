import type {
  ComplianceAlert,
  DriverCostRank,
  InfractionItem,
  MonthlyEconomyPoint,
  PlateCostRank,
} from '../data/fleetData';

export interface IrisPhaseAApiResponse {
  phase: 'A';
  mode: 'disk';
  category:
    | 'DATA_BOUNDARY_REFUSAL'
    | 'PRODUCT_BOUNDARY'
    | 'REGULATORY_KNOWLEDGE'
    | 'GENERAL_GUIDANCE';
  refusedDataGuess: boolean;
  suggestedView: 'control-tower' | 'driver-zero-app' | 'design-system';
  answer: string;
  sources: string[];
}

const VITE_ENV =
  typeof import.meta !== 'undefined'
    ? (import.meta as unknown as { env?: Record<string, string | boolean> }).env
    : undefined;

const API_BASE_URL =
  (typeof VITE_ENV?.VITE_API_BASE_URL === 'string' && VITE_ENV.VITE_API_BASE_URL) ||
  (VITE_ENV?.PROD ? '' : 'http://127.0.0.1:4000');

/**
 * A5: toda chamada ao servidor leva a versao do app (X-Frotas-App-Version). A API recusa (409) gravacao de multas vinda de
 * uma aba antiga, sem o cabecalho e sem as chaves do contrato novo. Fora do build do Vite (testes em Node) vale 'dev'.
 */
const APP_VERSION_HEADER_VALUE = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('X-Frotas-App-Version', APP_VERSION_HEADER_VALUE);
  return fetch(input, { ...init, headers });
}

export async function fetchApiHealth(): Promise<Record<string, unknown>> {
  const res = await apiFetch(`${API_BASE_URL}/health`);
  if (!res.ok) {
    throw new Error(`Healthcheck falhou (${res.status})`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export async function askIrisPhaseAApi(
  question: string,
  authToken?: string | null,
): Promise<IrisPhaseAApiResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await apiFetch(`${API_BASE_URL}/api/v1/iris/ask`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ question }),
  });

  if (!res.ok) {
    throw new Error(`IRIS API indisponivel (${res.status})`);
  }

  return (await res.json()) as IrisPhaseAApiResponse;
}

export async function fetchRankingsApi(authToken: string): Promise<Record<string, unknown>> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/reports/rankings`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!res.ok) {
    throw new Error(`Rankings API falhou (${res.status})`);
  }
  return (await res.json()) as Record<string, unknown>;
}

export type BusinessProfile = 'FROTA' | 'GARAGEM_RENAVE' | 'HIBRIDO';
export type RenaveIntegratorProvider = 'SERPRO_HOMOLOG' | 'DATASTOCK_TRILLIA' | 'B3' | 'OUTRA';

export type MarketNicheId = 'REVENDA_USADOS' | 'CONCESSIONARIA' | 'FROTA';

export interface CompanyEstablishmentProfileApi {
  id: string;
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  stateRegistration: string | null;
  stateRegistrationExempt: boolean;
  municipalRegistration: string | null;
  taxRegime: string | null;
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
  credenciaStatus: string;
  nfeIssuerProvider: string;
  isPrimary: boolean;
}

export interface ReadinessItemApi {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'missing';
  reason: string;
}

export interface ReadinessSummaryApi {
  scorePct: number;
  readyCount: number;
  totalCount: number;
  isReady: boolean;
  items: ReadinessItemApi[];
}

export interface NicheCatalogEntryApi {
  id: MarketNicheId;
  label: string;
  shortLabel: string;
  description: string;
  modules: string[];
  homeView: string;
  requiresRepresentedBrands: boolean;
  zeroKmDisclaimer: string | null;
}

export interface NicheSwitchPreviewApi {
  currentNiches: MarketNicheId[];
  targetNiches: MarketNicheId[];
  targetPrimaryNiche: MarketNicheId;
  targetBusinessProfile: BusinessProfile;
  targetHomeView: string;
  addedModules: string[];
  removedModules: string[];
  hiddenRecords: { garageVehicles: number; fleetVehicles: number; fleetFines: number };
  blocked: boolean;
  blockReason: string | null;
}

export interface CompanySettingsApiRecord {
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
  activeNiches?: MarketNicheId[];
  primaryNiche?: MarketNicheId;
  enabledModules?: string[];
  homeView?: string;
  profile?: CompanyEstablishmentProfileApi;
  readiness?: ReadinessSummaryApi;
  nichesCatalog?: Record<MarketNicheId, NicheCatalogEntryApi>;
}

export interface UpdateCompanySettingsPayload {
  businessProfile?: BusinessProfile;
  activeNiches?: MarketNicheId[];
  primaryNiche?: MarketNicheId;
  brandSubtitle?: string;
  dealerCnaePrincipal?: string | null;
  dealerUf?: string | null;
  renaveIntegratorProvider?: RenaveIntegratorProvider;
  showDealerPrepCosts?: boolean;
  profile?: Partial<Omit<CompanyEstablishmentProfileApi, 'id' | 'cnpj' | 'isPrimary'>>;
}

export async function previewNicheChangeApi(
  authToken: string,
  payload: { activeNiches: MarketNicheId[]; primaryNiche?: MarketNicheId },
): Promise<NicheSwitchPreviewApi> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/settings/company/preview-niche-change`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as NicheSwitchPreviewApi & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Falha ao simular troca de nicho (${res.status})`);
  }
  return data;
}

export interface LoginByNameResponse {
  accessToken: string;
  user: {
    id: string;
    name: string;
    nome?: string;
    sobrenome?: string;
    email?: string | null;
    role: string;
    tenantId: string;
    tenantName: string;
    cnpj?: string;
    deveTrocarSenha?: boolean;
    businessProfile?: BusinessProfile;
  };
}

export interface CurrentUserResponse {
  id: string;
  name: string;
  email?: string | null;
  role: string;
  tenantId: string;
  tenantName: string;
  cnpj?: string | null;
  businessProfile?: BusinessProfile;
}

export async function fetchCompanySettingsApi(
  authToken: string,
): Promise<CompanySettingsApiRecord> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/settings/company`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  const data = (await res.json().catch(() => ({}))) as CompanySettingsApiRecord & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Falha ao carregar configuracoes (${res.status})`);
  }
  return data;
}

export async function updateCompanySettingsApi(
  authToken: string,
  payload: UpdateCompanySettingsPayload,
): Promise<CompanySettingsApiRecord> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/settings/company`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as CompanySettingsApiRecord & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Falha ao salvar configuracoes (${res.status})`);
  }
  return data;
}

export async function fetchCurrentUserApi(authToken: string): Promise<CurrentUserResponse> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/auth/me`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!res.ok) {
    const err = new Error(`Sessao invalida (${res.status})`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as CurrentUserResponse;
}

export async function loginByCnpjAndNameApi(params: {
  cnpj: string;
  nome: string;
  sobrenome: string;
  senha: string;
}): Promise<LoginByNameResponse> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || 'CNPJ, nome, sobrenome ou senha inválidos.');
  }
  return (await res.json()) as LoginByNameResponse;
}

export interface ControlTowerVehicle {
  id: string;
  legalEntityId: string;
  plate: string;
  renavam: string;
  uf: string;
  modelName: string;
  crlvExpiresAt: string | null;
  hasActiveGravame: boolean;
  status: string;
  primaryDriver?: string;
  createdAt?: string;
}

export interface ControlTowerDriver {
  id: string;
  name: string;
  cpf?: string;
  cpfMasked: string;
  cpfLast4: string;
  cnhNumber: string;
  cnhCategory: string;
  cnhExpiresAt: string;
  phoneWhatsapp: string;
  defaultVehiclePlate?: string;
  status: string;
  createdAt?: string;
}

export interface CompanyUserApiItem {
  id: string;
  nome: string;
  sobrenome: string;
  email: string | null;
  role: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
  deveTrocarSenha: boolean;
  ativo: boolean;
  ultimoLoginEm: string | null;
  createdAt: string;
}

// --- Torre de Controle (T2/T3): o servidor calcula; o front so formata. Dinheiro do periodReport em CENTAVOS. ---

export type TowerPeriodKey = '30d' | '90d' | 'year';

export interface TowerBlockPeriod {
  tipo: 'janela' | 'instantaneo';
  rotulo?: string;
  /** Dia civil de Sao Paulo (AAAA-MM-DD), extremos inclusivos. */
  from?: string;
  to?: string;
  dias?: number;
  /** Instante ISO (so em tipo instantaneo). */
  em?: string;
  fuso?: string;
  criterio?: string;
}

export interface TowerBlockBase {
  fonte: string;
  formula: string;
  periodo: TowerBlockPeriod;
  semDado: number;
}

export interface TowerHealthComponent {
  /** Itens em dia. */
  numerator: number;
  /** Itens com dado (em dia + fora de dia). */
  denominator: number;
  /** Itens sem dado, fora da conta. */
  semDado: number;
  /** numerator/denominator em %, null quando denominator = 0 (nunca 0 por falta de dado). */
  percent: number | null;
}

export interface TowerHealthComponents {
  crlvEmDia: TowerHealthComponent;
  cnhEmDia: TowerHealthComponent;
  indicacoesNoPrazo: TowerHealthComponent;
}

export interface TowerDeadlineBucket {
  count: number;
  ids: string[];
}

export interface TowerSeriesPoint {
  mes: string;
  rotulo: string;
  multas: number;
  valorOriginalCents: number;
  economiaSneCents: number;
  economiaNicCents: number;
  exposicaoNicCents: number;
  exposicaoNicSemDado: number;
}

export interface TowerPeriodReport {
  periodo: TowerBlockPeriod;
  blocos: {
    multas: TowerBlockBase & { total: number; valorOriginalCents: number; semCondutor: number };
    riscoNic: TowerBlockBase & {
      exposicaoNicCents: number;
      multasComRisco: number;
      multasNaoCabe: number;
      multasSemDadoIds: string[];
    };
    economia: TowerBlockBase & {
      sneCents: number;
      nicCents: number;
      totalCents: number;
      naoAuditadasCount: number;
      naoAuditadasCents: number;
    };
    prazos: TowerBlockBase & {
      desconhecido: TowerDeadlineBucket;
      aConfirmar: TowerDeadlineBucket;
      vencido: TowerDeadlineBucket;
      urgente: TowerDeadlineBucket;
      noPrazo: TowerDeadlineBucket;
    };
    rankingMotoristas: TowerBlockBase & {
      itens: Array<{ driverId: string; nome: string | null; multas: number; custoCents: number }>;
      semCondutor: { multas: number; custoCents: number };
    };
    rankingPlacas: TowerBlockBase & {
      itens: Array<{
        plate: string;
        multas: number;
        custoCents: number;
        nicExposicaoCents: number;
        nicSemDado: number;
      }>;
    };
    serieMensal: TowerBlockBase & { itens: TowerSeriesPoint[] };
    saude: TowerBlockBase & { componentes: TowerHealthComponents };
  };
}

/** Alerta de conformidade: sem data = null (sem dado), nunca um numero inventado. */
export type TowerComplianceAlert = Omit<ComplianceAlert, 'daysRemaining'> & {
  daysRemaining: number | null;
};

export interface ControlTowerOverviewResponse {
  company: {
    empresaId: number;
    name: string;
    cnpj: string;
    activeVehicles: number;
    activeDrivers: number;
    /** Convenio SERPRO nao e lido de nenhuma fonte: null = sem dado. */
    serproAgreement: string | null;
    /** Sem certificado A1 ativo = null (sem dado). */
    ecnpjExpiryDays: number | null;
  };
  vehicles: ControlTowerVehicle[];
  drivers: ControlTowerDriver[];
  infractions: InfractionItem[];
  complianceAlerts: TowerComplianceAlert[];
  /** Legado (todas as multas, sem periodo): a Torre usa so para filial/modelo; os numeros vem de periodReport. */
  driverRankings: DriverCostRank[];
  plateRankings: PlateCostRank[];
  kpis: {
    auditedSne: number;
    auditedNic: number;
    totalAuditedEconomy: number;
    monitoredNicRisk: number;
    openRiskCount: number;
    critical72hCount: number;
    nearestSeconds: number;
    /** Indice unico removido (D-46): sempre null. Nunca virar 0. */
    healthScore: number | null;
    nicSemDadoCount?: number;
    prazoDesconhecidoCount?: number;
    prazoAConfirmarCount?: number;
    vencidoCount?: number;
    economiaNaoAuditadaCount?: number;
  };
  healthComponents?: TowerHealthComponents;
  monthlyHistory: MonthlyEconomyPoint[];
  periodReport: TowerPeriodReport;
  auditCount: number;
}

async function authedJson<T>(
  path: string,
  authToken: string,
  init?: RequestInit,
): Promise<T> {
  const res = await apiFetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Erro na API (${res.status})`);
  }
  return (await res.json()) as T;
}

export function fetchControlTowerOverviewApi(
  authToken: string,
  period: TowerPeriodKey = '30d',
): Promise<ControlTowerOverviewResponse> {
  return authedJson<ControlTowerOverviewResponse>(
    `/api/v1/control-tower/overview?period=${encodeURIComponent(period)}`,
    authToken,
  );
}

export function createVehicleApi(
  authToken: string,
  payload: {
    plate: string;
    renavam: string;
    uf: string;
    modelName: string;
    crlvExpiresAt?: string;
  },
) {
  return authedJson<ControlTowerVehicle>('/api/v1/vehicles', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createDriverApi(
  authToken: string,
  payload: {
    name: string;
    cpf: string;
    cnhNumber: string;
    cnhCategory: string;
    cnhExpiresAt: string;
    phoneWhatsapp?: string;
  },
) {
  return authedJson<ControlTowerDriver>('/api/v1/drivers', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createFineApi(
  authToken: string,
  payload: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string;
    infractionCode?: string;
    description: string;
    originalAmountCents: number;
    driverId?: string | null;
    infractionDateIso?: string;
    notificationDate?: string | null;
    sneDeadlineIso?: string | null;
    driverIdDeadlineIso?: string | null;
    sneEligible?: boolean | null;
    admiteIndicacao?: boolean | null;
  },
) {
  return authedJson<{ id: string }>('/api/v1/fines', authToken, {
    method: 'POST',
    // contrato novo (A5): admiteIndicacao e notificationDate sempre presentes (null = sem dado); JSON.stringify descarta undefined
    body: JSON.stringify({
      ...payload,
      admiteIndicacao: payload.admiteIndicacao ?? null,
      notificationDate: payload.notificationDate ?? null,
    }),
  });
}

export function dispatchFineLinkApi(authToken: string, fineId: string) {
  return authedJson<{
    termId: string;
    fineId: string;
    linkSentAt: string;
    publicToken?: string;
    publicPath?: string;
    whatsappDelivered?: boolean;
    deliveryChannel?: string;
    deliveryReason?: string;
  }>(`/api/v1/fines/${encodeURIComponent(fineId)}/dispatch-link`, authToken, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function confirmFineIndicationApi(
  authToken: string,
  fineId: string,
  cpfLast4: string,
) {
  return authedJson<{ fineId: string; protocolNumber: string | null; confirmedAt: string }>(
    `/api/v1/fines/${encodeURIComponent(fineId)}/confirm-indication`,
    authToken,
    { method: 'POST', body: JSON.stringify({ cpfLast4 }) },
  );
}

export function contestFineIndicationApi(
  authToken: string,
  fineId: string,
  reason: string,
) {
  return authedJson<{ fineId: string; status: string; contestReason: string }>(
    `/api/v1/fines/${encodeURIComponent(fineId)}/contest`,
    authToken,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );
}

export function dispatchFineBatchApi(authToken: string, fineIds: string[]) {
  return authedJson<{
    dispatchedCount: number;
    blockedCount?: number;
    blocked?: Array<{ fineId: string; code: string; reason: string }>;
  }>('/api/v1/fines/dispatch-batch', authToken, {
    method: 'POST',
    body: JSON.stringify({ fineIds }),
  });
}

export function updateVehicleApi(
  authToken: string,
  vehicleId: string,
  payload: {
    plate: string;
    renavam: string;
    uf: string;
    modelName: string;
    crlvExpiresAt?: string | null;
    hasActiveGravame?: boolean;
    status?: 'ACTIVE' | 'MAINTENANCE' | 'DEMOBILIZING' | 'INACTIVE';
  },
) {
  return authedJson<{ id: string }>(`/api/v1/vehicles/${encodeURIComponent(vehicleId)}`, authToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteVehicleApi(authToken: string, vehicleId: string) {
  return authedJson<{ deleted: boolean }>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}`,
    authToken,
    { method: 'DELETE' },
  );
}

export function updateDriverApi(
  authToken: string,
  driverId: string,
  payload: {
    name: string;
    /** Ausente = manter o CPF gravado (as listas so devolvem o CPF mascarado). */
    cpf?: string;
    cnhNumber: string;
    cnhCategory: string;
    cnhExpiresAt: string;
    phoneWhatsapp?: string;
    status?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE';
  },
) {
  return authedJson<{ id: string }>(`/api/v1/drivers/${encodeURIComponent(driverId)}`, authToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteDriverApi(authToken: string, driverId: string) {
  return authedJson<{ deleted: boolean }>(
    `/api/v1/drivers/${encodeURIComponent(driverId)}`,
    authToken,
    { method: 'DELETE' },
  );
}

export function updateFineApi(
  authToken: string,
  fineId: string,
  payload: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string;
    infractionCode?: string;
    description: string;
    originalAmountCents: number;
    infractionDateIso?: string;
    notificationDate?: string | null;
    sneDeadlineIso?: string | null;
    driverIdDeadlineIso?: string | null;
    sneEligible?: boolean | null;
    admiteIndicacao?: boolean | null;
    driverId?: string | null;
    status?: string;
  },
) {
  return authedJson<{ id: string }>(`/api/v1/fines/${encodeURIComponent(fineId)}`, authToken, {
    method: 'PUT',
    // contrato novo (A5): chaves sempre presentes; os demais campos ausentes = o servidor preserva o gravado
    body: JSON.stringify({
      ...payload,
      admiteIndicacao: payload.admiteIndicacao ?? null,
      notificationDate: payload.notificationDate ?? null,
    }),
  });
}

/** B3: cancelar auto (multa com indicacao ou economia registrada nao e excluida); motivo obrigatorio. */
export function cancelFineApi(authToken: string, fineId: string, reason: string) {
  return authedJson<{ id: string; status: string; reason: string }>(
    `/api/v1/fines/${encodeURIComponent(fineId)}/cancel`,
    authToken,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );
}

export function deleteFineApi(authToken: string, fineId: string) {
  return authedJson<{ deleted: boolean }>(
    `/api/v1/fines/${encodeURIComponent(fineId)}`,
    authToken,
    { method: 'DELETE' },
  );
}

export function fetchUsersApi(authToken: string) {
  return authedJson<{ items: CompanyUserApiItem[] }>('/api/v1/users', authToken);
}

export function createUserApi(
  authToken: string,
  payload: {
    nome: string;
    sobrenome: string;
    email?: string | null;
    senha: string;
    role: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
    deveTrocarSenha: boolean;
  },
) {
  return authedJson<{ id: string }>('/api/v1/users', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateUserApi(
  authToken: string,
  userId: string,
  payload: {
    nome: string;
    sobrenome: string;
    email?: string | null;
    role: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
    deveTrocarSenha: boolean;
    ativo: boolean;
    senha?: string;
  },
) {
  return authedJson<{ id: string }>(`/api/v1/users/${encodeURIComponent(userId)}`, authToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteUserApi(authToken: string, userId: string) {
  return authedJson<{ deleted: boolean }>(
    `/api/v1/users/${encodeURIComponent(userId)}`,
    authToken,
    { method: 'DELETE' },
  );
}

export function changePasswordApi(authToken: string, newPassword: string) {
  return authedJson<{ updated: boolean }>('/api/v1/auth/change-password', authToken, {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
  });
}

export interface WhatsappStatusResponse {
  instance: string;
  provider: string;
  configured: boolean;
  state: string | null;
  status: 'desconectado' | 'pareando' | 'conectado' | 'erro';
  numeroVinculado: string | null;
  ultimaConexaoAt: string | null;
}

export function fetchWhatsappStatusApi(authToken: string) {
  return authedJson<WhatsappStatusResponse>('/api/v1/whatsapp/status', authToken);
}

export function connectWhatsappQrApi(authToken: string) {
  return authedJson<{
    success: boolean;
    status: 'CONNECTED' | 'QR_CODE' | 'BUSY';
    qrcode?: string | null;
    message?: string;
    instance: string;
  }>('/api/v1/whatsapp/connect', authToken, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function disconnectWhatsappApi(authToken: string) {
  return authedJson<{ success: boolean; status: string; instance: string }>(
    '/api/v1/whatsapp/disconnect',
    authToken,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function sendWhatsappTestApi(
  authToken: string,
  payload: { number: string; text: string },
) {
  return authedJson<{ success: boolean; instance: string; phoneLast4: string }>(
    '/api/v1/whatsapp/send-test',
    authToken,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export interface CertificateA1Item {
  id: string;
  legalEntityId: string;
  thumbprintSha256: string;
  subjectCnpj: string;
  validFromIso: string;
  validToIso: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  createdAtIso: string;
  compliance: {
    status: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';
    daysRemaining: number;
    alertTier: 'NONE' | '60D' | '30D' | '15D' | '7D' | '1D' | 'EXPIRED';
    operationAllowed: boolean;
  };
}

export interface SerproReadinessStep {
  id: string;
  label: string;
  detail: string;
  ok: boolean;
}

export interface SerproReadinessResponse {
  readyForHomologation: boolean;
  mode: 'SIMULATED_HOMOLOG' | 'SERPRO_CONNECTED';
  activeCertificate: CertificateA1Item | null;
  clockHealth: {
    offsetMs: number;
    status: string;
    checkedAtIso?: string;
  };
  credentials: {
    serproClientConfigured: boolean;
    serproWebhookSecretConfigured: boolean;
  };
  inboxCount: number;
  lastWebhookAtIso: string | null;
  steps: SerproReadinessStep[];
}

export function fetchCertificatesApi(authToken: string) {
  return authedJson<{ items: CertificateA1Item[] }>('/api/v1/certificates', authToken);
}

export function uploadCertificateApi(
  authToken: string,
  payload: { pfxBase64: string; passphrase: string; fileName?: string },
) {
  return authedJson<CertificateA1Item>('/api/v1/certificates', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeCertificateApi(authToken: string, certId: string) {
  return authedJson<{ id: string; status: 'REVOKED' }>(
    `/api/v1/certificates/${encodeURIComponent(certId)}/revoke`,
    authToken,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function fetchSerproReadinessApi(authToken: string) {
  return authedJson<SerproReadinessResponse>('/api/v1/serpro/readiness', authToken);
}

export function simulateSerproWebhookApi(
  authToken: string,
  payload?: { plate?: string; aitNumber?: string },
) {
  return authedJson<{
    accepted: true;
    durationMs: number;
    withinSla1s: boolean;
    eventId: string;
    fineId: string;
    aitNumber: string;
    plate: string;
  }>('/api/v1/serpro/simulate-webhook', authToken, {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export interface UfCapabilityItem {
  uf: string;
  stateName: string;
  renaveUsedStatus: 'ACTIVE' | 'HOMOLOGATION' | 'NOT_ADHERED';
  atpvDigitalSupported: boolean;
  dispensesPhysicalEntryInspection: boolean;
}

export interface DemobilizationCaseItem {
  id: string;
  vehicleId: string;
  plate: string;
  vehicleUf: string;
  sellerCnpj: string;
  sellerPrimaryCnae: string;
  buyerName: string | null;
  buyerDocument: string | null;
  saleValueCents: number;
  recommendedTrack: 'RENAVE_PARTNER' | 'ATPV_E_DIGITAL';
  routingReason: string;
  dispensesPhysicalInspection: boolean;
  saleNotificationDeadlineDays: number;
  status: 'READY_FOR_DISPATCH' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  createdAtIso: string;
  updatedAtIso: string;
}

export interface DemobilizationSimulateResponse {
  track: 'RENAVE_PARTNER' | 'ATPV_E_DIGITAL';
  reason: string;
  dispensesPhysicalEntryInspection: boolean;
  ufCapability: UfCapabilityItem;
  saleNotificationDeadlineDays: number;
}

export function fetchDemobilizationCasesApi(authToken: string) {
  return authedJson<{
    items: DemobilizationCaseItem[];
    ufCapabilities: Record<string, UfCapabilityItem>;
  }>('/api/v1/demobilization/cases', authToken);
}

export function simulateDemobilizationApi(
  authToken: string,
  payload: {
    vehicleUf: string;
    sellerPrimaryCnae: string;
    sellerSecondaryCnaes?: string[];
    isIteBodybuilder?: boolean;
    hasActiveFinancingGravame?: boolean;
    isCertificateExpired?: boolean;
  },
) {
  return authedJson<DemobilizationSimulateResponse>(
    '/api/v1/demobilization/simulate',
    authToken,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function createDemobilizationCaseApi(
  authToken: string,
  payload: {
    vehicleId: string;
    sellerPrimaryCnae?: string;
    buyerName?: string;
    buyerDocument?: string;
    saleValueCents?: number;
  },
) {
  return authedJson<DemobilizationCaseItem>('/api/v1/demobilization/cases', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateDemobilizationStatusApi(
  authToken: string,
  caseId: string,
  status: DemobilizationCaseItem['status'],
) {
  return authedJson<{ id: string; status: string; vehicleId: string }>(
    `/api/v1/demobilization/cases/${encodeURIComponent(caseId)}/status`,
    authToken,
    { method: 'PATCH', body: JSON.stringify({ status }) },
  );
}

export interface AuditEventItem {
  id: number;
  actor_user_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  payload_json: unknown;
  occurred_at_ntp: string;
  prev_hash: string;
  event_hash: string;
}

export interface AuditTrailResponse {
  valid: boolean;
  totalEvents: number;
  latestHash: string | null;
  brokenEventId: number | null;
  items: AuditEventItem[];
}

export function fetchAuditTrailApi(authToken: string) {
  return authedJson<AuditTrailResponse>('/api/v1/audit/events', authToken);
}

export interface PublicNominationPreview {
  termId: string;
  companyName: string;
  driverFirstName: string;
  plate: string;
  aitNumber: string;
  issuingAgency: string;
  description: string;
  infractionDateIso: string;
  driverIdDeadlineIso: string | null;
  originalAmountCents: number;
  sneDiscountedAmountCents: number;
  decision: 'PENDING' | 'ACCEPTED' | 'CONTESTED';
  expired: boolean;
  /** Por que o link nao aceita mais resposta (so enquanto PENDING); ausente/null = pode responder. */
  unavailableReason?: 'PRAZO_LEGAL_ENCERRADO' | 'NAO_ADMITE_INDICACAO' | 'LINK_SUBSTITUIDO' | 'LINK_EXPIRADO' | 'MULTA_ENCERRADA' | null;
  /** Texto pronto para o motorista, sem jargao. */
  unavailableMessage?: string | null;
  termHashSha256: string | null;
  signedAtIso: string | null;
  contestReason: string | null;
}

export interface PublicNominationDecisionResponse {
  decision: 'ACCEPTED' | 'CONTESTED';
  protocolNumber?: string;
  termHashSha256?: string;
  contestReason?: string;
  signedAtIso: string;
}

export async function fetchPublicNominationApi(token: string): Promise<PublicNominationPreview> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/public/m/${encodeURIComponent(token)}`);
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Link indisponível (${res.status}).`);
  }
  return (await res.json()) as PublicNominationPreview;
}

export async function decidePublicNominationApi(
  token: string,
  payload: {
    decision: 'ACCEPTED' | 'CONTESTED';
    cpfLast4?: string;
    contestReason?: string;
  },
): Promise<PublicNominationDecisionResponse> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/public/m/${encodeURIComponent(token)}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Não foi possível registrar sua resposta (${res.status}).`);
  }
  return (await res.json()) as PublicNominationDecisionResponse;
}

export interface VehicleDriverAssignmentItem {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  driverId: string;
  driverName: string;
  startedAtIso: string;
  endedAtIso: string | null;
  source: 'LOCAL' | 'TYRESCONTROL' | 'MEUDFE';
  active: boolean;
}

export interface VehicleDocumentMeta {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  docType: 'CRLV_E' | 'APOLICE_SEGURO' | 'LAUDO_VISTORIA' | 'OUTRO';
  exerciseYear: number | null;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  expiresAtIso: string | null;
  uploadedBy: string;
  createdAtIso: string;
}

export function fetchAssignmentsApi(authToken: string) {
  return authedJson<{ items: VehicleDriverAssignmentItem[] }>('/api/v1/assignments', authToken);
}

export function createAssignmentApi(
  authToken: string,
  payload: {
    vehicleId: string;
    driverId: string;
    startedAtIso?: string;
    source?: 'LOCAL' | 'TYRESCONTROL' | 'MEUDFE';
  },
) {
  return authedJson<{ id: string }>('/api/v1/assignments', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function closeAssignmentApi(authToken: string, assignmentId: string) {
  return authedJson<{ id: string; endedAtIso: string }>(
    `/api/v1/assignments/${encodeURIComponent(assignmentId)}/close`,
    authToken,
    { method: 'POST', body: JSON.stringify({}) },
  );
}

export function settleFineApi(
  authToken: string,
  fineId: string,
  payload: {
    mode: 'PAID_SNE' | 'PAID_FULL';
    paidAmountCents?: number;
    receiptRef?: string;
  },
) {
  return authedJson<{
    fineId: string;
    status: 'PAID_SNE' | 'PAID_FULL';
    paidAmountCents: number;
    paidAtIso: string;
    sneSavingsReferenceCents: number;
    auditedRescuedCents: number;
  }>(`/api/v1/fines/${encodeURIComponent(fineId)}/settle`, authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchDocumentsApi(authToken: string, vehicleId?: string) {
  const qs = vehicleId ? `?vehicleId=${encodeURIComponent(vehicleId)}` : '';
  return authedJson<{ items: VehicleDocumentMeta[] }>(`/api/v1/documents${qs}`, authToken);
}

export function uploadDocumentApi(
  authToken: string,
  payload: {
    vehicleId: string;
    docType: 'CRLV_E' | 'APOLICE_SEGURO' | 'LAUDO_VISTORIA' | 'OUTRO';
    exerciseYear?: number | null;
    fileName: string;
    mimeType: string;
    contentBase64: string;
    expiresAtIso?: string | null;
  },
) {
  return authedJson<{ id: string; fileName: string; fileSizeBytes: number }>(
    '/api/v1/documents',
    authToken,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function downloadDocumentApi(authToken: string, docId: string) {
  return authedJson<{ id: string; fileName: string; mimeType: string; contentBase64: string }>(
    `/api/v1/documents/${encodeURIComponent(docId)}/download`,
    authToken,
  );
}

export function deleteDocumentApi(authToken: string, docId: string) {
  return authedJson<{ deleted: boolean; id: string }>(
    `/api/v1/documents/${encodeURIComponent(docId)}`,
    authToken,
    { method: 'DELETE' },
  );
}

export interface FuelLogItem {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  driverId: string | null;
  driverName: string | null;
  fueledAtIso: string;
  odometerKm: number;
  fuelType: 'DIESEL_S10' | 'DIESEL_S500' | 'GASOLINA' | 'ETANOL' | 'GNV' | 'ELETRICO' | 'ARLA32';
  liters: number;
  totalCostCents: number;
  pricePerLiterCents: number;
  stationName: string | null;
  notes: string | null;
}

export interface MaintenanceOrderItem {
  id: string;
  vehicleId: string;
  plate: string;
  modelName: string;
  orderType: 'PREVENTIVA' | 'CORRETIVA' | 'PNEUS' | 'SINISTRO' | 'DOCUMENTACAO';
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  description: string;
  providerName: string | null;
  odometerKm: number;
  nextDueKm: number | null;
  nextDueDateIso: string | null;
  costCents: number;
  openedAtIso: string;
  completedAtIso: string | null;
}

export interface TcoVehicleMetric {
  vehicleId: string;
  plate: string;
  modelName: string;
  status: string;
  minKm: number | null;
  maxKm: number | null;
  kmDriven: number;
  litersTotal: number;
  fuelCents: number;
  maintenanceCents: number;
  finesCents: number;
  totalTcoCents: number;
  avgKmPerLiter: number | null;
  costPerKmCents: number | null;
  corretivaCount: number;
  sellTriggerAlert: boolean;
}

export interface TcoOverviewResponse {
  summary: {
    totalFuelCents: number;
    totalMaintenanceCents: number;
    totalFinesCents: number;
    totalTcoCents: number;
    totalLiters: number;
    avgPricePerLiterCents: number;
    fleetAvgKmPerLiter: number | null;
    openMaintenanceCount: number;
    sellTriggerCount: number;
  };
  byVehicle: TcoVehicleMetric[];
  fuelLogs: FuelLogItem[];
  maintenanceOrders: MaintenanceOrderItem[];
}

export function fetchTcoOverviewApi(authToken: string) {
  return authedJson<TcoOverviewResponse>('/api/v1/tco/overview', authToken);
}

export function createFuelLogApi(
  authToken: string,
  payload: {
    vehicleId: string;
    driverId?: string | null;
    odometerKm: number;
    fuelType: FuelLogItem['fuelType'];
    liters: number;
    totalCostCents: number;
    stationName?: string;
  },
) {
  return authedJson<{ id: string }>('/api/v1/tco/fuel-logs', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteFuelLogApi(authToken: string, fuelLogId: string) {
  return authedJson<{ deleted: boolean; id: string }>(
    `/api/v1/tco/fuel-logs/${encodeURIComponent(fuelLogId)}`,
    authToken,
    { method: 'DELETE' },
  );
}

export function createMaintenanceOrderApi(
  authToken: string,
  payload: {
    vehicleId: string;
    orderType: MaintenanceOrderItem['orderType'];
    description: string;
    providerName?: string;
    odometerKm?: number;
    nextDueKm?: number | null;
    costCents?: number;
  },
) {
  return authedJson<{ id: string }>('/api/v1/tco/maintenance', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMaintenanceStatusApi(
  authToken: string,
  orderId: string,
  payload: { status: MaintenanceOrderItem['status']; costCents?: number },
) {
  return authedJson<{ id: string; status: string }>(
    `/api/v1/tco/maintenance/${encodeURIComponent(orderId)}/status`,
    authToken,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
}

export interface AlertRulesConfig {
  enabled: boolean;
  managerWhatsapp: string | null;
  notifyDriversWhatsapp: boolean;
  alertDaysTiers: number[];
  nicUrgentHours: number;
  checkIntervalMinutes: number;
  lastSweepAtIso: string | null;
}

export interface AlertDispatchItem {
  id: string;
  dedupKey: string;
  category: 'CNH' | 'CRLV_E' | 'ECNPJ_A1' | 'NIC_72H' | 'SNE_7D' | 'MAINT_DUE';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  entityId: string;
  recipientRole: 'MANAGER' | 'DRIVER';
  recipientPhone: string | null;
  channel: 'WHATSAPP_EVOLUTION' | 'IN_APP_QUEUE';
  status: 'SENT' | 'QUEUED' | 'FAILED' | 'ACKNOWLEDGED';
  messageText: string;
  errorDetail: string | null;
  createdAtIso: string;
}

export interface AlertOverviewResponse {
  config: AlertRulesConfig;
  summary: {
    total: number;
    sent: number;
    queued: number;
    critical: number;
    acknowledged: number;
  };
  dispatches: AlertDispatchItem[];
}

export interface AlertSweepResult {
  dryRun: boolean;
  detectedCount: number;
  newDispatchesCount: number;
  sentWhatsappCount: number;
  queuedCount: number;
  candidates: Array<{
    dedupKey: string;
    category: string;
    severity: string;
    messageText: string;
  }>;
}

export function fetchAlertsOverviewApi(authToken: string) {
  return authedJson<AlertOverviewResponse>('/api/v1/alerts/overview', authToken);
}

export function updateAlertConfigApi(authToken: string, payload: Partial<AlertRulesConfig>) {
  return authedJson<AlertRulesConfig>('/api/v1/alerts/config', authToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function runAlertSweepApi(authToken: string, dryRun: boolean) {
  return authedJson<AlertSweepResult>('/api/v1/alerts/sweep', authToken, {
    method: 'POST',
    body: JSON.stringify({ dryRun }),
  });
}

export function ackAlertApi(authToken: string, alertId: string) {
  return authedJson<{ id: string; status: 'ACKNOWLEDGED' }>(
    `/api/v1/alerts/${encodeURIComponent(alertId)}/ack`,
    authToken,
    { method: 'POST', body: JSON.stringify({}) },
  );
}


// ============================================================================
// Modulo Garagens & Concessionarias RENAVE (Bloco 1 — Res. CONTRAN 1.026/2026)
// ============================================================================
export interface RenaveDealerPersonApi {
  id: string;
  personType: 'PF' | 'PJ';
  document: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  uf: string | null;
  roleTags: string[];
  createdAt: string;
}

export interface RenaveStockVehicleApi {
  id: string;
  vinChassi: string;
  plate: string;
  renavam: string;
  brand: string;
  model: string;
  version: string | null;
  yearFab: number;
  yearModel: number;
  color: string;
  odometerKm: number;
  crvNumber: string | null;
  crvType: 'DIGITAL' | 'PAPEL';
  /** O codigo de seguranca do CRV nunca volta do servidor (D-69): so se ja foi informado. */
  crvSecurityCodeInformed: boolean;
  uf: string;
  stockState: string;
  renaveAnnotation: string | null;
  aptitudeStatus: 'NAO_CONSULTADA' | 'APTO' | 'BLOQUEADO_DEBITO' | 'BLOQUEADO_RESTRICAO';
  aptitudeNotes: string | null;
  aptitudeCheckedAt: string | null;
  entryTitle: string | null;
  sellerPersonId: string | null;
  buyerPersonId: string | null;
  purchaseValueCents: number;
  prepCostCents: number;
  saleValueCents: number | null;
  /** Preço anunciado (referência na venda); nulo = não definido. */
  listedPriceCents: number | null;
  nfeEntryNumber: string | null;
  nfeEntryKey: string | null;
  nfeExitNumber: string | null;
  nfeExitKey: string | null;
  hasActiveGravame: boolean;
  hasOpenDebts: boolean;
  renaveStockCode: string | null;
  renaveEntryProtocol: string | null;
  renaveExitProtocol: string | null;
  newCrvIssuedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RenaveOperationApi {
  id: string;
  stockVehicleId: string;
  idempotencyKey: string;
  operationType: string;
  legalTitle: string | null;
  providerId: string;
  status: string;
  operationValueCents: number;
  nfeNumber: string | null;
  nfeKey: string | null;
  protocolId: string | null;
  httpStatus: number | null;
  errorMessageUser: string | null;
  operatorUserId: string;
  attempts: number;
  occurredAt: string;
}

export interface RenaveUfFeeConfigApi {
  uf: string;
  serproOpFeeCents: number | null;
  integratorFeeCents: number | null;
  detranTransferFeeCents: number | null;
  requiresLocalInspection: boolean;
  localNotes: string | null;
  sourceReference: string | null;
  verifiedAt: string | null;
}

export interface RenaveDealerOverviewApi {
  /** Nulo quando a loja ainda nao configurou a UF. */
  pilotUf: string | null;
  kpis: {
    emAvaliacao: number;
    emEstoque: number;
    estoqueVinculado: number;
    vendidosAguardandoCrv: number;
    baixadosCrvEmitido: number;
    operacoesPendentesOuCritica: number;
    divergenciasConciliacao: number;
    valorEstoqueCents: number;
    margemRealizadaCents: number;
  };
  onboardingChecklist: Array<{
    id: string;
    label: string;
    ok: boolean;
    detail: string;
  }>;
  vehicles: RenaveStockVehicleApi[];
  operations: RenaveOperationApi[];
  divergences: Array<{
    stockVehicleId: string;
    plate: string;
    vinChassi: string;
    severity: 'CRITICAL' | 'WARNING';
    code: string;
    message: string;
  }>;
  ufFeeConfig: RenaveUfFeeConfigApi | null;
}

/** Linha do Livro (art. 330) da rota paginada `/book`. */
export interface RenaveBookEntryApi {
  id: string;
  occurredAt: string;
  operationType: string;
  legalTitle: string | null;
  status: string;
  protocolId: string | null;
  providerId: string;
  vinChassi: string;
  plate: string;
  model: string;
  nfeNumber: string | null;
  nfeKey: string | null;
  valueCents: number;
  operatorUserId: string;
  /** H3: "cancelada por ... em ..." / "cancela a operacao ..."; nulo = sem cancelamento. */
  situation: string | null;
}

/**
 * D-86 (H2): toda gravacao da garagem leva o marcador do contrato no corpo. Sem ele, ou sem o cabecalho de versao, o servidor
 * recusa com 409 APP_DESATUALIZADO (aba antiga). Sobe a cada bloco que muda o contrato (3 = bloco B, H3).
 */
export const GARAGE_CONTRACT_VERSION = 3;

function withGarageContract(init?: RequestInit): RequestInit | undefined {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return init;
  let parsed: Record<string, unknown> = {};
  if (typeof init?.body === 'string' && init.body.trim() !== '') {
    try {
      const raw: unknown = JSON.parse(init.body);
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) parsed = raw as Record<string, unknown>;
    } catch {
      return init;
    }
  }
  return { ...init, body: JSON.stringify({ ...parsed, contratoGaragem: GARAGE_CONTRACT_VERSION }) };
}

const GARAGE_CHANGED_EVENT = 'frotas:garage-changed';

/** As abas da garagem ficam montadas: depois de uma gravacao cada uma recarrega o que mostra. */
export function onGarageChanged(listener: () => void): () => void {
  window.addEventListener(GARAGE_CHANGED_EVENT, listener);
  return () => window.removeEventListener(GARAGE_CHANGED_EVENT, listener);
}

async function renaveDealerRequest<T>(
  authToken: string,
  path: string,
  rawInit?: RequestInit,
): Promise<T> {
  const init = withGarageContract(rawInit);
  const res = await apiFetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Erro na operação RENAVE (${res.status})`);
  }
  // consulta por documento usa POST, mas nao grava
  if (init?.method && init.method !== 'GET' && !path.endsWith('/lookup') && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GARAGE_CHANGED_EVENT));
  }
  return data;
}

export function fetchRenaveDealerOverviewApi(authToken: string) {
  return renaveDealerRequest<RenaveDealerOverviewApi>(authToken, '/api/v1/renave-dealer/overview');
}

/** Lista de pessoas: o CPF de pessoa fisica vem mascarado para todos os papeis (D-70r). */
export function fetchRenaveDealerPeopleApi(authToken: string) {
  return renaveDealerRequest<RenaveDealerPersonApi[]>(authToken, '/api/v1/renave-dealer/people');
}

/** Ficha da pessoa: CPF inteiro so para gerente e dono; o balcao recebe mascarado. */
export function fetchRenaveDealerPersonApi(authToken: string, personId: string) {
  return renaveDealerRequest<RenaveDealerPersonApi>(authToken, `/api/v1/renave-dealer/people/${encodeURIComponent(personId)}`);
}

/** Procura pelo numero inteiro (no corpo, nunca na URL). Volta so id, nome, tipo e documento mascarado. */
export function lookupRenaveDealerPersonApi(authToken: string, documento: string) {
  return renaveDealerRequest<{ encontrada: boolean; pessoa?: Pick<RenaveDealerPersonApi, 'id' | 'fullName' | 'personType' | 'document'> }>(authToken, '/api/v1/renave-dealer/people/lookup', {
    method: 'POST',
    body: JSON.stringify({ documento }),
  });
}

/** Exportacao de pessoas pelo servidor (so o dono): devolve o CSV pronto, com o documento mascarado. */
export async function downloadRenaveDealerPeopleCsvApi(authToken: string): Promise<Blob> {
  const res = await apiFetch(`${API_BASE_URL}/api/v1/renave-dealer/people/export`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Erro ao exportar pessoas (${res.status})`);
  }
  return res.blob();
}

// ---------------------------------------------------------------------------
// Painel da garagem (G4/G5): o servidor calcula; o front so formata. Dinheiro em CENTAVOS.

export interface PanelBlockBase {
  fonte: string;
  formula: string;
  periodo: { tipo: 'POSICAO_ATUAL' | 'PERIODO'; em?: string; from?: string; to?: string; dias?: number; fimExclusivo?: boolean };
  semDado: number;
}
export type PanelNeedsConfig = { precisaConfigurar: true; configurar: string[]; valor: null };
export type PanelMilestone = 'ENTRADA_ESTOQUE' | 'PRONTO_PARA_VENDA';

export interface PanelPendingOpApi {
  id?: string;
  stockVehicleId: string;
  placa: string | null;
  operationType?: string;
  status?: string;
  occurredAt?: string;
  errorMessageUser?: string | null;
  [k: string]: unknown;
}

export interface RenaveDealerPanelApi {
  geradoEm: string;
  periodo: PanelBlockBase['periodo'];
  parametros: { configurado: boolean; marcoEntrada: PanelMilestone | null; limitesAgingDias: number[] | null; capitalParadoLimitDays: number | null };
  capitalPatio: PanelBlockBase & {
    totalCents: number | null;
    livreCents: number | null;
    retidoCents: number | null;
    veiculos: number;
    semDadoRetencao: number;
  };
  idadeEstoque: PanelBlockBase &
    (
      | PanelNeedsConfig
      | {
          precisaConfigurar: false;
          faixas: Array<{ label: string; minDays: number; maxDays: number | null; count: number; capitalCents: number | null }> | null;
          foraDasFaixas: number;
        }
    );
  capitalParado: PanelBlockBase &
    (
      | PanelNeedsConfig
      | { precisaConfigurar: false; limiteDias: number; capitalCents: number | null; veiculos: number }
    );
  vendasMargem: PanelBlockBase & {
    unidades: number | null;
    margemTotalCents: number | null;
    margemMediaCents: number | null;
    margemMedianaCents: number | null;
    unidadesNegativas: number;
    piores: Array<{ id: string; placa: string | null; margemCents: number }>;
  };
  serieMensal: PanelBlockBase & {
    meses: Array<{
      mes: string;
      unidades: number;
      unidadesComDado: number;
      valorVendaCents: number | null;
      margemBrutaCents: number | null;
    }>;
  };
  giro: PanelBlockBase &
    (
      | PanelNeedsConfig
      | {
          precisaConfigurar: false;
          giro: number | null;
          estoqueMedio: number | null;
          vendidosNoPeriodo: number | null;
          diasMedios: number | null;
        }
    );
  descontoAnuncio: PanelBlockBase & {
    unidades: number | null;
    descontoTotalCents: number | null;
    descontoMedianoCents: number | null;
  };
  vendidosSemTransferencia: PanelBlockBase & {
    veiculos: number | null;
    maiorDias: number | null;
    itens: Array<{ id: string; placa: string | null; dias: number }>;
  };
  composicaoPatio: PanelBlockBase & {
    porMarca: Array<{ marca: string; quantidade: number; custoCents: number }> | null;
    totalCustoCents: number | null;
  };
  filaAcao: PanelBlockBase & {
    operacoes: { total: number; itens: PanelPendingOpApi[] };
    divergencias: {
      total: number;
      itens: Array<{ stockVehicleId: string; placa: string; severidade: string; codigo: string; mensagem: string }>;
    };
    aptidaoPendente: { total: number; itens: Array<{ stockVehicleId: string; placa: string | null }> };
    transferenciasEmAberto: {
      total: number;
      itens: Array<{ stockVehicleId: string; placa: string | null; dias: number | null }>;
    };
  };
  prontidao: PanelBlockBase & { resumo: { readyCount?: number; totalCount?: number; items?: ReadinessItemApi[] } | null };
}

export interface RenaveDealerPanelSettingsApi {
  stockEntryMilestone: PanelMilestone | null;
  agingBandLimitsDays: number[] | null;
  capitalParadoLimitDays: number | null;
  updatedByUserId: string | null;
  updatedAt: string | null;
}

export interface RenaveDealerPanelVehicleApi {
  id: string;
  plate: string;
  brand: string;
  model: string;
  version: string | null;
  yearFab: number;
  yearModel: number;
  stockState: string;
  aptitudeStatus: string;
  purchaseValueCents: number;
  prepCostCents: number;
  saleValueCents: number | null;
  listedPriceCents: number | null;
  stockEntryAt: string | null;
  stockEntryAtSource: string | null;
  readyForSaleAt: string | null;
  readyForSaleAtSource: string | null;
  soldAt: string | null;
  soldAtSource: string | null;
  updatedAt: string | null;
  /** Calculados pelo servidor (compra + preparo e dias no patio); null = sem dado. O front nao calcula. */
  custoTotalCents: number | null;
  diasNoPatio: number | null;
}

export interface RenaveDealerPanelVehiclesPageApi {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  /** Contagem por estado de TODA a empresa (independe de page/q/state): alimenta os chips de filtro. */
  contagemPorEstado: Record<string, number>;
  items: RenaveDealerPanelVehicleApi[];
}

export function fetchRenaveDealerPanelApi(authToken: string, period: { from: string; to: string }) {
  const qs = new URLSearchParams({ from: period.from, to: period.to });
  return renaveDealerRequest<RenaveDealerPanelApi>(authToken, `/api/v1/renave-dealer/panel?${qs.toString()}`);
}

export function fetchRenaveDealerPanelVehiclesApi(
  authToken: string,
  params: { page: number; pageSize: number; state?: string; q?: string },
) {
  const qs = new URLSearchParams({ page: String(params.page), pageSize: String(params.pageSize) });
  if (params.state) qs.set('state', params.state);
  if (params.q) qs.set('q', params.q);
  return renaveDealerRequest<RenaveDealerPanelVehiclesPageApi>(
    authToken,
    `/api/v1/renave-dealer/panel/vehicles?${qs.toString()}`,
  );
}

export function fetchRenaveDealerPanelSettingsApi(authToken: string) {
  return renaveDealerRequest<RenaveDealerPanelSettingsApi>(authToken, '/api/v1/renave-dealer/panel-settings');
}

export function saveRenaveDealerPanelSettingsApi(
  authToken: string,
  payload: { stockEntryMilestone?: PanelMilestone; agingBandLimitsDays?: number[]; capitalParadoLimitDays?: number | null },
) {
  return renaveDealerRequest<RenaveDealerPanelSettingsApi>(authToken, '/api/v1/renave-dealer/panel-settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function upsertRenaveDealerPersonApi(
  authToken: string,
  payload: {
    personType: 'PF' | 'PJ';
    document: string;
    fullName: string;
    phone?: string | null;
    email?: string | null;
    city?: string | null;
    uf?: string | null;
    roleTags?: string[];
  },
) {
  return renaveDealerRequest<RenaveDealerPersonApi & { avisos?: string[] }>(authToken, '/api/v1/renave-dealer/people', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Alterar a ficha (H3, D-71r): so os campos enviados; apagar e `remover`; trocar CPF/CNPJ pede motivo. */
export function updateRenaveDealerPersonApi(
  authToken: string,
  personId: string,
  patch: {
    personType?: 'PF' | 'PJ';
    document?: string;
    fullName?: string;
    phone?: string;
    email?: string;
    city?: string;
    uf?: string;
    remover?: string[];
    reason?: string;
  },
) {
  return renaveDealerRequest<RenaveDealerPersonApi & { avisos?: string[] }>(
    authToken,
    `/api/v1/renave-dealer/people/${encodeURIComponent(personId)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  );
}

export function createRenaveStockVehicleApi(
  authToken: string,
  payload: {
    vinChassi: string;
    plate: string;
    renavam: string;
    brand: string;
    model: string;
    version?: string | null;
    yearFab: number;
    yearModel: number;
    color?: string;
    odometerKm?: number;
    crvNumber?: string | null;
    crvType?: 'DIGITAL' | 'PAPEL';
    crvSecurityCode?: string | null;
    uf?: string;
  },
) {
  return renaveDealerRequest<RenaveStockVehicleApi>(authToken, '/api/v1/renave-dealer/vehicles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function runRenaveAptitudeApi(
  authToken: string,
  vehicleId: string,
  payload: { hasOpenDebts?: boolean; hasActiveGravame?: boolean; notes?: string; aptitudeSource: string },
) {
  return renaveDealerRequest<{ vehicle: RenaveStockVehicleApi; operation: RenaveOperationApi }>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/aptitude`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function submitRenaveEntryApi(
  authToken: string,
  vehicleId: string,
  payload: {
    entryMode: 'USADO_TERCEIRO' | 'VEICULO_PROPRIO';
    sellerPersonId?: string | null;
    /** Obrigatorio e maior que zero (D-82): arts. 15, V e 16, IV. */
    purchaseValueCents: number;
    prepCostCents?: number;
    nfeEntryNumber?: string | null;
    nfeEntryKey?: string | null;
    idempotencyKey?: string;
  },
) {
  return renaveDealerRequest<{ vehicle: RenaveStockVehicleApi; operation: RenaveOperationApi }>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/entry`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function submitRenaveSaleExitApi(
  authToken: string,
  vehicleId: string,
  payload: {
    buyerPersonId: string;
    saleValueCents: number;
    nfeExitNumber: string;
    nfeExitKey: string;
    crvNumber?: string | null;
    crvSecurityCode?: string | null;
    idempotencyKey?: string;
    /** Venda abaixo do custo (ou com custo desconhecido): so gerente ou dono, com motivo de 10 a 500 caracteres, sem documento. */
    belowCostReason?: string;
  },
) {
  return renaveDealerRequest<{ vehicle: RenaveStockVehicleApi; operation: RenaveOperationApi }>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/sale-exit`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function confirmRenaveNewCrvApi(
  authToken: string,
  vehicleId: string,
  payload: { newCrvIssuedAt: string; evidenceNote: string },
) {
  return renaveDealerRequest<RenaveStockVehicleApi>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/confirm-crv`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export function flagRenaveLinkedStockApi(authToken: string, vehicleId: string, reason: string, kind: string) {
  return renaveDealerRequest<RenaveStockVehicleApi>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/flag-linked`,
    { method: 'POST', body: JSON.stringify({ reason, kind }) },
  );
}

export function regularizeRenaveLinkedStockApi(
  authToken: string,
  vehicleId: string,
  payload: { source: string; proofDate: string; proofDescription: string; hasOpenDebts: boolean; hasActiveGravame: boolean },
) {
  return renaveDealerRequest<RenaveStockVehicleApi & { aviso?: string }>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/regularize-linked`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

/** Editar cadastro (H3): vao so os campos que mudaram. */
export function updateRenaveVehicleApi(authToken: string, vehicleId: string, patch: Record<string, unknown>) {
  return renaveDealerRequest<RenaveStockVehicleApi>(authToken, `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function updateRenavePrepCostApi(authToken: string, vehicleId: string, payload: { prepCostCents: number; reason: string }) {
  return renaveDealerRequest<{ vehicle: RenaveStockVehicleApi; avisos?: string[] }>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/costs`,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
}

export type RenaveUndoAction = 'cancel-entry' | 'cancel-sale' | 'undo-crv';

/** Estorno, cancelamento ou desfazer (so o dono): grava um CANCELAMENTO; nada e apagado. */
export function cancelRenaveOperationApi(authToken: string, vehicleId: string, action: RenaveUndoAction, reason: string) {
  return renaveDealerRequest<{ vehicle: RenaveStockVehicleApi; operation: RenaveOperationApi; aviso: string }>(
    authToken,
    `/api/v1/renave-dealer/vehicles/${encodeURIComponent(vehicleId)}/${action}`,
    { method: 'POST', body: JSON.stringify({ reason }) },
  );
}

export function updateRenaveUfFeesApi(authToken: string, payload: RenaveUfFeeConfigApi) {
  return renaveDealerRequest<RenaveUfFeeConfigApi>(authToken, '/api/v1/renave-dealer/uf-fees', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchRenaveBookPageApi(authToken: string, page: number, pageSize: number) {
  return renaveDealerRequest<{
    legalBasis: string;
    generatedAtIso: string;
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    items: RenaveBookEntryApi[];
  }>(authToken, `/api/v1/renave-dealer/book?page=${page}&pageSize=${pageSize}`);
}

export function fetchRenaveElectronicBookApi(authToken: string) {
  return renaveDealerRequest<Record<string, unknown>>(
    authToken,
    '/api/v1/renave-dealer/electronic-book',
  );
}

// ---------------------------------------------------------------------------
// Fiscal (G7): documentos, matriz do contador e conciliacao. Rotas /api/v1/fiscal/.
// Nunca guarda nem registra o conteudo de XML: ele so passa pelo corpo da requisicao.
// ---------------------------------------------------------------------------
export class FiscalApiError extends Error {
  readonly status: number;
  readonly body: Record<string, unknown>;
  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message);
    this.name = 'FiscalApiError';
    this.status = status;
    this.body = body;
  }
}

export type FiscalDirectionApi = 'ENTRADA' | 'SAIDA';
export type FiscalRuleStatusApi = 'RASCUNHO' | 'APROVADA' | 'REVOGADA';

export interface FiscalDocumentApi {
  id: string;
  accessKey: string;
  model: string | null;
  direction: FiscalDirectionApi;
  operationType: string | null;
  status: string | null;
  origin: 'DIGITADA' | 'XML_IMPORTADO';
  issuerDocument: string | null;
  issuerName: string | null;
  recipientDocument: string | null;
  recipientName: string | null;
  series: number | null;
  number: number | null;
  issuedAt: string | null;
  totalValueCents: number | null;
  authorizationProtocol: string | null;
  linkedAssetId: string | null;
  linkedOperationId: string | null;
  assetKind: string | null;
  assetId: string | null;
  hasXml: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalFindingApi {
  codigo?: string;
  severidade?: string;
  mensagem?: string;
}

export interface FiscalPagedApi<T> {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  items: T[];
  degradado?: boolean;
  aviso?: string;
}

export interface FiscalDocumentCreatedApi {
  documento: FiscalDocumentApi;
  modelo?: unknown;
  alertas: FiscalFindingApi[];
  avisos: string[];
  dv?: unknown;
}

export interface FiscalImportFileResultApi {
  arquivo: string | null;
  sucesso: boolean;
  enriquecido?: boolean;
  documento?: FiscalDocumentApi | null;
  alertas?: FiscalFindingApi[];
  aviso?: string;
  erro?: { codigo: string; mensagem: string };
  leitura?: { modelo?: string; autorizada?: boolean; extracaoParcial?: boolean; avisos?: string[] };
  autenticidadeSefazConsultada?: boolean;
  mensagemAutenticidade?: string;
}

export interface FiscalImportResponseApi {
  resumo: { recebidos: number; importados: number; recusados: number };
  resultados: FiscalImportFileResultApi[];
  autenticidadeSefazConsultada: boolean;
  limites?: { maxArquivos: number; maxBytesPorArquivo: number; maxBytesCorpo: number };
}

export interface FiscalRuleApi {
  id: string;
  operationType: string;
  originUf: string;
  destinationUf: string;
  taxRegime: string;
  counterpartyType: string;
  cfop: string | null;
  icmsCst: string | null;
  icmsCsosn: string | null;
  notes: string | null;
  version: number;
  previousRuleId: string | null;
  validFrom: string | null;
  validTo: string | null;
  status: FiscalRuleStatusApi;
  accountantName: string | null;
  accountantRegistration: string | null;
  approvedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Campos digitados pelo contador: nenhum valor padrao vem do cliente. */
export interface FiscalRuleInputApi {
  operationType: string;
  originUf: string;
  destinationUf: string;
  taxRegime: string;
  counterpartyType: string;
  cfop: string | null;
  icmsCst: string | null;
  icmsCsosn: string | null;
  notes: string | null;
  validFrom: string | null;
  validTo: string | null;
}

export interface FiscalResolveResponseApi {
  semRegraAprovada: boolean;
  regra?: FiscalRuleApi;
  mensagem?: string;
  degradado?: boolean;
}

export interface FiscalReconciliationDivergenceApi {
  tipo: string;
  severidade: string;
  vias: string[];
  mensagem: string;
  valores?: Array<{ via: string; valor: string | number | null; unidade?: string }>;
}

export interface FiscalReconciliationApi {
  geradoEm: string;
  resumo: { total: number; conciliado: number; divergente: number; semDado: number };
  viasComparadas: Array<{ campo: string; vias: string[]; simulado: boolean; ocorrencias: number }>;
  viasSemDado: Array<{ via: string; campo: string | null; motivo: string; ocorrencias: number }>;
  alertas: Array<{ codigo?: string; severidade?: string; mensagem?: string }>;
  resultados: Array<{
    factId: string;
    status: string;
    assetLabel?: string | null;
    operationId?: string | null;
    assetId?: string | null;
    divergencias: FiscalReconciliationDivergenceApi[];
  }>;
  pagina?: { page: number; pageSize: number; totalOperacoes: number; truncado: boolean };
  truncado?: boolean;
  aviso: string | null;
}

async function fiscalRequest<T>(authToken: string, path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : `Erro na operacao fiscal (${res.status})`;
    throw new FiscalApiError(res.status, msg, data);
  }
  return data as T;
}

export function fetchFiscalDocumentsApi(
  authToken: string,
  filters: { model?: string; direction?: string; page?: number; pageSize?: number } = {},
) {
  const qs = new URLSearchParams();
  if (filters.model) qs.set('model', filters.model);
  if (filters.direction) qs.set('direction', filters.direction);
  qs.set('page', String(filters.page ?? 1));
  qs.set('pageSize', String(filters.pageSize ?? 25));
  return fiscalRequest<FiscalPagedApi<FiscalDocumentApi>>(authToken, `/api/v1/fiscal/documents?${qs.toString()}`);
}

export function createFiscalDocumentApi(
  authToken: string,
  payload: { accessKey: string; direction: FiscalDirectionApi; assetKind?: string; assetId?: string },
) {
  return fiscalRequest<FiscalDocumentCreatedApi>(authToken, '/api/v1/fiscal/documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** O conteudo do XML so existe aqui, em memoria, durante o envio. */
export function importFiscalXmlApi(authToken: string, files: Array<{ name: string; xml: string }>) {
  return fiscalRequest<FiscalImportResponseApi>(authToken, '/api/v1/fiscal/documents/import-xml', {
    method: 'POST',
    body: JSON.stringify({ files }),
  });
}

/** Correcao de direcao (so ADMIN): o motivo (10 a 500 caracteres) fica guardado na trilha de auditoria. */
export function correctFiscalDocumentDirectionApi(
  authToken: string,
  id: string,
  payload: { direction: FiscalDirectionApi; reason: string },
) {
  return fiscalRequest<{ documento: FiscalDocumentApi }>(authToken, `/api/v1/fiscal/documents/${encodeURIComponent(id)}/direction`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchFiscalRulesApi(
  authToken: string,
  filters: { status?: FiscalRuleStatusApi; page?: number; pageSize?: number } = {},
) {
  const qs = new URLSearchParams();
  if (filters.status) qs.set('status', filters.status);
  qs.set('page', String(filters.page ?? 1));
  qs.set('pageSize', String(filters.pageSize ?? 50));
  return fiscalRequest<FiscalPagedApi<FiscalRuleApi>>(authToken, `/api/v1/fiscal/rules?${qs.toString()}`);
}

export function createFiscalRuleApi(authToken: string, payload: FiscalRuleInputApi) {
  return fiscalRequest<FiscalRuleApi>(authToken, '/api/v1/fiscal/rules', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateFiscalRuleApi(authToken: string, ruleId: string, payload: FiscalRuleInputApi) {
  return fiscalRequest<FiscalRuleApi>(authToken, `/api/v1/fiscal/rules/${encodeURIComponent(ruleId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function approveFiscalRuleApi(
  authToken: string,
  ruleId: string,
  payload: { accountantName: string; accountantRegistration: string; validFrom: string },
) {
  return fiscalRequest<FiscalRuleApi>(authToken, `/api/v1/fiscal/rules/${encodeURIComponent(ruleId)}/approve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeFiscalRuleApi(authToken: string, ruleId: string, payload: { reason: string }) {
  return fiscalRequest<FiscalRuleApi>(authToken, `/api/v1/fiscal/rules/${encodeURIComponent(ruleId)}/revoke`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function newVersionFiscalRuleApi(authToken: string, ruleId: string, payload: Partial<FiscalRuleInputApi> = {}) {
  return fiscalRequest<FiscalRuleApi>(authToken, `/api/v1/fiscal/rules/${encodeURIComponent(ruleId)}/new-version`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function resolveFiscalRuleApi(
  authToken: string,
  q: { operation: string; originUf: string; destUf: string; regime: string; counterparty: string },
) {
  const qs = new URLSearchParams({
    operation: q.operation,
    originUf: q.originUf,
    destUf: q.destUf,
    regime: q.regime,
    counterparty: q.counterparty,
  });
  return fiscalRequest<FiscalResolveResponseApi>(authToken, `/api/v1/fiscal/rules/resolve?${qs.toString()}`);
}

export function fetchFiscalReconciliationApi(authToken: string, page = 1) {
  return fiscalRequest<FiscalReconciliationApi>(authToken, `/api/v1/fiscal/reconciliation?page=${page}`);
}
