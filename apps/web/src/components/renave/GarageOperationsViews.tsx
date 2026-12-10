import React, { useCallback, useEffect, useState } from 'react';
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
  fetchRenaveDealerOverviewApi,
  fetchRenaveDealerPeopleApi,
  fetchRenaveElectronicBookApi,
  submitRenaveEntryApi,
  submitRenaveSaleExitApi,
  updateRenaveUfFeesApi,
  type RenaveDealerOverviewApi,
  type RenaveDealerPersonApi,
} from '../../lib/apiClient';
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

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'R$ 0,00';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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
              title="Protocolos RENAVE operam em modo homologação simulado até ativação de integradora em produção."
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
}: {
  authToken: string;
  onNavigate?: (target: 'dealer-stock' | 'dealer-sale' | 'dealer-people') => void;
}) {
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [people, setPeople] = useState<RenaveDealerPersonApi[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [entryVehicleId, setEntryVehicleId] = useState('');
  const [entryMode, setEntryMode] = useState<'USADO_TERCEIRO' | 'VEICULO_PROPRIO'>('USADO_TERCEIRO');
  const [sellerPersonId, setSellerPersonId] = useState('');
  const [purchaseReais, setPurchaseReais] = useState('85000');
  const [prepReais, setPrepReais] = useState('1500');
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

  const eligibleVehicles = (data?.vehicles ?? []).filter(
    (v) => v.stockState === 'EM_AVALIACAO' || v.stockState === 'APTIDAO_CONSULTADA',
  );
  const selectedVehicle = eligibleVehicles.find((v) => v.id === entryVehicleId) ?? null;
  const purchaseCents = Math.round((Number(purchaseReais.replace(',', '.')) || 0) * 100);
  const prepCents = Math.round((Number(prepReais.replace(',', '.')) || 0) * 100);
  const totalCostCents = purchaseCents + prepCents;
  const nfeDigits = nfeEntryKey.replace(/\D/g, '').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      if (!entryVehicleId) throw new Error('Selecione um veículo em avaliação ou apto.');
      const res = await submitRenaveEntryApi(authToken, entryVehicleId, {
        entryMode,
        sellerPersonId: entryMode === 'USADO_TERCEIRO' ? sellerPersonId || null : null,
        purchaseValueCents: purchaseCents,
        prepCostCents: prepCents,
        nfeEntryNumber: entryMode === 'USADO_TERCEIRO' ? nfeEntryNumber : null,
        nfeEntryKey: entryMode === 'USADO_TERCEIRO' ? nfeEntryKey.replace(/\D/g, '') : null,
      });
      setFeedback(
        `Entrada registrada com sucesso! Veículo ${res.vehicle.plate} disponível no pátio (Protocolo ${res.operation.protocolId}).`,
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
        subtitle={`Registre a aquisição e custos iniciais — a escrituração RENAVE (UF ${data?.pilotUf ?? 'PE'}) roda automaticamente nos bastidores.`}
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
              <option value="VEICULO_PROPRIO">Veículo Próprio da Loja (Art. 16 · sem NF-e)</option>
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

          <CrudField label="Valor de Compra (R$)" required>
            <CrudInput
              mono
              value={purchaseReais}
              onChange={(e) => setPurchaseReais(e.target.value)}
              placeholder="85000"
            />
          </CrudField>
          <CrudField label="Preparação / Recondicionamento (R$)">
            <CrudInput
              mono
              value={prepReais}
              onChange={(e) => setPrepReais(e.target.value)}
              placeholder="1500"
            />
          </CrudField>

          <div className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/60 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Custo Total Estimado no Pátio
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
              <strong>Veículo Próprio da Loja (Art. 16):</strong> dispensa NF-e de entrada de
              compra. A escrituração no estoque RENAVE será feita diretamente com base no cadastro do
              veículo.
            </div>
          )}

          <div className="sm:col-span-2 pt-2 flex flex-wrap justify-end gap-2">
            <button
              type="submit"
              disabled={busy}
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
}: {
  authToken: string;
  onNavigate?: (target: 'dealer-stock' | 'dealer-people' | 'dealer-renave-book') => void;
}) {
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

  const availableVehicles = (data?.vehicles ?? []).filter((v) => v.stockState === 'EM_ESTOQUE');
  const selectedVehicle = availableVehicles.find((v) => v.id === saleVehicleId) ?? null;
  const costCents = selectedVehicle
    ? selectedVehicle.purchaseValueCents + selectedVehicle.prepCostCents
    : 0;
  const saleCents = Math.round((Number(saleReais.replace(',', '.')) || 0) * 100);
  const marginCents = selectedVehicle && saleCents > 0 ? saleCents - costCents : null;
  const marginPct =
    marginCents !== null && costCents > 0 ? ((marginCents / costCents) * 100).toFixed(1) : null;
  const nfeDigits = nfeExitKey.replace(/\D/g, '').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      if (!saleVehicleId) throw new Error('Selecione um veículo disponível para venda.');
      if (!buyerPersonId) throw new Error('Selecione o comprador.');
      if (saleCents <= 0) throw new Error('Informe o valor da venda.');
      const res = await submitRenaveSaleExitApi(authToken, saleVehicleId, {
        buyerPersonId,
        saleValueCents: saleCents,
        nfeExitNumber,
        nfeExitKey: nfeExitKey.replace(/\D/g, ''),
      });
      setFeedback(
        `Venda registrada! Veículo ${res.vehicle.plate} baixado do pátio e aguardando transferência (Protocolo ${res.operation.protocolId}).`,
      );
      setSaleVehicleId('');
      setSaleReais('');
      setNfeExitNumber('');
      setNfeExitKey('');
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
        subtitle="Calcule a margem líquida real na hora, vincule a chave da NF-e de saída e registre a baixa RENAVE (modo homologação)."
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
              onChange={(e) => {
                const nextId = e.target.value;
                setSaleVehicleId(nextId);
                const found = availableVehicles.find((v) => v.id === nextId);
                if (found && !saleReais) {
                  const suggested = Math.round(
                    ((found.purchaseValueCents + found.prepCostCents) * 1.12) / 100,
                  );
                  setSaleReais(String(suggested));
                }
              }}
            >
              <option value="">Selecione um veículo livre para venda...</option>
              {availableVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.brand} {v.model} (Custo {fmtBrl(v.purchaseValueCents + v.prepCostCents)})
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
                    Compra {fmtBrl(selectedVehicle.purchaseValueCents)} · Prep.{' '}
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

          <CrudField label="Valor de Venda (R$)" required span={2}>
            <CrudInput
              mono
              value={saleReais}
              onChange={(e) => setSaleReais(e.target.value)}
              placeholder="168000"
            />
          </CrudField>

          <div className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/65 px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Margem Líquida Estimada
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">
                Venda menos compra e preparação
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
                <p className="text-[10px] text-emerald-400/90">{marginPct}% sobre custo</p>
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

          <div className="sm:col-span-2 rounded-xl border border-[#047C94]/35 bg-[#047C94]/10 p-3.5 text-[11px] text-[#9CB9C1]">
            A saída do estoque RENAVE e o lançamento no Livro Eletrônico Art. 330 CTB são
            registrados automaticamente ao concluir a venda.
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
export function GarageRenaveBookView({ authToken }: { authToken: string }) {
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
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
      const ov = await fetchRenaveDealerOverviewApi(authToken);
      setData(ov);
      setFeeSerproReais(
        ov.ufFeeConfig.serproOpFeeCents !== null
          ? (ov.ufFeeConfig.serproOpFeeCents / 100).toFixed(2)
          : '',
      );
      setFeeIntegReais(
        ov.ufFeeConfig.integratorFeeCents !== null
          ? (ov.ufFeeConfig.integratorFeeCents / 100).toFixed(2)
          : '',
      );
      setFeeDetranReais(
        ov.ufFeeConfig.detranTransferFeeCents !== null
          ? (ov.ufFeeConfig.detranTransferFeeCents / 100).toFixed(2)
          : '',
      );
      setFeeSource(ov.ufFeeConfig.sourceReference ?? '');
      setFeeVerifiedAt(ov.ufFeeConfig.verifiedAt ?? '');
      setFeeNotes(ov.ufFeeConfig.localNotes ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar Livro RENAVE.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExportBook = async (format: 'json' | 'csv') => {
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const book = await fetchRenaveElectronicBookApi(authToken);
      const entries = (book.entries as Array<Record<string, unknown>>) ?? [];
      let content = JSON.stringify(book, null, 2);
      let mime = 'application/json';
      let ext = 'json';
      if (format === 'csv') {
        const header =
          'data,operacao,titulo,status,protocolo,chassi,placa,nfe_numero,nfe_chave,valor_centavos,operador';
        const rows = entries.map((e) =>
          [
            e.occurredAt,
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
      await updateRenaveUfFeesApi(authToken, {
        uf: data?.pilotUf || 'PE',
        serproOpFeeCents: feeSerproReais ? Math.round(Number(feeSerproReais) * 100) : null,
        integratorFeeCents: feeIntegReais ? Math.round(Number(feeIntegReais) * 100) : null,
        detranTransferFeeCents: feeDetranReais ? Math.round(Number(feeDetranReais) * 100) : null,
        requiresLocalInspection: data?.ufFeeConfig.requiresLocalInspection ?? false,
        sourceReference: feeSource || null,
        verifiedAt: feeVerifiedAt || null,
        localNotes: feeNotes || null,
      });
      setFeedback(`Taxas e regras locais da UF ${data?.pilotUf ?? 'PE'} atualizadas.`);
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
        title={`RENAVE & Livro Eletrônico Art. 330 (UF ${data?.pilotUf ?? 'PE'})`}
        subtitle="Histórico auditável das operações enviadas à integradora, exportação para fiscalização e taxas configuráveis por UF."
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
              Fila & Livro Art. 330 ({data?.operations.length ?? 0})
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
              Taxas & Regras UF ({data?.pilotUf ?? 'PE'})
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
                  <th className="py-3 px-4">Protocolo</th>
                  <th className="py-3 px-4">NF-e</th>
                  <th className="py-3 px-4 text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(data?.operations ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[var(--text-muted)]">
                      Nenhuma operação RENAVE registrada ainda.
                    </td>
                  </tr>
                ) : (
                  (data?.operations ?? []).map((op) => (
                    <tr key={op.id} className="hover:bg-[var(--bg-surface-elevated)]/40">
                      <td className="py-3 px-4 font-data text-[11px] text-[var(--text-muted)]">
                        {new Date(op.occurredAt).toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[var(--text-primary)]">
                        {op.operationType}
                        {op.legalTitle && (
                          <span className="ml-2 font-data text-[10px] text-[var(--text-muted)]">
                            · {op.legalTitle}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusPill
                          tone={
                            op.status === 'CONFIRMED'
                              ? 'regular'
                              : op.status === 'REJECTED' || op.status === 'FAILED'
                                ? 'critical'
                                : 'warning'
                          }
                          label={op.status}
                        />
                      </td>
                      <td className="py-3 px-4 font-data text-[11px] text-[#68ACBF]">
                        {op.protocolId ?? '—'}
                      </td>
                      <td className="py-3 px-4 font-data text-[11px] text-[var(--text-secondary)]">
                        {op.nfeNumber ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                        {fmtBrl(op.operationValueCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSaveFees(e)} className="grid grid-cols-1 lg:grid-cols-2 gap-[14px]">
          <CrudFormSection
            title={`Taxas Configuráveis (UF ${data?.pilotUf ?? 'PE'})`}
            icon={<Sliders className="w-3.5 h-3.5" />}
          >
            <CrudField label="Taxa Operacional SERPRO (R$)">
              <CrudInput
                mono
                value={feeSerproReais}
                onChange={(e) => setFeeSerproReais(e.target.value)}
                placeholder="Confirmar na Loja SERPRO"
              />
            </CrudField>
            <CrudField label="Tarifa Integradora Parceira (R$)">
              <CrudInput
                mono
                value={feeIntegReais}
                onChange={(e) => setFeeIntegReais(e.target.value)}
                placeholder="Conforme contrato"
              />
            </CrudField>
            <CrudField label="Taxa Transferência DETRAN (R$)" span={2}>
              <CrudInput
                mono
                value={feeDetranReais}
                onChange={(e) => setFeeDetranReais(e.target.value)}
                placeholder="Conforme tabela DETRAN-UF"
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
                placeholder="Ex.: Loja SERPRO / DETRAN-PE"
              />
            </CrudField>
            <CrudField label="Data da Conferência">
              <CrudInput
                mono
                value={feeVerifiedAt}
                onChange={(e) => setFeeVerifiedAt(e.target.value)}
                placeholder="2026-12-09"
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
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={busy}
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
