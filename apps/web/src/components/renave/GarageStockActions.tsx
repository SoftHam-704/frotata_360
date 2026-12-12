import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { UF_LIST } from '../../data/crudSeedData';
import {
  cancelRenaveOperationApi,
  confirmRenaveNewCrvApi,
  regularizeRenaveLinkedStockApi,
  updateRenavePrepCostApi,
  updateRenaveVehicleApi,
  type RenaveStockVehicleApi,
  type RenaveUndoAction,
} from '../../lib/apiClient';
import { centsToReaisText, maskBrlInput, parseBrlToCents } from '../../../../../packages/shared-domain/src/brl-money.ts';
import { GARAGE_CANCEL_NOTICE } from '../../../../../packages/shared-domain/src/garage-operations.ts';
import { canGarage } from '../garage/garageRoles';
import { CrudField, CrudInput, CrudSelect, maskMercosulPlate, maskRenavam } from '../crud/CrudFormSection';

/**
 * Corrigir e desfazer (H3 do v6). A tela só esconde o que o papel não pode e manda o que foi digitado: quem decide é o
 * servidor. Nada se apaga: estorno e cancelamento são registros novos no Livro.
 */

const BEFORE_ENTRY = ['EM_AVALIACAO', 'APTIDAO_CONSULTADA'];
const AFTER_ENTRY = ['EM_ESTOQUE', 'ESTOQUE_VINCULADO', 'VENDIDO_AGUARDANDO_CRV', 'BAIXADO_CRV_EMITIDO'];
const BTN = 'h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50';
const BTN_NEUTRAL = `${BTN} bg-[#033744] hover:bg-[#184C59] text-[#FDFEFF] border border-[#68ACBF]/30`;
const BTN_DANGER = `${BTN} border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-300`;

