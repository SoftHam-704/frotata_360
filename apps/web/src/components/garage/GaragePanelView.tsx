/**
 * ============================================================================
 * GaragePanelView — Painel Inicial do Nicho "Garagem" (SoftHam Frotas 360)
 * ============================================================================
 * Componente de apresentação: recebe os dados prontos do GaragePanelContainer
 * (que fala com a API) e só formata. Nada é calculado aqui.
 *
 * TELA ÚNICA: tudo que pede ação cabe na primeira tela (sem rolar). Cabeçalho
 * compacto, hero escuro (capital + vendas por mês), anel de regularidade, "Hoje na loja"
 * e cards compactos; cada um abre um MODAL com o bloco completo (sem recálculo).
 *
 * MAPA CAMPO DA API (RenaveDealerPanelApi) → CARD NA TELA → MODAL
 * ----------------------------------------------------------------------------
 * | `parametros.configurado`                | Aviso compacto no cabeçalho      |
 * | `periodo` + `geradoEm`                  | Cabeçalho, "?" e subtítulo modal |
 * | `capitalPatio` (livre x retido)         | Hero → GarageHero "capital"      |
 * | `serieMensal.meses`                     | Hero (série) → GarageHero "vendas"|
 * | `prontidao.resumo`                      | Anel + selo → Regularidade       |
 * | `vendasMargem`                          | Card Margem → GarageHero "margem"|
 * | `descontoAnuncio`                       | Card Anúncio × fechamento        |
 * | `vendidosSemTransferencia`              | Card Pós-venda → "posvenda"      |
 * | `capitalParado`/`giro`/`idadeEstoque`   | Cards só se configurados; senão  |
 * |                                         | um aviso único de parâmetros     |
 * | `filaAcao` (div/op/aptidão/transf.)     | Hoje na loja → ActionCockpit     |
 * | `composicaoPatio`                       | Idade/marcas → StockIntelligence |
 * | /panel/vehicles (total do servidor)     | Card "Veículos da loja" → Estoque|
 * ============================================================================
 */

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  BadgeDollarSign,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { ActionCockpit, type CockpitTab } from './ActionCockpit';
import { formatDateTimeSP, formatNumber } from './format';
import { GarageHero, type GarageHeroBlockKey } from './GarageHero';
import { GarageOneScreen, type GarageModalKey } from './GarageOneScreen';
import { GarageModal } from './GarageUiPrimitives';
import { StockIntelligence } from './StockIntelligence';
import type {
  GaragePanelViewProps,
  GaragePeriodKey,
  GarageVehicleRef,
  GarageVehicleRow,
} from './types';

const PERIOD_OPTIONS: Array<{ key: GaragePeriodKey; label: string }> = [
  { key: '30d', label: '30 dias' },
  { key: '90d', label: '90 dias' },
  { key: 'ano', label: 'Ano corrente' },
];

const MODAL_TITLE: Record<GarageModalKey, string> = {
  capital: 'Capital no pátio',
  parado: 'Capital parado',
  margem: 'Margem bruta do período',
  giro: 'Giro do período',
  desconto: 'Anúncio × fechamento',
  posvenda: 'Pós-venda documental',
  hoje: 'Hoje na loja',
  vendas: 'Vendas por mês',
  idade: 'Idade do estoque e composição por marca',
  regularidade: 'Regularidade de hoje',
};

const HERO_BLOCK_OF: Partial<Record<GarageModalKey, GarageHeroBlockKey>> = {
  capital: 'capital',
  parado: 'parado',
  margem: 'margem',
  giro: 'giro',
  desconto: 'desconto',
  posvenda: 'posvenda',
  vendas: 'vendas',
};

