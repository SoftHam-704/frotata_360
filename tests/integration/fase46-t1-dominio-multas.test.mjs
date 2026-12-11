// Fase T1 (war game v5): regras puras de multas em packages/shared-domain/src/fine-rules.ts.
// Fontes: project-war-game/specs/TF-fontes-juridicas.md (CTB 257 par. 7o e 8o, 259/261, 284 par. 1o; Res. CONTRAN 918/2022 art. 29).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NO_DEADLINE,
  addCivilDays,
  civilDaySP,
  deadlineStatus,
  evaluateNicAvoidedCredit,
  evaluateSneCredit,
  fineTotalsByDriver,
  fleetHealthComponents,
  healthComponent,
  informedDeadline,
  isDocumentInForce,
  last12MonthsWindowSP,
  nicExposureCents,
  nicRiskForFine,
  nicTotalExposureCents,
  nominationDeadlineFromNotification,
  sneAmountToPayCents,
  sneDiscountCents,
  toCivilDaySP,
} from '../../packages/shared-domain/src/fine-rules.ts';
import { calculateFleetRiskAndSavings } from '../../packages/shared-domain/src/roi-engine.ts';

const sp = (iso) => Date.parse(iso); // aceita offset explicito, ex.: 2026-06-10T00:00:00-03:00

describe('T1 - NIC 2x (CTB 257 par. 8o, Lei 14.229/2021)', () => {
  it('NIC = 2x a originaria e exposicao total = 3x', () => {
    assert.equal(nicExposureCents(19523), 39046);
    assert.equal(nicTotalExposureCents(19523), 58569);
    assert.equal(nicExposureCents(29347), 58694);
  });

  it('multa de R$ 0,01: 2 centavos e 3 centavos, sem arredondamento; zero fica zero', () => {
    assert.equal(nicExposureCents(1), 2);
    assert.equal(nicTotalExposureCents(1), 3);
    assert.equal(nicExposureCents(0), 0);
  });

  it('recusa valor que nao e centavo inteiro nao negativo', () => {
    assert.throws(() => nicExposureCents(195.23), RangeError);
    assert.throws(() => nicExposureCents(-1), RangeError);
    assert.throws(() => nicTotalExposureCents(Number.NaN), RangeError);
  });

  it('desconto SNE 40%: meio centavo arredonda para cima e desconto + a pagar = original', () => {
    assert.equal(sneAmountToPayCents(1), 1); // 0,6 -> 1
    assert.equal(sneDiscountCents(1), 0);
    assert.equal(sneAmountToPayCents(2), 1); // 1,2 -> 1
    assert.equal(sneAmountToPayCents(8), 5); // 4,8 -> 5
    assert.equal(sneAmountToPayCents(19523), 11714); // 11713,8
    assert.equal(sneDiscountCents(19523), 7809);
    for (const n of [0, 1, 2, 3, 5, 7, 15, 99, 8838, 29347]) {
      assert.equal(sneAmountToPayCents(n) + sneDiscountCents(n), n);
    }
  });
});

describe('T1 - D-56 cabimento da NIC (admiteIndicacao tri-estado)', () => {
  it('true = risco 2x e total 3x', () => {
    assert.deepEqual(nicRiskForFine({ originalCents: 19523, admiteIndicacao: true }), {
      status: 'RISCO',
      nicCents: 39046,
      totalExposureCents: 58569,
    });
  });
  it('false (ex.: art. 230 V, proprietario) = nao cabe, zero verdadeiro', () => {
    assert.deepEqual(nicRiskForFine({ originalCents: 29347, admiteIndicacao: false }), {
      status: 'NAO_CABE',
      nicCents: 0,
      totalExposureCents: 0,
    });
  });
  it('null e ausente = SEM_DADO (nunca zero disfarcado)', () => {
    const expected = { status: 'SEM_DADO', nicCents: null, totalExposureCents: null };
    assert.deepEqual(nicRiskForFine({ originalCents: 19523, admiteIndicacao: null }), expected);
    assert.deepEqual(nicRiskForFine({ originalCents: 19523 }), expected);
  });

  it('roi-engine usa a funcao unica: so admiteIndicacao true entra; sem dado e contado a parte', () => {
    const summary = calculateFleetRiskAndSavings({
      activeVehiclesCount: 5,
      pricePerVehicleCents: 2000,
      openFines: [
        { originalAmountCents: 10000, sneDiscount40Eligible: false, driverIdentificationPending: true, admiteIndicacao: true },
        { originalAmountCents: 5000, sneDiscount40Eligible: false, driverIdentificationPending: true, admiteIndicacao: false },
        { originalAmountCents: 7000, sneDiscount40Eligible: false, driverIdentificationPending: true, admiteIndicacao: null },
        { originalAmountCents: 9000, sneDiscount40Eligible: false, driverIdentificationPending: true },
        { originalAmountCents: 3000, sneDiscount40Eligible: false, driverIdentificationPending: false, admiteIndicacao: true },
      ],
    });
    assert.equal(summary.nicPenaltyExposureCents, 20000); // 2x 10000, so a primeira
    assert.equal(summary.nicSemDadoCount, 2);
    assert.equal(summary.totalMonitoredRiskExposureCents, 20000);
  });
});

