import React, { useMemo, useState } from 'react';
import {
  Building2,
  ClipboardCheck,
  FileBadge2,
  Truck,
} from 'lucide-react';
import {
  UF_LIST,
  VehicleRecord,
  civilDayOfIsoSP,
  computeDateValidityStatus,
} from '../../../data/crudSeedData';
import type { ControlTowerVehicle } from '../../../lib/apiClient';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudSelect,
  CrudSwitch,
  CrudTextarea,
  maskCnpj,
  maskMercosulPlate,
  maskRenavam,
} from '../CrudFormSection';
import {
  CrudColumn,
  CrudTabId,
  CrudToast,
  CrudTwoTabShell,
} from '../CrudTwoTabShell';
import { MercosulPlate } from '../MercosulPlate';
import { StatusPill } from '../StatusPill';

interface VehicleDraft {
  id: string;
  plate: string;
  model: string;
  renavam: string;
  uf: string;
  crlvValidUntil: string;
  exerciseYear: string;
  hasGravame: boolean;
  filialCnpj: string;
  filialName: string;
  primaryDriver: string;
  active: boolean;
  notes: string;
  createdAt: string;
}

function createEmptyVehicleDraft(nextIndex: number): VehicleDraft {
  return {
    id: `VEI-${String(nextIndex).padStart(3, '0')}`,
    plate: '',
    model: '',
    renavam: '',
    uf: '',
    crlvValidUntil: '',
    exerciseYear: '',
    hasGravame: false,
    filialCnpj: '',
    filialName: '',
    primaryDriver: '',
    active: true,
    notes: '',
    createdAt: 'Pendente de gravação',
  };
}

function toDraft(record: VehicleRecord): VehicleDraft {
  return {
    id: record.id,
    plate: record.plate,
    model: record.model,
    renavam: record.renavam,
    uf: record.uf,
    crlvValidUntil: record.crlvValidUntil,
    exerciseYear: record.exerciseYear ? String(record.exerciseYear) : '',
    hasGravame: record.hasGravame,
    filialCnpj: record.filialCnpj,
    filialName: record.filialName,
    primaryDriver: record.primaryDriver,
    active: record.active,
    notes: record.notes,
    createdAt: record.createdAt,
  };
}

