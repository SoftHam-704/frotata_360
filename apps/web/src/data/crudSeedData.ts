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
  cnhCategory: 'B' | 'C' | 'D' | 'E' | 'AE';
  cnhValidUntil: string; // YYYY-MM-DD
  cnhStatusLabel: string;
  cnhTone: CrlvValidityStatus;
  cnhPoints: number;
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
  | 'Em Contestação';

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

export const INITIAL_VEHICLES: VehicleRecord[] = [
  {
    id: 'VEI-001',
    plate: 'HRN0F12',
    model: 'I/JEEP CHEROKEE LIMITED',
    renavam: '01148920341',
    uf: 'MS',
    crlvValidUntil: '2027-09-30',
    crlvStatusLabel: 'Regular',
    crlvTone: 'regular',
    exerciseYear: 2026,
    hasGravame: false,
    filialCnpj: '14.892.310/0003-04',
    filialName: 'Campo Grande / MS',
    primaryDriver: 'Hamilton Nogueira',
    active: true,
    notes: 'Veículo executivo da diretoria com monitoramento e-Frotas ativo.',
    createdAt: '12/02/2026 09:14',
  },
  {
    id: 'VEI-002',
    plate: 'FTR3A10',
    model: 'Volvo FH 540 6x4',
    renavam: '01284930214',
    uf: 'SP',
    crlvValidUntil: '2027-10-31',
    crlvStatusLabel: 'Regular',
    crlvTone: 'regular',
    exerciseYear: 2026,
    hasGravame: true,
    filialCnpj: '14.892.310/0001-42',
    filialName: 'Campinas / SP',
    primaryDriver: 'Carlos Eduardo Mendes',
    active: true,
    notes: 'Financiamento FINAME com gravame ativo no SNG.',
    createdAt: '18/03/2026 14:30',
  },
  {
    id: 'VEI-003',
    plate: 'FTR7C34',
    model: 'MB Actros 2651',
    renavam: '01190448273',
    uf: 'PR',
    crlvValidUntil: '2026-12-27',
    crlvStatusLabel: 'Vence em 18d',
    crlvTone: 'warning',
    exerciseYear: 2026,
    hasGravame: true,
    filialCnpj: '14.892.310/0004-95',
    filialName: 'Curitiba / PR',
    primaryDriver: 'Marcos Vinícius Antunes',
    active: true,
    notes: 'Emissão do CRLV-e 2027 disponível via SERPRO SENATRAN.',
    createdAt: '05/04/2026 10:05',
  },
  {
    id: 'VEI-004',
    plate: 'FTR9D48',
    model: 'Volvo VM 270 6x2',
    renavam: '01092837461',
    uf: 'MG',
    crlvValidUntil: '2026-12-03',
    crlvStatusLabel: 'Vencido há 6d',
    crlvTone: 'critical',
    exerciseYear: 2026,
    hasGravame: false,
    filialCnpj: '14.892.310/0002-23',
    filialName: 'Betim / MG',
    primaryDriver: 'Leandro Souza Nogueira',
    active: true,
    notes: 'Aguardando compensação de taxa de licenciamento para liberar CRLV-e.',
    createdAt: '21/04/2026 16:42',
  },
  {
    id: 'VEI-005',
    plate: 'FQA9C15',
    model: 'Scania R 450 A6x2',
    renavam: '01349018827',
    uf: 'SP',
    crlvValidUntil: '2027-11-30',
    crlvStatusLabel: 'Regular',
    crlvTone: 'regular',
    exerciseYear: 2026,
    hasGravame: true,
    filialCnpj: '14.892.310/0001-42',
    filialName: 'Guarulhos / SP',
    primaryDriver: 'Rafael Augusto Silveira',
    active: true,
    notes: 'Operação interestadual SP-MG-PR integrada ao MDF-e.',
    createdAt: '09/05/2026 08:20',
  },
  {
    id: 'VEI-006',
    plate: 'GTR7B41',
    model: 'VW Delivery 11.180',
    renavam: '01402918345',
    uf: 'SP',
    crlvValidUntil: '2027-09-30',
    crlvStatusLabel: 'Regular',
    crlvTone: 'regular',
    exerciseYear: 2026,
    hasGravame: false,
    filialCnpj: '14.892.310/0001-42',
    filialName: 'São Paulo / SP',
    primaryDriver: 'Juliano Ferreira Lima',
    active: true,
    notes: 'Distribuição urbana com monitoramento ZMRC.',
    createdAt: '14/06/2026 11:15',
  },
  {
    id: 'VEI-007',
    plate: 'KLM5D64',
    model: 'Iveco S-Way 480 6x2',
    renavam: '01421094821',
    uf: 'SP',
    crlvValidUntil: '2027-12-31',
    crlvStatusLabel: 'Regular',
    crlvTone: 'regular',
    exerciseYear: 2026,
    hasGravame: false,
    filialCnpj: '14.892.310/0001-42',
    filialName: 'Campinas / SP',
    primaryDriver: 'Thiago Henrique Barbosa',
    active: false,
    notes: 'Em revisão preventiva programada na concessionária.',
    createdAt: '27/07/2026 15:50',
  },
];

