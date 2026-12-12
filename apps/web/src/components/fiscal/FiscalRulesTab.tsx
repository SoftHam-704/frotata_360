import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Search } from 'lucide-react';
import {
  approveFiscalRuleApi,
  createFiscalRuleApi,
  fetchFiscalRulesApi,
  newVersionFiscalRuleApi,
  resolveFiscalRuleApi,
  revokeFiscalRuleApi,
  updateFiscalRuleApi,
  type FiscalPagedApi,
  type FiscalResolveResponseApi,
  type FiscalRuleApi,
  type FiscalRuleInputApi,
  type FiscalRuleStatusApi,
} from '../../lib/apiClient';
import { Button } from '../ui/Primitives';
import { fiscalErrorMessage, formatDateOnly, ruleValidityText, todaySaoPaulo, type FiscalTone } from './fiscalFormat';
import {
  EmptyBlock,
  FIELD_CLASS,
  Field,
  LoadingBlock,
  Modal,
  Notice,
  Panel,
  Pill,
  TD_CLASS,
  TH_CLASS,
  TableScroll,
} from './fiscalUi';

// Regimes tributarios aceitos pela API (nome do regime, nao codigo fiscal). Nenhum CFOP, CST, CSOSN ou aliquota aqui.
const REGIME_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'SIMPLES_NACIONAL', label: 'Simples Nacional' },
  { value: 'LUCRO_PRESUMIDO', label: 'Lucro Presumido' },
  { value: 'LUCRO_REAL', label: 'Lucro Real' },
  { value: 'MEI', label: 'MEI' },
  { value: 'OUTRO', label: 'Outro' },
];

const REGIME_LABEL: Record<string, string> = Object.fromEntries(REGIME_OPTIONS.map((r) => [r.value, r.label]));

const STATUS_LABEL: Record<FiscalRuleStatusApi, string> = {
  RASCUNHO: 'Rascunho',
  APROVADA: 'Aprovada',
  REVOGADA: 'Revogada',
};
const STATUS_TONE: Record<FiscalRuleStatusApi, FiscalTone> = {
  RASCUNHO: 'neutral',
  APROVADA: 'regular',
  REVOGADA: 'critical',
};

/** Formulario vazio: o contador digita tudo; nada vem preenchido. */
interface RuleForm {
  operationType: string;
  originUf: string;
  destinationUf: string;
  taxRegime: string;
  counterpartyType: string;
  cfop: string;
  icmsCst: string;
  icmsCsosn: string;
  notes: string;
  validFrom: string;
  validTo: string;
}

const EMPTY_FORM: RuleForm = {
  operationType: '',
  originUf: '',
  destinationUf: '',
  taxRegime: '',
  counterpartyType: '',
  cfop: '',
  icmsCst: '',
  icmsCsosn: '',
  notes: '',
  validFrom: '',
  validTo: '',
};

function formFromRule(r: FiscalRuleApi, keepValidity: boolean): RuleForm {
  return {
    operationType: r.operationType,
    originUf: r.originUf,
    destinationUf: r.destinationUf,
    taxRegime: r.taxRegime,
    counterpartyType: r.counterpartyType,
    cfop: r.cfop ?? '',
    icmsCst: r.icmsCst ?? '',
    icmsCsosn: r.icmsCsosn ?? '',
    notes: r.notes ?? '',
    validFrom: keepValidity ? r.validFrom ?? '' : '',
    validTo: keepValidity ? r.validTo ?? '' : '',
  };
}

const orNull = (v: string): string | null => (v.trim() ? v.trim() : null);

function inputFromForm(f: RuleForm): FiscalRuleInputApi {
  return {
    operationType: f.operationType.trim(),
    originUf: f.originUf.trim().toUpperCase(),
    destinationUf: f.destinationUf.trim().toUpperCase(),
    taxRegime: f.taxRegime,
    counterpartyType: f.counterpartyType.trim().toUpperCase(),
    cfop: orNull(f.cfop),
    icmsCst: orNull(f.icmsCst),
    icmsCsosn: orNull(f.icmsCsosn),
    notes: orNull(f.notes),
    validFrom: orNull(f.validFrom),
    validTo: orNull(f.validTo),
  };
}

const digitsOnly = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);

/* ------------------------------------------------------------------------- */

type FormMode = { kind: 'create' } | { kind: 'edit'; rule: FiscalRuleApi } | { kind: 'new-version'; rule: FiscalRuleApi };

