import type { BrazilianUf, DemobilizationTrack } from '../../../../packages/shared-domain/src/uf-capabilities.ts';

export type UserRole = 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';

export interface TenantRecord {
  id: string;
  name: string;
  planCode: 'ESSENCIAL' | 'FROTA_360';
  pricePerVehicleCents: number;
  createdAtIso: string;
}

export interface LegalEntityRecord {
  id: string;
  tenantId: string;
  cnpj: string;
  legalName: string;
  uf: BrazilianUf;
  primaryCnae: string;
  secondaryCnaes: string[];
  isIteBodybuilder: boolean;
  certificateStatus: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' | 'MISSING';
  certificateExpiresAtIso: string | null;
}

export interface UserRecord {
  id: string;
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  passwordHash: string;
}

export interface VehicleRecord {
  id: string;
  tenantId: string;
  legalEntityId: string;
  plate: string;
  renavam: string;
  vinChassi: string;
  brandModel: string;
  year: number;
  uf: BrazilianUf;
  odometerKm: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'DEMOBILIZING' | 'SOLD';
  crlvYear: number;
  crlvValid: boolean;
  hasActiveGravame: boolean;
  assignedDriverId: string | null;
  createdAtIso: string;
}

export interface DriverRecord {
  id: string;
  tenantId: string;
  name: string;
  cpf: string;
  cnhNumber: string;
  cnhCategory: string;
  cnhExpiresAtIso: string;
  phone: string;
  active: boolean;
}

export type FineStatus = 'OPEN' | 'DRIVER_NOMINATED' | 'PAID_SNE' | 'PAID_FULL' | 'APPEALING';

export interface TrafficFineRecord {
  id: string;
  tenantId: string;
  vehicleId: string;
  plate: string;
  aitNumber: string;
  issuingAgency: string;
  infractionCode: string;
  description: string;
  infractionDateIso: string;
  sneDeadlineIso: string;
  driverIdDeadlineIso: string;
  originalAmountCents: number;
  sneDiscount40Eligible: boolean;
  /** D-56: cabe indicacao de condutor? ausente/null = sem dado (fora do risco de NIC). */
  admiteIndicacao?: boolean | null;
  /** Origem dos prazos (D-44 c). Ausente = sem origem: nao credita economia (legado em memoria). */
  sneDeadlineSource?: 'NOTIFICACAO' | 'INFORMADO' | 'LEGADO_PADRAO' | null;
  driverIdDeadlineSource?: 'NOTIFICACAO' | 'INFORMADO' | 'LEGADO_PADRAO' | null;
  driverIdentificationPending: boolean;
  nominatedDriverId: string | null;
  nominatedDriverName: string | null;
  status: FineStatus;
  paidAmountCents: number | null;
  paidAtIso: string | null;
  source: 'EFROTAS_WEBHOOK' | 'MANUAL';
  externalEventId: string | null;
  createdAtIso: string;
}

export interface AuditedSavingsRecord {
  id: string;
  tenantId: string;
  fineId: string;
  type: 'SNE_DEADLINE_RESCUED' | 'NIC_AVOIDED_BY_NOMINATION';
  avoidedCostCents: number;
  reason: string;
  recordedAtIso: string;
}

export interface DemobilizationCaseRecord {
  id: string;
  tenantId: string;
  vehicleId: string;
  plate: string;
  vehicleUf: BrazilianUf;
  sellerLegalEntityId: string;
  sellerCnpj: string;
  sellerPrimaryCnae: string;
  recommendedTrack: DemobilizationTrack;
  reason: string;
  dispensesPhysicalEntryInspection: boolean;
  saleNotificationDeadlineDays: number;
  status: 'DRAFT' | 'READY_FOR_DISPATCH' | 'COMPLETED';
  createdAtIso: string;
}

export interface AuditEventRecord {
  id: string;
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  payloadJson: string;
  occurredAtIso: string;
  prevHash: string;
  eventHash: string;
}

export interface DatabaseState {
  tenants: TenantRecord[];
  legalEntities: LegalEntityRecord[];
  users: UserRecord[];
  vehicles: VehicleRecord[];
  drivers: DriverRecord[];
  fines: TrafficFineRecord[];
  auditedSavings: AuditedSavingsRecord[];
  demobilizationCases: DemobilizationCaseRecord[];
  processedWebhookEventIds: string[];
  auditEvents: AuditEventRecord[];
}
