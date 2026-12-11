import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  UF_CAPABILITIES_2026,
  decideDemobilizationTrack,
  DEFAULT_SALE_NOTIFICATION_DAYS,
} from '../../packages/shared-domain/src/uf-capabilities.ts';
import { calculateFleetRiskAndSavings } from '../../packages/shared-domain/src/roi-engine.ts';
import {
  normalizePlate,
  normalizeRenavam,
  normalizeCnpj,
  normalizeCpf,
} from '../../packages/shared-domain/src/value-objects/br-identifiers.ts';
import { mapRenave422Error } from '../../packages/renave-contract/src/error-mapper.ts';
import { SERPRO_TARIFF_2026_CENTS } from '../../packages/efrotas-contract/src/index.ts';

describe('Matriz de Compliance CONTRAN 2026 — Camada 1 (Regras de Dominio e Contrato)', () => {
  it('CT-01 & CT-18: Revenda elegivel em UF ativa RENAVE (SP) usa Trilha RENAVE e dispensa vistoria fisica de entrada (Res. 1.032/2026)', () => {
    const decision = decideDemobilizationTrack({
      vehicleUf: 'SP',
      sellerPrimaryCnae: '45.11-1/02',
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });

    assert.equal(decision.track, 'RENAVE_PARTNER');
    assert.equal(decision.dispensesPhysicalEntryInspection, true);
  });

  it('CT-02: Transportadora / frota circulante sem CNAE de comercio (Art. 7o Res. 1.026/2026) roteia automaticamente para ATPV-e Digital', () => {
    const decision = decideDemobilizationTrack({
      vehicleUf: 'SP',
      sellerPrimaryCnae: '49.30-2/02',
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });

    assert.equal(decision.track, 'ATPV_E_DIGITAL');
    assert.equal(decision.dispensesPhysicalEntryInspection, false);
    assert.match(decision.reason, /Art\. 7o/i);
  });

  it('CT-02B: Consignacao (4512-9/02) e ITE com CNAE secundario sao elegiveis; intermediacao generica (7490-1/04) e bloqueada', () => {
    const consignment = decideDemobilizationTrack({
      vehicleUf: 'SP',
      sellerPrimaryCnae: '45.12-9/02',
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });
    assert.equal(consignment.track, 'RENAVE_PARTNER');

    const rejectedBroker = decideDemobilizationTrack({
      vehicleUf: 'SP',
      sellerPrimaryCnae: '74.90-1/04',
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });
    assert.equal(rejectedBroker.track, 'ATPV_E_DIGITAL');
    assert.match(rejectedBroker.reason, /7490104/);
    assert.match(rejectedBroker.reason, /4512-9\/02/);

    const iteSecondary = decideDemobilizationTrack({
      vehicleUf: 'PR',
      sellerPrimaryCnae: '29.30-1/01',
      sellerSecondaryCnaes: ['45.11-1/04'],
      isIteBodybuilder: true,
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });
    assert.equal(iteSecondary.track, 'RENAVE_PARTNER');
    assert.equal(DEFAULT_SALE_NOTIFICATION_DAYS, 30);
  });

  it('CT-03 & CT-04: Mapa das 27 UFs respeita exatamente 11 ativas, 3 em homologacao e 13 nao aderidas, roteando BA e RJ para ATPV-e', () => {
    const allUfs = Object.values(UF_CAPABILITIES_2026);
    assert.equal(allUfs.length, 27);

    const activeCount = allUfs.filter((u) => u.renaveUsedStatus === 'ACTIVE').length;
    const homologCount = allUfs.filter((u) => u.renaveUsedStatus === 'HOMOLOGATION').length;
    const notAdheredCount = allUfs.filter((u) => u.renaveUsedStatus === 'NOT_ADHERED').length;

    assert.equal(activeCount, 11);
    assert.equal(homologCount, 3);
    assert.equal(notAdheredCount, 13);

    const baDecision = decideDemobilizationTrack({
      vehicleUf: 'BA',
      sellerPrimaryCnae: '4511102',
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });
    const rjDecision = decideDemobilizationTrack({
      vehicleUf: 'RJ',
      sellerPrimaryCnae: '4511102',
      hasActiveFinancingGravame: false,
      isCertificateExpired: false,
    });

    assert.equal(baDecision.track, 'ATPV_E_DIGITAL');
    assert.equal(rjDecision.track, 'ATPV_E_DIGITAL');
  });

  it('CT-07: Certificado digital e-CNPJ vencido bloqueia imediatamente qualquer operacao (Art. 30 Res. 1.026/2026)', () => {
    assert.throws(
      () =>
        decideDemobilizationTrack({
          vehicleUf: 'MG',
          sellerPrimaryCnae: '4511102',
          hasActiveFinancingGravame: false,
          isCertificateExpired: true,
        }),
      /Art\. 30/,
    );
  });

  it('CT-14: Gravame de financiamento ativo bloqueia transferencia (Circular SENATRAN n. 2/2026)', () => {
    assert.throws(
      () =>
        decideDemobilizationTrack({
          vehicleUf: 'PR',
          sellerPrimaryCnae: '4511102',
          hasActiveFinancingGravame: true,
          isCertificateExpired: false,
        }),
      /Circular SENATRAN 2\/2026/,
    );
  });

  it('CT-15: Tradutor HTTP 422 do Renave-WS preserva mensagemParaUsuarioFinal e orienta acao corretiva', () => {
    const gravameErr = mapRenave422Error({
      codigo: '422-GRV',
      mensagemParaUsuarioFinal: 'Veiculo possui gravame de alienacao fiduciaria ativo.',
    });
    assert.equal(gravameErr.code, '422-GRV');
    assert.equal(gravameErr.retryable, false);
    assert.match(gravameErr.actionHint, /Circular SENATRAN 2\/2026/);

    const certErr = mapRenave422Error({
      mensagemParaUsuarioFinal: 'Certificado e-CNPJ expirado para este estabelecimento.',
    });
    assert.equal(certErr.code, 'RENAVE_CERT_INVALID');
    assert.match(certErr.actionHint, /Art\. 30/);

    const nfeErr = mapRenave422Error({
      mensagemParaUsuarioFinal: 'Chave da NF-e nao corresponde ao chassi informado.',
    });
    assert.equal(nfeErr.code, 'RENAVE_NFE_MISMATCH');
    assert.match(nfeErr.actionHint, /44 digitos/);
  });

  it('CT-21: Motor financeiro separa referencia legal SNE 40%, risco de prazo critico, exposicao NIC e economia medida real', () => {
    const summary = calculateFleetRiskAndSavings({
      activeVehiclesCount: 35,
      pricePerVehicleCents: 2129,
      criticalDaysThreshold: 7,
      openFines: [
        { originalAmountCents: 29347, sneDiscount40Eligible: true, daysToSneDeadline: 3, driverIdentificationPending: true, admiteIndicacao: true },
        { originalAmountCents: 19523, sneDiscount40Eligible: true, daysToSneDeadline: 20, driverIdentificationPending: true, admiteIndicacao: true },
        { originalAmountCents: 13016, sneDiscount40Eligible: true, daysToSneDeadline: 25, driverIdentificationPending: false },
        { originalAmountCents: 88041, sneDiscount40Eligible: true, daysToSneDeadline: 5, driverIdentificationPending: false },
      ],
      auditedEvents: [
        { type: 'NIC_AVOIDED_BY_NOMINATION', avoidedCostCents: 29347 },
      ],
    });

    assert.equal(summary.totalOpenFinesCents, 149927);
    assert.equal(summary.governmentSneDiscountReferenceCents, 59970);
    assert.equal(summary.sneDeadlineRiskProtectedCents, 46955);
    // T1/D-43: NIC = 2x a multa originaria (CTB art. 257 par. 8o, redacao da Lei 14.229/2021), nao 1x.
    // (29347 + 19523) x 2 = 97740; os dois itens agora declaram admiteIndicacao: true (D-56: sem dado = fora do risco).
    assert.equal(summary.nicPenaltyExposureCents, 97740);
    assert.equal(summary.nicSemDadoCount, 0);
    assert.equal(summary.totalMonitoredRiskExposureCents, 144695); // 46955 (SNE critico) + 97740
    assert.equal(summary.measuredAvoidedCostCents, 29347);
    assert.equal(summary.measuredRoiMultiple, 0.39);
  });

  it('CT-22: Tabela oficial de tarifas SERPRO (Portaria SENATRAN 417/2026) confere ao centavo', () => {
    assert.equal(SERPRO_TARIFF_2026_CENTS.RENAVE_ENTRY_OR_EXIT, 548);
    assert.equal(SERPRO_TARIFF_2026_CENTS.EFROTAS_QUERY_MIN, 32);
    assert.equal(SERPRO_TARIFF_2026_CENTS.EFROTAS_QUERY_MAX, 45);
    assert.equal(SERPRO_TARIFF_2026_CENTS.EFROTAS_PUSH_EVENT_MIN, 79);
    assert.equal(SERPRO_TARIFF_2026_CENTS.EFROTAS_PUSH_EVENT_MAX, 112);
    assert.equal(SERPRO_TARIFF_2026_CENTS.CRLV_QR_VALIDATION_MIN, 28);
    assert.equal(SERPRO_TARIFF_2026_CENTS.CRLV_QR_VALIDATION_MAX, 41);
    assert.equal(SERPRO_TARIFF_2026_CENTS.DIGITAL_SALE, 628);
    assert.equal(SERPRO_TARIFF_2026_CENTS.SALE_NOTICE, 414);
  });

  it('Validadores de identificadores brasileiros normalizam Placa Mercosul, RENAVAM, CNPJ e CPF', () => {
    assert.equal(normalizePlate('abc-1d23'), 'ABC1D23');
    assert.equal(normalizeRenavam('123456789'), '00123456789');
    assert.equal(normalizeCnpj('12.345.678/0001-99'), '12345678000199');
    assert.equal(normalizeCpf('123.456.789-01'), '12345678901');
    assert.throws(() => normalizePlate('INVALIDA'), /Placa invalida/);
  });
});
