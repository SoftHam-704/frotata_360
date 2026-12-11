import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Download,
  Bell,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Truck,
  X,
} from 'lucide-react';
import type { InfractionItem, InfractionStatus, DriverCostRank, PlateCostRank } from '../data/fleetData';
import type {
  ControlTowerOverviewResponse,
  TowerComplianceAlert,
  TowerPeriodKey,
  TowerPeriodReport,
} from '../lib/apiClient';
import { CockpitArcGauge, OrganDonutChart, OrganSlice } from './dashboard/DashboardVisuals';
import { TacticalDossierPanel } from './dashboard/TacticalDossierPanel';
import { Button, MercosulPlate } from './ui/Primitives';
import { ControlTowerRadar, PetrolAtmosphere, ReticleMark } from './ui/PetrolAtmosphere';
import { formatCents } from './garage/format';
import { TowerEconomyChart } from './tower/TowerEconomyChart';
import { SemDadoCaption, TowerEmptyState, TowerInfoPopover } from './tower/TowerPrimitives';
import {
  BAND_MAX_SECONDS,
  DEADLINE_STATE_LABEL,
  HEALTH_COMPONENTS,
  NIC_RULE_TEXT,
  PERIOD_OPTIONS,
  URGENCY_BAND_HOURS,
  deadlineQueueRank,
  describeHealthComponent,
  dispatchBlockReason,
  formatClock,
  formatCivilDay,
  formatCount,
  formatInstantSP,
  formatPercent,
  formatReais,
  isOpenInfraction,
  isSemDado,
  liveDeadline,
  localBlock,
  nicStatusOf,
  periodButtonLabel,
  periodLabel,
  sneStatusOf,
  urgencyBand,
  type UrgencyBand,
} from './tower/towerModel';

export type DashboardNavigateTarget =
  | 'crud-vehicles'
  | 'crud-drivers'
  | 'crud-fines'
  | 'crud-users'
  | 'certificates-serpro';

/** O que o servidor respondeu ao envio do link (para a tela nao afirmar "enviado" sem saber). */
export interface DispatchOutcome {
  whatsappDelivered?: boolean;
  deliveryReason?: string;
}

interface ControlTowerProps {
  company: ControlTowerOverviewResponse['company'];
  infractions: InfractionItem[];
  complianceAlerts: TowerComplianceAlert[];
  /** Legado (todas as multas): so para filial, modelo e CRLV; os numeros do periodo vem de periodReport. */
  driverRankings: DriverCostRank[];
  plateRankings: PlateCostRank[];
  periodReport: TowerPeriodReport;
  period: TowerPeriodKey;
  periodLoading: boolean;
  onPeriodChange: (period: TowerPeriodKey) => void;
  elapsedSeconds: number;
  onSendWhatsAppLink: (infractionId: string) => void | DispatchOutcome | Promise<void | DispatchOutcome>;
  onBatchSendWhatsAppLinks: (
    infractionIds: string[],
  ) => void | { dispatchedCount?: number; blockedCount?: number } | Promise<void | { dispatchedCount?: number; blockedCount?: number }>;
  onOpenDriverFlow: (infractionId: string) => void;
  onNavigateModule: (target: DashboardNavigateTarget) => void;
}

type QueueFilter = 'all' | InfractionStatus;
type QueueSort = 'deadline' | 'risk';
type UrgencyBucket = 'all' | `${UrgencyBand}h` | 'vencido' | 'a_confirmar' | 'desconhecido';
type ComplianceFilter = 'all' | 'critical' | 'warning';
type RankingTab = 'drivers' | 'plates';

const ORGAN_PALETTE: Record<string, string> = {
  'DER-SP': '#047C94',
  DNIT: '#68ACBF',
  PRF: '#10B981',
  'CET-SP': '#F59E0B',
  ARTESP: '#74A7AA',
};

const COMPLIANCE_ACTION: Record<TowerComplianceAlert['type'], { label: string; target: DashboardNavigateTarget }> = {
  'CRLV-e': { label: 'Abrir cadastro', target: 'crud-vehicles' },
  CNH: { label: 'Abrir cadastro', target: 'crud-drivers' },
  'e-CNPJ A1': { label: 'Abrir certificado', target: 'certificates-serpro' },
};

interface Toast {
  tone: 'ok' | 'warn' | 'error';
  title: string;
  detail: string;
  openId?: string;
}

const QUEUE_PAGE_SIZE = 12;

