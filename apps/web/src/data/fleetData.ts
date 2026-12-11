export type InfractionStatus =
  | 'pending_driver'
  | 'link_sent'
  | 'driver_confirmed'
  | 'contested'
  | 'cancelled';

export type SeverityLevel = 'Gravissima' | 'Grave' | 'Media' | 'Leve';

export type DriverSuggestionSource =
  | 'Via MDF-e · MeuDFe'
  | 'Via Viagem · TyresControl'
  | 'Escala Local';

export interface VehicleCrlv {
  plate: string;
  model: string;
  fleetCode: string;
  renavam: string;
  chassi: string;
  exerciseYear: number;
  uf: string;
  ownerName: string;
  ownerCnpj: string;
  category: string;
  fuel: string;
  status: 'regular' | 'warning' | 'critical';
  expiresAt: string;
  securityCode: string;
}

export interface InfractionItem {
  id: string;
  aitNumber: string;
  organ: string;
  plate: string;
  vehicleModel: string;
  fleetCode: string;
  filial: string;
  driverName: string;
  suggestionSource: DriverSuggestionSource;
  driverPhone: string;
  driverCpfMasked: string;
  driverCpfLast4: string;
  cnhCategory: string;
  dateTime: string;
  location: string;
  ctbArticle: string;
  description: string;
  severity: SeverityLevel;
  points: number;
  originalValue: number;
  sne40Value: number;
  nicMultiplier: number;
  nicRiskValue: number;
  /** Remaining seconds from initial mount for live countdown */
  initialSecondsRemaining: number;
  status: InfractionStatus;
  linkSentAt?: string;
  confirmedAt?: string;
  protocolNumber?: string;
  /** T2 (aditivos): dados reais do servidor; ausentes nos dados de demonstracao antigos. */
  infractionDateIso?: string;
  driverId?: string | null;
  semCondutor?: boolean;
  admiteIndicacao?: boolean | null;
  /** RISCO = soma na exposicao NIC; NAO_CABE = nao admite indicacao; SEM_DADO = cabimento desconhecido (nunca somado como 0). */
  nicRiskStatus?: 'RISCO' | 'NAO_CABE' | 'SEM_DADO';
  sneEligible?: boolean | null;
  notificationDate?: string | null;
  nominationDeadline?: {
    at: string | null;
    source: 'NOTIFICACAO' | 'INFORMADO' | 'LEGADO_PADRAO' | null;
    state: 'DESCONHECIDO' | 'A_CONFIRMAR' | 'VENCIDO' | 'URGENTE' | 'NO_PRAZO';
    label: string;
    hoursLeft: number | null;
    band: 12 | 24 | 72 | null;
  };
  /** M6: prazo SNE com origem (so existe quando informado). */
  sneDeadline?: {
    at: string | null;
    source: 'NOTIFICACAO' | 'INFORMADO' | 'LEGADO_PADRAO' | null;
    state: 'DESCONHECIDO' | 'A_CONFIRMAR' | 'VENCIDO' | 'URGENTE' | 'NO_PRAZO';
    label: string;
  };
  contestReason?: string;
  crlv: VehicleCrlv;
}

export interface DriverCostRank {
  id: string;
  name: string;
  filial: string;
  cnhCategory: string;
  cnhPoints: number;
  infractionsCount: number;
  totalCost: number;
  sneSaved: number;
  onTimeRate: number;
  status: 'regular' | 'warning' | 'critical';
}

export interface PlateCostRank {
  id: string;
  plate: string;
  model: string;
  filial: string;
  infractionsCount: number;
  totalCost: number;
  nicAvoided: number;
  crlvStatus: 'regular' | 'warning' | 'critical';
  crlvDue: string;
}

export interface ComplianceAlert {
  id: string;
  type: 'e-CNPJ A1' | 'CRLV-e' | 'CNH';
  subject: string;
  identifier: string;
  daysRemaining: number;
  status: 'regular' | 'warning' | 'critical';
  detail: string;
  actionLabel: 'Renovar / Baixar' | 'Avisar';
}

export interface MonthlyEconomyPoint {
  month: string;
  sneSaved: number;
  nicAvoided: number;
  nicExposure: number;
}

export const COMPANY_PROFILE = {
  name: 'TransLog Brasil Logística S.A.',
  cnpj: '14.892.310/0001-42',
  activeVehicles: 342,
  activeDrivers: 289,
  serproAgreement: 'SERPRO e-Frotas · SNE Ativo',
  ecnpjExpiryDays: 47,
};

