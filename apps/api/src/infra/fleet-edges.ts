import { findSuggestedDriverForVehicleAtPg } from './fleet-repository.ts';
import type { PgPoolLike } from './tenant-schema.ts';

export type DriverEdgeSource = 'LOCAL' | 'MEUDFE' | 'TYRESCONTROL';

export interface SuggestedDriverMatch {
  driverId: string | null;
  driverName: string;
  driverCpf: string;
  phoneWhatsapp: string | null;
  source: DriverEdgeSource;
  sourceBadge: string;
  evidenceRef: string;
}

export interface ExternalFleetEdgePort {
  readonly source: 'MEUDFE' | 'TYRESCONTROL';
  findDriverByPlateAndDate(params: {
    plate: string;
    infractionDateIso: string;
  }): Promise<{
    driverName: string;
    driverCpf: string;
    phoneWhatsapp: string | null;
    evidenceRef: string;
  } | null>;
}

const SOURCE_BADGES: Record<DriverEdgeSource, string> = {
  LOCAL: 'Escala Local',
  MEUDFE: 'Via MDF-e · MeuDFe',
  TYRESCONTROL: 'Via Viagem · TyresControl',
};

/**
 * Auto-sugestao de condutor pelas arestas da SoftHam (ADR-001 rev. 2):
 * 1) Escala local do Frotas 360 (autonomia total para clientes novos);
 * 2) MDF-e autorizado no MeuDFe (read-only opcional);
 * 3) Viagem ativa no TyresControl (read-only opcional).
 */
export async function resolveSuggestedDriverForFinePg(
  pool: PgPoolLike,
  schemaName: string,
  params: {
    vehicleId: string | null;
    plate: string;
    infractionDateIso: string;
    meuDfeEdge?: ExternalFleetEdgePort;
    tyresControlEdge?: ExternalFleetEdgePort;
  },
): Promise<SuggestedDriverMatch | null> {
  if (params.vehicleId) {
    const local = await findSuggestedDriverForVehicleAtPg(
      pool,
      schemaName,
      params.vehicleId,
      params.infractionDateIso,
    );
    if (local) {
      const source = (local.source as DriverEdgeSource) ?? 'LOCAL';
      return {
        driverId: local.driver_id,
        driverName: local.driver_name,
        driverCpf: local.driver_cpf,
        phoneWhatsapp: local.phone_whatsapp,
        source,
        sourceBadge: SOURCE_BADGES[source] ?? SOURCE_BADGES.LOCAL,
        evidenceRef: `assignment:${local.assignment_id}`,
      };
    }
  }

  if (params.meuDfeEdge) {
    const mdfeMatch = await params.meuDfeEdge.findDriverByPlateAndDate({
      plate: params.plate,
      infractionDateIso: params.infractionDateIso,
    });
    if (mdfeMatch) {
      return {
        driverId: null,
        driverName: mdfeMatch.driverName,
        driverCpf: mdfeMatch.driverCpf,
        phoneWhatsapp: mdfeMatch.phoneWhatsapp,
        source: 'MEUDFE',
        sourceBadge: SOURCE_BADGES.MEUDFE,
        evidenceRef: mdfeMatch.evidenceRef,
      };
    }
  }

  if (params.tyresControlEdge) {
    const tyresMatch = await params.tyresControlEdge.findDriverByPlateAndDate({
      plate: params.plate,
      infractionDateIso: params.infractionDateIso,
    });
    if (tyresMatch) {
      return {
        driverId: null,
        driverName: tyresMatch.driverName,
        driverCpf: tyresMatch.driverCpf,
        phoneWhatsapp: tyresMatch.phoneWhatsapp,
        source: 'TYRESCONTROL',
        sourceBadge: SOURCE_BADGES.TYRESCONTROL,
        evidenceRef: tyresMatch.evidenceRef,
      };
    }
  }

  return null;
}
