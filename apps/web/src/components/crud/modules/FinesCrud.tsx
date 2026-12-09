import React, { useMemo, useState } from 'react';
import {
  BadgeDollarSign,
  FileText,
  FileWarning,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  FineFlowStatus,
  FineRecord,
} from '../../../data/crudSeedData';
import { InfractionItem, formatBRL } from '../../../data/fleetData';
import type { ControlTowerDriver } from '../../../lib/apiClient';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudSelect,
  CrudSwitch,
  CrudTextarea,
  maskMercosulPlate,
} from '../CrudFormSection';
import {
  CrudColumn,
  CrudTabId,
  CrudToast,
  CrudTwoTabShell,
} from '../CrudTwoTabShell';
import { MercosulPlate } from '../MercosulPlate';
import { StatusPill, StatusPillTone } from '../StatusPill';

const ORGANS = ['PRF', 'DER-SP', 'DNIT', 'CET-SP', 'ARTESP', 'DETRAN-MS', 'DETRAN-MG', 'DETRAN-PR'];

const FLOW_STATUSES: FineFlowStatus[] = [
  'Aguardando Condutor',
  'Link Enviado',
  'Indicação Confirmada',
  'Em Contestação',
];

interface FineDraft {
  id: string;
  aitNumber: string;
  plate: string;
  organ: string;
  ctbCode: string;
  dateTime: string;
  infractionShort: string;
  description: string;
  location: string;
  originalValue: string;
  sneEligible: boolean;
  nicDeadline: string;
  indicatedDriver: string;
  status: FineFlowStatus;
  createdAt: string;
}

function computeDaysLeft(isoDate: string): number {
  if (!isoDate) return 0;
  const ref = new Date('2026-12-09T12:00:00');
  const target = new Date(`${isoDate}T12:00:00`);
  return Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
}