describe('T1 - dia civil de Sao Paulo', () => {
  it("'YYYY-MM-DD' e o proprio dia civil (nao cai no dia anterior por UTC)", () => {
    assert.equal(toCivilDaySP('2026-06-10'), '2026-06-10');
    assert.equal(toCivilDaySP('2026-01-01'), '2026-01-01');
    assert.equal(toCivilDaySP('2026-02-30'), null);
    assert.equal(toCivilDaySP(null), null);
  });
  it('meia-noite de SP: 02:59:59Z ainda e o dia anterior, 03:00:00Z ja e o dia novo', () => {
    assert.equal(civilDaySP(sp('2026-06-10T02:59:59.999Z')), '2026-06-09');
    assert.equal(civilDaySP(sp('2026-06-10T03:00:00.000Z')), '2026-06-10');
    assert.equal(toCivilDaySP('2026-06-10T00:30:00Z'), '2026-06-09');
  });
  it('soma de dias corridos vira mes, ano e bissexto', () => {
    assert.equal(addCivilDays('2026-01-31', 30), '2026-03-02');
    assert.equal(addCivilDays('2024-01-31', 30), '2024-03-01');
    assert.equal(addCivilDays('2026-12-20', 30), '2027-01-19');
  });
});

describe('T1 - D-44 prazo de indicacao: notificacao + 30 dias corridos, fim do dia civil SP', () => {
  it('30 dias com virada de mes, bissexto e ano; fim do dia em SP (23:59:59.999-03:00)', () => {
    assert.deepEqual(nominationDeadlineFromNotification('2026-01-31'), {
      at: '2026-03-03T02:59:59.999Z',
      source: 'NOTIFICACAO',
    });
    assert.equal(nominationDeadlineFromNotification('2024-01-31').at, '2024-03-02T02:59:59.999Z');
    assert.equal(nominationDeadlineFromNotification('2026-12-20').at, '2027-01-20T02:59:59.999Z');
  });
  it('notificacao as 23:30 de SP (02:30Z) conta no dia de SP, nao no dia UTC', () => {
    assert.equal(nominationDeadlineFromNotification('2026-06-10T02:30:00Z').at, '2026-07-10T02:59:59.999Z'); // dia 09 + 30 = 09/07
    assert.equal(nominationDeadlineFromNotification('2026-06-10T03:00:00Z').at, '2026-07-11T02:59:59.999Z'); // dia 10 + 30 = 10/07
  });
  it('sem notificacao valida = sem prazo; nunca um padrao', () => {
    assert.deepEqual(nominationDeadlineFromNotification(null), NO_DEADLINE);
    assert.deepEqual(nominationDeadlineFromNotification('lixo'), NO_DEADLINE);
    assert.deepEqual(informedDeadline(undefined), NO_DEADLINE);
  });
  it("prazo informado 'YYYY-MM-DD' vale ate o fim desse dia em SP, nao meia-noite UTC", () => {
    const d = informedDeadline('2026-06-10');
    assert.deepEqual(d, { at: '2026-06-11T02:59:59.999Z', source: 'INFORMADO' });
    // 20:00 de SP do dia 10 (23:00Z): ainda dentro do prazo; meia-noite UTC ja o daria vencido.
    assert.equal(deadlineStatus(d, sp('2026-06-10T20:00:00-03:00')).state, 'URGENTE');
    assert.equal(deadlineStatus(d, sp('2026-06-10T23:59:59-03:00')).state, 'URGENTE');
    assert.equal(deadlineStatus(d, sp('2026-06-11T00:00:00-03:00')).state, 'VENCIDO');
  });
});

