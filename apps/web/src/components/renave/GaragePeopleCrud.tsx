import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, RefreshCw, Users } from 'lucide-react';
import { UF_LIST } from '../../data/crudSeedData';
import { normalizeCnpjAlfanumerico } from '../../../../../packages/shared-domain/src/value-objects/br-validators.ts';
import { maskGarageCnpj } from '../garage/format';
import { canGarage } from '../garage/garageRoles';
import {
  downloadRenaveDealerPeopleCsvApi,
  fetchRenaveDealerOverviewApi,
  fetchRenaveDealerPeopleApi,
  fetchRenaveDealerPersonApi,
  lookupRenaveDealerPersonApi,
  onGarageChanged,
  updateRenaveDealerPersonApi,
  upsertRenaveDealerPersonApi,
  type RenaveDealerPersonApi,
} from '../../lib/apiClient';
import {
  CrudField,
  CrudFormSection,
  CrudInput,
  CrudSelect,
  maskCpf,
  maskWhatsapp,
} from '../crud/CrudFormSection';
import {
  CrudColumn,
  CrudTabId,
  CrudToast,
  CrudTwoTabShell,
} from '../crud/CrudTwoTabShell';
import { StatusPill } from '../crud/StatusPill';

interface GaragePeopleCrudProps {
  authToken: string;
  /** Papel do login: a lista vem com o CPF mascarado para todos; o numero inteiro so na ficha, para gerente e dono. */
  userRole?: string;
}

interface PersonDraft {
  personType: 'PF' | 'PJ';
  document: string;
  fullName: string;
  phone: string;
  email: string;
  city: string;
  uf: string;
}

function emptyPersonDraft(uf = ''): PersonDraft {
  return {
    personType: 'PF',
    document: '',
    fullName: '',
    phone: '',
    email: '',
    city: '',
    uf,
  };
}

/** CPF so numerico; CNPJ com letras (alfanumerico). Mascara propria da garagem: o `maskCnpj` da frota nao muda. */
function formatDoc(type: 'PF' | 'PJ', raw: string): string {
  return type === 'PJ' ? maskGarageCnpj(raw) : maskCpf(raw);
}

/** Documento enviado ao servidor: CPF so digitos; CNPJ normalizado (maiusculas, sem pontuacao), sem apagar as letras. */
/** Documento para a lista: o servidor manda o CPF mascarado ("***.***.789-01"), que nao passa pela mascara de digitacao. */
function displayDoc(type: 'PF' | 'PJ', raw: string): string {
  return raw.includes('*') ? raw : formatDoc(type, raw);
}

function documentForApi(type: 'PF' | 'PJ', formatted: string): string {
  return type === 'PJ' ? normalizeCnpjAlfanumerico(formatted) : formatted.replace(/[^0-9]/g, '');
}

/** A busca que e um documento INTEIRO (CPF ou CNPJ, com ou sem pontuacao); nome, telefone parcial etc. devolvem ''. */
function fullDocument(search: string): string {
  const doc = search.replace(/[.\-/\s]/g, '').toUpperCase();
  return /^\d{11}$/.test(doc) || /^[0-9A-Z]{12}\d{2}$/.test(doc) ? doc : '';
}

const REMOVABLE: ReadonlyArray<{ key: 'phone' | 'email' | 'city' | 'uf'; label: string }> = [
  { key: 'phone', label: 'telefone' },
  { key: 'email', label: 'e-mail' },
  { key: 'city', label: 'cidade' },
  { key: 'uf', label: 'UF' },
];

