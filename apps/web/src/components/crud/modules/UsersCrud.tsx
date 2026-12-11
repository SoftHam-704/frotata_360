import React, { useMemo, useState } from 'react';
import {
  Info,
  KeyRound,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import {
  CompanyUserRecord,
  UserRole,
} from '../../../data/crudSeedData';
import type { CompanyUserApiItem } from '../../../lib/apiClient';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudPasswordInput,
  CrudSelect,
  CrudSwitch,
  maskCnpj,
} from '../CrudFormSection';
import {
  CrudColumn,
  CrudTabId,
  CrudToast,
  CrudTwoTabShell,
} from '../CrudTwoTabShell';
import { StatusPill, StatusPillTone } from '../StatusPill';

interface UserDraft {
  id: string;
  companyCnpj: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  mustChangePassword: boolean;
  active: boolean;
  password: string;
  confirmPassword: string;
  lastLogin: string;
  createdAt: string;
}

const ROLE_META: Record<UserRole, { label: string; tone: StatusPillTone; hint: string }> = {
  ADMIN: {
    label: 'ADMIN',
    tone: 'accent',
    hint: 'Acesso irrestrito a filiais, e-CNPJ A1, auditoria e usuários.',
  },
  FLEET_MANAGER: {
    label: 'FLEET_MANAGER',
    tone: 'regular',
    hint: 'Gestão completa de veículos, motoristas, SNE 40% e indicações NIC.',
  },
  OPERATOR: {
    label: 'OPERATOR',
    tone: 'neutral',
    hint: 'Operação diária de filas 72h, envio de links WhatsApp e consultas.',
  },
};

function createEmptyUserDraft(nextIndex: number): UserDraft {
  return {
    id: `USR-${String(nextIndex).padStart(3, '0')}`,
    companyCnpj: '14.892.310/0001-42',
    firstName: '',
    lastName: '',
    email: 'frotas@translogbrasil.com.br',
    role: 'OPERATOR',
    mustChangePassword: true,
    active: true,
    password: '',
    confirmPassword: '',
    lastLogin: 'Nunca acessou',
    createdAt: 'Pendente de gravação',
  };
}

function toDraft(record: CompanyUserRecord): UserDraft {
  return {
    id: record.id,
    companyCnpj: record.companyCnpj,
    firstName: record.firstName,
    lastName: record.lastName,
    email: record.email,
    role: record.role,
    mustChangePassword: record.mustChangePassword,
    active: record.active,
    password: '',
    confirmPassword: '',
    lastLogin: record.lastLogin,
    createdAt: record.createdAt,
  };
}

