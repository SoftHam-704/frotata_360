import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  createDemobilizationCaseApi,
  fetchDemobilizationCasesApi,
  simulateDemobilizationApi,
  updateDemobilizationStatusApi,
  type ControlTowerVehicle,
  type DemobilizationCaseItem,
  type DemobilizationSimulateResponse,
  type UfCapabilityItem,
} from '../lib/apiClient';

interface DemobilizationViewProps {
  authToken: string;
  vehicles: ControlTowerVehicle[];
  onDataChanged: () => Promise<void> | void;
}

const CNAE_PRESETS = [
  { code: '4930202', label: '4930-2/02 · Transportadora / Frota Circulante (ATPV-e)' },
  { code: '4511102', label: '4511-1/02 · Comércio de Veículos Usados (RENAVE)' },
  { code: '4512902', label: '4512-9/02 · Consignação de Veículos (RENAVE)' },
  { code: '7490104', label: '7490-1/04 · Intermediação Genérica (Bloqueada RENAVE)' },
];

function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function DemobilizationView({
  authToken,
  vehicles,
  onDataChanged,
}: DemobilizationViewProps) {
  const [activeTab, setActiveTab] = useState<'list' | 'simulator'>('list');
  const [cases, setCases] = useState<DemobilizationCaseItem[]>([]);
  const [ufCapabilities, setUfCapabilities] = useState<Record<string, UfCapabilityItem>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Simulator / New Case state
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [sellerCnae, setSellerCnae] = useState<string>('4511102');
  const [buyerName, setBuyerName] = useState<string>('');
  const [buyerDocument, setBuyerDocument] = useState<string>('');
  const [saleValueReais, setSaleValueReais] = useState<string>('');
  const [simResult, setSimResult] = useState<DemobilizationSimulateResponse | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchDemobilizationCasesApi(authToken);
      setCases(res.items);
      setUfCapabilities(res.ufCapabilities);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha ao carregar processos de desmobilização.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  useEffect(() => {
    if (!selectedVehicleId && vehicles.length > 0) {
      setSelectedVehicleId(vehicles[0].id);
    }
  }, [vehicles, selectedVehicleId]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId],
  );

  const ufList = useMemo(
    () => Object.values(ufCapabilities).sort((a, b) => a.uf.localeCompare(b.uf)),
    [ufCapabilities],
  );

  const ufStats = useMemo(() => {
    const active = ufList.filter((u) => u.renaveUsedStatus === 'ACTIVE').length;
    const homolog = ufList.filter((u) => u.renaveUsedStatus === 'HOMOLOGATION').length;
    const atpv = ufList.filter((u) => u.renaveUsedStatus === 'NOT_ADHERED').length;
    return { active, homolog, atpv };
  }, [ufList]);

  const handleSimulate = async () => {
    if (!selectedVehicle) {
      setError('Selecione um veículo da frota para simular.');
      return;
    }
    setSimulating(true);
    setError('');
    setFeedback('');
    setSimResult(null);
    try {
      const res = await simulateDemobilizationApi(authToken, {
        vehicleUf: selectedVehicle.uf,
        sellerPrimaryCnae: sellerCnae,
        hasActiveFinancingGravame: selectedVehicle.hasActiveGravame,
        isCertificateExpired: false,
      });
      setSimResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulação bloqueada pelas regras CONTRAN.');
    } finally {
      setSimulating(false);
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle) {
      setError('Selecione um veículo da frota.');
      return;
    }
    setCreating(true);
    setError('');
    setFeedback('');
    try {
      const parsedValue = Number(saleValueReais.replace(/[^\d.,]/g, '').replace(',', '.')) || 0;
      const created = await createDemobilizationCaseApi(authToken, {
        vehicleId: selectedVehicle.id,
        sellerPrimaryCnae: sellerCnae,
        buyerName: buyerName.trim() || undefined,
        buyerDocument: buyerDocument.trim() || undefined,
        saleValueCents: Math.round(parsedValue * 100),
      });
      setFeedback(
        `Processo aberto para ${created.plate} (${created.vehicleUf}) na trilha ${
          created.recommendedTrack === 'RENAVE_PARTNER' ? 'RENAVE Usados' : 'ATPV-e Digital'
        } com registro WORM.`,
      );
      setBuyerName('');
      setBuyerDocument('');
      setSaleValueReais('');
      setSimResult(null);
      setActiveTab('list');
      await loadCases();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao abrir processo de desmobilização.');
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (
    caseId: string,
    status: DemobilizationCaseItem['status'],
  ) => {
    setUpdatingId(caseId);
    setError('');
    setFeedback('');
    try {
      await updateDemobilizationStatusApi(authToken, caseId, status);
      setFeedback(`Status do processo atualizado para ${status} com prova WORM.`);
      await loadCases();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao atualizar status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#033744]/80 border border-[#68ACBF]/35 text-[11px] font-data text-[#68ACBF] mb-2">
            <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Motor 27 UFs · Res. CONTRAN 1.026 &amp; 1.032/2026 · Circular SENATRAN 2/2026
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Desmobilização Inteligente — RENAVE Usados vs ATPV-e Digital
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Roteamento automático por UF, CNAE do vendedor e trava obrigatória de gravame ativo.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void loadCases()}
            disabled={loading}
            className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className="h-9 px-3.5 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Simular / Abrir Processo
          </button>
        </div>
      </div>

      {/* 2-Tab Navigation (AduanExp pattern) */}
      <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'list'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          1. Processos &amp; Mapa 27 UFs ({cases.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('simulator')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'simulator'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          2. Simulador &amp; Abertura de Venda
        </button>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] text-xs text-[var(--status-regular)] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {activeTab === 'list' ? (
        <div className="flex flex-col gap-6">
          {/* 27 UFs Map Card */}
          <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#68ACBF]" />
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Mapa Regulatório das 27 UFs (RENAVE Usados 2026)
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-data text-[11px]">
                <span className="text-[var(--status-regular)]">
                  ● {ufStats.active} Ativas RENAVE
                </span>
                <span className="text-[var(--status-warning)]">
                  ● {ufStats.homolog} Homologação
                </span>
                <span className="text-[var(--text-muted)]">● {ufStats.atpv} ATPV-e Digital</span>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-9 gap-2">
              {ufList.map((u) => (
                <div
                  key={u.uf}
                  title={`${u.stateName} — ${u.renaveUsedStatus}`}
                  className={`rounded-lg px-2.5 py-2 border text-center font-data ${
                    u.renaveUsedStatus === 'ACTIVE'
                      ? 'bg-[var(--status-regular-bg)] border-[var(--status-regular-border)] text-[var(--status-regular)]'
                      : u.renaveUsedStatus === 'HOMOLOGATION'
                        ? 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]'
                        : 'bg-[var(--bg-surface-elevated)]/60 border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  <div className="text-xs font-bold">{u.uf}</div>
                  <div className="text-[9px] truncate">
                    {u.renaveUsedStatus === 'ACTIVE'
                      ? 'RENAVE'
                      : u.renaveUsedStatus === 'HOMOLOGATION'
                        ? 'HOMOLOG'
                        : 'ATPV-e'}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Cases Table */}
          <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Processos de Desmobilização ({cases.length})
            </h2>

            {cases.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Nenhum processo de desmobilização aberto ainda. Use a aba{' '}
                <strong>Simulador &amp; Abertura de Venda</strong> para iniciar.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                      <th className="py-2.5 pr-3">Placa / UF</th>
                      <th className="py-2.5 pr-3">Trilha CONTRAN</th>
                      <th className="py-2.5 pr-3">Comprador / Valor</th>
                      <th className="py-2.5 pr-3">Status</th>
                      <th className="py-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]/60">
                    {cases.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-3 font-data font-bold text-[var(--text-primary)]">
                          {c.plate} · {c.vehicleUf}
                          <div className="text-[10px] font-normal text-[var(--text-muted)]">
                            CNAE {c.sellerPrimaryCnae}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded font-data text-[10px] font-bold ${
                              c.recommendedTrack === 'RENAVE_PARTNER'
                                ? 'bg-[var(--status-regular-bg)] text-[var(--status-regular)]'
                                : 'bg-[#033744]/80 text-[#68ACBF]'
                            }`}
                          >
                            {c.recommendedTrack === 'RENAVE_PARTNER'
                              ? 'RENAVE Usados'
                              : 'ATPV-e Digital'}
                          </span>
                          {c.dispensesPhysicalInspection && (
                            <div className="text-[10px] text-[var(--status-regular)] mt-0.5">
                              Dispensa vistoria física (Res. 1.032)
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-[var(--text-secondary)]">
                          <div>{c.buyerName || 'Comprador não informado'}</div>
                          <div className="font-data text-[11px] text-[var(--text-primary)]">
                            {c.saleValueCents > 0 ? formatBrl(c.saleValueCents) : '—'}
                          </div>
                        </td>
                        <td className="py-3 pr-3 font-data text-[11px]">{c.status}</td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {c.status === 'READY_FOR_DISPATCH' && (
                              <button
                                type="button"
                                disabled={updatingId === c.id}
                                onClick={() => void handleStatusChange(c.id, 'IN_PROGRESS')}
                                className="px-2.5 py-1 rounded bg-[#033744] text-[#FDFEFF] text-[11px] font-semibold cursor-pointer"
                              >
                                Iniciar
                              </button>
                            )}
                            {(c.status === 'READY_FOR_DISPATCH' || c.status === 'IN_PROGRESS') && (
                              <>
                                <button
                                  type="button"
                                  disabled={updatingId === c.id}
                                  onClick={() => void handleStatusChange(c.id, 'COMPLETED')}
                                  className="px-2.5 py-1 rounded bg-[var(--status-regular)] text-black text-[11px] font-bold cursor-pointer"
                                >
                                  Concluir
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingId === c.id}
                                  onClick={() => void handleStatusChange(c.id, 'CANCELLED')}
                                  className="px-2.5 py-1 rounded border border-[var(--status-critical-border)] text-[var(--status-critical)] text-[11px] cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleCreateCase(e)}
          className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 grid grid-cols-1 lg:grid-cols-2 gap-6"
        >
          <div className="flex flex-col gap-4">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Dados da Venda / Desmobilização
            </h2>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Veículo da Frota (SaveInCloud)
              </label>
              <select
                value={selectedVehicleId}
                onChange={(e) => {
                  setSelectedVehicleId(e.target.value);
                  setSimResult(null);
                }}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} · {v.modelName} ({v.uf})
                    {v.hasActiveGravame ? ' [GRAVAME ATIVO]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                CNAE Principal do Vendedor (Art. 7º Res. 1.026/2026)
              </label>
              <select
                value={sellerCnae}
                onChange={(e) => {
                  setSellerCnae(e.target.value);
                  setSimResult(null);
                }}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                {CNAE_PRESETS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Comprador (Opcional)
                </label>
                <input
                  type="text"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Nome ou Razão Social"
                  className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  CPF/CNPJ Comprador
                </label>
                <input
                  type="text"
                  value={buyerDocument}
                  onChange={(e) => setBuyerDocument(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Valor de Venda (R$)
              </label>
              <input
                type="text"
                value={saleValueReais}
                onChange={(e) => setSaleValueReais(e.target.value)}
                placeholder="Ex: 185000,00"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={simulating || !selectedVehicle}
                onClick={() => void handleSimulate()}
                className="h-10 px-4 rounded-lg bg-[#033744] hover:bg-[#047C94] border border-[#68ACBF]/45 text-[#FDFEFF] text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {simulating ? 'Simulando...' : 'Simular Trilha CONTRAN'}
              </button>

              <button
                type="submit"
                disabled={creating || !selectedVehicle}
                className="h-10 px-4 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {creating ? 'Abrindo Processo...' : 'Abrir Processo de Desmobilização'}
              </button>
            </div>
          </div>

          {/* Simulation Result Panel */}
          <div className="rounded-xl p-5 bg-[var(--bg-surface-elevated)]/60 border border-[var(--border-subtle)] flex flex-col justify-between gap-4">
            <div>
              <p className="font-data text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                Parecer Regulatório Instantâneo
              </p>
              {simResult ? (
                <div className="mt-3 flex flex-col gap-3">
                  <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-lg bg-[#033744] border border-[#68ACBF]/45 font-data text-xs font-bold text-[#FDFEFF]">
                    {simResult.track === 'RENAVE_PARTNER'
                      ? 'TRILHA RENAVE USADOS'
                      : 'TRILHA ATPV-e DIGITAL'}
                  </div>
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                    {simResult.reason}
                  </p>
                  <div className="grid grid-cols-2 gap-2 font-data text-[11px] pt-2 border-t border-[var(--border-subtle)]">
                    <div>
                      <span className="text-[var(--text-muted)] block">UF do Veículo</span>
                      <strong>
                        {simResult.ufCapability.uf} ({simResult.ufCapability.renaveUsedStatus})
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Vistoria Física</span>
                      <strong>
                        {simResult.dispensesPhysicalEntryInspection
                          ? 'Dispensada (Res. 1.032)'
                          : 'Conforme Detran UF'}
                      </strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)] mt-3">
                  Selecione um veículo e clique em <strong>Simular Trilha CONTRAN</strong> para
                  validar UF, CNAE e trava de gravame antes de abrir o processo.
                </p>
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
