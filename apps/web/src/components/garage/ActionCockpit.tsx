import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileWarning,
  Search,
  Send,
} from 'lucide-react';
import {
  formatCents,
  formatNumber,
  getAptitudeMeta,
  getDivergenceCodeLabel,
  compareCockpitRows,
  getSeverityMeta,
  getStockStateMeta,
} from './format';
import {
  BlockInfoPopover,
  CardErrorState,
  CardSkeleton,
  DateWithSource,
  GarageMercosulPlate,
  MissingDataCaption,
  StatusTonePill,
} from './GarageUiPrimitives';
import type {
  GarageDossierState,
  GaragePanelData,
  GarageVehicleRef,
  GarageVehicleRow,
} from './types';

export type CockpitTab =
  | 'divergencias'
  | 'operacoes'
  | 'aptidao'
  | 'transferencias';

type CockpitSort = 'severidade' | 'placa';

export interface CockpitRowItem {
  key: string;
  stockVehicleId: string;
  placa: string | null;
  /** Severidade crua da API (CRITICAL/WARNING); o rótulo em português vem de getSeverityMeta. */
  severidade: string;
  codigo: string;
  /** Rótulo em português do código (código desconhecido aparece como ele mesmo). */
  codigoLabel: string;
  mensagem: string;
  /** Dias desde a venda (só nas transferências em aberto; vem do servidor). */
  dias?: number | null;
}

