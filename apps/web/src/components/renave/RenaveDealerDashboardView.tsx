import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CarFront,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Plus,
  RefreshCw,
  Search,
  Sliders,
} from 'lucide-react';
import {
  confirmRenaveNewCrvApi,
  fetchRenaveDealerPanelApi,
  fetchRenaveDealerPanelSettingsApi,
  fetchRenaveDealerPanelVehiclesApi,
  saveRenaveDealerPanelSettingsApi,
  type PanelBlockBase,
  type PanelMilestone,
  type RenaveDealerPanelApi,
  type RenaveDealerPanelVehicleApi,
  type RenaveDealerPanelVehiclesPageApi,
} from '../../lib/apiClient';
import { MonthlySalesChart } from './MonthlySalesChart';
import { OrganDonutChart, type OrganSlice } from '../dashboard/DashboardVisuals';
import { Button, MercosulPlate } from '../ui/Primitives';

export type GarageNavigateTarget =
  | 'dealer-stock'
  | 'dealer-entry'
  | 'dealer-sale'
  | 'dealer-people'
  | 'dealer-renave-book'
  | 'dealer-nfe-fiscal'
  | 'renave-dealer-ops'
  | 'certificates-serpro'
  | 'company-settings'
  | 'demobilization';

interface RenaveDealerDashboardViewProps {
  authToken: string;
  companyName: string;
  onNavigate: (target: GarageNavigateTarget) => void;
  userRole?: string;
  activeNiches?: string[];
}

type PeriodKey = '30d' | '90d' | 'ano';

const PERIOD_OPTIONS: Array<{ key: PeriodKey; label: string }> = [
  { key: '30d', label: '30 dias' },
  { key: '90d', label: '90 dias' },
  { key: 'ano', label: 'Ano corrente' },
];

const SP_TZ = 'America/Sao_Paulo';

/** Datas do seletor em America/Sao_Paulo (AAAA-MM-DD); o servidor trata o fim como dia inclusivo. */
export function periodRange(key: PeriodKey, now: Date = new Date()): { from: string; to: string } {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: SP_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  if (key === 'ano') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const days = key === '30d' ? 30 : 90;
  const [y, m, d] = today.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d) - (days - 1) * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to: today };
}

/** Exibe centavos (o servidor manda centavos); sem dado nunca vira R$ 0,00. */
function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtNum(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined) return '—';
  return n.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function fmtDate(iso: string | null | undefined, offsetMs = 0): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: SP_TZ }).format(new Date(t + offsetMs));
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  return new Intl.DateTimeFormat('pt-BR', { timeZone: SP_TZ, dateStyle: 'short', timeStyle: 'short' }).format(new Date(t));
}

function describePeriod(p: PanelBlockBase['periodo'], generatedAt: string): string {
  if (p.tipo === 'PERIODO') return `de ${fmtDate(p.from)} a ${fmtDate(p.to, -1)}`;
  return `posição de ${fmtDateTime(p.em ?? generatedAt)}`;
}

const SOURCE_LABEL: Record<string, string> = {
  INFORMADA: 'informada',
  DERIVADA: 'registrada pelo sistema',
  NOTA_FISCAL: 'da nota fiscal',
};

const STATE_BADGE: Record<string, { label: string; tone: 'regular' | 'warning' | 'critical' | 'neutral' }> = {
  EM_ESTOQUE: { label: 'Disponível', tone: 'regular' },
  ESTOQUE_VINCULADO: { label: 'Pendência documental', tone: 'critical' },
  VENDIDO_AGUARDANDO_CRV: { label: 'Vendido · transferência', tone: 'warning' },
  BAIXADO_CRV_EMITIDO: { label: 'Entregue', tone: 'neutral' },
  EM_AVALIACAO: { label: 'Em avaliação', tone: 'neutral' },
  APTIDAO_CONSULTADA: { label: 'Aptidão declarada', tone: 'regular' },
};

const STATE_FILTERS: Array<[string, string]> = [
  ['', 'Todos'],
  ['EM_ESTOQUE', 'Disponíveis'],
  ['ESTOQUE_VINCULADO', 'Com pendência'],
  ['VENDIDO_AGUARDANDO_CRV', 'Aguardando transferência'],
  ['BAIXADO_CRV_EMITIDO', 'Entregues'],
  ['EM_AVALIACAO', 'Em avaliação'],
];

const TONE_STYLE: Record<'regular' | 'warning' | 'critical' | 'neutral', React.CSSProperties> = {
  regular: { color: 'var(--status-regular)', background: 'var(--status-regular-bg)', borderColor: 'var(--status-regular-border)' },
  warning: { color: 'var(--status-warning)', background: 'var(--status-warning-bg)', borderColor: 'var(--status-warning-border)' },
  critical: { color: 'var(--status-critical)', background: 'var(--status-critical-bg)', borderColor: 'var(--status-critical-border)' },
  neutral: { color: 'var(--text-secondary)', background: 'var(--bg-surface-elevated)', borderColor: 'var(--border-subtle)' },
};

