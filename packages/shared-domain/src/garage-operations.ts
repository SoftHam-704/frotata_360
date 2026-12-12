/**
 * Regra unica de "operacao efetiva" da garagem (H3 do v6, D-68r; adendo 01 §3). Funcoes puras: o modo memoria usa estas; o
 * PostgreSQL usa o fragmento SQL equivalente (`effectiveOpSql` em `renave-dealer-pg.ts`).
 *
 * Efetiva = CONFIRMADA, nao e CANCELAMENTO e nao ha CANCELAMENTO confirmado apontando para ela. Nada e apagado nem
 * reescrito: cancelar e uma operacao nova.
 */

export interface GarageOperationLike {
  id: string;
  status: string;
  operationType: string;
  /** So em CANCELAMENTO: a operacao cancelada. */
  cancelsOperationId?: string | null;
}

/** Id da operacao cancelada -> o cancelamento confirmado que a cancelou. */
export function cancellationsByOperation<T extends GarageOperationLike>(operations: readonly T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const o of operations) {
    if (o.operationType === 'CANCELAMENTO' && o.status === 'CONFIRMADA' && o.cancelsOperationId) out.set(o.cancelsOperationId, o);
  }
  return out;
}

export function isEffectiveOperation(operation: GarageOperationLike, cancelled: ReadonlyMap<string, unknown>): boolean {
  return operation.status === 'CONFIRMADA' && operation.operationType !== 'CANCELAMENTO' && !cancelled.has(operation.id);
}

export function effectiveOperations<T extends GarageOperationLike>(operations: readonly T[]): T[] {
  const cancelled = cancellationsByOperation(operations);
  return operations.filter((o) => isEffectiveOperation(o, cancelled));
}

/** Texto da P4, literal (adendo 01 §6.4): vai na resposta do cancelamento e na tela. */
export const GARAGE_CANCEL_NOTICE =
  'Registro interno. No RENAVE real, o cancelamento depende de procedimento da SENATRAN e da integradora, não previsto na Res. CONTRAN 1.026/2026. A ATPV-e já assinada só se cancela nos casos do art. 29 da Res. 1.027/2026. NF-e: com o contador.';
