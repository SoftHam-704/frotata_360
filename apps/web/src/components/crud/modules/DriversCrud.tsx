import React, { useMemo, useState } from 'react';
import {
  BadgeCheck,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  DriverRecord,
  civilDayOfIsoSP,
  computeDateValidityStatus,
} from '../../../data/crudSeedData';
import type { ControlTowerDriver } from '../../../lib/apiClient';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudSelect,
  CrudSwitch,
  CrudTextarea,
  maskCpf,
  maskCpfPrivacy,
  maskMercosulPlate,
  maskWhatsapp,
} from '../CrudFormSection';
import {
  CrudColumn,
  CrudTabId,
  CrudToast,
  CrudTwoTabShell,
} from '../CrudTwoTabShell';
import { StatusPill } from '../StatusPill';

interface DriverDraft {
  id: string;
  name: string;
  /** Digitado pelo gestor. Na edicao comeca vazio: vazio = manter o CPF gravado (a API nunca devolve o CPF inteiro). */
  cpf: string;
  /** CPF ja gravado, mascarado pelo servidor (so exibicao, so na edicao). */
  cpfCurrentMasked: string;
  /** Digitado pelo gestor. Na edicao comeca vazio: vazio = manter a CNH gravada (a API so devolve os 4 ultimos digitos). */
  cnhNumber: string;
  /** CNH ja gravada, mascarada pelo servidor (so exibicao, so na edicao). */
  cnhCurrentMasked: string;
  cnhCategory: DriverRecord['cnhCategory'];
  cnhValidUntil: string;
  /** Digitado pelo gestor. Na edicao comeca vazio: vazio = manter o telefone gravado (a API so devolve os 4 ultimos digitos). */
  whatsapp: string;
  whatsappCurrentMasked: string;
  defaultVehiclePlate: string;
  filial: string;
  active: boolean;
  notes: string;
  createdAt: string;
}

function createEmptyDriverDraft(nextIndex: number): DriverDraft {
  return {
    id: `MOT-${String(nextIndex).padStart(3, '0')}`,
    name: '',
    cpf: '',
    cpfCurrentMasked: '',
    cnhNumber: '',
    cnhCurrentMasked: '',
    cnhCategory: '',
    cnhValidUntil: '',
    whatsapp: '',
    whatsappCurrentMasked: '',
    defaultVehiclePlate: '',
    filial: '',
    active: true,
    notes: '',
    createdAt: 'Pendente de gravação',
  };
}

function toDraft(record: DriverRecord): DriverDraft {
  return {
    id: record.id,
    name: record.name,
    cpf: '',
    cpfCurrentMasked: record.cpf,
    cnhNumber: '',
    cnhCurrentMasked: record.cnhNumber,
    cnhCategory: record.cnhCategory,
    cnhValidUntil: record.cnhValidUntil,
    whatsapp: '',
    whatsappCurrentMasked: record.whatsapp,
    defaultVehiclePlate: record.defaultVehiclePlate,
    filial: record.filial,
    active: record.active,
    notes: record.notes,
    createdAt: record.createdAt,
  };
}