export const INITIAL_DRIVERS: DriverRecord[] = [
  {
    id: 'MOT-001',
    name: 'Carlos Eduardo Mendes',
    cpf: '384.912.482-19',
    cnhNumber: '04829104721',
    cnhCategory: 'AE',
    cnhValidUntil: '2028-06-14',
    cnhStatusLabel: 'Regular',
    cnhTone: 'regular',
    cnhPoints: 14,
    whatsapp: '(19) 99842-7710',
    defaultVehiclePlate: 'FTR3A10',
    filial: 'Campinas / SP',
    active: true,
    notes: 'Condutor sênior rota Sudeste · MOPP vigente.',
    createdAt: '10/01/2026 08:30',
  },
  {
    id: 'MOT-002',
    name: 'Rafael Augusto Silveira',
    cpf: '219.847.910-44',
    cnhNumber: '03910482615',
    cnhCategory: 'AE',
    cnhValidUntil: '2026-12-23',
    cnhStatusLabel: 'Vence em 14d',
    cnhTone: 'warning',
    cnhPoints: 26,
    whatsapp: '(11) 98714-3302',
    defaultVehiclePlate: 'FQA9C15',
    filial: 'Guarulhos / SP',
    active: true,
    notes: 'Alerta de pontuação CNH + exame toxicológico periódico pendente.',
    createdAt: '14/01/2026 11:05',
  },
  {
    id: 'MOT-003',
    name: 'Marcos Vinícius Antunes',
    cpf: '502.118.305-71',
    cnhNumber: '05182930482',
    cnhCategory: 'E',
    cnhValidUntil: '2027-08-20',
    cnhStatusLabel: 'Regular',
    cnhTone: 'regular',
    cnhPoints: 15,
    whatsapp: '(41) 99120-5581',
    defaultVehiclePlate: 'FTR7C34',
    filial: 'Curitiba / PR',
    active: true,
    notes: 'Habilitado para bitrem e rodotrem.',
    createdAt: '03/02/2026 09:40',
  },
  {
    id: 'MOT-004',
    name: 'Juliano Ferreira Lima',
    cpf: '441.290.641-08',
    cnhNumber: '06729103844',
    cnhCategory: 'D',
    cnhValidUntil: '2027-04-11',
    cnhStatusLabel: 'Regular',
    cnhTone: 'regular',
    cnhPoints: 8,
    whatsapp: '(11) 97640-1193',
    defaultVehiclePlate: 'GTR7B41',
    filial: 'São Paulo / SP',
    active: true,
    notes: 'Distribuição fracionada Grande São Paulo.',
    createdAt: '19/02/2026 15:10',
  },
  {
    id: 'MOT-005',
    name: 'Leandro Souza Nogueira',
    cpf: '618.405.729-53',
    cnhNumber: '02948102938',
    cnhCategory: 'AE',
    cnhValidUntil: '2026-11-30',
    cnhStatusLabel: 'Vencida há 9d',
    cnhTone: 'critical',
    cnhPoints: 9,
    whatsapp: '(31) 98401-6640',
    defaultVehiclePlate: 'FTR9D48',
    filial: 'Betim / MG',
    active: false,
    notes: 'Afastado da escala até renovação da CNH no DETRAN-MG.',
    createdAt: '02/03/2026 10:25',
  },
  {
    id: 'MOT-006',
    name: 'Thiago Henrique Barbosa',
    cpf: '390.512.118-62',
    cnhNumber: '07819204712',
    cnhCategory: 'AE',
    cnhValidUntil: '2029-01-19',
    cnhStatusLabel: 'Regular',
    cnhTone: 'regular',
    cnhPoints: 4,
    whatsapp: '(19) 99218-4022',
    defaultVehiclePlate: 'KLM5D64',
    filial: 'Campinas / SP',
    active: true,
    notes: '100% de confirmação no prazo via Fluxo Zero-App.',
    createdAt: '28/03/2026 13:55',
  },
  {
    id: 'MOT-007',
    name: 'Anderson Rodrigo Paz',
    cpf: '129.884.530-91',
    cnhNumber: '08192039411',
    cnhCategory: 'C',
    cnhValidUntil: '2028-02-08',
    cnhStatusLabel: 'Regular',
    cnhTone: 'regular',
    cnhPoints: 0,
    whatsapp: '(67) 99612-8840',
    defaultVehiclePlate: 'HRN0F12',
    filial: 'Campo Grande / MS',
    active: true,
    notes: 'Zero infrações nos últimos 12 meses.',
    createdAt: '15/04/2026 16:00',
  },
];