describe('T1 - estado do prazo: faixas 12/24/72, vencido x urgente, origem', () => {
  const now = sp('2026-06-10T12:00:00-03:00');
  const H = 3_600_000;
  const at = (ms, source = 'NOTIFICACAO') => ({ at: new Date(now + ms).toISOString(), source });

  it('fronteiras das faixas e horas restantes (para cima)', () => {
    assert.deepEqual(deadlineStatus(at(12 * H), now), { state: 'URGENTE', hoursLeft: 12, band: 12 });
    assert.deepEqual(deadlineStatus(at(12 * H + 1), now), { state: 'URGENTE', hoursLeft: 13, band: 24 });
    assert.deepEqual(deadlineStatus(at(24 * H), now), { state: 'URGENTE', hoursLeft: 24, band: 24 });
    assert.deepEqual(deadlineStatus(at(24 * H + 1), now), { state: 'URGENTE', hoursLeft: 25, band: 72 });
    assert.deepEqual(deadlineStatus(at(72 * H), now), { state: 'URGENTE', hoursLeft: 72, band: 72 });
    assert.deepEqual(deadlineStatus(at(72 * H + 1), now), { state: 'NO_PRAZO', hoursLeft: 73, band: null });
  });
  it('vencido e separado de urgente; o instante exato do prazo ainda nao venceu', () => {
    assert.deepEqual(deadlineStatus(at(0), now), { state: 'URGENTE', hoursLeft: 0, band: 12 });
    assert.deepEqual(deadlineStatus(at(-1), now), { state: 'VENCIDO', hoursLeft: null, band: null });
    assert.deepEqual(deadlineStatus(at(-5 * H, 'INFORMADO'), now), { state: 'VENCIDO', hoursLeft: null, band: null });
  });
  it('INFORMADO conta horas como NOTIFICACAO', () => {
    assert.equal(deadlineStatus(at(10 * H, 'INFORMADO'), now).band, 12);
  });
  it('LEGADO_PADRAO = prazo a confirmar, sem horas nem faixa (mesmo vencido ou dentro de 12 h)', () => {
    const expected = { state: 'A_CONFIRMAR', hoursLeft: null, band: null };
    assert.deepEqual(deadlineStatus(at(2 * H, 'LEGADO_PADRAO'), now), expected);
    assert.deepEqual(deadlineStatus(at(-2 * H, 'LEGADO_PADRAO'), now), expected);
  });
  it('sem prazo ou sem origem = prazo desconhecido, fora das faixas', () => {
    const expected = { state: 'DESCONHECIDO', hoursLeft: null, band: null };
    assert.deepEqual(deadlineStatus(NO_DEADLINE, now), expected);
    assert.deepEqual(deadlineStatus({ at: new Date(now + H).toISOString(), source: null }, now), expected);
    assert.deepEqual(deadlineStatus({ at: null, source: 'NOTIFICACAO' }, now), expected);
    assert.deepEqual(deadlineStatus({ at: 'nao-e-data', source: 'INFORMADO' }, now), expected);
  });
});