export interface DriversCrudProps {
  drivers: ControlTowerDriver[];
  onCreate: (payload: {
    name: string;
    cpf: string;
    cnhNumber: string;
    cnhCategory: string;
    cnhExpiresAt: string;
    phoneWhatsapp?: string;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    payload: {
      name: string;
      /** Ausente na edicao = manter o CPF gravado. */
      cpf?: string;
      cnhNumber: string;
      cnhCategory: string;
      cnhExpiresAt: string;
      phoneWhatsapp?: string;
      status: 'ACTIVE' | 'INACTIVE';
    },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function DriversCrud({
  drivers,
  onCreate,
  onUpdate,
  onDelete,
}: DriversCrudProps) {
  const records: DriverRecord[] = useMemo(() => {
    return drivers.map((d) => {
      const cnhIso = civilDayOfIsoSP(d.cnhExpiresAt);
      const validity = computeDateValidityStatus(cnhIso);
      const validCat = (['B', 'C', 'D', 'E', 'AE'].includes(d.cnhCategory)
        ? d.cnhCategory
        : '') as DriverRecord['cnhCategory'];
      return {
        id: d.id,
        name: d.name,
        // o servidor devolve o CPF ja mascarado; nunca se exibe o inteiro (mesmo que o campo `cpf` venha preenchido)
        cpf: d.cpfMasked || (d.cpf ? maskCpfPrivacy(d.cpf) : ''),
        cnhNumber: d.cnhNumber,
        cnhCategory: validCat,
        cnhValidUntil: cnhIso,
        cnhStatusLabel: validity.label,
        cnhTone: validity.tone,
        // B4 (LGPD): o servidor ja devolve so os 4 ultimos digitos; nada a re-mascarar aqui
        whatsapp: d.phoneWhatsapp || '',
        defaultVehiclePlate: d.defaultVehiclePlate || '',
        filial: '',
        active: d.status !== 'INACTIVE',
        notes: '',
        createdAt: d.createdAt || '—',
      };
    });
  }, [drivers]);

  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DriverDraft>(() =>
    createEmptyDriverDraft(drivers.length + 1),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');

  const showToast = (tone: CrudToast['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((row) => {
      if (statusFilter === 'active' && !row.active) return false;
      if (statusFilter === 'inactive' && row.active) return false;
      if (statusFilter === 'cnh_alert' && row.cnhTone === 'regular') return false;
      if (catFilter !== 'all' && row.cnhCategory !== catFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.cpf.toLowerCase().includes(q) ||
        row.cnhNumber.toLowerCase().includes(q) ||
        row.whatsapp.toLowerCase().includes(q) ||
        row.defaultVehiclePlate.toLowerCase().includes(q)
      );
    });
  }, [records, search, statusFilter, catFilter]);

  const noDateCount = records.filter((r) => !r.cnhValidUntil).length;
  const alertCount = records.filter((r) => r.cnhValidUntil && r.cnhTone !== 'regular').length;
  const subtitleSummary = `${records.length} condutores · ${alertCount} alertas de CNH (vencida ou vencendo)${noDateCount ? ` · ${noDateCount} sem validade informada` : ''}`;

  const handleCreateNew = () => {
    setEditingId(null);
    setDraft(createEmptyDriverDraft(records.length + 1));
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = (row: DriverRecord) => {
    setEditingId(row.id);
    setDraft(toDraft(row));
    setErrors({});
    setActiveTab('form');
  };

  const handleDeleteRow = async (row: DriverRecord) => {
    try {
      await onDelete(row.id);
      if (editingId === row.id) {
        setEditingId(null);
        setDraft(createEmptyDriverDraft(records.length));
      }
      showToast('critical', `Motorista ${row.name} removido do SaveInCloud.`);
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao excluir motorista.');
    }
  };

  const validateDraft = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) nextErrors.name = 'Informe o nome completo do condutor.';
    // CPF: obrigatorio so na criacao; na edicao vazio = manter o gravado, e digitado precisa estar completo
    const cpfDigits = draft.cpf.replace(/\D/g, '').length;
    if (!editingId && cpfDigits < 11) {
      nextErrors.cpf = 'CPF deve conter 11 dígitos válidos.';
    } else if (editingId && cpfDigits > 0 && cpfDigits < 11) {
      nextErrors.cpf = 'Para trocar o CPF informe os 11 dígitos; deixe em branco para manter o atual.';
    }
    if (!draft.cnhCategory) nextErrors.cnhCategory = 'Selecione a categoria da CNH.';
    // CNH e telefone: obrigatorios so na criacao; na edicao vazio = manter o gravado, e digitado precisa estar completo
    const cnhDigits = draft.cnhNumber.replace(/\D/g, '').length;
    if ((!editingId && cnhDigits < 9) || (editingId && cnhDigits > 0 && cnhDigits < 9)) {
      nextErrors.cnhNumber = 'Informe o número de registro da CNH.';
    }
    if (!draft.cnhValidUntil) {
      nextErrors.cnhValidUntil = 'Informe a validade da CNH.';
    }
    const waDigits = draft.whatsapp.replace(/\D/g, '').length;
    if ((!editingId && waDigits < 10) || (editingId && waDigits > 0 && waDigits < 10)) {
      nextErrors.whatsapp = 'WhatsApp obrigatório para disparo do Fluxo Zero-App.';
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSaveForm = async (mode: 'save' | 'save-and-new') => {
    if (!validateDraft()) return;

    try {
      if (editingId) {
        await onUpdate(editingId, {
          name: draft.name.trim(),
          // vazio = manter (o servidor nao altera o CPF quando ele nao vem)
          ...(draft.cpf.replace(/\D/g, '').length === 11 ? { cpf: draft.cpf } : {}),
          // vazio = manter: manda o valor mascarado (com '*'), que o servidor reconhece e nao grava
          cnhNumber: draft.cnhNumber.replace(/\D/g, '').slice(0, 11) || draft.cnhCurrentMasked,
          cnhCategory: draft.cnhCategory,
          cnhExpiresAt: draft.cnhValidUntil,
          ...(draft.whatsapp.replace(/\D/g, '').length >= 10 ? { phoneWhatsapp: draft.whatsapp } : {}),
          status: draft.active ? 'ACTIVE' : 'INACTIVE',
        });
        showToast('regular', `Condutor ${draft.name.trim()} atualizado no SaveInCloud.`);
        setActiveTab('list');
        setEditingId(null);
      } else {
        await onCreate({
          name: draft.name.trim(),
          cpf: draft.cpf,
          cnhNumber: draft.cnhNumber.replace(/\D/g, '').slice(0, 11),
          cnhCategory: draft.cnhCategory,
          cnhExpiresAt: draft.cnhValidUntil,
          phoneWhatsapp: draft.whatsapp,
        });
        if (mode === 'save-and-new') {
          showToast('regular', `Condutor ${draft.name.trim()} salvo. Pronto para novo cadastro.`);
          setDraft(createEmptyDriverDraft(records.length + 2));
          setErrors({});
        } else {
          showToast('regular', `Condutor ${draft.name.trim()} gravado em renave.frotas.`);
          setActiveTab('list');
        }
      }
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao salvar motorista.');
    }
  };

  const columns: CrudColumn<DriverRecord>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Nome',
        width: 220,
        minWidth: 160,
        sortValue: (r) => r.name,
        exportValue: (r) => r.name,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-bold text-[var(--text-primary)] truncate">{r.name}</p>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {r.filial}
              {r.defaultVehiclePlate ? ` · Placa ${r.defaultVehiclePlate}` : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'cpf',
        header: 'CPF (LGPD)',
        width: 136,
        minWidth: 118,
        sortValue: (r) => r.cpf,
        exportValue: (r) => maskCpfPrivacy(r.cpf),
        render: (r) => (
          <span className="font-data text-[var(--text-secondary)]">
            {maskCpfPrivacy(r.cpf)}
          </span>
        ),
      },
      {
        key: 'cnh',
        header: 'CNH / Cat.',
        width: 152,
        minWidth: 132,
        sortValue: (r) => r.cnhCategory,
        exportValue: (r) => `${r.cnhNumber} · Cat ${r.cnhCategory || 'sem categoria'}`,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-data text-[var(--text-primary)] font-medium truncate">
              {r.cnhCategory ? `Cat. ${r.cnhCategory}` : 'Sem categoria'}
            </p>
            <p className="font-data text-[10px] text-[var(--text-muted)] truncate">
              {r.cnhNumber}
            </p>
          </div>
        ),
      },
      {
        key: 'cnhValidity',
        header: 'Validade CNH',
        width: 138,
        minWidth: 118,
        sortValue: (r) => r.cnhValidUntil,
        exportValue: (r) => `${r.cnhStatusLabel} (${r.cnhValidUntil})`,
        render: (r) => <StatusPill tone={r.cnhTone} label={r.cnhStatusLabel} />,
      },
      {
        key: 'whatsapp',
        header: 'WhatsApp Zero-App',
        width: 146,
        minWidth: 130,
        sortValue: (r) => r.whatsapp,
        exportValue: (r) => r.whatsapp,
        render: (r) => (
          <span className="font-data text-[#047C94] dark:text-[#68ACBF] font-medium">
            {r.whatsapp}
          </span>
        ),
      },
      {
        key: 'active',
        header: 'Situação',
        width: 98,
        minWidth: 88,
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
      breadcrumb="CADASTROS · CONDUTORES"
      title="Motoristas"
      entitySingular="Motorista"
      entityIcon={<UserRound className="w-5 h-5" aria-hidden="true" />}
      subtitleSummary={subtitleSummary}
      rows={filteredRows}
      totalCount={records.length}
      columns={columns}
      searchPlaceholder="Buscar por nome, CPF, CNH, WhatsApp ou placa..."
      searchValue={search}
      onSearchChange={setSearch}
      filters={[
        {
          id: 'driver-status',
          label: 'Situação',
          value: statusFilter,
          onChange: setStatusFilter,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'active', label: 'Ativos' },
            { value: 'inactive', label: 'Inativos' },
            { value: 'cnh_alert', label: 'Alerta CNH' },
          ],
        },
        {
          id: 'driver-cat',
          label: 'Categoria CNH',
          value: catFilter,
          onChange: setCatFilter,
          options: [
            { value: 'all', label: 'Todas' },
            { value: 'B', label: 'Cat. B' },
            { value: 'C', label: 'Cat. C' },
            { value: 'D', label: 'Cat. D' },
            { value: 'E', label: 'Cat. E' },
            { value: 'AE', label: 'Cat. AE' },
          ],
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isEditing={editingId !== null}
      editingBadge={
        editingId ? draft.id : activeTab === 'form' ? 'NOVO' : undefined
      }
      editingTitle={
        editingId ? `Editando Motorista · ${draft.name}` : 'Novo Motorista'
      }
      editingSubtitle={
        editingId
          ? `ID ${draft.id} · Cadastrado em ${draft.createdAt} · CPF protegido (LGPD): o sistema não exibe o número inteiro`
          : `ID previsto ${draft.id} · O WhatsApp habilita a indicação Zero-App em 1 clique`
      }
      onCreateNew={handleCreateNew}
      onEditRow={handleEditRow}
      onDeleteRow={handleDeleteRow}
      onCancelForm={() => {
        setErrors({});
        setActiveTab('list');
      }}
      onSaveForm={handleSaveForm}
      exportFileName="softham-frotas360-motoristas"
      toast={toast}
      onDismissToast={() => setToast(null)}
      formContent={
        <>
          {/* Seção 1: Dados Pessoais */}
          <CrudFormSection
            title="Dados Pessoais"
            icon={<UserRound className="w-3.5 h-3.5" />}
          >
            <CrudField label="ID Condutor" htmlFor="drv-id">
              <CrudInput id="drv-id" value={draft.id} disabled mono />
            </CrudField>

            <CrudField
              label="CPF"
              htmlFor="drv-cpf"
              required={!editingId}
              error={errors.cpf}
              hint={
                editingId
                  ? `CPF atual: ${draft.cpfCurrentMasked || 'protegido'}. Deixe em branco para manter; digite os 11 dígitos só para trocar.`
                  : undefined
              }
            >
              <CrudInput
                id="drv-cpf"
                mono
                value={draft.cpf}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, cpf: maskCpf(e.target.value) }))
                }
                placeholder={editingId ? 'Em branco = manter o CPF atual' : '000.000.000-00'}
                hasError={Boolean(errors.cpf)}
              />
            </CrudField>

            <CrudField
              label="Nome Completo"
              htmlFor="drv-name"
              required
              span={2}
              error={errors.name}
            >
              <CrudInput
                id="drv-name"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="Nome conforme consta na CNH"
                hasError={Boolean(errors.name)}
              />
            </CrudField>

            <CrudField
              label="WhatsApp Zero-App"
              htmlFor="drv-wa"
              required={!editingId}
              span={2}
              error={errors.whatsapp}
              hint={
                editingId
                  ? `Telefone atual: ${draft.whatsappCurrentMasked || 'não informado'}. Deixe em branco para manter; digite o número completo só para trocar.`
                  : 'Usado exclusivamente para envio do link oficial de indicação de condutor.'
              }
            >
              <CrudInput
                id="drv-wa"
                mono
                value={draft.whatsapp}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, whatsapp: maskWhatsapp(e.target.value) }))
                }
                placeholder="(11) 99999-0000"
                hasError={Boolean(errors.whatsapp)}
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 2: Habilitação CONTRAN */}
          <CrudFormSection
            title="Habilitação CONTRAN"
            icon={<BadgeCheck className="w-3.5 h-3.5" />}
          >
            <CrudField
              label="Nº Registro CNH"
              htmlFor="drv-cnh"
              required={!editingId}
              error={errors.cnhNumber}
              hint={
                editingId
                  ? `CNH atual: ${draft.cnhCurrentMasked || 'protegida'}. Deixe em branco para manter; digite os 11 dígitos só para trocar.`
                  : undefined
              }
            >
              <CrudInput
                id="drv-cnh"
                mono
                value={draft.cnhNumber}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    cnhNumber: e.target.value.replace(/\D/g, '').slice(0, 11),
                  }))
                }
                placeholder="11 dígitos"
                hasError={Boolean(errors.cnhNumber)}
              />
            </CrudField>

            <CrudField label="Categoria CNH" htmlFor="drv-cat" required error={errors.cnhCategory}>
              <CrudSelect
                id="drv-cat"
                mono
                value={draft.cnhCategory}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    cnhCategory: e.target.value as DriverRecord['cnhCategory'],
                  }))
                }
              >
                <option value="">Selecione</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
                <option value="E">E</option>
                <option value="AE">AE</option>
              </CrudSelect>
            </CrudField>

            <CrudField
              label="Validade CNH"
              htmlFor="drv-cnh-valid"
              required
              error={errors.cnhValidUntil}
            >
              <CrudInput
                id="drv-cnh-valid"
                type="date"
                mono
                value={draft.cnhValidUntil}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, cnhValidUntil: e.target.value }))
                }
                hasError={Boolean(errors.cnhValidUntil)}
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 3: Vínculo & Compliance */}
          <CrudFormSection
            title="Vínculo & Compliance"
            icon={<ShieldCheck className="w-3.5 h-3.5" />}
            fullWidth
          >
            <CrudField label="Veículo Padrão (Placa)" htmlFor="drv-plate">
              <CrudInput
                id="drv-plate"
                mono
                value={draft.defaultVehiclePlate}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    defaultVehiclePlate: maskMercosulPlate(e.target.value),
                  }))
                }
                placeholder="Ex.: FTR3A10"
              />
            </CrudField>

            <CrudField label="Filial / Base Operacional" htmlFor="drv-filial">
              <CrudInput
                id="drv-filial"
                value={draft.filial}
                onChange={(e) => setDraft((d) => ({ ...d, filial: e.target.value }))}
                placeholder="Ex.: unidade ou base do condutor"
              />
            </CrudField>

            <CrudField label="Situação do Condutor" span={2}>
              <CrudSwitch
                id="drv-active"
                checked={draft.active}
                onChange={(checked) => setDraft((d) => ({ ...d, active: checked }))}
                activeLabel="Ativo — Habilitado para indicação e escala"
                inactiveLabel="Inativo — Afastado ou bloqueado"
              />
            </CrudField>

            <CrudField label="Observações de Compliance" htmlFor="drv-notes" span={2}>
              <CrudTextarea
                id="drv-notes"
                value={draft.notes}
                onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                placeholder="Curso MOPP, histórico de direção defensiva, observações internas..."
              />
            </CrudField>
          </CrudFormSection>
        </>
      }
    />
  );
}