const DONUT_COLORS = ['#047C94', '#10B981', '#D97706', '#68ACBF', '#8B5CF6', '#EC4899', '#64748B', '#0EA5E9'];

const CONFIG_LABEL: Record<string, string> = {
  stockEntryMilestone: 'marco de entrada no estoque',
  agingBandLimitsDays: 'faixas de idade do estoque',
};

type CardStatus = 'loading' | 'error' | 'ready';

interface CardShellProps {
  title: string;
  block?: PanelBlockBase | null;
  generatedAt?: string;
  status: CardStatus;
  error?: string;
  onRetry: () => void;
  children?: React.ReactNode;
  className?: string;
}

/** Cartao com titulo, estados (esqueleto, erro, conteudo) e o "?" com fonte, formula, periodo e registros fora. */
function CardShell({ title, block, generatedAt, status, error, onRetry, children, className }: CardShellProps) {
  const [open, setOpen] = useState(false);
  return (
    <section
      data-card={title}
      className={`min-w-0 overflow-hidden rounded-2xl glass-surface border border-[var(--border-subtle)] p-4 sm:p-5 ${className ?? ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">{title}</h2>
        {block && status === 'ready' && (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Como o número de ${title} é calculado`}
            title="Fonte, fórmula e período"
            onClick={() => setOpen((o) => !o)}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 -m-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        )}
      </div>

      {block && status === 'ready' && open && (
        <dl className="mt-2 space-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3 text-[11px] text-[var(--text-secondary)] break-words">
          <div>
            <dt className="font-bold text-[var(--text-primary)]">Fonte</dt>
            <dd>{block.fonte}</dd>
          </div>
          <div>
            <dt className="font-bold text-[var(--text-primary)]">Fórmula</dt>
            <dd>{block.formula}</dd>
          </div>
          <div>
            <dt className="font-bold text-[var(--text-primary)]">Período</dt>
            <dd>{describePeriod(block.periodo, generatedAt ?? '')}</dd>
          </div>
          <div>
            <dt className="font-bold text-[var(--text-primary)]">Registros fora por falta de dado</dt>
            <dd>{block.semDado}</dd>
          </div>
        </dl>
      )}

      <div className="mt-3">
        {status === 'loading' && (
          <div className="space-y-2 animate-pulse" aria-busy="true" aria-label="Carregando">
            <div className="h-8 w-2/3 rounded bg-[var(--border-subtle)]" />
            <div className="h-3 w-full rounded bg-[var(--border-subtle)]" />
            <div className="h-3 w-4/5 rounded bg-[var(--border-subtle)]" />
          </div>
        )}
        {status === 'error' && (
          <div className="space-y-2" role="alert">
            <p className="text-xs" style={{ color: 'var(--status-critical)' }}>
              {error || 'Não foi possível carregar este indicador.'}
            </p>
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <RefreshCw className="w-3.5 h-3.5" />
              Tentar de novo
            </Button>
          </div>
        )}
        {status === 'ready' && children}
      </div>
    </section>
  );
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-muted)]">
      Sem dados. {children}
    </p>
  );
}

function BigValue({ children, tone }: { children: React.ReactNode; tone?: 'regular' | 'warning' | 'critical' }) {
  return (
    <p
      className="font-data text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text-primary)] leading-tight break-words"
      style={tone ? { color: TONE_STYLE[tone].color } : undefined}
    >
      {children}
    </p>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'regular' | 'warning' | 'critical' }) {
  return (
    <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-2.5 py-2">
      <p
        className="font-data text-base sm:text-lg font-bold tabular-nums text-[var(--text-primary)] whitespace-nowrap"
        style={tone ? { color: TONE_STYLE[tone].color } : undefined}
      >
        {value}
      </p>
      <p className="text-[10px] text-[var(--text-muted)]">{label}</p>
    </div>
  );
}

function SemDadoLine({ n, what }: { n: number; what: string }) {
  if (!n) return null;
  return (
    <p className="mt-2 text-[11px]" style={{ color: 'var(--status-warning)' }}>
      {n} registro(s) ficaram fora por falta de dado: {what}.
    </p>
  );
}

function NeedsConfig({
  missing,
  isAdmin,
  onConfigure,
  extra,
}: {
  missing: string[];
  isAdmin: boolean;
  onConfigure: () => void;
  extra?: string;
}) {
  const known = missing.filter((m) => CONFIG_LABEL[m]);
  const unknown = missing.filter((m) => !CONFIG_LABEL[m]);
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-secondary)]">
      <p className="font-semibold text-[var(--text-primary)]">Este indicador precisa de configuração da loja.</p>
      {known.length > 0 && <p>Falta definir: {known.map((m) => CONFIG_LABEL[m]).join(' e ')}.</p>}
      {unknown.length > 0 && (
        <p>Falta um parâmetro que ainda não pode ser configurado nesta versão do sistema.{extra ? ` ${extra}` : ''}</p>
      )}
      {known.length > 0 &&
        (isAdmin ? (
          <Button variant="primary" size="sm" onClick={onConfigure}>
            <Sliders className="w-3.5 h-3.5" />
            Configurar agora
          </Button>
        ) : (
          <p className="text-[var(--text-muted)]">Peça a um administrador para configurar.</p>
        ))}
    </div>
  );
}