export const BASE_AUDITED_ECONOMY = {
  sneRescued: 42180.4,
  nicAvoided: 58640.0,
};

export const INITIAL_INFRACTIONS: InfractionItem[] = [
  {
    id: 'inf-01',
    aitNumber: 'PRF-2026-8841209',
    organ: 'PRF · Polícia Rodoviária Federal',
    plate: 'RJT4E82',
    vehicleModel: 'Volvo FH 540 6x4',
    fleetCode: 'FROTA-104',
    filial: 'Campinas / SP',
    driverName: 'Carlos Eduardo Mendes',
    suggestionSource: 'Via MDF-e · MeuDFe',
    driverPhone: '(19) 99842-7710',
    driverCpfMasked: '***.***.482-19',
    driverCpfLast4: '8219',
    cnhCategory: 'AE',
    dateTime: '24/11/2026 · 14:22',
    location: 'BR-381 Km 482 · Betim / MG',
    ctbArticle: 'Art. 218, II · CTB',
    description: 'Transitar em velocidade superior à máxima permitida em mais de 20% até 50%',
    severity: 'Grave',
    points: 5,
    originalValue: 195.23,
    sne40Value: 117.14,
    nicMultiplier: 3,
    nicRiskValue: 585.69,
    initialSecondsRemaining: 3 * 3600 + 42 * 60 + 18,
    status: 'pending_driver',
    crlv: {
      plate: 'RJT4E82',
      model: 'VOLVO / FH 540 6X4T',
      fleetCode: 'FROTA-104',
      renavam: '01284930214',
      chassi: '9BVAG40C8PE842109',
      exerciseYear: 2026,
      uf: 'SP',
      ownerName: 'TRANSLOG BRASIL LOGISTICA SA',
      ownerCnpj: '14.892.310/0001-42',
      category: 'Aluguel · Carga Pesada',
      fuel: 'Diesel S10',
      status: 'regular',
      expiresAt: '31/10/2027',
      securityCode: '84729104829',
    },
  },
  {
    id: 'inf-02',
    aitNumber: 'DER-SP-2026-441092',
    organ: 'DER-SP · Rodovias Estaduais',
    plate: 'FQA9C15',
    vehicleModel: 'Scania R 450 A6x2',
    fleetCode: 'FROTA-078',
    filial: 'Guarulhos / SP',
    driverName: 'Rafael Augusto Silveira',
    suggestionSource: 'Via Viagem · TyresControl',
    driverPhone: '(11) 98714-3302',
    driverCpfMasked: '***.***.910-44',
    driverCpfLast4: '1044',
    cnhCategory: 'AE',
    dateTime: '25/11/2026 · 06:48',
    location: 'SP-348 Rod. Bandeirantes Km 72 · Itupeva / SP',
    ctbArticle: 'Art. 203, V · CTB',
    description: 'Ultrapassar pela contramão outro veículo onde houver marcação viária longitudinal contínua',
    severity: 'Gravissima',
    points: 7,
    originalValue: 1467.35,
    sne40Value: 880.41,
    nicMultiplier: 4,
    nicRiskValue: 5869.4,
    initialSecondsRemaining: 9 * 3600 + 15 * 60 + 44,
    status: 'link_sent',
    linkSentAt: '08:14',
    crlv: {
      plate: 'FQA9C15',
      model: 'SCANIA / R 450 A6X2',
      fleetCode: 'FROTA-078',
      renavam: '01349018827',
      chassi: '9BSR6X200P3991204',
      exerciseYear: 2026,
      uf: 'SP',
      ownerName: 'TRANSLOG BRASIL LOGISTICA SA',
      ownerCnpj: '14.892.310/0001-42',
      category: 'Aluguel · Carga Pesada',
      fuel: 'Diesel S10',
      status: 'regular',
      expiresAt: '30/11/2027',
      securityCode: '50918472613',
    },
  },
  {
    id: 'inf-03',
    aitNumber: 'DNIT-2026-5920144',
    organ: 'DNIT · Faixa de Domínio Federal',
    plate: 'QXP2H90',
    vehicleModel: 'Mercedes-Benz Actros 2651',
    fleetCode: 'FROTA-192',
    filial: 'Curitiba / PR',
    driverName: 'Marcos Vinícius Antunes',
    suggestionSource: 'Via MDF-e · MeuDFe',
    driverPhone: '(41) 99120-5581',
    driverCpfMasked: '***.***.305-71',
    driverCpfLast4: '0571',
    cnhCategory: 'E',
    dateTime: '26/11/2026 · 19:05',
    location: 'BR-116 Contorno Leste Km 98 · São José dos Pinhais / PR',
    ctbArticle: 'Art. 209 · CTB',
    description: 'Transpor, sem autorização, bloqueio viário com ou sem sinalização ou evadir-se para não efetuar pagamento de pedágio',
    severity: 'Grave',
    points: 5,
    originalValue: 195.23,
    sne40Value: 117.14,
    nicMultiplier: 5,
    nicRiskValue: 976.15,
    initialSecondsRemaining: 19 * 3600 + 50 * 60 + 11,
    status: 'pending_driver',
    crlv: {
      plate: 'QXP2H90',
      model: 'M.BENZ / ACTROS 2651S 6X4',
      fleetCode: 'FROTA-192',
      renavam: '01190448273',
      chassi: '9BM963424PB210485',
      exerciseYear: 2026,
      uf: 'PR',
      ownerName: 'TRANSLOG BRASIL LOGISTICA SA',
      ownerCnpj: '14.892.310/0001-42',
      category: 'Aluguel · Carga Pesada',
      fuel: 'Diesel S10',
      status: 'warning',
      expiresAt: '28/12/2026',
      securityCode: '67291048315',
    },
  },
  {
    id: 'inf-04',
    aitNumber: 'CET-SP-2026-993104',
    organ: 'CET-SP · Trânsito Municipal',
    plate: 'GTR7B41',
    vehicleModel: 'VW Delivery 11.180',
    fleetCode: 'FROTA-231',
    filial: 'São Paulo / SP',
    driverName: 'Juliano Ferreira Lima',
    suggestionSource: 'Escala Local',
    driverPhone: '(11) 97640-1193',
    driverCpfMasked: '***.***.641-08',
    driverCpfLast4: '4108',
    cnhCategory: 'D',
    dateTime: '27/11/2026 · 10:15',
    location: 'Av. Marginal Tietê pista expressa · São Paulo / SP',
    ctbArticle: 'Art. 187, I · CTB',
    description: 'Transitar em locais e horários não permitidos pela regulamentação (Zona de Máxima Restrição de Circulação)',
    severity: 'Media',
    points: 4,
    originalValue: 130.16,
    sne40Value: 78.1,
    nicMultiplier: 3,
    nicRiskValue: 390.48,
    initialSecondsRemaining: 38 * 3600 + 12 * 60 + 5,
    status: 'pending_driver',
    crlv: {
      plate: 'GTR7B41',
      model: 'VW / 11.180 DRC 4X2',
      fleetCode: 'FROTA-231',
      renavam: '01402918345',
      chassi: '9536E8248PR312900',
      exerciseYear: 2026,
      uf: 'SP',
      ownerName: 'TRANSLOG BRASIL LOGISTICA SA',
      ownerCnpj: '14.892.310/0001-42',
      category: 'Aluguel · Distribuição Urbana',
      fuel: 'Diesel S10',
      status: 'regular',
      expiresAt: '30/09/2027',
      securityCode: '31894021955',
    },
  },
  {
    id: 'inf-05',
    aitNumber: 'PRF-2026-8850012',
    organ: 'PRF · Polícia Rodoviária Federal',
    plate: 'BRN8J33',
    vehicleModel: 'DAF XF 530 FTT',
    fleetCode: 'FROTA-052',
    filial: 'Betim / MG',
    driverName: 'Leandro Souza Nogueira',
    suggestionSource: 'Via Viagem · TyresControl',
    driverPhone: '(31) 98401-6640',
    driverCpfMasked: '***.***.729-53',
    driverCpfLast4: '2953',
    cnhCategory: 'AE',
    dateTime: '28/11/2026 · 22:34',
    location: 'BR-040 Km 544 · Nova Lima / MG',
    ctbArticle: 'Art. 230, XVIII · CTB',
    description: 'Conduzir o veículo em mau estado de conservação ou comprometendo a segurança (lanternas traseiras inoperantes)',
    severity: 'Grave',
    points: 5,
    originalValue: 195.23,
    sne40Value: 117.14,
    nicMultiplier: 2,
    nicRiskValue: 390.46,
    initialSecondsRemaining: 61 * 3600 + 27 * 60 + 39,
    status: 'link_sent',
    linkSentAt: '17:40',
    crlv: {
      plate: 'BRN8J33',
      model: 'DAF / XF FTT 530 SSC',
      fleetCode: 'FROTA-052',
      renavam: '01388109246',
      chassi: '93XTE4130PC019284',
      exerciseYear: 2026,
      uf: 'MG',
      ownerName: 'TRANSLOG BRASIL LOGISTICA SA',
      ownerCnpj: '14.892.310/0001-42',
      category: 'Aluguel · Carga Pesada',
      fuel: 'Diesel S10',
      status: 'regular',
      expiresAt: '31/08/2027',
      securityCode: '90481273640',
    },
  },
  {
    id: 'inf-06',
    aitNumber: 'ARTESP-2026-712840',
    organ: 'ARTESP · Concessionárias SP',
    plate: 'KLM5D64',
    vehicleModel: 'Iveco S-Way 480 6x2',
    fleetCode: 'FROTA-147',
    filial: 'Campinas / SP',
    driverName: 'Thiago Henrique Barbosa',
    suggestionSource: 'Via MDF-e · MeuDFe',
    driverPhone: '(19) 99218-4022',
    driverCpfMasked: '***.***.118-62',
    driverCpfLast4: '1862',
    cnhCategory: 'AE',
    dateTime: '22/11/2026 · 11:09',
    location: 'SP-330 Rod. Anhanguera Km 118 · Sumaré / SP',
    ctbArticle: 'Art. 218, I · CTB',
    description: 'Transitar em velocidade superior à máxima permitida em até 20%',
    severity: 'Media',
    points: 4,
    originalValue: 130.16,
    sne40Value: 78.1,
    nicMultiplier: 2,
    nicRiskValue: 260.32,
    initialSecondsRemaining: 54 * 3600 + 10 * 60 + 0,
    status: 'driver_confirmed',
    linkSentAt: '09:20',
    confirmedAt: '05/12 · 09:38',
    protocolNumber: 'SERPRO-IND-2026-904812',
    crlv: {
      plate: 'KLM5D64',
      model: 'IVECO / S-WAY 480 6X2',
      fleetCode: 'FROTA-147',
      renavam: '01421094821',
      chassi: '93ZA1RGH0P8940112',
      exerciseYear: 2026,
      uf: 'SP',
      ownerName: 'TRANSLOG BRASIL LOGISTICA SA',
      ownerCnpj: '14.892.310/0001-42',
      category: 'Aluguel · Carga Pesada',
      fuel: 'Diesel S10',
      status: 'regular',
      expiresAt: '31/12/2027',
      securityCode: '71920481233',
    },
  },
];

