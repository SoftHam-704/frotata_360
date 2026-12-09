import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Plus,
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
import type {
  ControlTowerDriver,
  ControlTowerOverviewResponse,
  ControlTowerVehicle,
} from '../lib/apiClient';
import { Button, KpiCard, MercosulPlate } from './ui/Primitives';
import { PetrolAtmosphere, ReticleMark } from './ui/PetrolAtmosphere';

interface ControlTowerProps {
  company: ControlTowerOverviewResponse['company'];
  infractions: InfractionItem[];
  complianceAlerts: ComplianceAlert[];
  driverRankings: DriverCostRank[];
  plateRankings: PlateCostRank[];
  monthlyHistory: MonthlyEconomyPoint[];
  kpis: ControlTowerOverviewResponse['kpis'];
  vehicles: ControlTowerVehicle[];
  drivers: ControlTowerDriver[];
  elapsedSeconds: number;
  onSendWhatsAppLink: (infractionId: string) => void | Promise<void>;
  onOpenDriverFlow: (infractionId: string) => void;
  onCreateVehicle: (payload: {
    plate: string;
    renavam: string;
    uf: string;
    modelName: string;
    crlvExpiresAt?: string;
  }) => Promise<void>;
  onCreateDriver: (payload: {
    name: string;
    cpf: string;
    cnhNumber: string;
    cnhCategory: string;
    cnhExpiresAt: string;
    phoneWhatsapp?: string;
  }) => Promise<void>;
  onCreateFine: (payload: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string;
    infractionCode?: string;
    description: string;
    originalAmountCents: number;
    driverId?: string | null;
  }) => Promise<void>;
}

type QueueFilter = 'all' | InfractionStatus;
type RankingTab = 'drivers' | 'plates';

function FleetHealthGauge({ score }: { score: number }) {
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 80
      ? 'var(--status-regular)'
      : clamped >= 60
      ? 'var(--status-warning)'
      : 'var(--status-critical)';

  return (
    <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
      <svg className="w-14 h-14 -rotate-90" viewBox="0 0 60 60" aria-hidden="true">
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="5"
        />
        <motion.circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: 'drop-shadow(0 0 6px rgba(16, 185, 129, 0.38))' }}
        />
      </svg>
      <span className="absolute font-data text-xs font-bold text-[var(--text-primary)]">
        {clamped}
      </span>
    </div>
  );
}

