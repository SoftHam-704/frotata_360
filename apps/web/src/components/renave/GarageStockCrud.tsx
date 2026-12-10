import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CarFront,
  CheckCircle2,
  FileBadge2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { UF_LIST } from '../../data/crudSeedData';
import {
  confirmRenaveNewCrvApi,
  createRenaveStockVehicleApi,
  fetchRenaveDealerOverviewApi,
  flagRenaveLinkedStockApi,
  runRenaveAptitudeApi,
  type RenaveDealerOverviewApi,
  type RenaveStockVehicleApi,
} from '../../lib/apiClient';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudSelect,
  maskMercosulPlate,
  maskRenavam,
} from '../crud/CrudFormSection';
import {
  CrudColumn,
  CrudTabId,
  CrudToast,
  CrudTwoTabShell,
} from '../crud/CrudTwoTabShell';
import { MercosulPlate } from '../crud/MercosulPlate';
import { StatusPill } from '../crud/StatusPill';

interface GarageStockCrudProps {
  authToken: string;
  onNavigate?: (target: 'dealer-entry' | 'dealer-sale' | 'dealer-renave-book') => void;
}

interface VehicleDraft {
  vinChassi: string;
  plate: string;
  renavam: string;
  brand: string;
  model: string;
  yearFab: string;
  yearModel: string;
  color: string;
  odometerKm: string;
  crvNumber: string;
  crvSecurityCode: string;
  uf: string;
}

function emptyDraft(uf = 'PE'): VehicleDraft {
  return {
    vinChassi: '',
    plate: '',
    renavam: '',
    brand: '',
    model: '',
    yearFab: '2024',
    yearModel: '2024',
    color: 'Prata',
    odometerKm: '25000',
    crvNumber: '',
    crvSecurityCode: '',
    uf,
  };
}

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'R$ 0,00';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function stateToPill(state: string): { label: string; tone: 'regular' | 'warning' | 'critical' | 'neutral' } {
  switch (state) {
    case 'EM_ESTOQUE':
      return { label: 'Disponível', tone: 'regular' };
    case 'ESTOQUE_VINCULADO':
      return { label: 'Pendência Doc.', tone: 'critical' };
    case 'VENDIDO_AGUARDANDO_CRV':
      return { label: 'Vendido · Transf.', tone: 'warning' };
    case 'BAIXADO_CRV_EMITIDO':
      return { label: 'Entregue', tone: 'neutral' };
    case 'APTIDAO_CONSULTADA':
      return { label: 'Apto p/ Entrada', tone: 'regular' };
    default:
      return { label: 'Em Avaliação', tone: 'neutral' };
  }
}

