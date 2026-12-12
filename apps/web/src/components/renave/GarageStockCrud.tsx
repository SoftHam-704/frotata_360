import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { canGarage } from '../garage/garageRoles';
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
import { CrvConfirmDialog, VehicleCorrections } from './GarageStockActions';
import {
  createRenaveStockVehicleApi,
  onGarageChanged,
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
  /** Papel do login: esconde o que o papel nao pode; a trava e o servidor (H2 do v6). */
  userRole?: string;
  onNavigate?: (target: 'dealer-entry' | 'dealer-sale' | 'dealer-renave-book') => void;
  /** Abre a venda já com este veículo escolhido; sem ela, "Vender" só navega. */
  onSellVehicle?: (vehicleId: string) => void;
}

interface VehicleDraft {
  vinChassi: string;
  plate: string;
  renavam: string;
  brand: string;
  model: string;
  version: string;
  yearFab: string;
  yearModel: string;
  color: string;
  odometerKm: string;
  crvNumber: string;
  crvSecurityCode: string;
  uf: string;
}

/** Cadastro sem valor de reserva: ano, cor, km e UF vêm do documento e do painel do veículo. */
function emptyDraft(uf = ''): VehicleDraft {
  return {
    vinChassi: '',
    plate: '',
    renavam: '',
    brand: '',
    model: '',
    version: '',
    yearFab: '',
    yearModel: '',
    color: '',
    odometerKm: '',
    crvNumber: '',
    crvSecurityCode: '',
    uf,
  };
}

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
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

