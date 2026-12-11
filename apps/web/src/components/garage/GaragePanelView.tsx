/**
 * ============================================================================
 * GaragePanelView — Painel Inicial do Nicho "Garagem" (SoftHam Frotas 360)
 * ============================================================================
 * Componente de apresentação: recebe os dados prontos do GaragePanelContainer
 * (que fala com a API) e só formata. Nada é calculado aqui.
 *
 * MAPA CAMPO DA API → CARD / SEÇÃO
 * ----------------------------------------------------------------------------
 * | Campo da API (RenaveDealerPanelApi)     | Bloco / Card na Tela           |
 * |-----------------------------------------|--------------------------------|
 * | `parametros.configurado`                | A. Faixa de comando (aviso)    |
 * | `periodo` + `geradoEm`                  | A. Faixa de comando & popovers |
 * | `capitalPatio` (total/livre/retido/n)   | B. Hero — Card focal escuro    |
 * | `capitalParado` (limite/capital/n)      | B. Hero — Destaque no focal    |
 * | `serieMensal.meses`                     | B. Hero — Gráfico Vendas/mês   |
 * | `vendasMargem` (total/média/med/piores) | B. Hero — Apoio 1 (Margem)     |
 * | `giro` (giro/estoque/vendidos/dias)     | B. Hero — Apoio 2 (Giro)       |
 * | `descontoAnuncio` (mediano/total/n)     | B. Hero — Apoio 3 (Desconto)   |
 * | `vendidosSemTransferencia` (n/dias/it.) | B. Hero — Apoio 4 (Pós-venda)  |
 * | `filaAcao` (div/op/aptidão/transf.)     | C. Cockpit "Hoje na loja"      |
 * | `idadeEstoque` (faixas/foraDasFaixas)   | D. Inteligência — Idade (7col) |
 * | `composicaoPatio.porMarca`              | D. Inteligência — Marcas (Donut)|
 * | `prontidao.resumo` (items)              | D. Inteligência — Regularidade |
 * | /panel/vehicles (página do servidor)    | C. Dossiê + E. Veículos da loja|
 * ============================================================================
 */

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  BadgeDollarSign,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { ActionCockpit } from './ActionCockpit';
import { formatDateTimeSP } from './format';
import { GarageHero } from './GarageHero';
import { StockIntelligence } from './StockIntelligence';
import type {
  GaragePanelViewProps,
  GaragePeriodKey,
  GarageVehicleRef,
  GarageVehicleRow,
} from './types';
import { VehicleList } from './VehicleList';

