import React, { useCallback, useEffect, useState } from 'react';
import { canGarage, garageRoleLabel } from '../garage/garageRoles';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CarFront,
  CheckCircle2,
  Download,
  FileCheck2,
  ListChecks,
  Plus,
  RefreshCw,
  Save,
  Sliders,
} from 'lucide-react';
import {
  fetchRenaveBookPageApi,
  fetchRenaveDealerOverviewApi,
  onGarageChanged,
  fetchRenaveDealerPeopleApi,
  fetchRenaveElectronicBookApi,
  submitRenaveEntryApi,
  submitRenaveSaleExitApi,
  updateRenaveUfFeesApi,
  type RenaveBookEntryApi,
  type RenaveDealerOverviewApi,
  type RenaveDealerPersonApi,
} from '../../lib/apiClient';
import {
  centsToReaisText,
  maskBrlInput,
  parseBrlToCents,
} from '../../../../../packages/shared-domain/src/brl-money.ts';
import { getBookStatusMeta, getLegalTitleLabel, getOperationTypeLabel } from '../garage/format';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudSelect,
  CrudTextarea,
} from '../crud/CrudFormSection';
import { MercosulPlate } from '../crud/MercosulPlate';
import { StatusPill } from '../crud/StatusPill';
import { PetrolAtmosphere, ReticleMark } from '../ui/PetrolAtmosphere';

/** Data e hora no fuso da loja, o mesmo da situacao do Livro. */
function storeDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Campo em reais -> centavos: texto vazio = sem dado (null); texto inválido lança erro com o nome do campo. */
function readMoneyField(label: string, text: string): number | null {
  const r = parseBrlToCents(text);
  if ('error' in r) throw new Error(`${label}: ${r.error}`);
  return r.vazio ? null : r.cents;
}

/** Mesma leitura, sem lançar: para mostrar o total enquanto o usuário digita (inválido = sem total). */
function previewMoneyField(text: string): number | null {
  const r = parseBrlToCents(text);
  return 'error' in r || r.vazio ? null : r.cents;
}

interface DsHeaderProps {
  breadcrumb: string;
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
  subTabs?: React.ReactNode;
}

function DsModuleHeader({ breadcrumb, title, subtitle, actions, subTabs }: DsHeaderProps) {
  return (
    <header className="relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 shadow-[0_18px_42px_-24px_rgba(1,1,1,0.88)]">
      <div className="absolute inset-0 softham-dot-matrix opacity-60 pointer-events-none" />
      <PetrolAtmosphere
        variant="hero"
        className="absolute inset-y-0 right-0 w-full lg:w-3/4 opacity-85"
      />
      <ReticleMark className="absolute top-3.5 right-4 hidden sm:block" />

      <div className="relative z-10 px-5 pt-5 pb-4 sm:px-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-data text-[10px] font-bold uppercase tracking-[0.12em] text-[#68ACBF]">
              {breadcrumb}
            </p>
            <span
              title="Registros RENAVE são internos e simulados: nada é enviado até haver integradora autorizada em produção."
              className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-data text-[10px] font-bold text-amber-300"
            >
              RENAVE · Homologação (Simulado)
            </span>
          </div>
          <h1 className="mt-1 text-[24px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#FDFEFF] leading-tight">
            {title}
          </h1>
          <p className="mt-1.5 text-xs text-[#9CB9C1]">{subtitle}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
      </div>

      {subTabs && (
        <div className="relative z-10 px-5 sm:px-6 border-t border-[#9CB9C1]/15 bg-[#0C1114]/75 backdrop-blur-md flex items-center gap-6">
          {subTabs}
        </div>
      )}
    </header>
  );
}

/* ============================================================================
 * 1. COMPRA & ENTRADA DE VEÍCULOS (Art. 15 / Art. 16)
 * ============================================================================ */