export const INITIAL_FINES: FineRecord[] = [
  {
    id: 'AIT-001',
    aitNumber: 'PRF-2026-8841209',
    plate: 'FTR3A10',
    organ: 'PRF',
    ctbCode: 'Art. 218, II',
    dateTime: '24/11/2026 14:22',
    infractionShort: 'Excesso velocidade >20% até 50%',
    description:
      'Transitar em velocidade superior à máxima permitida em mais de 20% até 50% em rodovia federal.',
    location: 'BR-381 Km 482 · Betim / MG',
    originalValue: 195.23,
    sneEligible: true,
    nicDeadline: '2026-12-10',
    nicDaysLeft: 1,
    indicatedDriver: 'Carlos Eduardo Mendes',
    status: 'Aguardando Condutor',
    createdAt: '28/11/2026 07:45',
  },
  {
    id: 'AIT-002',
    aitNumber: 'DER-SP-2026-441092',
    plate: 'FQA9C15',
    organ: 'DER-SP',
    ctbCode: 'Art. 203, V',
    dateTime: '25/11/2026 06:48',
    infractionShort: 'Ultrapassagem faixa contínua',
    description:
      'Ultrapassar pela contramão outro veículo onde houver marcação viária longitudinal contínua amarela.',
    location: 'SP-348 Rod. Bandeirantes Km 72 · Itupeva / SP',
    originalValue: 1467.35,
    sneEligible: true,
    nicDeadline: '2026-12-11',
    nicDaysLeft: 2,
    indicatedDriver: 'Rafael Augusto Silveira',
    status: 'Link Enviado',
    createdAt: '29/11/2026 09:12',
  },
  {
    id: 'AIT-003',
    aitNumber: 'DNIT-2026-5920144',
    plate: 'FTR7C34',
    organ: 'DNIT',
    ctbCode: 'Art. 209',
    dateTime: '26/11/2026 19:05',
    infractionShort: 'Evasão de pedágio / bloqueio',
    description:
      'Transpor, sem autorização, bloqueio viário com ou sem sinalização ou evadir-se para não efetuar pagamento de pedágio.',
    location: 'BR-116 Contorno Leste Km 98 · S. J. Pinhais / PR',
    originalValue: 195.23,
    sneEligible: true,
    nicDeadline: '2026-12-12',
    nicDaysLeft: 3,
    indicatedDriver: 'Marcos Vinícius Antunes',
    status: 'Aguardando Condutor',
    createdAt: '30/11/2026 11:30',
  },
  {
    id: 'AIT-004',
    aitNumber: 'CET-SP-2026-993104',
    plate: 'GTR7B41',
    organ: 'CET-SP',
    ctbCode: 'Art. 187, I',
    dateTime: '27/11/2026 10:15',
    infractionShort: 'Restrição de circulação ZMRC',
    description:
      'Transitar em locais e horários não permitidos pela regulamentação (Zona de Máxima Restrição de Circulação).',
    location: 'Av. Marginal Tietê pista expressa · São Paulo / SP',
    originalValue: 130.16,
    sneEligible: true,
    nicDeadline: '2026-12-14',
    nicDaysLeft: 5,
    indicatedDriver: 'Juliano Ferreira Lima',
    status: 'Link Enviado',
    createdAt: '01/12/2026 13:05',
  },
  {
    id: 'AIT-005',
    aitNumber: 'ARTESP-2026-712840',
    plate: 'KLM5D64',
    organ: 'ARTESP',
    ctbCode: 'Art. 218, I',
    dateTime: '22/11/2026 11:09',
    infractionShort: 'Excesso velocidade até 20%',
    description: 'Transitar em velocidade superior à máxima permitida em até 20%.',
    location: 'SP-330 Rod. Anhanguera Km 118 · Sumaré / SP',
    originalValue: 130.16,
    sneEligible: true,
    nicDeadline: '2026-12-18',
    nicDaysLeft: 9,
    indicatedDriver: 'Thiago Henrique Barbosa',
    status: 'Indicação Confirmada',
    createdAt: '25/11/2026 15:20',
  },
  {
    id: 'AIT-006',
    aitNumber: 'PRF-2026-8850012',
    plate: 'FTR9D48',
    organ: 'PRF',
    ctbCode: 'Art. 230, XVIII',
    dateTime: '28/11/2026 22:34',
    infractionShort: 'Equipamento obrigatório inoperante',
    description:
      'Conduzir o veículo em mau estado de conservação comprometendo a segurança (lanternas traseiras inoperantes).',
    location: 'BR-040 Km 544 · Nova Lima / MG',
    originalValue: 195.23,
    sneEligible: false,
    nicDeadline: '2026-12-15',
    nicDaysLeft: 6,
    indicatedDriver: 'Leandro Souza Nogueira',
    status: 'Em Contestação',
    createdAt: '02/12/2026 10:10',
  },
  {
    id: 'AIT-007',
    aitNumber: 'DETRAN-MS-2026-20419',
    plate: 'HRN0F12',
    organ: 'DETRAN-MS',
    ctbCode: 'Art. 181, XVII',
    dateTime: '01/12/2026 16:40',
    infractionShort: 'Estacionamento rotativo irregular',
    description:
      'Estacionar o veículo em desacordo com as condições regulamentadas especificamente pela sinalização.',
    location: 'Av. Afonso Pena · Campo Grande / MS',
    originalValue: 195.23,
    sneEligible: true,
    nicDeadline: '2026-12-22',
    nicDaysLeft: 13,
    indicatedDriver: 'Anderson Rodrigo Paz',
    status: 'Indicação Confirmada',
    createdAt: '04/12/2026 08:50',
  },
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

export function computeDateValidityStatus(isoDate: string): {
  label: string;
  tone: CrlvValidityStatus;
} {
  if (!isoDate) return { label: 'Sem data', tone: 'warning' };
  const ref = new Date('2026-12-09T12:00:00');
  const target = new Date(`${isoDate}T12:00:00`);
  const diffDays = Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: `Vencido há ${Math.abs(diffDays)}d`, tone: 'critical' };
  }
  if (diffDays <= 30) {
    return { label: `Vence em ${diffDays}d`, tone: 'warning' };
  }
  return { label: 'Regular', tone: 'regular' };
}