function GarageDialog({
  title,
  confirmLabel,
  busy,
  error,
  onCancel,
  onConfirm,
  children,
}: {
  title: string;
  confirmLabel: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
  children: React.ReactNode;
}) {
  // portal no body: dentro da ficha (vidro com desfoque) o `fixed` ficava preso e o rodapé caía sob a barra de status
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-lg max-h-full flex flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <h3 className="shrink-0 px-5 pt-5 pb-3 text-base font-bold text-[var(--text-primary)]">{title}</h3>
        <div className="min-h-0 overflow-y-auto px-5 pb-3 space-y-3">{children}</div>
        <div className="shrink-0 px-5 py-3 space-y-2 border-t border-[var(--border-subtle)]">
          {error && (
            <p role="alert" className="text-xs" style={{ color: 'var(--status-critical)' }}>
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className={`${BTN} border border-[var(--border-subtle)] text-[var(--text-secondary)]`}
            >
              Voltar
            </button>
            <button type="button" disabled={busy} onClick={onConfirm} className={`${BTN} bg-[#047C94] hover:bg-[#058CA8] text-white`}>
              {busy ? 'Gravando…' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Envio de um diálogo: trava o botão, mostra a recusa do servidor no próprio diálogo. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível gravar.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, submit };
}

/** Hoje (AAAA-MM-DD) no fuso da loja: o teto do campo de data; quem recusa futuro é o servidor. */
const todayInSaoPaulo = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** Confirmação da transferência: data do novo CRV, comprovante e duas etapas. */
export function CrvConfirmDialog({
  authToken,
  vehicle,
  onClose,
  onDone,
}: {
  authToken: string;
  vehicle: { id: string; plate: string };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const { busy, error, setError, submit } = useSubmit();

  const next = () => {
    if (!date) return setError('Informe a data do novo CRV (CRLV-e).');
    if (note.trim().length < 10) return setError('Descreva o comprovante (pelo menos 10 caracteres).');
    if (!reviewing) {
      setError('');
      return setReviewing(true);
    }
    void submit(async () => {
      await confirmRenaveNewCrvApi(authToken, vehicle.id, { newCrvIssuedAt: date, evidenceNote: note.trim() });
      onDone(`Novo CRV (CRLV-e) registrado internamente para ${vehicle.plate}.`);
    });
  };

  return (
    <GarageDialog
      title={`Confirmar transferência · ${vehicle.plate}`}
      confirmLabel={reviewing ? 'Sim, confirmar' : 'Continuar'}
      busy={busy}
      error={error}
      onCancel={() => (reviewing ? setReviewing(false) : onClose())}
      onConfirm={next}
    >
      {reviewing ? (
        <p className="text-xs text-amber-200">
          Confira antes de gravar: novo CRV emitido em <strong>{date.split('-').reverse().join('/')}</strong>, comprovante “
          {note.trim()}”. O veículo {vehicle.plate} sai como baixado.
        </p>
      ) : (
        <>
          <CrudField label="Data do novo CRV (CRLV-e)" required>
            <CrudInput type="date" max={todayInSaoPaulo()} value={date} onChange={(e) => setDate(e.target.value)} />
          </CrudField>
          <CrudField label="Comprovante apresentado" required hint="Sem nome, CPF, CNPJ nem telefone.">
            <CrudInput value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </CrudField>
        </>
      )}
    </GarageDialog>
  );
}

const UNDO_TEXT: Record<RenaveUndoAction, { button: string; title: string; help: string }> = {
  'cancel-entry': {
    button: 'Estornar entrada',
    title: 'Estornar entrada',
    help: 'O veículo volta à avaliação. Custos e datas saem da ficha e continuam no Livro, ao lado do estorno.',
  },
  'cancel-sale': {
    button: 'Cancelar venda',
    title: 'Cancelar venda',
    help: 'O veículo volta ao estoque. Comprador, valor, nota e data da venda saem da ficha e continuam no Livro.',
  },
  'undo-crv': {
    button: 'Desfazer confirmação de transferência',
    title: 'Desfazer confirmação de transferência',
    help: 'O veículo volta a vendido, aguardando a transferência.',
  },
};

function UndoDialog({
  authToken,
  vehicle,
  action,
  onClose,
  onDone,
}: {
  authToken: string;
  vehicle: RenaveStockVehicleApi;
  action: RenaveUndoAction;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [reason, setReason] = useState('');
  const { busy, error, submit } = useSubmit();
  return (
    <GarageDialog
      title={`${UNDO_TEXT[action].title} · ${vehicle.plate}`}
      confirmLabel="Confirmar"
      busy={busy}
      error={error}
      onCancel={onClose}
      onConfirm={() =>
        void submit(async () => {
          await cancelRenaveOperationApi(authToken, vehicle.id, action, reason.trim());
          onDone(`${UNDO_TEXT[action].title}: registro interno gravado para ${vehicle.plate}.`);
        })
      }
    >
      <p className="text-xs text-[var(--text-secondary)]">{UNDO_TEXT[action].help}</p>
      <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">{GARAGE_CANCEL_NOTICE}</p>
      <CrudField label="Motivo" required hint="De 10 a 500 caracteres, sem nome, CPF nem CNPJ.">
        <CrudInput value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </CrudField>
    </GarageDialog>
  );
}

function EditVehicleDialog({
  authToken,
  vehicle,
  reasonRequired,
  onClose,
  onDone,
}: {
  authToken: string;
  vehicle: RenaveStockVehicleApi;
  reasonRequired: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const initial = {
    vinChassi: vehicle.vinChassi,
    plate: vehicle.plate,
    renavam: vehicle.renavam,
    brand: vehicle.brand,
    model: vehicle.model,
    version: vehicle.version ?? '',
    yearFab: String(vehicle.yearFab),
    yearModel: String(vehicle.yearModel),
    color: vehicle.color,
    odometerKm: String(vehicle.odometerKm),
    uf: vehicle.uf,
    crvNumber: vehicle.crvNumber ?? '',
    crvSecurityCode: '',
  };
  const [form, setForm] = useState(initial);
  const [reason, setReason] = useState('');
  const { busy, error, submit } = useSubmit();
  const set = (key: keyof typeof initial, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const beforeEntry = BEFORE_ENTRY.includes(vehicle.stockState);
  const identityChanged = (['vinChassi', 'plate', 'renavam', 'brand', 'model'] as const).some((k) => form[k] !== initial[k]);
  const numeric = new Set(['yearFab', 'yearModel', 'odometerKm']);

  const save = () =>
    void submit(async () => {
      // só o que mudou vai para o servidor
      const changed: Record<string, unknown> = {};
      for (const key of Object.keys(initial) as Array<keyof typeof initial>) {
        if (form[key] === initial[key]) continue;
        changed[key] = numeric.has(key) ? (form[key] === '' ? null : Number(form[key])) : form[key].trim();
      }
      const saved = await updateRenaveVehicleApi(authToken, vehicle.id, { ...changed, ...(reason.trim() ? { reason: reason.trim() } : {}) });
      onDone(`Cadastro de ${saved.plate} atualizado.`);
    });

  const text = (key: keyof typeof initial, label: string, clean: (v: string) => string = (v) => v, disabled = false) => (
    <CrudField label={label}>
      <CrudInput value={form[key]} disabled={disabled} onChange={(e) => set(key, clean(e.target.value))} />
    </CrudField>
  );
  const digits = (max: number) => (v: string) => v.replace(/\D/g, '').slice(0, max);

  return (
    <GarageDialog title={`Editar cadastro · ${vehicle.plate}`} confirmLabel="Salvar" busy={busy} error={error} onCancel={onClose} onConfirm={save}>
      {beforeEntry && <p className="text-xs text-amber-200">Trocar chassi, placa ou RENAVAM pede nova declaração de aptidão.</p>}
      {!beforeEntry && <p className="text-xs text-amber-200">Chassi errado depois da entrada se corrige por estorno da entrada.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {text('vinChassi', 'Chassi (VIN)', (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17), !beforeEntry)}
        {text('plate', 'Placa', maskMercosulPlate)}
        {text('renavam', 'RENAVAM', maskRenavam)}
        {text('brand', 'Marca')}
        {text('model', 'Modelo')}
        {text('version', 'Versão')}
        {text('yearFab', 'Ano Fabricação', digits(4))}
        {text('yearModel', 'Ano Modelo', digits(4))}
        {text('color', 'Cor')}
        {text('odometerKm', 'Quilometragem (KM)', digits(7))}
        <CrudField label="UF de Emplacamento">
          <CrudSelect value={form.uf} onChange={(e) => set('uf', e.target.value)}>
            {UF_LIST.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </CrudSelect>
        </CrudField>
        {text('crvNumber', 'Nº do CRV')}
        <CrudField
          label="Cód. Segurança CRV"
          hint={vehicle.crvSecurityCodeInformed ? 'Já informado. Preencha só para trocar.' : 'Só escrita.'}
        >
          <CrudInput value={form.crvSecurityCode} onChange={(e) => set('crvSecurityCode', e.target.value)} />
        </CrudField>
      </div>
      <CrudField label="Motivo" required={reasonRequired || identityChanged} hint="Sem nome, CPF nem CNPJ.">
        <CrudInput value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </CrudField>
    </GarageDialog>
  );
}

function PrepCostDialog({
  authToken,
  vehicle,
  onClose,
  onDone,
}: {
  authToken: string;
  vehicle: RenaveStockVehicleApi;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [reais, setReais] = useState(() => centsToReaisText(vehicle.prepCostCents));
  const [reason, setReason] = useState('');
  const { busy, error, setError, submit } = useSubmit();
  const sold = vehicle.saleValueCents !== null;

  const save = () => {
    const parsed = parseBrlToCents(reais);
    if ('error' in parsed) return setError(parsed.error);
    if (parsed.cents === null) return setError('Informe o custo de preparação (pode ser zero).');
    const prepCostCents = parsed.cents;
    void submit(async () => {
      const res = await updateRenavePrepCostApi(authToken, vehicle.id, { prepCostCents, reason: reason.trim() });
      onDone([`Preparação de ${vehicle.plate} atualizada.`, ...(res.avisos ?? [])].join(' '));
    });
  };

  return (
    <GarageDialog title={`Editar preparação · ${vehicle.plate}`} confirmLabel="Salvar" busy={busy} error={error} onCancel={onClose} onConfirm={save}>
      {sold && <p className="text-xs text-amber-200">Muda a margem da venda já registrada.</p>}
      <CrudField label="Preparação / Recondicionamento (R$)" required>
        <CrudInput mono inputMode="decimal" value={reais} onChange={(e) => setReais(maskBrlInput(e.target.value))} />
      </CrudField>
      <CrudField label="Motivo" required hint="De 10 a 500 caracteres, sem nome, CPF nem CNPJ.">
        <CrudInput value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
      </CrudField>
    </GarageDialog>
  );
}

const YES_NO = (
  <>
    <option value="">Escolha…</option>
    <option value="nao">Não</option>
    <option value="sim">Sim</option>
  </>
);

function RegularizeDialog({
  authToken,
  vehicle,
  onClose,
  onDone,
}: {
  authToken: string;
  vehicle: RenaveStockVehicleApi;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [source, setSource] = useState('');
  const [proofDate, setProofDate] = useState('');
  const [proof, setProof] = useState('');
  const [debts, setDebts] = useState('');
  const [gravame, setGravame] = useState('');
  const { busy, error, setError, submit } = useSubmit();

  const save = () => {
    if (!source || !proofDate || !debts || !gravame) return setError('Preencha origem, data, débitos e gravame.');
    void submit(async () => {
      const saved = await regularizeRenaveLinkedStockApi(authToken, vehicle.id, {
        source,
        proofDate,
        proofDescription: proof.trim(),
        hasOpenDebts: debts === 'sim',
        hasActiveGravame: gravame === 'sim',
      });
      onDone(saved.aviso ?? `Veículo ${vehicle.plate} voltou ao estoque com a situação declarada.`);
    });
  };

  return (
    <GarageDialog title={`Regularizar vínculo · ${vehicle.plate}`} confirmLabel="Regularizar" busy={busy} error={error} onCancel={onClose} onConfirm={save}>
      <CrudField label="Origem da informação" required>
        <CrudSelect value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Escolha…</option>
          <option value="Documento apresentado">Documento apresentado</option>
          <option value="Vistoria da loja">Vistoria da loja</option>
          <option value="Declaração do operador">Declaração do operador</option>
          <option value="Outra">Outra</option>
        </CrudSelect>
      </CrudField>
      <CrudField label="Data do comprovante" required>
        <CrudInput type="date" value={proofDate} onChange={(e) => setProofDate(e.target.value)} />
      </CrudField>
      <CrudField label="Descrição do comprovante" required hint="De 10 a 500 caracteres, sem nome, CPF nem CNPJ.">
        <CrudInput value={proof} maxLength={500} onChange={(e) => setProof(e.target.value)} />
      </CrudField>
      <CrudField label="Há débitos em aberto?" required>
        <CrudSelect value={debts} onChange={(e) => setDebts(e.target.value)}>
          {YES_NO}
        </CrudSelect>
      </CrudField>
      <CrudField label="Há gravame ativo?" required>
        <CrudSelect value={gravame} onChange={(e) => setGravame(e.target.value)}>
          {YES_NO}
        </CrudSelect>
      </CrudField>
    </GarageDialog>
  );
}

type OpenDialog = 'edit' | 'prep' | 'regularize' | RenaveUndoAction | null;

/** Botões de correção da ficha, conforme o estado do veículo e o papel. */
export function VehicleCorrections({
  authToken,
  userRole,
  vehicle,
  onDone,
}: {
  authToken: string;
  userRole?: string;
  vehicle: RenaveStockVehicleApi;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState<OpenDialog>(null);
  const state = vehicle.stockState;
  const beforeEntry = BEFORE_ENTRY.includes(state);
  const canEdit = beforeEntry || canGarage(userRole, 'editarAposEntrada');
  const undo: RenaveUndoAction | null =
    state === 'EM_ESTOQUE' && canGarage(userRole, 'estornarEntrada')
      ? 'cancel-entry'
      : state === 'VENDIDO_AGUARDANDO_CRV' && canGarage(userRole, 'cancelarVenda')
        ? 'cancel-sale'
        : state === 'BAIXADO_CRV_EMITIDO' && canGarage(userRole, 'desfazerConfirmacao')
          ? 'undo-crv'
          : null;
  const props = {
    authToken,
    vehicle,
    onClose: () => setOpen(null),
    onDone: (message: string) => {
      setOpen(null);
      onDone(message);
    },
  };

  return (
    <div className="sm:col-span-2 flex flex-wrap gap-2 pt-3 border-t border-[var(--border-subtle)]">
      {canEdit ? (
        <button type="button" className={BTN_NEUTRAL} onClick={() => setOpen('edit')}>
          Editar cadastro
        </button>
      ) : (
        <p className="text-xs text-amber-200">Depois da entrada, o cadastro é alterado pelo gerente ou pelo dono.</p>
      )}
      {AFTER_ENTRY.includes(state) && canGarage(userRole, 'editarPreparacao') && (
        <button type="button" className={BTN_NEUTRAL} onClick={() => setOpen('prep')}>
          Editar preparação
        </button>
      )}
      {state === 'ESTOQUE_VINCULADO' && canGarage(userRole, 'regularizarVinculado') && (
        <button type="button" className={BTN_NEUTRAL} onClick={() => setOpen('regularize')}>
          Regularizar vínculo
        </button>
      )}
      {undo && (
        <button type="button" className={BTN_DANGER} onClick={() => setOpen(undo)}>
          {UNDO_TEXT[undo].button}
        </button>
      )}
      {open === 'edit' && <EditVehicleDialog {...props} reasonRequired={!beforeEntry || canGarage(userRole, 'editarAposEntrada')} />}
      {open === 'prep' && <PrepCostDialog {...props} />}
      {open === 'regularize' && <RegularizeDialog {...props} />}
      {(open === 'cancel-entry' || open === 'cancel-sale' || open === 'undo-crv') && <UndoDialog {...props} action={open} />}
    </div>
  );
}
