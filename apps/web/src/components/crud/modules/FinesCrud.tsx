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
// B7: dinheiro so pelas funcoes do dominio (centavos inteiros); a tela nao multiplica por 2 nem por 0,6
import { nicExposureCents, sneAmountToPayCents } from '../../../../../../packages/shared-domain/src/fine-rules.ts';

const ORGANS = ['PRF', 'DER-SP', 'DNIT', 'CET-SP', 'ARTESP', 'DETRAN-MS', 'DETRAN-MG', 'DETRAN-PR'];

const FLOW_STATUSES: FineFlowStatus[] = [
  'Aguardando Condutor',
  'Link Enviado',
  'Indicação Confirmada',
  'Em Contestação',
];

type TriState = 'sim' | 'nao' | 'nao_sei';
type DeadlineMode = 'none' | 'informado' | 'notificacao';
type SneDeadlineMode = 'none' | 'informado';

/** Reais (float do formulario) -> centavos inteiros; o calculo em si e do dominio. */
const toCents = (reais: number): number => Math.round(reais * 100);
const sneToPayReais = (reais: number): number => sneAmountToPayCents(toCents(reais)) / 100;

interface FineDraft {
  id: string;
  aitNumber: string;
  plate: string;
  organ: string;
  ctbCode: string;
  /** datetime-local no fuso de Sao Paulo (AAAA-MM-DDTHH:mm). */
  dateTime: string;
  infractionShort: string;
  description: string;
  location: string;
  originalValue: string;
  /** "Sim / Nao / Nao sei": sem dado nao e "sim". */
  sneEligible: TriState;
  /** Origem do prazo de indicacao: sem prazo, prazo informado (da NA) ou calculado da data de notificacao. */
  deadlineMode: DeadlineMode;
  nicDeadline: string;
  notificationDate: string;
  /** M6: prazo SNE com origem (so "informado" ou sem prazo); o servidor nao calcula prazo SNE. */
  sneDeadlineMode: SneDeadlineMode;
  sneDeadline: string;
  admiteIndicacao: TriState;
  indicatedDriver: string;
  status: FineFlowStatus;
  createdAt: string;
}

/** Linha da lista: dado real do servidor; prazo ausente nunca vira numero. */
interface FineRow extends Omit<FineRecord, 'nicDaysLeft' | 'sneEligible'> {
  nicDaysLeft: number | null;
  sneEligible: boolean | null;
  deadlineState: NonNullable<InfractionItem['nominationDeadline']>['state'];
  deadlineLabel: string;
  deadlineSource: NonNullable<InfractionItem['nominationDeadline']>['source'];
  admiteIndicacao: boolean | null;
  notificationDate: string;
  infractionDateIso: string;
  sneDeadline: string;
}

const SP_TZ = 'America/Sao_Paulo';

function civilDayOf(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SP_TZ }).format(new Date(iso));
}