export const DRIVER_COST_RANKING: DriverCostRank[] = [
  {
    id: 'drv-1',
    name: 'Rafael Augusto Silveira',
    filial: 'Guarulhos / SP',
    cnhCategory: 'AE',
    cnhPoints: 26,
    infractionsCount: 7,
    totalCost: 6840.9,
    sneSaved: 2140.2,
    onTimeRate: 71,
    status: 'critical',
  },
  {
    id: 'drv-2',
    name: 'Carlos Eduardo Mendes',
    filial: 'Campinas / SP',
    cnhCategory: 'AE',
    cnhPoints: 19,
    infractionsCount: 6,
    totalCost: 4290.5,
    sneSaved: 1716.2,
    onTimeRate: 83,
    status: 'warning',
  },
  {
    id: 'drv-3',
    name: 'Marcos Vinícius Antunes',
    filial: 'Curitiba / PR',
    cnhCategory: 'E',
    cnhPoints: 15,
    infractionsCount: 5,
    totalCost: 3610.4,
    sneSaved: 1444.16,
    onTimeRate: 80,
    status: 'warning',
  },
  {
    id: 'drv-4',
    name: 'Juliano Ferreira Lima',
    filial: 'São Paulo / SP',
    cnhCategory: 'D',
    cnhPoints: 12,
    infractionsCount: 5,
    totalCost: 2480.8,
    sneSaved: 992.32,
    onTimeRate: 92,
    status: 'regular',
  },
  {
    id: 'drv-5',
    name: 'Leandro Souza Nogueira',
    filial: 'Betim / MG',
    cnhCategory: 'AE',
    cnhPoints: 9,
    infractionsCount: 3,
    totalCost: 1920.3,
    sneSaved: 768.12,
    onTimeRate: 100,
    status: 'regular',
  },
];

