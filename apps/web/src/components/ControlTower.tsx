import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import {
  ComplianceAlert,
  DriverCostRank,
  InfractionItem,
  InfractionStatus,
  MonthlyEconomyPoint,
  PlateCostRank,
  formatBRL,
  formatCountdown,
} from '../data/fleetData';
import type { ControlTowerOverviewResponse } from '../lib/apiClient';
import {
  CockpitArcGauge,
  ExecutiveSplineChart,
  OrganDonutChart,
  OrganSlice,
} from './dashboard/DashboardVisuals';
import { TacticalDossierPanel } from './dashboard/TacticalDossierPanel';
import { Button, MercosulPlate } from './ui/Primitives';
import { PetrolAtmosphere, ReticleMark } from './ui/PetrolAtmosphere';

export type DashboardNavigateTarget =
  | 'crud-vehicles'
  | 'crud-drivers'
  | 'crud-fines'
  | 'crud-users';

interface ControlTowerProps {
  company: ControlTowerOverviewResponse['company'];
  infractions: InfractionItem[];
  complianceAlerts: ComplianceAlert[];
  driverRankings: DriverCostRank[];
  plateRankings: PlateCostRank[];
  monthlyHistory: MonthlyEconomyPoint[];
  kpis: ControlTowerOverviewResponse['kpis'];
  elapsedSeconds: number;
  onSendWhatsAppLink: (infractionId: string) => void | Promise<void>;
  onBatchSendWhatsAppLinks: (infractionIds: string[]) => void | Promise<void>;
  onOpenDriverFlow: (infractionId: string) => void;
  onNavigateModule: (target: DashboardNavigateTarget) => void;
}

type QueueFilter = 'all' | InfractionStatus;
type QueueSort = 'deadline' | 'risk';
type UrgencyBucket = 'all' | '12h' | '24h' | '72h';
type PeriodRange = '30d' | '90d' | 'year';
type ComplianceFilter = 'all' | 'critical' | 'warning';
type RankingTab = 'drivers' | 'plates';

const PERIOD_CONFIG: Record<PeriodRange, { factor: number; label: string; delta: string }> = {
  '30d': { factor: 0.36, label: 'Últimos 30 dias', delta: '+14,2%' },
  '90d': { factor: 1, label: 'Últimos 90 dias', delta: '+18,4%' },
  year: { factor: 3.45, label: 'Acumulado 2026', delta: '+27,9%' },
};

const ORGAN_PALETTE: Record<string, string> = {
  'DER-SP': '#047C94',
  DNIT: '#68ACBF',
  PRF: '#10B981',
  'CET-SP': '#F59E0B',
  ARTESP: '#74A7AA',
};