function storeTypeLabel(niches: string[] | undefined): string {
  const list = niches ?? [];
  const used = list.includes('REVENDA_USADOS');
  const dealer = list.includes('CONCESSIONARIA');
  if (used && dealer) return 'Revenda de usados e concessionária';
  if (dealer) return 'Concessionária';
  if (used) return 'Revenda de usados';
  return 'Tipo de loja não informado';
}

interface SettingsFormProps {
  authToken: string;
  panel: RenaveDealerPanelApi | null;
  isAdmin: boolean;
  onSaved: () => void;
  onClose: () => void;
}

function SettingsForm({ authToken, panel, isAdmin, onSaved, onClose }: SettingsFormProps) {
  const [milestone, setMilestone] = useState<PanelMilestone | ''>(panel?.parametros.marcoEntrada ?? '');
  const [limits, setLimits] = useState((panel?.parametros.limitesAgingDias ?? []).join(', '));
  const [idleDays, setIdleDays] = useState(panel?.parametros.capitalParadoLimitDays != null ? String(panel.parametros.capitalParadoLimitDays) : '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    fetchRenaveDealerPanelSettingsApi(authToken)
      .then((s) => {
        if (!alive) return;
        if (s.stockEntryMilestone) setMilestone(s.stockEntryMilestone);
        if (s.agingBandLimitsDays) setLimits(s.agingBandLimitsDays.join(', '));
        if (s.capitalParadoLimitDays != null) setIdleDays(String(s.capitalParadoLimitDays));
      })
      .catch(() => {
        /* a leitura so preenche o formulario; o painel ja traz os valores atuais */
      });
    return () => {
      alive = false;
    };
  }, [authToken]);

  if (!isAdmin) {
    return (
      <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-4 sm:p-5 text-xs text-[var(--text-secondary)]">
        <h2 className="text-sm font-bold text-[var(--text-primary)]">Parâmetros do painel</h2>
        <p className="mt-2">
          Marco de entrada: {milestone === 'ENTRADA_ESTOQUE' ? 'entrada no estoque' : milestone === 'PRONTO_PARA_VENDA' ? 'pronto para venda' : 'não definido'}.
        </p>
        <p>Faixas de idade (dias): {limits || 'não definidas'}.</p>
        <p>Limite de capital parado (dias): {idleDays || 'não definido'}.</p>
        <p className="mt-2 text-[var(--text-muted)]">Somente um administrador altera os parâmetros. Peça a um administrador.</p>
        <Button className="mt-3" variant="secondary" size="sm" onClick={onClose}>
          Fechar
        </Button>
      </section>
    );
  }

  const submit = async () => {
    setErr('');
    const parts = limits
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nums = parts.map(Number);
    if (!milestone) return setErr('Escolha o marco de entrada.');
    if (nums.length < 1 || nums.length > 12) return setErr('Informe de 1 a 12 limites de dias.');
    if (nums.some((n) => !Number.isInteger(n) || n <= 0)) return setErr('Os limites devem ser números inteiros positivos.');
    if (nums.some((n, i) => i > 0 && n <= nums[i - 1])) return setErr('Os limites devem ser crescentes (cada um maior que o anterior).');
    const idle = idleDays.trim() === '' ? null : Number(idleDays);
    if (idle !== null && (!Number.isInteger(idle) || idle < 1 || idle > 3650)) return setErr('O limite de capital parado deve ser um número inteiro de dias entre 1 e 3650.');
    setSaving(true);
    try {
      await saveRenaveDealerPanelSettingsApi(authToken, { stockEntryMilestone: milestone, agingBandLimitsDays: nums, capitalParadoLimitDays: idle });
      onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Não foi possível salvar os parâmetros.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl glass-surface border border-[#68ACBF]/30 p-4 sm:p-5 min-w-0">
      <h2 className="text-sm font-bold text-[var(--text-primary)]">Parâmetros do painel</h2>
      <p className="text-[11px] text-[var(--text-muted)]">
        Definidos pela loja. O sistema não traz faixa nem marco padrão.
      </p>
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="block text-xs text-[var(--text-secondary)]">
          Marco da entrada no estoque
          <select
            value={milestone}
            onChange={(e) => setMilestone(e.target.value as PanelMilestone | '')}
            className="mt-1 w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
          >
            <option value="">Escolha…</option>
            <option value="ENTRADA_ESTOQUE">Data de entrada no estoque</option>
            <option value="PRONTO_PARA_VENDA">Data em que ficou pronto para venda</option>
          </select>
        </label>
        <label className="block text-xs text-[var(--text-secondary)]">
          Faixas de idade (limites em dias, separados por vírgula)
          <input
            type="text"
            inputMode="numeric"
            value={limits}
            onChange={(e) => setLimits(e.target.value)}
            placeholder="limites crescentes"
            className="mt-1 w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
          />
        </label>
        <label className="block text-xs text-[var(--text-secondary)]">
          Limite de capital parado (dias no pátio)
          <input
            type="text"
            inputMode="numeric"
            value={idleDays}
            onChange={(e) => setIdleDays(e.target.value)}
            placeholder="Sem valor padrão: você define"
            className="mt-1 w-full h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
          />
          <span className="mt-1 block text-[11px] text-[var(--text-muted)]">Sem valor padrão: você define</span>
        </label>
      </div>
      {err && (
        <p role="alert" className="mt-2 text-xs" style={{ color: 'var(--status-critical)' }}>
          {err}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={saving} onClick={() => void submit()}>
          {saving ? 'Salvando…' : 'Salvar parâmetros'}
        </Button>
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </section>
  );
}

export function RenaveDealerDashboardView({
  authToken,
  companyName,
  onNavigate,
  userRole,
  activeNiches,
}: RenaveDealerDashboardViewProps) {
  const isAdmin = (userRole ?? '').toUpperCase() === 'ADMIN';
  const [periodKey, setPeriodKey] = useState<PeriodKey>('30d');
  const [panel, setPanel] = useState<RenaveDealerPanelApi | null>(null);
  const [status, setStatus] = useState<CardStatus>('loading');
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [list, setList] = useState<RenaveDealerPanelVehiclesPageApi | null>(null);
  const [listStatus, setListStatus] = useState<CardStatus>('loading');
  const [listError, setListError] = useState('');
  const [page, setPage] = useState(1);
  const [stateFilter, setStateFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const loadPanel = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      setPanel(await fetchRenaveDealerPanelApi(authToken, periodRange(periodKey)));
      setStatus('ready');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar o painel da garagem.');
      setStatus('error');
    }
  }, [authToken, periodKey]);

  const loadList = useCallback(async () => {
    setListStatus('loading');
    setListError('');
    try {
      setList(
        await fetchRenaveDealerPanelVehiclesApi(authToken, {
          page,
          pageSize: 10,
          state: stateFilter || undefined,
          q: search || undefined,
        }),
      );
      setListStatus('ready');
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Falha ao carregar os veículos.');
      setListStatus('error');
    }
  }, [authToken, page, stateFilter, search]);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const quickConfirmCrv = async (id: string) => {
    setBusyId(id);
    setActionError('');
    try {
      await confirmRenaveNewCrvApi(authToken, id);
      await Promise.all([loadPanel(), loadList()]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Falha ao confirmar a transferência.');
    } finally {
      setBusyId(null);
    }
  };

  const reloadAll = () => {
    void loadPanel();
    void loadList();
  };

  const p = panel;
  const gen = p?.geradoEm;
  // Loja sem nenhum veiculo nos indicadores: so os cartoes de dados mostram "sem dados"; nada e preenchido.
  const emptyStore =
    !!p &&
    p.capitalPatio.veiculos === 0 &&
    p.capitalPatio.semDado === 0 &&
    p.composicaoPatio.porMarca === null &&
    p.composicaoPatio.semDado === 0 &&
    p.vendasMargem.unidades === null &&
    p.vendasMargem.semDado === 0 &&
    p.filaAcao.transferenciasEmAberto.total === 0 &&
    p.filaAcao.aptidaoPendente.total === 0 &&
    p.filaAcao.operacoes.total === 0 &&
    p.filaAcao.divergencias.total === 0;

  const missingReadiness = (p?.prontidao.resumo?.items ?? []).filter((i) => i.status !== 'ok');
  const configure = () => setSettingsOpen(true);
  const shell = { status, error, onRetry: () => void loadPanel(), generatedAt: gen };

  const donutSlices: OrganSlice[] = (p?.composicaoPatio.porMarca ?? []).map((b, i) => ({
    organ: b.marca,
    count: b.quantidade,
    exposure: Math.round(b.custoCents / 100),
    color: DONUT_COLORS[i % DONUT_COLORS.length],
  }));

  return (
    <div className="space-y-5 min-w-0">
      {/* Cabecalho: tipo de loja (D-31), selo RENAVE simulado, periodo e acoes */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
              Painel da Garagem
            </h1>
            <button
              type="button"
              onClick={() => onNavigate('dealer-renave-book')}
              title="Protocolos RENAVE operam em modo homologação simulado até ativação de integradora em produção."
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-data text-[10px] font-bold cursor-pointer"
              style={{ color: 'var(--status-warning)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              RENAVE · Homologação (Simulado)
            </button>
          </div>
          <p className="mt-1 font-data text-xs text-[var(--text-muted)] break-words">
            {companyName} · Tipo de loja: {storeTypeLabel(activeNiches)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            Período
            <select
              aria-label="Período dos indicadores"
              value={periodKey}
              onChange={(e) => setPeriodKey(e.target.value as PeriodKey)}
              className="h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 text-xs text-[var(--text-primary)]"
            >
              {PERIOD_OPTIONS.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" size="sm" onClick={reloadAll} disabled={status === 'loading'}>
            <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${status === 'loading' ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSettingsOpen((o) => !o)}>
            <Sliders className="w-3.5 h-3.5 text-[#68ACBF]" />
            Parâmetros
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('dealer-entry')}>
            <Plus className="w-3.5 h-3.5 text-[#68ACBF]" />
            Entrada de veículo
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigate('dealer-sale')}>
            Registrar venda
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {settingsOpen && (
        <SettingsForm
          authToken={authToken}
          panel={p}
          isAdmin={isAdmin}
          onSaved={() => void loadPanel()}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* 1. Regularidade de hoje */}
        <CardShell title="Regularidade de hoje" block={p?.prontidao} {...shell}>
          {p &&
            (emptyStore && missingReadiness.length === 0 ? (
              <EmptyNote>Nenhum veículo cadastrado: nada a verificar. Registre a entrada de um veículo.</EmptyNote>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Stat
                    label="Divergências de conciliação"
                    value={fmtNum(p.filaAcao.divergencias.total)}
                    tone={p.filaAcao.divergencias.total > 0 ? 'critical' : undefined}
                  />
                  <Stat
                    label="Itens de prontidão faltando"
                    value={fmtNum(missingReadiness.length)}
                    tone={missingReadiness.length > 0 ? 'warning' : undefined}
                  />
                </div>
                {missingReadiness.length > 0 ? (
                  <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {missingReadiness.slice(0, 6).map((i) => (
                      <li key={i.id} className="break-words">
                        {i.label}: {i.reason}
                      </li>
                    ))}
                  </ul>
                ) : (
                  p.filaAcao.divergencias.total === 0 &&
                  !emptyStore && (
                    <p className="mt-2 text-[11px]" style={{ color: 'var(--status-regular)' }}>
                      Nada pendente nos veículos.
                    </p>
                  )
                )}
              </>
            ))}
        </CardShell>

        {/* 2. Fila de acao */}
        <CardShell title="Fila de ação" block={p?.filaAcao} {...shell}>
          {p &&
            (emptyStore ? (
              <EmptyNote>Registre a entrada de veículos para que pendências apareçam aqui.</EmptyNote>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Operações RENAVE pendentes" value={fmtNum(p.filaAcao.operacoes.total)} tone={p.filaAcao.operacoes.total > 0 ? 'warning' : undefined} />
                  <Stat label="Divergências" value={fmtNum(p.filaAcao.divergencias.total)} tone={p.filaAcao.divergencias.total > 0 ? 'critical' : undefined} />
                  <Stat label="Aptidão pendente" value={fmtNum(p.filaAcao.aptidaoPendente.total)} tone={p.filaAcao.aptidaoPendente.total > 0 ? 'warning' : undefined} />
                  <Stat label="Transferências em aberto" value={fmtNum(p.filaAcao.transferenciasEmAberto.total)} tone={p.filaAcao.transferenciasEmAberto.total > 0 ? 'warning' : undefined} />
                </div>
                {p.filaAcao.divergencias.itens.length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {p.filaAcao.divergencias.itens.slice(0, 5).map((d) => (
                      <li key={`${d.stockVehicleId}-${d.codigo}`} className="break-words">
                        <span className="font-data font-bold text-[var(--text-primary)]">{d.placa}</span> · {d.mensagem}
                      </li>
                    ))}
                  </ul>
                )}
                {p.filaAcao.operacoes.total > 0 && (
                  <p className="mt-2 text-[10px] font-data text-[var(--text-muted)]">RENAVE · Homologação (Simulado)</p>
                )}
                {p.filaAcao.operacoes.total +
                  p.filaAcao.divergencias.total +
                  p.filaAcao.aptidaoPendente.total +
                  p.filaAcao.transferenciasEmAberto.total ===
                  0 && (
                  <p className="mt-2 text-[11px]" style={{ color: 'var(--status-regular)' }}>
                    Nada na fila de ação.
                  </p>
                )}
              </>
            ))}
        </CardShell>

        {/* 3. Capital no patio */}
        <CardShell title="Capital no pátio" block={p?.capitalPatio} {...shell}>
          {p &&
            (p.capitalPatio.totalCents === null ? (
              <>
                <EmptyNote>Registre a entrada de veículos com valor de compra e custo de preparação.</EmptyNote>
                <SemDadoLine n={p.capitalPatio.semDado} what="veículo sem valor de compra ou preparação" />
              </>
            ) : (
              <>
                <BigValue>{fmtBrl(p.capitalPatio.totalCents)}</BigValue>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Stat label="Livre para venda" value={fmtBrl(p.capitalPatio.livreCents)} />
                  <Stat label="Retido (pendência documental)" value={fmtBrl(p.capitalPatio.retidoCents)} tone={(p.capitalPatio.retidoCents ?? 0) > 0 ? 'critical' : undefined} />
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">{fmtNum(p.capitalPatio.veiculos)} veículo(s) contados</p>
                <SemDadoLine n={p.capitalPatio.semDado} what="veículo sem valor de compra ou preparação" />
              </>
            ))}
        </CardShell>

        {/* 4. Idade do estoque (+ capital parado) */}
        <CardShell title="Idade do estoque" block={p?.idadeEstoque} {...shell}>
          {p &&
            (p.idadeEstoque.precisaConfigurar === true ? (
              <NeedsConfig missing={p.idadeEstoque.configurar} isAdmin={isAdmin} onConfigure={configure} />
            ) : p.idadeEstoque.faixas === null ? (
              <>
                <EmptyNote>Registre a data de entrada dos veículos no estoque.</EmptyNote>
                <SemDadoLine n={p.idadeEstoque.semDado} what="veículo sem data de entrada" />
              </>
            ) : (
              <>
                <ul className="space-y-1.5">
                  {p.idadeEstoque.faixas.map((f) => (
                    <li key={f.label} className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-[var(--text-secondary)]">{f.label}</span>
                      <span className="font-data tabular-nums text-[var(--text-primary)] text-right">
                        {fmtNum(f.count)} veíc. · {fmtBrl(f.capitalCents)}
                      </span>
                    </li>
                  ))}
                </ul>
                {p.idadeEstoque.foraDasFaixas > 0 && (
                  <p className="mt-2 text-[11px] text-[var(--text-muted)]">{p.idadeEstoque.foraDasFaixas} veículo(s) fora das faixas.</p>
                )}
                <SemDadoLine n={p.idadeEstoque.semDado} what="veículo sem data de entrada" />
              </>
            ))}
          {p && (
            <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
              <p className="text-[11px] font-bold text-[var(--text-primary)]">Capital parado</p>
              {p.capitalParado.precisaConfigurar === true ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {p.capitalParado.configurar.every((m) => m === 'capitalParadoLimitDays')
                    ? 'Configurar: defina o limite de capital parado (dias no pátio) nos parâmetros do painel.'
                    : 'Depende da configuração acima.'}
                </p>
              ) : p.capitalParado.capitalCents === null ? (
                <>
                  <EmptyNote>Nenhum veículo acima de {fmtNum(p.capitalParado.limiteDias)} dias no pátio.</EmptyNote>
                  <SemDadoLine n={p.capitalParado.semDado} what="veículo sem data de entrada ou custo" />
                </>
              ) : (
                <>
                  <p className="text-xs font-data tabular-nums text-[var(--text-primary)]">
                    {fmtBrl(p.capitalParado.capitalCents)} · {fmtNum(p.capitalParado.veiculos)} veíc. acima de {fmtNum(p.capitalParado.limiteDias)} dias
                  </p>
                  <SemDadoLine n={p.capitalParado.semDado} what="veículo sem data de entrada ou custo" />
                </>
              )}
            </div>
          )}
        </CardShell>

        {/* 5. Vendas e margem do periodo */}
        <CardShell title="Vendas e margem do período" block={p?.vendasMargem} {...shell}>
          {p &&
            (p.vendasMargem.unidades === null ? (
              <>
                <EmptyNote>
                  {emptyStore
                    ? 'Registre vendas com valor e data de venda.'
                    : 'Nenhuma venda com valor e data de venda neste período.'}
                </EmptyNote>
                <SemDadoLine n={p.vendasMargem.semDado} what="venda sem data, valor de venda ou custo" />
              </>
            ) : (
              <>
                <BigValue>{fmtBrl(p.vendasMargem.margemTotalCents)}</BigValue>
                <p className="text-[11px] text-[var(--text-muted)]">margem bruta de {fmtNum(p.vendasMargem.unidades)} unidade(s)</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Stat label="Margem média por unidade" value={fmtBrl(p.vendasMargem.margemMediaCents)} />
                  <Stat label="Margem mediana" value={fmtBrl(p.vendasMargem.margemMedianaCents)} />
                  <Stat label="Unidades com margem negativa" value={fmtNum(p.vendasMargem.unidadesNegativas)} tone={p.vendasMargem.unidadesNegativas > 0 ? 'critical' : undefined} />
                </div>
                {p.vendasMargem.piores.length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                    {p.vendasMargem.piores.map((w) => (
                      <li key={w.id} className="flex justify-between gap-2">
                        <span className="font-data">{w.placa ?? 'sem placa'}</span>
                        <span className="font-data tabular-nums">{fmtBrl(w.margemCents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <SemDadoLine n={p.vendasMargem.semDado} what="venda sem data, valor de venda ou custo" />
              </>
            ))}
        </CardShell>

        {/* 5b. Serie mensal de vendas */}
        <CardShell title="Vendas por mês" block={p?.serieMensal} {...shell}>
          {p && <MonthlySalesChart months={p.serieMensal.meses} />}
          {p && <SemDadoLine n={p.serieMensal.semDado} what="venda sem data, valor de venda ou custo" />}
        </CardShell>

        {/* 6. Giro do periodo */}
        <CardShell title="Giro do período" block={p?.giro} {...shell}>
          {p &&
            (p.giro.precisaConfigurar === true ? (
              <NeedsConfig missing={p.giro.configurar} isAdmin={isAdmin} onConfigure={configure} />
            ) : p.giro.giro === null ? (
              <>
                <EmptyNote>Registre a data de entrada e a data de venda dos veículos.</EmptyNote>
                <SemDadoLine n={p.giro.semDado} what="veículo sem data de entrada ou de venda" />
              </>
            ) : (
              <>
                <BigValue>{fmtNum(p.giro.giro, 2)}</BigValue>
                <p className="text-[11px] text-[var(--text-muted)]">vendidos ÷ estoque médio no período</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Stat label="Vendidos no período" value={fmtNum(p.giro.vendidosNoPeriodo)} />
                  <Stat label="Estoque médio" value={fmtNum(p.giro.estoqueMedio, 1)} />
                  <Stat label="Dias médios para girar" value={fmtNum(p.giro.diasMedios)} />
                </div>
                <SemDadoLine n={p.giro.semDado} what="veículo sem data de entrada ou de venda" />
              </>
            ))}
        </CardShell>

        {/* 7. Anuncio x fechamento */}
        <CardShell title="Anúncio × fechamento" block={p?.descontoAnuncio} {...shell}>
          {p &&
            (p.descontoAnuncio.unidades === null ? (
              <>
                <EmptyNote>Informe o preço anunciado dos veículos antes da venda.</EmptyNote>
                <SemDadoLine n={p.descontoAnuncio.semDado} what="venda sem preço anunciado ou sem data de venda" />
              </>
            ) : (
              <>
                <BigValue>{fmtBrl(p.descontoAnuncio.descontoMedianoCents)}</BigValue>
                <p className="text-[11px] text-[var(--text-muted)]">desconto mediano (anúncio menos fechamento)</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Stat label="Unidades comparadas" value={fmtNum(p.descontoAnuncio.unidades)} />
                  <Stat label="Desconto total" value={fmtBrl(p.descontoAnuncio.descontoTotalCents)} />
                </div>
                <SemDadoLine n={p.descontoAnuncio.semDado} what="venda sem preço anunciado ou sem data de venda" />
              </>
            ))}
        </CardShell>

        {/* 8. Pos-venda documental */}
        <CardShell title="Pós-venda documental" block={p?.vendidosSemTransferencia} {...shell}>
          {p &&
            (p.vendidosSemTransferencia.veiculos === null ? (
              <>
                {emptyStore ? (
                  <EmptyNote>Registre vendas para acompanhar as transferências.</EmptyNote>
                ) : (
                  <p className="text-xs text-[var(--text-secondary)]">Nenhum veículo vendido aguardando transferência.</p>
                )}
                <SemDadoLine n={p.vendidosSemTransferencia.semDado} what="venda sem data de venda" />
              </>
            ) : (
              <>
                <BigValue>{fmtNum(p.vendidosSemTransferencia.veiculos)}</BigValue>
                <p className="text-[11px] text-[var(--text-muted)]">
                  vendido(s) sem transferência · mais antigo há {fmtNum(p.vendidosSemTransferencia.maiorDias)} dia(s)
                </p>
                <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                  {p.vendidosSemTransferencia.itens.slice(0, 5).map((i) => (
                    <li key={i.id} className="flex justify-between gap-2">
                      <span className="font-data">{i.placa ?? 'sem placa'}</span>
                      <span className="font-data tabular-nums">{fmtNum(i.dias)} dia(s)</span>
                    </li>
                  ))}
                </ul>
                <SemDadoLine n={p.vendidosSemTransferencia.semDado} what="venda sem data de venda" />
              </>
            ))}
        </CardShell>

        {/* 9. Composicao do patio */}
        <CardShell title="Composição do pátio" block={p?.composicaoPatio} {...shell}>
          {p &&
            (p.composicaoPatio.porMarca === null ? (
              <>
                <EmptyNote>Registre a entrada de veículos com valor de compra para ver a distribuição.</EmptyNote>
                <SemDadoLine n={p.composicaoPatio.semDado} what="veículo sem valor de compra ou preparação" />
              </>
            ) : (
              <>
                <OrganDonutChart
                  slices={donutSlices}
                  centerLabel="Pátio"
                  unitSingular="veíc."
                  unitPlural="veíc."
                />
                <ul className="mt-2 space-y-1 text-[11px] text-[var(--text-secondary)]">
                  {p.composicaoPatio.porMarca.map((b) => (
                    <li key={b.marca} className="flex justify-between gap-2">
                      <span className="truncate">{b.marca} ({fmtNum(b.quantidade)})</span>
                      <span className="font-data tabular-nums shrink-0">{fmtBrl(b.custoCents)}</span>
                    </li>
                  ))}
                </ul>
                <SemDadoLine n={p.composicaoPatio.semDado} what="veículo sem valor de compra ou preparação" />
              </>
            ))}
        </CardShell>
      </div>

      {/* Lista de veiculos (rota paginada) */}
      <section className="min-w-0 overflow-hidden rounded-2xl glass-surface border border-[var(--border-subtle)] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Veículos da loja</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Custos, datas com origem e situação documental. Valores em reais.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar placa, chassi ou modelo"
              aria-label="Buscar veículo"
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#047C94]"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {STATE_FILTERS.map(([key, label]) => (
            <button
              key={key || 'all'}
              type="button"
              onClick={() => {
                setStateFilter(key);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                stateFilter === key
                  ? 'bg-[#047C94] text-white'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {actionError && (
          <div role="alert" className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs flex items-center gap-2" style={{ color: 'var(--status-critical)' }}>
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {listStatus === 'loading' && (
            <div className="space-y-2 animate-pulse" aria-busy="true" aria-label="Carregando veículos">
              <div className="h-14 rounded-xl bg-[var(--border-subtle)]" />
              <div className="h-14 rounded-xl bg-[var(--border-subtle)]" />
            </div>
          )}
          {listStatus === 'error' && (
            <div className="space-y-2" role="alert">
              <p className="text-xs" style={{ color: 'var(--status-critical)' }}>{listError}</p>
              <Button variant="secondary" size="sm" onClick={() => void loadList()}>
                <RefreshCw className="w-3.5 h-3.5" />
                Tentar de novo
              </Button>
            </div>
          )}
          {listStatus === 'ready' && list && list.items.length === 0 && (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center">
              <CarFront className="w-8 h-8 mx-auto text-[#68ACBF]/60" />
              <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                {search || stateFilter ? 'Nenhum veículo neste filtro' : 'Sem dados: nenhum veículo cadastrado'}
              </p>
              {!search && !stateFilter && (
                <Button variant="primary" size="sm" className="mt-3" onClick={() => onNavigate('dealer-entry')}>
                  Dar entrada em um veículo
                </Button>
              )}
            </div>
          )}
          {listStatus === 'ready' && list && list.items.map((v: RenaveDealerPanelVehicleApi) => {
            const badge = STATE_BADGE[v.stockState] ?? { label: v.stockState, tone: 'neutral' as const };
            return (
              <div
                key={v.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <MercosulPlate plate={v.plate} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--text-primary)] break-words">
                        {v.brand} {v.model}
                      </span>
                      <span className="font-data text-[11px] text-[var(--text-muted)]">
                        {v.yearFab}/{v.yearModel}
                      </span>
                      <span className="rounded-full border px-2 py-0.5 font-data text-[10px] font-bold" style={TONE_STYLE[badge.tone]}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 font-data text-[11px] text-[var(--text-muted)] break-words">
                      Compra {v.purchaseValueCents > 0 ? fmtBrl(v.purchaseValueCents) : '—'} · Preparação {v.purchaseValueCents > 0 ? fmtBrl(v.prepCostCents) : '—'}
                      {v.listedPriceCents !== null && ` · Anunciado ${fmtBrl(v.listedPriceCents)}`}
                    </p>
                    <p className="font-data text-[11px] text-[var(--text-muted)] break-words">
                      Entrada: {fmtDate(v.stockEntryAt)}
                      {v.stockEntryAtSource ? ` (${SOURCE_LABEL[v.stockEntryAtSource] ?? v.stockEntryAtSource})` : ''}
                      {v.soldAt ? ` · Venda: ${fmtDate(v.soldAt)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <div className="text-right font-data">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {v.saleValueCents !== null ? fmtBrl(v.saleValueCents) : v.purchaseValueCents > 0 ? fmtBrl(v.purchaseValueCents + v.prepCostCents) : '—'}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {v.saleValueCents !== null ? 'Valor de venda' : v.purchaseValueCents > 0 ? 'Custo total' : 'Custo não informado'}
                    </p>
                  </div>
                  {v.stockState === 'VENDIDO_AGUARDANDO_CRV' ? (
                    <Button variant="primary" size="sm" disabled={busyId === v.id} onClick={() => void quickConfirmCrv(v.id)}>
                      Confirmar transferência
                    </Button>
                  ) : v.stockState === 'EM_ESTOQUE' ? (
                    <Button variant="primary" size="sm" onClick={() => onNavigate('dealer-sale')}>
                      Vender
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => onNavigate('dealer-stock')}>
                      Abrir ficha
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {list && list.total > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              Página {list.page} de {Math.max(1, list.totalPages)} · {list.total} veículo(s)
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1 || listStatus === 'loading'} onClick={() => setPage((n) => Math.max(1, n - 1))}>
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= list.totalPages || listStatus === 'loading'} onClick={() => setPage((n) => n + 1)}>
                Próxima
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
