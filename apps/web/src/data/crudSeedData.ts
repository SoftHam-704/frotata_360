export type CrlvValidityStatus = 'regular' | 'warning' | 'critical';

export interface VehicleRecord {
  id: string;
  plate: string;
  model: string;
  renavam: string;
  uf: string;
  crlvValidUntil: string; // YYYY-MM-DD
  crlvStatusLabel: string;
  crlvTone: CrlvValidityStatus;
  exerciseYear: number;
  hasGravame: boolean;
  filialCnpj: string;
  filialName: string;
  primaryDriver: string;
  active: boolean;
  notes: string;
  createdAt: string;
}

export interface DriverRecord {
  id: string;
  name: string;
  cpf: string; // Full formatted CPF for form editing; masked in grid
  cnhNumber: string;
  cnhCategory: 'B' | 'C' | 'D' | 'E' | 'AE' | '';
  cnhValidUntil: string; // YYYY-MM-DD
  cnhStatusLabel: string;
  cnhTone: CrlvValidityStatus;
  whatsapp: string;
  defaultVehiclePlate: string;
  filial: string;
  active: boolean;
  notes: string;
  createdAt: string;
}

export type FineFlowStatus =
  | 'Aguardando Condutor'
  | 'Link Enviado'
  | 'Indicação Confirmada'
  | 'Em Contestação'
  | 'Cancelada';

export interface FineRecord {
  id: string;
  aitNumber: string;
  plate: string;
  organ: string;
  ctbCode: string;
  dateTime: string;
  infractionShort: string;
  description: string;
  location: string;
  originalValue: number;
  sneEligible: boolean;
  nicDeadline: string; // YYYY-MM-DD
  nicDaysLeft: number;
  indicatedDriver: string;
  status: FineFlowStatus;
  createdAt: string;
}

export type UserRole = 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';

export interface CompanyUserRecord {
  id: string;
  companyCnpj: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  active: boolean;
  lastLogin: string;
  createdAt: string;
}

export const UF_LIST = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

export const INITIAL_COMPANY_USERS: CompanyUserRecord[] = [
  {
    id: 'USR-001',
    companyCnpj: '14.892.310/0001-42',
    firstName: 'Hamilton',
    lastName: 'Nogueira',
    email: 'diretoria@translogbrasil.com.br',
    role: 'ADMIN',
    mustChangePassword: false,
    active: true,
    lastLogin: 'Hoje · 09:12',
    createdAt: '05/01/2026 08:00',
  },
  {
    id: 'USR-002',
    companyCnpj: '14.892.310/0001-42',
    firstName: 'Patrícia',
    lastName: 'Almeida',
    email: 'frotas@translogbrasil.com.br',
    role: 'FLEET_MANAGER',
    mustChangePassword: false,
    active: true,
    lastLogin: 'Hoje · 08:47',
    createdAt: '08/01/2026 10:15',
  },
  {
    id: 'USR-003',
    companyCnpj: '14.892.310/0001-42',
    firstName: 'Bruno',
    lastName: 'Carvalho',
    email: 'frotas@translogbrasil.com.br',
    role: 'OPERATOR',
    mustChangePassword: true,
    active: true,
    lastLogin: 'Ontem · 17:32',
    createdAt: '22/02/2026 14:20',
  },
  {
    id: 'USR-004',
    companyCnpj: '14.892.310/0001-42',
    firstName: 'Fernanda',
    lastName: 'Ribeiro',
    email: 'juridico@translogbrasil.com.br',
    role: 'FLEET_MANAGER',
    mustChangePassword: false,
    active: true,
    lastLogin: '07/12 · 16:05',
    createdAt: '11/03/2026 09:30',
  },
  {
    id: 'USR-005',
    companyCnpj: '14.892.310/0001-42',
    firstName: 'Diego',
    lastName: 'Santana',
    email: 'frotas@translogbrasil.com.br',
    role: 'OPERATOR',
    mustChangePassword: false,
    active: false,
    lastLogin: '19/11 · 11:20',
    createdAt: '04/05/2026 13:45',
  },
  {
    id: 'USR-006',
    companyCnpj: '14.892.310/0001-42',
    firstName: 'Camila',
    lastName: 'Moraes',
    email: 'compliance@translogbrasil.com.br',
    role: 'OPERATOR',
    mustChangePassword: true,
    active: true,
    lastLogin: 'Nunca acessou',
    createdAt: '06/12/2026 15:10',
  },
];

/** Dia civil de hoje em America/Sao_Paulo ('YYYY-MM-DD'); nunca uma data de referencia fixa. */
export function todayCivilDaySP(nowMs: number = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(nowMs));
}

/**
 * Dia civil (America/Sao_Paulo) de um instante ISO vindo do servidor; '' sem data valida. A validade de CRLV/CNH e gravada
 * como o fim do dia civil de Sao Paulo (que cai no dia seguinte em UTC): cortar o ISO com slice(0, 10) mostraria e
 * reenviaria o dia errado, mudando a validade a cada edicao sem o usuario mexer nela (A4).
 */
export function civilDayOfIsoSP(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
}

export function computeDateValidityStatus(
  isoDate: string,
  nowMs: number = Date.now(),
): {
  label: string;
  tone: CrlvValidityStatus;
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return { label: 'Sem data', tone: 'warning' };
  // dias civis entre hoje (SP) e a validade; o documento vale ate o fim do dia da validade
  const diffDays = Math.round(
    (Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${todayCivilDaySP(nowMs)}T00:00:00Z`)) / 86_400_000,
  );
  if (diffDays < 0) {
    return { label: `Vencido há ${Math.abs(diffDays)}d`, tone: 'critical' };
  }
  if (diffDays <= 30) {
    return { label: `Vence em ${diffDays}d`, tone: 'warning' };
  }
  return { label: 'Regular', tone: 'regular' };
}