describe('T1 - janela de 12 meses (dia civil SP) e D-45 b (sem pontos)', () => {
  it('ano comum: o dia 365 atras entra, o 366 sai', () => {
    const w = last12MonthsWindowSP(sp('2026-12-11T12:00:00-03:00'));
    assert.deepEqual(w, { fromDay: '2025-12-11', toDay: '2026-12-11' });
    const totals = fineTotalsByDriver(
      [
        { driverId: 'a', infractionDate: '2025-12-11', originalCents: 100 }, // 365 dias: dentro
        { driverId: 'a', infractionDate: '2025-12-10', originalCents: 900 }, // 366 dias: fora
        { driverId: 'a', infractionDate: '2026-12-11', originalCents: 50 }, // hoje: dentro
        { driverId: 'a', infractionDate: '2026-12-12', originalCents: 7 }, // futuro: fora
      ],
      w,
    );
    assert.deepEqual(totals, [{ driverId: 'a', finesCount: 2, totalCents: 150 }]);
  });
  it('janela que atravessa 29/02: o dia 366 atras entra, o 367 sai', () => {
    const w = last12MonthsWindowSP(sp('2024-12-11T12:00:00-03:00'));
    assert.deepEqual(w, { fromDay: '2023-12-11', toDay: '2024-12-11' });
    const totals = fineTotalsByDriver(
      [
        { driverId: 'a', infractionDate: '2023-12-11', originalCents: 100 },
        { driverId: 'a', infractionDate: '2023-12-10', originalCents: 900 },
      ],
      w,
    );
    assert.deepEqual(totals, [{ driverId: 'a', finesCount: 1, totalCents: 100 }]);
  });
  it('hoje = 29/02 recua para 28/02 do ano anterior', () => {
    assert.deepEqual(last12MonthsWindowSP(sp('2024-02-29T10:00:00-03:00')), { fromDay: '2023-02-28', toDay: '2024-02-29' });
  });
  it('meia-noite SP: 02:59Z do dia 11 ainda e dia 10 em SP; 03:00Z e dia 11', () => {
    assert.equal(last12MonthsWindowSP(sp('2026-12-11T02:59:59Z')).toDay, '2026-12-10');
    assert.equal(last12MonthsWindowSP(sp('2026-12-11T03:00:00Z')).toDay, '2026-12-11');
    // infracao em instante 01:00Z do dia 11 = dia 10 em SP, fora de uma janela que comeca no dia 11
    const w = { fromDay: '2026-12-11', toDay: '2026-12-31' };
    assert.deepEqual(fineTotalsByDriver([{ driverId: 'a', infractionDate: '2026-12-11T01:00:00Z', originalCents: 10 }], w), []);
  });
  it('por motorista: numero de multas e custo, sem pontos; sem condutor fica em grupo proprio; ordena por custo', () => {
    const w = { fromDay: '2026-01-01', toDay: '2026-12-31' };
    const totals = fineTotalsByDriver(
      [
        { driverId: 'b', infractionDate: '2026-03-01', originalCents: 1 },
        { driverId: null, infractionDate: '2026-03-02', originalCents: 19523 },
        { driverId: 'a', infractionDate: '2026-03-03', originalCents: 8838 },
        { driverId: 'a', infractionDate: '2026-03-04', originalCents: 8838 },
        { driverId: 'a', infractionDate: 'data-invalida', originalCents: 999 },
      ],
      w,
    );
    assert.deepEqual(totals, [
      { driverId: null, finesCount: 1, totalCents: 19523 },
      { driverId: 'a', finesCount: 2, totalCents: 17676 },
      { driverId: 'b', finesCount: 1, totalCents: 1 },
    ]);
    for (const row of totals) assert.deepEqual(Object.keys(row).sort(), ['driverId', 'finesCount', 'totalCents']);
  });
});

describe('T1 - D-46 saude da frota em componentes', () => {
  it('numerador/denominador/semDado e sem numero unico', () => {
    const c = healthComponent([true, true, false, null, null]);
    assert.deepEqual(c, { numerator: 2, denominator: 3, semDado: 2, percent: 66.7 });
    assert.deepEqual(healthComponent([null, null]), { numerator: 0, denominator: 0, semDado: 2, percent: null });
    assert.deepEqual(healthComponent([]), { numerator: 0, denominator: 0, semDado: 0, percent: null });
  });
  it('tres componentes independentes, sem indice agregado', () => {
    const h = fleetHealthComponents({ crlv: [true, false], cnh: [true], indicacoesNoPrazo: [null] });
    assert.deepEqual(Object.keys(h).sort(), ['cnhEmDia', 'crlvEmDia', 'indicacoesNoPrazo']);
    assert.equal(h.crlvEmDia.percent, 50);
    assert.equal(h.cnhEmDia.percent, 100);
    assert.equal(h.indicacoesNoPrazo.percent, null);
  });
  it('documento sem validade = sem dado (nunca +365 dias); validade vale ate o fim do dia SP', () => {
    assert.equal(isDocumentInForce(null, Date.now()), null);
    assert.equal(isDocumentInForce('2026-06-10', sp('2026-06-10T23:30:00-03:00')), true);
    assert.equal(isDocumentInForce('2026-06-10', sp('2026-06-11T00:00:00-03:00')), false);
  });
});