interface ActionCockpitProps {
  data: GaragePanelData | null;
  loading: boolean;
  error: string | null;
  selectedVehicle: GarageVehicleRef | null;
  onSelectVehicle: (ref: GarageVehicleRef) => void;
  dossier: GarageDossierState;
  onRefresh: () => void;
  onNewSale: (vehicle?: GarageVehicleRow) => void;
  onConfirmCrv?: (vehicle: GarageVehicleRow) => void;
  busyVehicleId?: string | null;
  onInspectVehicle?: (vehicle: GarageVehicleRow) => void;
  /** Incrementado quando um veículo é focado a partir do Hero ou da Lista. */
  dossierFocusTick?: number;
  /** Aba aberta de início (a tela única abre na aba que o gerente estava vendo). */
  initialTab?: CockpitTab;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

/** Linhas normalizadas de uma aba da fila (a mesma regra do cockpit e do resumo da tela única). */
export function buildCockpitRows(data: GaragePanelData, activeTab: CockpitTab): CockpitRowItem[] {
  const fila = data.filaAcao;

  if (activeTab === 'divergencias') {
    return fila.divergencias.itens.map((item, idx) => ({
      key: `div-${item.stockVehicleId}-${item.codigo}-${idx}`,
      stockVehicleId: item.stockVehicleId,
      placa: item.placa,
      severidade: item.severidade,
      codigo: item.codigo,
      codigoLabel: getDivergenceCodeLabel(item.codigo),
      mensagem: item.mensagem,
    }));
  }

  if (activeTab === 'operacoes') {
    return fila.operacoes.itens.map((op, idx) => ({
      key: `op-${op.id ?? op.stockVehicleId}-${idx}`,
      stockVehicleId: op.stockVehicleId,
      placa: op.placa,
      severidade: 'WARNING',
      codigo: op.operationType ?? 'OPERACAO_RENAVE',
      codigoLabel: op.operationType ?? 'Operação RENAVE',
      mensagem:
        op.errorMessageUser ??
        `Operação RENAVE com status ${op.status ?? 'pendente'}, aguardando ação.`,
    }));
  }

  if (activeTab === 'aptidao') {
    return (fila.aptidaoPendente.itens ?? []).map((item, idx) => ({
      key: `apt-${item.stockVehicleId}-${idx}`,
      stockVehicleId: item.stockVehicleId,
      placa: item.placa,
      severidade: 'WARNING',
      codigo: 'APTIDAO_PENDENTE',
      codigoLabel: getDivergenceCodeLabel('APTIDAO_PENDENTE'),
      mensagem: 'Veículo ainda sem consulta de aptidão RENAVE.',
    }));
  }

  return (fila.transferenciasEmAberto.itens ?? []).map((item, idx) => ({
    key: `tr-${item.stockVehicleId}-${idx}`,
    stockVehicleId: item.stockVehicleId,
    placa: item.placa,
    severidade: 'WARNING',
    codigo: 'VENDIDO_AGUARDANDO_CRV',
    codigoLabel: getStockStateMeta('VENDIDO_AGUARDANDO_CRV').label,
    dias: item.dias,
    mensagem:
      item.dias === null
        ? 'Veículo vendido aguardando a transferência do CRV (sem data de venda para contar os dias).'
        : `Veículo vendido há ${formatNumber(item.dias)} dia(s) aguardando a transferência do CRV.`,
  }));
}

export function ActionCockpit({
  data,
  loading,
  error,
  selectedVehicle,
  onSelectVehicle,
  dossier,
  onRefresh,
  onNewSale,
  onConfirmCrv,
  busyVehicleId,
  onInspectVehicle,
  dossierFocusTick = 0,
  initialTab,
}: ActionCockpitProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<CockpitTab>(initialTab ?? 'divergencias');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<CockpitSort>('severidade');
  const [dossierHighlighted, setDossierHighlighted] = useState(false);

  useEffect(() => {
    if (!dossierFocusTick) return;
    setDossierHighlighted(true);
    const timer = window.setTimeout(() => setDossierHighlighted(false), 1400);
    return () => window.clearTimeout(timer);
  }, [dossierFocusTick]);

  const totals = useMemo(() => {
    if (!data) {
      return {
        divergencias: 0,
        operacoes: 0,
        aptidao: 0,
        transferencias: 0,
        grandTotal: 0,
      };
    }
    const divergencias = data.filaAcao.divergencias.total;
    const operacoes = data.filaAcao.operacoes.total;
    const aptidao = data.filaAcao.aptidaoPendente.total;
    const transferencias = data.filaAcao.transferenciasEmAberto.total;
    return {
      divergencias,
      operacoes,
      aptidao,
      transferencias,
      grandTotal: divergencias + operacoes + aptidao + transferencias,
    };
  }, [data]);

  // Abre na primeira aba com pendencias (ordem: divergencias, operacoes, aptidao, transferencias),
  // so enquanto o usuario nao escolheu uma aba; uma escolha manual nunca e trocada.
  const [tabChosenByUser, setTabChosenByUser] = useState(initialTab !== undefined);
  useEffect(() => {
    if (tabChosenByUser || !data) return;
    const order: Array<[CockpitTab, number]> = [
      ['divergencias', totals.divergencias],
      ['operacoes', totals.operacoes],
      ['aptidao', totals.aptidao],
      ['transferencias', totals.transferencias],
    ];
    const first = order.find(([, n]) => n > 0)?.[0];
    if (first && first !== activeTab) setActiveTab(first);
  }, [data, totals, tabChosenByUser, activeTab]);

  // Linhas normalizadas de cada aba: só o que a API entregou, sem dados inventados
  const tabRows = useMemo<CockpitRowItem[]>(
    () => (data ? buildCockpitRows(data, activeTab) : []),
    [activeTab, data]
  );

  // Quantos itens da aba o servidor devolveu a menos que o total (limite da fila)
  const tabTotal = useMemo(() => {
    if (!data) return 0;
    if (activeTab === 'divergencias') return totals.divergencias;
    if (activeTab === 'operacoes') return totals.operacoes;
    if (activeTab === 'aptidao') return totals.aptidao;
    return totals.transferencias;
  }, [activeTab, data, totals]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? tabRows.filter((row) =>
          [row.placa ?? '', row.codigo, row.codigoLabel, row.mensagem]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : tabRows;

    return [...list].sort((a, b) => {
      if (sortBy === 'placa') {
        return (a.placa ?? '').localeCompare(b.placa ?? '', 'pt-BR');
      }
      return compareCockpitRows(a, b);
    });
  }, [searchQuery, sortBy, tabRows]);

  // Sem seleção, o dossiê acompanha o primeiro item da fila
  useEffect(() => {
    if (loading || !data || selectedVehicle) return;
    if (filteredRows.length > 0) {
      onSelectVehicle({
        id: filteredRows[0].stockVehicleId,
        placa: filteredRows[0].placa,
      });
    }
  }, [data, filteredRows, loading, onSelectVehicle, selectedVehicle]);

  const selectedVehicleAlerts = useMemo(() => {
    if (!data || !selectedVehicle) return [];
    return data.filaAcao.divergencias.itens.filter(
      (item) => item.stockVehicleId === selectedVehicle.id
    );
  }, [data, selectedVehicle]);

  const tabs: Array<{ id: CockpitTab; label: string; count: number }> = [
    { id: 'divergencias', label: 'Divergências', count: totals.divergencias },
    {
      id: 'operacoes',
      label: 'Operações RENAVE pendentes',
      count: totals.operacoes,
    },
    { id: 'aptidao', label: 'Aptidão pendente', count: totals.aptidao },
    {
      id: 'transferencias',
      label: 'Transferências em aberto',
      count: totals.transferencias,
    },
  ];

  const veh = dossier.vehicle;

  return (
    <motion.section
      id="garage-action-cockpit"
      aria-label="Cockpit Hoje na loja"
      {...(prefersReducedMotion
        ? {}
        : {
            initial: { opacity: 0, y: 12 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.34, delay: 0.12, ease: EASE_OUT_EXPO },
          })}
      className="glass-surface glass-kpi-sheen rounded-2xl p-5 flex flex-col gap-4"
    >
      {/* Cabeçalho do Cockpit */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
            Cockpit operacional
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Hoje na loja
            </h2>
            {!loading && data && (
              <span className="font-data text-xs px-2 py-0.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]">
                {formatNumber(totals.grandTotal)} pendência(s)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <BlockInfoPopover
            title="Hoje na loja"
            block={loading ? null : data?.filaAcao}
            generatedAt={data?.geradoEm}
          />
        </div>
      </div>

      {loading ? (
        <CardSkeleton lines={5} heightClass="min-h-[260px]" />
      ) : error || !data ? (
        <CardErrorState
          message={error ?? 'Não foi possível carregar a fila operacional.'}
          onRetry={onRefresh}
        />
      ) : totals.grandTotal === 0 ? (
        /* Estado vazio explícito e positivo SOMENTE quando todos os totais são 0 */
        <div className="rounded-xl border border-[var(--status-regular-border)] bg-[var(--status-regular-bg)] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--status-regular-border)] flex items-center justify-center shrink-0">
              <CheckCircle2
                className="w-5 h-5 text-[var(--status-regular)]"
                aria-hidden="true"
              />
            </div>
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                Nada na fila de ação
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Não há divergências documentais, operações RENAVE em aberto, consultas de aptidão nem transferências de CRV pendentes no momento.
              </p>
            </div>
          </div>
          <MissingDataCaption semDado={data.filaAcao.semDado} />
        </div>
      ) : (
        <>
          {/* Barra de ferramentas: abas com contagem + busca + ordenação */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div
              role="tablist"
              aria-label="Filas de ação da loja"
              className="flex flex-wrap items-center gap-1.5"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => { setTabChosenByUser(true); setActiveTab(tab.id); }}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-2 border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] border-[var(--brand-luminous-cyan)]/45'
                        : 'bg-[var(--bg-surface-elevated)]/70 text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-data text-[11px] font-bold px-1.5 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-[var(--brand-cyan-teal)] text-[var(--brand-pure-white)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                      }`}
                    >
                      {formatNumber(tab.count)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <label className="relative flex-1 sm:w-64">
                <span className="sr-only">Buscar na fila operacional</span>
                <Search
                  className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Placa, código ou mensagem..."
                  className="w-full min-h-[40px] pl-8 pr-3 rounded-lg text-xs bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand-cyan-teal)] focus:outline-none"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  setSortBy((prev) =>
                    prev === 'severidade' ? 'placa' : 'severidade'
                  )
                }
                aria-label="Alternar ordenação da fila"
                className="min-h-[40px] px-3 rounded-lg text-xs font-medium bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Ordenar: {sortBy === 'severidade' ? 'Severidade' : 'Placa'}
                </span>
              </button>
            </div>
          </div>

          {/* Master-Detail: Lista à esquerda (7-8 col) + Dossiê fixo à direita (4-5 col) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Lista de itens */}
            <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-2">
              {activeTab === 'operacoes' && tabRows.length > 0 && (
                <p className="font-data text-[10px] text-[var(--text-muted)]">
                  RENAVE simulado (homologação): as operações abaixo não foram enviadas ao RENAVE de produção.
                </p>
              )}
              {filteredRows.length === 0 ? (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/45 p-6 text-center">
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    Nenhum item nesta visualização
                  </p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    {searchQuery
                      ? 'Limpe o termo de busca ou selecione outra aba acima.'
                      : 'Esta fila não possui registros listados no momento.'}
                  </p>
                </div>
              ) : (
                filteredRows.map((row) => {
                  const isSelected = selectedVehicle?.id === row.stockVehicleId;
                  const sev = getSeverityMeta(row.severidade);
                  const isCritical = sev.tone === 'critical';
                  const SevIcon = isCritical ? AlertCircle : AlertTriangle;

                  return (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() =>
                        onSelectVehicle({
                          id: row.stockVehicleId,
                          placa: row.placa,
                        })
                      }
                      className={`w-full text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--bg-surface-elevated)] border-[var(--brand-cyan-teal)] dark:border-[var(--brand-luminous-cyan)]/70'
                          : 'bg-[var(--bg-surface)]/75 border-[var(--border-subtle)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <GarageMercosulPlate plate={row.placa} size="sm" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                                isCritical
                                  ? 'text-[var(--status-critical)] bg-[var(--status-critical-bg)] border-[var(--status-critical-border)]'
                                  : 'text-[var(--status-warning)] bg-[var(--status-warning-bg)] border-[var(--status-warning-border)]'
                              }`}
                            >
                              <SevIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{sev.label}</span>
                            </span>
                            <span
                              title={row.codigo}
                              className="font-data text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]"
                            >
                              {row.codigoLabel}
                            </span>
                          </div>

                          <p className="text-xs font-medium text-[var(--text-primary)] mt-1.5 leading-snug break-words">
                            {row.mensagem}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
              {tabRows.length < tabTotal && (
                <p className="font-data text-[11px] text-[var(--text-muted)]">
                  Mostrando {formatNumber(tabRows.length)} de {formatNumber(tabTotal)} itens desta fila.
                </p>
              )}
              <MissingDataCaption semDado={data.filaAcao.semDado} />
            </div>

            {/* Dossiê Fixo (Sticky) do Veículo Selecionado */}
            <aside
              id="garage-cockpit-dossier"
              aria-label="Dossiê do veículo selecionado"
              className={`lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20 rounded-xl border bg-[var(--bg-surface-elevated)]/85 p-4 flex flex-col gap-4 transition-all duration-300 ${
                dossierHighlighted
                  ? 'border-[var(--brand-luminous-cyan)] ring-2 ring-[var(--brand-cyan-teal)]/45 shadow-[0_0_28px_-8px_rgba(104,172,191,0.55)]'
                  : 'border-[var(--border-strong)]'
              }`}
            >
              {!selectedVehicle ? (
                <div className="py-6 text-center">
                  <CarFront
                    className="w-6 h-6 mx-auto text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-bold text-[var(--text-primary)] mt-2">
                    Selecione um item da fila
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">
                    O dossiê exibirá valores, aptidão e datas com origem.
                  </p>
                </div>
              ) : dossier.loading ? (
                <CardSkeleton lines={5} heightClass="min-h-[320px]" />
              ) : dossier.error ? (
                <CardErrorState message={dossier.error} onRetry={onRefresh} />
              ) : !veh ? (
                <div className="py-6 text-center">
                  <CarFront
                    className="w-6 h-6 mx-auto text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-bold text-[var(--text-primary)] mt-2">
                    Veículo não localizado
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1">
                    {selectedVehicle.placa
                      ? `A busca pela placa ${selectedVehicle.placa} não retornou este veículo.`
                      : 'Este item não tem placa para localizar o veículo.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Cabeçalho do dossiê */}
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                    <div className="min-w-0">
                      <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)]">
                        Dossiê do veículo
                      </p>
                      <h3 className="text-sm font-bold text-[var(--text-primary)] mt-1 leading-snug break-words">
                        {veh.brand} {veh.model}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {veh.version ?? 'Versão não informada'} ·{' '}
                        <span className="font-data">
                          {veh.yearFab}/{veh.yearModel}
                        </span>
                      </p>
                    </div>
                    <GarageMercosulPlate plate={veh.plate} size="sm" />
                  </div>

                  {/* Estado e Aptidão */}
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusTonePill
                      label={getStockStateMeta(veh.stockState).label}
                      tone={getStockStateMeta(veh.stockState).tone}
                    />
                    <StatusTonePill
                      label={getAptitudeMeta(veh.aptitudeStatus).label}
                      tone={getAptitudeMeta(veh.aptitudeStatus).tone}
                    />
                  </div>

                  {/* Divergências vinculadas ao veículo */}
                  {selectedVehicleAlerts.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        Ocorrências ativas
                      </p>
                      {selectedVehicleAlerts.map((al, i) => (
                        <div
                          key={`${al.codigo}-${i}`}
                          className={`rounded-lg p-2.5 border text-xs ${
                            al.severidade === 'CRITICAL'
                              ? 'bg-[var(--status-critical-bg)] border-[var(--status-critical-border)] text-[var(--text-primary)]'
                              : 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-data text-[10px] font-bold">
                            <FileWarning className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{getDivergenceCodeLabel(al.codigo)}</span>
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)] break-words">
                            {al.mensagem}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Grade de valores (custo total e dias no pátio vêm do servidor) */}
                  <div>
                    <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] mb-2">
                      Valores registrados
                    </p>
                    <dl className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                        <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                          Compra
                        </dt>
                        <dd className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                          {veh.purchaseValueCents > 0
                            ? formatCents(veh.purchaseValueCents)
                            : '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                        <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                          Preparo
                        </dt>
                        <dd className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                          {veh.purchaseValueCents > 0
                            ? formatCents(veh.prepCostCents)
                            : '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                        <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                          Anunciado
                        </dt>
                        <dd className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                          {formatCents(veh.listedPriceCents)}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                        <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                          Venda
                        </dt>
                        <dd className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                          {formatCents(veh.saleValueCents)}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                        <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                          Custo total
                        </dt>
                        <dd className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                          {formatCents(veh.custoTotalCents)}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5">
                        <dt className="font-data text-[10px] uppercase text-[var(--text-muted)]">
                          Dias no pátio
                        </dt>
                        <dd className="font-data text-xs font-bold text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                          {veh.diasNoPatio === null || veh.diasNoPatio === undefined
                            ? '—'
                            : `${formatNumber(veh.diasNoPatio)} d`}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Linha do Tempo RENAVE (fatos e datas com origem real do veículo) */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <p className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        Linha do tempo RENAVE
                      </p>
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] font-data text-[10px] font-bold text-[var(--status-warning)] whitespace-nowrap"
                        title="Ambiente de homologação simulado: sem emissão real no RENAVE de produção"
                      >
                        RENAVE simulado (homologação)
                      </span>
                    </div>
                    <ol className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3 space-y-2.5 text-xs">
                      {/* 1. Entrada no estoque */}
                      <li className="flex items-start gap-2.5">
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            veh.stockEntryAt
                              ? 'bg-[var(--status-regular)]'
                              : 'bg-[var(--border-strong)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-[var(--text-primary)]">
                            1. Entrada no estoque
                          </span>
                          <DateWithSource
                            iso={veh.stockEntryAt}
                            source={veh.stockEntryAtSource}
                            compact
                          />
                        </div>
                      </li>

                      {/* 2. Consulta de aptidão RENAVE */}
                      <li className="flex items-start gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            veh.aptitudeStatus === 'APTO'
                              ? 'bg-[var(--status-regular)]'
                              : getAptitudeMeta(veh.aptitudeStatus).tone === 'critical'
                                ? 'bg-[var(--status-critical)]'
                                : 'bg-[var(--status-warning)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-[var(--text-primary)]">
                            2. Aptidão RENAVE
                          </span>
                          <span
                            className={`font-data text-[11px] font-medium ${
                              veh.aptitudeStatus === 'APTO'
                                ? 'text-[var(--status-regular)]'
                                : getAptitudeMeta(veh.aptitudeStatus).tone === 'critical'
                                  ? 'text-[var(--status-critical)]'
                                  : 'text-[var(--status-warning)]'
                            }`}
                          >
                            {getAptitudeMeta(veh.aptitudeStatus).label}
                          </span>
                        </div>
                      </li>

                      {/* 3. Pronto para venda */}
                      <li className="flex items-start gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            veh.readyForSaleAt
                              ? 'bg-[var(--status-regular)]'
                              : 'bg-[var(--border-strong)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-[var(--text-primary)]">
                            3. Pronto para venda
                          </span>
                          <DateWithSource
                            iso={veh.readyForSaleAt}
                            source={veh.readyForSaleAtSource}
                            compact
                          />
                        </div>
                      </li>

                      {/* 4. Venda registrada */}
                      <li className="flex items-start gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            veh.soldAt
                              ? 'bg-[var(--status-regular)]'
                              : 'bg-[var(--border-strong)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-[var(--text-primary)]">
                            4. Venda registrada
                          </span>
                          <DateWithSource
                            iso={veh.soldAt}
                            source={veh.soldAtSource}
                            compact
                          />
                        </div>
                      </li>

                      {/* 5. Transferência de CRV */}
                      <li className="flex items-start gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            veh.stockState === 'BAIXADO_CRV_EMITIDO'
                              ? 'bg-[var(--status-regular)]'
                              : veh.stockState === 'VENDIDO_AGUARDANDO_CRV'
                                ? 'bg-[var(--status-warning)]'
                                : 'bg-[var(--border-strong)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-[var(--text-primary)]">
                            5. Transferência CRV
                          </span>
                          <span
                            className={`font-data text-[11px] ${
                              veh.stockState === 'BAIXADO_CRV_EMITIDO'
                                ? 'text-[var(--status-regular)] font-medium'
                                : veh.stockState === 'VENDIDO_AGUARDANDO_CRV'
                                  ? 'text-[var(--status-warning)] font-medium'
                                  : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {veh.stockState === 'BAIXADO_CRV_EMITIDO'
                              ? 'CRV emitido · baixado'
                              : veh.stockState === 'VENDIDO_AGUARDANDO_CRV'
                                ? 'Aguardando emissão'
                                : '—'}
                          </span>
                        </div>
                      </li>
                    </ol>
                  </div>

                  {/* Ações rápidas do dossiê */}
                  <div className="flex flex-col sm:flex-row flex-wrap gap-2 pt-1">
                    {veh.stockState === 'EM_ESTOQUE' && (
                      <button
                        type="button"
                        onClick={() => onNewSale(veh)}
                        className="flex-1 min-h-[40px] px-3 rounded-lg bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Registrar venda</span>
                      </button>
                    )}
                    {veh.stockState === 'VENDIDO_AGUARDANDO_CRV' && onConfirmCrv && (
                      <button
                        type="button"
                        disabled={busyVehicleId === veh.id}
                        onClick={() => onConfirmCrv(veh)}
                        className="flex-1 min-h-[40px] px-3 rounded-lg bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] disabled:opacity-50 text-[var(--brand-pure-white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Registrar novo CRV (CRLV-e)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectVehicle?.(veh)}
                      className="flex-1 min-h-[40px] px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Abrir no estoque</span>
                    </button>
                  </div>
                </>
              )}
            </aside>
          </div>
        </>
      )}
    </motion.section>
  );
}