export function GarageStockCrud({ authToken, userRole, onNavigate, onSellVehicle }: GarageStockCrudProps) {
  const canFlagLinked = canGarage(userRole, 'marcarVinculado');
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingVehicle, setEditingVehicle] = useState<RenaveStockVehicleApi | null>(null);
  const [draft, setDraft] = useState<VehicleDraft>(() => emptyDraft(''));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [aptDialog, setAptDialog] = useState<{ id: string; plate: string } | null>(null);
  const [aptSource, setAptSource] = useState('');
  const [aptDebts, setAptDebts] = useState<'' | 'sim' | 'nao'>('');
  const [aptGravame, setAptGravame] = useState<'' | 'sim' | 'nao'>('');
  const [aptError, setAptError] = useState('');
  const [aptBusy, setAptBusy] = useState(false);
  const [linkedReason, setLinkedReason] = useState('Pendência documental / multa pós-entrada');
  const [linkedKind, setLinkedKind] = useState('');
  const [crvTarget, setCrvTarget] = useState<{ id: string; plate: string } | null>(null);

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

  // outra aba gravou (venda, estorno, cancelamento...): recarrega e tira o aviso de sucesso antigo
  useEffect(
    () =>
      onGarageChanged(() => {
        setToast((t) => (t?.tone === 'regular' ? null : t));
        void load();
      }),
    [load],
  );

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
    setDraft(emptyDraft(data?.pilotUf ?? ''));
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
    if (!/^\d{4}$/.test(draft.yearFab)) next.yearFab = 'Informe o ano de fabricação (4 dígitos).';
    if (!/^\d{4}$/.test(draft.yearModel)) next.yearModel = 'Informe o ano do modelo (4 dígitos).';
    if (!draft.color.trim()) next.color = 'Informe a cor do documento.';
    if (draft.odometerKm === '') next.odometerKm = 'Informe a quilometragem do painel.';
    if (!draft.uf) next.uf = 'Escolha a UF de emplacamento.';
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
        version: draft.version.trim() || null,
        yearFab: Number(draft.yearFab),
        yearModel: Number(draft.yearModel),
        color: draft.color.trim(),
        odometerKm: Number(draft.odometerKm),
        crvNumber: draft.crvNumber.trim() || null,
        // só escrita: o servidor nunca devolve o código de segurança do CRV
        crvSecurityCode: draft.crvSecurityCode.trim() || null,
        uf: draft.uf,
      });
      await load();
      showToast('regular', `Veículo ${created.plate} cadastrado no pátio em avaliação.`);
      if (mode === 'save-and-new') {
        setDraft(emptyDraft(data?.pilotUf ?? ''));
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

  /** D-29 / A-18: a aptidao nunca e declarada por clique unico; origem, debitos e gravame sao escolhas explicitas. */
  const openAptitudeDialog = (target: { id: string; plate: string }) => {
    setAptDialog(target);
    setAptSource('');
    setAptDebts('');
    setAptGravame('');
    setAptError('');
  };

  const confirmAptitude = async () => {
    if (!aptDialog) return;
    if (!aptSource) return setAptError('Escolha a origem da informação de aptidão.');
    if (!aptDebts) return setAptError('Informe se há débitos em aberto.');
    if (!aptGravame) return setAptError('Informe se há gravame ativo.');
    setAptBusy(true);
    setAptError('');
    try {
      await runRenaveAptitudeApi(authToken, aptDialog.id, {
        hasOpenDebts: aptDebts === 'sim',
        hasActiveGravame: aptGravame === 'sim',
        aptitudeSource: aptSource,
      });
      const plate = aptDialog.plate;
      setAptDialog(null);
      await load();
      showToast('regular', `Aptidão declarada para ${plate}.`);
    } catch (err) {
      setAptError(err instanceof Error ? err.message : 'Não foi possível declarar a aptidão.');
    } finally {
      setAptBusy(false);
    }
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
                <span
                  title="Registro interno (RENAVE simulado, não enviado)"
                  className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-data text-[9px] font-bold text-emerald-300"
                >
                  Registro interno
                </span>
              )}
              {renaveWarn && (
                <span
                  title="Pendência registrada na loja (RENAVE simulado, não enviado)"
                  className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-data text-[9px] font-bold text-amber-300"
                >
                  Pendência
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
          // compra 0 = sem dado (o painel trata igual): custo e margem ficam "—", nunca um número inventado
          const costKnown = r.purchaseValueCents > 0;
          const totalCost = costKnown ? r.purchaseValueCents + r.prepCostCents : null;
          const margin = r.saleValueCents && totalCost !== null ? r.saleValueCents - totalCost : null;
          return (
            <div className="font-data text-right">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                {r.saleValueCents ? fmtBrl(r.saleValueCents) : fmtBrl(totalCost)}
              </p>
              <p
                title="Margem bruta estimada = venda − compra − preparação"
                className={`text-[10px] ${margin === null ? 'text-[var(--text-muted)]' : margin < 0 ? 'text-red-400' : 'text-emerald-400'}`}
              >
                {r.saleValueCents
                  ? margin !== null
                    ? `Margem bruta ${margin < 0 ? '−' : '+'}${fmtBrl(Math.abs(margin))}`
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

  const subtitleSummary = `${vehicles.length} veículos · ${data?.kpis.emEstoque ?? 0} disponíveis · ${data?.kpis.estoqueVinculado ?? 0} pendência(s) · ${data?.pilotUf ? `UF ${data.pilotUf}` : 'UF da loja não configurada'}`;

  return (
    <>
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
            title="Registros RENAVE são internos e simulados: nada é enviado até haver integradora autorizada em produção."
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
              onClick={() => setCrvTarget({ id: row.id, plate: row.plate })}
              title="Registrar o novo CRV (CRLV-e) — registro interno"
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
              onClick={() => openAptitudeDialog({ id: row.id, plate: row.plate })}
              title="Consulta de débitos e restrições (art. 11, § 2º)"
              className="h-8 px-2 rounded-lg bg-[#033744] hover:bg-[#047C94] text-[#68ACBF] hover:text-white border border-[#68ACBF]/30 font-data text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Declarar aptidão
            </button>
          );
        }
        if (row.stockState === 'EM_ESTOQUE' && onNavigate) {
          return (
            <button
              type="button"
              onClick={() => (onSellVehicle ? onSellVehicle(row.id) : onNavigate('dealer-sale'))}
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
                    {editingVehicle.brand} {editingVehicle.model} {editingVehicle.version ?? ''} · {editingVehicle.yearFab}/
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
              <CrudField label="Registro interno de entrada (RENAVE simulado, não enviado)">
                <CrudInput mono disabled value={editingVehicle.renaveEntryProtocol ?? 'Pendente'} />
              </CrudField>
              <CrudField label="Registro interno de saída (RENAVE simulado, não enviado)">
                <CrudInput mono disabled value={editingVehicle.renaveExitProtocol ?? '—'} />
              </CrudField>
              <CrudField label="Código de segurança do CRV">
                <CrudInput mono disabled value={`informado: ${editingVehicle.crvSecurityCodeInformed ? 'sim' : 'não'}`} />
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
                      onClick={() => openAptitudeDialog({ id: editingVehicle.id, plate: editingVehicle.plate })}
                      className="h-9 px-3.5 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Declarar aptidão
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
                    onClick={() => (onSellVehicle ? onSellVehicle(editingVehicle.id) : onNavigate('dealer-sale'))}
                    className="h-9 px-4 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Registrar Venda deste Veículo
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}

                {editingVehicle.stockState === 'VENDIDO_AGUARDANDO_CRV' && (
                  <button
                    type="button"
                    onClick={() => setCrvTarget({ id: editingVehicle.id, plate: editingVehicle.plate })}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Registrar novo CRV (CRLV-e) e baixar
                  </button>
                )}
              </div>

              {editingVehicle.stockState === 'EM_ESTOQUE' && !canFlagLinked && (
                <p className="sm:col-span-2 pt-3 border-t border-[var(--border-subtle)] text-xs text-amber-200">
                  Marcar estoque vinculado é com o Gerente ou o Dono. Peça ao gerente da loja.
                </p>
              )}
              {editingVehicle.stockState === 'EM_ESTOQUE' && canFlagLinked && (
                <div className="sm:col-span-2 pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                  <CrudField label="Sinalizar Pendência Documental (Estoque Vinculado)">
                    <CrudInput
                      value={linkedReason}
                      onChange={(e) => setLinkedReason(e.target.value)}
                      placeholder="Motivo da pendência ou bloqueio (sem CPF nem CNPJ)..."
                    />
                  </CrudField>
                  <CrudField label="Tipo do vínculo" required>
                    <CrudSelect value={linkedKind} onChange={(e) => setLinkedKind(e.target.value)}>
                      <option value="">Escolha…</option>
                      <option value="DEBITO">Débito</option>
                      <option value="RESTRICAO">Restrição / gravame</option>
                      <option value="OUTRA">Outra</option>
                    </CrudSelect>
                  </CrudField>
                  <button
                    type="button"
                    disabled={busyAction || !linkedKind}
                    onClick={() =>
                      void runQuickAction(async () => {
                        await flagRenaveLinkedStockApi(authToken, editingVehicle.id, linkedReason, linkedKind);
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

              <VehicleCorrections
                key={editingVehicle.id}
                authToken={authToken}
                userRole={userRole}
                vehicle={editingVehicle}
                onDone={(message) => {
                  showToast('regular', message);
                  void load();
                }}
              />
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
              <CrudField label="Modelo" required error={errors.model}>
                <CrudInput
                  value={draft.model}
                  hasError={Boolean(errors.model)}
                  onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
                  placeholder="Ex.: Corolla Cross"
                />
              </CrudField>
              <CrudField label="Versão">
                <CrudInput
                  value={draft.version}
                  onChange={(e) => setDraft((d) => ({ ...d, version: e.target.value }))}
                  placeholder="Ex.: XRE"
                />
              </CrudField>
              <CrudField label="UF de Emplacamento" required error={errors.uf}>
                <CrudSelect
                  value={draft.uf}
                  onChange={(e) => setDraft((d) => ({ ...d, uf: e.target.value }))}
                >
                  <option value="">Escolha a UF…</option>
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
              <CrudField label="Ano Fabricação" required error={errors.yearFab}>
                <CrudInput
                  mono
                  value={draft.yearFab}
                  hasError={Boolean(errors.yearFab)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, yearFab: e.target.value.replace(/\D/g, '').slice(0, 4) }))
                  }
                  placeholder="AAAA"
                />
              </CrudField>
              <CrudField label="Ano Modelo" required error={errors.yearModel}>
                <CrudInput
                  mono
                  value={draft.yearModel}
                  hasError={Boolean(errors.yearModel)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, yearModel: e.target.value.replace(/\D/g, '').slice(0, 4) }))
                  }
                  placeholder="AAAA"
                />
              </CrudField>
              <CrudField label="Cor" required error={errors.color}>
                <CrudInput
                  value={draft.color}
                  hasError={Boolean(errors.color)}
                  onChange={(e) => setDraft((d) => ({ ...d, color: e.target.value }))}
                  placeholder="cor do documento"
                />
              </CrudField>
              <CrudField label="Quilometragem (KM)" required error={errors.odometerKm}>
                <CrudInput
                  mono
                  value={draft.odometerKm}
                  hasError={Boolean(errors.odometerKm)}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, odometerKm: e.target.value.replace(/\D/g, '').slice(0, 7) }))
                  }
                  placeholder="km do painel"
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
              <CrudField label="Cód. Segurança CRV" hint="Só escrita: depois de gravado, o sistema não mostra o código.">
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
    {crvTarget && (
      <CrvConfirmDialog
        authToken={authToken}
        vehicle={crvTarget}
        onClose={() => setCrvTarget(null)}
        onDone={(message) => {
          setCrvTarget(null);
          showToast('regular', message);
          void load();
        }}
      />
    )}
    {aptDialog && createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Declarar aptidão"
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
      >
        <div className="w-full max-w-md max-h-full overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h3 className="text-base font-bold text-[var(--text-primary)]">Declarar aptidão · {aptDialog.plate}</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Declaração da loja, gravada com a origem da informação, o autor e a data. Não é consulta ao DETRAN.
          </p>
          <label className="block text-xs text-[var(--text-secondary)]">
            Origem da informação
            <select
              value={aptSource}
              onChange={(e) => setAptSource(e.target.value)}
              className="mt-1 w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">Escolha…</option>
              <option value="Declaração do operador">Declaração do operador</option>
              <option value="Documento apresentado">Documento apresentado</option>
              <option value="Vistoria da loja">Vistoria da loja</option>
              <option value="Outra">Outra</option>
            </select>
          </label>
          <label className="block text-xs text-[var(--text-secondary)]">
            Há débitos em aberto?
            <select
              value={aptDebts}
              onChange={(e) => setAptDebts(e.target.value as '' | 'sim' | 'nao')}
              className="mt-1 w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">Escolha…</option>
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </label>
          <label className="block text-xs text-[var(--text-secondary)]">
            Há gravame ativo?
            <select
              value={aptGravame}
              onChange={(e) => setAptGravame(e.target.value as '' | 'sim' | 'nao')}
              className="mt-1 w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
            >
              <option value="">Escolha…</option>
              <option value="nao">Não</option>
              <option value="sim">Sim</option>
            </select>
          </label>
          {aptError && (
            <p role="alert" className="text-xs" style={{ color: 'var(--status-critical)' }}>
              {aptError}
            </p>
          )}
          <div className="sticky -bottom-5 -mx-5 -mb-5 px-5 py-3 flex justify-end gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <button
              type="button"
              disabled={aptBusy}
              onClick={() => setAptDialog(null)}
              className="h-9 px-3.5 rounded-lg border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={aptBusy}
              onClick={() => void confirmAptitude()}
              className="h-9 px-3.5 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {aptBusy ? 'Gravando…' : 'Confirmar declaração'}
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )}
    </>
  );
}