export function GaragePanelView({
  data,
  loading,
  error,
  period,
  onPeriodChange,
  onRefresh,
  onOpenSettings,
  onNewEntry,
  onNewSale,
  onOpenRenaveBook,
  onOpenStock,
  storeMeta,
  canConfigure,
  vehicleList,
  selectedVehicle,
  onSelectVehicle,
  dossier,
  onConfirmCrv,
  busyVehicleId,
  actionError,
}: GaragePanelViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [modal, setModal] = useState<GarageModalKey | null>(null);
  const [todayTab, setTodayTab] = useState<CockpitTab>('divergencias');
  const [todayTabChosen, setTodayTabChosen] = useState(false);
  const [dossierFocusTick, setDossierFocusTick] = useState(0);
  // Marca destacada no gráfico de composição (só realce visual; a lista de veículos saiu do painel).
  const [highlightBrand, setHighlightBrand] = useState<string | null>(null);

  // A aba de "Hoje na loja" abre na primeira fila com pendência, até o gerente escolher uma.
  const firstTabWithItems = useMemo<CockpitTab | null>(() => {
    if (!data) return null;
    const order: Array<[CockpitTab, number]> = [
      ['divergencias', data.filaAcao.divergencias.total],
      ['operacoes', data.filaAcao.operacoes.total],
      ['aptidao', data.filaAcao.aptidaoPendente.total],
      ['transferencias', data.filaAcao.transferenciasEmAberto.total],
    ];
    return order.find(([, n]) => n > 0)?.[0] ?? null;
  }, [data]);
  const effectiveTodayTab = todayTabChosen ? todayTab : (firstTabWithItems ?? todayTab);

  const readiness = useMemo(() => {
    const resumo = data?.prontidao.resumo;
    if (!resumo) return null;
    const items = resumo.items ?? [];
    const total = resumo.totalCount ?? items.length;
    const ready = resumo.readyCount ?? items.filter((i) => i.status === 'ok').length;
    return { total, ready, hasMissing: items.some((i) => i.status === 'missing') };
  }, [data]);

  const closeModal = () => setModal(null);

  const handleOpen = (key: GarageModalKey, ref?: GarageVehicleRef) => {
    if (ref) {
      onSelectVehicle(ref);
      setDossierFocusTick((prev) => prev + 1);
    }
    setModal(key);
  };

  // Veículo escolhido dentro de um bloco (margem, pós-venda): abre o dossiê dele em "Hoje na loja".
  const handleJumpToDossier = (ref: GarageVehicleRef) => handleOpen('hoje', ref);

  const environmentPillLabel = 'RENAVE · Homologação (Simulado)';
  const metaParts = [storeMeta?.companyName, storeMeta?.storeType].filter(Boolean);
  const periodLabel = PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? '';

  const readinessTone = !readiness
    ? ''
    : readiness.ready >= readiness.total
      ? 'border-[var(--status-regular-border)] bg-[var(--status-regular-bg)] text-[var(--status-regular)]'
      : readiness.hasMissing
        ? 'border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical)]'
        : 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]';

  const renderModalBody = () => {
    if (!modal) return null;
    const heroBlock = HERO_BLOCK_OF[modal];
    if (heroBlock) {
      return (
        <GarageHero
          data={data}
          loading={loading}
          error={error}
          canConfigure={canConfigure}
          onRefresh={onRefresh}
          onOpenSettings={() => {
            closeModal();
            onOpenSettings();
          }}
          onSelectVehicle={handleJumpToDossier}
          only={heroBlock}
        />
      );
    }
    if (modal === 'hoje') {
      return (
        <>
          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              {actionError}
            </div>
          )}
          <ActionCockpit
            data={data}
            loading={loading}
            error={error}
            selectedVehicle={selectedVehicle}
            onSelectVehicle={onSelectVehicle}
            dossier={dossier}
            onRefresh={onRefresh}
            onNewSale={(vehicle?: GarageVehicleRow) => {
              closeModal();
              onNewSale(vehicle);
            }}
            onConfirmCrv={onConfirmCrv}
            busyVehicleId={busyVehicleId}
            onInspectVehicle={() => {
              closeModal();
              onOpenStock();
            }}
            dossierFocusTick={dossierFocusTick}
            initialTab={effectiveTodayTab}
          />
        </>
      );
    }
    return (
      <StockIntelligence
        data={data}
        loading={loading}
        error={error}
        canConfigure={canConfigure}
        selectedBrand={highlightBrand}
        onSelectBrand={setHighlightBrand}
        onRefresh={onRefresh}
        onOpenSettings={() => {
          closeModal();
          onOpenSettings();
        }}
        only={modal === 'regularidade' ? 'regularidade' : 'idadeMarcas'}
      />
    );
  };

  return (
    <div className="flex flex-col gap-2.5 w-full min-w-0">
      {/* ====================================================================
          A. CABEÇALHO COMPACTO (uma linha: título, período, regularidade, ações)
          ==================================================================== */}
      <header className="flex flex-col gap-2">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="min-w-0 lg:flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-xl font-bold tracking-[-0.025em] leading-none text-[var(--text-primary)]">
                Painel da Garagem
              </h1>
              {onOpenRenaveBook ? (
              <button
                type="button"
                onClick={onOpenRenaveBook}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] font-data text-[10px] font-bold text-[var(--status-warning)] whitespace-nowrap cursor-pointer"
                title="Protocolos RENAVE operam em modo homologação simulado até ativação de integradora em produção."
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)]" aria-hidden="true" />
                {environmentPillLabel}
              </button>
            ) : (
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] font-data text-[10px] font-bold text-[var(--status-warning)] whitespace-nowrap"
                title="Ambiente de homologação simulado — sem emissão real no RENAVE produção"
              >
                {environmentPillLabel}
              </span>
            )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--text-secondary)] min-w-0">
              {metaParts.length > 0 ? (
                <span className="font-medium text-[var(--text-primary)] min-w-0 max-w-full flex items-center gap-x-1.5" title={metaParts.join(' · ')}>
                  <span className="truncate max-w-[170px] 2xl:max-w-[320px]">{storeMeta?.companyName}</span>
                  {storeMeta?.storeType && (
                    <>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="whitespace-nowrap">{storeMeta.storeType.replace(/^Tipo de loja:\s*/, '')}</span>
                    </>
                  )}
                </span>
              ) : (
                <span className="text-[var(--text-muted)]">Loja ativa no workspace</span>
              )}
              {!loading && data?.geradoEm && (
                <span className="hidden 2xl:inline-flex items-center gap-x-2 font-data text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  <span aria-hidden="true">•</span>
                  Atualizado em {formatDateTimeSP(data.geradoEm)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
            {/* Seletor segmentado de período (refaz a chamada ao servidor) */}
            <div
              role="tablist"
              aria-label="Período dos indicadores"
              className="inline-flex items-center p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/85"
            >
              {PERIOD_OPTIONS.map((opt) => {
                const active = period === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onPeriodChange(opt.key)}
                    className={`relative min-h-[28px] px-3 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-[var(--brand-pure-white)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="garage-period-pill"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 440, damping: 34 }
                        }
                        className="absolute inset-0 rounded-full bg-[var(--brand-deep-petrol)] border border-[var(--brand-luminous-cyan)]/40"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Aviso de parâmetros como chip (âmbar): abre Parâmetros */}
            {!loading && data && !data.parametros.configurado && (
              <button
                type="button"
                onClick={onOpenSettings}
                role="status"
                aria-label="Abrir parâmetros: faltam parâmetros da loja"
                title="Faltam parâmetros da loja: configure marco de entrada, faixas de idade do estoque e limite de capital parado para liberar todos os indicadores. Clique para abrir os parâmetros."
                className="min-h-[34px] px-3 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)] font-data text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Faltam parâmetros</span>
              </button>
            )}

            {/* Selo de regularidade: abre o conteúdo de "Regularidade de hoje" */}
            {!loading && readiness && (
              <button
                type="button"
                onClick={() => setModal('regularidade')}
                aria-haspopup="dialog"
                title="Regularidade de hoje"
                className={`min-h-[34px] px-3 rounded-full border font-data text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${readinessTone}`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {formatNumber(readiness.ready)} de {formatNumber(readiness.total)} prontos
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Atualizar"
              title={data?.geradoEm ? `Atualizar (atualizado em ${formatDateTimeSP(data.geradoEm)})` : 'Atualizar'}
              className="min-w-[34px] min-h-[34px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading && !prefersReducedMotion ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Parâmetros"
              title="Parâmetros"
              className="min-w-[34px] min-h-[34px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onNewEntry}
              className="min-h-[34px] px-3 rounded-xl border border-[var(--brand-cyan-teal)]/45 bg-[var(--brand-deep-petrol)]/90 hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Entrada de veículo</span>
            </button>

            <button
              type="button"
              onClick={() => onNewSale()}
              className="min-h-[34px] px-3 rounded-xl bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-[0_8px_22px_-10px_rgba(4,124,148,0.8)]"
            >
              <BadgeDollarSign className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Registrar venda</span>
            </button>
          </div>
        </div>
      </header>

      {/* ====================================================================
          B. TELA ÚNICA: 6 cards + Hoje na loja + minis (cada um abre um modal)
          ==================================================================== */}
      <GarageOneScreen
        data={data}
        loading={loading}
        error={error}
        vehicleTotal={vehicleList.loading || vehicleList.error ? null : vehicleList.total}
        periodLabel={periodLabel}
        todayTab={effectiveTodayTab}
        onTodayTabChange={(tab) => {
          setTodayTabChosen(true);
          setTodayTab(tab);
        }}
        onOpen={handleOpen}
        onOpenStock={onOpenStock}
        onRefresh={onRefresh}
      />

      {/* ====================================================================
          C. MODAL (um só: o conteúdo troca sem perder o foco de origem)
          ==================================================================== */}
      {modal && (
        <GarageModal
          key="garage-modal"
          title={MODAL_TITLE[modal]}
          subtitle={`Período dos indicadores: ${periodLabel}`}
          onClose={closeModal}
        >
          {renderModalBody()}
        </GarageModal>
      )}
    </div>
  );
}