export interface VehiclesCrudProps {
  companyCnpj: string;
  vehicles: ControlTowerVehicle[];
  onCreate: (payload: {
    plate: string;
    renavam: string;
    uf: string;
    modelName: string;
    crlvExpiresAt?: string;
    hasActiveGravame?: boolean;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    payload: {
      plate: string;
      renavam: string;
      uf: string;
      modelName: string;
      crlvExpiresAt?: string;
      hasActiveGravame?: boolean;
      status: 'ACTIVE' | 'INACTIVE';
    },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function VehiclesCrud({
  companyCnpj,
  vehicles,
  onCreate,
  onUpdate,
  onDelete,
}: VehiclesCrudProps) {
  const records: VehicleRecord[] = useMemo(() => {
    return vehicles.map((v) => {
      const crlvIso = civilDayOfIsoSP(v.crlvExpiresAt);
      const validity = computeDateValidityStatus(crlvIso);
      return {
        id: v.id,
        plate: v.plate,
        model: v.modelName || '',
        renavam: v.renavam,
        uf: v.uf,
        crlvValidUntil: crlvIso,
        crlvStatusLabel: validity.label,
        crlvTone: validity.tone,
        // o servidor nao guarda o ano de exercicio; 0 = sem dado (nunca o ano de hoje)
        exerciseYear: 0,
        hasGravame: v.hasActiveGravame,
        filialCnpj: companyCnpj,
        filialName: `Unidade / ${v.uf}`,
        primaryDriver: v.primaryDriver || 'Sem condutor fixo',
        active: v.status !== 'INACTIVE',
        notes: '',
        createdAt: v.createdAt || '—',
      };
    });
  }, [vehicles, companyCnpj]);

  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<VehicleDraft>(() => ({
    ...createEmptyVehicleDraft(vehicles.length + 1),
    filialCnpj: companyCnpj,
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [ufFilter, setUfFilter] = useState('all');

  const showToast = (tone: CrudToast['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  };

  const ufsPresent = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.uf))).sort();
  }, [records]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((row) => {
      if (statusFilter === 'active' && !row.active) return false;
      if (statusFilter === 'inactive' && row.active) return false;
      if (statusFilter === 'crlv_warning' && row.crlvTone !== 'warning') return false;
      if (statusFilter === 'crlv_critical' && row.crlvTone !== 'critical') return false;
      if (ufFilter !== 'all' && row.uf !== ufFilter) return false;
      if (!q) return true;
      return (
        row.plate.toLowerCase().includes(q) ||
        row.model.toLowerCase().includes(q) ||
        row.renavam.toLowerCase().includes(q) ||
        row.primaryDriver.toLowerCase().includes(q) ||
        row.filialName.toLowerCase().includes(q)
      );
    });
  }, [records, search, statusFilter, ufFilter]);

  const noDateCount = records.filter((r) => !r.crlvValidUntil).length;
  const expiredCount = records.filter((r) => r.crlvTone === 'critical').length;
  const warningCount = records.filter((r) => r.crlvValidUntil && r.crlvTone === 'warning').length;
  const subtitleSummary = `${records.length} veículos · ${expiredCount} CRLV-e vencido · ${warningCount} vencendo ≤30d${noDateCount ? ` · ${noDateCount} sem validade informada` : ''}`;

  const handleCreateNew = () => {
    setEditingId(null);
    setDraft(createEmptyVehicleDraft(records.length + 1));
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = (row: VehicleRecord) => {
    setEditingId(row.id);
    setDraft(toDraft(row));
    setErrors({});
    setActiveTab('form');
  };

  const handleDeleteRow = async (row: VehicleRecord) => {
    try {
      await onDelete(row.id);
      if (editingId === row.id) {
        setEditingId(null);
        setDraft({ ...createEmptyVehicleDraft(records.length), filialCnpj: companyCnpj });
      }
      showToast('critical', `Veículo ${row.plate} (${row.model}) removido do SaveInCloud.`);
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao excluir veículo.');
    }
  };

  const validateDraft = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (draft.plate.trim().length < 7) {
      nextErrors.plate = 'Informe a placa completa com 7 caracteres (Mercosul ou padrão).';
    }
    if (!draft.model.trim()) {
      nextErrors.model = 'Informe marca e modelo do veículo.';
    }
    if (draft.renavam.trim().length < 9) {
      nextErrors.renavam = 'RENAVAM deve conter entre 9 e 11 dígitos numéricos.';
    }
    if (!draft.uf) {
      nextErrors.uf = 'Selecione a UF de registro.';
    }
    // A4: na edicao a validade em branco = manter o que esta gravado (nunca inventar nem apagar); na criacao e obrigatoria
    if (!editingId && !draft.crlvValidUntil) {
      nextErrors.crlvValidUntil = 'Informe a validade do CRLV-e.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSaveForm = async (mode: 'save' | 'save-and-new') => {
    if (!validateDraft()) return;

    try {
      if (editingId) {
        await onUpdate(editingId, {
          plate: draft.plate.toUpperCase(),
          renavam: draft.renavam.trim(),
          uf: draft.uf,
          modelName: draft.model.trim(),
          ...(draft.crlvValidUntil ? { crlvExpiresAt: draft.crlvValidUntil } : {}),
          hasActiveGravame: draft.hasGravame,
          status: draft.active ? 'ACTIVE' : 'INACTIVE',
        });
        showToast('regular', `Veículo ${draft.plate.toUpperCase()} atualizado no SaveInCloud.`);
        setActiveTab('list');
        setEditingId(null);
      } else {
        await onCreate({
          plate: draft.plate.toUpperCase(),
          renavam: draft.renavam.trim(),
          uf: draft.uf,
          modelName: draft.model.trim(),
          crlvExpiresAt: draft.crlvValidUntil,
          hasActiveGravame: draft.hasGravame,
        });
        if (mode === 'save-and-new') {
          showToast('regular', `Veículo ${draft.plate.toUpperCase()} salvo no SaveInCloud. Pronto para novo registro.`);
          setDraft({ ...createEmptyVehicleDraft(records.length + 2), filialCnpj: companyCnpj });
          setErrors({});
        } else {
          showToast('regular', `Veículo ${draft.plate.toUpperCase()} gravado em renave.frotas.`);
          setActiveTab('list');
        }
      }
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao salvar veículo.');
    }
  };

  const columns: CrudColumn<VehicleRecord>[] = useMemo(
    () => [
      {
        key: 'plate',
        header: 'Placa',
        width: 112,
        minWidth: 100,
        sortValue: (r) => r.plate,
        exportValue: (r) => r.plate,
        render: (r) => <MercosulPlate plate={r.plate} size="xs" />,
      },
      {
        key: 'model',
        header: 'Modelo',
        width: 225,
        minWidth: 150,
        sortValue: (r) => r.model,
        exportValue: (r) => r.model,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-bold text-[var(--text-primary)] truncate">{r.model || 'Modelo não informado'}</p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {r.primaryDriver} · {r.filialName}
            </p>
          </div>
        ),
      },
      {
        key: 'renavam',
        header: 'RENAVAM',
        width: 126,
        minWidth: 105,
        sortValue: (r) => r.renavam,
        exportValue: (r) => r.renavam,
        render: (r) => (
          <span className="font-data text-[var(--text-secondary)]">{r.renavam}</span>
        ),
      },
      {
        key: 'uf',
        header: 'UF',
        width: 66,
        minWidth: 56,
        align: 'center',
        sortValue: (r) => r.uf,
        exportValue: (r) => r.uf,
        render: (r) => (
          <span className="font-data font-bold text-[var(--text-primary)]">{r.uf}</span>
        ),
      },
      {
        key: 'crlv',
        header: 'CRLV-e',
        width: 138,
        minWidth: 120,
        sortValue: (r) => r.crlvValidUntil,
        exportValue: (r) => `${r.crlvStatusLabel} (${r.crlvValidUntil})`,
        render: (r) => <StatusPill tone={r.crlvTone} label={r.crlvStatusLabel} />,
      },
      {
        key: 'gravame',
        header: 'Gravame',
        width: 108,
        minWidth: 92,
        sortValue: (r) => (r.hasGravame ? 'Ativo' : 'Livre'),
        exportValue: (r) => (r.hasGravame ? 'Gravame Ativo' : 'Livre'),
        render: (r) => (
          <span
            className={`font-data text-[11px] font-medium ${
              r.hasGravame
                ? 'text-[var(--status-warning)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {r.hasGravame ? 'SNG Ativo' : 'Livre'}
          </span>
        ),
      },
      {
        key: 'active',
        header: 'Situação',
        width: 104,
        minWidth: 92,
        sortValue: (r) => (r.active ? 'Ativo' : 'Inativo'),
        exportValue: (r) => (r.active ? 'Ativo' : 'Inativo'),
        render: (r) => (
          <StatusPill
            tone={r.active ? 'regular' : 'neutral'}
            label={r.active ? 'Ativo' : 'Inativo'}
            showIcon={false}
          />
        ),
      },
    ],
    []
  );

  return (
    <CrudTwoTabShell
      breadcrumb="CADASTROS · FROTA CIRCULANTE"
      title="Veículos"
      entitySingular="Veículo"
      entityIcon={<Truck className="w-5 h-5" aria-hidden="true" />}
      subtitleSummary={subtitleSummary}
      rows={filteredRows}
      totalCount={records.length}
      columns={columns}
      searchPlaceholder="Buscar por placa, modelo, RENAVAM ou motorista..."
      searchValue={search}
      onSearchChange={setSearch}
      filters={[
        {
          id: 'vehicle-status',
          label: 'Situação',
          value: statusFilter,
          onChange: setStatusFilter,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'active', label: 'Ativos' },
            { value: 'inactive', label: 'Inativos' },
            { value: 'crlv_warning', label: 'CRLV-e Vencendo' },
            { value: 'crlv_critical', label: 'CRLV-e Vencido' },
          ],
        },
        {
          id: 'vehicle-uf',
          label: 'UF',
          value: ufFilter,
          onChange: setUfFilter,
          options: [
            { value: 'all', label: 'Todas UFs' },
            ...ufsPresent.map((uf) => ({ value: uf, label: uf })),
          ],
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isEditing={editingId !== null}
      editingBadge={editingId ? draft.plate || editingId : activeTab === 'form' ? 'NOVO' : undefined}
      editingTitle={
        editingId ? `Editando Veículo · ${draft.plate}` : 'Novo Veículo'
      }
      editingSubtitle={
        editingId
          ? `ID ${draft.id} · Cadastrado em ${draft.createdAt} · Trilha WORM SERPRO ativa`
          : `ID previsto ${draft.id} · Preencha os dados para habilitar o monitoramento e-Frotas`
      }
      onCreateNew={handleCreateNew}
      onEditRow={handleEditRow}
      onDeleteRow={handleDeleteRow}
      onCancelForm={() => {
        setErrors({});
        setActiveTab('list');
      }}
      onSaveForm={handleSaveForm}
      exportFileName="softham-frotas360-veiculos"
      toast={toast}
      onDismissToast={() => setToast(null)}
      formContent={
        <>
          {/* Seção 1: Identificação do Veículo */}
          <CrudFormSection
            title="Identificação do Veículo"
            icon={<Truck className="w-3.5 h-3.5" />}
            rightBadge={
              draft.plate ? <MercosulPlate plate={draft.plate} size="xs" /> : null
            }
          >
            <CrudField label="ID Interno" htmlFor="veh-id">
              <CrudInput id="veh-id" value={draft.id} disabled mono />
            </CrudField>

            <CrudField label="Placa Mercosul" htmlFor="veh-plate" required error={errors.plate}>
              <CrudInput
                id="veh-plate"
                mono
                value={draft.plate}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, plate: maskMercosulPlate(e.target.value) }))
                }
                placeholder="Ex.: HRN0F12"
                hasError={Boolean(errors.plate)}
              />
            </CrudField>

            <CrudField label="RENAVAM" htmlFor="veh-renavam" required error={errors.renavam}>
              <CrudInput
                id="veh-renavam"
                mono
                value={draft.renavam}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, renavam: maskRenavam(e.target.value) }))
                }
                placeholder="11 dígitos numéricos"
                hasError={Boolean(errors.renavam)}
              />
            </CrudField>

            <CrudField label="UF de Registro" htmlFor="veh-uf" required error={errors.uf}>
              <CrudSelect
                id="veh-uf"
                mono
                value={draft.uf}
                onChange={(e) => setDraft((d) => ({ ...d, uf: e.target.value }))}
              >
                <option value="">Selecione</option>
                {UF_LIST.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </CrudSelect>
            </CrudField>

            <CrudField
              label="Marca / Modelo"
              htmlFor="veh-model"
              required
              span={2}
              error={errors.model}
            >
              <CrudInput
                id="veh-model"
                value={draft.model}
                onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
                placeholder="Ex.: I/JEEP CHEROKEE LIMITED ou Volvo FH 540 6x4"
                hasError={Boolean(errors.model)}
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 2: Documentação & CRLV-e */}
          <CrudFormSection
            title="Documentação & CRLV-e"
            icon={<FileBadge2 className="w-3.5 h-3.5" />}
          >
            <CrudField
              label="Validade CRLV-e"
              htmlFor="veh-crlv"
              required={!editingId}
              error={errors.crlvValidUntil}
            >
              <CrudInput
                id="veh-crlv"
                type="date"
                mono
                value={draft.crlvValidUntil}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, crlvValidUntil: e.target.value }))
                }
                hasError={Boolean(errors.crlvValidUntil)}
              />
            </CrudField>

            <CrudField label="Ano Exercício" htmlFor="veh-year">
              <CrudInput
                id="veh-year"
                type="number"
                mono
                min={2020}
                max={2030}
                value={draft.exerciseYear}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, exerciseYear: e.target.value }))
                }
              />
            </CrudField>

            <CrudField label="Gravame SNG / Alienação" span={2}>
              <CrudSwitch
                id="veh-gravame"
                checked={draft.hasGravame}
                onChange={(checked) => setDraft((d) => ({ ...d, hasGravame: checked }))}
                activeLabel="Gravame Ativo"
                inactiveLabel="Sem Gravame (Livre)"
                description="Sinaliza financiamento ou alienação fiduciária registrada no SNG."
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 3: Vínculo Operacional */}
          <CrudFormSection
            title="Vínculo Operacional"
            icon={<Building2 className="w-3.5 h-3.5" />}
          >
            <CrudField label="CNPJ Proprietário / Filial" htmlFor="veh-cnpj">
              <CrudInput
                id="veh-cnpj"
                mono
                value={draft.filialCnpj}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, filialCnpj: maskCnpj(e.target.value) }))
                }
                placeholder="00.000.000/0001-00"
              />
            </CrudField>

            <CrudField label="Unidade / Filial" htmlFor="veh-filial">
              <CrudInput
                id="veh-filial"
                value={draft.filialName}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, filialName: e.target.value }))
                }
                placeholder="Ex.: unidade ou base do veículo"
              />
            </CrudField>

            <CrudField
              label="Motorista Principal"
              htmlFor="veh-driver"
              span={2}
              hint="Usado como fallback de escala local quando não houver MDF-e ou viagem ativa."
            >
              <CrudInput
                id="veh-driver"
                value={draft.primaryDriver}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, primaryDriver: e.target.value }))
                }
                placeholder="Nome completo do condutor habitual"
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 4: Status & Auditoria */}
          <CrudFormSection
            title="Status & Auditoria"
            icon={<ClipboardCheck className="w-3.5 h-3.5" />}
          >
            <CrudField label="Situação na Frota" span={2}>
              <CrudSwitch
                id="veh-active"
                checked={draft.active}
                onChange={(checked) => setDraft((d) => ({ ...d, active: checked }))}
                activeLabel="Ativo — Monitorado no SERPRO e-Frotas"
                inactiveLabel="Inativo — Fora de circulação"
              />
            </CrudField>

            <CrudField label="Observações Operacionais" htmlFor="veh-notes" span={2}>
              <CrudTextarea
                id="veh-notes"
                value={draft.notes}
                onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                placeholder="Histórico de manutenção, restrições ou observações de licenciamento..."
              />
            </CrudField>
          </CrudFormSection>
        </>
      }
    />
  );
}