/** Dias civis (Sao Paulo) de hoje ate o dia informado; null sem data valida (nunca um numero padrao). */
function daysLeftFromToday(day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const today = civilDayOf(new Date().toISOString());
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/**
 * Horas ate o fim do dia civil informado (23:59:59.999 em Sao Paulo, UTC-3 fixo), contadas de agora.
 * Mesmo criterio de deadlineStatus (shared-domain): vencido = negativo; urgente = ate 72 h. null sem data valida.
 */
function hoursUntilEndOfDaySP(day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const end = Date.parse(`${day}T23:59:59.999-03:00`);
  return Number.isFinite(end) ? (end - Date.now()) / 3_600_000 : null;
}

/** ISO -> valor de <input type="datetime-local"> no horario de Sao Paulo. */
function isoToLocalInput(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SP_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** datetime-local (horario de Sao Paulo, UTC-3 fixo) -> ISO 8601 com offset. */
function localInputToIso(value: string): string | undefined {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}:00-03:00` : undefined;
}

function triToBool(v: TriState): boolean | null {
  return v === 'sim' ? true : v === 'nao' ? false : null;
}

function boolToTri(v: boolean | null | undefined): TriState {
  return v === true ? 'sim' : v === false ? 'nao' : 'nao_sei';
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
    case 'Cancelada':
      return 'neutral';
    default:
      return 'warning';
  }
}

/** Rascunho vazio: nenhum valor pre-preenchido (prazo, valor, enquadramento, data e elegibilidade ficam sem dado). */
function createEmptyFineDraft(): FineDraft {
  return {
    id: '',
    aitNumber: '',
    plate: '',
    organ: '',
    ctbCode: '',
    dateTime: '',
    infractionShort: '',
    description: '',
    location: '',
    originalValue: '',
    sneEligible: 'nao_sei',
    deadlineMode: 'none',
    nicDeadline: '',
    notificationDate: '',
    sneDeadlineMode: 'none',
    sneDeadline: '',
    admiteIndicacao: 'nao_sei',
    indicatedDriver: '',
    status: 'Aguardando Condutor',
    createdAt: 'Pendente de gravação',
  };
}

function toDraft(record: FineRow): FineDraft {
  return {
    id: record.id,
    aitNumber: record.aitNumber,
    plate: record.plate,
    organ: record.organ,
    ctbCode: record.ctbCode,
    dateTime: record.infractionDateIso ? isoToLocalInput(record.infractionDateIso) : '',
    infractionShort: record.infractionShort,
    description: record.description,
    location: record.location,
    originalValue: record.originalValue.toFixed(2),
    sneEligible: boolToTri(record.sneEligible),
    // B8: prazo vindo da notificacao abre no modo "notificacao" (mexer na data recalcula o prazo); prazo existente de outra
    // origem = informado (a origem LEGADO so muda se o gestor mexer no campo)
    deadlineMode:
      record.deadlineSource === 'NOTIFICACAO' && record.notificationDate
        ? 'notificacao'
        : record.nicDeadline
          ? 'informado'
          : record.notificationDate
            ? 'notificacao'
            : 'none',
    nicDeadline: record.deadlineSource === 'NOTIFICACAO' ? '' : record.nicDeadline,
    notificationDate: record.notificationDate,
    sneDeadlineMode: record.sneDeadline ? 'informado' : 'none',
    sneDeadline: record.sneDeadline,
    admiteIndicacao: boolToTri(record.admiteIndicacao),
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
    infractionDateIso?: string;
    notificationDate?: string | null;
    driverIdDeadlineIso?: string | null;
    sneDeadlineIso?: string | null;
    sneEligible?: boolean | null;
    admiteIndicacao?: boolean | null;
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
      infractionDateIso?: string;
      notificationDate?: string | null;
      driverIdDeadlineIso?: string | null;
      sneDeadlineIso?: string | null;
      sneEligible?: boolean | null;
      admiteIndicacao?: boolean | null;
      driverId?: string | null;
      status?: string;
    },
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** B3: cancelar auto (multa com indicacao ou economia registrada nao e excluida). Motivo obrigatorio. */
  onCancel?: (id: string, reason: string) => Promise<void>;
}

function mapUiStatusToFineFlow(status: InfractionItem['status']): FineFlowStatus {
  if (status === 'driver_confirmed') return 'Indicação Confirmada';
  if (status === 'link_sent') return 'Link Enviado';
  if (status === 'contested') return 'Em Contestação';
  if (status === 'cancelled') return 'Cancelada';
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
  onCancel,
}: FinesCrudProps) {
  const records: FineRow[] = useMemo(() => {
    return infractions.map((inf) => {
      const dl = inf.nominationDeadline;
      // dado real do servidor; sem prazo de fonte nao ha dia nem contagem
      const deadlineDay = dl?.at && dl.source ? civilDayOf(dl.at) : '';
      const sourceKnown = dl?.state === 'URGENTE' || dl?.state === 'NO_PRAZO' || dl?.state === 'VENCIDO';
      return {
        id: inf.id,
        aitNumber: inf.aitNumber,
        plate: inf.plate,
        organ: inf.organ.split('·')[0].trim(),
        ctbCode: inf.ctbArticle,
        dateTime: inf.dateTime,
        infractionShort: inf.description.slice(0, 44),
        description: inf.description,
        location: inf.location,
        originalValue: inf.originalValue,
        sneEligible: inf.sneEligible ?? null,
        nicDeadline: deadlineDay,
        nicDaysLeft: sourceKnown && deadlineDay ? daysLeftFromToday(deadlineDay) : null,
        deadlineState: dl?.state ?? 'DESCONHECIDO',
        deadlineLabel: dl?.label ?? 'prazo desconhecido',
        deadlineSource: dl?.source ?? null,
        admiteIndicacao: inf.admiteIndicacao ?? null,
        notificationDate: inf.notificationDate ?? '',
        infractionDateIso: inf.infractionDateIso ?? '',
        sneDeadline: inf.sneDeadline?.at && inf.sneDeadline.source ? civilDayOf(inf.sneDeadline.at) : '',
        indicatedDriver: inf.semCondutor ? '' : inf.driverName,
        status: mapUiStatusToFineFlow(inf.status),
        createdAt: inf.dateTime,
      };
    });
  }, [infractions]);

  const [activeTab, setActiveTab] = useState<CrudTabId>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FineDraft>(() =>
    createEmptyFineDraft(),
  );
  /** Foto do formulario ao abrir a edicao: so o que o gestor MUDOU vai no PUT (editar nao regride status nem apaga condutor). */
  const [initialDraft, setInitialDraft] = useState<FineDraft | null>(null);
  const [cancelReason, setCancelReason] = useState('');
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

  const sneKnownEligible = draft.sneEligible === 'sim';
  const sneFinalValue = sneKnownEligible ? sneToPayReais(parsedBaseValue) : parsedBaseValue;
  const sneSavingsValue = sneKnownEligible ? parsedBaseValue - sneToPayReais(parsedBaseValue) : 0;
  const draftNicDaysLeft =
    draft.deadlineMode === 'informado' && draft.nicDeadline ? daysLeftFromToday(draft.nicDeadline) : null;
  const draftHoursLeft =
    draft.deadlineMode === 'informado' && draft.nicDeadline ? hoursUntilEndOfDaySP(draft.nicDeadline) : null;

  const openRows = records.filter((r) => r.status !== 'Indicação Confirmada' && r.status !== 'Cancelada');
  // urgente = prazo de fonte a 72 h ou menos; vencido, desconhecido e a confirmar sao contados a parte
  const urgentCount = openRows.filter((r) => r.deadlineState === 'URGENTE').length;
  const expiredCount = openRows.filter((r) => r.deadlineState === 'VENCIDO').length;
  const unknownCount = openRows.filter(
    (r) => r.deadlineState === 'DESCONHECIDO' || r.deadlineState === 'A_CONFIRMAR',
  ).length;
  const totalBaseAmount = records.reduce((acc, r) => acc + r.originalValue, 0);
  const subtitleSummary = `${records.length} AITs · ${urgentCount} prazos NIC ≤72h · ${expiredCount} vencidos · ${unknownCount} sem prazo confirmado · ${formatBRL(
    totalBaseAmount
  )} em gestão`;

  const handleCreateNew = () => {
    setEditingId(null);
    setDraft(createEmptyFineDraft());
    setInitialDraft(null);
    setCancelReason('');
    setErrors({});
    setActiveTab('form');
  };

  const handleEditRow = (row: FineRow) => {
    const d = toDraft(row);
    setEditingId(row.id);
    setDraft(d);
    setInitialDraft(d);
    setCancelReason('');
    setErrors({});
    setActiveTab('form');
  };

  const handleCancelFine = async () => {
    if (!editingId || !onCancel) return;
    const reason = cancelReason.trim();
    if (reason.length < 3) {
      setErrors((e) => ({ ...e, cancelReason: 'Informe o motivo do cancelamento (mínimo 3 caracteres).' }));
      return;
    }
    try {
      await onCancel(editingId, reason);
      showToast('regular', `Auto ${draft.aitNumber} cancelado. Continua no histórico, fora do risco e da fila.`);
      setCancelReason('');
      setEditingId(null);
      setInitialDraft(null);
      setActiveTab('list');
    } catch (err) {
      showToast('critical', err instanceof Error ? err.message : 'Erro ao cancelar o auto.');
    }
  };

  const handleDeleteRow = async (row: FineRow) => {
    try {
      await onDelete(row.id);
      if (editingId === row.id) {
        setEditingId(null);
        setDraft(createEmptyFineDraft());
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
    if (draft.deadlineMode === 'informado' && !draft.nicDeadline) {
      nextErrors.nicDeadline = 'Informe o prazo da NA ou escolha outra origem do prazo.';
    }
    if (draft.sneDeadlineMode === 'informado' && !draft.sneDeadline) {
      nextErrors.sneDeadline = 'Informe o prazo SNE ou escolha "sem prazo".';
    }
    if (draft.deadlineMode === 'notificacao' && !draft.notificationDate) {
      nextErrors.notificationDate = 'Informe a data da notificação ou escolha outra origem do prazo.';
    }
    if (!draft.organ) {
      nextErrors.organ = 'Selecione o órgão autuador.';
    }
    if (!localInputToIso(draft.dateTime)) {
      nextErrors.dateTime = 'Informe a data e a hora da infração.';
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
      'Auto de infração (descrição não informada).';
    // Origem do prazo (D-44 c): "informado" = data da NA; "notificacao" = o servidor calcula do dia da notificacao;
    // "none" = prazo desconhecido. Nunca um prazo padrao.
    const deadlineFields = {
      notificationDate: draft.deadlineMode === 'none' ? null : draft.notificationDate || null,
      driverIdDeadlineIso: draft.deadlineMode === 'informado' ? draft.nicDeadline : null,
    };
    // M6: prazo SNE com origem "informado". Edicao: so manda se o gestor mexeu (preserva valor e origem); limpar = null explicito.
    const sneValue = draft.sneDeadlineMode === 'informado' ? draft.sneDeadline : null;
    const sneInitial = initialDraft?.sneDeadlineMode === 'informado' ? initialDraft.sneDeadline : null;
    const sneDeadlineField: { sneDeadlineIso?: string | null } = editingId
      ? sneValue === sneInitial
        ? {}
        : { sneDeadlineIso: sneValue }
      : sneValue
        ? { sneDeadlineIso: sneValue }
        : {};
    // Edicao: condutor e status so vao quando o gestor os mudou (a tela mostra tambem a SUGESTAO do servidor, que nao
    // pode ser gravada como indicacao por um simples salvar; e o status nao regride sozinho)
    const driverChanged = !initialDraft || draft.indicatedDriver.trim() !== initialDraft.indicatedDriver.trim();
    const statusChanged = !initialDraft || draft.status !== initialDraft.status;

    try {
      if (editingId) {
        await onUpdate(editingId, {
          plate: draft.plate.toUpperCase(),
          aitNumber: draft.aitNumber.trim().toUpperCase(),
          issuingAgency: draft.organ,
          infractionCode: draft.ctbCode.trim() || undefined,
          description,
          originalAmountCents: amountCents,
          infractionDateIso: localInputToIso(draft.dateTime),
          sneEligible: triToBool(draft.sneEligible),
          admiteIndicacao: triToBool(draft.admiteIndicacao),
          ...deadlineFields,
          ...sneDeadlineField,
          ...(driverChanged ? { driverId: matchedDriver?.id ?? null } : {}),
          ...(statusChanged && draft.status !== 'Cancelada' ? { status: mapFineFlowToDbStatus(draft.status) } : {}),
        });
        showToast('regular', `Auto ${draft.aitNumber.trim().toUpperCase()} atualizado no SaveInCloud.`);
        setActiveTab('list');
        setEditingId(null);
      } else {
        await onCreate({
          plate: draft.plate.toUpperCase(),
          aitNumber: draft.aitNumber.trim().toUpperCase(),
          issuingAgency: draft.organ,
          infractionCode: draft.ctbCode.trim() || undefined,
          description,
          originalAmountCents: amountCents,
          infractionDateIso: localInputToIso(draft.dateTime),
          sneEligible: triToBool(draft.sneEligible),
          admiteIndicacao: triToBool(draft.admiteIndicacao),
          ...deadlineFields,
          ...sneDeadlineField,
          driverId: matchedDriver?.id ?? null,
        });
        if (mode === 'save-and-new') {
          showToast('regular', `Auto ${draft.aitNumber.trim().toUpperCase()} gravado. Pronto para novo AIT.`);
          setDraft(createEmptyFineDraft());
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

  const columns: CrudColumn<FineRow>[] = useMemo(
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
        sortValue: (r) => (r.sneEligible === true ? sneToPayReais(r.originalValue) : r.originalValue),
        exportValue: (r) =>
          r.sneEligible === true
            ? sneToPayReais(r.originalValue).toFixed(2)
            : r.sneEligible === false
            ? 'Não elegível'
            : 'Sem dado',
        render: (r) =>
          r.sneEligible === true ? (
            <span className="font-data font-bold text-[var(--status-regular)]">
              {formatBRL(sneToPayReais(r.originalValue))}
            </span>
          ) : (
            <span className="font-data text-[11px] text-[var(--text-muted)]">
              {r.sneEligible === false ? 'Inelegível' : 'Sem dado'}
            </span>
          ),
      },
      {
        key: 'nicDeadline',
        header: 'Prazo NIC',
        width: 118,
        minWidth: 100,
        sortValue: (r) => r.nicDaysLeft ?? Number.POSITIVE_INFINITY,
        exportValue: (r) =>
          r.nicDaysLeft === null ? r.deadlineLabel : `${formatBrDate(r.nicDeadline)} (${r.nicDaysLeft}d)`,
        render: (r) => {
          const isConfirmed = r.status === 'Indicação Confirmada';
          if (r.deadlineState === 'DESCONHECIDO' || r.deadlineState === 'A_CONFIRMAR') {
            return (
              <div className="min-w-0">
                <p className="font-data text-xs text-[var(--status-warning)] font-bold">{r.deadlineLabel}</p>
                <p className="font-data text-[10px] text-[var(--text-muted)]">
                  {isConfirmed ? 'NIC protegido' : 'informe a origem do prazo'}
                </p>
              </div>
            );
          }
          const toneClass = isConfirmed
            ? 'text-[var(--text-muted)]'
            : r.deadlineState === 'VENCIDO'
            ? 'text-[var(--status-critical)] font-bold'
            : r.deadlineState === 'URGENTE'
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
                  : r.deadlineState === 'VENCIDO'
                  ? `Vencido (${Math.abs(r.nicDaysLeft ?? 0)}d)`
                  : `Restam ${r.nicDaysLeft ?? 0}d`}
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
          : 'ID gerado ao gravar · Cálculo automático de desconto SNE 40% em tempo real'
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

            <CrudField label="Órgão Autuador" htmlFor="fine-organ" required error={errors.organ}>
              <CrudSelect
                id="fine-organ"
                mono
                value={draft.organ}
                onChange={(e) => setDraft((d) => ({ ...d, organ: e.target.value }))}
              >
                <option value="">Selecione o órgão</option>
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

            <CrudField label="Data / Hora da Infração" htmlFor="fine-datetime" required error={errors.dateTime}>
              <CrudInput
                id="fine-datetime"
                mono
                type="datetime-local"
                value={draft.dateTime}
                onChange={(e) => setDraft((d) => ({ ...d, dateTime: e.target.value }))}
                hasError={Boolean(errors.dateTime)}
              />
            </CrudField>
          </CrudFormSection>

          {/* Seção 2: Valores & SNE 40% */}
          <CrudFormSection
            title="Valores & SNE 40%"
            icon={<BadgeDollarSign className="w-3.5 h-3.5" />}
            rightBadge={
              <StatusPill
                tone={sneKnownEligible ? 'regular' : 'neutral'}
                label={sneKnownEligible ? 'SNE 40% Ativo' : draft.sneEligible === 'nao' ? 'Sem SNE' : 'SNE sem dado'}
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
                placeholder="Valor da NA"
                hasError={Boolean(errors.originalValue)}
              />
            </CrudField>

            <CrudField
              label="Elegível ao SNE (40%)?"
              htmlFor="fine-sne"
              span={2}
              hint="Art. 284 §1º CTB: depende de adesão ao SNE antes da NA e de pagamento no prazo. Sem informação, fica como 'Não sei' e o desconto não é creditado."
            >
              <CrudSelect
                id="fine-sne"
                value={draft.sneEligible}
                onChange={(e) => setDraft((d) => ({ ...d, sneEligible: e.target.value as TriState }))}
              >
                <option value="nao_sei">Não sei</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </CrudSelect>
            </CrudField>

            <CrudField
              label="Prazo do desconto SNE"
              htmlFor="fine-sne-mode"
              hint="Informe o vencimento com desconto da NA. Sem prazo informado, o desconto não é creditado."
            >
              <CrudSelect
                id="fine-sne-mode"
                value={draft.sneDeadlineMode}
                onChange={(e) => setDraft((d) => ({ ...d, sneDeadlineMode: e.target.value as SneDeadlineMode }))}
              >
                <option value="none">Sem prazo (desconhecido)</option>
                <option value="informado">Prazo informado na NA</option>
              </CrudSelect>
            </CrudField>

            {draft.sneDeadlineMode === 'informado' && (
              <CrudField
                label="Vencimento SNE (data da NA)"
                htmlFor="fine-sne-deadline"
                required
                error={errors.sneDeadline}
              >
                <CrudInput
                  id="fine-sne-deadline"
                  type="date"
                  mono
                  value={draft.sneDeadline}
                  onChange={(e) => setDraft((d) => ({ ...d, sneDeadline: e.target.value }))}
                  hasError={Boolean(errors.sneDeadline)}
                />
              </CrudField>
            )}

            {/* Real-time SNE 40% calculation readout */}
            <div className="sm:col-span-2 grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]">
              <div>
                <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  Valor com SNE 40%
                </p>
                <p
                  className={`mt-1 font-data text-lg font-bold ${
                    sneKnownEligible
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
                  {sneKnownEligible ? `- ${formatBRL(sneSavingsValue)}` : 'Sem dado'}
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
                  draftNicDaysLeft === null || draftHoursLeft === null
                    ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]'
                    : draftHoursLeft < 0
                    ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)]'
                    : draftHoursLeft <= 72
                    ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]'
                    : 'bg-[var(--status-regular-bg)] text-[var(--status-regular)] border-[var(--status-regular-border)]'
                }`}
              >
                {draftNicDaysLeft === null || draftHoursLeft === null
                  ? draft.deadlineMode === 'notificacao'
                    ? 'Prazo calculado ao gravar'
                    : 'Prazo desconhecido'
                  : draftHoursLeft < 0
                  ? 'Vencido'
                  : draftHoursLeft <= 72
                  ? `Urgente (≤72 h)`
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
              label="Cabe indicação de condutor (NIC)?"
              htmlFor="fine-admite"
              hint="Vem da notificação. Infração do proprietário (ex.: art. 230 V) não admite indicação. Sem informação, a multa fica fora do risco NIC, com aviso."
            >
              <CrudSelect
                id="fine-admite"
                value={draft.admiteIndicacao}
                onChange={(e) => setDraft((d) => ({ ...d, admiteIndicacao: e.target.value as TriState }))}
              >
                <option value="nao_sei">Não sei</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </CrudSelect>
            </CrudField>

            <CrudField
              label="Origem do prazo de indicação"
              htmlFor="fine-deadline-mode"
              hint="Nenhum prazo é assumido: sem origem, o prazo fica 'desconhecido' e o link do condutor não é enviado."
            >
              <CrudSelect
                id="fine-deadline-mode"
                value={draft.deadlineMode}
                onChange={(e) => setDraft((d) => ({ ...d, deadlineMode: e.target.value as DeadlineMode }))}
              >
                <option value="none">Sem prazo (desconhecido)</option>
                <option value="informado">Prazo informado na NA</option>
                <option value="notificacao">Calcular da data de notificação</option>
              </CrudSelect>
            </CrudField>

            {draft.deadlineMode !== 'none' && (
              <CrudField
                label="Data da notificação"
                htmlFor="fine-notification"
                required={draft.deadlineMode === 'notificacao'}
                error={errors.notificationDate}
                hint={draft.deadlineMode === 'notificacao' ? 'O servidor calcula o prazo legal a partir desta data.' : undefined}
              >
                <CrudInput
                  id="fine-notification"
                  type="date"
                  mono
                  value={draft.notificationDate}
                  onChange={(e) => setDraft((d) => ({ ...d, notificationDate: e.target.value }))}
                  hasError={Boolean(errors.notificationDate)}
                />
              </CrudField>
            )}

            {draft.deadlineMode === 'informado' && (
              <CrudField
                label="Prazo limite NIC (data da NA)"
                htmlFor="fine-nic"
                required
                error={errors.nicDeadline}
              >
                <CrudInput
                  id="fine-nic"
                  type="date"
                  mono
                  value={draft.nicDeadline}
                  onChange={(e) => setDraft((d) => ({ ...d, nicDeadline: e.target.value }))}
                  hasError={Boolean(errors.nicDeadline)}
                />
              </CrudField>
            )}

            <CrudField label="Status Fluxo Zero-App" htmlFor="fine-status" required>
              <CrudSelect
                id="fine-status"
                disabled={draft.status === 'Cancelada'}
                value={draft.status}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    status: e.target.value as FineFlowStatus,
                  }))
                }
              >
                {draft.status === 'Cancelada' && <option value="Cancelada">Cancelada</option>}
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
                {draft.admiteIndicacao === 'sim' ? (
                  <>
                    Sem indicação até o prazo legal, o CNPJ sofre multa NIC de 2× a multa originária
                    (Art. 257 §8º CTB), estimada em{' '}
                    <strong className="font-data text-[var(--text-primary)]">
                      {formatBRL(nicExposureCents(toCents(parsedBaseValue)) / 100)}
                    </strong>
                    , além da multa originária.
                  </>
                ) : draft.admiteIndicacao === 'nao' ? (
                  'Esta multa não admite indicação de condutor: não há risco de NIC.'
                ) : (
                  'Sem a informação de cabimento, esta multa fica fora do risco de NIC (contada como "sem dado").'
                )}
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

          {/* B3: cancelar auto (so na edicao; multa com trilha nao e excluida) */}
          {editingId && onCancel && draft.status !== 'Cancelada' && (
            <CrudFormSection
              title="Cancelar auto"
              icon={<ShieldAlert className="w-3.5 h-3.5" />}
              fullWidth
            >
              <CrudField
                label="Motivo do cancelamento"
                htmlFor="fine-cancel-reason"
                span={2}
                error={errors.cancelReason}
                hint="O auto sai do risco e da fila, mas continua no histórico com este motivo e fica registrado na auditoria."
              >
                <CrudInput
                  id="fine-cancel-reason"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ex.: auto cancelado pelo órgão autuador (protocolo ...)"
                  hasError={Boolean(errors.cancelReason)}
                />
              </CrudField>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={() => void handleCancelFine()}
                  className="h-9 px-4 rounded-lg border border-[var(--status-critical-border)] text-[var(--status-critical)] text-xs font-bold cursor-pointer hover:bg-[var(--status-critical-bg)] transition-colors"
                >
                  Cancelar auto
                </button>
              </div>
            </CrudFormSection>
          )}
        </>
      }
    />
  );
}