export function GarageEntryView({
  authToken,
  onNavigate,
  userRole,
}: {
  authToken: string;
  onNavigate?: (target: 'dealer-stock' | 'dealer-sale' | 'dealer-people') => void;
  /** Papel do login: a tela desabilita o que o papel nao pode; a trava e o servidor (H2 do v6). */
  userRole?: string;
}) {
  const canEnter = canGarage(userRole, 'registrarEntrada');
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [people, setPeople] = useState<RenaveDealerPersonApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [entryVehicleId, setEntryVehicleId] = useState('');
  const [entryMode, setEntryMode] = useState<'USADO_TERCEIRO' | 'VEICULO_PROPRIO'>('USADO_TERCEIRO');
  const [sellerPersonId, setSellerPersonId] = useState('');
  const [purchaseReais, setPurchaseReais] = useState('');
  const [prepReais, setPrepReais] = useState('');
  const [nfeEntryNumber, setNfeEntryNumber] = useState('');
  const [nfeEntryKey, setNfeEntryKey] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, list] = await Promise.all([fetchRenaveDealerOverviewApi(authToken), fetchRenaveDealerPeopleApi(authToken)]);
      setData(ov);
      setPeople(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar veículos para entrada.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);
  // outra aba gravou: recarrega e tira o aviso de sucesso antigo
  useEffect(
    () =>
      onGarageChanged(() => {
        setFeedback('');
        void load();
      }),
    [load],
  );

  const eligibleVehicles = (data?.vehicles ?? []).filter(
    (v) => v.stockState === 'EM_AVALIACAO' || v.stockState === 'APTIDAO_CONSULTADA',
  );
  const selectedVehicle = eligibleVehicles.find((v) => v.id === entryVehicleId) ?? null;
  const previewPurchase = previewMoneyField(purchaseReais);
  const previewPrep = previewMoneyField(prepReais);
  // sem compra informada não há custo total: "—", nunca um número de reserva
  const totalCostCents = previewPurchase !== null ? previewPurchase + (previewPrep ?? 0) : null;
  const nfeDigits = nfeEntryKey.replace(/\D/g, '').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      if (!entryVehicleId) throw new Error('Selecione um veículo em avaliação ou apto.');
      const purchaseCents = readMoneyField('Valor de compra', purchaseReais);
      const prepCents = readMoneyField('Preparação', prepReais);
      // D-82: o registro exige valor (art. 15, V na compra; art. 16, IV no veículo próprio): obrigatório e maior que zero
      if (purchaseCents === null || purchaseCents <= 0) {
        throw new Error(
          entryMode === 'VEICULO_PROPRIO'
            ? 'Informe o valor do veículo declarado pela loja (maior que zero).'
            : 'Informe o valor da compra (maior que zero).',
        );
      }
      const res = await submitRenaveEntryApi(authToken, entryVehicleId, {
        entryMode,
        sellerPersonId: entryMode === 'USADO_TERCEIRO' ? sellerPersonId || null : null,
        purchaseValueCents: purchaseCents,
        ...(prepCents !== null ? { prepCostCents: prepCents } : {}),
        nfeEntryNumber: entryMode === 'USADO_TERCEIRO' ? nfeEntryNumber : null,
        nfeEntryKey: entryMode === 'USADO_TERCEIRO' ? nfeEntryKey.replace(/\D/g, '') : null,
      });
      setFeedback(
        `Entrada registrada. Veículo ${res.vehicle.plate} disponível no pátio. Registro interno nº ${res.operation.protocolId} (RENAVE simulado, não enviado).`,
      );
      setEntryVehicleId('');
      setNfeEntryNumber('');
      setNfeEntryKey('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar entrada.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-5">
      <DsModuleHeader
        breadcrumb="Garagem · Compra & Entrada de Veículos"
        title="Compra & Entrada no Pátio"
        subtitle={
          data?.pilotUf
            ? `Registre a aquisição e os custos iniciais. O registro RENAVE (UF ${data.pilotUf}) é interno e simulado: nada é enviado à integradora.`
            : 'Registre a aquisição e os custos iniciais. UF da loja não configurada: ajuste em Configurações. O registro RENAVE é interno e simulado.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="h-9 px-3 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('dealer-stock')}
                className="h-9 px-3.5 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] inline-flex items-center gap-1.5 cursor-pointer"
              >
                Pátio & Estoque
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="rounded-xl glass-surface border border-[var(--status-critical-border)] px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl glass-surface border border-[var(--status-regular-border)] px-4 py-3 text-xs text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {!canEnter && (
        <div className="rounded-xl glass-surface border border-[var(--status-warning-border)] px-4 py-3 text-xs text-amber-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Registrar a entrada (compra) é com o Gerente ou o Dono. Seu papel é {garageRoleLabel(userRole)}: peça ao gerente da loja.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
        <CrudFormSection title="Dados da Aquisição & Veículo" icon={<CarFront className="w-3.5 h-3.5" />}>
          <CrudField label="Veículo (Em Avaliação / Apto)" required span={2}>
            <CrudSelect value={entryVehicleId} onChange={(e) => setEntryVehicleId(e.target.value)}>
              <option value="">Selecione um veículo cadastrado no pátio...</option>
              {eligibleVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.brand} {v.model} ({v.aptitudeStatus})
                </option>
              ))}
            </CrudSelect>
          </CrudField>

          {selectedVehicle && (
            <div className="sm:col-span-2 rounded-xl border border-[#68ACBF]/30 bg-[#033744]/25 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <MercosulPlate plate={selectedVehicle.plate} size="sm" />
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {selectedVehicle.brand} {selectedVehicle.model}
                  </p>
                  <p className="font-data text-[10px] text-[var(--text-muted)]">
                    Chassi {selectedVehicle.vinChassi}
                  </p>
                </div>
              </div>
              <StatusPill
                tone={selectedVehicle.aptitudeStatus === 'APTO' ? 'regular' : 'warning'}
                label={`Aptidão: ${selectedVehicle.aptitudeStatus}`}
              />
            </div>
          )}

          <CrudField label="Modalidade de Entrada" required>
            <CrudSelect
              value={entryMode}
              onChange={(e) => setEntryMode(e.target.value as 'USADO_TERCEIRO' | 'VEICULO_PROPRIO')}
            >
              <option value="USADO_TERCEIRO">Compra de Terceiro (Art. 15 · com NF-e)</option>
              <option value="VEICULO_PROPRIO">Veículo próprio da loja (art. 16: o registro não pede chave de NF-e)</option>
            </CrudSelect>
          </CrudField>

          {entryMode === 'USADO_TERCEIRO' && (
            <CrudField label="Vendedor / Fornecedor">
              <CrudSelect value={sellerPersonId} onChange={(e) => setSellerPersonId(e.target.value)}>
                <option value="">Selecione o vendedor (PF/PJ)...</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.document})
                  </option>
                ))}
              </CrudSelect>
            </CrudField>
          )}

          <CrudField
            label={entryMode === 'VEICULO_PROPRIO' ? 'Valor do veículo declarado pela loja (art. 16, IV) (R$)' : 'Valor de Compra (R$)'}
            required
            hint="Obrigatório e maior que zero. Use vírgula nos centavos (85.000,00)."
          >
            <CrudInput
              mono
              inputMode="decimal"
              value={purchaseReais}
              onChange={(e) => setPurchaseReais(maskBrlInput(e.target.value))}
              placeholder="0,00"
            />
          </CrudField>
          <CrudField label="Preparação / Recondicionamento (R$)">
            <CrudInput
              mono
              inputMode="decimal"
              value={prepReais}
              onChange={(e) => setPrepReais(maskBrlInput(e.target.value))}
              placeholder="0,00"
            />
          </CrudField>

          <div className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Custo Total Estimado no Pátio (compra + preparação)
            </span>
            <span className="font-data text-base font-bold text-[#68ACBF] tabular-nums">
              {fmtBrl(totalCostCents)}
            </span>
          </div>
        </CrudFormSection>

        <CrudFormSection
          title="Nota Fiscal Eletrônica & Escrituração"
          icon={<Plus className="w-3.5 h-3.5" />}
        >
          {entryMode === 'USADO_TERCEIRO' ? (
            <>
              <CrudField label="Número da NF-e de Entrada" required>
                <CrudInput
                  mono
                  value={nfeEntryNumber}
                  onChange={(e) => setNfeEntryNumber(e.target.value)}
                  placeholder="Ex.: 1042"
                />
              </CrudField>
              <CrudField
                label="Chave NF-e (44 dígitos)"
                required
                hint={`${nfeDigits}/44 dígitos informados`}
                span={2}
              >
                <CrudInput
                  mono
                  maxLength={44}
                  value={nfeEntryKey}
                  onChange={(e) =>
                    setNfeEntryKey(e.target.value.replace(/\D/g, '').slice(0, 44))
                  }
                  placeholder="26261255360360000196550010000010421000010421"
                />
              </CrudField>
            </>
          ) : (
            <div className="sm:col-span-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
              <strong>Veículo próprio da loja (art. 16):</strong> o registro não pede chave de NF-e;
              obrigação fiscal a confirmar com o contador. O registro interno usa o cadastro do veículo.
            </div>
          )}

          <div className="sm:col-span-2 pt-2 flex flex-wrap justify-end gap-2">
            <button
              type="submit"
              disabled={busy || !canEnter}
              className="h-10 px-5 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {busy ? 'Registrando Entrada...' : 'Registrar Entrada no Estoque'}
            </button>
          </div>
        </CrudFormSection>
      </div>
    </form>
  );
}