export const PLATE_COST_RANKING: PlateCostRank[] = [
  {
    id: 'plt-1',
    plate: 'FQA9C15',
    model: 'Scania R 450 A6x2',
    filial: 'Guarulhos / SP',
    infractionsCount: 8,
    totalCost: 7420.1,
    nicAvoided: 11240.0,
    crlvStatus: 'regular',
    crlvDue: '30/11/2027',
  },
  {
    id: 'plt-2',
    plate: 'RJT4E82',
    model: 'Volvo FH 540 6x4',
    filial: 'Campinas / SP',
    infractionsCount: 6,
    totalCost: 5180.6,
    nicAvoided: 8910.0,
    crlvStatus: 'regular',
    crlvDue: '31/10/2027',
  },
  {
    id: 'plt-3',
    plate: 'QXP2H90',
    model: 'MB Actros 2651',
    filial: 'Curitiba / PR',
    infractionsCount: 5,
    totalCost: 4090.2,
    nicAvoided: 6420.0,
    crlvStatus: 'warning',
    crlvDue: '28/12/2026',
  },
  {
    id: 'plt-4',
    plate: 'GTR7B41',
    model: 'VW Delivery 11.180',
    filial: 'São Paulo / SP',
    infractionsCount: 5,
    totalCost: 2890.4,
    nicAvoided: 3840.0,
    crlvStatus: 'regular',
    crlvDue: '30/09/2027',
  },
  {
    id: 'plt-5',
    plate: 'HVN3A19',
    model: 'Volvo VM 270 6x2',
    filial: 'Betim / MG',
    infractionsCount: 4,
    totalCost: 2310.0,
    nicAvoided: 2980.0,
    crlvStatus: 'critical',
    crlvDue: 'Vencido · 30/11/2026',
  },
];