export function ControlTower({
  company,
  infractions,
  complianceAlerts,
  driverRankings,
  plateRankings,
  monthlyHistory,
  kpis,
  vehicles,
  drivers,
  elapsedSeconds,
  onSendWhatsAppLink,
  onOpenDriverFlow,
  onCreateVehicle,
  onCreateDriver,
  onCreateFine,
}: ControlTowerProps) {
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filialFilter, setFilialFilter] = useState<string>('Todas');
  const [rankingTab, setRankingTab] = useState<RankingTab>('drivers');
  const [compactRankingTab, setCompactRankingTab] = useState<RankingTab>('drivers');
  const [rankingSort, setRankingSort] = useState<'cost' | 'count'>('cost');
  const [dispatchToast, setDispatchToast] = useState<InfractionItem | null>(null);
  const [complianceTriggered, setComplianceTriggered] = useState<Record<string, string>>({});

  // Modal de Cadastro Rapido (gravacao real no PostgreSQL SaveInCloud)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createTab, setCreateTab] = useState<'vehicle' | 'driver' | 'fine'>('vehicle');
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  const [vehPlate, setVehPlate] = useState('');
  const [vehRenavam, setVehRenavam] = useState('');
  const [vehUf, setVehUf] = useState('SP');
  const [vehModel, setVehModel] = useState('');
  const [drvName, setDrvName] = useState('');
  const [drvCpf, setDrvCpf] = useState('');
  const [drvCnh, setDrvCnh] = useState('');
  const [drvCat, setDrvCat] = useState('AE');
  const [drvCnhExp, setDrvCnhExp] = useState('2027-12-31');
  const [drvPhone, setDrvPhone] = useState('');
  const [finePlate, setFinePlate] = useState('');
  const [fineAit, setFineAit] = useState('');
  const [fineAgency, setFineAgency] = useState('PRF · Polícia Rodoviária Federal');
  const [fineDesc, setFineDesc] = useState('');
  const [fineAmount, setFineAmount] = useState('195.23');
  const [fineDriverId, setFineDriverId] = useState('');

  const filiais = useMemo(() => {
    const unique = Array.from(new Set(infractions.map((i) => i.filial)));
    return ['Todas', ...unique];
  }, [infractions]);

  const kpiMetrics = useMemo(() => {
    const openRiskItems = infractions.filter(
      (i) => i.status === 'pending_driver' || i.status === 'link_sent'
    );
    const critical72hItems = openRiskItems.filter(
      (i) => i.initialSecondsRemaining - elapsedSeconds <= 72 * 3600
    );
    const nearestSeconds =
      critical72hItems.length > 0
        ? Math.min(
            ...critical72hItems.map((i) =>
              Math.max(0, i.initialSecondsRemaining - elapsedSeconds)
            )
          )
        : 0;

    return {
      auditedSne: kpis.auditedSne,
      auditedNic: kpis.auditedNic,
      totalAuditedEconomy: kpis.totalAuditedEconomy,
      monitoredNicRisk: kpis.monitoredNicRisk,
      openRiskCount: openRiskItems.length,
      critical72hCount: critical72hItems.length,
      nearestSeconds,
      healthScore: kpis.healthScore,
    };
  }, [infractions, elapsedSeconds, kpis]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return infractions
      .filter((item) => {
        if (queueFilter !== 'all' && item.status !== queueFilter) return false;
        if (filialFilter !== 'Todas' && item.filial !== filialFilter) return false;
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
        return a.initialSecondsRemaining - b.initialSecondsRemaining;
      });
  }, [infractions, queueFilter, filialFilter, searchQuery]);

  const sortedDrivers = useMemo(() => {
    return [...driverRankings].sort((a, b) =>
      rankingSort === 'cost' ? b.totalCost - a.totalCost : b.infractionsCount - a.infractionsCount
    );
  }, [driverRankings, rankingSort]);

  const sortedPlates = useMemo(() => {
    return [...plateRankings].sort((a, b) =>
      rankingSort === 'cost' ? b.totalCost - a.totalCost : b.infractionsCount - a.infractionsCount
    );
  }, [plateRankings, rankingSort]);

  const handleDispatch = (item: InfractionItem) => {
    void onSendWhatsAppLink(item.id);
    setDispatchToast(item);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    setCreateSaving(true);
    try {
      if (createTab === 'vehicle') {
        await onCreateVehicle({
          plate: vehPlate,
          renavam: vehRenavam,
          uf: vehUf,
          modelName: vehModel,
        });
        setVehPlate('');
        setVehRenavam('');
        setVehModel('');
      } else if (createTab === 'driver') {
        await onCreateDriver({
          name: drvName,
          cpf: drvCpf,
          cnhNumber: drvCnh,
          cnhCategory: drvCat,
          cnhExpiresAt: drvCnhExp,
          phoneWhatsapp: drvPhone,
        });
        setDrvName('');
        setDrvCpf('');
        setDrvCnh('');
        setDrvPhone('');
      } else {
        const cents = Math.round(Number(fineAmount.replace(',', '.')) * 100);
        await onCreateFine({
          plate: finePlate || vehicles[0]?.plate || '',
          aitNumber: fineAit,
          issuingAgency: fineAgency,
          description: fineDesc,
          originalAmountCents: Number.isFinite(cents) ? cents : 19523,
          driverId: fineDriverId || null,
        });
        setFineAit('');
        setFineDesc('');
      }
      setCreateModalOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Erro ao salvar no banco de dados.');
    } finally {
      setCreateSaving(false);
    }
  };

  const handleComplianceQuickAction = (
    alertId: string,
    actionLabel: 'Renovar / Baixar' | 'Avisar'
  ) => {
    const feedback =
      actionLabel === 'Avisar' ? 'Aviso WhatsApp enviado' : 'Solicitação iniciada';
    setComplianceTriggered((prev) => ({ ...prev, [alertId]: feedback }));
  };

  const maxChartTotal = Math.max(
    1,
    ...monthlyHistory.map((m) => m.sneSaved + m.nicAvoided)
  );

  const renderStatusText = (item: InfractionItem, remaining: number) => {
    if (item.status === 'driver_confirmed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-regular)] whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Indicação Confirmada
        </span>
      );
    }
    if (item.status === 'contested') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-warning)] whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Contestação Aberta
        </span>
      );
    }
    if (item.status === 'link_sent') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047C94] dark:text-[#68ACBF] whitespace-nowrap">
          <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Link Enviado
        </span>
      );
    }
    const isCritical = remaining <= 12 * 3600;
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
          isCritical ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
        }`}
      >
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {isCritical ? 'Risco NIC Iminente' : 'Aguardando Condutor'}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Executive Obsidian Atmospheric Command Header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
        className="relative rounded-2xl overflow-hidden bg-[#0C1114] border border-[#9CB9C1]/20 px-5 py-5 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-[0_18px_42px_-24px_rgba(1,1,1,0.9)]"
      >
        <div className="absolute inset-0 softham-dot-matrix opacity-70 pointer-events-none" />
        <PetrolAtmosphere
          variant="hero"
          className="absolute inset-y-0 right-0 w-full lg:w-3/4 opacity-90"
        />
        <ReticleMark className="absolute top-3.5 right-4 hidden sm:block" />

        <div className="relative z-10">
          <h1 className="text-2xl font-bold tracking-tight text-[#FDFEFF]">
            Torre de Controle 360°
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#9CB9C1]">
            <span className="font-medium text-[#FDFEFF]/90">
              {company.name}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-data">CNPJ {company.cnpj}</span>
            <span aria-hidden="true">·</span>
            <span>{company.serproAgreement}</span>
            <span aria-hidden="true">·</span>
            <span className="font-data text-[#68ACBF]">
              {company.activeVehicles} veículos monitorados
            </span>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2.5">
          <label htmlFor="filial-select" className="sr-only">
            Filtrar por filial
          </label>
          <select
            id="filial-select"
            value={filialFilter}
            onChange={(e) => setFilialFilter(e.target.value)}
            className="h-9 px-3 rounded-lg text-xs font-medium bg-[#0C1114]/80 backdrop-blur-md text-[#FDFEFF] border border-[#9CB9C1]/25 hover:border-[#68ACBF]/60 focus:outline-none focus:border-[#68ACBF] cursor-pointer"
          >
            {filiais.map((f) => (
              <option key={f} value={f} className="bg-[#0C1114] text-[#FDFEFF]">
                Filial: {f}
              </option>
            ))}
          </select>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setCreateError('');
              setCreateModalOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Novo Cadastro
          </Button>

          <Button
            variant="primary"
            size="sm"
            disabled={infractions.length === 0}
            onClick={() => infractions[0] && onOpenDriverFlow(infractions[0].id)}
          >
            <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
            Simular Fluxo Zero-App
          </Button>
        </div>
      </motion.div>

      {/* Dispatch Notification Banner */}
      <AnimatePresence>
        {dispatchToast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl glass-surface border-[#047C94]/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[var(--status-regular)] shrink-0 mt-0.5 sm:mt-0" />
              <div className="text-xs text-[var(--text-secondary)] min-w-0">
                <span className="font-bold text-[var(--text-primary)]">
                  Link Zero-App disparado via WhatsApp
                </span>{' '}
                para{' '}
                <span className="font-medium text-[var(--text-primary)]">
                  {dispatchToast.driverName}
                </span>{' '}
                <span className="font-data">({dispatchToast.driverPhone})</span> · AIT{' '}
                <span className="font-data">{dispatchToast.aitNumber}</span>.
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const id = dispatchToast.id;
                  setDispatchToast(null);
                  onOpenDriverFlow(id);
                }}
              >
                Abrir Tela do Motorista
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
              <button
                type="button"
                onClick={() => setDispatchToast(null)}
                aria-label="Fechar aviso"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4 Executive KPI Cards — Zero truncation, concise & financially honest */}
      <section
        aria-label="Indicadores executivos principais"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        <KpiCard
          index={0}
          title="Economia Real Auditada (R$)"
          value={formatBRL(kpiMetrics.totalAuditedEconomy)}
          subtitle="SNE resgatado em prazo crítico (≤7d) + NIC evitada"
          detailLine={`SNE ≤7d ${formatBRL(kpiMetrics.auditedSne)} · NIC ${formatBRL(kpiMetrics.auditedNic)}`}
          accentTone="regular"
        />

        <KpiCard
          index={1}
          title="Risco NIC Monitorado (R$)"
          value={formatBRL(kpiMetrics.monitoredNicRisk)}
          subtitle={
            kpiMetrics.openRiskCount > 0
              ? `${kpiMetrics.openRiskCount} autos sem indicação protocolada`
              : 'Zero exposição NIC em aberto'
          }
          detailLine="Exposição Art. 257 §8º CTB"
          accentTone={kpiMetrics.monitoredNicRisk > 3000 ? 'critical' : 'warning'}
        />

        <KpiCard
          index={2}
          title="Prazos Críticos 72h"
          value={String(kpiMetrics.critical72hCount).padStart(2, '0')}
          subtitle={
            kpiMetrics.critical72hCount > 0
              ? 'Autos exigindo indicação imediata'
              : 'Prazos de 72h resolvidos'
          }
          detailLine={
            kpiMetrics.critical72hCount > 0
              ? `Menor prazo: ${formatCountdown(kpiMetrics.nearestSeconds)}`
              : 'Próximo vencimento acima de 72h'
          }
          accentTone={kpiMetrics.critical72hCount > 0 ? 'warning' : 'regular'}
        />

        <KpiCard
          index={3}
          title="Índice de Saúde da Frota (0–100)"
          value={`${kpiMetrics.healthScore} / 100`}
          subtitle="Regular · meta CONTRAN ≥ 80"
          detailLine="CRLV-e 98,5% · CNH 96,2% · e-CNPJ 47d"
          accentTone="regular"
          rightVisual={<FleetHealthGauge score={kpiMetrics.healthScore} />}
        />
      </section>

      {/* Main Operational Split: 72h Urgency Queue (8 cols) + Compliance, Compact Ranking & Trend (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Fila de Urgência 72h */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Fila de Urgência 72h"
          className="xl:col-span-8 rounded-xl glass-surface overflow-hidden"
        >
          <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Fila de Urgência 72h — Indicação de Condutor & SNE
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Dispare o link sem login no WhatsApp do condutor sugerido para travar a multa NIC.
                </p>
              </div>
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
            </div>

            {/* Segmented Filter Controls */}
            <div
              role="tablist"
              aria-label="Filtrar fila por status"
              className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)] w-fit max-w-full overflow-x-auto"
            >
              {(
                [
                  { id: 'all', label: `Todos (${infractions.length})` },
                  {
                    id: 'pending_driver',
                    label: `Pendentes (${infractions.filter((i) => i.status === 'pending_driver').length})`,
                  },
                  {
                    id: 'link_sent',
                    label: `Link Enviado (${infractions.filter((i) => i.status === 'link_sent').length})`,
                  },
                  {
                    id: 'driver_confirmed',
                    label: `Confirmados (${infractions.filter((i) => i.status === 'driver_confirmed').length})`,
                  },
                  {
                    id: 'contested',
                    label: `Contestados (${infractions.filter((i) => i.status === 'contested').length})`,
                  },
                ] as { id: QueueFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={queueFilter === tab.id}
                  onClick={() => setQueueFilter(tab.id)}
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
          </div>

          {filteredQueue.length === 0 ? (
            <div className="p-10 text-center flex flex-col items-center gap-3">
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
                  setSearchQuery('');
                  setFilialFilter('Todas');
                }}
              >
                Limpar filtros
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              <AnimatePresence initial={false}>
                {filteredQueue.map((item) => {
                  const remaining = Math.max(0, item.initialSecondsRemaining - elapsedSeconds);
                  const isResolved = item.status === 'driver_confirmed';
                  const isCriticalClock = !isResolved && remaining <= 12 * 3600;

                  return (
                    <motion.div
                      layout
                      key={item.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="p-4 sm:px-5 hover:bg-[var(--bg-surface-hover)]/55 transition-colors flex flex-col gap-3"
                    >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      {/* Left: Plate + Driver, Origin Badge & Infraction Context */}
                      <div className="flex items-start gap-3.5 min-w-0">
                        <MercosulPlate plate={item.plate} size="sm" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[var(--text-primary)]">
                              {item.driverName}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)] whitespace-nowrap">
                              {item.suggestionSource}
                            </span>
                            <span className="text-xs text-[var(--text-muted)] hidden sm:inline" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-xs text-[var(--text-muted)]">
                              {item.vehicleModel} · {item.filial}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-[var(--text-secondary)] line-clamp-1">
                            <span className="font-data text-[var(--text-primary)]">
                              {item.ctbArticle}
                            </span>{' '}
                            — {item.description}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
                            <span className="font-data">{item.aitNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.dateTime}</span>
                            <span aria-hidden="true">·</span>
                            {renderStatusText(item, remaining)}
                          </div>
                        </div>
                      </div>

                      {/* Right: Countdown + Financial Risk */}
                      <div className="flex items-center justify-between md:justify-end gap-5 shrink-0 pl-0 md:pl-3">
                        <div className="text-left md:text-right">
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {isResolved ? 'Protocolo SERPRO' : 'Prazo NIC restante'}
                          </p>
                          {isResolved ? (
                            <p className="font-data text-xs font-bold text-[var(--status-regular)] mt-0.5">
                              {item.protocolNumber}
                            </p>
                          ) : (
                            <p
                              className={`font-data text-sm font-bold mt-0.5 flex items-center md:justify-end gap-1.5 ${
                                isCriticalClock
                                  ? 'text-[var(--status-critical)]'
                                  : 'text-[var(--status-warning)]'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              {formatCountdown(remaining)}
                            </p>
                          )}
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] text-[var(--text-muted)]">
                            Risco NIC ({item.nicMultiplier}x)
                          </p>
                          <p
                            className={`font-data text-sm font-bold mt-0.5 ${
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

                    {/* Locked Single-Line Action Footer (zero wrap on desktop) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-[var(--border-subtle)]/70">
                      <div className="flex items-center gap-2 text-xs whitespace-nowrap min-w-0 overflow-hidden">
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
                        {item.linkSentAt && item.status === 'link_sent' && (
                          <>
                            <span className="text-[var(--text-muted)] hidden md:inline" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[var(--text-muted)] font-data hidden md:inline">
                              Env. {item.linkSentAt}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-nowrap justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2.5 text-xs"
                          onClick={() => onOpenDriverFlow(item.id)}
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          Abrir Zero-App
                        </Button>
                        {item.status !== 'driver_confirmed' && (
                          <Button
                            variant={item.status === 'pending_driver' ? 'primary' : 'secondary'}
                            size="sm"
                            className="h-8 px-3 text-xs"
                            onClick={() => handleDispatch(item)}
                          >
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            {item.status === 'link_sent'
                              ? 'Reenviar Link ao Motorista'
                              : 'Enviar Link ao Motorista'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            </div>
          )}
        </motion.section>

        {/* Right Column: Compliance Documental + Compact Ranking + Economia Mensal */}
        <aside className="xl:col-span-4 flex flex-col gap-5">
          {/* Compliance Documental CONTRAN with Quick Action per Alert */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Compliance documental"
            className="rounded-xl glass-surface overflow-hidden"
          >
            <div className="p-4 sm:px-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Compliance Documental
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  CRLV-e, CNH e procuração e-CNPJ A1
                </p>
              </div>
              <span className="font-data text-xs font-bold text-[var(--text-secondary)]">
                {company.activeVehicles} veículos
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {complianceAlerts.map((alert) => {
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
                    className="p-4 sm:px-5 hover:bg-[var(--bg-surface-hover)]/50 transition-colors flex flex-col gap-2"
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
          </motion.section>

          {/* Compact Ranking de Custo por Motorista / Placa */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Resumo rápido de ranking de custo"
            className="rounded-xl glass-surface overflow-hidden"
          >
            <div className="p-4 sm:px-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Ranking de Custo
              </h2>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-surface-elevated)]">
                {(['drivers', 'plates'] as RankingTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setCompactRankingTab(tab)}
                    className={`relative px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      compactRankingTab === tab
                        ? 'text-[#FDFEFF]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {compactRankingTab === tab && (
                      <motion.span
                        layoutId="compact-rank-pill"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 rounded-md bg-[#047C94]"
                      />
                    )}
                    <span className="relative z-10">
                      {tab === 'drivers' ? 'Motorista' : 'Placa'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {compactRankingTab === 'drivers'
                ? driverRankings.slice(0, 3).map((drv, idx) => (
                    <div
                      key={drv.id}
                      className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                          <span className="font-data text-[var(--text-muted)] mr-1.5">
                            0{idx + 1}
                          </span>
                          {drv.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {drv.infractionsCount} autos ·{' '}
                          <span className="font-data">{drv.cnhPoints} pts CNH</span>
                        </p>
                      </div>
                      <span className="font-data text-xs font-bold text-[var(--text-primary)] shrink-0">
                        {formatBRL(drv.totalCost)}
                      </span>
                    </div>
                  ))
                : plateRankings.slice(0, 3).map((plt, idx) => (
                    <div
                      key={plt.id}
                      className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                          <span className="font-data text-[var(--text-muted)] mr-1.5">
                            0{idx + 1}
                          </span>
                          <span className="font-data">{plt.plate}</span> · {plt.model}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {plt.infractionsCount} autos · {plt.filial}
                        </p>
                      </div>
                      <span className="font-data text-xs font-bold text-[var(--text-primary)] shrink-0">
                        {formatBRL(plt.totalCost)}
                      </span>
                    </div>
                  ))}
            </div>

            <div className="px-4 sm:px-5 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/40">
              <a
                href="#ranking-completo"
                onClick={() => setRankingTab(compactRankingTab)}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#047C94] dark:text-[#68ACBF] hover:underline"
              >
                Ver tabela completa de 90 dias
                <ArrowDown className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </motion.section>

          {/* Economia Auditada Mensal */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.26, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Evolução da economia auditada"
            className="rounded-xl glass-surface p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Economia Auditada — 6 Meses
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  SNE em prazo crítico (≤7d) + NIC evitada
                </p>
              </div>
              <span className="font-data text-xs font-bold text-[var(--status-regular)]">
                +18,4%
              </span>
            </div>

            <div className="mt-4 flex items-end justify-between gap-2.5 h-32 pt-2">
              {monthlyHistory.map((point, barIndex) => {
                const total = point.sneSaved + point.nicAvoided;
                const totalHeightPct = total > 0 ? Math.round((total / maxChartTotal) * 100) : 8;
                const snePct = total > 0 ? Math.round((point.sneSaved / total) * 100) : 50;

                return (
                  <div
                    key={point.month}
                    className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
                    title={`${point.month}: SNE ≤7d ${formatBRL(point.sneSaved)} + NIC evitada ${formatBRL(point.nicAvoided)}`}
                  >
                    <span className="font-data text-[10px] text-[var(--text-muted)] opacity-80 group-hover:opacity-100 group-hover:text-[var(--text-primary)] transition-opacity">
                      {Math.round(total / 1000)}k
                    </span>
                    <motion.div
                      initial={{ scaleY: 0, opacity: 0.4 }}
                      animate={{ scaleY: 1, opacity: 1 }}
                      transition={{
                        duration: 0.5,
                        delay: 0.22 + barIndex * 0.06,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="w-full max-w-[32px] rounded-t-md overflow-hidden flex flex-col justify-end origin-bottom transition-transform duration-150 group-hover:-translate-y-0.5 shadow-[0_0_16px_-6px_rgba(4,124,148,0.45)]"
                      style={{ height: `${Math.max(22, totalHeightPct)}%` }}
                    >
                      <div
                        className="w-full bg-[#10B981]/90 dark:bg-[#10B981]"
                        style={{ height: `${100 - snePct}%` }}
                      />
                      <div
                        className="w-full bg-[#047C94]"
                        style={{ height: `${snePct}%` }}
                      />
                    </motion.div>
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                      {point.month}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#047C94]" aria-hidden="true" />
                SNE Resgatado (≤7d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#10B981]" aria-hidden="true" />
                NIC Evitada
              </span>
            </div>
          </motion.section>
        </aside>
      </div>

      {/* Bottom Section: Full Ranking de Custo de Infração por Motorista e por Placa */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
        id="ranking-completo"
        aria-label="Ranking completo de custo de infração"
        className="rounded-xl glass-surface overflow-hidden"
      >
        <div className="p-5 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Ranking de Custo de Infração — Motoristas & Placas
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Visão consolidada dos últimos 90 dias para gestão de reincidência e treinamento preventivo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface-elevated)]">
              <button
                type="button"
                onClick={() => setRankingTab('drivers')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  rankingTab === 'drivers'
                    ? 'bg-[#047C94] text-[#FDFEFF]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Por Motorista
              </button>
              <button
                type="button"
                onClick={() => setRankingTab('plates')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  rankingTab === 'plates'
                    ? 'bg-[#047C94] text-[#FDFEFF]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Por Placa
              </button>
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
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-5">#</th>
                  <th className="py-3 px-4">Motorista</th>
                  <th className="py-3 px-4">Filial</th>
                  <th className="py-3 px-4 text-right">CNH / Pontos</th>
                  <th className="py-3 px-4 text-right">Infrações</th>
                  <th className="py-3 px-4 text-right">Indicação no Prazo</th>
                  <th className="py-3 px-4 text-right">SNE Resgatado (≤7d)</th>
                  <th className="py-3 px-5 text-right">Custo Total (90d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {sortedDrivers.map((drv, idx) => {
                  const maxCost = sortedDrivers[0]?.totalCost || 1;
                  const barPct = Math.round((drv.totalCost / maxCost) * 100);
                  const ptsColor =
                    drv.cnhPoints >= 25
                      ? 'text-[var(--status-critical)]'
                      : drv.cnhPoints >= 18
                      ? 'text-[var(--status-warning)]'
                      : 'text-[var(--text-primary)]';

                  return (
                    <tr
                      key={drv.id}
                      className="h-12 hover:bg-[var(--bg-surface-hover)]/60 transition-colors"
                    >
                      <td className="py-3 px-5 font-data text-[var(--text-muted)]">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-[var(--text-primary)]">{drv.name}</p>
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
                        {drv.infractionsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--text-secondary)]">
                        {drv.onTimeRate}%
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--status-regular)] font-medium">
                        {formatBRL(drv.sneSaved)}
                      </td>
                      <td className="py-3 px-5 text-right font-data font-bold text-[var(--text-primary)]">
                        {formatBRL(drv.totalCost)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-5">#</th>
                  <th className="py-3 px-4">Placa Mercosul</th>
                  <th className="py-3 px-4">Veículo / Filial</th>
                  <th className="py-3 px-4">CRLV-e Digital</th>
                  <th className="py-3 px-4 text-right">Infrações</th>
                  <th className="py-3 px-4 text-right">NIC Evitada</th>
                  <th className="py-3 px-5 text-right">Custo Total (90d)</th>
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
                        <MercosulPlate plate={row.plate} size="sm" />
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-[var(--text-primary)]">{row.model}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{row.filial}</p>
                      </td>
                      <td className={`py-3 px-4 font-data font-medium ${crlvColor}`}>
                        {row.crlvDue}
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--text-primary)]">
                        {row.infractionsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-data text-[var(--status-regular)] font-medium">
                        {formatBRL(row.nicAvoided)}
                      </td>
                      <td className="py-3 px-5 text-right font-data font-bold text-[var(--text-primary)]">
                        {formatBRL(row.totalCost)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </motion.section>

      {/* Modal de Cadastro Rapido (PostgreSQL SaveInCloud) */}
      <AnimatePresence>
        {createModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreateModalOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="relative z-10 w-full max-w-md rounded-2xl bg-[#0C1114] border border-[#9CB9C1]/25 p-6 text-[#FDFEFF] shadow-2xl"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-bold">Novo Cadastro · SaveInCloud</h2>
                  <p className="text-[11px] font-mono text-[#78959D]">
                    Gravado em renave.frotas (RLS+FORCE · WORM)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="p-1.5 rounded-lg text-[#78959D] hover:text-[#FDFEFF] cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#010101] border border-[#9CB9C1]/15 mb-4">
                {(
                  [
                    ['vehicle', 'Veículo'],
                    ['driver', 'Motorista'],
                    ['fine', 'Multa AIT'],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => {
                      setCreateTab(tabId);
                      setCreateError('');
                    }}
                    className={`py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      createTab === tabId
                        ? 'bg-[#047C94] text-[#FDFEFF]'
                        : 'text-[#9CB9C1] hover:text-[#FDFEFF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-3">
                {createTab === 'vehicle' && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Placa</label>
                        <input
                          required
                          placeholder="ABC1D23"
                          value={vehPlate}
                          onChange={(e) => setVehPlate(e.target.value.toUpperCase())}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">UF</label>
                        <input
                          required
                          maxLength={2}
                          value={vehUf}
                          onChange={(e) => setVehUf(e.target.value.toUpperCase())}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">RENAVAM (11 dígitos)</label>
                      <input
                        required
                        placeholder="01234567890"
                        value={vehRenavam}
                        onChange={(e) => setVehRenavam(e.target.value)}
                        className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Modelo</label>
                      <input
                        required
                        placeholder="Volvo FH 540 6x4"
                        value={vehModel}
                        onChange={(e) => setVehModel(e.target.value)}
                        className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs text-[#FDFEFF]"
                      />
                    </div>
                  </>
                )}

                {createTab === 'driver' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Nome completo</label>
                      <input
                        required
                        placeholder="João da Silva"
                        value={drvName}
                        onChange={(e) => setDrvName(e.target.value)}
                        className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs text-[#FDFEFF]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">CPF (11 dígitos)</label>
                        <input
                          required
                          placeholder="00000000000"
                          value={drvCpf}
                          onChange={(e) => setDrvCpf(e.target.value)}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">WhatsApp</label>
                        <input
                          placeholder="11999990000"
                          value={drvPhone}
                          onChange={(e) => setDrvPhone(e.target.value)}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">CNH</label>
                        <input
                          required
                          placeholder="01234567890"
                          value={drvCnh}
                          onChange={(e) => setDrvCnh(e.target.value)}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Cat.</label>
                        <input
                          required
                          value={drvCat}
                          onChange={(e) => setDrvCat(e.target.value.toUpperCase())}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Validade</label>
                        <input
                          required
                          type="date"
                          value={drvCnhExp}
                          onChange={(e) => setDrvCnhExp(e.target.value)}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-2 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                    </div>
                  </>
                )}

                {createTab === 'fine' && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Placa</label>
                        <input
                          required
                          placeholder={vehicles[0]?.plate || 'FTR3A10'}
                          value={finePlate}
                          onChange={(e) => setFinePlate(e.target.value.toUpperCase())}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Nº AIT</label>
                        <input
                          required
                          placeholder="PRF-2026-99001"
                          value={fineAit}
                          onChange={(e) => setFineAit(e.target.value.toUpperCase())}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Valor (R$)</label>
                        <input
                          required
                          value={fineAmount}
                          onChange={(e) => setFineAmount(e.target.value)}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs font-mono text-[#FDFEFF]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Condutor</label>
                        <select
                          value={fineDriverId}
                          onChange={(e) => setFineDriverId(e.target.value)}
                          className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-2.5 py-2 text-xs text-[#FDFEFF]"
                        >
                          <option value="">Auto-sugerir da escala</option>
                          {drivers.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Órgão Autuador</label>
                      <input
                        value={fineAgency}
                        onChange={(e) => setFineAgency(e.target.value)}
                        className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs text-[#FDFEFF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#9CB9C1] mb-1">Descrição da infração</label>
                      <input
                        required
                        placeholder="Excesso de velocidade até 20%"
                        value={fineDesc}
                        onChange={(e) => setFineDesc(e.target.value)}
                        className="w-full rounded-lg bg-[#010101] border border-[#9CB9C1]/25 px-3 py-2 text-xs text-[#FDFEFF]"
                      />
                    </div>
                  </>
                )}

                {createError && (
                  <p role="alert" className="text-xs text-red-400 bg-red-950/50 border border-red-500/30 rounded-lg px-3 py-2">
                    {createError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCreateModalOpen(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" variant="primary" size="sm" disabled={createSaving}>
                    {createSaving ? 'Gravando...' : 'Salvar no Banco'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