function formatBrDate(isoDate: string): string {
  if (!isoDate || !isoDate.includes('-')) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function getStatusTone(status: FineFlowStatus): StatusPillTone {
  switch (status) {
    case 'Indicação Confirmada':
      return 'regular';
    case 'Link Enviado':
      return 'accent';
    case 'Em Contestação':
      return 'critical';
    default:
      return 'warning';
  }
}

function createEmptyFineDraft(nextIndex: number): FineDraft {
  return {
    id: `AIT-${String(nextIndex).padStart(3, '0')}`,
    aitNumber: '',
    plate: '',
    organ: 'PRF',
    ctbCode: 'Art. 218, II',
    dateTime: '09/12/2026 08:30',
    infractionShort: '',
    description: '',
    location: '',
    originalValue: '195.23',
    sneEligible: true,
    nicDeadline: '2026-12-18',
    indicatedDriver: '',
    status: 'Aguardando Condutor',
    createdAt: 'Pendente de gravação',
  };
}

function toDraft(record: FineRecord): FineDraft {
  return {
    id: record.id,
    aitNumber: record.aitNumber,
    plate: record.plate,
    organ: record.organ,
    ctbCode: record.ctbCode,
    dateTime: record.dateTime,
    infractionShort: record.infractionShort,
    description: record.description,
    location: record.location,
    originalValue: record.originalValue.toFixed(2),
    sneEligible: record.sneEligible,
    nicDeadline: record.nicDeadline,
    indicatedDriver: record.indicatedDriver,
    status: record.status,
    createdAt: record.createdAt,
  };
}

export interface FinesCrudProps {
  infractions: InfractionItem[];
  drivers: ControlTowerDriver[];
  onCreate: (payload: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string;
    infractionCode?: string;
    description: string;
    originalAmountCents: number;
    driverId?: string | null;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    payload: {
      plate: string;
      aitNumber: string;
      issuingAgency?: string;
      infractionCode?: string;
      description: string;
      originalAmountCents: number;
      sneEligible?: boolean;
      driverIdDeadlineIso?: string;
      driverId?: string | null;
      status?: string;
    },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function mapUiStatusToFineFlow(status: InfractionItem['status']): FineFlowStatus {
  if (status === 'driver_confirmed') return 'Indicação Confirmada';
  if (status === 'link_sent') return 'Link Enviado';
  if (status === 'contested') return 'Em Contestação';
  return 'Aguardando Condutor';
}

function mapFineFlowToDbStatus(status: FineFlowStatus): string {
  if (status === 'Indicação Confirmada') return 'DRIVER_NOMINATED';
  if (status === 'Em Contestação') return 'DRIVER_CONTESTED';
  return 'OPEN';
}

export function FinesCrud({
  infractions,
  drivers,
  onCreate,
  onUpdate,
  onDelete,
}: FinesCrudProps) {
  const records: FineRecord[] = useMemo(() => {
    return infractions.map((inf) => {
      const daysLeft = Math.max(0, Math.ceil(inf.initialSecondsRemaining / 86400));
      const deadlineDate = new Date(Date.now() + inf.initialSecondsRemaining * 1000)
        .toISOString()
        .slice(0, 10);
      return {
        id: inf.id,
        aitNumber: inf.aitNumber,
        plate: inf.plate,
        organ: inf.organ.split('·')[0].trim() || 'PRF',
        ctbCode: inf.ctbArticle,
        dateTime: inf.dateTime,
        infractionShort: inf.description.slice(0, 44),
        description: inf.description,
        location: inf.location,
        originalValue: inf.originalValue,
        sneEligible: inf.sne40Value < inf.originalValue,
        nicDeadline: deadlineDate,
        nicDaysLeft: daysLeft,
        indicatedDriver: inf.driverName,
        status: mapUiStatusToFineFlow(inf.status),
        createdAt: inf.dateTime,
      };
    });
  }, [infractions]);

  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FineDraft>(() =>
    createEmptyFineDraft(infractions.length + 1),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [organFilter, setOrganFilter] = useState('all');

  const showToast = (tone: CrudToast['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  };

  const organsPresent = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.organ))).sort();
  }, [records]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (organFilter !== 'all' && row.organ !== organFilter) return false;
      if (!q) return true;
      return (
        row.aitNumber.toLowerCase().includes(q) ||
        row.plate.toLowerCase().includes(q) ||
        row.organ.toLowerCase().includes(q) ||
        row.infractionShort.toLowerCase().includes(q) ||
        row.indicatedDriver.toLowerCase().includes(q) ||
        row.ctbCode.toLowerCase().includes(q)
      );
    });
  }, [records, search, statusFilter, organFilter]);

  const parsedBaseValue = useMemo(() => {
    const normalized = draft.originalValue.replace(',', '.');
    const n = Number.parseFloat(normalized);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [draft.originalValue]);

  const sneFinalValue = draft.sneEligible ? parsedBaseValue * 0.6 : parsedBaseValue;
  const sneSavingsValue = draft.sneEligible ? parsedBaseValue * 0.4 : 0;
  const draftNicDaysLeft = computeDaysLeft(draft.nicDeadline);

  const urgentCount = records.filter(
    (r) => r.nicDaysLeft <= 3 && r.status !== 'Indicação Confirmada'
  ).length;
  const totalBaseAmount = records.reduce((acc, r) => acc + r.originalValue, 0);
  const subtitleSummary = `${records.length} AITs · ${urgentCount} prazos NIC ≤72h · ${formatBRL(
    totalBaseAmount
  )} em gestão`;

  const handleCreateNew = () => {
    setEditingId(null);
    setDraft(createEmptyFineDraft(records.length + 1));
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = (row: FineRecord) => {
    setEditingId(row.id);
    setDraft(toDraft(row));
    setErrors({});
    setActiveTab('form');
  };

  const handleDeleteRow = async (row: FineRecord) => {
    try {
      await onDelete(row.id);
      if (editingId === row.id) {
        setEditingId(null);
        setDraft(createEmptyFineDraft(records.length));
      }
      showToast('critical', `AIT ${row.aitNumber} (placa ${row.plate}) removido do SaveInCloud.`);
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao excluir multa.');
    }
  };

  const validateDraft = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!draft.aitNumber.trim()) {
      nextErrors.aitNumber = 'Informe o número oficial do Auto de Infração (AIT).';
    }
    if (draft.plate.trim().length < 7) {
      nextErrors.plate = 'Informe a placa Mercosul completa (7 caracteres).';
    }
    if (parsedBaseValue <= 0) {
      nextErrors.originalValue = 'Informe o valor original da multa em reais (R$).';
    }
    if (!draft.nicDeadline) {
      nextErrors.nicDeadline = 'Informe o prazo limite legal para indicação de condutor.';
    }
    if (!draft.infractionShort.trim() && !draft.description.trim()) {
      nextErrors.infractionShort = 'Informe o resumo ou descrição da infração.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSaveForm = async (mode: 'save' | 'save-and-new') => {
    if (!validateDraft()) return;

    const matchedDriver = drivers.find(
      (d) => d.name.toLowerCase() === draft.indicatedDriver.trim().toLowerCase(),
    );
    const amountCents = Math.round(parsedBaseValue * 100);
    const description =
      draft.description.trim() ||
      draft.infractionShort.trim() ||
      'Auto de infração sincronizado via SERPRO e-Frotas.';

    try {
      if (editingId) {
        await onUpdate(editingId, {
          plate: draft.plate.toUpperCase(),
          aitNumber: draft.aitNumber.trim().toUpperCase(),
          issuingAgency: draft.organ,
          infractionCode: draft.ctbCode.trim() || '745-50',
          description,
          originalAmountCents: amountCents,
          sneEligible: draft.sneEligible,
          driverIdDeadlineIso: draft.nicDeadline,
          driverId: matchedDriver?.id ?? null,
          status: mapFineFlowToDbStatus(draft.status),
        });
        showToast('regular', `Auto ${draft.aitNumber.trim().toUpperCase()} atualizado no SaveInCloud.`);
        setActiveTab('list');
        setEditingId(null);
      } else {
        await onCreate({
          plate: draft.plate.toUpperCase(),
          aitNumber: draft.aitNumber.trim().toUpperCase(),
          issuingAgency: draft.organ,
          infractionCode: draft.ctbCode.trim() || '745-50',
          description,
          originalAmountCents: amountCents,
          driverId: matchedDriver?.id ?? null,
        });
        if (mode === 'save-and-new') {
          showToast('regular', `Auto ${draft.aitNumber.trim().toUpperCase()} gravado. Pronto para novo AIT.`);
          setDraft(createEmptyFineDraft(records.length + 2));
          setErrors({});
        } else {
          showToast('regular', `Auto ${draft.aitNumber.trim().toUpperCase()} gravado em renave.frotas.`);
          setActiveTab('list');
        }
      }
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao salvar multa.');
    }
  };

  const columns: CrudColumn<FineRecord>[] = useMemo(
    () => [
      {
        key: 'aitNumber',
        header: 'Nº AIT',
        width: 162,
        minWidth: 130,
        sortValue: (r) => r.aitNumber,
        exportValue: (r) => r.aitNumber,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-data font-bold text-[#047C94] dark:text-[#68ACBF] truncate">
              {r.aitNumber}
            </p>
            <p className="font-data text-[10px] text-[var(--text-muted)] truncate">
              {r.ctbCode} · {r.dateTime}
            </p>
          </div>
        ),
      },
      {
        key: 'plate',
        header: 'Placa',
        width: 110,
        minWidth: 98,
        sortValue: (r) => r.plate,
        exportValue: (r) => r.plate,
        render: (r) => <MercosulPlate plate={r.plate} size="xs" />,
      },
      {
        key: 'organ',
        header: 'Órgão Autuador',
        width: 112,
        minWidth: 94,
        sortValue: (r) => r.organ,
        exportValue: (r) => r.organ,
        render: (r) => (
          <span className="font-data text-[11px] font-bold px-2 py-0.5 rounded bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] inline-block">
            {r.organ}
          </span>
        ),
      },
      {
        key: 'infraction',
        header: 'Infração',
        width: 215,
        minWidth: 150,
        sortValue: (r) => r.infractionShort,
        exportValue: (r) => r.infractionShort,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-medium text-[var(--text-primary)] truncate">
              {r.infractionShort}
            </p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {r.indicatedDriver}
            </p>
          </div>
        ),
      },
      {
        key: 'originalValue',
        header: 'Valor Base (R$)',
        width: 118,
        minWidth: 100,
        align: 'right',
        sortValue: (r) => r.originalValue,
        exportValue: (r) => r.originalValue.toFixed(2),
        render: (r) => (
          <span className="font-data text-[var(--text-secondary)]">
            {formatBRL(r.originalValue)}
          </span>
        ),
      },
      {
        key: 'sneValue',
        header: 'SNE 40% (R$)',
        width: 122,
        minWidth: 104,
        align: 'right',
        sortValue: (r) => (r.sneEligible ? r.originalValue * 0.6 : r.originalValue),
        exportValue: (r) =>
          r.sneEligible ? (r.originalValue * 0.6).toFixed(2) : 'Não elegível',
        render: (r) =>
          r.sneEligible ? (
            <span className="font-data font-bold text-[var(--status-regular)]">
              {formatBRL(r.originalValue * 0.6)}
            </span>
          ) : (
            <span className="font-data text-[11px] text-[var(--text-muted)]">
              Inelegível
            </span>
          ),
      },
      {
        key: 'nicDeadline',
        header: 'Prazo NIC',
        width: 118,
        minWidth: 100,
        sortValue: (r) => r.nicDaysLeft,
        exportValue: (r) => `${formatBrDate(r.nicDeadline)} (${r.nicDaysLeft}d)`,
        render: (r) => {
          const isConfirmed = r.status === 'Indicação Confirmada';
          const toneClass = isConfirmed
            ? 'text-[var(--text-muted)]'
            : r.nicDaysLeft <= 2
            ? 'text-[var(--status-critical)] font-bold'
            : r.nicDaysLeft <= 7
            ? 'text-[var(--status-warning)] font-bold'
            : 'text-[var(--text-secondary)]';
          return (
            <div className="min-w-0">
              <p className={`font-data text-xs ${toneClass}`}>
                {formatBrDate(r.nicDeadline)}
              </p>
              <p className="font-data text-[10px] text-[var(--text-muted)]">
                {isConfirmed
                  ? 'NIC protegido'
                  : r.nicDaysLeft < 0
                  ? `Expirado (${Math.abs(r.nicDaysLeft)}d)`
                  : `Restam ${r.nicDaysLeft}d`}
              </p>
            </div>
          );
        },
      },
      {
        key: 'status',
        header: 'Status',
        width: 164,
        minWidth: 138,
        sortValue: (r) => r.status,
        exportValue: (r) => r.status,
        render: (r) => <StatusPill tone={getStatusTone(r.status)} label={r.status} />,
      },
    ],
    []
  );

  return (
    <CrudTwoTabShell
      breadcrumb="OPERAÇÃO · AUTUAÇÕES E-FROTAS"
      title="Multas / AITs"
      entitySingular="AIT"
      entityIcon={<FileWarning className="w-5 h-5" aria-hidden="true" />}
      subtitleSummary={subtitleSummary}
      rows={filteredRows}
      totalCount={records.length}
      columns={columns}
      searchPlaceholder="Buscar por nº AIT, placa, órgão, infração ou condutor..."
      searchValue={search}
      onSearchChange={setSearch}
      filters={[
        {
          id: 'fine-status',
          label: 'Status',
          value: statusFilter,
          onChange: setStatusFilter,
          options: [
            { value: 'all', label: 'Todos Status' },
            ...FLOW_STATUSES.map((s) => ({ value: s, label: s })),
          ],
        },
        {
          id: 'fine-organ',
          label: 'Órgão',
          value: organFilter,
          onChange: setOrganFilter,
          options: [
            { value: 'all', label: 'Todos Órgãos' },
            ...organsPresent.map((org) => ({ value: org, label: org })),
          ],
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isEditing={editingId !== null}
      editingBadge={
        editingId ? draft.aitNumber || editingId : activeTab === 'form' ? 'NOVO' : undefined
      }
      editingTitle={
        editingId ? `Editando Auto · ${draft.aitNumber}` : 'Novo Auto de Infração (AIT)'
      }
      editingSubtitle={
        editingId
          ? `ID ${draft.id} · Registrado em ${draft.createdAt} · Monitoramento SNE 40% & NIC`
          : `ID previsto ${draft.id} · Cálculo automático de desconto SNE 40% em tempo real`
      }
      onCreateNew={handleCreateNew}
      onEditRow={handleEditRow}
      onDeleteRow={handleDeleteRow}
      onCancelForm={() => {
        setErrors({});
        setActiveTab('list');
      }}
      onSaveForm={handleSaveForm}
      exportFileName="softham-frotas360-multas-aits"
      toast={toast}
      onDismissToast={() => setToast(null)}
      formContent={
        <>
          {/* Seção 1: Identificação do Auto */}
          <CrudFormSection
            title="Identificação do Auto"
            icon={<FileWarning className="w-3.5 h-3.5" />}
            rightBadge={
              draft.plate ? <MercosulPlate plate={draft.plate} size="xs" /> : null
            }
          >
            <CrudField label="ID Interno" htmlFor="fine-id">
              <CrudInput id="fine-id" value={draft.id} disabled mono />
            </CrudField>

            <CrudField
              label="Nº do AIT"
              htmlFor="fine-ait"
              required
              error={errors.aitNumber}
            >
              <CrudInput
                id="fine-ait"
                mono
                value={draft.aitNumber}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, aitNumber: e.target.value.toUpperCase() }))
                }
                placeholder="Ex.: PRF-2026-8841209"
                hasError={Boolean(errors.aitNumber)}
              />
            </CrudField>

            <CrudField
              label="Placa do Veículo"
              htmlFor="fine-plate"
              required
              error={errors.plate}
            >
              <CrudInput
                id="fine-plate"
                mono
                value={draft.plate}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, plate: maskMercosulPlate(e.target.value) }))
                }
                placeholder="Ex.: FTR3A10"
                hasError={Boolean(errors.plate)}
              />
            </CrudField>

            <CrudField label="Órgão Autuador" htmlFor="fine-organ" required>
              <CrudSelect
                id="fine-organ"
                mono
                value={draft.organ}
                onChange={(e) => setDraft((d) => ({ ...d, organ: e.target.value }))}
              >
                {ORGANS.map((org) => (
                  <option key={org} value={org}>
                    {org}
                  </option>
                ))}
              </CrudSelect>
            </CrudField>

            <CrudField label="Enquadramento CTB" htmlFor="fine-ctb">
              <CrudInput
                id="fine-ctb"
                mono
                value={draft.ctbCode}
                onChange={(e) => setDraft((d) => ({ ...d, ctbCode: e.target.value }))}
                placeholder="Ex.: Art. 218, II"
              />
            </CrudField>

            <CrudField label="Data / Hora da Infração" htmlFor="fine-datetime">
              <CrudInput
                id="fine-datetime"
                mono
                value={draft.dateTime}
                onChange={(e) => setDraft((d) => ({ ...d, dateTime: e.target.value }))}
                placeholder="DD/MM/AAAA HH:MM"
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 2: Valores & SNE 40% */}
          <CrudFormSection
            title="Valores & SNE 40%"
            icon={<BadgeDollarSign className="w-3.5 h-3.5" />}
            rightBadge={
              <StatusPill
                tone={draft.sneEligible ? 'regular' : 'neutral'}
                label={draft.sneEligible ? 'SNE 40% Ativo' : 'Sem SNE'}
                showIcon={false}
              />
            }
          >
            <CrudField
              label="Valor Original (R$)"
              htmlFor="fine-value"
              required
              error={errors.originalValue}
              span={2}
            >
              <CrudInput
                id="fine-value"
                mono
                type="number"
                step="0.01"
                min="0"
                value={draft.originalValue}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, originalValue: e.target.value }))
                }
                placeholder="195.23"
                hasError={Boolean(errors.originalValue)}
              />
            </CrudField>

            <CrudField label="Adesão SERPRO SNE (40%)" span={2}>
              <CrudSwitch
                id="fine-sne"
                checked={draft.sneEligible}
                onChange={(checked) => setDraft((d) => ({ ...d, sneEligible: checked }))}
                activeLabel="Elegível ao desconto SNE 40% (Art. 284 §1º CTB)"
                inactiveLabel="Não elegível ao SNE (pagamento integral ou em recurso)"
                description="O valor final com desconto é recalculado automaticamente em tempo real."
              />
            </CrudField>

            {/* Real-time SNE 40% calculation readout */}
            <div className="sm:col-span-2 grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
              <div>
                <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Valor com SNE 40%
                </p>
                <p
                  className={`mt-1 font-data text-lg font-bold ${
                    draft.sneEligible
                      ? 'text-[var(--status-regular)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {formatBRL(sneFinalValue)}
                </p>
              </div>
              <div className="border-l border-[var(--border-subtle)] pl-3">
                <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Desconto SNE (40%)
                </p>
                <p className="mt-1 font-data text-lg font-bold text-[#047C94] dark:text-[#68ACBF]">
                  {draft.sneEligible ? `- ${formatBRL(sneSavingsValue)}` : 'R$ 0,00'}
                </p>
              </div>
            </div>
          </CrudFormSection>

          {/* Seção 3: Indicação de Condutor (NIC) */}
          <CrudFormSection
            title="Indicação de Condutor (NIC)"
            icon={<UserCheck className="w-3.5 h-3.5" />}
            rightBadge={
              <span
                className={`font-data text-[10px] font-bold px-2 py-0.5 rounded border ${
                  draftNicDaysLeft <= 3
                    ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)]'
                    : draftNicDaysLeft <= 7
                    ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]'
                    : 'bg-[var(--status-regular-bg)] text-[var(--status-regular)] border-[var(--status-regular-border)]'
                }`}
              >
                {draftNicDaysLeft < 0
                  ? `Vencido (${Math.abs(draftNicDaysLeft)}d)`
                  : `Faltam ${draftNicDaysLeft}d`}
              </span>
            }
          >
            <CrudField
              label="Condutor Indicado / Sugerido"
              htmlFor="fine-driver"
              span={2}
              hint="Preenchido via cruzamento MDF-e (MeuDFe), Viagem (TyresControl) ou Escala Local."
            >
              <CrudInput
                id="fine-driver"
                value={draft.indicatedDriver}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, indicatedDriver: e.target.value }))
                }
                placeholder="Nome completo do motorista responsável"
              />
            </CrudField>

            <CrudField
              label="Prazo Limite NIC"
              htmlFor="fine-nic"
              required
              error={errors.nicDeadline}
            >
              <CrudInput
                id="fine-nic"
                type="date"
                mono
                value={draft.nicDeadline}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, nicDeadline: e.target.value }))
                }
                hasError={Boolean(errors.nicDeadline)}
              />
            </CrudField>

            <CrudField label="Status Fluxo Zero-App" htmlFor="fine-status" required>
              <CrudSelect
                id="fine-status"
                value={draft.status}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    status: e.target.value as FineFlowStatus,
                  }))
                }
              >
                {FLOW_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </CrudSelect>
            </CrudField>

            <div className="sm:col-span-2 rounded-lg bg-[#033744]/20 border border-[#68ACBF]/20 px-3 py-2.5 flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
              <ShieldAlert
                className="w-3.5 h-3.5 text-[#68ACBF] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Sem indicação até o prazo legal, o CNPJ sofre multa NIC dobrada (Art. 257 §8º
                CTB) estimada em{' '}
                <strong className="font-data text-[var(--text-primary)]">
                  {formatBRL(parsedBaseValue * 2)}
                </strong>
                .
              </span>
            </div>
          </CrudFormSection>

          {/* Seção 4: Descrição da Infração (Full Width) */}
          <CrudFormSection
            title="Descrição da Infração"
            icon={<FileText className="w-3.5 h-3.5" />}
            fullWidth
          >
            <CrudField
              label="Resumo da Infração"
              htmlFor="fine-short"
              required
              error={errors.infractionShort}
            >
              <CrudInput
                id="fine-short"
                value={draft.infractionShort}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, infractionShort: e.target.value }))
                }
                placeholder="Ex.: Excesso velocidade >20% até 50%"
                hasError={Boolean(errors.infractionShort)}
              />
            </CrudField>

            <CrudField label="Local / Rodovia da Autuação" htmlFor="fine-location">
              <CrudInput
                id="fine-location"
                value={draft.location}
                onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
                placeholder="Ex.: BR-381 Km 482 · Betim / MG"
              />
            </CrudField>

            <CrudField
              label="Descrição Completa do Auto de Infração"
              htmlFor="fine-desc"
              span={2}
            >
              <CrudTextarea
                id="fine-desc"
                value={draft.description}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, description: e.target.value }))
                }
                placeholder="Transcreva o enquadramento completo e observações do agente autuador..."
              />
            </CrudField>
          </CrudFormSection>
        </>
      }
    />
  );
}