export const COMPLIANCE_ALERTS: ComplianceAlert[] = [
  {
    id: 'cmp-1',
    type: 'CRLV-e',
    subject: 'Placa HVN3A19 · Volvo VM 270',
    identifier: 'RENAVAM 01092837461',
    daysRemaining: -8,
    status: 'critical',
    detail: 'Licenciamento vencido — risco Art. 230 V CTB',
    actionLabel: 'Renovar / Baixar',
  },
  {
    id: 'cmp-2',
    type: 'CNH',
    subject: 'Rafael Augusto Silveira',
    identifier: 'CNH Cat. AE · 26 pts',
    daysRemaining: 14,
    status: 'warning',
    detail: 'Exame toxicológico periódico vence em 14 dias',
    actionLabel: 'Avisar',
  },
  {
    id: 'cmp-3',
    type: 'CRLV-e',
    subject: 'Placa QXP2H90 · MB Actros 2651',
    identifier: 'RENAVAM 01190448273',
    daysRemaining: 20,
    status: 'warning',
    detail: 'Emissão CRLV-e 2027 disponível via SERPRO',
    actionLabel: 'Renovar / Baixar',
  },
  {
    id: 'cmp-4',
    type: 'e-CNPJ A1',
    subject: 'Certificado Digital Matriz SP',
    identifier: '14.892.310/0001-42',
    daysRemaining: 47,
    status: 'regular',
    detail: 'Procuração eletrônica SENATRAN Art. 30 ativa',
    actionLabel: 'Renovar / Baixar',
  },
];

export const MONTHLY_ECONOMY_HISTORY: MonthlyEconomyPoint[] = [
  { month: 'Jul', sneSaved: 13200, nicAvoided: 7800, nicExposure: 4100 },
  { month: 'Ago', sneSaved: 14900, nicAvoided: 9200, nicExposure: 3400 },
  { month: 'Set', sneSaved: 15800, nicAvoided: 8900, nicExposure: 5100 },
  { month: 'Out', sneSaved: 16400, nicAvoided: 10400, nicExposure: 2900 },
  { month: 'Nov', sneSaved: 17120, nicAvoided: 11200, nicExposure: 3800 },
  { month: 'Dez', sneSaved: 16860, nicAvoided: 11140, nicExposure: 8472 },
];

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  });
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}
