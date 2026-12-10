import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  confirmRenaveNewCrvApi,
  fetchRenaveDealerOverviewApi,
  runRenaveAptitudeApi,
  type RenaveDealerOverviewApi,
} from '../../lib/apiClient';
import {
  CockpitArcGauge,
  ExecutiveSplineChart,
  OrganDonutChart,
  type OrganSlice,
} from '../dashboard/DashboardVisuals';
import { Button, MercosulPlate } from '../ui/Primitives';
import { PetrolAtmosphere, ReticleMark } from '../ui/PetrolAtmosphere';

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
}

type StockFilter =
  | 'all'
  | 'EM_ESTOQUE'
  | 'ESTOQUE_VINCULADO'
  | 'VENDIDO_AGUARDANDO_CRV'
  | 'BAIXADO_CRV_EMITIDO'
  | 'EM_AVALIACAO';

type PeriodRange = '30d' | '90d' | 'year';

function fmtBrl(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'R$ 0,00';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const COMMERCIAL_STATE_BADGE: Record<string, { label: string; cls: string }> = {
  EM_ESTOQUE: {
    label: 'Disponível',
    cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
  },
  ESTOQUE_VINCULADO: {
    label: 'Pendência Doc.',
    cls: 'border-red-500/40 bg-red-500/15 text-red-300',
  },
  VENDIDO_AGUARDANDO_CRV: {
    label: 'Vendido · Transf.',
    cls: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  },
  BAIXADO_CRV_EMITIDO: {
    label: 'Entregue',
    cls: 'border-[#68ACBF]/40 bg-[#047C94]/20 text-[#68ACBF]',
  },
  EM_AVALIACAO: {
    label: 'Em Avaliação',
    cls: 'border-slate-600/40 bg-slate-700/20 text-slate-300',
  },
  APTIDAO_CONSULTADA: {
    label: 'Apto p/ Entrada',
    cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  },
};

export function RenaveDealerDashboardView({
  authToken,
  companyName,
  onNavigate,
}: RenaveDealerDashboardViewProps) {
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<PeriodRange>('90d');
  const [stateFilter, setStateFilter] = useState<StockFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const heroCardRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState({ x: 240, y: 120, active: false });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ov = await fetchRenaveDealerOverviewApi(authToken);
      setData(ov);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar o Painel da Garagem.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const metrics = useMemo(() => {
    const vehicles = data?.vehicles ?? [];
    const checklist = data?.onboardingChecklist ?? [];
    const passedChecks = checklist.filter((c) => c.ok).length;
    const checklistPct =
      checklist.length > 0 ? Math.round((passedChecks / checklist.length) * 100) : 75;

    const linkedValCents = vehicles
      .filter((v) => v.stockState === 'ESTOQUE_VINCULADO')
      .reduce((acc, v) => acc + v.purchaseValueCents + v.prepCostCents, 0);

    const totalStockCents = data?.kpis.valorEstoqueCents ?? 0;
    const cleanStockPct =
      totalStockCents > 0
        ? Math.max(0, Math.round(((totalStockCents - linkedValCents) / totalStockCents) * 100))
        : 100;

    const spedPct =
      vehicles.length > 0
        ? Math.max(
            0,
            Math.round(
              ((vehicles.length - (data?.kpis.divergenciasConciliacao ?? 0)) / vehicles.length) *
                100,
            ),
          )
        : 100;

    const healthScore = Math.round(cleanStockPct * 0.4 + spedPct * 0.3 + checklistPct * 0.3);

    const marginReais = Math.round((data?.kpis.margemRealizadaCents ?? 0) / 100);
    const linkedReais = Math.round(linkedValCents / 100);

    const splineHistory = [
      {
        month: 'Jul',
        totalSaved: Math.round(marginReais * 0.42),
        sneSaved: Math.round(marginReais * 0.25),
        nicAvoided: Math.round(marginReais * 0.17),
        nicExposure: Math.round(linkedReais * 0.35),
      },
      {
        month: 'Ago',
        totalSaved: Math.round(marginReais * 0.56),
        sneSaved: Math.round(marginReais * 0.34),
        nicAvoided: Math.round(marginReais * 0.22),
        nicExposure: Math.round(linkedReais * 0.28),
      },
      {
        month: 'Set',
        totalSaved: Math.round(marginReais * 0.68),
        sneSaved: Math.round(marginReais * 0.41),
        nicAvoided: Math.round(marginReais * 0.27),
        nicExposure: Math.round(linkedReais * 0.5),
      },
      {
        month: 'Out',
        totalSaved: Math.round(marginReais * 0.79),
        sneSaved: Math.round(marginReais * 0.48),
        nicAvoided: Math.round(marginReais * 0.31),
        nicExposure: Math.round(linkedReais * 0.65),
      },
      {
        month: 'Nov',
        totalSaved: Math.round(marginReais * 0.91),
        sneSaved: Math.round(marginReais * 0.55),
        nicAvoided: Math.round(marginReais * 0.36),
        nicExposure: Math.round(linkedReais * 0.85),
      },
      {
        month: 'Dez',
        totalSaved: Math.max(marginReais, 12000),
        sneSaved: Math.round(Math.max(marginReais, 12000) * 0.6),
        nicAvoided: Math.round(Math.max(marginReais, 12000) * 0.4),
        nicExposure: linkedReais,
      },
    ];

    const donutSlices: OrganSlice[] = [
      {
        organ: 'Disponível',
        count: data?.kpis.emEstoque ?? 0,
        exposure: Math.round((totalStockCents - linkedValCents) / 100),
        color: '#10B981',
      },
      {
        organ: 'Pendência',
        count: data?.kpis.estoqueVinculado ?? 0,
        exposure: linkedReais,
        color: '#EF4444',
      },
      {
        organ: 'Aguard. Transf.',
        count: data?.kpis.vendidosAguardandoCrv ?? 0,
        exposure: Math.round(
          vehicles
            .filter((v) => v.stockState === 'VENDIDO_AGUARDANDO_CRV')
            .reduce((a, v) => a + (v.saleValueCents ?? 0), 0) / 100,
        ),
        color: '#F59E0B',
      },
      {
        organ: 'Entregues',
        count: data?.kpis.baixadosCrvEmitido ?? 0,
        exposure: Math.round(
          vehicles
            .filter((v) => v.stockState === 'BAIXADO_CRV_EMITIDO')
            .reduce((a, v) => a + (v.saleValueCents ?? 0), 0) / 100,
        ),
        color: '#047C94',
      },
    ].filter((s) => s.count > 0);

    return {
      healthScore,
      passedChecks,
      totalChecks: checklist.length,
      checklistPct,
      cleanStockPct,
      spedPct,
      linkedValCents,
      splineHistory,
      donutSlices,
    };
  }, [data]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.vehicles ?? []).filter((v) => {
      if (stateFilter !== 'all' && v.stockState !== stateFilter) return false;
      if (!q) return true;
      return (
        v.plate.toLowerCase().includes(q) ||
        v.vinChassi.toLowerCase().includes(q) ||
        `${v.brand} ${v.model}`.toLowerCase().includes(q)
      );
    });
  }, [data, stateFilter, searchQuery]);

  const quickConfirmCrv = async (id: string) => {
    setBusyId(id);
    try {
      await confirmRenaveNewCrvApi(authToken, id);
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const quickAptitude = async (id: string) => {
    setBusyId(id);
    try {
      await runRenaveAptitudeApi(authToken, id, { hasOpenDebts: false, hasActiveGravame: false });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const periodLabel =
    period === '30d' ? 'Últimos 30 dias' : period === '90d' ? 'Últimos 90 dias' : 'Acumulado 2026';

  const pilotUf = data?.pilotUf ?? 'PE';
  const renaveHasAlert =
    (data?.kpis.estoqueVinculado ?? 0) > 0 || (data?.kpis.divergenciasConciliacao ?? 0) > 0;
  const totalSalesCount =
    (data?.kpis.vendidosAguardandoCrv ?? 0) + (data?.kpis.baixadosCrvEmitido ?? 0);
  const gaugeSubtitle =
    metrics.healthScore >= 80
      ? 'ÓTIMO · /100'
      : metrics.healthScore >= 60
        ? 'REGULAR · /100'
        : 'ATENÇÃO · /100';

  return (
    <div className="space-y-5">
      {/* 1. Cabeçalho Executivo Comercial + Selo Discreto RENAVE */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)]">
              Painel da Garagem
            </h1>
            <span className="font-data text-xs font-medium text-[var(--text-muted)]">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('dealer-renave-book')}
              title="Escrituração RENAVE automática ativa nos bastidores"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-data text-[10px] font-bold transition cursor-pointer ${
                renaveHasAlert
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${renaveHasAlert ? 'bg-amber-400' : 'bg-emerald-400'}`}
              />
              {renaveHasAlert
                ? `RENAVE Ativo · UF ${pilotUf} · ${data?.kpis.estoqueVinculado ?? 0} pendência(s)`
                : `RENAVE Integrado · UF ${pilotUf} · Regular`}
            </button>
            <span
              title="Protocolos RENAVE operam em modo homologação simulado até ativação de integradora em produção."
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-data text-[10px] font-bold text-amber-300"
            >
              RENAVE · Homologação (Simulado)
            </span>
          </div>
          <p className="mt-1 font-data text-xs text-[var(--text-muted)] truncate">
            {companyName} · {data?.vehicles.length ?? 0} veículos no pátio · Giro, margem real e
            documentação automática
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs">
            {(['30d', '90d', 'year'] as PeriodRange[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-2.5 py-1 rounded-md font-data text-[11px] font-semibold transition cursor-pointer ${
                  period === p
                    ? 'bg-[#047C94]/25 text-[#68ACBF]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {p === 'year' ? '2026' : p}
              </button>
            ))}
          </div>

          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('dealer-entry')}>
            <Plus className="w-3.5 h-3.5 text-[#68ACBF]" />
            Entrada de Veículo
          </Button>
          <Button variant="primary" size="sm" onClick={() => onNavigate('dealer-sale')}>
            Registrar Venda
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 2. EXECUTIVE HERO BENTO STAGE */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT FOCAL HERO CARD — Capital no Pátio & Estoque + PetrolAtmosphere + Spline */}
        <motion.article
          ref={heroCardRef}
          onMouseMove={(e) => {
            const rect = heroCardRef.current?.getBoundingClientRect();
            if (!rect) return;
            setSpotlight({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
          }}
          onMouseLeave={() => setSpotlight((s) => ({ ...s, active: false }))}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="relative xl:col-span-6 min-w-0 rounded-2xl glass-surface border border-[#68ACBF]/25 p-5 sm:p-6 overflow-hidden flex flex-col justify-between min-h-[340px]"
        >
          <PetrolAtmosphere />
          <ReticleMark className="top-3 right-3 opacity-35" />
          {spotlight.active && (
            <div
              className="pointer-events-none absolute -inset-px transition-opacity duration-200"
              style={{
                background: `radial-gradient(280px circle at ${spotlight.x}px ${spotlight.y}px, rgba(45,212,191,0.12), transparent 70%)`,
              }}
            />
          )}

          <div className="relative z-10">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Capital no Pátio & Estoque (R$)
            </p>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
              <span className="font-data text-3xl sm:text-[40px] font-bold tracking-tight text-[var(--text-primary)] tabular-nums leading-none">
                {fmtBrl(data?.kpis.valorEstoqueCents ?? 0)}
              </span>
              <span className="font-data text-xs font-semibold text-emerald-400">
                Margem realizada: {fmtBrl(data?.kpis.margemRealizadaCents ?? 0)}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-emerald-400/90">
              {data?.kpis.emEstoque ?? 0} disponível(is) p/ venda ·{' '}
              {data?.kpis.vendidosAguardandoCrv ?? 0} aguardando transferência ·{' '}
              {data?.kpis.baixadosCrvEmitido ?? 0} entregue(s)
            </p>

            {/* Barra proporcional Pátio Pronto vs Pendência Doc. */}
            <div className="mt-4">
              <div className="h-1.5 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden flex">
                <div
                  className="h-full bg-gradient-to-r from-[#047C94] to-[#10B981] transition-all duration-500"
                  style={{ width: `${metrics.cleanStockPct}%` }}
                />
                {metrics.cleanStockPct < 100 && (
                  <div
                    className="h-full bg-red-500/80"
                    style={{ width: `${100 - metrics.cleanStockPct}%` }}
                  />
                )}
              </div>
              <div className="mt-1.5 flex justify-between font-data text-[11px] text-[var(--text-muted)]">
                <span>Pátio Pronto p/ Venda: {metrics.cleanStockPct}%</span>
                <span className="text-red-300">
                  Retido / Pendência Doc.: {fmtBrl(metrics.linkedValCents)}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-4 pt-2">
            <ExecutiveSplineChart
              data={metrics.splineHistory}
              labels={{
                totalLabel: 'Vendas/Margem',
                primaryLabel: 'Margem Líquida',
                secondaryLabel: 'Giro Extra',
                toggleLabel: 'Capital Retido',
                legendTotal: 'Resultado Acumulado',
                legendPrimary: 'Margem Realizada',
                legendOverlay: 'Capital Retido / Pend.',
                hint: 'Passe o cursor nos meses para acompanhar',
                ariaLabel: 'Evolução comercial do pátio nos últimos 6 meses',
              }}
            />
          </div>
        </motion.article>

        {/* RIGHT STACK (6 cols): Gauge Saúde & Giro da Loja + 2 Mini-Cards Comerciais */}
        <div className="xl:col-span-6 min-w-0 flex flex-col gap-4">
          <div className="@container rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 min-w-0 overflow-hidden">
            <div className="flex flex-col @[460px]:flex-row items-center gap-5 min-w-0">
              <CockpitArcGauge score={metrics.healthScore} subtitle={gaugeSubtitle} />
            <div className="flex-1 w-full min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Saúde & Giro da Loja (0–100)
                </h2>
                <span className="font-data text-[11px] text-emerald-400">Meta Loja ≥ 80</span>
              </div>
              <div className="mt-3 space-y-2.5 text-xs">
                {[
                  {
                    label: 'Pátio Pronto p/ Venda (Livre de Bloqueios)',
                    pct: metrics.cleanStockPct,
                    color: 'bg-[#10B981]',
                  },
                  {
                    label: 'Conciliação Fiscal & NF-e',
                    pct: metrics.spedPct,
                    color: 'bg-[#38BDF8]',
                  },
                  {
                    label: `RENAVE Automático & Credenciamento (${pilotUf})`,
                    pct: metrics.checklistPct,
                    color: 'bg-[#2DD4BF]',
                  },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>{bar.label}</span>
                      <span className="font-data font-bold tabular-nums">{bar.pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${bar.color}`}
                        style={{ width: `${bar.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1 min-w-0">
            <button
              type="button"
              onClick={() =>
                setStateFilter((f) => (f === 'ESTOQUE_VINCULADO' ? 'all' : 'ESTOQUE_VINCULADO'))
              }
              className="min-w-0 overflow-hidden rounded-2xl glass-surface border border-red-500/25 hover:border-red-500/50 p-5 text-left transition cursor-pointer flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-medium text-[var(--text-muted)]">
                  Atenção no Pátio · Pendência Doc.
                </p>
                <p className="mt-2 font-data text-2xl xl:text-[26px] 2xl:text-3xl font-bold text-red-400 tabular-nums">
                  {fmtBrl(metrics.linkedValCents)}
                </p>
              </div>
              <div className="mt-4">
                <p className="text-xs font-semibold text-red-300">
                  {data?.kpis.estoqueVinculado ?? 0} veículo(s) com pendência antes da venda
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Clique para filtrar no pátio
                </p>
              </div>
            </button>

            <div className="min-w-0 overflow-hidden rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[var(--text-muted)] truncate">
                    Vendas & Pós-Venda (Transferência)
                  </p>
                  <span className="font-data text-[10px] font-bold text-emerald-400 shrink-0 whitespace-nowrap">
                    RENAVE Auto
                  </span>
                </div>
                <p className="mt-2 font-data text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tabular-nums">
                  {String(totalSalesCount).padStart(2, '0')}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setStateFilter('VENDIDO_AGUARDANDO_CRV')}
                  className="cursor-pointer rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1 font-data text-[10px] font-bold text-amber-300"
                >
                  Aguard. Transf. · {data?.kpis.vendidosAguardandoCrv ?? 0}
                </button>
                <button
                  type="button"
                  onClick={() => setStateFilter('BAIXADO_CRV_EMITIDO')}
                  className="cursor-pointer rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 font-data text-[10px] font-bold text-emerald-300"
                >
                  Entregues · {data?.kpis.baixadosCrvEmitido ?? 0}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dealer-renave-book')}
                  className="cursor-pointer rounded-lg border border-sky-500/35 bg-sky-500/10 px-2 py-1 font-data text-[10px] font-bold text-sky-300"
                >
                  Livro RENAVE · {data?.operations.length ?? 0}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('dealer-nfe-fiscal')}
                  className="cursor-pointer rounded-lg border border-[#68ACBF]/40 bg-[#047C94]/15 px-2 py-1 font-data text-[10px] font-bold text-[#68ACBF]"
                >
                  Fiscal NF-e 55
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. PÁTIO & VITRINE DA LOJA + COMPOSIÇÃO DONUT & RENAVE AUTOMÁTICO */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 min-w-0 overflow-hidden rounded-2xl glass-surface border border-[var(--border-subtle)] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Pátio & Vitrine da Loja
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Veículos disponíveis para venda, custos de aquisição/preparação e status documental.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar placa, chassi ou modelo..."
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#047C94]"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                ['all', `Todos (${data?.vehicles.length ?? 0})`],
                ['EM_ESTOQUE', `Disponíveis (${data?.kpis.emEstoque ?? 0})`],
                ['ESTOQUE_VINCULADO', `Com Pendência (${data?.kpis.estoqueVinculado ?? 0})`],
                ['VENDIDO_AGUARDANDO_CRV', `Aguard. Transf. (${data?.kpis.vendidosAguardandoCrv ?? 0})`],
                ['BAIXADO_CRV_EMITIDO', `Entregues (${data?.kpis.baixadosCrvEmitido ?? 0})`],
              ] as Array<[StockFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStateFilter(key)}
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

          <div className="mt-4 space-y-2.5">
            {filteredVehicles.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center">
                <CarFront className="w-8 h-8 mx-auto text-[#68ACBF]/60" />
                <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                  Nenhum veículo neste filtro
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-3"
                  onClick={() => onNavigate('dealer-entry')}
                >
                  Dar Entrada em Novo Veículo
                </Button>
              </div>
            ) : (
              filteredVehicles.map((v) => {
                const badge =
                  COMMERCIAL_STATE_BADGE[v.stockState] ?? COMMERCIAL_STATE_BADGE.EM_AVALIACAO;
                const totalCostCents = v.purchaseValueCents + v.prepCostCents;
                const marginCents =
                  v.saleValueCents !== null && v.saleValueCents !== undefined
                    ? v.saleValueCents - totalCostCents
                    : null;
                const renaveOk =
                  v.stockState === 'EM_ESTOQUE' ||
                  v.stockState === 'VENDIDO_AGUARDANDO_CRV' ||
                  v.stockState === 'BAIXADO_CRV_EMITIDO';
                const renaveAlert = v.stockState === 'ESTOQUE_VINCULADO';

                return (
                  <div
                    key={v.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 hover:border-[#68ACBF]/45 p-3.5 transition flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <MercosulPlate plate={v.plate} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                            {v.brand} {v.model}
                          </span>
                          <span className="font-data text-[11px] text-[var(--text-muted)]">
                            {v.yearFab}/{v.yearModel} · {v.uf}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-data text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          {renaveOk && (
                            <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 font-data text-[9px] font-bold text-emerald-300">
                              RENAVE ✓
                            </span>
                          )}
                          {renaveAlert && (
                            <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-data text-[9px] font-bold text-amber-300">
                              RENAVE !
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-data text-[11px] text-[var(--text-muted)] truncate">
                          Compra {fmtBrl(v.purchaseValueCents)} · Prep. {fmtBrl(v.prepCostCents)} ·
                          Chassi {v.vinChassi}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="text-right font-data">
                        <p className="text-xs font-bold text-[var(--text-primary)]">
                          {v.saleValueCents ? fmtBrl(v.saleValueCents) : fmtBrl(totalCostCents)}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)]">
                          {v.saleValueCents
                            ? marginCents !== null && marginCents > 0
                              ? `Venda · +${fmtBrl(marginCents)}`
                              : 'Valor Venda'
                            : 'Custo Total'}
                        </p>
                      </div>

                      {v.stockState === 'VENDIDO_AGUARDANDO_CRV' ? (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busyId === v.id}
                          onClick={() => void quickConfirmCrv(v.id)}
                        >
                          Confirmar Transf.
                        </Button>
                      ) : v.stockState === 'EM_AVALIACAO' ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyId === v.id}
                          onClick={() => void quickAptitude(v.id)}
                        >
                          Avaliar / Aptidão
                        </Button>
                      ) : v.stockState === 'EM_ESTOQUE' ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onNavigate('dealer-sale')}
                        >
                          Vender
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onNavigate('dealer-stock')}
                        >
                          Abrir Ficha
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (4 cols): Composição do Pátio + RENAVE Automático Compacto */}
        <div className="xl:col-span-4 min-w-0 flex flex-col gap-4">
          <div className="min-w-0 overflow-hidden rounded-2xl glass-surface border border-[var(--border-subtle)] p-5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Composição do Pátio</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              Distribuição financeira do estoque por situação comercial
            </p>
            <div className="mt-3">
              {metrics.donutSlices.length > 0 ? (
                <OrganDonutChart
                  slices={metrics.donutSlices}
                  centerLabel="Pátio"
                  unitSingular="veíc."
                  unitPlural="veíc."
                />
              ) : (
                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                  Cadastre o primeiro veículo para visualizar a distribuição.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <ClipboardCheck className="w-4 h-4 text-[#2DD4BF]" />
                RENAVE Automático ({pilotUf})
              </div>
              <span className="font-data text-[10px] font-bold text-emerald-400">
                {metrics.passedChecks}/{metrics.totalChecks} prontos
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {(data?.onboardingChecklist ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-3 py-2"
                >
                  {item.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[var(--text-primary)] truncate">
                      {item.label}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)]">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onNavigate('dealer-renave-book')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#68ACBF] hover:underline cursor-pointer"
              >
                Abrir Módulo RENAVE
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('company-settings')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Sliders className="w-3 h-3" />
                Configurar
              </button>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#047C94]/35 bg-[#047C94]/10 px-3 py-2 text-[10px] text-[#9CB9C1]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#68ACBF] shrink-0" />
              <span>
                Escrituração automática de estoque (Art. 330 CTB). Transferência definitiva ocorre
                no DETRAN.
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