function RuleFormPanel({
  authToken,
  mode,
  onDone,
  onCancel,
}: {
  authToken: string;
  mode: FormMode;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<RuleForm>(() =>
    mode.kind === 'create' ? EMPTY_FORM : formFromRule(mode.rule, mode.kind === 'edit'),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof RuleForm>(k: K, v: RuleForm[K]) => setForm((p) => ({ ...p, [k]: v }));

  const title =
    mode.kind === 'create'
      ? 'Nova regra (rascunho)'
      : mode.kind === 'edit'
        ? `Editar rascunho (versão ${mode.rule.version})`
        : `Nova versão da regra (versão atual ${mode.rule.version})`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const payload = inputFromForm(form);
    if (!payload.operationType) return setError('Informe o tipo de operação.');
    if (payload.originUf.length !== 2 || payload.destinationUf.length !== 2) {
      return setError('Informe a UF de origem e a UF de destino (2 letras).');
    }
    if (!payload.taxRegime) return setError('Selecione o regime tributário.');
    if (!payload.counterpartyType) return setError('Informe o tipo de contraparte.');
    if (payload.cfop && payload.cfop.length !== 4) return setError('O CFOP tem 4 dígitos.');
    if (payload.icmsCst && payload.icmsCst.length !== 2) return setError('O CST tem 2 dígitos.');
    if (payload.icmsCsosn && payload.icmsCsosn.length !== 3) return setError('O CSOSN tem 3 dígitos.');
    setBusy(true);
    try {
      if (mode.kind === 'create') {
        await createFiscalRuleApi(authToken, payload);
        onDone('Rascunho criado. Ele só vale depois de aprovado por um administrador com o registro do contador.');
      } else if (mode.kind === 'edit') {
        await updateFiscalRuleApi(authToken, mode.rule.id, payload);
        onDone('Rascunho atualizado.');
      } else {
        await newVersionFiscalRuleApi(authToken, mode.rule.id, payload);
        onDone('Nova versão criada como rascunho. A regra anterior continua valendo até a nova ser aprovada.');
      }
    } catch (err) {
      setError(fiscalErrorMessage(err, 'Não foi possível salvar a regra.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title={title}
      description="Todos os campos são digitados pelo contador. A tela não sugere nem preenche CFOP, CST, CSOSN ou alíquotas."
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-3" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="Tipo de operação" htmlFor="rule-op" hint="Texto livre, até 60 caracteres.">
            <input id="rule-op" type="text" maxLength={60} autoComplete="off" value={form.operationType} onChange={(e) => set('operationType', e.target.value)} className={FIELD_CLASS} />
          </Field>
          <Field label="UF de origem" htmlFor="rule-origin">
            <input id="rule-origin" type="text" maxLength={2} autoComplete="off" value={form.originUf} onChange={(e) => set('originUf', e.target.value.toUpperCase().replace(/[^A-Za-z]/g, ''))} className={FIELD_CLASS} />
          </Field>
          <Field label="UF de destino" htmlFor="rule-dest">
            <input id="rule-dest" type="text" maxLength={2} autoComplete="off" value={form.destinationUf} onChange={(e) => set('destinationUf', e.target.value.toUpperCase().replace(/[^A-Za-z]/g, ''))} className={FIELD_CLASS} />
          </Field>
          <Field label="Regime tributário" htmlFor="rule-regime">
            <select id="rule-regime" value={form.taxRegime} onChange={(e) => set('taxRegime', e.target.value)} className={FIELD_CLASS}>
              <option value="">Selecione</option>
              {REGIME_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tipo de contraparte" htmlFor="rule-counterparty" hint="Como o contador classifica quem compra ou vende.">
            <input id="rule-counterparty" type="text" maxLength={30} autoComplete="off" value={form.counterpartyType} onChange={(e) => set('counterpartyType', e.target.value)} className={FIELD_CLASS} />
          </Field>
          <Field label="CFOP (4 dígitos)" htmlFor="rule-cfop">
            <input id="rule-cfop" type="text" inputMode="numeric" autoComplete="off" value={form.cfop} onChange={(e) => set('cfop', digitsOnly(e.target.value, 4))} className={`${FIELD_CLASS} font-data`} />
          </Field>
          <Field label="CST do ICMS (2 dígitos)" htmlFor="rule-cst">
            <input id="rule-cst" type="text" inputMode="numeric" autoComplete="off" value={form.icmsCst} onChange={(e) => set('icmsCst', digitsOnly(e.target.value, 2))} className={`${FIELD_CLASS} font-data`} />
          </Field>
          <Field label="CSOSN (3 dígitos)" htmlFor="rule-csosn">
            <input id="rule-csosn" type="text" inputMode="numeric" autoComplete="off" value={form.icmsCsosn} onChange={(e) => set('icmsCsosn', digitsOnly(e.target.value, 3))} className={`${FIELD_CLASS} font-data`} />
          </Field>
          <Field label="Início da vigência (opcional agora)" htmlFor="rule-from" hint="Pode ser definido na aprovação.">
            <input id="rule-from" type="date" value={form.validFrom} onChange={(e) => set('validFrom', e.target.value)} className={FIELD_CLASS} />
          </Field>
          <Field label="Fim da vigência (opcional)" htmlFor="rule-to">
            <input id="rule-to" type="date" value={form.validTo} onChange={(e) => set('validTo', e.target.value)} className={FIELD_CLASS} />
          </Field>
        </div>
        <Field label="Observações do contador (opcional)" htmlFor="rule-notes">
          <textarea id="rule-notes" maxLength={2000} rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={`${FIELD_CLASS} h-auto py-2`} />
        </Field>
        <div aria-live="polite">{error && <Notice tone="error">{error}</Notice>}</div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={busy}>
            {busy ? 'Salvando...' : 'Salvar rascunho'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
        </div>
      </form>
    </Panel>
  );
}

/* ------------------------------------------------------------------------- */

function ApproveModal({
  authToken,
  rule,
  onClose,
  onDone,
}: {
  authToken: string;
  rule: FiscalRuleApi;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [registration, setRegistration] = useState('');
  const [validFrom, setValidFrom] = useState(rule.validFrom ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todaySaoPaulo();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !registration.trim()) return setError('Informe o nome e o registro profissional do contador responsável.');
    if (!validFrom) return setError('Informe a data de início da vigência.');
    if (validFrom < today) return setError('O início da vigência não pode ser anterior a hoje (data de São Paulo).');
    setBusy(true);
    try {
      await approveFiscalRuleApi(authToken, rule.id, {
        accountantName: name.trim(),
        accountantRegistration: registration.trim(),
        validFrom,
      });
      onDone('Regra aprovada. Ela passa a valer na data de início e não pode mais ser editada.');
    } catch (err) {
      setError(fiscalErrorMessage(err, 'Não foi possível aprovar a regra.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Aprovar regra fiscal" onClose={onClose}>
      <p className="text-xs text-[var(--text-secondary)]">
        {rule.operationType} · {rule.originUf} → {rule.destinationUf} · {REGIME_LABEL[rule.taxRegime] ?? rule.taxRegime} · versão {rule.version}
      </p>
      <p className="mt-2 text-xs text-[var(--text-muted)]">
        A aprovação registra o contador responsável. A data de início é no calendário de São Paulo e não pode ser retroativa. Regra aprovada não pode ser editada: só ganha uma nova versão.
      </p>
      <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3" noValidate>
        <Field label="Nome do contador" htmlFor="approve-name">
          <input id="approve-name" type="text" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} className={FIELD_CLASS} />
        </Field>
        <Field label="Registro profissional do contador" htmlFor="approve-reg">
          <input id="approve-reg" type="text" autoComplete="off" value={registration} onChange={(e) => setRegistration(e.target.value)} className={FIELD_CLASS} />
        </Field>
        <Field label="Início da vigência" htmlFor="approve-from" hint="Hoje ou depois, no calendário de São Paulo.">
          <input id="approve-from" type="date" min={today} value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className={FIELD_CLASS} />
        </Field>
        <div aria-live="polite">{error && <Notice tone="error">{error}</Notice>}</div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={busy}>
            {busy ? 'Aprovando...' : 'Aprovar regra'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function RevokeModal({
  authToken,
  rule,
  onClose,
  onDone,
}: {
  authToken: string;
  rule: FiscalRuleApi;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (reason.trim().length < 5) return setError('Informe o motivo da revogação (mínimo de 5 caracteres).');
    setBusy(true);
    try {
      await revokeFiscalRuleApi(authToken, rule.id, { reason: reason.trim() });
      onDone('Regra revogada. O motivo ficou registrado na trilha de auditoria.');
    } catch (err) {
      setError(fiscalErrorMessage(err, 'Não foi possível revogar a regra.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Revogar regra fiscal" onClose={onClose}>
      <p className="text-xs text-[var(--text-secondary)]">
        {rule.operationType} · {rule.originUf} → {rule.destinationUf} · {REGIME_LABEL[rule.taxRegime] ?? rule.taxRegime} · versão {rule.version}
      </p>
      <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3" noValidate>
        <Field label="Motivo da revogação" htmlFor="revoke-reason" hint="Obrigatório, de 5 a 500 caracteres.">
          <textarea id="revoke-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={`${FIELD_CLASS} h-auto py-2`} />
        </Field>
        <div aria-live="polite">{error && <Notice tone="error">{error}</Notice>}</div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="danger" size="sm" disabled={busy}>
            {busy ? 'Revogando...' : 'Revogar regra'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- */

function ResolvePanel({ authToken }: { authToken: string }) {
  const [operation, setOperation] = useState('');
  const [originUf, setOriginUf] = useState('');
  const [destUf, setDestUf] = useState('');
  const [regime, setRegime] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FiscalResolveResponseApi | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    if (!operation.trim() || originUf.length !== 2 || destUf.length !== 2 || !regime || !counterparty.trim()) {
      return setError('Preencha operação, UF de origem, UF de destino, regime e contraparte.');
    }
    setBusy(true);
    try {
      setResult(
        await resolveFiscalRuleApi(authToken, {
          operation: operation.trim(),
          originUf,
          destUf,
          regime,
          counterparty: counterparty.trim().toUpperCase(),
        }),
      );
    } catch (err) {
      setError(fiscalErrorMessage(err, 'Não foi possível consultar a regra.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Consultar regra"
      description="Mostra a regra aprovada e vigente hoje (São Paulo) para a combinação informada."
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-3" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Field label="Tipo de operação" htmlFor="resolve-op">
            <input id="resolve-op" type="text" maxLength={60} autoComplete="off" value={operation} onChange={(e) => setOperation(e.target.value)} className={FIELD_CLASS} />
          </Field>
          <Field label="UF de origem" htmlFor="resolve-origin">
            <input id="resolve-origin" type="text" maxLength={2} autoComplete="off" value={originUf} onChange={(e) => setOriginUf(e.target.value.toUpperCase().replace(/[^A-Za-z]/g, ''))} className={FIELD_CLASS} />
          </Field>
          <Field label="UF de destino" htmlFor="resolve-dest">
            <input id="resolve-dest" type="text" maxLength={2} autoComplete="off" value={destUf} onChange={(e) => setDestUf(e.target.value.toUpperCase().replace(/[^A-Za-z]/g, ''))} className={FIELD_CLASS} />
          </Field>
          <Field label="Regime tributário" htmlFor="resolve-regime">
            <select id="resolve-regime" value={regime} onChange={(e) => setRegime(e.target.value)} className={FIELD_CLASS}>
              <option value="">Selecione</option>
              {REGIME_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tipo de contraparte" htmlFor="resolve-counterparty">
            <input id="resolve-counterparty" type="text" maxLength={30} autoComplete="off" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} className={FIELD_CLASS} />
          </Field>
        </div>
        <Button type="submit" variant="secondary" size="sm" disabled={busy}>
          <Search className="w-3.5 h-3.5 text-[#68ACBF]" aria-hidden="true" />
          {busy ? 'Consultando...' : 'Consultar regra'}
        </Button>
      </form>
      <div className="mt-3 space-y-2" aria-live="polite">
        {error && <Notice tone="error">{error}</Notice>}
        {result && result.semRegraAprovada && (
          <Notice tone="info">
            Sem regra aprovada e vigente para esta combinação.{' '}
            {result.mensagem ?? 'Peça ao contador para cadastrar e aprovar.'} Isto é um resultado normal, não um erro.
          </Notice>
        )}
        {result && !result.semRegraAprovada && result.regra && (
          <Notice tone="success">
            Regra aprovada e vigente: versão {result.regra.version}, vigência desde {formatDateOnly(result.regra.validFrom)}
            {result.regra.validTo ? ` até ${formatDateOnly(result.regra.validTo)}` : ' (sem data final)'}. CFOP {result.regra.cfop ?? '—'}
            {' · '}CST {result.regra.icmsCst ?? '—'}
            {' · '}CSOSN {result.regra.icmsCsosn ?? '—'} (valores digitados pelo contador).
          </Notice>
        )}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------------- */

function RuleStatus({ rule: r }: { rule: FiscalRuleApi }) {
  return (
    <div>
      <Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>
      {r.status === 'APROVADA' && r.accountantName && (
        <p className="mt-1 text-[11px] text-[var(--text-muted)] break-words">
          {r.accountantName} · {r.accountantRegistration}
        </p>
      )}
      {r.status === 'REVOGADA' && r.revocationReason && (
        <p className="mt-1 text-[11px] text-[var(--text-muted)] break-words">{r.revocationReason}</p>
      )}
    </div>
  );
}

/** Mesmo componente de acoes nos dois layouts (cartao e tabela): nenhuma acao existe so em um deles. */
function RuleActions({
  rule: r,
  isAdmin,
  canWrite,
  onForm,
  onApprove,
  onRevoke,
}: {
  rule: FiscalRuleApi;
  isAdmin: boolean;
  canWrite: boolean;
  onForm: (m: FormMode) => void;
  onApprove: (r: FiscalRuleApi) => void;
  onRevoke: (r: FiscalRuleApi) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {r.status === 'RASCUNHO' && isAdmin && (
        <>
          <Button variant="ghost" size="sm" onClick={() => onForm({ kind: 'edit', rule: r })}>Editar</Button>
          <Button variant="primary" size="sm" onClick={() => onApprove(r)}>Aprovar</Button>
        </>
      )}
      {r.status === 'APROVADA' && isAdmin && (
        <Button variant="danger" size="sm" onClick={() => onRevoke(r)}>Revogar</Button>
      )}
      {r.status !== 'RASCUNHO' && canWrite && (
        <Button variant="ghost" size="sm" onClick={() => onForm({ kind: 'new-version', rule: r })}>Nova versão</Button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------- */

export function FiscalRulesTab({
  authToken,
  canWrite,
  isAdmin,
}: {
  authToken: string;
  canWrite: boolean;
  isAdmin: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState('');
  const [data, setData] = useState<FiscalPagedApi<FiscalRuleApi> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [formMode, setFormMode] = useState<FormMode | null>(null);
  const [approving, setApproving] = useState<FiscalRuleApi | null>(null);
  const [revoking, setRevoking] = useState<FiscalRuleApi | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(
        await fetchFiscalRulesApi(authToken, {
          ...(statusFilter ? { status: statusFilter as FiscalRuleStatusApi } : {}),
          pageSize: 200,
        }),
      );
    } catch (err) {
      setData(null);
      setError(fiscalErrorMessage(err, 'Não foi possível carregar as regras fiscais.'));
    } finally {
      setLoading(false);
    }
  }, [authToken, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const done = (msg: string) => {
    setMessage(msg);
    setFormMode(null);
    setApproving(null);
    setRevoking(null);
    void load();
  };

  const rules = data?.items ?? [];
  const openForm = (m: FormMode) => { setMessage(''); setFormMode(m); };
  const openApprove = (r: FiscalRuleApi) => { setMessage(''); setApproving(r); };
  const openRevoke = (r: FiscalRuleApi) => { setMessage(''); setRevoking(r); };

  return (
    <div className="space-y-4 min-w-0">
      <Notice tone="info">
        A matriz fiscal é responsabilidade do contador. Esta tela não sugere nem preenche CFOP, CST, CSOSN ou alíquotas: o que vale é o que o contador digita e um administrador aprova com o registro profissional. Sem regra aprovada, a operação segue sem classificação fiscal.
      </Notice>

      <Panel
        title="Regras fiscais"
        description="Matriz por tipo de operação, UFs, regime e contraparte. Regra aprovada não é editada: ganha nova versão."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Atualizar
            </Button>
            {canWrite && (
              <Button variant="primary" size="sm" onClick={() => { setMessage(''); setFormMode({ kind: 'create' }); }}>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Nova regra
              </Button>
            )}
          </div>
        }
      >
        <div className="mb-3 max-w-xs">
          <Field label="Situação" htmlFor="rules-filter-status">
            <select id="rules-filter-status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={FIELD_CLASS}>
              <option value="">Todas</option>
              <option value="RASCUNHO">Rascunho</option>
              <option value="APROVADA">Aprovada</option>
              <option value="REVOGADA">Revogada</option>
            </select>
          </Field>
        </div>

        <div aria-live="polite" className="space-y-2">
          {message && <Notice tone="success">{message}</Notice>}
          {loading && <LoadingBlock label="Carregando regras fiscais" />}
          {!loading && error && (
            <>
              <Notice tone="error">{error}</Notice>
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                Tentar de novo
              </Button>
            </>
          )}
          {!loading && !error && data?.degradado && <Notice tone="warning">{data.aviso || 'Módulo fiscal indisponível nesta base.'}</Notice>}
          {!loading && !error && !data?.degradado && rules.length === 0 && (
            <EmptyBlock>
              {statusFilter
                ? 'Nenhuma regra com esta situação.'
                : 'Nenhuma regra cadastrada. A matriz está vazia até o contador cadastrar e aprovar as regras da empresa.'}
            </EmptyBlock>
          )}
        </div>

        {!loading && !error && rules.length > 0 && (
          <>
            {/* abaixo de md: cartoes empilhados, com as acoes sempre visiveis */}
            <ul role="list" aria-label="Regras fiscais" className="space-y-3 md:hidden">
              {rules.map((r) => (
                <li
                  key={r.id}
                  role="listitem"
                  aria-label={`Regra ${r.operationType}, versão ${r.version}`}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3 space-y-2"
                >
                  <p className="text-sm font-bold text-[var(--text-primary)] break-words">{r.operationType}</p>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                    <div><dt className="text-[11px] text-[var(--text-muted)]">UF origem → destino</dt><dd>{r.originUf} → {r.destinationUf}</dd></div>
                    <div><dt className="text-[11px] text-[var(--text-muted)]">Regime</dt><dd>{REGIME_LABEL[r.taxRegime] ?? r.taxRegime}</dd></div>
                    <div><dt className="text-[11px] text-[var(--text-muted)]">Contraparte</dt><dd className="break-words">{r.counterpartyType}</dd></div>
                    <div><dt className="text-[11px] text-[var(--text-muted)]">Versão</dt><dd>v{r.version}</dd></div>
                    <div className="col-span-2"><dt className="text-[11px] text-[var(--text-muted)]">Vigência</dt><dd>{ruleValidityText(r)}</dd></div>
                  </dl>
                  <RuleStatus rule={r} />
                  <RuleActions rule={r} isAdmin={isAdmin} canWrite={canWrite} onForm={openForm} onApprove={openApprove} onRevoke={openRevoke} />
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              <TableScroll label="Tabela de regras fiscais (role para o lado para ver todas as colunas)">
                <table className="w-full min-w-[900px] border-collapse">
                  <caption className="sr-only">Regras da matriz fiscal</caption>
                  <thead>
                    <tr>
                      <th scope="col" className={TH_CLASS}>Operação</th>
                      <th scope="col" className={TH_CLASS}>UF origem → destino</th>
                      <th scope="col" className={TH_CLASS}>Regime</th>
                      <th scope="col" className={TH_CLASS}>Contraparte</th>
                      <th scope="col" className={TH_CLASS}>Versão</th>
                      <th scope="col" className={TH_CLASS}>Situação</th>
                      <th scope="col" className={TH_CLASS}>Vigência</th>
                      <th scope="col" className={TH_CLASS}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((r) => (
                      <tr key={r.id}>
                        <td className={`${TD_CLASS} break-words`}>{r.operationType}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>{r.originUf} → {r.destinationUf}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>{REGIME_LABEL[r.taxRegime] ?? r.taxRegime}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>{r.counterpartyType}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>v{r.version}</td>
                        <td className={TD_CLASS}><RuleStatus rule={r} /></td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>{ruleValidityText(r)}</td>
                        <td className={TD_CLASS}>
                          <RuleActions rule={r} isAdmin={isAdmin} canWrite={canWrite} onForm={openForm} onApprove={openApprove} onRevoke={openRevoke} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </div>
          </>
        )}
        {!isAdmin && (
          <p className="mt-3 text-[11px] text-[var(--text-muted)]">Editar, aprovar e revogar regras é ação de administrador.</p>
        )}
      </Panel>

      {formMode && (
        <RuleFormPanel
          key={formMode.kind === 'create' ? 'create' : `${formMode.kind}-${formMode.rule.id}`}
          authToken={authToken}
          mode={formMode}
          onDone={done}
          onCancel={() => setFormMode(null)}
        />
      )}

      <ResolvePanel authToken={authToken} />

      {approving && <ApproveModal authToken={authToken} rule={approving} onClose={() => setApproving(null)} onDone={done} />}
      {revoking && <RevokeModal authToken={authToken} rule={revoking} onClose={() => setRevoking(null)} onDone={done} />}
    </div>
  );
}