describe('T1 - D-52 a: economia creditavel', () => {
  const deadline = informedDeadline('2026-06-10'); // fim do dia 10 em SP
  const base = {
    originalCents: 19523,
    admiteIndicacao: true,
    nominationDeadline: deadline,
    acceptance: { by: 'CONDUTOR_LINK_CPF', atMs: sp('2026-06-10T10:00:00-03:00') },
  };

  it('NIC evitada: aceite do condutor (link com CPF) no prazo, multa que admite = 2x', () => {
    assert.deepEqual(evaluateNicAvoidedCredit(base), { creditavel: true, motivo: 'OK', valorCents: 39046 });
  });
  it('aceite exatamente no ultimo instante do prazo ainda credita; 1 ms depois nao', () => {
    const lastMs = Date.parse(deadline.at);
    assert.equal(evaluateNicAvoidedCredit({ ...base, acceptance: { by: 'CONDUTOR_LINK_CPF', atMs: lastMs } }).creditavel, true);
    const late = evaluateNicAvoidedCredit({ ...base, acceptance: { by: 'CONDUTOR_LINK_CPF', atMs: lastMs + 1 } });
    assert.deepEqual(late, { creditavel: false, motivo: 'FORA_DO_PRAZO', valorCents: 0 });
  });
  it('clique do gestor registra mas NAO credita', () => {
    const r = evaluateNicAvoidedCredit({ ...base, acceptance: { by: 'GESTOR', atMs: sp('2026-06-09T10:00:00-03:00') } });
    assert.deepEqual(r, { creditavel: false, motivo: 'CLIQUE_DO_GESTOR_NAO_CREDITA', valorCents: 0 });
  });
  it('sem aceite nao credita', () => {
    assert.equal(evaluateNicAvoidedCredit({ ...base, acceptance: null }).motivo, 'SEM_ACEITE');
  });
  it('admiteIndicacao false ou null nao credita', () => {
    assert.equal(evaluateNicAvoidedCredit({ ...base, admiteIndicacao: false }).motivo, 'MULTA_NAO_ADMITE_INDICACAO');
    assert.equal(evaluateNicAvoidedCredit({ ...base, admiteIndicacao: null }).motivo, 'ADMISSAO_SEM_DADO');
    assert.equal(evaluateNicAvoidedCredit({ ...base, admiteIndicacao: undefined }).creditavel, false);
  });
  it('prazo LEGADO_PADRAO ou nulo nao credita (exige prazo de fonte)', () => {
    const legacy = { at: deadline.at, source: 'LEGADO_PADRAO' };
    assert.equal(evaluateNicAvoidedCredit({ ...base, nominationDeadline: legacy }).motivo, 'PRAZO_SEM_FONTE');
    assert.equal(evaluateNicAvoidedCredit({ ...base, nominationDeadline: NO_DEADLINE }).motivo, 'PRAZO_SEM_FONTE');
  });
  it('multa de R$ 0,01 credita 2 centavos; valor nao inteiro e recusado sem lancar', () => {
    assert.equal(evaluateNicAvoidedCredit({ ...base, originalCents: 1 }).valorCents, 2);
    assert.deepEqual(evaluateNicAvoidedCredit({ ...base, originalCents: 195.23 }), {
      creditavel: false,
      motivo: 'VALOR_INVALIDO',
      valorCents: 0,
    });
  });

  const sneBase = {
    originalCents: 19523,
    sneEligible: true,
    sneDeadline: informedDeadline('2026-06-20'),
    paidWithDiscountAtMs: sp('2026-06-20T23:00:00-03:00'),
  };
  it('SNE: elegivel e pago com desconto ate o vencimento de fonte = desconto de 40%', () => {
    assert.deepEqual(evaluateSneCredit(sneBase), { creditavel: true, motivo: 'OK', valorCents: 7809 });
  });
  it('SNE recusado com sne_eligible null ou ausente (legado) e com false', () => {
    assert.deepEqual(evaluateSneCredit({ ...sneBase, sneEligible: null }), {
      creditavel: false,
      motivo: 'SNE_ELEGIBILIDADE_SEM_DADO',
      valorCents: 0,
    });
    assert.equal(evaluateSneCredit({ ...sneBase, sneEligible: undefined }).creditavel, false);
    assert.equal(evaluateSneCredit({ ...sneBase, sneEligible: false }).motivo, 'SNE_NAO_ELEGIVEL');
  });
  it('SNE: pagamento apos o vencimento, sem pagamento ou prazo sem fonte nao credita', () => {
    assert.equal(
      evaluateSneCredit({ ...sneBase, paidWithDiscountAtMs: sp('2026-06-21T00:00:00-03:00') }).motivo,
      'FORA_DO_PRAZO',
    );
    assert.equal(evaluateSneCredit({ ...sneBase, paidWithDiscountAtMs: null }).motivo, 'SEM_PAGAMENTO_COM_DESCONTO');
    assert.equal(
      evaluateSneCredit({ ...sneBase, sneDeadline: { at: sneBase.sneDeadline.at, source: 'LEGADO_PADRAO' } }).motivo,
      'PRAZO_SEM_FONTE',
    );
    assert.equal(evaluateSneCredit({ ...sneBase, sneDeadline: NO_DEADLINE }).creditavel, false);
  });
  it('SNE de R$ 0,01 = desconto 0 (creditavel, valor zero, sem inventar centavo)', () => {
    assert.deepEqual(evaluateSneCredit({ ...sneBase, originalCents: 1 }), { creditavel: true, motivo: 'OK', valorCents: 0 });
  });
});
