/**
 * Contratos da API SERPRO e-Frotas (https://efrotas.estaleiro.serpro.gov.br/efrotas/api/)
 * Observacao critica de SLA: webhooks devem responder HTTP 200 em <1 segundo;
 * falhas sao reenviadas pelo SERPRO apenas na janela diaria das 23h.
 */

export type EfrotasWebhookEventType =
  | 'NOVA_INFRACAO_RENAINF'
  | 'ATUALIZACAO_SNE'
  | 'ATUALIZACAO_CRLV_E'
  | 'NOVA_RESTRICAO_RENAJUD'
  | 'ATUALIZACAO_GRAVAME'
  | 'NOVO_RECALL';

export interface EfrotasWebhookEnvelope {
  eventId: string;
  eventType: EfrotasWebhookEventType;
  occurredAtIso: string;
  cnpjProprietario: string;
  placa: string;
  renavam: string;
  payload: Record<string, unknown>;
}

export interface EfrotasVehicleSummary {
  placa: string;
  renavam: string;
  chassi: string;
  uf: string;
  marcaModelo: string;
  anoFabricacao: number;
  anoModelo: number;
  exercicioLicenciamento: number;
  possuiRestricaoBloqueante: boolean;
  possuiGravameAtivo: boolean;
  possuiRecallPendente: boolean;
}

export interface EfrotasFineRecord {
  numeroAit: string;
  placa: string;
  codigoInfracao: string;
  descricaoInfracao: string;
  dataHoraInfracaoIso: string;
  dataVencimentoIso: string;
  prazoIndicacaoCondutorIso?: string;
  valorOriginalCentavos: number;
  elegivelDescontoSne40: boolean;
  valorComDescontoSneCentavos?: number;
}

/**
 * Tabela oficial de referencia Portaria SENATRAN n. 417/2026 (em centavos BRL)
 * para transparencia de custos operacionais e repasse em fatura.
 */
export const SERPRO_TARIFF_2026_CENTS = {
  RENAVE_ENTRY_OR_EXIT: 548,
  EFROTAS_QUERY_MIN: 32,
  EFROTAS_QUERY_MAX: 45,
  EFROTAS_PUSH_EVENT_MIN: 79,
  EFROTAS_PUSH_EVENT_MAX: 112,
  CRLV_QR_VALIDATION_MIN: 28,
  CRLV_QR_VALIDATION_MAX: 41,
  DIGITAL_SALE: 628,
  SALE_NOTICE: 414,
} as const;