export function ControlTower({
  company,
  infractions,
  complianceAlerts,
  driverRankings,
  plateRankings,
  monthlyHistory,
  kpis,
  elapsedSeconds,
  onSendWhatsAppLink,
  onBatchSendWhatsAppLinks,
  onOpenDriverFlow,
  onNavigateModule,
}: ControlTowerProps) {
  const [period, setPeriod] = useState<PeriodRange>('90d');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [queueSort, setQueueSort] = useState<QueueSort>('deadline');
  const [urgencyBucket, setUrgencyBucket] = useState<UrgencyBucket>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filialFilter, setFilialFilter] = useState<string>('Todas');
  const [selectedQueueId, setSelectedQueueId] = useState<string>(
    infractions[0]?.id ?? ''
  );

  const [complianceFilter, setComplianceFilter] = useState<ComplianceFilter>('all');
  const [complianceTriggered, setComplianceTriggered] = useState<Record<string, string>>({});

  const [rankingTab, setRankingTab] = useState<RankingTab>('drivers');
  const [rankingSort, setRankingSort] = useState<'cost' | 'count'>('cost');
  const [notifiedDrivers, setNotifiedDrivers] = useState<Record<string, boolean>>({});

  const [toastBanner, setToastBanner] = useState<{
    title: string;
    detail: string;
    openId?: string;
  } | null>(null);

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
    setSpotlight({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  const filiais = useMemo(() => {
    const unique = Array.from(new Set(infractions.map((i) => i.filial)));
    return ['Todas', ...unique];
  }, [infractions]);

  const periodConfig = PERIOD_CONFIG[period];

  const scopedInfractions = useMemo(() => {
    if (filialFilter === 'Todas') return infractions;
    return infractions.filter((i) => i.filial === filialFilter);
  }, [infractions, filialFilter]);

  // Live financial & operational telemetry (honest ROI strictly from SaveInCloud audited_savings)
  const kpiMetrics = useMemo(() => {
    const auditedSne = kpis.auditedSne;
    const auditedNic = kpis.auditedNic;
    const totalAuditedEconomy = kpis.totalAuditedEconomy;
    const sneSharePct =
      totalAuditedEconomy > 0 ? Math.round((auditedSne / totalAuditedEconomy) * 100) : 0;

    const openRiskItems = scopedInfractions.filter(
      (i) => i.status === 'pending_driver' || i.status === 'link_sent'
    );
    const pendingDispatchItems = scopedInfractions.filter(
      (i) => i.status === 'pending_driver'
    );
    const monitoredNicRisk = openRiskItems.reduce((acc, i) => acc + i.nicRiskValue, 0);
    const totalWindowNic = scopedInfractions.reduce((acc, i) => acc + i.nicRiskValue, 0);
    const protectedNicPct =
      totalWindowNic > 0
        ? Math.round(((totalWindowNic - monitoredNicRisk) / totalWindowNic) * 100)
        : 100;

    let tier12h = 0;
    let tier24h = 0;
    let tier72h = 0;
    const critical72hItems: InfractionItem[] = [];

    openRiskItems.forEach((item) => {
      const rem = Math.max(0, item.initialSecondsRemaining - elapsedSeconds);
      if (rem <= 72 * 3600) {
        critical72hItems.push(item);
        if (rem <= 12 * 3600) tier12h += 1;
        else if (rem <= 24 * 3600) tier24h += 1;
        else tier72h += 1;
      }
    });

    const nearestSeconds =
      critical72hItems.length > 0
        ? Math.min(
            ...critical72hItems.map((i) =>
              Math.max(0, i.initialSecondsRemaining - elapsedSeconds)
            )
          )
        : 0;

    const healthScore = kpis.healthScore;

    return {
      auditedSne,
      auditedNic,
      totalAuditedEconomy,
      sneSharePct,
      monitoredNicRisk,
      protectedNicPct,
      openRiskCount: openRiskItems.length,
      pendingDispatchIds: pendingDispatchItems.map((i) => i.id),
      critical72hCount: critical72hItems.length,
      tier12h,
      tier24h,
      tier72h,
      nearestSeconds,
      healthScore,
    };
  }, [scopedInfractions, infractions.length, filialFilter, elapsedSeconds, periodConfig.factor]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedInfractions
      .filter((item) => {
        if (queueFilter !== 'all' && item.status !== queueFilter) return false;
        if (urgencyBucket !== 'all') {
          const isOpen = item.status === 'pending_driver' || item.status === 'link_sent';
          if (!isOpen) return false;
          const rem = Math.max(0, item.initialSecondsRemaining - elapsedSeconds);
          if (urgencyBucket === '12h' && rem > 12 * 3600) return false;
          if (urgencyBucket === '24h' && (rem <= 12 * 3600 || rem > 24 * 3600)) return false;
          if (urgencyBucket === '72h' && (rem <= 24 * 3600 || rem > 72 * 3600)) return false;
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
        const aOpen = a.status === 'pending_driver' || a.status === 'link_sent' ? 0 : 1;
        const bOpen = b.status === 'pending_driver' || b.status === 'link_sent' ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        if (queueSort === 'risk') return b.nicRiskValue - a.nicRiskValue;
        return a.initialSecondsRemaining - b.initialSecondsRemaining;
      });
  }, [scopedInfractions, queueFilter, urgencyBucket, searchQuery, queueSort, elapsedSeconds]);

  // Keep selected dossier synchronized with visible queue
  useEffect(() => {
    if (filteredQueue.length === 0) return;
    if (!filteredQueue.some((item) => item.id === selectedQueueId)) {
      setSelectedQueueId(filteredQueue[0].id);
    }
  }, [filteredQueue, selectedQueueId]);

  const selectedInfraction = useMemo(
    () => filteredQueue.find((i) => i.id === selectedQueueId) ?? filteredQueue[0] ?? null,
    [filteredQueue, selectedQueueId]
  );

  // Branch Exposure Matrix (across all infractions so user can click to filter)
  const filialExposureRows = useMemo(() => {
    const map = new Map<
      string,
      { filial: string; totalNic: number; openCount: number; totalCount: number }
    >();
    infractions.forEach((inf) => {
      const current = map.get(inf.filial) ?? {
        filial: inf.filial,
        totalNic: 0,
        openCount: 0,
        totalCount: 0,
      };
      const isOpen = inf.status === 'pending_driver' || inf.status === 'link_sent';
      current.totalNic += inf.nicRiskValue;
      current.totalCount += 1;
      if (isOpen) current.openCount += 1;
      map.set(inf.filial, current);
    });
    return Array.from(map.values()).sort((a, b) => b.totalNic - a.totalNic);
  }, [infractions]);

  const maxFilialNic = Math.max(1, ...filialExposureRows.map((r) => r.totalNic));

  // Organ Donut Breakdown
  const organSlices: OrganSlice[] = useMemo(() => {
    const map = new Map<string, { count: number; exposure: number }>();
    scopedInfractions.forEach((inf) => {
      const shortOrgan = inf.organ.split('·')[0].trim();
      const prev = map.get(shortOrgan) ?? { count: 0, exposure: 0 };
      prev.count += 1;
      prev.exposure += inf.nicRiskValue;
      map.set(shortOrgan, prev);
    });
    return Array.from(map.entries())
      .map(([organ, stats]) => ({
        organ,
        count: stats.count,
        exposure: stats.exposure,
        color: ORGAN_PALETTE[organ] ?? '#68ACBF',
      }))
      .sort((a, b) => b.exposure - a.exposure);
  }, [scopedInfractions]);

  const filteredCompliance = useMemo(() => {
    if (complianceFilter === 'all') return complianceAlerts;
    return complianceAlerts.filter((a) => a.status === complianceFilter);
  }, [complianceAlerts, complianceFilter]);

  const sortedDrivers = useMemo(() => {
    return driverRankings
      .map((d) => ({
        ...d,
        scaledCost: d.totalCost,
        scaledSne: d.sneSaved,
        scaledCount: d.infractionsCount,
      }))
      .sort((a, b) =>
        rankingSort === 'cost' ? b.scaledCost - a.scaledCost : b.scaledCount - a.scaledCount
      );
  }, [driverRankings, rankingSort]);

  const sortedPlates = useMemo(() => {
    return plateRankings
      .map((p) => ({
        ...p,
        scaledCost: p.totalCost,
        scaledNic: p.nicAvoided,
        scaledCount: p.infractionsCount,
      }))
      .sort((a, b) =>
        rankingSort === 'cost' ? b.scaledCost - a.scaledCost : b.scaledCount - a.scaledCount
      );
  }, [plateRankings, rankingSort]);

  const handleDispatchSingle = (item: InfractionItem) => {
    onSendWhatsAppLink(item.id);
    setToastBanner({
      title: 'Link Zero-App disparado via WhatsApp',
      detail: `${item.driverName} (${item.driverPhone}) · AIT ${item.aitNumber}`,
      openId: item.id,
    });
  };

  const handleDispatchBatch = () => {
    const ids = kpiMetrics.pendingDispatchIds;
    if (ids.length === 0) return;
    onBatchSendWhatsAppLinks(ids);
    setToastBanner({
      title: `Disparo em lote concluído (${ids.length} ${ids.length === 1 ? 'auto' : 'autos'})`,
      detail: `Links Zero-App sem login enviados via WhatsApp para todos os condutores pendentes.`,
      openId: ids[0],
    });
  };

  const handleComplianceQuickAction = (
    alertId: string,
    actionLabel: 'Renovar / Baixar' | 'Avisar'
  ) => {
    const feedback =
      actionLabel === 'Avisar' ? 'Aviso WhatsApp enviado' : 'Solicitação iniciada';
    setComplianceTriggered((prev) => ({ ...prev, [alertId]: feedback }));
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

  const renderStatusText = (item: InfractionItem, remaining: number) => {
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
    const isCritical = remaining <= 12 * 3600;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
          isCritical ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
        }`}
      >
        <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
        {isCritical ? 'NIC Iminente' : 'Pendente'}
      </span>
    );
  };

  const compliancePillars = [
    { label: 'CRLV-e Digital', pct: 98.5, valueText: '98,5%', color: 'bg-[#10B981]' },
    { label: 'CNH & Toxicológico', pct: 96.2, valueText: '96,2%', color: 'bg-[#047C94]' },
    { label: 'Procuração e-CNPJ A1', pct: 78, valueText: '47d', color: 'bg-[#68ACBF]' },
  ];

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* ====================================================================
       * 1. Clean Executive Command Strip (Title + Global Controls)
       * ==================================================================== */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-[-0.025em] text-[var(--text-primary)] leading-none">
              Torre de Controle 360°
            </h1>
            <span className="font-data text-xs font-medium text-[#047C94] dark:text-[#68ACBF]">
              {periodConfig.label}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
            <span className="font-medium text-[var(--text-primary)]">
              {company.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-data">CNPJ {company.cnpj}</span>
            <span aria-hidden="true">·</span>
            <span>{company.serproAgreement}</span>
            <span aria-hidden="true">·</span>
            <span className="font-data text-[var(--text-secondary)]">
              {company.activeVehicles} veículos monitorados
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Period Switch */}
          <div
            role="group"
            aria-label="Período de análise"
            className="flex items-center gap-0.5 p-1 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)]"
          >
            {(
              [
                { id: '30d', label: '30d' },
                { id: '90d', label: '90d' },
                { id: 'year', label: '2026' },
              ] as { id: PeriodRange; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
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
                <span className="relative z-10">{opt.label}</span>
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
            className="h-9 px-3 rounded-lg text-xs font-medium bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] cursor-pointer"
          >
            {filiais.map((f) => (
              <option key={f} value={f}>
                Filial: {f}
              </option>
            ))}
          </select>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenDriverFlow(selectedInfraction?.id ?? infractions[0].id)}
          >
            <Smartphone className="w-3.5 h-3.5 text-[#68ACBF]" aria-hidden="true" />
            Zero-App
          </Button>

          {kpiMetrics.pendingDispatchIds.length > 0 && (
            <Button variant="primary" size="sm" onClick={handleDispatchBatch}>
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              Disparar Lote ({kpiMetrics.pendingDispatchIds.length})
            </Button>
          )}
        </div>
      </div>

      {/* Live Action Notification Banner */}
      <AnimatePresence>
        {toastBanner && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl glass-surface border-[#047C94]/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[var(--status-regular)] shrink-0 mt-0.5 sm:mt-0" />
              <div className="text-xs text-[var(--text-secondary)] min-w-0">
                <span className="font-bold text-[var(--text-primary)]">
                  {toastBanner.title}
                </span>{' '}
                — {toastBanner.detail}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {toastBanner.openId && (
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

      {/* ====================================================================
       * 2. SIGNATURE ASYMMETRIC EXECUTIVE HERO BENTO STAGE (Above the Fold)
       * ==================================================================== */}
      <section
        aria-label="Painel executivo de economia, risco NIC e saúde da frota"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
      >
        {/* LEFT FOCAL ANCHOR (7 cols / 6 on 2xl): Obsidian Silk Card — Economia Real Auditada + Interactive Dual-Spline */}
        <motion.article
          ref={heroCardRef}
          onMouseMove={handleHeroMouseMove}
          onMouseLeave={() => setSpotlight((s) => ({ ...s, active: false }))}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 2xl:col-span-6 relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/22 p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-[0_24px_54px_-28px_rgba(1,1,1,0.95)]"
        >
          {/* Ambient Dot Matrix + Deep Petrol Silk + Subtle Cursor Spotlight */}
          <div className="absolute inset-0 softham-dot-matrix opacity-55 pointer-events-none" />
          <PetrolAtmosphere
            variant="hero"
            className="absolute inset-y-0 right-0 w-full opacity-80"
          />
          <ReticleMark className="absolute top-4 right-4 hidden sm:block" />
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
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#9CB9C1]">
                  Economia Real Auditada (R$)
                </p>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="font-data text-3xl sm:text-[40px] font-bold tracking-[-0.03em] text-[#FDFEFF] tabular-nums leading-none">
                    {formatBRL(kpiMetrics.totalAuditedEconomy)}
                  </p>
                  <span className="font-data text-xs font-bold text-[#10B981]">
                    {periodConfig.delta} vs. ciclo anterior
                  </span>
                </div>
                <p className="mt-2 text-xs font-medium text-[#10B981]">
                  SNE resgatado em prazo crítico (≤7d) + NIC evitada
                </p>
              </div>
            </div>

            {/* Honest Audited Composition Bar (SNE ≤7d vs NIC Evitada) */}
            <div className="flex flex-col gap-1.5 pt-1">
              <div className="h-2 w-full rounded-full bg-[#010101]/70 border border-[#9CB9C1]/15 overflow-hidden flex">
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full bg-gradient-to-r from-[#047C94] to-[#68ACBF] origin-left"
                  style={{ width: `${kpiMetrics.sneSharePct}%` }}
                />
                <motion.div
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full bg-[#10B981] origin-left"
                  style={{ width: `${100 - kpiMetrics.sneSharePct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 font-data text-[11px]">
                <span className="text-[#9CB9C1]">
                  SNE ≤7d:{' '}
                  <strong className="text-[#68ACBF]">
                    {formatBRL(kpiMetrics.auditedSne)}
                  </strong>{' '}
                  ({kpiMetrics.sneSharePct}%)
                </span>
                <span className="text-[#9CB9C1]">
                  NIC evitada:{' '}
                  <strong className="text-[#10B981]">
                    {formatBRL(kpiMetrics.auditedNic)}
                  </strong>{' '}
                  ({100 - kpiMetrics.sneSharePct}%)
                </span>
              </div>
            </div>
          </div>

          {/* Embedded Interactive Cubic Spline Chart */}
          <div className="relative z-10 pt-3 border-t border-[#9CB9C1]/15">
            <ExecutiveSplineChart
              data={monthlyHistory}
              periodMultiplier={period === '30d' ? 0.52 : period === 'year' ? 1.85 : 1}
            />
          </div>
        </motion.article>

        {/* RIGHT TELEMETRY TRIAD (5 cols): Health Cockpit Dial + NIC Risk + 72h Critical Clock */}
        <div className="lg:col-span-5 2xl:col-span-6 flex flex-col gap-4 justify-between">
          {/* Top Card: Índice de Saúde da Frota (Calibrated 220° Cockpit Gauge) */}
          <motion.article
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.34, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl glass-surface glass-kpi-sheen p-5 flex flex-col sm:flex-row items-center gap-5"
          >
            <CockpitArcGauge score={kpiMetrics.healthScore} />

            <div className="flex-1 w-full flex flex-col gap-2.5 min-w-0">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Índice de Saúde da Frota (0–100)
                </p>
                <p className="mt-0.5 text-xs font-medium text-[var(--status-regular)]">
                  Regular · meta CONTRAN ≥ 80
                </p>
              </div>

              <div className="flex flex-col gap-2">
                {compliancePillars.map((pillar) => (
                  <div key={pillar.label} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">{pillar.label}</span>
                      <span className="font-data font-bold text-[var(--text-primary)]">
                        {pillar.valueText}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pillar.color}`}
                        style={{ width: `${pillar.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </motion.article>

          {/* Bottom 2-Up Precision Cards: Risco NIC Monitorado + Prazos Críticos 72h */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            {/* Risco NIC Monitorado (R$) */}
            <motion.article
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, delay: 0.11, ease: [0.16, 1, 0.3, 1] }}
              className={`rounded-2xl glass-surface glass-kpi-sheen p-5 flex flex-col justify-between gap-3 transition-colors ${
                kpiMetrics.monitoredNicRisk > 3000
                  ? 'hover:border-[var(--status-critical-border)]'
                  : 'hover:border-[var(--status-warning-border)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    Risco NIC Monitorado (R$)
                  </p>
                </div>
                <p className="mt-2 font-data text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
                  {formatBRL(kpiMetrics.monitoredNicRisk)}
                </p>

                <div className="mt-3 flex flex-col gap-1">
                  <div className="h-1.5 w-full rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#047C94] to-[#10B981] transition-all duration-300"
                      style={{ width: `${Math.max(5, kpiMetrics.protectedNicPct)}%` }}
                    />
                  </div>
                  <span className="font-data text-[10px] text-[var(--text-muted)]">
                    {kpiMetrics.protectedNicPct}% da exposição protegida
                  </span>
                </div>
              </div>

              <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-0.5">
                <p
                  className={`text-xs font-medium leading-snug ${
                    kpiMetrics.monitoredNicRisk > 3000
                      ? 'text-[var(--status-critical)]'
                      : 'text-[var(--status-warning)]'
                  }`}
                >
                  {kpiMetrics.openRiskCount > 0
                    ? `${kpiMetrics.openRiskCount} autos sem indicação protocolada`
                    : 'Zero exposição NIC em aberto'}
                </p>
                <p className="font-data text-[11px] text-[var(--text-muted)]">
                  Exposição Art. 257 §8º CTB
                </p>
              </div>
            </motion.article>

            {/* Prazos Críticos 72h (Interactive Tier Selector) */}
            <motion.article
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl glass-surface glass-kpi-sheen p-5 flex flex-col justify-between gap-3 hover:border-[var(--status-warning-border)] transition-colors"
            >
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  Prazos Críticos 72h
                </p>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <p className="font-data text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
                    {String(kpiMetrics.critical72hCount).padStart(2, '0')}
                  </p>
                  {kpiMetrics.critical72hCount > 0 && (
                    <span className="font-data text-xs font-bold text-[var(--status-critical)] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {formatCountdown(kpiMetrics.nearestSeconds)}
                    </span>
                  )}
                </div>

                {/* Clickable 3-tier Urgency Filter Buttons */}
                <div
                  className="mt-3 grid grid-cols-3 gap-1.5"
                  role="group"
                  aria-label="Filtrar fila por faixa de urgência"
                >
                  {(
                    [
                      { id: '12h', label: '≤12h', count: kpiMetrics.tier12h, critical: true },
                      { id: '24h', label: '24h', count: kpiMetrics.tier24h, critical: false },
                      { id: '72h', label: '72h', count: kpiMetrics.tier72h, critical: false },
                    ] as const
                  ).map((tier) => {
                    const active = urgencyBucket === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => toggleUrgencyBucket(tier.id)}
                        className={`py-1 px-1.5 rounded-md font-data text-[10px] font-bold border text-center transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#047C94] text-[#FDFEFF] border-[#68ACBF]'
                            : tier.critical && tier.count > 0
                            ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)] hover:border-[var(--status-critical)]'
                            : 'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {tier.label} · {tier.count}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-col gap-0.5">
                <p
                  className={`text-xs font-medium leading-snug ${
                    kpiMetrics.critical72hCount > 0
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--status-regular)]'
                  }`}
                >
                  {kpiMetrics.critical72hCount > 0
                    ? 'Autos exigindo indicação imediata'
                    : 'Prazos de 72h resolvidos'}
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
       * 3. TACTICAL SPLIT-PANE COCKPIT — Fila de Urgência 72h + Dossiê Live
       * ==================================================================== */}
      <motion.section
        id="fila-urgencia-72h"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
        aria-label="Cockpit tático da Fila de Urgência 72h"
        className="rounded-2xl glass-surface overflow-hidden"
      >
        {/* Cockpit Toolbar */}
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col gap-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Fila de Urgência 72h — Cockpit de Indicação & SNE
                </h2>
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
                Selecione um auto à esquerda para simular o impacto NIC ao vivo e disparar o link sem login no WhatsApp.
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
        </div>

        {/* Master-Detail Split Grid */}
        {filteredQueue.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center gap-3">
            <FileCheck2 className="w-8 h-8 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              Nenhum auto encontrado para o filtro atual
            </p>
            <p className="text-xs text-[var(--text-muted)] max-w-sm">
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
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* LEFT MASTER LIST (7 cols / 8 on 2xl) */}
            <div className="lg:col-span-7 2xl:col-span-8 divide-y divide-[var(--border-subtle)] lg:border-r lg:border-[var(--border-subtle)]">
              {filteredQueue.map((item) => {
                const remaining = Math.max(0, item.initialSecondsRemaining - elapsedSeconds);
                const isResolved = item.status === 'driver_confirmed';
                const isCriticalClock = !isResolved && remaining <= 12 * 3600;
                const isSelected = selectedInfraction?.id === item.id;
                const urgencyPct = isResolved
                  ? 100
                  : Math.max(6, Math.min(100, Math.round((remaining / (72 * 3600)) * 100)));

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
                            <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {item.driverName}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)] whitespace-nowrap">
                              {item.suggestionSource}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">
                            <span className="font-data text-[var(--text-primary)]">
                              {item.ctbArticle}
                            </span>{' '}
                            — {item.description}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                            <span className="font-data">{item.aitNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.filial}</span>
                            <span aria-hidden="true">·</span>
                            {renderStatusText(item, remaining)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="text-left sm:text-right min-w-[108px]">
                          {isResolved ? (
                            <p className="font-data text-[11px] font-bold text-[var(--status-regular)]">
                              NIC Protegido
                            </p>
                          ) : (
                            <>
                              <p
                                className={`font-data text-xs font-bold flex items-center sm:justify-end gap-1 ${
                                  isCriticalClock
                                    ? 'text-[var(--status-critical)]'
                                    : 'text-[var(--status-warning)]'
                                }`}
                              >
                                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                {formatCountdown(remaining)}
                              </p>
                              <div className="mt-1 w-full h-1 rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    isCriticalClock
                                      ? 'bg-[var(--status-critical)]'
                                      : 'bg-[var(--status-warning)]'
                                  }`}
                                  style={{ width: `${urgencyPct}%` }}
                                />
                              </div>
                            </>
                          )}
                        </div>

                        <div className="text-right min-w-[82px]">
                          <p className="text-[10px] text-[var(--text-muted)]">
                            NIC ({item.nicMultiplier}x)
                          </p>
                          <p
                            className={`font-data text-xs font-bold ${
                              isResolved
                                ? 'line-through text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {formatBRL(item.nicRiskValue)}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Locked Single-Line Row Action Strip */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]/65">
                      <div className="flex items-center gap-2 text-[11px] whitespace-nowrap min-w-0 overflow-hidden">
                        <span className="text-[var(--text-muted)]">
                          Base{' '}
                          <strong className="font-data text-[var(--text-secondary)]">
                            {formatBRL(item.originalValue)}
                          </strong>
                        </span>
                        <span className="text-[var(--text-muted)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[var(--status-regular)] font-medium">
                          SNE{' '}
                          <strong className="font-data">{formatBRL(item.sne40Value)}</strong>
                        </span>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0 flex-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => onOpenDriverFlow(item.id)}
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          Abrir Zero-App
                        </Button>
                        {!isResolved && (
                          <Button
                            variant={
                              item.status === 'pending_driver' ? 'primary' : 'secondary'
                            }
                            size="sm"
                            className="h-7 px-2.5 text-[11px]"
                            onClick={() => handleDispatchSingle(item)}
                          >
                            <Send className="w-3 h-3" aria-hidden="true" />
                            {item.status === 'link_sent'
                              ? 'Reenviar Link'
                              : 'Enviar Link ao Motorista'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* RIGHT LIVE TACTICAL DOSSIER (5 cols / 4 on 2xl) */}
            <div className="lg:col-span-5 2xl:col-span-4 bg-[var(--bg-surface-elevated)]/25">
              <div className="lg:sticky lg:top-20">
                <TacticalDossierPanel
                  item={selectedInfraction}
                  elapsedSeconds={elapsedSeconds}
                  onSendWhatsAppLink={handleDispatchSingle}
                  onOpenDriverFlow={onOpenDriverFlow}
                />
              </div>
            </div>
          </div>
        )}
      </motion.section>

      {/* ====================================================================
       * 4. INTELLIGENCE ROW: Regional Exposure & Organs (7 cols) + Compliance (5 cols)
       * ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Regional Filial Exposure Matrix + Autuador Organ Ring */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Pressão por filial e órgão autuador"
          className="lg:col-span-7 rounded-2xl glass-surface p-5 flex flex-col justify-between gap-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3.5 border-b border-[var(--border-subtle)]">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Radar de Exposição NIC — Filiais & Órgãos Autuadores
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Clique em qualquer filial para filtrar toda a Torre de Controle instantaneamente.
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

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center flex-1">
            {/* Filial Clickable Bars (6 cols) */}
            <div className="lg:col-span-6 flex flex-col gap-3">
              {filialExposureRows.map((row) => {
                const pct = Math.round((row.totalNic / maxFilialNic) * 100);
                const isActive = filialFilter === row.filial;
                return (
                  <button
                    key={row.filial}
                    type="button"
                    onClick={() =>
                      setFilialFilter((prev) => (prev === row.filial ? 'Todas' : row.filial))
                    }
                    className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#033744]/25 border-[#68ACBF]/55'
                        : 'bg-[var(--bg-surface-elevated)]/40 border-transparent hover:border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--text-primary)] truncate">
                        {row.filial}
                      </span>
                      <span className="font-data font-bold text-[var(--text-primary)] shrink-0">
                        {formatBRL(row.totalNic)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isActive
                            ? 'bg-[#68ACBF]'
                            : row.openCount > 0
                            ? 'bg-[#047C94]'
                            : 'bg-[#10B981]'
                        }`}
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                    <p className="mt-1 font-data text-[10px] text-[var(--text-muted)]">
                      {row.openCount} em aberto · {row.totalCount}{' '}
                      {row.totalCount === 1 ? 'auto' : 'autos'} na janela
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Interactive Organ Donut (6 cols) */}
            <div className="lg:col-span-6 lg:pl-4 lg:border-l lg:border-[var(--border-subtle)]">
              <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] mb-3">
                Distribuição por Órgão Autuador
              </p>
              <OrganDonutChart slices={organSlices} />
            </div>
          </div>
        </motion.section>

        {/* Compliance Documental CONTRAN (5 cols) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Compliance documental CONTRAN"
          className="lg:col-span-5 rounded-2xl glass-surface overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    Compliance Documental
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    CRLV-e, CNH e procuração e-CNPJ A1
                  </p>
                </div>
                <span className="font-data text-xs font-bold text-[var(--status-regular)]">
                  99,1% regular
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
                <span className="font-data text-[11px] text-[var(--text-muted)]">
                  342 veículos
                </span>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredCompliance.map((alert) => {
                const triggeredMsg = complianceTriggered[alert.id];
                const statusColor =
                  alert.status === 'critical'
                    ? 'text-[var(--status-critical)]'
                    : alert.status === 'warning'
                    ? 'text-[var(--status-warning)]'
                    : 'text-[var(--status-regular)]';
                const statusLabel =
                  alert.daysRemaining < 0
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
                        <p className="mt-0.5 font-data text-[11px] text-[var(--text-muted)]">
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
                      <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                        {alert.detail}
                      </p>
                      {triggeredMsg ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-regular)] whitespace-nowrap shrink-0">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          {triggeredMsg}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleComplianceQuickAction(alert.id, alert.actionLabel)
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {alert.actionLabel === 'Avisar' ? (
                            <Bell className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Download className="w-3 h-3" aria-hidden="true" />
                          )}
                          {alert.actionLabel}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/40 flex items-center justify-between text-[11px]">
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
       * 5. CONSOLIDADO DE RISCO — Ranking de Custo (Motoristas & Placas)
       * ==================================================================== */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
        id="ranking-completo"
        aria-label="Ranking completo de custo de infração"
        className="rounded-2xl glass-surface overflow-hidden"
      >
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Ranking de Custo de Infração — Motoristas & Placas
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Consolidado ({periodConfig.label.toLowerCase()}) — clique no nome ou placa para filtrar os autos na fila 72h.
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
                  <span className="relative z-10">
                    {tab === 'drivers' ? 'Por Motorista' : 'Por Placa'}
                  </span>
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

        <div className="overflow-x-auto">
          {rankingTab === 'drivers' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/45 font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  <th className="py-3 px-5">#</th>
                  <th className="py-3 px-4">Motorista</th>
                  <th className="py-3 px-4">Filial</th>
                  <th className="py-3 px-4 text-right">CNH / Pontos</th>
                  <th className="py-3 px-4 text-right">Infrações</th>
                  <th className="py-3 px-4 text-right">No Prazo</th>
                  <th className="py-3 px-4 text-right">SNE Resgatado</th>
                  <th className="py-3 px-4 text-right">Custo Total</th>
                  <th className="py-3 px-5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {sortedDrivers.map((drv, idx) => {
                  const maxCost = sortedDrivers[0]?.scaledCost || 1;
                  const barPct = Math.round((drv.scaledCost / maxCost) * 100);
                  const ptsColor =
                    drv.cnhPoints >= 25
                      ? 'text-[var(--status-critical)]'
                      : drv.cnhPoints >= 18
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--text-primary)]';
                  const isNotified = Boolean(notifiedDrivers[drv.id]);

                  return (
                    <tr
                      key={drv.id}
                      className="h-12 hover:bg-[var(--bg-surface-hover)]/60 transition-colors"
                    >
                      <td className="py-3 px-5 font-data text-[var(--text-muted)]">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => focusQueueForQuery(drv.name)}
                          className="font-bold text-[var(--text-primary)] hover:text-[#047C94] dark:hover:text-[#68ACBF] transition-colors cursor-pointer text-left"
                        >
                          {drv.name}
                        </button>
                        <div className="mt-1.5 w-32 h-1 rounded-full bg-[var(--bg-surface-elevated)] overflow-hidden">
                          <div
                            className="h-full bg-[#047C94] rounded-full"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">{drv.filial}</td>
                      <td className={`py-3 px-4 text-right font-data font-bold ${ptsColor}`}>
                        Cat. {drv.cnhCategory} · {drv.cnhPoints} pts
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--text-primary)]">
                        {drv.scaledCount}
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--text-secondary)]">
                        {drv.onTimeRate}%
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--status-regular)] font-medium">
                        {formatBRL(drv.scaledSne)}
                      </td>
                      <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                        {formatBRL(drv.scaledCost)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {isNotified ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-regular)] whitespace-nowrap">
                            <Check className="w-3 h-3" aria-hidden="true" />
                            Alertado
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setNotifiedDrivers((prev) => ({ ...prev, [drv.id]: true }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline whitespace-nowrap cursor-pointer"
                          >
                            <Bell className="w-3 h-3" aria-hidden="true" />
                            Alertar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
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
                  <th className="py-3 px-4 text-right">Infrações</th>
                  <th className="py-3 px-4 text-right">NIC Evitada</th>
                  <th className="py-3 px-4 text-right">Custo Total</th>
                  <th className="py-3 px-5 text-right">Cadastro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {sortedPlates.map((row, idx) => {
                  const crlvColor =
                    row.crlvStatus === 'critical'
                      ? 'text-[var(--status-critical)]'
                      : row.crlvStatus === 'warning'
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--status-regular)]';

                  return (
                    <tr
                      key={row.id}
                      className="h-14 hover:bg-[var(--bg-surface-hover)]/60 transition-colors"
                    >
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
                      <td className={`py-3 px-4 font-data font-medium ${crlvColor}`}>
                        {row.crlvDue}
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--text-primary)]">
                        {row.scaledCount}
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--status-regular)] font-medium">
                        {formatBRL(row.scaledNic)}
                      </td>
                      <td className="py-3 px-4 text-right font-data font-bold text-[var(--text-primary)]">
                        {formatBRL(row.scaledCost)}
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
      </motion.section>
    </div>
  );
}