export function ControlTower({
  company,
  infractions: allInfractions,
  complianceAlerts,
  driverRankings,
  plateRankings,
  periodReport,
  period,
  periodLoading,
  onPeriodChange,
  elapsedSeconds,
  onSendWhatsAppLink,
  onBatchSendWhatsAppLinks,
  onOpenDriverFlow,
  onNavigateModule,
}: ControlTowerProps) {
  // B3: auto cancelado sai da fila e do risco; continua no historico (Multas / AITs)
  const infractions = useMemo(() => allInfractions.filter((i) => i.status !== 'cancelled'), [allInfractions]);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [queueSort, setQueueSort] = useState<QueueSort>('deadline');
  const [urgencyBucket, setUrgencyBucket] = useState<UrgencyBucket>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filialFilter, setFilialFilter] = useState<string>('Todas');
  const [selectedQueueId, setSelectedQueueId] = useState<string>(infractions[0]?.id ?? '');

  const [complianceFilter, setComplianceFilter] = useState<ComplianceFilter>('all');
  const [healthKey, setHealthKey] = useState<(typeof HEALTH_COMPONENTS)[number]['key']>('crlvEmDia');

  const [rankingTab, setRankingTab] = useState<RankingTab>('drivers');
  const [rankingSort, setRankingSort] = useState<'cost' | 'count'>('cost');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [batchSending, setBatchSending] = useState(false);

  const [toastBanner, setToastBanner] = useState<Toast | null>(null);

  // Subtle cursor-reactive spotlight inside the Executive Focal Card
  const heroCardRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState<{ x: number; y: number; active: boolean }>({
    x: 240,
    y: 120,
    active: false,
  });

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = heroCardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setSpotlight({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
  };

  const blocos = periodReport.blocos;
  const nowIso = blocos.prazos.periodo.em;
  // O periodo exibido e o que o servidor devolveu (nao o clicado, que pode ainda estar carregando).
  const shownPeriod: TowerPeriodKey =
    periodReport.periodo.rotulo === '30d' || periodReport.periodo.rotulo === '90d' || periodReport.periodo.rotulo === 'year'
      ? periodReport.periodo.rotulo
      : period;
  const shownPeriodLabel = periodLabel(shownPeriod, periodReport.periodo);

  const filiais = useMemo(() => {
    const unique = Array.from(new Set(infractions.map((i) => i.filial)));
    return ['Todas', ...unique];
  }, [infractions]);

  const scopedInfractions = useMemo(() => {
    if (filialFilter === 'Todas') return infractions;
    return infractions.filter((i) => i.filial === filialFilter);
  }, [infractions, filialFilter]);

  // Prazo ao vivo, so de prazo com fonte. As faixas 12/24/72 h so contam prazo com fonte.
  const prazoMetrics = useMemo(() => {
    const tiers: Record<UrgencyBand, number> = { 12: 0, 24: 0, 72: 0 };
    let urgentCount = 0;
    let liveExpired = 0;
    let nearestSeconds: number | null = null;
    for (const item of infractions) {
      if (!isOpenInfraction(item)) continue;
      const live = liveDeadline(item, elapsedSeconds);
      if (live.state === 'VENCIDO' && item.nominationDeadline && item.nominationDeadline.state !== 'VENCIDO') {
        liveExpired += 1;
      }
      if (live.state !== 'URGENTE' || live.remainingSeconds === null) continue;
      urgentCount += 1;
      const band = urgencyBand(live.remainingSeconds);
      if (band !== null) tiers[band] += 1;
      nearestSeconds = nearestSeconds === null ? live.remainingSeconds : Math.min(nearestSeconds, live.remainingSeconds);
    }
    return {
      tiers,
      urgentCount,
      nearestSeconds,
      vencido: blocos.prazos.vencido.count + liveExpired,
      aConfirmar: blocos.prazos.aConfirmar.count,
      desconhecido: blocos.prazos.desconhecido.count,
    };
  }, [infractions, elapsedSeconds, blocos.prazos]);

  const dispatchableIds = useMemo(
    () =>
      scopedInfractions
        .filter(
          (i) =>
            i.status === 'pending_driver' && dispatchBlockReason(i, liveDeadline(i, elapsedSeconds)) === null,
        )
        .map((i) => i.id),
    [scopedInfractions, elapsedSeconds],
  );

  // Fila longa (frota grande ou dados de demonstração): mostra em blocos, sem esconder quantos faltam
  const [queueVisible, setQueueVisible] = useState(QUEUE_PAGE_SIZE);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedInfractions
      .filter((item) => {
        if (queueFilter !== 'all' && item.status !== queueFilter) return false;
        if (urgencyBucket !== 'all') {
          if (!isOpenInfraction(item)) return false;
          const live = liveDeadline(item, elapsedSeconds);
          const inBucket =
            urgencyBucket === 'vencido'
              ? live.state === 'VENCIDO'
              : urgencyBucket === 'a_confirmar'
              ? live.state === 'A_CONFIRMAR'
              : urgencyBucket === 'desconhecido'
              ? live.state === 'DESCONHECIDO'
              : live.state === 'URGENTE' &&
                live.remainingSeconds !== null &&
                `${urgencyBand(live.remainingSeconds)}h` === urgencyBucket;
          if (!inBucket) return false;
        }
        if (!q) return true;
        return (
          item.plate.toLowerCase().includes(q) ||
          item.driverName.toLowerCase().includes(q) ||
          item.aitNumber.toLowerCase().includes(q) ||
          item.ctbArticle.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aOpen = isOpenInfraction(a) ? 0 : 1;
        const bOpen = isOpenInfraction(b) ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        if (queueSort === 'risk') return b.nicRiskValue - a.nicRiskValue;
        const la = liveDeadline(a, elapsedSeconds);
        const lb = liveDeadline(b, elapsedSeconds);
        const ra = deadlineQueueRank(la);
        const rb = deadlineQueueRank(lb);
        if (ra !== rb) return ra - rb;
        return (la.remainingSeconds ?? 0) - (lb.remainingSeconds ?? 0);
      });
  }, [scopedInfractions, queueFilter, urgencyBucket, searchQuery, queueSort, elapsedSeconds]);

  // Troca de filtro, busca ou ordem volta ao primeiro bloco da fila
  useEffect(() => {
    setQueueVisible(QUEUE_PAGE_SIZE);
  }, [queueFilter, urgencyBucket, searchQuery, queueSort]);

  // Keep selected dossier synchronized with visible queue
  useEffect(() => {
    if (filteredQueue.length === 0) return;
    if (!filteredQueue.some((item) => item.id === selectedQueueId)) {
      setSelectedQueueId(filteredQueue[0].id);
    }
  }, [filteredQueue, selectedQueueId]);

  const selectedInfraction = useMemo(
    () => filteredQueue.find((i) => i.id === selectedQueueId) ?? filteredQueue[0] ?? null,
    [filteredQueue, selectedQueueId],
  );

  // Exposicao por filial: so multas abertas com cabimento confirmado; sem dado e contado a parte (nunca R$ 0 por falta de dado)
  const filialExposureRows = useMemo(() => {
    const map = new Map<
      string,
      { filial: string; totalNic: number; openCount: number; totalCount: number; semDado: number }
    >();
    infractions.forEach((inf) => {
      const current = map.get(inf.filial) ?? { filial: inf.filial, totalNic: 0, openCount: 0, totalCount: 0, semDado: 0 };
      current.totalCount += 1;
      if (isOpenInfraction(inf)) {
        current.openCount += 1;
        const st = nicStatusOf(inf);
        if (st === 'RISCO') current.totalNic += inf.nicRiskValue;
        else if (st === 'SEM_DADO') current.semDado += 1;
      }
      map.set(inf.filial, current);
    });
    return Array.from(map.values()).sort((a, b) => b.totalNic - a.totalNic || b.totalCount - a.totalCount);
  }, [infractions]);

  const maxFilialNic = Math.max(0, ...filialExposureRows.map((r) => r.totalNic));

  const organSlices: OrganSlice[] = useMemo(() => {
    const map = new Map<string, { count: number; exposure: number }>();
    scopedInfractions.forEach((inf) => {
      const shortOrgan = inf.organ.split('·')[0].trim();
      const prev = map.get(shortOrgan) ?? { count: 0, exposure: 0 };
      prev.count += 1;
      if (isOpenInfraction(inf) && nicStatusOf(inf) === 'RISCO') prev.exposure += inf.nicRiskValue;
      map.set(shortOrgan, prev);
    });
    return Array.from(map.entries())
      .map(([organ, stats]) => ({
        organ,
        count: stats.count,
        exposure: stats.exposure,
        color: ORGAN_PALETTE[organ] ?? '#68ACBF',
      }))
      .sort((a, b) => b.exposure - a.exposure || b.count - a.count);
  }, [scopedInfractions]);
  const organHasExposure = organSlices.some((s) => s.exposure > 0);

  const filteredCompliance = useMemo(() => {
    if (complianceFilter === 'all') return complianceAlerts;
    return complianceAlerts.filter((a) => a.status === complianceFilter);
  }, [complianceAlerts, complianceFilter]);
  const complianceAttention = complianceAlerts.filter((a) => a.status !== 'regular').length;

  // Rankings do periodo (servidor). Legado so empresta filial/modelo/CRLV pelo id/placa.
  const driverRows = useMemo(() => {
    const filialById = new Map(driverRankings.map((d) => [d.id, d.filial]));
    const rows = blocos.rankingMotoristas.itens.map((d) => ({
      id: d.driverId,
      nome: d.nome ?? 'Motorista sem nome',
      filial: filialById.get(`drv-${d.driverId}`) ?? 'Sem dado',
      multas: d.multas,
      custoCents: d.custoCents,
    }));
    rows.sort((a, b) => (rankingSort === 'cost' ? b.custoCents - a.custoCents : b.multas - a.multas));
    return rows;
  }, [blocos.rankingMotoristas.itens, driverRankings, rankingSort]);

  const plateRows = useMemo(() => {
    const byPlate = new Map(plateRankings.map((p) => [p.plate, p]));
    const rows = blocos.rankingPlacas.itens.map((p) => {
      const legacy = byPlate.get(p.plate);
      return {
        ...p,
        model: legacy?.model ?? 'Sem dado',
        filial: legacy?.filial ?? 'Sem dado',
        crlvDue: legacy?.crlvDue ?? 'Sem dado',
        crlvStatus: legacy?.crlvStatus ?? 'warning',
      };
    });
    rows.sort((a, b) => (rankingSort === 'cost' ? b.custoCents - a.custoCents : b.multas - a.multas));
    return rows;
  }, [blocos.rankingPlacas.itens, plateRankings, rankingSort]);

  // Blocos de transparencia dos cards que o servidor nao devolve como bloco proprio
  const queueBlock = useMemo(
    () =>
      localBlock(
        'Lista de multas devolvida pela API (infractions) com o prazo de indicação e a origem de cada prazo',
        'Fila por prazo: vencido, depois prazo com fonte (menor primeiro), prazo a confirmar e prazo desconhecido. Faixas de 12, 24 e 72 horas só para prazo com fonte. NIC = 2× a multa original, só quando a multa admite indicação.',
        nowIso,
        blocos.riscoNic.multasSemDadoIds.length,
      ),
    [nowIso, blocos.riscoNic.multasSemDadoIds.length],
  );
  const radarBlock = useMemo(
    () =>
      localBlock(
        'Multas abertas da API (infractions), agrupadas pela unidade do veículo (UF do cadastro) e pelo órgão autuador',
        'Exposição NIC em aberto agora = soma do NIC (2× a multa original) das multas pendentes de indicação com admite_indicacao = true, de qualquer data de infração (o período não filtra o risco aberto). Multa sem dado de cabimento fica fora da soma e é contada à parte.',
        nowIso,
        infractions.filter((i) => isOpenInfraction(i) && nicStatusOf(i) === 'SEM_DADO').length,
      ),
    [nowIso, infractions],
  );
  const complianceBlock = useMemo(
    () =>
      localBlock(
        'complianceAlerts da API: CRLV-e dos veículos, CNH dos motoristas e certificado e-CNPJ A1',
        'Lista o que está vencido ou vence em até 30 dias. Documento sem data aparece como "sem dado" (nunca como 365 dias). Sem certificado A1 ativo é pendência.',
        nowIso,
        complianceAlerts.filter((a) => a.daysRemaining === null).length,
      ),
    [nowIso, complianceAlerts],
  );

  const handleDispatchSingle = async (item: InfractionItem) => {
    setSendingId(item.id);
    try {
      const out = await onSendWhatsAppLink(item.id);
      const delivered = out && typeof out === 'object' ? out.whatsappDelivered : undefined;
      if (delivered === false) {
        setToastBanner({
          tone: 'warn',
          title: 'Link Zero-App gerado, mas o WhatsApp não foi entregue',
          detail: `${item.driverName} · AIT ${item.aitNumber}${
            out && typeof out === 'object' && out.deliveryReason ? ` — ${out.deliveryReason}` : ''
          }`,
          openId: item.id,
        });
      } else {
        setToastBanner({
          tone: 'ok',
          title: 'Link Zero-App enviado',
          detail: `${item.driverName} (${item.driverPhone}) · AIT ${item.aitNumber}`,
          openId: item.id,
        });
      }
    } catch (err) {
      setToastBanner({
        tone: 'error',
        title: 'Link não enviado',
        detail: err instanceof Error ? err.message : 'Falha ao enviar o link ao motorista.',
      });
    } finally {
      setSendingId(null);
    }
  };

  const handleDispatchBatch = async () => {
    const ids = dispatchableIds;
    if (ids.length === 0) return;
    setBatchSending(true);
    try {
      const out = await onBatchSendWhatsAppLinks(ids);
      const done = out && typeof out === 'object' && typeof out.dispatchedCount === 'number' ? out.dispatchedCount : ids.length;
      const blocked = out && typeof out === 'object' && typeof out.blockedCount === 'number' ? out.blockedCount : 0;
      setToastBanner({
        tone: blocked > 0 ? 'warn' : 'ok',
        title: `Disparo em lote concluído (${done} ${done === 1 ? 'auto' : 'autos'})`,
        detail:
          blocked > 0
            ? `${blocked} ${blocked === 1 ? 'auto foi bloqueado' : 'autos foram bloqueados'} (sem condutor ou sem prazo com fonte).`
            : 'Links Zero-App enviados aos condutores pendentes.',
        openId: ids[0],
      });
    } catch (err) {
      setToastBanner({
        tone: 'error',
        title: 'Disparo em lote não concluído',
        detail: err instanceof Error ? err.message : 'Falha ao enviar os links.',
      });
    } finally {
      setBatchSending(false);
    }
  };

  const toggleUrgencyBucket = (bucket: UrgencyBucket) => {
    setUrgencyBucket((prev) => (prev === bucket ? 'all' : bucket));
    setQueueFilter('all');
  };

  const focusQueueForQuery = (query: string) => {
    setSearchQuery(query);
    setQueueFilter('all');
    setUrgencyBucket('all');
    setFilialFilter('Todas');
    document.getElementById('fila-urgencia-72h')?.scrollIntoView({ behavior: 'smooth' });
  };

  const renderStatusText = (item: InfractionItem, live: ReturnType<typeof liveDeadline>) => {
    if (item.status === 'driver_confirmed') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-regular)] whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          Confirmada
        </span>
      );
    }
    if (item.status === 'contested') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-warning)] whitespace-nowrap">
          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
          Contestada
        </span>
      );
    }
    if (item.status === 'link_sent') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#047C94] dark:text-[#68ACBF] whitespace-nowrap">
          <Send className="w-3 h-3 shrink-0" aria-hidden="true" />
          Link Enviado
        </span>
      );
    }
    const critical =
      live.state === 'VENCIDO' ||
      (live.remainingSeconds !== null && urgencyBand(live.remainingSeconds) === URGENCY_BAND_HOURS[0]);
    const label =
      live.state === 'VENCIDO'
        ? 'Prazo vencido'
        : live.state === 'A_CONFIRMAR'
        ? 'Prazo a confirmar'
        : live.state === 'DESCONHECIDO'
        ? 'Prazo desconhecido'
        : critical
        ? 'NIC Iminente'
        : 'Pendente';
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
          critical ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
        }`}
      >
        <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
        {label}
      </span>
    );
  };

  const economia = blocos.economia;
  const sneSharePct =
    economia.totalCents > 0 ? Math.round((economia.sneCents / economia.totalCents) * 100) : null;
  const risco = blocos.riscoNic;
  const riscoSemDado = risco.multasSemDadoIds.length;
  const riscoPendentes = risco.multasComRisco + risco.multasNaoCabe + riscoSemDado;
  const health = blocos.saude.componentes;
  const healthSelected = HEALTH_COMPONENTS.find((h) => h.key === healthKey) ?? HEALTH_COMPONENTS[0];
  const noFleet =
    company.activeVehicles === 0 && company.activeDrivers === 0 && infractions.length === 0;
  const periodRange = `${formatCivilDay(periodReport.periodo.from)} a ${formatCivilDay(periodReport.periodo.to)}`;
  const zeroAppTargetId = selectedInfraction?.id ?? infractions[0]?.id ?? null;

  return (
    <div className={`flex flex-col gap-4 w-full min-w-0 ${periodLoading ? 'opacity-80' : ''}`} aria-busy={periodLoading}>
      {/* ====================================================================
       * 1. Clean Executive Command Strip (Title + Global Controls)
       * ==================================================================== */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[var(--text-primary)] leading-none">
              Torre de Controle 360°
            </h1>
            <span className="font-data text-xs font-medium text-[#047C94] dark:text-[#68ACBF]">
              {shownPeriodLabel}
              {periodLoading ? ' · atualizando...' : ''}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
            <span className="font-medium text-[var(--text-primary)]">{company.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-data">CNPJ {company.cnpj}</span>
            {company.serproAgreement && (
              <>
                <span aria-hidden="true">·</span>
                <span>{company.serproAgreement}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-data text-[var(--text-secondary)]">
              {company.activeVehicles === 0
                ? 'Nenhum veículo ativo'
                : `${formatCount(company.activeVehicles)} ${company.activeVehicles === 1 ? 'veículo monitorado' : 'veículos monitorados'}`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Period Switch (o servidor recalcula; nenhum fator local) */}
          <div
            role="group"
            aria-label="Período de análise"
            className="flex items-center gap-0.5 p-1 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPeriodChange(opt.id)}
                aria-pressed={period === opt.id}
                className={`relative px-2.5 py-1 rounded-md font-data text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  period === opt.id
                    ? 'text-[#FDFEFF]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {period === opt.id && (
                  <motion.span
                    layoutId="tower-period-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-md bg-[#033744] border border-[#68ACBF]/45"
                  />
                )}
                <span className="relative z-10">{periodButtonLabel(opt.id, periodReport.periodo)}</span>
              </button>
            ))}
          </div>

          <label htmlFor="filial-select" className="sr-only">
            Filtrar por filial
          </label>
          <select
            id="filial-select"
            value={filialFilter}
            onChange={(e) => setFilialFilter(e.target.value)}
            className="h-9 max-w-full px-3 rounded-lg text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] cursor-pointer"
          >
            {filiais.map((f) => (
              <option key={f} value={f}>
                Filial: {f}
              </option>
            ))}
          </select>

          {zeroAppTargetId && (
            <Button variant="secondary" size="sm" onClick={() => onOpenDriverFlow(zeroAppTargetId)}>
              <Smartphone className="w-3.5 h-3.5 text-[#68ACBF]" aria-hidden="true" />
              Zero-App
            </Button>
          )}

          {dispatchableIds.length > 0 && (
            <Button variant="primary" size="sm" disabled={batchSending} onClick={() => void handleDispatchBatch()}>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {batchSending ? 'Enviando...' : `Disparar Lote (${dispatchableIds.length})`}
            </Button>
          )}
        </div>
      </div>

      {/* Live Action Notification Banner */}
      <AnimatePresence>
        {toastBanner && (
          <motion.div
            role={toastBanner.tone === 'error' ? 'alert' : 'status'}
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={`rounded-xl glass-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              toastBanner.tone === 'error'
                ? 'border-[var(--status-critical-border)]'
                : toastBanner.tone === 'warn'
                ? 'border-[var(--status-warning-border)]'
                : 'border-[#047C94]/50'
            }`}
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              {toastBanner.tone === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--status-regular)] shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                    toastBanner.tone === 'error' ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
                  }`}
                />
              )}
              <div className="text-xs text-[var(--text-secondary)] min-w-0 break-words">
                <span className="font-bold text-[var(--text-primary)]">{toastBanner.title}</span> — {toastBanner.detail}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {/* D-49: tela do motorista simulada so em desenvolvimento; em producao o motorista usa o link /m/:token */}
              {import.meta.env.DEV && toastBanner.openId && toastBanner.tone !== 'error' && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const targetId = toastBanner.openId!;
                    setToastBanner(null);
                    onOpenDriverFlow(targetId);
                  }}
                >
                  Abrir Tela do Motorista
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              )}
              <button
                type="button"
                onClick={() => setToastBanner(null)}
                aria-label="Fechar aviso"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {noFleet ? (
        /* Empresa sem frota: estado vazio honesto, sem nenhum numero de enfeite */
        <section aria-label="Empresa sem frota cadastrada" className="rounded-2xl glass-surface p-5 sm:p-8">
          <TowerEmptyState
            icon={<Truck className="w-8 h-8" aria-hidden="true" />}
            title="Esta empresa ainda não tem frota cadastrada"
            description="A Torre de Controle mostra economia, risco NIC, prazos e saúde da frota a partir dos veículos, motoristas e multas cadastrados. Comece pelo cadastro de veículos e de motoristas; nenhum valor é estimado."
          >
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" size="sm" onClick={() => onNavigateModule('crud-vehicles')}>
                Cadastrar veículos
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
              <Button variant="outline" size="sm" onClick={() => onNavigateModule('crud-drivers')}>
                Cadastrar motoristas
              </Button>
            </div>
          </TowerEmptyState>
        </section>
      ) : (
        <>
          {blocos.multas.total === 0 && (
            <div
              role="status"
              className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-elevated)]/45 px-4 py-3 text-xs text-[var(--text-secondary)] flex items-start gap-2"
            >
              <FileCheck2 className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Nenhuma multa com infração entre <strong className="font-data">{periodRange}</strong>. Os valores do
                período aparecem zerados porque não há registro, não porque faltou dado. Prazos e saúde mostram a
                posição de hoje.
              </span>
            </div>
          )}

          {/* ====================================================================
           * 2. SIGNATURE ASYMMETRIC EXECUTIVE HERO BENTO STAGE (Above the Fold)
           * ==================================================================== */}
          <section
            aria-label="Painel executivo de economia, risco NIC e saúde da frota"
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            {/* LEFT FOCAL ANCHOR: Economia Real Auditada + série mensal */}
            <motion.article
              ref={heroCardRef}
              onMouseMove={handleHeroMouseMove}
              onMouseLeave={() => setSpotlight((s) => ({ ...s, active: false }))}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 2xl:col-span-6 min-w-0 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/22 p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-[0_24px_54px_-28px_rgba(1,1,1,0.95)]"
            >
              <div className="absolute inset-0 softham-dot-matrix opacity-55 pointer-events-none" />
              <PetrolAtmosphere variant="hero" className="absolute inset-y-0 right-0 w-full opacity-80" />
              <ControlTowerRadar className="absolute inset-0 w-full h-full" />
              <ReticleMark className="absolute top-4 right-12 hidden sm:block" />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                style={{
                  opacity: spotlight.active ? 1 : 0,
                  background: `radial-gradient(360px circle at ${spotlight.x}px ${spotlight.y}px, rgba(104, 172, 191, 0.11), transparent 72%)`,
                }}
              />

              {/* Top Financial Headline */}
              <div className="relative z-10 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#9CB9C1]">Economia Real Auditada (R$)</p>
                    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <p className="font-data text-3xl sm:text-[40px] font-bold tracking-[-0.03em] text-[#FDFEFF] tabular-nums leading-none whitespace-nowrap">
                        {formatCents(economia.totalCents)}
                      </p>
                      <span className="font-data text-xs text-[#9CB9C1]">{shownPeriodLabel.toLowerCase()}</span>
                    </div>
                    <p className="mt-2 text-xs font-medium text-[#10B981]">
                      Só economia auditada: SNE resgatado + NIC evitada ({NIC_RULE_TEXT})
                    </p>
                    {economia.naoAuditadasCount > 0 && (
                      <p className="mt-1 font-data text-[11px] text-[#F59E0B]">
                        {economia.naoAuditadasCount}{' '}
                        {economia.naoAuditadasCount === 1 ? 'economia antiga não auditada' : 'economias antigas não auditadas'}{' '}
                        ({formatCents(economia.naoAuditadasCents)}) fora do total
                      </p>
                    )}
                  </div>
                  <TowerInfoPopover title="Economia real auditada" block={economia} darkSurface />
                </div>

                {/* Barra de composição auditada (SNE x NIC evitada) */}
                <div className="flex flex-col gap-1.5 pt-1">
                  <div className="h-2 w-full rounded-full bg-[#010101]/70 border border-[#9CB9C1]/15 overflow-hidden flex">
                    {sneSharePct === null ? (
                      <div className="h-full w-full bg-[#9CB9C1]/10" aria-hidden="true" />
                    ) : (
                      <>
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full bg-gradient-to-r from-[#047C94] to-[#68ACBF] origin-left"
                          style={{ width: `${sneSharePct}%` }}
                        />
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.7, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full bg-[#10B981] origin-left"
                          style={{ width: `${100 - sneSharePct}%` }}
                        />
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-data text-[11px]">
                    <span className="text-[#9CB9C1]">
                      SNE resgatado:{' '}
                      <strong className="text-[#68ACBF]">{formatCents(economia.sneCents)}</strong>{' '}
                      ({sneSharePct === null ? '—' : `${sneSharePct}%`})
                    </span>
                    <span className="text-[#9CB9C1]">
                      NIC evitada:{' '}
                      <strong className="text-[#10B981]">{formatCents(economia.nicCents)}</strong>{' '}
                      ({sneSharePct === null ? '—' : `${100 - sneSharePct}%`})
                    </span>
                  </div>
                </div>
              </div>

              {/* Série mensal real (mede a caixa, rola, eixo Y fixo) */}
              <div className="relative z-10 pt-3 border-t border-[#9CB9C1]/15 min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[#78959D]">
                    Economia e exposição NIC por mês
                  </p>
                  <TowerInfoPopover title="Economia e exposição NIC por mês" block={blocos.serieMensal} darkSurface />
                </div>
                <TowerEconomyChart itens={blocos.serieMensal.itens} />
              </div>
            </motion.article>

            {/* RIGHT TELEMETRY TRIAD */}
            <div className="lg:col-span-5 2xl:col-span-6 min-w-0 flex flex-col gap-4 justify-between">
              {/* Saúde da frota em componentes (sem nota única, sem meta) */}
              <motion.article
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl glass-surface glass-kpi-sheen p-5 flex flex-col sm:flex-row items-center gap-5 min-w-0"
              >
                <CockpitArcGauge score={health[healthSelected.key].percent} subtitle={healthSelected.label} />

                <div className="flex-1 w-full flex flex-col gap-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-primary)]">Saúde da Frota</p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        Componentes independentes, sem nota única e sem meta
                      </p>
                    </div>
                    <TowerInfoPopover title="Saúde da frota" block={blocos.saude} />
                  </div>

                  <div className="flex flex-col gap-2" role="group" aria-label="Componentes da saúde da frota">
                    {HEALTH_COMPONENTS.map((h) => {
                      const c = health[h.key];
                      const active = h.key === healthKey;
                      return (
                        <button
                          key={h.key}
                          type="button"
                          onClick={() => setHealthKey(h.key)}
                          aria-pressed={active}
                          className={`flex flex-col gap-1 text-left rounded-md px-1.5 py-1 -mx-1.5 transition-colors cursor-pointer ${
                            active ? 'bg-[var(--bg-surface-elevated)]' : 'hover:bg-[var(--bg-surface-elevated)]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[var(--text-secondary)]">{h.label}</span>
                            <span className="font-data font-bold text-[var(--text-primary)]">
                              {formatPercent(c.percent)}
                            </span>
                          </div>
                          <div className="h-1 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
                            {c.percent !== null && (
                              <div
                                className="h-full rounded-full bg-[#047C94]"
                                style={{ width: `${c.percent}%` }}
                              />
                            )}
                          </div>
                          <span className="font-data text-[10px] text-[var(--text-muted)]">
                            {describeHealthComponent(c, h.unit)}
                            {c.semDado > 0 && c.denominator > 0 ? ` · ${c.semDado} sem dado` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.article>

              {/* Bottom 2-Up Precision Cards: Risco NIC Monitorado + Prazos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 min-w-0">
                {/* Risco NIC Monitorado (R$) */}
                <motion.article
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.11, ease: [0.16, 1, 0.3, 1] }}
                  className={`rounded-2xl glass-surface glass-kpi-sheen p-5 flex flex-col justify-between gap-3 transition-colors min-w-0 ${
                    risco.exposicaoNicCents > 0
                      ? 'hover:border-[var(--status-critical-border)]'
                      : 'hover:border-[var(--status-warning-border)]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--text-muted)]">Risco NIC Monitorado (R$)</p>
                      <TowerInfoPopover title="Risco NIC monitorado" block={risco} />
                    </div>
                    <p className="mt-2 font-data text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
                      {risco.multasComRisco === 0 && riscoSemDado > 0 ? '—' : formatCents(risco.exposicaoNicCents)}
                    </p>
                    <p className="mt-1 font-data text-[11px] text-[var(--text-muted)]">{NIC_RULE_TEXT}</p>

                    <div className="mt-3 flex flex-col gap-1">
                      <div
                        className="h-1.5 w-full rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden flex"
                        role="img"
                        aria-label={`${risco.multasComRisco} com risco, ${risco.multasNaoCabe} não cabem indicação, ${riscoSemDado} sem dado de cabimento`}
                      >
                        {riscoPendentes > 0 && (
                          <>
                            <div
                              className="h-full bg-[#047C94]"
                              style={{ width: `${(risco.multasComRisco / riscoPendentes) * 100}%` }}
                            />
                            <div
                              className="h-full bg-[#10B981]"
                              style={{ width: `${(risco.multasNaoCabe / riscoPendentes) * 100}%` }}
                            />
                            <div
                              className="h-full bg-[#F59E0B]"
                              style={{ width: `${(riscoSemDado / riscoPendentes) * 100}%` }}
                            />
                          </>
                        )}
                      </div>
                      <span className="font-data text-[10px] text-[var(--text-muted)]">
                        {riscoPendentes === 0
                          ? 'Nenhuma multa pendente de indicação no período'
                          : `${risco.multasComRisco} com risco · ${risco.multasNaoCabe} não cabe indicação`}
                      </span>
                      <SemDadoCaption count={riscoSemDado} label="sem dado de cabimento (fora da soma)" />
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-0.5">
                    <p
                      className={`text-xs font-medium leading-snug ${
                        risco.multasComRisco > 0 ? 'text-[var(--status-critical)]' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {risco.multasComRisco > 0
                        ? `${risco.multasComRisco} ${risco.multasComRisco === 1 ? 'auto' : 'autos'} sem indicação do condutor`
                        : riscoSemDado > 0
                        ? 'Exposição NIC não calculável sem o cabimento'
                        : 'Nenhuma exposição NIC em aberto'}
                    </p>
                    <p className="font-data text-[11px] text-[var(--text-muted)]">Exposição Art. 257 §8º CTB · em aberto agora</p>
                  </div>
                </motion.article>

                {/* Prazos de indicação */}
                <motion.article
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.34, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-2xl glass-surface glass-kpi-sheen p-5 flex flex-col justify-between gap-3 hover:border-[var(--status-warning-border)] transition-colors min-w-0"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Prazos Críticos {URGENCY_BAND_HOURS[2]}h
                      </p>
                      <TowerInfoPopover title="Prazos de indicação" block={blocos.prazos} />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <p className="font-data text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
                        {String(prazoMetrics.urgentCount).padStart(2, '0')}
                      </p>
                      {prazoMetrics.nearestSeconds !== null && (
                        <span className="font-data text-xs font-bold text-[var(--status-critical)] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {formatClock(prazoMetrics.nearestSeconds)}
                        </span>
                      )}
                    </div>

                    {/* Faixas de horas: só prazo com fonte */}
                    <div
                      className="mt-3 grid grid-cols-3 gap-1.5"
                      role="group"
                      aria-label="Filtrar fila por faixa de urgência (prazo com fonte)"
                    >
                      {URGENCY_BAND_HOURS.map((hours, idx) => {
                        const id = `${hours}h` as UrgencyBucket;
                        const count = prazoMetrics.tiers[hours];
                        const active = urgencyBucket === id;
                        const critical = idx === 0 && count > 0;
                        return (
                          <button
                            key={hours}
                            type="button"
                            onClick={() => toggleUrgencyBucket(id)}
                            aria-pressed={active}
                            className={`py-1 px-1.5 rounded-md font-data text-[10px] font-bold border text-center transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#047C94] text-[#FDFEFF] border-[#68ACBF]'
                                : critical
                                ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)] hover:border-[var(--status-critical)]'
                                : 'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {idx === 0 ? '≤' : ''}
                            {hours}h · {count}
                          </button>
                        );
                      })}
                    </div>

                    {/* Sem prazo de fonte: nunca some, nunca entra nas faixas */}
                    <div
                      className="mt-1.5 grid grid-cols-3 gap-1.5"
                      role="group"
                      aria-label="Filtrar fila por prazo vencido, a confirmar ou desconhecido"
                    >
                      {(
                        [
                          { id: 'vencido', label: 'Vencidos', count: prazoMetrics.vencido, tone: 'critical' },
                          { id: 'a_confirmar', label: 'A confirmar', count: prazoMetrics.aConfirmar, tone: 'warning' },
                          { id: 'desconhecido', label: 'Desconhec.', count: prazoMetrics.desconhecido, tone: 'warning' },
                        ] as const
                      ).map((chip) => {
                        const active = urgencyBucket === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => toggleUrgencyBucket(chip.id)}
                            aria-pressed={active}
                            title={
                              chip.id === 'vencido'
                                ? 'Prazo de indicação vencido (separado de urgente)'
                                : chip.id === 'a_confirmar'
                                ? DEADLINE_STATE_LABEL.A_CONFIRMAR + ': valor antigo sem origem'
                                : DEADLINE_STATE_LABEL.DESCONHECIDO + ': sem data de notificação nem prazo informado'
                            }
                            className={`py-1 px-1.5 rounded-md font-data text-[10px] font-bold border text-center transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-[#047C94] text-[#FDFEFF] border-[#68ACBF]'
                                : chip.count > 0 && chip.tone === 'critical'
                                ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)]'
                                : chip.count > 0
                                ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]'
                                : 'bg-[var(--bg-surface-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            {chip.label} · {chip.count}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-0.5">
                    <p
                      className={`text-xs font-medium leading-snug ${
                        prazoMetrics.urgentCount > 0 || prazoMetrics.vencido > 0
                          ? 'text-[var(--status-warning)]'
                          : prazoMetrics.aConfirmar + prazoMetrics.desconhecido > 0
                          ? 'text-[var(--status-warning)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {prazoMetrics.urgentCount > 0
                        ? 'Autos exigindo indicação imediata'
                        : prazoMetrics.vencido > 0
                        ? 'Há prazos vencidos para conferir'
                        : prazoMetrics.aConfirmar + prazoMetrics.desconhecido > 0
                        ? 'Autos sem prazo com fonte: confirme a data'
                        : 'Nenhum prazo crítico em aberto'}
                    </p>
                    <p className="font-data text-[11px] text-[var(--text-muted)]">
                      Clique nas faixas para filtrar a fila
                    </p>
                  </div>
                </motion.article>
              </div>
            </div>
          </section>

          {/* ====================================================================
           * 3. TACTICAL SPLIT-PANE COCKPIT — Fila de Urgência + Dossiê Live
           * ==================================================================== */}
          <motion.section
            id="fila-urgencia-72h"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Cockpit tático da Fila de Urgência"
            className="rounded-2xl glass-surface overflow-hidden min-w-0"
          >
            <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col gap-3.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      Fila de Urgência — Cockpit de Indicação & SNE
                    </h2>
                    <TowerInfoPopover title="Fila de urgência" block={queueBlock} align="left" />
                    <button
                      type="button"
                      onClick={() => onNavigateModule('crud-fines')}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Gerenciar todos os AITs
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Selecione um auto à esquerda para ver o impacto NIC e disparar o link sem login no WhatsApp.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative w-full sm:w-64">
                    <Search
                      className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar placa, AIT ou motorista..."
                      aria-label="Buscar na fila de urgência"
                      className="w-full h-9 pl-9 pr-3 rounded-lg text-xs bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-subtle)] focus:outline-none focus:border-[#047C94]"
                    />
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)] shrink-0">
                    <button
                      type="button"
                      onClick={() => setQueueSort('deadline')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        queueSort === 'deadline'
                          ? 'bg-[#033744] text-[#FDFEFF]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Menor Prazo
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueSort('risk')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        queueSort === 'risk'
                          ? 'bg-[#033744] text-[#FDFEFF]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Maior Risco NIC
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div
                  role="tablist"
                  aria-label="Filtrar fila por status"
                  className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)] w-fit max-w-full overflow-x-auto"
                >
                  {(
                    [
                      { id: 'all', label: `Todos (${scopedInfractions.length})` },
                      {
                        id: 'pending_driver',
                        label: `Pendentes (${scopedInfractions.filter((i) => i.status === 'pending_driver').length})`,
                      },
                      {
                        id: 'link_sent',
                        label: `Link Enviado (${scopedInfractions.filter((i) => i.status === 'link_sent').length})`,
                      },
                      {
                        id: 'driver_confirmed',
                        label: `Confirmados (${scopedInfractions.filter((i) => i.status === 'driver_confirmed').length})`,
                      },
                      {
                        id: 'contested',
                        label: `Contestados (${scopedInfractions.filter((i) => i.status === 'contested').length})`,
                      },
                    ] as { id: QueueFilter; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={queueFilter === tab.id}
                      onClick={() => {
                        setQueueFilter(tab.id);
                        setUrgencyBucket('all');
                      }}
                      className={`relative px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        queueFilter === tab.id
                          ? 'text-[#FDFEFF]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {queueFilter === tab.id && (
                        <motion.span
                          layoutId="queue-filter-pill"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="absolute inset-0 rounded-md bg-[#047C94] shadow-[0_2px_10px_rgba(4,124,148,0.42)]"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  ))}
                </div>

                {(urgencyBucket !== 'all' || filialFilter !== 'Todas' || searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrgencyBucket('all');
                      setFilialFilter('Todas');
                      setSearchQuery('');
                      setQueueFilter('all');
                    }}
                    className="text-xs font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Limpar filtros ativos
                  </button>
                )}
              </div>

              {filialFilter !== 'Todas' && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Filtro de filial vale para a fila, o radar e os órgãos. Os indicadores do topo cobrem toda a empresa.
                </p>
              )}
            </div>

            {/* Master-Detail Split Grid */}
            {filteredQueue.length === 0 ? (
              <div className="p-6 sm:p-12 flex flex-col items-center gap-3">
                {infractions.length === 0 ? (
                  <TowerEmptyState
                    icon={<FileCheck2 className="w-8 h-8" aria-hidden="true" />}
                    title="Nenhuma multa registrada"
                    description="Quando houver autos de infração cadastrados, eles entram aqui com prazo, origem do prazo e condutor. Nada é preenchido por padrão."
                  >
                    <Button variant="outline" size="sm" onClick={() => onNavigateModule('crud-fines')}>
                      Cadastrar multa
                    </Button>
                  </TowerEmptyState>
                ) : (
                  <>
                    <FileCheck2 className="w-8 h-8 text-[var(--text-muted)]" aria-hidden="true" />
                    <p className="text-sm font-medium text-[var(--text-primary)] text-center">
                      Nenhum auto encontrado para o filtro atual
                    </p>
                    <p className="text-xs text-[var(--text-muted)] max-w-sm text-center">
                      Limpe a busca ou altere o filtro de status para visualizar todos os prazos da fila.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQueueFilter('all');
                        setUrgencyBucket('all');
                        setSearchQuery('');
                        setFilialFilter('Todas');
                      }}
                    >
                      Limpar filtros
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* LEFT MASTER LIST */}
                <div className="lg:col-span-7 2xl:col-span-8 min-w-0 divide-y divide-[var(--border-subtle)] lg:border-r lg:border-[var(--border-subtle)]">
                  {filteredQueue.slice(0, queueVisible).map((item) => {
                    const live = liveDeadline(item, elapsedSeconds);
                    const isResolved = item.status === 'driver_confirmed';
                    const remaining = live.remainingSeconds;
                    const isCriticalClock =
                      !isResolved && (live.state === 'VENCIDO' || (remaining !== null && urgencyBand(remaining) === URGENCY_BAND_HOURS[0]));
                    const isSelected = selectedInfraction?.id === item.id;
                    const urgencyPct =
                      remaining === null ? 0 : Math.min(100, Math.round((remaining / BAND_MAX_SECONDS) * 100));
                    const nic = nicStatusOf(item);
                    const sne = sneStatusOf(item);
                    const blockReason = isResolved ? null : dispatchBlockReason(item, live);
                    const deadlineAt = item.nominationDeadline?.at ?? null;

                    return (
                      <div
                        key={item.id}
                        onClick={() => setSelectedQueueId(item.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedQueueId(item.id);
                          }
                        }}
                        className={`p-4 sm:px-5 transition-colors cursor-pointer flex flex-col gap-2.5 ${
                          isSelected
                            ? 'bg-[#033744]/16 dark:bg-[#033744]/40'
                            : 'hover:bg-[var(--bg-surface-hover)]/55'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <MercosulPlate plate={item.plate} size="sm" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                  className={`text-sm font-bold truncate ${
                                    item.semCondutor ? 'text-[var(--status-warning)]' : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {item.driverName}
                                </span>
                                {!isSemDado(item.suggestionSource) && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)] whitespace-nowrap">
                                    {item.suggestionSource}
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">
                                <span className="font-data text-[var(--text-primary)]">{item.ctbArticle}</span> —{' '}
                                {item.description}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                                <span className="font-data">{item.aitNumber}</span>
                                <span aria-hidden="true">·</span>
                                <span>{item.filial}</span>
                                <span aria-hidden="true">·</span>
                                {renderStatusText(item, live)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                            <div className="text-left sm:text-right min-w-[108px]">
                              {isResolved ? (
                                <p className="font-data text-[11px] font-bold text-[var(--status-regular)]">
                                  Indicação registrada
                                </p>
                              ) : remaining !== null ? (
                                <>
                                  <p
                                    className={`font-data text-xs font-bold flex items-center sm:justify-end gap-1 ${
                                      isCriticalClock ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
                                    }`}
                                  >
                                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    {formatClock(remaining)}
                                  </p>
                                  <div className="mt-1 w-full h-1 rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        isCriticalClock ? 'bg-[var(--status-critical)]' : 'bg-[var(--status-warning)]'
                                      }`}
                                      style={{ width: `${urgencyPct}%` }}
                                    />
                                  </div>
                                </>
                              ) : (
                                <>
                                  <p
                                    className={`font-data text-xs font-bold ${
                                      live.state === 'VENCIDO'
                                        ? 'text-[var(--status-critical)]'
                                        : 'text-[var(--status-warning)]'
                                    }`}
                                  >
                                    {DEADLINE_STATE_LABEL[live.state]}
                                  </p>
                                  {deadlineAt && (
                                    <p className="font-data text-[10px] text-[var(--text-muted)]">
                                      {formatInstantSP(deadlineAt)}
                                    </p>
                                  )}
                                </>
                              )}
                            </div>

                            <div className="text-right min-w-[82px]" title={NIC_RULE_TEXT}>
                              <p className="text-[10px] text-[var(--text-muted)]">NIC ({item.nicMultiplier}×)</p>
                              <p
                                className={`font-data text-xs font-bold ${
                                  nic !== 'RISCO'
                                    ? 'text-[var(--text-muted)]'
                                    : isResolved
                                    ? 'line-through text-[var(--text-muted)]'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {nic === 'RISCO' ? formatReais(item.nicRiskValue) : nic === 'NAO_CABE' ? 'Não cabe' : 'Sem dado'}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Row Action Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]/65">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] min-w-0">
                            <span className="text-[var(--text-muted)]">
                              Base{' '}
                              <strong className="font-data text-[var(--text-secondary)]">
                                {formatReais(item.originalValue)}
                              </strong>
                            </span>
                            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                            {sne === 'ELEGIVEL' ? (
                              <span className="text-[var(--status-regular)] font-medium">
                                SNE <strong className="font-data">{formatReais(item.sne40Value)}</strong>
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">
                                SNE: {sne === 'NAO_ELEGIVEL' ? 'não elegível' : 'sem dado'}
                              </span>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {import.meta.env.DEV && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => onOpenDriverFlow(item.id)}
                              >
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                Abrir Zero-App
                              </Button>
                            )}
                            {!isResolved && (
                              <Button
                                variant={item.status === 'pending_driver' ? 'primary' : 'secondary'}
                                size="sm"
                                className="h-7 px-2.5 text-[11px]"
                                disabled={blockReason !== null || sendingId === item.id}
                                title={blockReason ?? undefined}
                                onClick={() => void handleDispatchSingle(item)}
                              >
                                <Send className="w-3 h-3" aria-hidden="true" />
                                {sendingId === item.id
                                  ? 'Enviando...'
                                  : item.status === 'link_sent'
                                  ? 'Reenviar Link'
                                  : 'Enviar Link ao Motorista'}
                              </Button>
                            )}
                          </div>
                        </div>
                        {blockReason && (
                          <p className="text-[11px] text-[var(--status-warning)] leading-snug">{blockReason}</p>
                        )}
                      </div>
                    );
                  })}
                  {filteredQueue.length > queueVisible && (
                    <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-2">
                      <p className="text-xs text-[var(--text-muted)]">
                        Mostrando {queueVisible} de {filteredQueue.length} autos
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setQueueVisible((n) => n + QUEUE_PAGE_SIZE)}
                      >
                        Mostrar mais {Math.min(QUEUE_PAGE_SIZE, filteredQueue.length - queueVisible)}
                      </Button>
                    </div>
                  )}
                </div>

                {/* RIGHT LIVE TACTICAL DOSSIER */}
                <div className="lg:col-span-5 2xl:col-span-4 min-w-0 bg-[var(--bg-surface-elevated)]/25">
                  <div className="lg:sticky lg:top-20">
                    <TacticalDossierPanel
                      item={selectedInfraction}
                      elapsedSeconds={elapsedSeconds}
                      onSendWhatsAppLink={(it) => void handleDispatchSingle(it)}
                      onOpenDriverFlow={onOpenDriverFlow}
                      sending={selectedInfraction !== null && sendingId === selectedInfraction.id}
                    />
                  </div>
                </div>
              </div>
            )}
          </motion.section>

          {/* ====================================================================
           * 4. INTELLIGENCE ROW: Exposure & Organs (7 cols) + Compliance (5 cols)
           * ==================================================================== */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Pressão por filial e órgão autuador"
              className="lg:col-span-7 min-w-0 rounded-2xl glass-surface p-5 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3.5 border-b border-[var(--border-subtle)]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-[var(--text-primary)]">
                      Radar de Exposição NIC — Filiais & Órgãos Autuadores (em aberto agora)
                    </h2>
                    <TowerInfoPopover title="Radar de exposição NIC" block={radarBlock} align="left" />
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Posição atual das multas abertas. Clique em uma filial para filtrar a fila.
                  </p>
                </div>
                {filialFilter !== 'Todas' && (
                  <button
                    type="button"
                    onClick={() => setFilialFilter('Todas')}
                    className="text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline cursor-pointer"
                  >
                    Exibir todas filiais
                  </button>
                )}
              </div>

              {infractions.length === 0 ? (
                <TowerEmptyState
                  compact
                  icon={<ShieldAlert className="w-6 h-6" aria-hidden="true" />}
                  title="Sem multas para analisar"
                  description="A exposição por filial e por órgão autuador aparece quando houver multas registradas."
                />
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center flex-1">
                  {/* Filial Clickable Bars */}
                  <div className="lg:col-span-6 min-w-0 flex flex-col gap-3">
                    {filialExposureRows.map((row) => {
                      const pct = maxFilialNic > 0 ? Math.round((row.totalNic / maxFilialNic) * 100) : 0;
                      const isActive = filialFilter === row.filial;
                      return (
                        <button
                          key={row.filial}
                          type="button"
                          onClick={() => setFilialFilter((prev) => (prev === row.filial ? 'Todas' : row.filial))}
                          className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#033744]/25 border-[#68ACBF]/55'
                              : 'bg-[var(--bg-surface-elevated)]/40 border-transparent hover:border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[var(--text-primary)] truncate">{row.filial}</span>
                            <span className="font-data font-bold text-[var(--text-primary)] shrink-0">
                              {row.totalNic === 0 && row.semDado > 0 ? 'sem dado' : formatReais(row.totalNic)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isActive ? 'bg-[#68ACBF]' : row.openCount > 0 ? 'bg-[#047C94]' : 'bg-[#10B981]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="mt-1 font-data text-[10px] text-[var(--text-muted)]">
                            {row.openCount} em aberto · {row.totalCount} {row.totalCount === 1 ? 'auto' : 'autos'}
                            {row.semDado > 0 ? ` · ${row.semDado} sem dado de cabimento` : ''}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Organ Donut */}
                  <div className="lg:col-span-6 min-w-0 lg:pl-4 lg:border-l lg:border-[var(--border-subtle)]">
                    <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] mb-3">
                      Distribuição por Órgão Autuador
                      {!organHasExposure && organSlices.length > 0 ? ' (por quantidade de autos)' : ''}
                    </p>
                    {organSlices.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">Nenhuma multa na filial selecionada.</p>
                    ) : (
                      <OrganDonutChart slices={organSlices} basis={organHasExposure ? 'exposure' : 'count'} />
                    )}
                  </div>
                </div>
              )}
            </motion.section>

            {/* Compliance Documental */}
            <motion.section
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
              aria-label="Compliance documental"
              className="lg:col-span-5 min-w-0 rounded-2xl glass-surface overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-[var(--text-primary)]">Compliance Documental</h2>
                        <TowerInfoPopover title="Compliance documental" block={complianceBlock} align="left" />
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        CRLV-e, CNH e procuração e-CNPJ A1
                      </p>
                    </div>
                    <span
                      className={`font-data text-xs font-bold text-right ${
                        complianceAttention > 0 ? 'text-[var(--status-warning)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {complianceAttention === 0
                        ? 'Nenhum item em atenção'
                        : `${complianceAttention} ${complianceAttention === 1 ? 'item em atenção' : 'itens em atenção'}`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-surface-elevated)] w-fit">
                      {(
                        [
                          { id: 'all', label: 'Todos' },
                          { id: 'critical', label: 'Críticos' },
                          { id: 'warning', label: 'Atenção' },
                        ] as { id: ComplianceFilter; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setComplianceFilter(opt.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                            complianceFilter === opt.id
                              ? 'bg-[#047C94] text-[#FDFEFF]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <span className="font-data text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                      {formatCount(company.activeVehicles)} {company.activeVehicles === 1 ? 'veículo ativo' : 'veículos ativos'}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-subtle)]">
                  {filteredCompliance.length === 0 && (
                    <div className="p-5">
                      <TowerEmptyState
                        compact
                        icon={<CheckCircle2 className="w-6 h-6" aria-hidden="true" />}
                        title={
                          complianceFilter === 'all'
                            ? 'Nenhum documento em atenção'
                            : 'Nenhum documento neste filtro'
                        }
                        description="CRLV-e, CNH e e-CNPJ A1 aparecem aqui quando vencidos ou perto do vencimento."
                      />
                    </div>
                  )}
                  {filteredCompliance.map((alert) => {
                    const action = COMPLIANCE_ACTION[alert.type];
                    const statusColor =
                      alert.status === 'critical'
                        ? 'text-[var(--status-critical)]'
                        : alert.status === 'warning'
                        ? 'text-[var(--status-warning)]'
                        : 'text-[var(--status-regular)]';
                    const statusLabel =
                      alert.daysRemaining === null
                        ? 'Sem dado'
                        : alert.daysRemaining < 0
                        ? `Vencido há ${Math.abs(alert.daysRemaining)}d`
                        : `${alert.daysRemaining}d restantes`;

                    return (
                      <div
                        key={alert.id}
                        className="p-4 sm:px-5 hover:bg-[var(--bg-surface-hover)]/50 transition-colors flex flex-col gap-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                              {alert.type} · {alert.subject}
                            </p>
                            <p className="mt-0.5 font-data text-[11px] text-[var(--text-muted)] break-words">
                              {alert.identifier}
                            </p>
                          </div>
                          <span
                            className={`font-data text-[11px] font-bold whitespace-nowrap shrink-0 ${statusColor}`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <p className="text-[11px] text-[var(--text-secondary)] leading-snug">{alert.detail}</p>
                          <button
                            type="button"
                            onClick={() => onNavigateModule(action.target)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {alert.type === 'e-CNPJ A1' ? (
                              <Download className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Bell className="w-3 h-3" aria-hidden="true" />
                            )}
                            {action.label}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => onNavigateModule('crud-vehicles')}
                  className="font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Cadastro de Veículos
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateModule('crud-drivers')}
                  className="font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                >
                  Cadastro de Motoristas
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </motion.section>
          </div>

          {/* ====================================================================
           * 5. CONSOLIDADO — Ranking de Custo (Motoristas & Placas), do período
           * ==================================================================== */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
            id="ranking-completo"
            aria-label="Ranking completo de custo de infração"
            className="rounded-2xl glass-surface overflow-hidden min-w-0"
          >
            <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Ranking de Custo de Infração — Motoristas & Placas
                  </h2>
                  <TowerInfoPopover
                    title="Ranking de custo de infração"
                    block={rankingTab === 'drivers' ? blocos.rankingMotoristas : blocos.rankingPlacas}
                    align="left"
                  />
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {shownPeriodLabel} ({periodRange}) — número de multas e custo no período. Clique no nome ou placa para
                  filtrar os autos na fila.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)]">
                  {(['drivers', 'plates'] as RankingTab[]).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setRankingTab(tab)}
                      className={`relative px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        rankingTab === tab
                          ? 'text-[#FDFEFF]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {rankingTab === tab && (
                        <motion.span
                          layoutId="ranking-tab-pill"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="absolute inset-0 rounded-md bg-[#047C94]"
                        />
                      )}
                      <span className="relative z-10">{tab === 'drivers' ? 'Por Motorista' : 'Por Placa'}</span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)]">
                  <button
                    type="button"
                    onClick={() => setRankingSort('cost')}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      rankingSort === 'cost'
                        ? 'bg-[#033744] text-[#FDFEFF]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Maior Custo
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankingSort('count')}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      rankingSort === 'count'
                        ? 'bg-[#033744] text-[#FDFEFF]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Qtd. Autos
                  </button>
                </div>
              </div>
            </div>

            {blocos.multas.total === 0 ? (
              <div className="p-5">
                <TowerEmptyState
                  compact
                  icon={<FileCheck2 className="w-6 h-6" aria-hidden="true" />}
                  title="Nenhuma multa neste período"
                  description={`Não há multas com infração entre ${periodRange}. Escolha um período maior para ver o ranking.`}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                {rankingTab === 'drivers' ? (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/45 font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        <th className="py-3 px-5">#</th>
                        <th className="py-3 px-4">Motorista</th>
                        <th className="py-3 px-4">Filial</th>
                        <th className="py-3 px-4 text-right">Multas no período</th>
                        <th className="py-3 px-4 text-right">Custo no período</th>
                        <th className="py-3 px-5 text-right">Autos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                      {driverRows.map((drv, idx) => {
                        const maxCost = driverRows.reduce((acc, r) => Math.max(acc, r.custoCents), 0);
                        const barPct = maxCost > 0 ? Math.round((drv.custoCents / maxCost) * 100) : 0;
                        return (
                          <tr key={drv.id} className="h-12 hover:bg-[var(--bg-surface-hover)]/60 transition-colors">
                            <td className="py-3 px-5 font-data text-[var(--text-muted)]">
                              {String(idx + 1).padStart(2, '0')}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => focusQueueForQuery(drv.nome)}
                                className="font-bold text-[var(--text-primary)] hover:text-[#047C94] dark:hover:text-[#68ACBF] transition-colors cursor-pointer text-left"
                              >
                                {drv.nome}
                              </button>
                              <div className="mt-1.5 w-32 h-1 rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                                <div className="h-full bg-[#047C94] rounded-full" style={{ width: `${barPct}%` }} />
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[var(--text-secondary)]">{drv.filial}</td>
                            <td className="py-3 px-4 text-right font-data text-[var(--text-primary)]">
                              {formatCount(drv.multas)}
                            </td>
                            <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                              {formatCents(drv.custoCents)}
                            </td>
                            <td className="py-3 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => focusQueueForQuery(drv.nome)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Ver autos
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {blocos.rankingMotoristas.semCondutor.multas > 0 && (
                        <tr className="h-12 bg-[var(--status-warning-bg)]/40">
                          <td className="py-3 px-5 font-data text-[var(--text-muted)]">—</td>
                          <td className="py-3 px-4 font-bold text-[var(--status-warning)]">Sem condutor</td>
                          <td className="py-3 px-4 text-[var(--text-muted)]">—</td>
                          <td className="py-3 px-4 text-right font-data text-[var(--text-primary)]">
                            {formatCount(blocos.rankingMotoristas.semCondutor.multas)}
                          </td>
                          <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                            {formatCents(blocos.rankingMotoristas.semCondutor.custoCents)}
                          </td>
                          <td className="py-3 px-5 text-right text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                            não atribuída a motorista
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/45 font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        <th className="py-3 px-5">#</th>
                        <th className="py-3 px-4">Placa Mercosul</th>
                        <th className="py-3 px-4">Veículo / Filial</th>
                        <th className="py-3 px-4">CRLV-e Digital</th>
                        <th className="py-3 px-4 text-right">Multas</th>
                        <th className="py-3 px-4 text-right">Exposição NIC</th>
                        <th className="py-3 px-4 text-right">Custo no período</th>
                        <th className="py-3 px-5 text-right">Cadastro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                      {plateRows.map((row, idx) => {
                        const crlvColor =
                          row.crlvStatus === 'critical'
                            ? 'text-[var(--status-critical)]'
                            : row.crlvStatus === 'warning'
                            ? 'text-[var(--status-warning)]'
                            : 'text-[var(--status-regular)]';
                        return (
                          <tr key={row.plate} className="h-14 hover:bg-[var(--bg-surface-hover)]/60 transition-colors">
                            <td className="py-3 px-5 font-data text-[var(--text-muted)]">
                              {String(idx + 1).padStart(2, '0')}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => focusQueueForQuery(row.plate)}
                                className="cursor-pointer hover:opacity-90 transition-opacity"
                                title={`Filtrar autos da placa ${row.plate}`}
                              >
                                <MercosulPlate plate={row.plate} size="sm" />
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-bold text-[var(--text-primary)]">{row.model}</p>
                              <p className="text-[11px] text-[var(--text-muted)]">{row.filial}</p>
                            </td>
                            <td className={`py-3 px-4 font-data font-medium ${crlvColor}`}>{row.crlvDue}</td>
                            <td className="py-3 px-4 text-right font-data text-[var(--text-primary)]">
                              {formatCount(row.multas)}
                            </td>
                            <td className="py-3 px-4 text-right font-data font-medium text-[var(--text-primary)]">
                              {row.nicExposicaoCents === 0 && row.nicSemDado > 0 ? '—' : formatCents(row.nicExposicaoCents)}
                              {row.nicSemDado > 0 && (
                                <span className="block text-[10px] font-normal text-[var(--status-warning)]">
                                  {row.nicSemDado} sem dado
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                              {formatCents(row.custoCents)}
                            </td>
                            <td className="py-3 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => onNavigateModule('crud-vehicles')}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Ver Frota
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </motion.section>
        </>
      )}
    </div>
  );
}