export function GaragePeopleCrud({ authToken, userRole }: GaragePeopleCrudProps) {
  const canChangeDocument = canGarage(userRole, 'trocarDocumento');
  const canSeeFullCpf = canGarage(userRole, 'verCpfInteiro');
  const canExport = canGarage(userRole, 'exportarPessoas');
  const [people, setPeople] = useState<RenaveDealerPersonApi[]>([]);
  const [pilotUf, setPilotUf] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PersonDraft>(() => emptyPersonDraft(''));
  // ficha como foi aberta: a alteração manda só o que mudou
  const [opened, setOpened] = useState<PersonDraft | null>(null);
  const [removeEmptied, setRemoveEmptied] = useState(false);
  const [documentReason, setDocumentReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<CrudToast | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const showToast = (tone: CrudToast['tone'], message: string) => {
    setToast({ id: String(Date.now()), tone, message });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, list] = await Promise.all([fetchRenaveDealerOverviewApi(authToken), fetchRenaveDealerPeopleApi(authToken)]);
      setPeople(list);
      setPilotUf(ov.pilotUf || '');
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Falha ao carregar clientes.');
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
        setToast((t) => (t?.tone === 'regular' ? null : t));
        void load();
      }),
    [load],
  );

  // a lista vem mascarada: documento inteiro digitado na busca e procurado no servidor
  const [lookupHitId, setLookupHitId] = useState('');
  const searchedDocument = fullDocument(search);
  useEffect(() => {
    setLookupHitId('');
    if (!searchedDocument) return;
    let stale = false;
    lookupRenaveDealerPersonApi(authToken, searchedDocument)
      .then((found) => {
        if (!stale) setLookupHitId(found.pessoa?.id ?? '');
      })
      .catch((err: unknown) => {
        if (!stale) showToast('critical', err instanceof Error ? err.message : 'Falha ao procurar o documento.');
      });
    return () => {
      stale = true;
    };
  }, [authToken, searchedDocument]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (typeFilter !== 'all' && p.personType !== typeFilter) return false;
      if (!q) return true;
      return (
        p.id === lookupHitId ||
        p.fullName.toLowerCase().includes(q) ||
        p.document.toLowerCase().includes(q) ||
        (p.city ?? '').toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [people, search, typeFilter, lookupHitId]);

  const emptied = opened ? REMOVABLE.filter((f) => opened[f.key].trim() && !draft[f.key].trim()) : [];
  const documentChanged =
    opened !== null &&
    (opened.personType !== draft.personType ||
      documentForApi(opened.personType, opened.document) !== documentForApi(draft.personType, draft.document));

  const handleCreateNew = () => {
    setOpened(null);
    setEditingId(null);
    setDraft(emptyPersonDraft(pilotUf));
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = async (listed: RenaveDealerPersonApi) => {
    let row = listed;
    if (row.personType === 'PF' || row.document.includes('*')) {
      // a lista traz o CPF mascarado: so a ficha (gerente e dono) devolve o numero inteiro
      if (!canSeeFullCpf) {
        showToast('warning', 'Para alterar este cadastro, peça ao gerente da loja.');
        return;
      }
      try {
        row = await fetchRenaveDealerPersonApi(authToken, listed.id);
      } catch (err) {
        showToast('critical', err instanceof Error ? err.message : 'Falha ao abrir a ficha.');
        return;
      }
    }
    setEditingId(row.id);
    const loaded: PersonDraft = {
      personType: row.personType,
      document: formatDoc(row.personType, row.document),
      fullName: row.fullName,
      phone: row.phone ? maskWhatsapp(row.phone) : '',
      email: row.email ?? '',
      city: row.city ?? '',
      uf: row.uf ?? '',
    };
    setOpened(loaded);
    setDraft(loaded);
    setRemoveEmptied(false);
    setDocumentReason('');
    setErrors({});
    setActiveTab('form');
  };

  const validate = () => {
    const next: Record<string, string> = {};
    const doc = documentForApi(draft.personType, draft.document);
    if (draft.personType === 'PF' && doc.length !== 11) {
      next.document = 'Informe um CPF válido com 11 dígitos.';
    }
    if (draft.personType === 'PJ' && !/^[0-9A-Z]{12}[0-9]{2}$/.test(doc)) {
      next.document = 'Informe um CNPJ válido com 14 caracteres (12 letras ou números + 2 dígitos).';
    }
    if (draft.fullName.trim().length < 3) {
      next.fullName = 'Informe o nome completo ou razão social.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSaveForm = async (mode: 'save' | 'save-and-new') => {
    if (!validate()) return;
    setSaving(true);
    try {
      // documento ja cadastrado em OUTRA ficha: nao sobrescreve em silencio; avisa e abre a existente
      let found: Awaited<ReturnType<typeof lookupRenaveDealerPersonApi>>['pessoa'];
      try {
        found = (await lookupRenaveDealerPersonApi(authToken, documentForApi(draft.personType, draft.document))).pessoa;
      } catch (err) {
        showToast('critical', `Nada foi gravado. ${err instanceof Error ? err.message : 'Falha ao procurar o documento.'}`);
        return;
      }
      if (found && found.id !== editingId) {
        // alterando uma ficha: fica nela; a ficha da outra pessoa nunca entra no lugar
        if (editingId) {
          const message = 'Este documento já é de outro cadastro. Nada foi gravado.';
          setErrors({ document: message });
          showToast('critical', message);
          return;
        }
        const who = `${found.fullName} (${displayDoc(found.personType, found.document)})`;
        let opensOther = false;
        if (found.personType === 'PJ' && !found.document.includes('*')) {
          await handleEditRow(await fetchRenaveDealerPersonApi(authToken, found.id));
          opensOther = true;
        } else if (canSeeFullCpf) {
          await handleEditRow(found as RenaveDealerPersonApi);
          opensOther = true;
        }
        if (opensOther) setErrors({ document: `Atenção: esta é a ficha de OUTRA pessoa, já cadastrada com este documento: ${found.fullName}.` });
        showToast(
          'warning',
          opensOther
            ? `Já cadastrado para outra pessoa: ${who}. Nada foi gravado; a ficha aberta é a dela.`
            : `Já cadastrado para outra pessoa: ${who}. Nada foi gravado; para alterar o cadastro, peça ao gerente da loja.`,
        );
        return;
      }
      let saved: Awaited<ReturnType<typeof updateRenaveDealerPersonApi>>;
      if (editingId && opened) {
        const patch: Parameters<typeof updateRenaveDealerPersonApi>[2] = {};
        if (documentChanged) {
          patch.personType = draft.personType;
          patch.document = documentForApi(draft.personType, draft.document);
          patch.reason = documentReason.trim();
        }
        if (draft.fullName.trim() !== opened.fullName) patch.fullName = draft.fullName.trim();
        for (const f of REMOVABLE) {
          const value = draft[f.key].trim();
          if (value && value !== opened[f.key]) patch[f.key] = value;
        }
        if (removeEmptied && emptied.length) patch.remover = emptied.map((f) => f.key);
        saved = await updateRenaveDealerPersonApi(authToken, editingId, patch);
      } else {
        saved = await upsertRenaveDealerPersonApi(authToken, {
          personType: draft.personType,
          document: documentForApi(draft.personType, draft.document),
          fullName: draft.fullName.trim(),
          phone: draft.phone.trim() || null,
          email: draft.email.trim() || null,
          city: draft.city.trim() || null,
          uf: draft.uf || null,
          roleTags: ['VENDEDOR', 'COMPRADOR'],
        });
      }
      await load();
      showToast(
        saved.avisos?.length ? 'warning' : 'regular',
        saved.avisos?.length
          ? `${saved.fullName} salvo. ${saved.avisos.join(' ')}`
          : `${saved.fullName} (${displayDoc(saved.personType, saved.document)}) salvo com sucesso.`,
      );
      if (mode === 'save-and-new') {
        setOpened(null);
        setEditingId(null);
        setDraft(emptyPersonDraft(pilotUf));
        setErrors({});
      } else {
        setActiveTab('list');
      }
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  };

  const columns: CrudColumn<RenaveDealerPersonApi>[] = useMemo(
    () => [
      {
        key: 'type',
        header: 'Tipo',
        width: 90,
        minWidth: 80,
        sortValue: (r) => r.personType,
        render: (r) => (
          <StatusPill
            tone={r.personType === 'PJ' ? 'warning' : 'regular'}
            label={r.personType === 'PJ' ? 'PJ' : 'PF'}
          />
        ),
      },
      {
        key: 'name',
        header: 'Nome / Razão Social',
        width: 240,
        minWidth: 180,
        sortValue: (r) => r.fullName,
        render: (r) => (
          <span className="font-semibold text-[var(--text-primary)] truncate block">
            {r.fullName}
          </span>
        ),
      },
      {
        key: 'doc',
        header: 'CPF / CNPJ',
        width: 165,
        minWidth: 140,
        sortValue: (r) => r.document,
        exportValue: (r) => displayDoc(r.personType, r.document),
        render: (r) => (
          <span className="font-data text-xs text-[var(--text-secondary)]">
            {displayDoc(r.personType, r.document)}
          </span>
        ),
      },
      {
        key: 'phone',
        header: 'Telefone / WhatsApp',
        width: 150,
        sortValue: (r) => r.phone ?? '',
        render: (r) => (
          <span className="font-data text-xs text-[var(--text-secondary)]">
            {r.phone ? maskWhatsapp(r.phone) : '—'}
          </span>
        ),
      },
      {
        key: 'city',
        header: 'Cidade / UF',
        width: 145,
        sortValue: (r) => `${r.city ?? ''} ${r.uf ?? ''}`,
        render: (r) => (
          <span className="text-xs text-[var(--text-secondary)]">
            {r.city ? `${r.city} / ${r.uf ?? ''}` : r.uf ?? '—'}
          </span>
        ),
      },
      {
        key: 'email',
        header: 'E-mail',
        width: 185,
        sortValue: (r) => r.email ?? '',
        render: (r) => (
          <span className="text-xs text-[var(--text-muted)] truncate block">
            {r.email ?? '—'}
          </span>
        ),
      },
    ],
    [],
  );

  const pfCount = people.filter((p) => p.personType === 'PF').length;
  const pjCount = people.filter((p) => p.personType === 'PJ').length;

  return (
    <CrudTwoTabShell<RenaveDealerPersonApi>
      breadcrumb="Garagem · Clientes & Parceiros"
      title="Clientes, Vendedores & Parceiros"
      entitySingular="Cliente"
      entityIcon={<Users className="w-5 h-5" />}
      subtitleSummary={`${people.length} cadastros · ${pfCount} PF · ${pjCount} PJ`}
      rows={filteredRows}
      totalCount={people.length}
      columns={columns}
      searchPlaceholder="Buscar por nome, CPF/CNPJ, cidade ou e-mail..."
      searchValue={search}
      onSearchChange={setSearch}
      filters={[
        {
          id: 'garage-people-type',
          label: 'Tipo',
          value: typeFilter,
          onChange: setTypeFilter,
          options: [
            { value: 'all', label: 'Todos (PF e PJ)' },
            { value: 'PF', label: 'Pessoa Física (PF)' },
            { value: 'PJ', label: 'Pessoa Jurídica (PJ)' },
          ],
        },
      ]}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isEditing={Boolean(editingId)}
      editingBadge={editingId ? draft.personType : 'NOVO'}
      editingTitle={editingId ? `Editar ${draft.fullName}` : 'Novo Cliente / Parceiro'}
      editingSubtitle="Cadastro único reutilizado em compras, vendas, trocas e vinculação de NF-e"
      onCreateNew={handleCreateNew}
      onEditRow={(row) => void handleEditRow(row)}
      saving={saving}
      onCancelForm={() => {
        setEditingId(null);
        setActiveTab('list');
      }}
      onSaveForm={(mode) => void handleSaveForm(mode)}
      exportFileName="clientes-parceiros-garagem"
      hideExportCsv={!canExport}
      onExportCsv={() =>
        void (async () => {
          try {
            // exportacao pelo servidor (so o dono): o navegador nao monta mais o CSV de pessoas
            const blob = await downloadRenaveDealerPeopleCsvApi(authToken);
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'clientes-parceiros-garagem.csv';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
          } catch (err) {
            showToast('critical', err instanceof Error ? err.message : 'Erro ao exportar.');
          }
        })()
      }
      toast={toast}
      onDismissToast={() => setToast(null)}
      extraHeaderActions={
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="h-9 px-3 rounded-lg text-xs font-medium bg-[#033744]/90 hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/25 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      }
      formContent={
        <>
          <CrudFormSection title="Identificação PF / PJ" icon={<Users className="w-3.5 h-3.5" />}>
            <CrudField label="Tipo de Pessoa" required>
              <CrudSelect
                value={draft.personType}
                disabled={Boolean(editingId) && !canChangeDocument}
                onChange={(e) => {
                  const nextType = e.target.value as 'PF' | 'PJ';
                  setDraft((d) => ({
                    ...d,
                    personType: nextType,
                    document: formatDoc(nextType, d.document),
                  }));
                }}
              >
                <option value="PF">Pessoa Física (CPF)</option>
                <option value="PJ">Pessoa Jurídica (CNPJ)</option>
              </CrudSelect>
            </CrudField>
            <CrudField
              label={draft.personType === 'PJ' ? 'CNPJ' : 'CPF'}
              required
              error={errors.document}
            >
              <CrudInput
                mono
                value={draft.document}
                disabled={Boolean(editingId) && !canChangeDocument}
                hasError={Boolean(errors.document)}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    document: formatDoc(d.personType, e.target.value),
                  }))
                }
                placeholder={draft.personType === 'PJ' ? '00.000.000/0000-00 (aceita letras)' : '000.000.000-00'}
              />
            </CrudField>
            {documentChanged && (
              <CrudField label="Motivo da troca de CPF/CNPJ" required span={2} hint="De 10 a 500 caracteres, sem escrever o número.">
                <CrudInput value={documentReason} maxLength={500} onChange={(e) => setDocumentReason(e.target.value)} />
              </CrudField>
            )}
            <CrudField
              label={draft.personType === 'PJ' ? 'Razão Social / Nome Fantasia' : 'Nome Completo'}
              required
              error={errors.fullName}
              span={2}
            >
              <CrudInput
                value={draft.fullName}
                hasError={Boolean(errors.fullName)}
                onChange={(e) => setDraft((d) => ({ ...d, fullName: e.target.value }))}
                placeholder="Ex.: Carlos Henrique Mendonça"
              />
            </CrudField>
          </CrudFormSection>

          <CrudFormSection title="Contato & Localidade" icon={<MapPin className="w-3.5 h-3.5" />}>
            <CrudField label="Telefone / WhatsApp">
              <CrudInput
                mono
                value={draft.phone}
                onChange={(e) => setDraft((d) => ({ ...d, phone: maskWhatsapp(e.target.value) }))}
                placeholder="(81) 99999-0000"
              />
            </CrudField>
            <CrudField label="E-mail">
              <CrudInput
                type="email"
                value={draft.email}
                onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                placeholder="cliente@email.com.br"
              />
            </CrudField>
            <CrudField label="Cidade">
              <CrudInput
                value={draft.city}
                onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))}
                placeholder="cidade"
              />
            </CrudField>
            <CrudField label="UF">
              <CrudSelect
                value={draft.uf}
                onChange={(e) => setDraft((d) => ({ ...d, uf: e.target.value }))}
              >
                <option value="">UF</option>
                {UF_LIST.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </CrudSelect>
            </CrudField>
            {emptied.length > 0 && (
              <label className="sm:col-span-2 flex items-center gap-2 text-xs text-amber-200">
                <input type="checkbox" checked={removeEmptied} onChange={(e) => setRemoveEmptied(e.target.checked)} />
                Remover da ficha: {emptied.map((f) => f.label).join(', ')}. Sem marcar, o que estava gravado continua.
              </label>
            )}
          </CrudFormSection>
        </>
      }
    />
  );
}
