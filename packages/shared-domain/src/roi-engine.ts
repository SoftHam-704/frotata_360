import { nicRiskForFine, sneDiscountCents as sneDiscountOfFineCents } from './fine-rules.ts';

export interface OpenFineSnapshot {
  originalAmountCents: number;
  sneDiscount40Eligible: boolean;
  /** Dias restantes para perda do prazo do desconto SNE 40% (opcional). */
  daysToSneDeadline?: number | undefined;
  driverIdentificationPending: boolean;
  /** D-56: cabe indicacao de condutor? null/ausente = sem dado = fora do risco de NIC (contado em nicSemDadoCount). */
  admiteIndicacao?: boolean | null | undefined;
  /** Dias restantes para fim do prazo de indicacao de condutor (evita NIC). */
  daysToDriverIdDeadline?: number | undefined;
}

export interface AuditedSavingsEvent {
  type: 'SNE_DEADLINE_RESCUED' | 'NIC_AVOIDED_BY_NOMINATION';
  avoidedCostCents: number;
}

export interface FleetRiskAndSavingsSummary {
  totalOpenFinesCents: number;
  /** Desconto legal de 40% concedido pelo governo via SNE (referencia informativa; NAO creditado como ganho do software). */
  governmentSneDiscountReferenceCents: number;
  /** Valor de desconto SNE em janela critica (<= criticalDaysThreshold) monitorado por alerta do sistema. */
  sneDeadlineRiskProtectedCents: number;
  /** Exposicao de multa NIC (2x a originaria, CTB 257 par. 8o) so das multas com admiteIndicacao === true. */
  nicPenaltyExposureCents: number;
  /** Multas pendentes de indicacao SEM dado de cabimento: fora de nicPenaltyExposureCents, nunca somadas como zero silencioso. */
  nicSemDadoCount: number;
  /**
   * Maior exposicao monitorada sem dupla contagem:
   * para cada multa, separa o risco de perda de desconto SNE e o risco de NIC sem somar o desconto do governo como ganho garantido.
   */
  totalMonitoredRiskExposureCents: number;
  /** Economia efetivamente comprovada por eventos auditados concluidos dentro da plataforma. */
  measuredAvoidedCostCents: number;
  estimatedMonthlySubscriptionCents: number;
  /** Razao entre economia REALMENTE medida e assinatura mensal (0 ate haver eventos auditados). */
  measuredRoiMultiple: number;
  /** Razao informativa entre risco monitorado (prazo SNE critico + NIC) e assinatura mensal. */
  monitoredRiskCoverageMultiple: number;
}

/**
 * Motor financeiro honesto de frotas (Multas, SNE e NIC):
 * - NAO atribui ao software o desconto de 40% do SNE concedido pelo governo (CTB art. 284).
 * - Separa exposicao de risco monitorada (prazo critico de SNE e risco de NIC por art. 257 par. 8o)
 *   de economia realmente medida e auditada pelo sistema.
 */
export function calculateFleetRiskAndSavings(params: {
  activeVehiclesCount: number;
  pricePerVehicleCents: number;
  minimumMonthlyFeeCents?: number;
  criticalDaysThreshold?: number;
  openFines: OpenFineSnapshot[];
  auditedEvents?: AuditedSavingsEvent[];
}): FleetRiskAndSavingsSummary {
  const minimumFee = params.minimumMonthlyFeeCents ?? 29900; // R$ 299,00 piso minimo
  const criticalDays = params.criticalDaysThreshold ?? 7;
  const estimatedMonthlySubscriptionCents = Math.max(
    minimumFee,
    params.activeVehiclesCount * params.pricePerVehicleCents,
  );

  let totalOpenFinesCents = 0;
  let governmentSneDiscountReferenceCents = 0;
  let sneDeadlineRiskProtectedCents = 0;
  let nicPenaltyExposureCents = 0;
  let nicSemDadoCount = 0;

  for (const fine of params.openFines) {
    totalOpenFinesCents += fine.originalAmountCents;

    const sneDiscountCents = fine.sneDiscount40Eligible
      ? sneDiscountOfFineCents(fine.originalAmountCents)
      : 0;
    governmentSneDiscountReferenceCents += sneDiscountCents;

    const isSneCritical =
      fine.sneDiscount40Eligible &&
      typeof fine.daysToSneDeadline === 'number' &&
      fine.daysToSneDeadline >= 0 &&
      fine.daysToSneDeadline <= criticalDays;

    if (isSneCritical) {
      sneDeadlineRiskProtectedCents += sneDiscountCents;
    }

    if (fine.driverIdentificationPending) {
      // NIC = 2x a multa originaria (CTB art. 257 par. 8o, Lei 14.229/2021); so com cabimento informado (D-56)
      const nicRisk = nicRiskForFine({
        originalCents: fine.originalAmountCents,
        admiteIndicacao: fine.admiteIndicacao,
      });
      if (nicRisk.status === 'RISCO') nicPenaltyExposureCents += nicRisk.nicCents;
      else if (nicRisk.status === 'SEM_DADO') nicSemDadoCount += 1;
    }
  }

  const totalMonitoredRiskExposureCents =
    sneDeadlineRiskProtectedCents + nicPenaltyExposureCents;

  const measuredAvoidedCostCents = (params.auditedEvents ?? []).reduce(
    (acc, ev) => acc + Math.max(0, ev.avoidedCostCents),
    0,
  );

  const measuredRoiMultiple =
    estimatedMonthlySubscriptionCents > 0
      ? Number((measuredAvoidedCostCents / estimatedMonthlySubscriptionCents).toFixed(2))
      : 0;

  const monitoredRiskCoverageMultiple =
    estimatedMonthlySubscriptionCents > 0
      ? Number((totalMonitoredRiskExposureCents / estimatedMonthlySubscriptionCents).toFixed(2))
      : 0;

  return {
    totalOpenFinesCents,
    governmentSneDiscountReferenceCents,
    sneDeadlineRiskProtectedCents,
    nicPenaltyExposureCents,
    nicSemDadoCount,
    totalMonitoredRiskExposureCents,
    measuredAvoidedCostCents,
    estimatedMonthlySubscriptionCents,
    measuredRoiMultiple,
    monitoredRiskCoverageMultiple,
  };
}
