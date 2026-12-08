/**
 * Porta agnostica de integracao RENAVE (Hexagonal Architecture).
 *
 * Conformidade obrigatoria (Res. CONTRAN 1.026/2026):
 * - A SoftHam NAO opera como integradora RENAVE credenciada (Anexo 1.3.2).
 * - Esta porta permite conectar simultaneamente >= 2 integradores parceiros
 *   credenciados e o ambiente gratuito SERPRO Renave-WS Homologacao,
 *   garantindo portabilidade operacional muito abaixo do teto legal de 60 dias.
 */

export type RenaveProviderId = 'serpro-homolog' | 'partner-a' | 'partner-b';

export interface RenaveVehicleStockEntryInput {
  idempotencyKey: string;
  tenantId: string;
  dealerCnpj: string;
  plate: string;
  renavam: string;
  vinChassi: string;
  nfeAccessKey: string;
  odometerKm: number;
  purchaseValueCents: number;
}

export interface RenaveVehicleStockExitInput {
  idempotencyKey: string;
  tenantId: string;
  dealerCnpj: string;
  stockEntryProtocol: string;
  buyerDocument: string; // CPF (11) ou CNPJ (14)
  buyerName: string;
  buyerEmail: string;
  nfeExitAccessKey: string;
  saleValueCents: number;
}

export interface RenaveOperationResult {
  provider: RenaveProviderId;
  protocolId: string;
  status: 'ACCEPTED' | 'PENDING_CONFIRMATION' | 'COMPLETED';
  occurredAtIso: string;
  rawReference?: string;
}

export interface RenaveHealthStatus {
  provider: RenaveProviderId;
  healthy: boolean;
  latencyMs: number;
  checkedAtIso: string;
}

export interface RenavePartnerPort {
  readonly providerId: RenaveProviderId;
  checkHealth(): Promise<RenaveHealthStatus>;
  registerUsedStockEntry(input: RenaveVehicleStockEntryInput): Promise<RenaveOperationResult>;
  registerUsedStockExit(input: RenaveVehicleStockExitInput): Promise<RenaveOperationResult>;
  cancelStockOperation(params: {
    idempotencyKey: string;
    dealerCnpj: string;
    protocolId: string;
    reason: string;
  }): Promise<RenaveOperationResult>;
}