export function GarageStockCrud({ authToken, onNavigate }: GarageStockCrudProps) {
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingVehicle, setEditingVehicle] = useState<RenaveStockVehicleApi | null>(null);
  const [draft, setDraft] = useState<VehicleDraft>(() => emptyDraft('PE'));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [linkedReason, setLinkedReason] = useState('Pendência documental / multa pós-entrada');

  const showToast = (tone: CrudToast['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const ov = await fetchRenaveDealerOverviewApi(authToken);
      setData(ov);
      setEditingVehicle((prev) =>
        prev ? ov.vehicles.find((v) => v.id === prev.id) ?? null : null,
      );
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Falha ao carregar estoque.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const vehicles = data?.vehicles ?? [];

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (stateFilter !== 'all' && v.stockState !== stateFilter) return false;
      if (!q) return true;
      return (
        v.plate.toLowerCase().includes(q) ||
        v.vinChassi.toLowerCase().includes(q) ||
        `${v.brand} ${v.model}`.toLowerCase().includes(q) ||
        v.renavam.toLowerCase().includes(q)
      );
    });
  }, [vehicles, search, stateFilter]);

  const handleCreateNew = () => {
    setEditingVehicle(null);
    setDraft(emptyDraft(data?.pilotUf || 'PE'));
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = (row: RenaveStockVehicleApi) => {
    setEditingVehicle(row);
    setErrors({});
    setActiveTab('form');
  };

  const validateDraft = () => {
    const next: Record<string, string> = {};
    if (draft.vinChassi.trim().length < 17) next.vinChassi = 'Chassi (VIN) deve ter 17 caracteres.';
    if (draft.plate.trim().length < 7) next.plate = 'Informe a placa completa (7 caracteres).';
    if (draft.renavam.trim().length < 9) next.renavam = 'RENAVAM deve ter entre 9 e 11 dígitos.';
    if (!draft.brand.trim()) next.brand = 'Informe a marca.';
    if (!draft.model.trim()) next.model = 'Informe o modelo.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSaveForm = async (mode: 'save' | 'save-and-new') => {
    if (editingVehicle) return;
    if (!validateDraft()) return;
    setSaving(true);
    try {
      const created = await createRenaveStockVehicleApi(authToken, {
        vinChassi: draft.vinChassi.trim().toUpperCase(),
        plate: draft.plate.trim().toUpperCase(),
        renavam: draft.renavam.trim(),
        brand: draft.brand.trim(),
        model: draft.model.trim(),
        yearFab: Number(draft.yearFab) || 2024,
        yearModel: Number(draft.yearModel) || 2024,
        color: draft.color.trim() || 'Prata',
        odometerKm: Number(draft.odometerKm) || 0,
        crvNumber: draft.crvNumber.trim() || null,
        crvSecurityCode: draft.crvSecurityCode.trim() || null,
        uf: draft.uf || 'PE',
      });
      await load();
      showToast('regular', `Veículo ${created.plate} cadastrado no pátio em avaliação.`);
      if (mode === 'save-and-new') {
        setDraft(emptyDraft(data?.pilotUf || 'PE'));
        setErrors({});
      } else {
        setActiveTab('list');
      }
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao cadastrar veículo.');
    } finally {
      setSaving(false);
    }
  };

  /** D-29 / A-18: a aptidao nunca e declarada por clique unico; a origem da informacao e obrigatoria. */
  const askAptitudeSource = (): string => {
    const options = [
      'Declaração do operador',
      'Documento apresentado',
      'Vistoria da loja',
      'Outra',
    ];
    const answer = window.prompt(
      ['Declarar aptidão: origem da informação (digite o número):', ...options.map((o, i) => `${i + 1} - ${o}`)].join(
        String.fromCharCode(10),
      ),
      '',
    );
    const picked = options[Number(answer) - 1];
    if (!picked) throw new Error('Informe a origem da informação de aptidão para declarar a aptidão.');
    return picked;
  };

  const runQuickAction = async (fn: () => Promise<string>) => {
    setBusyAction(true);
    try {
      const msg = await fn();
      await load();
      showToast('regular', msg);
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao executar ação.');
    } finally {
      setBusyAction(false);
    }
  };

  const columns: CrudColumn<RenaveStockVehicleApi>[] = useMemo(
    () => [
      {
        key: 'plate',
        header: 'Placa',
        width: 138,
        minWidth: 120,
        sortValue: (r) => r.plate,
        render: (r) => <MercosulPlate plate={r.plate} size="sm" />,
      },
      {
        key: 'vehicle',
        header: 'Veículo',
        width: 220,
        minWidth: 170,
        sortValue: (r) => `${r.brand} ${r.model}`,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-semibold text-[var(--text-primary)] truncate">
              {r.brand} {r.model}
            </p>
            <p className="font-data text-[10px] text-[var(--text-muted)] truncate">
              {r.yearFab}/{r.yearModel} · {r.color} · {r.uf} · {r.odometerKm.toLocaleString('pt-BR')} km
            </p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Situação & RENAVE',
        width: 190,
        minWidth: 160,
        sortValue: (r) => r.stockState,
        render: (r) => {
          const pill = stateToPill(r.stockState);
          const renaveOk =
            r.stockState === 'EM_ESTOQUE' ||
            r.stockState === 'VENDIDO_AGUARDANDO_CRV' ||
            r.stockState === 'BAIXADO_CRV_EMITIDO';
          const renaveWarn = r.stockState === 'ESTOQUE_VINCULADO';
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusPill tone={pill.tone} label={pill.label} />
              {renaveOk && (
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-data text-[9px] font-bold text-emerald-300">
                  RENAVE ✓
                </span>
              )}
              {renaveWarn && (
                <span className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-data text-[9px] font-bold text-amber-300">
                  RENAVE !
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: 'purchase',
        header: 'Compra',
        width: 120,
        align: 'right',
        sortValue: (r) => r.purchaseValueCents,
        exportValue: (r) => (r.purchaseValueCents / 100).toFixed(2),
        render: (r) => (
          <span className="font-data text-xs text-[var(--text-secondary)]">
            {fmtBrl(r.purchaseValueCents)}
          </span>
        ),
      },
      {
        key: 'prep',
        header: 'Prep.',
        width: 105,
        align: 'right',
        sortValue: (r) => r.prepCostCents,
        exportValue: (r) => (r.prepCostCents / 100).toFixed(2),
        render: (r) => (
          <span className="font-data text-xs text-[var(--text-muted)]">
            {fmtBrl(r.prepCostCents)}
          </span>
        ),
      },
      {
        key: 'value',
        header: 'Custo / Venda',
        width: 150,
        align: 'right',
        sortValue: (r) => r.saleValueCents ?? r.purchaseValueCents + r.prepCostCents,
        exportValue: (r) => ((r.saleValueCents ?? r.purchaseValueCents + r.prepCostCents) / 100).toFixed(2),
        render: (r) => {
          const totalCost = r.purchaseValueCents + r.prepCostCents;
          const margin = r.saleValueCents ? r.saleValueCents - totalCost : null;
          return (
            <div className="font-data text-right">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                {r.saleValueCents ? fmtBrl(r.saleValueCents) : fmtBrl(totalCost)}
              </p>
              <p className={`text-[10px] ${margin && margin > 0 ? 'text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                {r.saleValueCents
                  ? margin !== null && margin > 0
                    ? `Margem +${fmtBrl(margin)}`
                    : 'Valor Venda'
                  : 'Custo Total'}
              </p>
            </div>
          );
        },
      },
    ],
    [],
  );

  const subtitleSummary = `${vehicles.length} veículos · ${data?.kpis.emEstoque ?? 0} disponíveis · ${data?.kpis.estoqueVinculado ?? 0} pendência(s) · UF ${data?.pilotUf ?? 'PE'}`;

  return (
    <CrudTwoTabShell<RenaveStockVehicleApi>
      breadcrumb="Garagem · Pátio & Estoque"
      title="Pátio & Estoque de Veículos"
      entitySingular="Veículo"
      entityIcon={<CarFront className="w-5 h-5" />}
      subtitleSummary={subtitleSummary}
      rows={filteredRows}
      totalCount={vehicles.length}
      columns={columns}
      searchPlaceholder="Buscar por placa, chassi, marca, modelo ou RENAVAM..."
      searchValue={search}
      onSearchChange={setSearch}
      filters={[
        {
          id: 'garage-stock-state',
          label: 'Situação',
          value: stateFilter,
          onChange: setStateFilter,
          options: [
            { value: 'all', label: 'Todas as situações' },
            { value: 'EM_ESTOQUE', label: 'Disponíveis p/ Venda' },
            { value: 'ESTOQUE_VINCULADO', label: 'Com Pendência Doc.' },
            { value: 'VENDIDO_AGUARDANDO_CRV', label: 'Vendido · Aguard. Transf.' },
            { value: 'BAIXADO_CRV_EMITIDO', label: 'Entregues / Baixados' },
            { value: 'EM_AVALIACAO', label: 'Em Avaliação' },
            { value: 'APTIDAO_CONSULTADA', label: 'Aptos p/ Entrada' },
          ],
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isEditing={Boolean(editingVehicle)}
      editingBadge={editingVehicle ? editingVehicle.plate : 'NOVO'}
      editingTitle={
        editingVehicle
          ? `${editingVehicle.brand} ${editingVehicle.model} (${editingVehicle.plate})`
          : 'Novo Veículo em Avaliação'
      }
      editingSubtitle={
        editingVehicle
          ? `Chassi ${editingVehicle.vinChassi} · RENAVAM ${editingVehicle.renavam} · UF ${editingVehicle.uf}`
          : 'Cadastre os dados do veículo para consulta de aptidão e entrada no pátio'
      }
      onCreateNew={handleCreateNew}
      onEditRow={handleEditRow}
      hideSaveActions={Boolean(editingVehicle)}
      saving={saving}
      onCancelForm={() => {
        setEditingVehicle(null);
        setActiveTab('list');
      }}
      onSaveForm={(mode) => void handleSaveForm(mode)}
      exportFileName="patio-estoque-garagem"
      toast={toast}
      onDismissToast={() => setToast(null)}
      extraHeaderActions={
        <div className="flex flex-wrap items-center gap-2">
          <span
            title="Protocolos RENAVE operam em modo homologação simulado até ativação de integradora em produção."
            className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 font-data text-[10px] font-bold text-amber-300"
          >
            RENAVE · Homologação (Simulado)
          </span>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="h-9 px-3 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      }
      renderRowActions={(row) => {
        if (row.stockState === 'VENDIDO_AGUARDANDO_CRV') {
          return (
            <button
              type="button"
              disabled={busyAction}
              onClick={() =>
                void runQuickAction(async () => {
                  await confirmRenaveNewCrvApi(authToken, row.id);
                  return `Transferência (novo CRV) confirmada para ${row.plate}.`;
                })
              }
              title="Confirmar emissão do novo CRV"
              className="h-8 px-2 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] font-data text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              CRV ✓
            </button>
          );
        }
        if (row.stockState === 'EM_AVALIACAO') {
          return (
            <button
              type="button"
              disabled={busyAction}
              onClick={() =>
                void runQuickAction(async () => {
                  await runRenaveAptitudeApi(authToken, row.id, {
                    hasOpenDebts: false,
                    hasActiveGravame: false,
                    aptitudeSource: askAptitudeSource(),
                  });
                  return `Aptidão limpa (APTO) registrada para ${row.plate}.`;
                })
              }
              title="Declarar aptidão prévia (Art. 11)"
              className="h-8 px-2 rounded-lg bg-[#033744] hover:bg-[#047C94] text-[#68ACBF] hover:text-white border border-[#68ACBF]/30 font-data text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Aptidão
            </button>
          );
        }
        if (row.stockState === 'EM_ESTOQUE' && onNavigate) {
          return (
            <button
              type="button"
              onClick={() => onNavigate('dealer-sale')}
              title="Registrar venda deste veículo"
              className="h-8 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/35 font-data text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Vender
            </button>
          );
        }
        return null;
      }}
      formContent={
        editingVehicle ? (
          <>
            <CrudFormSection
              title="Ficha do Veículo & Custos no Pátio"
              icon={<CarFront className="w-3.5 h-3.5" />}
              rightBadge={
                <StatusPill
                  tone={stateToPill(editingVehicle.stockState).tone}
                  label={stateToPill(editingVehicle.stockState).label}
                />
              }
            >
              <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pb-2 border-b border-[var(--border-subtle)]">
                <MercosulPlate plate={editingVehicle.plate} />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    {editingVehicle.brand} {editingVehicle.model} · {editingVehicle.yearFab}/
                    {editingVehicle.yearModel}
                  </p>
                  <p className="font-data text-[11px] text-[var(--text-muted)]">
                    Chassi {editingVehicle.vinChassi} · RENAVAM {editingVehicle.renavam} · UF{' '}
                    {editingVehicle.uf}
                  </p>
                </div>
              </div>
              <CrudField label="Compra">
                <CrudInput mono disabled value={fmtBrl(editingVehicle.purchaseValueCents)} />
              </CrudField>
              <CrudField label="Preparação / Recondicionamento">
                <CrudInput mono disabled value={fmtBrl(editingVehicle.prepCostCents)} />
              </CrudField>
              <CrudField label="Custo Total no Pátio">
                <CrudInput
                  mono
                  disabled
                  value={fmtBrl(editingVehicle.purchaseValueCents + editingVehicle.prepCostCents)}
                />
              </CrudField>
              <CrudField label="Valor de Venda">
                <CrudInput
                  mono
                  disabled
                  value={editingVehicle.saleValueCents ? fmtBrl(editingVehicle.saleValueCents) : 'Em aberto'}
                />
              </CrudField>
              <CrudField label="Protocolo Entrada RENAVE">
                <CrudInput mono disabled value={editingVehicle.renaveEntryProtocol ?? 'Pendente'} />
              </CrudField>
              <CrudField label="Protocolo Saída RENAVE">
                <CrudInput mono disabled value={editingVehicle.renaveExitProtocol ?? '—'} />
              </CrudField>
            </CrudFormSection>

            <CrudFormSection
              title="Ações Rápidas no Pátio & Documentação"
              icon={<ShieldCheck className="w-3.5 h-3.5" />}
            >
              <div className="sm:col-span-2 flex flex-wrap gap-2">
                {(editingVehicle.stockState === 'EM_AVALIACAO' ||
                  editingVehicle.stockState === 'APTIDAO_CONSULTADA') && (
                  <>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        void runQuickAction(async () => {
                          await runRenaveAptitudeApi(authToken, editingVehicle.id, {
                            hasOpenDebts: false,
                            hasActiveGravame: false,
                            aptitudeSource: askAptitudeSource(),
                          });
                          return `Aptidão limpa (APTO) registrada para ${editingVehicle.plate}.`;
                        })
                      }
                      className="h-9 px-3.5 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Declarar Aptidão (Art. 11)
                    </button>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('dealer-entry')}
                        className="h-9 px-3.5 rounded-lg bg-[#033744] hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        Ir para Compra & Entrada
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}

                {editingVehicle.stockState === 'EM_ESTOQUE' && onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('dealer-sale')}
                    className="h-9 px-4 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Registrar Venda deste Veículo
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                {editingVehicle.stockState === 'VENDIDO_AGUARDANDO_CRV' && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      void runQuickAction(async () => {
                        await confirmRenaveNewCrvApi(authToken, editingVehicle.id);
                        return `Novo CRV confirmado! Veículo ${editingVehicle.plate} baixado.`;
                      })
                    }
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirmar Emissão Novo CRV (Baixar)
                  </button>
                )}
              </div>

              {editingVehicle.stockState === 'EM_ESTOQUE' && (
                <div className="sm:col-span-2 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                  <CrudField label="Sinalizar Pendência Documental (Estoque Vinculado)">
                    <CrudInput
                      value={linkedReason}
                      onChange={(e) => setLinkedReason(e.target.value)}
                      placeholder="Motivo da pendência ou bloqueio..."
                    />
                  </CrudField>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() =>
                      void runQuickAction(async () => {
                        await flagRenaveLinkedStockApi(authToken, editingVehicle.id, linkedReason);
                        return `Veículo ${editingVehicle.plate} marcado como Estoque Vinculado.`;
                      })
                    }
                    className="h-9 px-3.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Bloquear Venda (Estoque Vinculado)
                  </button>
                </div>
              )}
            </CrudFormSection>
          </>
        ) : (
          <>
            <CrudFormSection
              title="Identificação do Veículo"
              icon={<CarFront className="w-3.5 h-3.5" />}
            >
              <CrudField label="Chassi (VIN 17 caracteres)" required error={errors.vinChassi} span={2}>
                <CrudInput
                  mono
                  maxLength={17}
                  value={draft.vinChassi}
                  hasError={Boolean(errors.vinChassi)}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      vinChassi: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17),
                    }))
                  }
                  placeholder="9BRK9AAG5R0148201"
                />
              </CrudField>
              <CrudField label="Placa Mercosul" required error={errors.plate}>
                <CrudInput
                  mono
                  value={draft.plate}
                  hasError={Boolean(errors.plate)}
                  onChange={(e) => setDraft((d) => ({ ...d, plate: maskMercosulPlate(e.target.value) }))}
                  placeholder="PEB4E21"
                />
              </CrudField>
              <CrudField label="RENAVAM" required error={errors.renavam}>
                <CrudInput
                  mono
                  value={draft.renavam}
                  hasError={Boolean(errors.renavam)}
                  onChange={(e) => setDraft((d) => ({ ...d, renavam: maskRenavam(e.target.value) }))}
                  placeholder="01234567890"
                />
              </CrudField>
              <CrudField label="Marca" required error={errors.brand}>
                <CrudInput
                  value={draft.brand}
                  hasError={Boolean(errors.brand)}
                  onChange={(e) => setDraft((d) => ({ ...d, brand: e.target.value }))}
                  placeholder="Ex.: Toyota"
                />
              </CrudField>
              <CrudField label="Modelo / Versão" required error={errors.model}>
                <CrudInput
                  value={draft.model}
                  hasError={Boolean(errors.model)}
                  onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
                  placeholder="Ex.: Corolla Cross XRE"
                />
              </CrudField>
              <CrudField label="UF de Emplacamento">
                <CrudSelect
                  value={draft.uf}
                  onChange={(e) => setDraft((d) => ({ ...d, uf: e.target.value }))}
                >
                  {UF_LIST.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </CrudSelect>
              </CrudField>
            </CrudFormSection>

            <CrudFormSection
              title="Especificações & Documento CRV"
              icon={<FileBadge2 className="w-3.5 h-3.5" />}
            >
              <CrudField label="Ano Fabricação">
                <CrudInput
                  mono
                  value={draft.yearFab}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, yearFab: e.target.value.replace(/\D/g, '').slice(0, 4) }))
                  }
                  placeholder="2024"
                />
              </CrudField>
              <CrudField label="Ano Modelo">
                <CrudInput
                  mono
                  value={draft.yearModel}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, yearModel: e.target.value.replace(/\D/g, '').slice(0, 4) }))
                  }
                  placeholder="2024"
                />
              </CrudField>
              <CrudField label="Cor">
                <CrudInput
                  value={draft.color}
                  onChange={(e) => setDraft((d) => ({ ...d, color: e.target.value }))}
                  placeholder="Prata"
                />
              </CrudField>
              <CrudField label="Quilometragem (KM)">
                <CrudInput
                  mono
                  value={draft.odometerKm}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, odometerKm: e.target.value.replace(/\D/g, '').slice(0, 7) }))
                  }
                  placeholder="25000"
                />
              </CrudField>
              <CrudField label="Nº do CRV">
                <CrudInput
                  mono
                  value={draft.crvNumber}
                  onChange={(e) => setDraft((d) => ({ ...d, crvNumber: e.target.value }))}
                  placeholder="Opcional na avaliação"
                />
              </CrudField>
              <CrudField label="Cód. Segurança CRV">
                <CrudInput
                  mono
                  value={draft.crvSecurityCode}
                  onChange={(e) => setDraft((d) => ({ ...d, crvSecurityCode: e.target.value }))}
                  placeholder="Opcional na avaliação"
                />
              </CrudField>
            </CrudFormSection>
          </>
        )
      }
    />
  );
}
