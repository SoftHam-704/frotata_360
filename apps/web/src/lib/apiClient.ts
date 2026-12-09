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

const API_BASE_URL =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  'http://127.0.0.1:4000';

export async function fetchApiHealth(): Promise<Record<string, unknown>> {
  const res = await fetch(`${API_BASE_URL}/health`);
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

  const res = await fetch(`${API_BASE_URL}/api/v1/iris/ask`, {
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
  const res = await fetch(`${API_BASE_URL}/api/v1/reports/rankings`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!res.ok) {
    throw new Error(`Rankings API falhou (${res.status})`);
  }
  return (await res.json()) as Record<string, unknown>;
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
}

export async function fetchCurrentUserApi(authToken: string): Promise<CurrentUserResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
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
  const res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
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

export interface ControlTowerOverviewResponse {
  company: {
    empresaId: number;
    name: string;
    cnpj: string;
    activeVehicles: number;
    activeDrivers: number;
    serproAgreement: string;
    ecnpjExpiryDays: number;
  };
  vehicles: ControlTowerVehicle[];
  drivers: ControlTowerDriver[];
  infractions: InfractionItem[];
  complianceAlerts: ComplianceAlert[];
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
    healthScore: number;
  };
  monthlyHistory: MonthlyEconomyPoint[];
  auditCount: number;
}

async function authedJson<T>(
  path: string,
  authToken: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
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
): Promise<ControlTowerOverviewResponse> {
  return authedJson<ControlTowerOverviewResponse>('/api/v1/control-tower/overview', authToken);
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
  },
) {
  return authedJson<{ id: string }>('/api/v1/fines', authToken, {
    method: 'POST',
    body: JSON.stringify(payload),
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
  return authedJson<{ fineId: string; protocolNumber: string; confirmedAt: string }>(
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
  return authedJson<{ dispatchedCount: number }>('/api/v1/fines/dispatch-batch', authToken, {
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
    cpf: string;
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
    sneEligible?: boolean;
    driverIdDeadlineIso?: string;
    driverId?: string | null;
    status?: string;
  },
) {
  return authedJson<{ id: string }>(`/api/v1/fines/${encodeURIComponent(fineId)}`, authToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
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
  const res = await fetch(`${API_BASE_URL}/api/v1/public/m/${encodeURIComponent(token)}`);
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
  const res = await fetch(`${API_BASE_URL}/api/v1/public/m/${encodeURIComponent(token)}/decide`, {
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