/* ============================================================================
 * 2. VENDAS & FECHAMENTO (Art. 18 + Calculadora de Margem Real)
 * ============================================================================ */
export function GarageSaleView({
  authToken,
  onNavigate,
  presetVehicleId,
  onPresetConsumed,
  userRole,
}: {
  authToken: string;
  onNavigate?: (target: 'dealer-stock' | 'dealer-people' | 'dealer-renave-book') => void;
  /** Veículo escolhido em outra tela ("Registrar venda" no painel ou na lista). */
  presetVehicleId?: string | null;
  onPresetConsumed?: () => void;
  /** Papel do login: a tela avisa; quem decide a venda abaixo do custo é o servidor (D-66r). */
  userRole?: string;
}) {
  const canApproveBelowCost = canGarage(userRole, 'aprovarVendaAbaixoDoCusto');
  const [belowCostReason, setBelowCostReason] = useState('');
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [people, setPeople] = useState<RenaveDealerPersonApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [saleVehicleId, setSaleVehicleId] = useState('');
  const [buyerPersonId, setBuyerPersonId] = useState('');
  const [saleReais, setSaleReais] = useState('');
  const [nfeExitNumber, setNfeExitNumber] = useState('');
  const [nfeExitKey, setNfeExitKey] = useState('');
  const [crvNumber, setCrvNumber] = useState('');
  const [crvCode, setCrvCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, list] = await Promise.all([fetchRenaveDealerOverviewApi(authToken), fetchRenaveDealerPeopleApi(authToken)]);
      setData(ov);
      setPeople(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar veículos disponíveis.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);
  // outra aba gravou: recarrega e tira o aviso de sucesso antigo
  useEffect(
    () =>
      onGarageChanged(() => {
        setFeedback('');
        void load();
      }),
    [load],
  );

  const availableVehicles = (data?.vehicles ?? []).filter((v) => v.stockState === 'EM_ESTOQUE');

  // "Registrar venda" leva o carro: escolhe o veículo pedido assim que a lista chega
  useEffect(() => {
    if (!presetVehicleId || !data) return;
    if (availableVehicles.some((v) => v.id === presetVehicleId)) setSaleVehicleId(presetVehicleId);
    onPresetConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetVehicleId, data]);

  const selectedVehicle = availableVehicles.find((v) => v.id === saleVehicleId) ?? null;
  // compra 0 = sem dado: sem custo conhecido não há margem (mostra "—")
  const costKnown = selectedVehicle !== null && selectedVehicle.purchaseValueCents > 0;
  const costCents = selectedVehicle && costKnown ? selectedVehicle.purchaseValueCents + selectedVehicle.prepCostCents : null;
  const saleCents = previewMoneyField(saleReais);
  const marginCents = costCents !== null && saleCents !== null && saleCents > 0 ? saleCents - costCents : null;
  // percentual sobre o PREÇO DE VENDA (não sobre o custo)
  const marginPct =
    marginCents !== null && saleCents !== null && saleCents > 0 ? ((marginCents / saleCents) * 100).toFixed(1) : null;
  const nfeDigits = nfeExitKey.replace(/\D/g, '').length;
  // art. 18, II: número do CRV e código de segurança entram na venda quando ainda não estão gravados
  const needsCrvNumber = selectedVehicle !== null && !selectedVehicle.crvNumber;
  const needsCrvCode = selectedVehicle !== null && !selectedVehicle.crvSecurityCodeInformed;
  const missingCrv = [needsCrvNumber && !crvNumber.trim() && 'número do CRV', needsCrvCode && !crvCode.trim() && 'código de segurança do CRV']
    .filter(Boolean)
    .join(' e ');
  // D-66r: abaixo do custo, ou custo de compra desconhecido, só passa com o gerente ou o dono e um motivo. O servidor recalcula.
  const needsCostApproval =
    selectedVehicle !== null && saleCents !== null && saleCents > 0 && (!costKnown || (costCents !== null && saleCents < costCents));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      if (!saleVehicleId) throw new Error('Selecione um veículo disponível para venda.');
      if (!buyerPersonId) throw new Error('Selecione o comprador.');
      const saleValue = readMoneyField('Valor de venda', saleReais);
      if (saleValue === null || saleValue <= 0) throw new Error('Informe o valor da venda (maior que zero).');
      if (needsCostApproval && !canApproveBelowCost) {
        throw new Error('Venda abaixo do custo (ou com custo desconhecido): peça ao gerente da loja.');
      }
      if (missingCrv) throw new Error(`Falta informar: ${missingCrv}.`);
      const res = await submitRenaveSaleExitApi(authToken, saleVehicleId, {
        ...(needsCrvNumber ? { crvNumber: crvNumber.trim() } : {}),
        ...(needsCrvCode ? { crvSecurityCode: crvCode.trim() } : {}),
        buyerPersonId,
        saleValueCents: saleValue,
        nfeExitNumber,
        nfeExitKey: nfeExitKey.replace(/\D/g, ''),
        ...(needsCostApproval ? { belowCostReason: belowCostReason.trim() } : {}),
      });
      setFeedback(
        `Venda registrada. Veículo ${res.vehicle.plate} saiu do pátio. Registro interno nº ${res.operation.protocolId} (RENAVE simulado, não enviado).`,
      );
      setSaleVehicleId('');
      setSaleReais('');
      setBelowCostReason('');
      setNfeExitNumber('');
      setNfeExitKey('');
      setCrvNumber('');
      setCrvCode('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar venda.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-5">
      <DsModuleHeader
        breadcrumb="Garagem · Vendas & Fechamento"
        title="Vendas & Fechamento Comercial"
        subtitle="Veja a margem bruta estimada na hora, vincule a chave da NF-e de saída e registre a saída do estoque (registro interno, RENAVE simulado, não enviado)."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="h-9 px-3 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        }
      />

      {error && (
        <div className="rounded-xl glass-surface border border-[var(--status-critical-border)] px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl glass-surface border border-[var(--status-regular-border)] px-4 py-3 text-xs text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
        <CrudFormSection title="Veículo & Comprador" icon={<FileCheck2 className="w-3.5 h-3.5" />}>
          <CrudField label="Veículo Disponível no Pátio" required span={2}>
            <CrudSelect
              value={saleVehicleId}
              onChange={(e) => setSaleVehicleId(e.target.value)}
            >
              <option value="">Selecione um veículo livre para venda...</option>
              {availableVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.brand} {v.model} (Custo {fmtBrl(v.purchaseValueCents > 0 ? v.purchaseValueCents + v.prepCostCents : null)})
                </option>
              ))}
            </CrudSelect>
          </CrudField>

          {selectedVehicle && (
            <div className="sm:col-span-2 rounded-xl border border-[#68ACBF]/30 bg-[#033744]/25 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <MercosulPlate plate={selectedVehicle.plate} size="sm" />
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    {selectedVehicle.brand} {selectedVehicle.model}
                  </p>
                  <p className="font-data text-[10px] text-[var(--text-muted)]">
                    Compra {fmtBrl(selectedVehicle.purchaseValueCents > 0 ? selectedVehicle.purchaseValueCents : null)} · Prep.{' '}
                    {fmtBrl(selectedVehicle.prepCostCents)}
                  </p>
                </div>
              </div>
              <span className="font-data text-xs font-bold text-[#68ACBF]">
                Custo: {fmtBrl(costCents)}
              </span>
            </div>
          )}

          <CrudField label="Comprador (PF / PJ)" required span={2}>
            <CrudSelect value={buyerPersonId} onChange={(e) => setBuyerPersonId(e.target.value)}>
              <option value="">Selecione o comprador cadastrado...</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.document})
                </option>
              ))}
            </CrudSelect>
          </CrudField>

          <CrudField
            label="Valor de Venda (R$)"
            required
            span={2}
            hint={
              selectedVehicle?.listedPriceCents
                ? `Preço anunciado (referência): ${fmtBrl(selectedVehicle.listedPriceCents)}`
                : 'Use vírgula nos centavos (168.000,00).'
            }
          >
            <CrudInput
              mono
              inputMode="decimal"
              value={saleReais}
              onChange={(e) => setSaleReais(maskBrlInput(e.target.value))}
              placeholder="0,00"
            />
          </CrudField>

          {needsCostApproval && (
            <div className="sm:col-span-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200 space-y-2">
              <p>
                <strong>{costKnown ? 'Venda abaixo do custo.' : 'Custo de compra não informado.'}</strong>{' '}
                {canApproveBelowCost
                  ? 'Você pode aprovar com um motivo (de 10 a 500 caracteres). Não escreva nome, CPF nem CNPJ.'
                  : 'Só o gerente ou o dono aprova esta venda. Peça ao gerente da loja.'}
              </p>
              {canApproveBelowCost && (
                <CrudInput
                  value={belowCostReason}
                  maxLength={500}
                  onChange={(e) => setBelowCostReason(e.target.value)}
                  placeholder="Motivo da venda abaixo do custo"
                />
              )}
            </div>
          )}

          <div className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/65 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Margem bruta estimada (venda − compra − preparação){' '}
                <span
                  role="img"
                  aria-label="Como é calculada"
                  title="Margem bruta = valor de venda − valor de compra − preparação. O percentual é sobre o preço de venda. Não inclui impostos, comissões nem outras despesas."
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[10px] cursor-help"
                >
                  ?
                </span>
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">
                {costKnown ? 'Sem impostos, comissões e outras despesas.' : 'Custo de compra não informado: sem margem.'}
              </p>
            </div>
            <div className="text-right font-data">
              <p
                className={`text-base font-bold tabular-nums ${
                  marginCents === null
                    ? 'text-[var(--text-muted)]'
                    : marginCents >= 0
                      ? 'text-emerald-400'
                      : 'text-red-400'
                }`}
              >
                {marginCents !== null ? fmtBrl(marginCents) : '—'}
              </p>
              {marginPct && (
                <p className={`text-[10px] ${marginCents !== null && marginCents < 0 ? 'text-red-400' : 'text-emerald-400/90'}`}>
                  {marginPct}% sobre o preço de venda
                </p>
              )}
            </div>
          </div>
        </CrudFormSection>

        <CrudFormSection
          title="Vinculação da NF-e & Saída RENAVE"
          icon={<FileCheck2 className="w-3.5 h-3.5" />}
        >
          <CrudField label="Número da NF-e de Saída" required>
            <CrudInput
              mono
              value={nfeExitNumber}
              onChange={(e) => setNfeExitNumber(e.target.value)}
              placeholder="Ex.: 2088"
            />
          </CrudField>
          <CrudField
            label="Chave NF-e de Saída (44 dígitos)"
            required
            hint={`${nfeDigits}/44 dígitos informados`}
            span={2}
          >
            <CrudInput
              mono
              maxLength={44}
              value={nfeExitKey}
              onChange={(e) => setNfeExitKey(e.target.value.replace(/\D/g, '').slice(0, 44))}
              placeholder="26261255360360000196550010000020881000020881"
            />
          </CrudField>

          {needsCrvNumber && (
            <CrudField label="Nº do CRV" required>
              <CrudInput mono value={crvNumber} onChange={(e) => setCrvNumber(e.target.value)} />
            </CrudField>
          )}
          {needsCrvCode && (
            <CrudField label="Cód. Segurança CRV" required hint="Só escrita: depois de gravado, o sistema não mostra o código.">
              <CrudInput mono value={crvCode} onChange={(e) => setCrvCode(e.target.value)} />
            </CrudField>
          )}
          {missingCrv && (
            <p className="sm:col-span-2 text-xs text-amber-200">Falta para registrar a venda: {missingCrv}.</p>
          )}

          <div className="sm:col-span-2 rounded-xl border border-[#047C94]/35 bg-[#047C94]/10 p-3.5 text-[11px] text-[#9CB9C1]">
            O registro de saída e o lançamento no Livro são internos (RENAVE simulado, não enviado).
            As etapas legais depois da venda não são controladas por este sistema nesta versão.
          </div>

          <div className="sm:col-span-2 pt-2 flex flex-wrap justify-end gap-2">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('dealer-people')}
                className="h-10 px-3.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
              >
                Cadastrar Comprador
              </button>
            )}
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-5 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {busy ? 'Concluindo Venda...' : 'Concluir Venda & Baixar Estoque'}
            </button>
          </div>
        </CrudFormSection>
      </div>
    </form>
  );
}