const PERIOD_OPTIONS: Array<{ key: GaragePeriodKey; label: string }> = [
  { key: '30d', label: '30 dias' },
  { key: '90d', label: '90 dias' },
  { key: 'ano', label: 'Ano corrente' },
];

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
  storeMeta,
  canConfigure,
  vehicleList,
  onListPageChange,
  onListStateFilterChange,
  onListSearchChange,
  onListBrandFilterChange,
  onListRetry,
  selectedVehicle,
  onSelectVehicle,
  dossier,
  onConfirmCrv,
  busyVehicleId,
  actionError,
}: GaragePanelViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [dossierFocusTick, setDossierFocusTick] = useState(0);

  const scrollTo = (id: string, block: ScrollLogicalPosition) => {
    document.getElementById(id)?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block,
    });
  };

  const handleJumpToDossier = (ref: GarageVehicleRef) => {
    onSelectVehicle(ref);
    setDossierFocusTick((prev) => prev + 1);
    const hasDossier = document.getElementById('garage-cockpit-dossier');
    scrollTo(hasDossier ? 'garage-cockpit-dossier' : 'garage-action-cockpit', 'nearest');
  };

  // "Ver ficha na lista": filtra a lista (no servidor) pela placa do veículo e rola até ela.
  const handleInspectFromCockpit = (vehicle: GarageVehicleRow) => {
    onListSearchChange(vehicle.plate);
    window.setTimeout(() => scrollTo('garage-vehicle-list', 'start'), 60);
  };

  const environmentPillLabel = 'RENAVE · Homologação (Simulado)';

  const metaParts = [storeMeta?.companyName, storeMeta?.storeType].filter(Boolean);

  return (
    <div className="flex flex-col gap-5 w-full min-w-0">
      {/* ====================================================================
          A. FAIXA DE COMANDO
          ==================================================================== */}
      <header className="flex flex-col gap-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
                Gestão de pátio &amp; vendas
              </span>
              {onOpenRenaveBook ? (
                <button
                  type="button"
                  onClick={onOpenRenaveBook}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] font-data text-[10px] font-bold text-[var(--status-warning)] whitespace-nowrap cursor-pointer"
                  title="Protocolos RENAVE operam em modo homologação simulado até ativação de integradora em produção."
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)]"
                    aria-hidden="true"
                  />
                  {environmentPillLabel}
                </button>
              ) : (
                <span
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] font-data text-[10px] font-bold text-[var(--status-warning)] whitespace-nowrap"
                  title="Ambiente de homologação simulado — sem emissão real no RENAVE produção"
                >
                  {environmentPillLabel}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-[28px] font-bold tracking-[-0.025em] leading-none text-[var(--text-primary)]">
              Painel da Garagem
            </h1>

            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
              {metaParts.length > 0 ? (
                <span className="font-medium text-[var(--text-primary)] break-words">
                  {metaParts.join(' · ')}
                </span>
              ) : (
                <span className="text-[var(--text-muted)]">
                  Loja ativa no workspace
                </span>
              )}
              {!loading && data?.geradoEm && (
                <>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">
                    •
                  </span>
                  <span className="font-data text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                    Atualizado em {formatDateTimeSP(data.geradoEm)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Controles à direita: Pills de período deslizantes + Botões de ação */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
            {/* Seletor segmentado de período (refaz a chamada ao servidor) */}
            <div
              role="tablist"
              aria-label="Período dos indicadores"
              className="inline-flex items-center p-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/85 self-start sm:self-auto"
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
                    className={`relative min-h-[34px] px-3.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

            {/* Ações da loja */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loading && !prefersReducedMotion ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>Atualizar</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[40px] px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Parâmetros</span>
              </button>

              <button
                type="button"
                onClick={onNewEntry}
                className="min-h-[40px] px-3.5 rounded-xl border border-[var(--brand-cyan-teal)]/45 bg-[var(--brand-deep-petrol)]/90 hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Entrada de veículo</span>
              </button>

              <button
                type="button"
                onClick={() => onNewSale()}
                className="min-h-[40px] px-3.5 rounded-xl bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-[0_8px_22px_-10px_rgba(4,124,148,0.8)]"
              >
                <BadgeDollarSign className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Registrar venda</span>
              </button>
            </div>
          </div>
        </div>

        {/* Aviso suave quando faltam parâmetros da loja */}
        {!loading && data && !data.parametros.configurado && (
          <div
            role="status"
            className="rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="w-4 h-4 text-[var(--status-warning)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Faltam parâmetros da loja
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Configure marco de entrada, faixas de idade do estoque e limite de capital parado para liberar todos os indicadores.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[40px] px-3.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-xs font-bold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Abrir parâmetros</span>
            </button>
          </div>
        )}
      </header>

      {/* ====================================================================
          B. HERO (12 colunas: Card Focal Escuro + 4 Cards de Apoio)
          ==================================================================== */}
      <GarageHero
        data={data}
        loading={loading}
        error={error}
        canConfigure={canConfigure}
        onRefresh={onRefresh}
        onOpenSettings={onOpenSettings}
        onSelectVehicle={handleJumpToDossier}
      />

      {/* ====================================================================
          C. COCKPIT "HOJE NA LOJA" (Lista à esquerda + Dossiê fixo à direita)
          ==================================================================== */}
      <ActionCockpit
        data={data}
        loading={loading}
        error={error}
        selectedVehicle={selectedVehicle}
        onSelectVehicle={onSelectVehicle}
        dossier={dossier}
        onRefresh={onRefresh}
        onNewSale={onNewSale}
        onConfirmCrv={onConfirmCrv}
        busyVehicleId={busyVehicleId}
        onInspectVehicle={handleInspectFromCockpit}
        dossierFocusTick={dossierFocusTick}
      />

      {/* ====================================================================
          D. LINHA DE INTELIGÊNCIA (7 + 5: Idade + Marcas | Regularidade)
          ==================================================================== */}
      <StockIntelligence
        data={data}
        loading={loading}
        error={error}
        canConfigure={canConfigure}
        selectedBrand={vehicleList.brandFilter}
        onSelectBrand={onListBrandFilterChange}
        onRefresh={onRefresh}
        onOpenSettings={onOpenSettings}
      />

      {/* ====================================================================
          E. LISTA "VEÍCULOS DA LOJA" (Tabela no desktop, Cartões abaixo de md)
          ==================================================================== */}
      <VehicleList
        list={vehicleList}
        data={data}
        loading={loading}
        highlightedVehicleId={selectedVehicle?.id ?? null}
        onRetry={onListRetry}
        onPageChange={onListPageChange}
        onStateFilterChange={onListStateFilterChange}
        onSearchChange={onListSearchChange}
        onClearBrand={() => onListBrandFilterChange(null)}
        onNewEntry={onNewEntry}
        onNewSale={onNewSale}
        onConfirmCrv={onConfirmCrv}
        busyVehicleId={busyVehicleId}
        actionError={actionError}
        onSelectForDossier={handleJumpToDossier}
      />
    </div>
  );
}
