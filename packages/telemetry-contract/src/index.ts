/**
 * Contratos de Ingestao de Telemetria e Rastreadores GPS — SoftHam Frotas 360
 * Arquitetura agnostica a hardware e a plataformas de rastreamento terceiras.
 */

export type TelemetryProviderKind =
  | 'HARDWARE_GATEWAY_SUNTECH'
  | 'HARDWARE_GATEWAY_TELTONIKA'
  | 'HARDWARE_GATEWAY_QUECLINK'
  | 'PLATFORM_WEBHOOK_TRACCAR'
  | 'PLATFORM_WEBHOOK_SASCAR'
  | 'PLATFORM_WEBHOOK_COBLI'
  | 'PLATFORM_WEBHOOK_AUTOTRAC'
  | 'PLATFORM_WEBHOOK_GENERIC';

export type TelemetryEventKind =
  | 'POSITION_HEARTBEAT'
  | 'IGNITION_ON'
  | 'IGNITION_OFF'
  | 'GEOFENCE_ENTER'
  | 'GEOFENCE_EXIT'
  | 'OVERSPEED'
  | 'HARSH_BRAKING'
  | 'POWER_DISCONNECT'
  | 'SOS_PANIC';

export interface TelemetryPointInput {
  /** Identificador unico do pacote no rastreador ou plataforma para idempotencia */
  packetId: string;
  /** IMEI (15 digitos) ou serial unico cadastrado em telemetry_devices */
  deviceSerial: string;
  /** Placa opcional para correlacao secundaria (normalizada Mercosul) */
  plate?: string;
  /** Data/hora UTC de captura no modulo GNSS (ISO-8601) */
  capturedAtUtc: string;
  latitude: number;
  longitude: number;
  speedKmh: number;
  headingDeg?: number;
  odometerKm?: number;
  ignitionOn: boolean;
  batteryVolts?: number;
  satellites?: number;
  eventKind: TelemetryEventKind;
  driverIdentifierToken?: string; // iButton / RFID / cracha opcional
  geofenceCode?: string;
}

export interface TelemetryBatchIngestRequest {
  provider: TelemetryProviderKind;
  sentAtUtc: string;
  points: TelemetryPointInput[];
}

export interface TelemetryBatchIngestResponse {
  batchId: string;
  acceptedCount: number;
  duplicatedCount: number;
  rejectedCount: number;
  rejectedItems?: Array<{ packetId: string; reason: string }>;
}

/**
 * Resultado de correlacao de telemetria para reforcar prova de condutor (NIC)
 * ou contestacao de multa RENAINF/SNE.
 */
export interface FineTelemetryCorroboration {
  vehicleId: string;
  plate: string;
  infractionOccurredAtUtc: string;
  matchedPoint?: {
    capturedAtUtc: string;
    timeDeltaSeconds: number;
    latitude: number;
    longitude: number;
    speedKmh: number;
    ignitionOn: boolean;
    distanceMetersFromInfraction?: number;
  };
  allocatedDriverAtTimestamp?: {
    driverId: string;
    fullName: string;
    source: 'VEHICLE_ASSIGNMENT' | 'DRIVER_RFID_TOKEN';
  };
  evidenceConfidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'NO_SIGNAL';
}
