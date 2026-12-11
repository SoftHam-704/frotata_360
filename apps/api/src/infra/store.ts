import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditEventRecord,
  AuditedSavingsRecord,
  DatabaseState,
  DemobilizationCaseRecord,
  DriverRecord,
  LegalEntityRecord,
  TrafficFineRecord,
  UserRecord,
  VehicleRecord,
} from '../domain/types.ts';
import {
  evaluateNicAvoidedCredit,
  evaluateSneCredit,
} from '../../../../packages/shared-domain/src/fine-rules.ts';
import { computeAuditHash, hashPassword } from './security.ts';

function addDaysIso(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

function createInitialSeedState(): DatabaseState {
  const nowIso = new Date().toISOString();
  const tenantId = 'tnt_softham_demo';

  const legalEntityFleet: LegalEntityRecord = {
    id: 'le_transportadora',
    tenantId,
    cnpj: '12345678000195',
    legalName: 'Transportadora Modelo Brasil Ltda',
    uf: 'SP',
    primaryCnae: '4930202',
    secondaryCnaes: [],
    isIteBodybuilder: false,
    certificateStatus: 'VALID',
    certificateExpiresAtIso: addDaysIso(145),
  };

  const legalEntityDealer: LegalEntityRecord = {
    id: 'le_seminovos',
    tenantId,
    cnpj: '12345678000276',
    legalName: 'Modelo Seminovos e Consignacao Ltda',
    uf: 'SP',
    primaryCnae: '4511102',
    secondaryCnaes: ['4512902'],
    isIteBodybuilder: false,
    certificateStatus: 'VALID',
    certificateExpiresAtIso: addDaysIso(92),
  };

  const adminUser: UserRecord = {
    id: 'usr_admin_demo',
    tenantId,
    name: 'Gestor de Frota (Demo)',
    email: 'admin@frotas360.local',
    role: 'ADMIN',
    passwordHash: hashPassword('Frotas@2026'),
  };

  const drivers: DriverRecord[] = [
    {
      id: 'drv_001',
      tenantId,
      name: 'Carlos Eduardo Mendes',
      cpf: '32165498701',
      cnhNumber: '04829173654',
      cnhCategory: 'AE',
      cnhExpiresAtIso: addDaysIso(18),
      phone: '11988776655',
      active: true,
    },
    {
      id: 'drv_002',
      tenantId,
      name: 'Fernanda Aparecida Silva',
      cpf: '45678912302',
      cnhNumber: '09182736455',
      cnhCategory: 'D',
      cnhExpiresAtIso: addDaysIso(240),
      phone: '11977665544',
      active: true,
    },
    {
      id: 'drv_003',
      tenantId,
      name: 'Ricardo Oliveira Costa',
      cpf: '78912345603',
      cnhNumber: '06543219876',
      cnhCategory: 'E',
      cnhExpiresAtIso: addDaysIso(-5),
      phone: '19991122334',
      active: true,
    },
  ];

  const vehicles: VehicleRecord[] = [
    {
      id: 'veh_001',
      tenantId,
      legalEntityId: legalEntityFleet.id,
      plate: 'FTR1A26',
      renavam: '01234567891',
      vinChassi: '9BWZZZ377VT004251',
      brandModel: 'Volvo FH 540 6x4',
      year: 2024,
      uf: 'SP',
      odometerKm: 184200,
      status: 'ACTIVE',
      crlvYear: 2026,
      crlvValid: true,
      hasActiveGravame: false,
      assignedDriverId: 'drv_001',
      createdAtIso: nowIso,
    },
    {
      id: 'veh_002',
      tenantId,
      legalEntityId: legalEntityFleet.id,
      plate: 'SHM4B88',
      renavam: '09876543212',
      vinChassi: '9BM958461RB118902',
      brandModel: 'Mercedes-Benz Actros 2651',
      year: 2023,
      uf: 'PR',
      odometerKm: 241500,
      status: 'ACTIVE',
      crlvYear: 2026,
      crlvValid: true,
      hasActiveGravame: true,
      assignedDriverId: 'drv_002',
      createdAtIso: nowIso,
    },
    {
      id: 'veh_003',
      tenantId,
      legalEntityId: legalEntityDealer.id,
      plate: 'LOG7C40',
      renavam: '05647382910',
      vinChassi: '93Y4SRD64PJ552019',
      brandModel: 'Fiat Ducato Cargo 2.2',
      year: 2022,
      uf: 'SP',
      odometerKm: 129400,
      status: 'DEMOBILIZING',
      crlvYear: 2025,
      crlvValid: false,
      hasActiveGravame: false,
      assignedDriverId: 'drv_003',
      createdAtIso: nowIso,
    },
  ];

  const fines: TrafficFineRecord[] = [
    {
      id: 'fin_001',
      tenantId,
      vehicleId: 'veh_001',
      plate: 'FTR1A26',
      aitNumber: 'PRF-2026-0098412',
      issuingAgency: 'PRF - Policia Rodoviaria Federal',
      infractionCode: '746-30',
      description: 'Transitar em velocidade superior a maxima permitida entre 20% e 50%',
      infractionDateIso: addDaysIso(-12),
      sneDeadlineIso: addDaysIso(4),
      driverIdDeadlineIso: addDaysIso(5),
      originalAmountCents: 19523,
      sneDiscount40Eligible: true,
      driverIdentificationPending: true,
      nominatedDriverId: null,
      nominatedDriverName: null,
      status: 'OPEN',
      paidAmountCents: null,
      paidAtIso: null,
      source: 'EFROTAS_WEBHOOK',
      externalEventId: 'evt_seed_001',
      createdAtIso: nowIso,
    },
    {
      id: 'fin_002',
      tenantId,
      vehicleId: 'veh_002',
      plate: 'SHM4B88',
      aitNumber: 'DER-PR-2026-441092',
      issuingAgency: 'DER-PR',
      infractionCode: '605-03',
      description: 'Avancar o sinal vermelho do semaforo - fiscalizacao eletronica',
      infractionDateIso: addDaysIso(-8),
      sneDeadlineIso: addDaysIso(6),
      driverIdDeadlineIso: addDaysIso(9),
      originalAmountCents: 29347,
      sneDiscount40Eligible: true,
      driverIdentificationPending: true,
      nominatedDriverId: null,
      nominatedDriverName: null,
      status: 'OPEN',
      paidAmountCents: null,
      paidAtIso: null,
      source: 'EFROTAS_WEBHOOK',
      externalEventId: 'evt_seed_002',
      createdAtIso: nowIso,
    },
    {
      id: 'fin_003',
      tenantId,
      vehicleId: 'veh_003',
      plate: 'LOG7C40',
      aitNumber: 'CET-SP-2026-773219',
      issuingAgency: 'Prefeitura de Sao Paulo / CET',
      infractionCode: '574-63',
      description: 'Transitar em local/horario nao permitido pela regulamentacao (rodizio)',
      infractionDateIso: addDaysIso(-4),
      sneDeadlineIso: addDaysIso(22),
      driverIdDeadlineIso: addDaysIso(16),
      originalAmountCents: 13016,
      sneDiscount40Eligible: true,
      driverIdentificationPending: false,
      nominatedDriverId: 'drv_003',
      nominatedDriverName: 'Ricardo Oliveira Costa',
      status: 'DRIVER_NOMINATED',
      paidAmountCents: null,
      paidAtIso: null,
      source: 'EFROTAS_WEBHOOK',
      externalEventId: 'evt_seed_003',
      createdAtIso: nowIso,
    },
  ];

  const genesisPayload = JSON.stringify({
    note: 'Inicializacao do banco local SoftHam Frotas 360',
  });
  const genesisEvent: AuditEventRecord = {
    id: 'aud_0001',
    tenantId,
    actorUserId: 'system',
    action: 'TENANT_BOOTSTRAP',
    entityType: 'tenant',
    entityId: tenantId,
    payloadJson: genesisPayload,
    occurredAtIso: nowIso,
    prevHash: 'GENESIS',
    eventHash: computeAuditHash({
      tenantId,
      actorUserId: 'system',
      action: 'TENANT_BOOTSTRAP',
      entityType: 'tenant',
      entityId: tenantId,
      payloadJson: genesisPayload,
      occurredAtIso: nowIso,
      prevHash: 'GENESIS',
    }),
  };

  return {
    tenants: [
      {
        id: tenantId,
        name: 'Grupo Modelo Transportes (Demo Local)',
        planCode: 'FROTA_360',
        pricePerVehicleCents: 2490,
        createdAtIso: nowIso,
      },
    ],
    legalEntities: [legalEntityFleet, legalEntityDealer],
    users: [adminUser],
    vehicles,
    drivers,
    fines,
    auditedSavings: [],
    demobilizationCases: [],
    processedWebhookEventIds: ['evt_seed_001', 'evt_seed_002', 'evt_seed_003'],
    auditEvents: [genesisEvent],
  };
}

export class FrotasStore {
  private readonly filePath: string;
  private state: DatabaseState;

  constructor(dataDir?: string) {
    const resolvedDir = dataDir ?? process.env.LOCAL_DATA_DIR ?? path.resolve(process.cwd(), '.data');
    fs.mkdirSync(resolvedDir, { recursive: true });
    this.filePath = path.join(resolvedDir, 'frotas360-db.json');

    if (fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      this.state = JSON.parse(raw) as DatabaseState;
    } else {
      this.state = createInitialSeedState();
      this.persist();
    }
  }

  private persist(): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getDataFilePath(): string {
    return this.filePath;
  }

  findUserByEmail(email: string): UserRecord | undefined {
    const normalized = email.trim().toLowerCase();
    return this.state.users.find((u) => u.email.toLowerCase() === normalized);
  }

  getTenant(tenantId: string) {
    return this.state.tenants.find((t) => t.id === tenantId);
  }

  listLegalEntities(tenantId: string): LegalEntityRecord[] {
    return this.state.legalEntities.filter((e) => e.tenantId === tenantId);
  }

  listVehicles(tenantId: string): VehicleRecord[] {
    return this.state.vehicles.filter((v) => v.tenantId === tenantId);
  }

  findVehicleByPlate(tenantId: string, plate: string): VehicleRecord | undefined {
    return this.state.vehicles.find((v) => v.tenantId === tenantId && v.plate === plate);
  }

  createVehicle(record: Omit<VehicleRecord, 'id' | 'createdAtIso'>, actorUserId: string): VehicleRecord {
    const created: VehicleRecord = {
      ...record,
      id: `veh_${crypto.randomBytes(4).toString('hex')}`,
      createdAtIso: new Date().toISOString(),
    };
    this.state.vehicles.unshift(created);
    this.appendAudit(record.tenantId, actorUserId, 'VEHICLE_CREATED', 'vehicle', created.id, {
      plate: created.plate,
      renavam: created.renavam,
      uf: created.uf,
    });
    this.persist();
    return created;
  }

  listDrivers(tenantId: string): DriverRecord[] {
    return this.state.drivers.filter((d) => d.tenantId === tenantId);
  }

  createDriver(record: Omit<DriverRecord, 'id'>, actorUserId: string): DriverRecord {
    const created: DriverRecord = {
      ...record,
      id: `drv_${crypto.randomBytes(4).toString('hex')}`,
    };
    this.state.drivers.unshift(created);
    this.appendAudit(record.tenantId, actorUserId, 'DRIVER_CREATED', 'driver', created.id, {
      name: created.name,
      cnhCategory: created.cnhCategory,
      cnhExpiresAtIso: created.cnhExpiresAtIso,
    });
    this.persist();
    return created;
  }

  listFines(tenantId: string): TrafficFineRecord[] {
    return this.state.fines.filter((f) => f.tenantId === tenantId);
  }

  listAuditedSavings(tenantId: string): AuditedSavingsRecord[] {
    return this.state.auditedSavings.filter((s) => s.tenantId === tenantId);
  }

  hasProcessedWebhook(eventId: string): boolean {
    return this.state.processedWebhookEventIds.includes(eventId);
  }

  createFine(
    record: Omit<TrafficFineRecord, 'id' | 'createdAtIso'>,
    actorUserId: string,
  ): TrafficFineRecord {
    const created: TrafficFineRecord = {
      ...record,
      id: `fin_${crypto.randomBytes(4).toString('hex')}`,
      createdAtIso: new Date().toISOString(),
    };
    this.state.fines.unshift(created);
    if (record.externalEventId) {
      this.state.processedWebhookEventIds.push(record.externalEventId);
    }
    this.appendAudit(record.tenantId, actorUserId, 'FINE_REGISTERED', 'fine', created.id, {
      aitNumber: created.aitNumber,
      plate: created.plate,
      originalAmountCents: created.originalAmountCents,
      source: created.source,
    });
    this.persist();
    return created;
  }

  nominateDriverForFine(params: {
    tenantId: string;
    fineId: string;
    driverId: string;
    actorUserId: string;
  }): { fine: TrafficFineRecord; savingsRecorded: AuditedSavingsRecord | null } {
    const fine = this.state.fines.find(
      (f) => f.tenantId === params.tenantId && f.id === params.fineId,
    );
    if (!fine) throw new Error('Multa nao encontrada para este tenant.');

    const driver = this.state.drivers.find(
      (d) => d.tenantId === params.tenantId && d.id === params.driverId,
    );
    if (!driver) throw new Error('Condutor nao encontrado para este tenant.');

    // D-52 (a): o clique do gestor registra a indicacao mas NAO credita economia (so o aceite do proprio condutor, no
    // prazo de fonte e com admiteIndicacao = true credita, em public-zero-app-pg.ts). Regra = funcao unica do dominio.
    const nicCredit = evaluateNicAvoidedCredit({
      originalCents: fine.originalAmountCents,
      admiteIndicacao: fine.admiteIndicacao,
      nominationDeadline: { at: fine.driverIdDeadlineIso, source: fine.driverIdDeadlineSource ?? null },
      acceptance: { by: 'GESTOR', atMs: Date.now() },
    });

    fine.nominatedDriverId = driver.id;
    fine.nominatedDriverName = driver.name;
    fine.driverIdentificationPending = false;
    if (fine.status === 'OPEN') {
      fine.status = 'DRIVER_NOMINATED';
    }

    let savingsRecorded: AuditedSavingsRecord | null = null;
    if (nicCredit.creditavel) {
      savingsRecorded = {
        id: `sav_${crypto.randomBytes(4).toString('hex')}`,
        tenantId: params.tenantId,
        fineId: fine.id,
        type: 'NIC_AVOIDED_BY_NOMINATION',
        avoidedCostCents: nicCredit.valorCents,
        reason: `Condutor ${driver.name} indicado antes do prazo (${fine.driverIdDeadlineIso.slice(0, 10)}), evitando multa NIC (CTB art. 257 par. 8o).`,
        recordedAtIso: new Date().toISOString(),
      };
      this.state.auditedSavings.unshift(savingsRecorded);
    }

    this.appendAudit(params.tenantId, params.actorUserId, 'FINE_DRIVER_NOMINATED', 'fine', fine.id, {
      aitNumber: fine.aitNumber,
      driverId: driver.id,
      driverName: driver.name,
      nicAvoidedCents: savingsRecorded?.avoidedCostCents ?? 0,
      economyCreditReason: nicCredit.motivo,
    });
    this.persist();
    return { fine, savingsRecorded };
  }

  payFineWithSne(params: {
    tenantId: string;
    fineId: string;
    actorUserId: string;
  }): { fine: TrafficFineRecord; savingsRecorded: AuditedSavingsRecord | null } {
    const fine = this.state.fines.find(
      (f) => f.tenantId === params.tenantId && f.id === params.fineId,
    );
    if (!fine) throw new Error('Multa nao encontrada para este tenant.');
    if (fine.status === 'PAID_SNE' || fine.status === 'PAID_FULL') {
      throw new Error('Esta multa ja foi liquidada.');
    }

    const nowMs = Date.now();
    const deadlineMs = new Date(fine.sneDeadlineIso).getTime();
    const daysRemaining = Math.ceil((deadlineMs - nowMs) / (24 * 60 * 60 * 1000));
    const eligibleNow = fine.sneDiscount40Eligible && deadlineMs >= nowMs;
    const sneCredit = evaluateSneCredit({
      originalCents: fine.originalAmountCents,
      sneEligible: fine.sneDiscount40Eligible,
      sneDeadline: { at: fine.sneDeadlineIso, source: fine.sneDeadlineSource ?? null },
      paidWithDiscountAtMs: eligibleNow ? nowMs : null,
    });

    const discountCents = eligibleNow ? Math.round(fine.originalAmountCents * 0.4) : 0;
    fine.paidAmountCents = fine.originalAmountCents - discountCents;
    fine.paidAtIso = new Date().toISOString();
    fine.status = eligibleNow ? 'PAID_SNE' : 'PAID_FULL';

    // D-52 (a): so credita com elegibilidade confirmada, prazo de fonte e pagamento com desconto ate o vencimento
    let savingsRecorded: AuditedSavingsRecord | null = null;
    if (sneCredit.creditavel) {
      savingsRecorded = {
        id: `sav_${crypto.randomBytes(4).toString('hex')}`,
        tenantId: params.tenantId,
        fineId: fine.id,
        type: 'SNE_DEADLINE_RESCUED',
        avoidedCostCents: sneCredit.valorCents,
        reason: `Pagamento SNE liquidado com ${daysRemaining} dia(s) restante(s) apos alerta de janela critica.`,
        recordedAtIso: new Date().toISOString(),
      };
      this.state.auditedSavings.unshift(savingsRecorded);
    }

    this.appendAudit(params.tenantId, params.actorUserId, 'FINE_PAID', 'fine', fine.id, {
      aitNumber: fine.aitNumber,
      status: fine.status,
      paidAmountCents: fine.paidAmountCents,
      sneDiscountAppliedCents: discountCents,
      creditedToAppAlertCents: savingsRecorded?.avoidedCostCents ?? 0,
      economyCreditReason: sneCredit.motivo,
    });
    this.persist();
    return { fine, savingsRecorded };
  }

  listDemobilizationCases(tenantId: string): DemobilizationCaseRecord[] {
    return this.state.demobilizationCases.filter((c) => c.tenantId === tenantId);
  }

  createDemobilizationCase(
    record: Omit<DemobilizationCaseRecord, 'id' | 'createdAtIso'>,
    actorUserId: string,
  ): DemobilizationCaseRecord {
    const created: DemobilizationCaseRecord = {
      ...record,
      id: `dmb_${crypto.randomBytes(4).toString('hex')}`,
      createdAtIso: new Date().toISOString(),
    };
    this.state.demobilizationCases.unshift(created);
    this.appendAudit(
      record.tenantId,
      actorUserId,
      'DEMOBILIZATION_CASE_CREATED',
      'demobilization',
      created.id,
      {
        plate: created.plate,
        track: created.recommendedTrack,
        vehicleUf: created.vehicleUf,
      },
    );
    this.persist();
    return created;
  }

  listAuditEvents(tenantId: string): AuditEventRecord[] {
    return this.state.auditEvents.filter((e) => e.tenantId === tenantId);
  }

  verifyAuditChain(tenantId: string): { valid: boolean; checkedCount: number; brokenAtId: string | null } {
    const events = this.listAuditEvents(tenantId);
    let expectedPrev = 'GENESIS';
    for (const ev of events) {
      if (ev.prevHash !== expectedPrev) {
        return { valid: false, checkedCount: events.length, brokenAtId: ev.id };
      }
      const recomputed = computeAuditHash({
        tenantId: ev.tenantId,
        actorUserId: ev.actorUserId,
        action: ev.action,
        entityType: ev.entityType,
        entityId: ev.entityId,
        payloadJson: ev.payloadJson,
        occurredAtIso: ev.occurredAtIso,
        prevHash: ev.prevHash,
      });
      if (recomputed !== ev.eventHash) {
        return { valid: false, checkedCount: events.length, brokenAtId: ev.id };
      }
      expectedPrev = ev.eventHash;
    }
    return { valid: true, checkedCount: events.length, brokenAtId: null };
  }

  private appendAudit(
    tenantId: string,
    actorUserId: string,
    action: string,
    entityType: string,
    entityId: string,
    payload: Record<string, unknown>,
  ): AuditEventRecord {
    const tenantEvents = this.listAuditEvents(tenantId);
    const prevHash = tenantEvents.length > 0 ? tenantEvents[tenantEvents.length - 1]?.eventHash ?? 'GENESIS' : 'GENESIS';
    const occurredAtIso = new Date().toISOString();
    const payloadJson = JSON.stringify(payload);
    const event: AuditEventRecord = {
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      tenantId,
      actorUserId,
      action,
      entityType,
      entityId,
      payloadJson,
      occurredAtIso,
      prevHash,
      eventHash: computeAuditHash({
        tenantId,
        actorUserId,
        action,
        entityType,
        entityId,
        payloadJson,
        occurredAtIso,
        prevHash,
      }),
    };
    this.state.auditEvents.push(event);
    return event;
  }
}
