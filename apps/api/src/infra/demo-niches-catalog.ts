import type { MarketNicheId } from '../../../../packages/shared-domain/src/niches-catalog.ts';
import type { BusinessProfile } from './company-settings-pg.ts';

export const DEMO_TENANT_ID_MIN = 9001;
export const DEMO_TENANT_ID_MAX = 9003;
export const DEMO_DEFAULT_PASSWORD = 'Demo@2026!';

/**
 * Calcula os 2 digitos verificadores oficiais de um CNPJ sintetico (12 digitos base -> 14 digitos).
 * Garante 100% de compatibilidade com `isValidCnpj` sem jamais usar CNPJ real de terceiros.
 */
export function computeSyntheticCnpj(base12: string): string {
  const digits = base12.replace(/\D/g, '').slice(0, 12);
  if (digits.length !== 12) {
    throw new Error(`Base de CNPJ sintetico deve ter 12 digitos: "${base12}"`);
  }
  const calcDigit = (slice: string, weights: number[]): number => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) {
      sum += Number(slice[i]) * weights[i];
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };
  const d1 = calcDigit(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calcDigit(`${digits}${d1}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${digits}${d1}${d2}`;
}

export interface DemoTenantUserSpec {
  id: string;
  nome: string;
  sobrenome: string;
  email: string;
  role: 'ADMIN' | 'OPERATOR';
  deveTrocarSenha: boolean;
}

export interface DemoTenantSpec {
  empresaId: number;
  niche: MarketNicheId;
  activeNiches: MarketNicheId[];
  primaryNiche: MarketNicheId;
  businessProfile: BusinessProfile;
  cnpj: string;
  legalName: string;
  tradeName: string;
  taxRegime: 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL';
  primaryCnae: string;
  representedBrands: string[];
  uf: string;
  cep: string;
  addressStreet: string;
  addressNumber: string;
  addressDistrict: string;
  addressCity: string;
  phone: string;
  whatsapp: string;
  emailGeneral: string;
  legalRepName: string;
  legalRepRole: string;
  brandSubtitle: string;
  users: DemoTenantUserSpec[];
  sampleFleetVehicles?: Array<{
    id: string;
    plate: string;
    renavam: string;
    uf: string;
    modelName: string;
  }>;
  sampleGarageVehicles?: Array<{
    id: string;
    vinChassi: string;
    plate: string;
    renavam: string;
    brand: string;
    model: string;
    yearFab: number;
    yearModel: number;
    color: string;
    odometerKm: number;
    purchaseValueCents: number;
  }>;
}

export const DEMO_TENANTS_BY_NICHE: readonly DemoTenantSpec[] = [
  {
    empresaId: 9001,
    niche: 'FROTA',
    activeNiches: ['FROTA'],
    primaryNiche: 'FROTA',
    businessProfile: 'FROTA',
    cnpj: computeSyntheticCnpj('990010010001'),
    legalName: 'Transportadora Horizonte Sul Demo Ltda',
    tradeName: 'Horizonte Frotas Demo',
    taxRegime: 'LUCRO_PRESUMIDO',
    primaryCnae: '4930-2/02',
    representedBrands: [],
    uf: 'SP',
    cep: '01310-100',
    addressStreet: 'Av. Paulista',
    addressNumber: '1500',
    addressDistrict: 'Bela Vista',
    addressCity: 'Sao Paulo',
    phone: '1130009001',
    whatsapp: '11990019001',
    emailGeneral: 'contato@horizonte-demo.local',
    legalRepName: 'Roberto Almeida Demo',
    legalRepRole: 'Diretor de Operacoes',
    brandSubtitle: 'Torre de Controle 360 & Compliance de Frotas',
    users: [
      {
        id: 'usr_demo_9001_admin',
        nome: 'Demo',
        sobrenome: 'Frota',
        email: 'admin.frota@demo.local',
        role: 'ADMIN',
        deveTrocarSenha: false,
      },
      {
        id: 'usr_demo_9001_op',
        nome: 'Operador',
        sobrenome: 'Frota',
        email: 'op.frota@demo.local',
        role: 'OPERATOR',
        deveTrocarSenha: false,
      },
    ],
    sampleFleetVehicles: [
      {
        id: 'veh_demo_9001_01',
        plate: 'DMF1A01',
        renavam: '90010000001',
        uf: 'SP',
        modelName: 'Volvo FH 540 6x4',
      },
      {
        id: 'veh_demo_9001_02',
        plate: 'DMF2B02',
        renavam: '90010000002',
        uf: 'SP',
        modelName: 'Scania R 450 A6x2',
      },
    ],
  },
  {
    empresaId: 9002,
    niche: 'REVENDA_USADOS',
    activeNiches: ['REVENDA_USADOS'],
    primaryNiche: 'REVENDA_USADOS',
    businessProfile: 'GARAGEM_RENAVE',
    cnpj: computeSyntheticCnpj('990020020001'),
    legalName: 'Garagem Recife Seminovos Demo Ltda',
    tradeName: 'Recife Seminovos Demo',
    taxRegime: 'SIMPLES_NACIONAL',
    primaryCnae: '4511-1/02',
    representedBrands: [],
    uf: 'PE',
    cep: '50030-230',
    addressStreet: 'Av. Alfredo Lisboa',
    addressNumber: '420',
    addressDistrict: 'Recife Antigo',
    addressCity: 'Recife',
    phone: '8130009002',
    whatsapp: '81990029002',
    emailGeneral: 'contato@recifeseminovos-demo.local',
    legalRepName: 'Patricia Nogueira Demo',
    legalRepRole: 'Socia-Administradora',
    brandSubtitle: 'Gestao de Patio, Margem Real & RENAVE Usados',
    users: [
      {
        id: 'usr_demo_9002_admin',
        nome: 'Demo',
        sobrenome: 'Revenda',
        email: 'admin.revenda@demo.local',
        role: 'ADMIN',
        deveTrocarSenha: false,
      },
      {
        id: 'usr_demo_9002_op',
        nome: 'Operador',
        sobrenome: 'Revenda',
        email: 'op.revenda@demo.local',
        role: 'OPERATOR',
        deveTrocarSenha: false,
      },
    ],
    sampleGarageVehicles: [
      {
        id: 'gveh_demo_9002_01',
        vinChassi: '9BWZZZ377VT900201',
        plate: 'DMR1A01',
        renavam: '90020000001',
        brand: 'Toyota',
        model: 'Corolla XEi 2.0',
        yearFab: 2023,
        yearModel: 2024,
        color: 'Prata',
        odometerKm: 28500,
        purchaseValueCents: 11800000,
      },
      {
        id: 'gveh_demo_9002_02',
        vinChassi: '9BWZZZ377VT900202',
        plate: 'DMR2B02',
        renavam: '90020000002',
        brand: 'Honda',
        model: 'HR-V EXL 1.5',
        yearFab: 2022,
        yearModel: 2023,
        color: 'Branco',
        odometerKm: 34200,
        purchaseValueCents: 12400000,
      },
    ],
  },
  {
    empresaId: 9003,
    niche: 'CONCESSIONARIA',
    activeNiches: ['CONCESSIONARIA'],
    primaryNiche: 'CONCESSIONARIA',
    businessProfile: 'GARAGEM_RENAVE',
    cnpj: computeSyntheticCnpj('990030030001'),
    legalName: 'Concessionaria Atlantico Motors Demo Ltda',
    tradeName: 'Atlantico Motors Demo',
    taxRegime: 'LUCRO_REAL',
    primaryCnae: '4511-1/01',
    representedBrands: ['Volkswagen', 'Audi'],
    uf: 'PE',
    cep: '51020-001',
    addressStreet: 'Av. Boa Viagem',
    addressNumber: '2800',
    addressDistrict: 'Boa Viagem',
    addressCity: 'Recife',
    phone: '8130009003',
    whatsapp: '81990039003',
    emailGeneral: 'contato@atlanticomotors-demo.local',
    legalRepName: 'Eduardo Vasconcelos Demo',
    legalRepRole: 'Diretor Comercial',
    brandSubtitle: 'Concessionaria — Operacao de Seminovos & RENAVE',
    users: [
      {
        id: 'usr_demo_9003_admin',
        nome: 'Demo',
        sobrenome: 'Concessionaria',
        email: 'admin.concessionaria@demo.local',
        role: 'ADMIN',
        deveTrocarSenha: false,
      },
      {
        id: 'usr_demo_9003_op',
        nome: 'Operador',
        sobrenome: 'Concessionaria',
        email: 'op.concessionaria@demo.local',
        role: 'OPERATOR',
        deveTrocarSenha: false,
      },
    ],
    sampleGarageVehicles: [
      {
        id: 'gveh_demo_9003_01',
        vinChassi: '9BWZZZ377VT900301',
        plate: 'DMC1A01',
        renavam: '90030000001',
        brand: 'Volkswagen',
        model: 'T-Cross Highline 250 TSI',
        yearFab: 2024,
        yearModel: 2024,
        color: 'Cinza Platinum',
        odometerKm: 14200,
        purchaseValueCents: 13200000,
      },
      {
        id: 'gveh_demo_9003_02',
        vinChassi: '9BWZZZ377VT900302',
        plate: 'DMC2B02',
        renavam: '90030000002',
        brand: 'Audi',
        model: 'Q3 Performance Black 2.0',
        yearFab: 2023,
        yearModel: 2024,
        color: 'Preto Mito',
        odometerKm: 19800,
        purchaseValueCents: 24800000,
      },
    ],
  },
];