/* ============================================================================
 * 3. RENAVE, FILA DE OPERAÇÕES, LIVRO ART. 330 & TAXAS UF
 * ============================================================================ */
const BOOK_PAGE_SIZE = 50;

export function GarageRenaveBookView({ authToken, userRole }: { authToken: string; userRole?: string }) {
  const canEditFees = canGarage(userRole, 'alterarTaxasUf');
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [book, setBook] = useState<{ items: RenaveBookEntryApi[]; total: number; totalPages: number }>({
    items: [],
    total: 0,
    totalPages: 1,
  });
  const [bookPage, setBookPage] = useState(1);
  const [subTab, setSubTab] = useState<'book' | 'fees'>('book');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [feeSerproReais, setFeeSerproReais] = useState('');
  const [feeIntegReais, setFeeIntegReais] = useState('');
  const [feeDetranReais, setFeeDetranReais] = useState('');
  const [feeSource, setFeeSource] = useState('');
  const [feeVerifiedAt, setFeeVerifiedAt] = useState('');
  const [feeNotes, setFeeNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // o Livro vem da rota paginada /book (o /overview corta em 100 operações)
      const [ov, page] = await Promise.all([
        fetchRenaveDealerOverviewApi(authToken),
        fetchRenaveBookPageApi(authToken, bookPage, BOOK_PAGE_SIZE),
      ]);
      setData(ov);
      setBook({ items: page.items, total: page.total, totalPages: Math.max(1, page.totalPages) });
      const fees = ov.ufFeeConfig;
      setFeeSerproReais(fees && fees.serproOpFeeCents !== null ? centsToReaisText(fees.serproOpFeeCents) : '');
      setFeeIntegReais(fees && fees.integratorFeeCents !== null ? centsToReaisText(fees.integratorFeeCents) : '');
      setFeeDetranReais(fees && fees.detranTransferFeeCents !== null ? centsToReaisText(fees.detranTransferFeeCents) : '');
      setFeeSource(fees?.sourceReference ?? '');
      setFeeVerifiedAt(fees?.verifiedAt ?? '');
      setFeeNotes(fees?.localNotes ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar Livro RENAVE.');
    } finally {
      setLoading(false);
    }
  }, [authToken, bookPage]);

  useEffect(() => {
    void load();
  }, [load]);
  // outra aba gravou: recarrega e tira o aviso de sucesso antigo
  useEffect(
    () =>
      onGarageChanged(() => {
        setFeedback('');
        void load();
      }),
    [load],
  );

  const ufLabel = data?.pilotUf ?? null;

  const handleExportBook = async (format: 'json' | 'csv') => {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const exported = await fetchRenaveElectronicBookApi(authToken);
      const entries = (exported.entries as Array<Record<string, unknown>>) ?? [];
      let content = JSON.stringify(exported, null, 2);
      let mime = 'application/json';
      let ext = 'json';
      if (format === 'csv') {
        const header =
          'data,operacao,titulo,status,registro_interno,chassi,placa,nfe_numero,nfe_chave,valor_centavos,operador,situacao';
        const rows = entries.map((e) =>
          [
            storeDateTime(String(e.occurredAt)),
            e.operationType,
            e.legalTitle ?? '',
            e.status,
            e.protocolId ?? '',
            e.vinChassi ?? '',
            e.plate ?? '',
            e.nfeNumber ?? '',
            e.nfeKey ?? '',
            e.valueCents ?? 0,
            e.operatorUserId ?? '',
            e.situation ?? '',
          ]
            .map((c) => `"${String(c).replace(/"/g, '""')}"`)
            .join(','),
        );
        content = [header, ...rows].join('\n');
        mime = 'text/csv;charset=utf-8';
        ext = 'csv';
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `livro-eletronico-renave-art330.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback(`Livro Eletrônico Art. 330 exportado em ${ext.toUpperCase()} (${entries.length} registros).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar Livro Eletrônico.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveFees = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      if (!data?.pilotUf) throw new Error('UF da loja não configurada: ajuste em Configurações antes de salvar as taxas.');
      await updateRenaveUfFeesApi(authToken, {
        uf: data.pilotUf,
        serproOpFeeCents: readMoneyField('Taxa operacional SERPRO', feeSerproReais),
        integratorFeeCents: readMoneyField('Tarifa da integradora', feeIntegReais),
        detranTransferFeeCents: readMoneyField('Taxa de transferência DETRAN', feeDetranReais),
        requiresLocalInspection: data.ufFeeConfig?.requiresLocalInspection ?? false,
        sourceReference: feeSource || null,
        verifiedAt: feeVerifiedAt || null,
        localNotes: feeNotes || null,
      });
      setFeedback(`Taxas e regras locais da UF ${data.pilotUf} atualizadas.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar taxas da UF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <DsModuleHeader
        breadcrumb="Documentação · RENAVE & Livro Art. 330"
        title={ufLabel ? `RENAVE & Livro Eletrônico Art. 330 (UF ${ufLabel})` : 'RENAVE & Livro Eletrônico Art. 330'}
        subtitle="Histórico auditável das operações registradas na loja (RENAVE simulado, não enviado à integradora), exportação para fiscalização e taxas configuráveis por UF."
        actions={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportBook('csv')}
              className="h-9 px-3.5 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#68ACBF]" />
              Exportar Livro CSV
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportBook('json')}
              className="h-9 px-3.5 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpenCheck className="w-3.5 h-3.5 text-[#68ACBF]" />
              Exportar JSON
            </button>
          </>
        }
        subTabs={
          <>
            <button
              type="button"
              onClick={() => setSubTab('book')}
              className={`relative py-3 text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
                subTab === 'book' ? 'text-[#FDFEFF]' : 'text-[#78959D] hover:text-[#9CB9C1]'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-[#68ACBF]" />
              Fila & Livro Art. 330 ({book.total})
              {subTab === 'book' && (
                <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#68ACBF]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('fees')}
              className={`relative py-3 text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
                subTab === 'fees' ? 'text-[#FDFEFF]' : 'text-[#78959D] hover:text-[#9CB9C1]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-[#68ACBF]" />
              {ufLabel ? `Taxas & Regras UF (${ufLabel})` : 'Taxas & Regras UF'}
              {subTab === 'fees' && (
                <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-[#68ACBF]" />
              )}
            </button>
          </>
        }
      />

      {error && (
        <div className="rounded-xl glass-surface border border-[var(--status-critical-border)] px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl glass-surface border border-[var(--status-regular-border)] px-4 py-3 text-xs text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {subTab === 'book' ? (
        <div className="rounded-[14px] glass-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/65 font-data text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  <th className="py-3 px-4">Data / Hora</th>
                  <th className="py-3 px-4">Operação</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Registro interno</th>
                  <th className="py-3 px-4">NF-e</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {book.items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                      Nenhuma operação RENAVE registrada ainda.
                    </td>
                  </tr>
                ) : (
                  book.items.map((op) => {
                    const status = getBookStatusMeta(op.status, op.providerId);
                    return (
                      <tr key={op.id} className="hover:bg-[var(--bg-surface-elevated)]/40">
                        <td className="py-3 px-4 font-data text-[11px] text-[var(--text-muted)]">
                          {storeDateTime(op.occurredAt)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                          {getOperationTypeLabel(op.operationType)}
                          {op.legalTitle && (
                            <span className="ml-2 font-data text-[10px] text-[var(--text-muted)]">
                              · {getLegalTitleLabel(op.legalTitle)}
                            </span>
                          )}
                          {op.plate && (
                            <span className="block font-data text-[10px] font-normal text-[var(--text-muted)]">
                              {op.plate} · {op.model}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusPill tone={status.tone} label={status.label} />
                          {op.situation && <span className="mt-1 block text-[10px] text-amber-200">{op.situation}</span>}
                        </td>
                        <td className="py-3 px-4 font-data text-[11px] text-[#68ACBF]">
                          {op.protocolId ?? '—'}
                        </td>
                        <td className="py-3 px-4 font-data text-[11px] text-[var(--text-secondary)]">
                          {op.nfeNumber ?? '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                          {fmtBrl(op.valueCents > 0 ? op.valueCents : null)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {book.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
              <button
                type="button"
                disabled={loading || bookPage <= 1}
                onClick={() => setBookPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer"
              >
                Anterior
              </button>
              <span className="font-data">
                Página {bookPage} de {book.totalPages}
              </span>
              <button
                type="button"
                disabled={loading || bookPage >= book.totalPages}
                onClick={() => setBookPage((p) => Math.min(book.totalPages, p + 1))}
                className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer"
              >
                Próxima
              </button>
            </div>
          )}
        </div>
      ) : !ufLabel ? (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-4 text-xs text-amber-200">
          UF da loja não configurada. Informe a UF em Configurações para cadastrar taxas e regras locais.
        </div>
      ) : (
        <form onSubmit={(e) => void handleSaveFees(e)} className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
          <CrudFormSection
            title={`Taxas Configuráveis (UF ${ufLabel})`}
            icon={<Sliders className="w-3.5 h-3.5" />}
          >
            <CrudField label="Taxa Operacional SERPRO (R$)">
              <CrudInput
                mono
                inputMode="decimal"
                value={feeSerproReais}
                onChange={(e) => setFeeSerproReais(maskBrlInput(e.target.value))}
                placeholder="0,00"
              />
            </CrudField>
            <CrudField label="Tarifa Integradora Parceira (R$)">
              <CrudInput
                mono
                inputMode="decimal"
                value={feeIntegReais}
                onChange={(e) => setFeeIntegReais(maskBrlInput(e.target.value))}
                placeholder="0,00"
              />
            </CrudField>
            <CrudField label="Taxa Transferência DETRAN (R$)" span={2}>
              <CrudInput
                mono
                inputMode="decimal"
                value={feeDetranReais}
                onChange={(e) => setFeeDetranReais(maskBrlInput(e.target.value))}
                placeholder="0,00"
              />
            </CrudField>
          </CrudFormSection>

          <CrudFormSection
            title="Referência Oficial & Regras Locais"
            icon={<BookOpenCheck className="w-3.5 h-3.5" />}
          >
            <CrudField label="Fonte / Portaria de Referência">
              <CrudInput
                value={feeSource}
                onChange={(e) => setFeeSource(e.target.value)}
                placeholder="Ex.: Loja SERPRO / DETRAN da UF"
              />
            </CrudField>
            <CrudField label="Data da Conferência">
              <CrudInput
                mono
                value={feeVerifiedAt}
                onChange={(e) => setFeeVerifiedAt(e.target.value)}
                placeholder="AAAA-MM-DD"
              />
            </CrudField>
            <CrudField label="Observações Operacionais da UF" span={2}>
              <CrudTextarea
                rows={3}
                value={feeNotes}
                onChange={(e) => setFeeNotes(e.target.value)}
                placeholder="Particularidades de vistoria, SEFAZ ou DETRAN local..."
              />
            </CrudField>
            {!canEditFees && (
              <p className="sm:col-span-2 text-xs text-amber-200">Só o dono altera as taxas e regras por UF. Peça ao dono da loja.</p>
            )}
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={busy || !canEditFees}
                className="h-9 px-4 rounded-lg text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Salvando...' : 'Salvar Taxas da UF'}
              </button>
            </div>
          </CrudFormSection>
        </form>
      )}
    </div>
  );
}