export interface UsersCrudProps {
  companyCnpj: string;
  /** D-84: empresa com frota E garagem. O papel e um so e vale para os dois modulos; a tela avisa. */
  hasFleetAndGarage?: boolean;
  users: CompanyUserApiItem[];
  onCreate: (payload: {
    nome: string;
    sobrenome: string;
    email?: string | null;
    senha: string;
    role: UserRole;
    deveTrocarSenha: boolean;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    payload: {
      nome: string;
      sobrenome: string;
      email?: string | null;
      role: UserRole;
      deveTrocarSenha: boolean;
      ativo: boolean;
      senha?: string;
    },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function UsersCrud({
  companyCnpj,
  hasFleetAndGarage = false,
  users,
  onCreate,
  onUpdate,
  onDelete,
}: UsersCrudProps) {
  const records: CompanyUserRecord[] = useMemo(() => {
    return users.map((u) => ({
      id: u.id,
      companyCnpj,
      firstName: u.nome,
      lastName: u.sobrenome,
      email: u.email || '—',
      role: u.role,
      mustChangePassword: u.deveTrocarSenha,
      active: u.ativo,
      lastLogin: u.ultimoLoginEm
        ? new Date(u.ultimoLoginEm).toLocaleString('pt-BR')
        : 'Nunca acessou',
      createdAt: u.createdAt ? new Date(u.createdAt).toLocaleString('pt-BR') : '—',
    }));
  }, [users, companyCnpj]);

  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<UserDraft>(() => ({
    ...createEmptyUserDraft(users.length + 1),
    companyCnpj,
    email: '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');

  const showToast = (tone: CrudToast['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  };

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((row) => {
      if (statusFilter === 'active' && !row.active) return false;
      if (statusFilter === 'inactive' && row.active) return false;
      if (roleFilter !== 'all' && row.role !== roleFilter) return false;
      if (!q) return true;
      const fullName = `${row.firstName} ${row.lastName}`.toLowerCase();
      return (
        fullName.includes(q) ||
        row.email.toLowerCase().includes(q) ||
        row.role.toLowerCase().includes(q) ||
        row.companyCnpj.includes(q)
      );
    });
  }, [records, search, statusFilter, roleFilter]);

  const activeUsersCount = records.filter((r) => r.active).length;
  const resetRequiredCount = records.filter((r) => r.mustChangePassword).length;
  const subtitleSummary = `${records.length} operadores · ${activeUsersCount} ativos · ${resetRequiredCount} com troca de senha pendente`;

  const handleCreateNew = () => {
    setEditingId(null);
    setDraft(createEmptyUserDraft(records.length + 1));
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = (row: CompanyUserRecord) => {
    setEditingId(row.id);
    setDraft(toDraft(row));
    setErrors({});
    setActiveTab('form');
  };

  const handleDeleteRow = async (row: CompanyUserRecord) => {
    try {
      await onDelete(row.id);
      if (editingId === row.id) {
        setEditingId(null);
        setDraft({ ...createEmptyUserDraft(records.length), companyCnpj, email: '' });
      }
      showToast(
        'critical',
        `Operador ${row.firstName} ${row.lastName} removido dos acessos da empresa.`,
      );
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao excluir operador.');
    }
  };

  const validateDraft = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (draft.companyCnpj.replace(/\D/g, '').length < 14) {
      nextErrors.companyCnpj = 'Informe o CNPJ completo da empresa (14 dígitos).';
    }
    if (!draft.firstName.trim()) {
      nextErrors.firstName = 'Informe o primeiro nome (chave obrigatória de login Alvenar).';
    }
    if (!draft.lastName.trim()) {
      nextErrors.lastName = 'Informe o sobrenome (chave obrigatória de login Alvenar).';
    }

    // Duplicate check on CNPJ + Nome + Sobrenome
    const duplicate = records.find(
      (r) =>
        r.id !== editingId &&
        r.companyCnpj === draft.companyCnpj &&
        r.firstName.trim().toLowerCase() === draft.firstName.trim().toLowerCase() &&
        r.lastName.trim().toLowerCase() === draft.lastName.trim().toLowerCase()
    );
    if (duplicate) {
      nextErrors.lastName =
        'Já existe um usuário ativo com esta combinação CNPJ + Nome + Sobrenome.';
    }

    const isCreating = editingId === null;
    if (isCreating && draft.password.length < 6) {
      nextErrors.password = 'Defina uma senha inicial com pelo menos 6 caracteres.';
    } else if (!isCreating && draft.password.length > 0 && draft.password.length < 6) {
      nextErrors.password = 'A nova senha deve conter pelo menos 6 caracteres.';
    }

    if (
      (isCreating || draft.password.length > 0) &&
      draft.password !== draft.confirmPassword
    ) {
      nextErrors.confirmPassword = 'A confirmação de senha não confere.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSaveForm = async (mode: 'save' | 'save-and-new') => {
    if (!validateDraft()) return;

    try {
      if (editingId) {
        await onUpdate(editingId, {
          nome: draft.firstName.trim(),
          sobrenome: draft.lastName.trim(),
          email: draft.email.trim() || null,
          role: draft.role,
          deveTrocarSenha: draft.mustChangePassword,
          ativo: draft.active,
          senha: draft.password.trim() || undefined,
        });
        showToast(
          'regular',
          `Acesso de ${draft.firstName.trim()} ${draft.lastName.trim()} atualizado no SaveInCloud.`,
        );
        setActiveTab('list');
        setEditingId(null);
      } else {
        await onCreate({
          nome: draft.firstName.trim(),
          sobrenome: draft.lastName.trim(),
          email: draft.email.trim() || null,
          senha: draft.password,
          role: draft.role,
          deveTrocarSenha: draft.mustChangePassword,
        });
        if (mode === 'save-and-new') {
          showToast(
            'regular',
            `Usuário ${draft.firstName.trim()} ${draft.lastName.trim()} criado. Pronto para novo cadastro.`,
          );
          setDraft({ ...createEmptyUserDraft(records.length + 2), companyCnpj, email: '' });
          setErrors({});
        } else {
          showToast(
            'regular',
            `Usuário ${draft.firstName.trim()} ${draft.lastName.trim()} gravado em frotas.usuarios.`,
          );
          setActiveTab('list');
        }
      }
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao salvar operador.');
    }
  };

  const columns: CrudColumn<CompanyUserRecord>[] = useMemo(
    () => [
      {
        key: 'fullName',
        header: 'Nome Completo',
        width: 220,
        minWidth: 165,
        sortValue: (r) => `${r.firstName} ${r.lastName}`,
        exportValue: (r) => `${r.firstName} ${r.lastName}`,
        render: (r) => (
          <div className="min-w-0">
            <p className="font-bold text-[var(--text-primary)] truncate">
              {r.firstName} {r.lastName}
            </p>
            <p className="font-data text-[10px] text-[var(--text-muted)] truncate">
              CNPJ {r.companyCnpj} · {r.lastLogin}
            </p>
          </div>
        ),
      },
      {
        key: 'email',
        header: 'E-mail Corporativo',
        width: 235,
        minWidth: 165,
        sortValue: (r) => r.email,
        exportValue: (r) => r.email,
        render: (r) => (
          <span className="font-data text-[11px] text-[var(--text-secondary)] truncate block">
            {r.email}
          </span>
        ),
      },
      {
        key: 'role',
        header: 'Perfil',
        width: 150,
        minWidth: 125,
        sortValue: (r) => r.role,
        exportValue: (r) => r.role,
        render: (r) => (
          <StatusPill
            tone={ROLE_META[r.role].tone}
            label={ROLE_META[r.role].label}
            showIcon={false}
          />
        ),
      },
      {
        key: 'mustChangePassword',
        header: 'Trocar Senha',
        width: 120,
        minWidth: 102,
        align: 'center',
        sortValue: (r) => (r.mustChangePassword ? 'Sim' : 'Não'),
        exportValue: (r) => (r.mustChangePassword ? 'Sim' : 'Não'),
        render: (r) => (
          <StatusPill
            tone={r.mustChangePassword ? 'warning' : 'neutral'}
            label={r.mustChangePassword ? 'Sim' : 'Não'}
            showIcon={false}
          />
        ),
      },
      {
        key: 'active',
        header: 'Situação',
        width: 108,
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
      breadcrumb="ADMINISTRAÇÃO · ACESSO PADRÃO ALVENAR"
      title="Usuários da Empresa"
      entitySingular="Usuário"
      entityIcon={<Users className="w-5 h-5" aria-hidden="true" />}
      subtitleSummary={subtitleSummary}
      rows={filteredRows}
      totalCount={records.length}
      columns={columns}
      searchPlaceholder="Buscar por nome, sobrenome, e-mail corporativo ou perfil..."
      searchValue={search}
      onSearchChange={setSearch}
      filters={[
        {
          id: 'user-status',
          label: 'Situação',
          value: statusFilter,
          onChange: setStatusFilter,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'active', label: 'Ativos' },
            { value: 'inactive', label: 'Inativos' },
          ],
        },
        {
          id: 'user-role',
          label: 'Perfil',
          value: roleFilter,
          onChange: setRoleFilter,
          options: [
            { value: 'all', label: 'Todos Perfis' },
            { value: 'ADMIN', label: 'ADMIN' },
            { value: 'FLEET_MANAGER', label: 'FLEET_MANAGER' },
            { value: 'OPERATOR', label: 'OPERATOR' },
          ],
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isEditing={editingId !== null}
      editingBadge={
        editingId
          ? `${draft.firstName} ${draft.lastName}`.trim() || editingId
          : activeTab === 'form'
          ? 'NOVO'
          : undefined
      }
      editingTitle={
        editingId
          ? `Editando Usuário · ${draft.firstName} ${draft.lastName}`
          : 'Novo Usuário da Empresa'
      }
      editingSubtitle={
        editingId
          ? `ID ${draft.id} · Último acesso: ${draft.lastLogin} · Login por CNPJ + Nome + Sobrenome`
          : `ID previsto ${draft.id} · Regra Alvenar: login por CNPJ + Nome + Sobrenome + Senha`
      }
      onCreateNew={handleCreateNew}
      onEditRow={handleEditRow}
      onDeleteRow={handleDeleteRow}
      onCancelForm={() => {
        setErrors({});
        setActiveTab('list');
      }}
      onSaveForm={handleSaveForm}
      exportFileName="softham-frotas360-usuarios"
      toast={toast}
      onDismissToast={() => setToast(null)}
      formContent={
        <>
          {/* Seção 1: Identificação do Operador */}
          <CrudFormSection
            title="Identificação do Operador"
            icon={<UserCog className="w-3.5 h-3.5" />}
            rightBadge={
              <span className="font-data text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#033744]/80 text-[#68ACBF] border border-[#68ACBF]/30">
                Padrão Alvenar
              </span>
            }
          >
            <CrudField label="ID Interno" htmlFor="usr-id">
              <CrudInput id="usr-id" value={draft.id} disabled mono />
            </CrudField>

            <CrudField
              label="CNPJ da Empresa"
              htmlFor="usr-cnpj"
              required
              error={errors.companyCnpj}
            >
              <CrudInput
                id="usr-cnpj"
                mono
                value={draft.companyCnpj}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, companyCnpj: maskCnpj(e.target.value) }))
                }
                placeholder="00.000.000/0001-00"
                hasError={Boolean(errors.companyCnpj)}
              />
            </CrudField>

            <CrudField
              label="Nome"
              htmlFor="usr-first-name"
              required
              error={errors.firstName}
            >
              <CrudInput
                id="usr-first-name"
                value={draft.firstName}
                onChange={(e) => setDraft((d) => ({ ...d, firstName: e.target.value }))}
                placeholder="Ex.: Patrícia"
                hasError={Boolean(errors.firstName)}
              />
            </CrudField>

            <CrudField
              label="Sobrenome"
              htmlFor="usr-last-name"
              required
              error={errors.lastName}
            >
              <CrudInput
                id="usr-last-name"
                value={draft.lastName}
                onChange={(e) => setDraft((d) => ({ ...d, lastName: e.target.value }))}
                placeholder="Ex.: Almeida"
                hasError={Boolean(errors.lastName)}
              />
            </CrudField>

            <CrudField
              label="E-mail Corporativo (Opcional / Compartilhável)"
              htmlFor="usr-email"
              span={2}
              hint="Múltiplos operadores podem compartilhar frotas@empresa.com.br — o login único usa CNPJ + Nome + Sobrenome."
            >
              <CrudInput
                id="usr-email"
                type="email"
                mono
                value={draft.email}
                onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                placeholder="frotas@empresa.com.br"
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 2: Permissões & Acesso */}
          <CrudFormSection
            title="Permissões & Acesso"
            icon={<ShieldCheck className="w-3.5 h-3.5" />}
          >
            <CrudField
              label="Perfil de Acesso"
              htmlFor="usr-role"
              required
              span={2}
              hint={ROLE_META[draft.role].hint}
            >
              <CrudSelect
                id="usr-role"
                mono
                value={draft.role}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, role: e.target.value as UserRole }))
                }
              >
                <option value="ADMIN">ADMIN — Administrador Geral</option>
                <option value="FLEET_MANAGER">FLEET_MANAGER — Gestor de Frota</option>
                <option value="OPERATOR">OPERATOR — Operador de Multas / Fila 72h</option>
              </CrudSelect>
            </CrudField>

            {hasFleetAndGarage && (
              <p className="sm:col-span-2 text-xs text-amber-200" data-testid="aviso-papel-frota-garagem">
                O papel vale para frota e garagem. ADMIN = Dono, FLEET_MANAGER = Encarregado da frota / Gerente da garagem,
                OPERATOR = Operador da frota / Balcão-Vendedor da garagem.
              </p>
            )}

            <CrudField label="Situação do Usuário" span={2}>
              <CrudSwitch
                id="usr-active"
                checked={draft.active}
                onChange={(checked) => setDraft((d) => ({ ...d, active: checked }))}
                activeLabel="Ativo — Login liberado"
                inactiveLabel="Inativo — Acesso bloqueado"
              />
            </CrudField>

            <CrudField label="Política de Senha" span={2}>
              <CrudSwitch
                id="usr-change-pwd"
                checked={draft.mustChangePassword}
                onChange={(checked) =>
                  setDraft((d) => ({ ...d, mustChangePassword: checked }))
                }
                activeLabel="Sim — Exigir troca no próximo login"
                inactiveLabel="Não — Manter senha atual"
                description="Recomendado ao cadastrar novo operador ou após redefinição administrativa."
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 3: Credenciais (Full Width) */}
          <CrudFormSection
            title="Credenciais de Acesso"
            icon={<KeyRound className="w-3.5 h-3.5" />}
            fullWidth
          >
            <div className="sm:col-span-2 rounded-lg bg-[#033744]/20 border border-[#68ACBF]/20 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-[var(--text-secondary)]">
              <Info
                className="w-3.5 h-3.5 text-[#68ACBF] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                <strong className="text-[var(--text-primary)]">Autenticação Padrão Alvenar:</strong>{' '}
                o operador acessa com{' '}
                <span className="font-data text-[#047C94] dark:text-[#68ACBF]">
                  CNPJ + Nome + Sobrenome + Senha
                </span>
                .{' '}
                {editingId
                  ? 'Deixe os campos de senha em branco para manter a credencial vigente.'
                  : 'Defina uma senha temporária segura para o primeiro acesso.'}
              </span>
            </div>

            <CrudField
              label={editingId ? 'Nova Senha (Opcional)' : 'Senha Inicial'}
              htmlFor="usr-password"
              required={!editingId}
              error={errors.password}
            >
              <CrudPasswordInput
                id="usr-password"
                autoComplete="new-password"
                value={draft.password}
                onChange={(e) => setDraft((d) => ({ ...d, password: e.target.value }))}
                placeholder={
                  editingId
                    ? 'Preencha apenas se desejar redefinir'
                    : 'Mínimo 6 caracteres'
                }
                hasError={Boolean(errors.password)}
              />
            </CrudField>

            <CrudField
              label="Confirmar Senha"
              htmlFor="usr-confirm-password"
              required={!editingId || draft.password.length > 0}
              error={errors.confirmPassword}
            >
              <CrudPasswordInput
                id="usr-confirm-password"
                autoComplete="new-password"
                value={draft.confirmPassword}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, confirmPassword: e.target.value }))
                }
                placeholder="Repita a senha digitada"
                hasError={Boolean(errors.confirmPassword)}
              />
            </CrudField>
          </CrudFormSection>
        </>
      }
    />
  );
}
