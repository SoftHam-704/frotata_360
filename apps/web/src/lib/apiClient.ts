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
