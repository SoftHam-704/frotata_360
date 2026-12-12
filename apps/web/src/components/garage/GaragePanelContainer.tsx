import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchRenaveDealerPanelApi,
  fetchRenaveDealerPanelVehiclesApi,
  onGarageChanged,
  type RenaveDealerPanelApi,
  type RenaveDealerPanelVehicleApi,
  type RenaveDealerPanelVehiclesPageApi,
} from '../../lib/apiClient';
import { GaragePanelView } from './GaragePanelView';
import { GarageSettingsPanel } from './GarageSettingsPanel';
import { CrvConfirmDialog } from '../renave/GarageStockActions';
import type {
  GarageDossierState,
  GaragePeriodKey,
  GarageVehicleListState,
  GarageVehicleRef,
  GarageVehicleRow,
} from './types';

export type GarageNavigateTarget =
  | 'dealer-stock'
  | 'dealer-entry'
  | 'dealer-sale'
  | 'dealer-people'
  | 'dealer-renave-book'
  | 'renave-dealer-ops'
  | 'certificates-serpro'
  | 'company-settings'
  | 'demobilization';

interface GaragePanelContainerProps {
  authToken: string;
  companyName: string;
  onNavigate: (target: GarageNavigateTarget) => void;
  /** "Registrar venda" de um veículo do painel: guarda o veículo para a tela de venda abrir com ele. */
  onPickSaleVehicle?: (vehicleId: string) => void;
  userRole?: string;
  activeNiches?: string[];
}

type LoadStatus = 'loading' | 'error' | 'ready';

const SP_TZ = 'America/Sao_Paulo';
const LIST_PAGE_SIZE = 10;
const DOSSIER_LOOKUP_PAGE_SIZE = 20;

/** Datas do seletor em America/Sao_Paulo (AAAA-MM-DD); o servidor trata o fim como dia inclusivo. */
export function periodRange(key: GaragePeriodKey, now: Date = new Date()): { from: string; to: string } {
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

function storeTypeLabel(niches: string[] | undefined): string {
  const list = niches ?? [];
  const used = list.includes('REVENDA_USADOS');
  const dealer = list.includes('CONCESSIONARIA');
  if (used && dealer) return 'Revenda de usados e concessionária';
  if (dealer) return 'Concessionária';
  if (used) return 'Revenda de usados';
  return 'Tipo de loja não informado';
}

/**
 * Busca os dados reais do painel da garagem (indicadores, lista paginada, dossiê e parâmetros)
 * e os entrega ao GaragePanelView com loading e erro reais. O servidor calcula; aqui só se orquestra.
 */
export function GaragePanelContainer({
  authToken,
  companyName,
  onNavigate,
  onPickSaleVehicle,
  userRole,
  activeNiches,
}: GaragePanelContainerProps) {
  const isAdmin = (userRole ?? '').toUpperCase() === 'ADMIN';
  const [periodKey, setPeriodKey] = useState<GaragePeriodKey>('30d');
  const [panel, setPanel] = useState<RenaveDealerPanelApi | null>(null);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [list, setList] = useState<RenaveDealerPanelVehiclesPageApi | null>(null);
  const [listStatus, setListStatus] = useState<LoadStatus>('loading');
  const [listError, setListError] = useState('');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [page, setPage] = useState(1);
  const [stateFilter, setStateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState<string | null>(null);

  const [selected, setSelected] = useState<GarageVehicleRef | null>(null);
  const [dossier, setDossier] = useState<GarageDossierState>({
    vehicle: null,
    loading: false,
    error: null,
  });
  const [reloadTick, setReloadTick] = useState(0);
  const dossierCache = useRef(new Map<string, RenaveDealerPanelVehicleApi>());
  const listRequest = useRef(0);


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
    const requestId = ++listRequest.current;
    setListStatus('loading');
    setListError('');
    try {
      const result = await fetchRenaveDealerPanelVehiclesApi(authToken, {
        page,
        pageSize: LIST_PAGE_SIZE,
        state: stateFilter || undefined,
        q: brandFilter || search || undefined,
      });
      if (requestId !== listRequest.current) return;
      setList(result);
      setCounts(result.contagemPorEstado ?? {});
      setListStatus('ready');
    } catch (err) {
      if (requestId !== listRequest.current) return;
      setListError(err instanceof Error ? err.message : 'Falha ao carregar os veículos.');
      setListStatus('error');
    }
  }, [authToken, page, stateFilter, search, brandFilter]);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // Dossiê: o veículo vem da página já carregada; senão busca na API pela placa (sem inventar dados).
  useEffect(() => {
    if (!selected) {
      setDossier({ vehicle: null, loading: false, error: null });
      return;
    }
    const inPage = list?.items.find((v) => v.id === selected.id);
    if (inPage) {
      dossierCache.current.set(inPage.id, inPage);
      setDossier({ vehicle: inPage, loading: false, error: null });
      return;
    }
    const cached = dossierCache.current.get(selected.id);
    if (cached) {
      setDossier({ vehicle: cached, loading: false, error: null });
      return;
    }
    if (!selected.placa) {
      setDossier({ vehicle: null, loading: false, error: null });
      return;
    }
    let alive = true;
    setDossier({ vehicle: null, loading: true, error: null });
    fetchRenaveDealerPanelVehiclesApi(authToken, {
      page: 1,
      pageSize: DOSSIER_LOOKUP_PAGE_SIZE,
      q: selected.placa,
    })
      .then((result) => {
        if (!alive) return;
        const found = result.items.find((v) => v.id === selected.id) ?? null;
        if (found) dossierCache.current.set(found.id, found);
        setDossier({ vehicle: found, loading: false, error: null });
      })
      .catch((err) => {
        if (!alive) return;
        setDossier({
          vehicle: null,
          loading: false,
          error: err instanceof Error ? err.message : 'Falha ao carregar o dossiê do veículo.',
        });
      });
    return () => {
      alive = false;
    };
  }, [authToken, selected, list, reloadTick]);

  const reloadAll = useCallback(() => {
    dossierCache.current.clear();
    setReloadTick((n) => n + 1);
    void loadPanel();
    void loadList();
  }, [loadPanel, loadList]);

  useEffect(() => onGarageChanged(reloadAll), [reloadAll]);

  // H3: confirmar transferencia pede data, comprovante e duas etapas
  const [crvTarget, setCrvTarget] = useState<{ id: string; plate: string } | null>(null);

  const vehicleList: GarageVehicleListState = {
    items: list?.items ?? [],
    page: list?.page ?? page,
    pageSize: list?.pageSize ?? LIST_PAGE_SIZE,
    total: list?.total ?? 0,
    totalPages: list?.totalPages ?? 1,
    contagemPorEstado: counts,
    loading: listStatus === 'loading',
    error: listStatus === 'error' ? listError : null,
    stateFilter,
    brandFilter,
    search,
  };

  return (
    <>
      <GaragePanelView
        data={panel}
        loading={status === 'loading'}
        error={status === 'error' ? error : null}
        period={periodKey}
        onPeriodChange={setPeriodKey}
        onRefresh={reloadAll}
        onOpenSettings={() => setSettingsOpen(true)}
        onNewEntry={() => onNavigate('dealer-entry')}
        onNewSale={(vehicle?: GarageVehicleRow) => {
          if (vehicle) onPickSaleVehicle?.(vehicle.id);
          onNavigate('dealer-sale');
        }}
        onOpenRenaveBook={() => onNavigate('dealer-renave-book')}
        onOpenStock={() => onNavigate('dealer-stock')}
        storeMeta={{
          companyName,
          storeType: `Tipo de loja: ${storeTypeLabel(activeNiches)}`,
        }}
        canConfigure={isAdmin}
        vehicleList={vehicleList}
        onListPageChange={setPage}
        onListStateFilterChange={(state) => {
          setStateFilter(state);
          setPage(1);
        }}
        onListSearchChange={(q) => {
          setSearch(q);
          setBrandFilter(null);
          setPage(1);
        }}
        onListBrandFilterChange={(brand) => {
          setBrandFilter(brand);
          setSearch('');
          setPage(1);
        }}
        onListRetry={() => void loadList()}
        selectedVehicle={selected}
        onSelectVehicle={setSelected}
        dossier={dossier}
        onConfirmCrv={(vehicle) => setCrvTarget({ id: vehicle.id, plate: vehicle.plate })}
        busyVehicleId={null}
        actionError={null}
      />

      {crvTarget && (
        <CrvConfirmDialog
          authToken={authToken}
          vehicle={crvTarget}
          onClose={() => setCrvTarget(null)}
          onDone={() => {
            setCrvTarget(null);
            reloadAll();
          }}
        />
      )}

      {settingsOpen && (
        <GarageSettingsPanel
          authToken={authToken}
          parametros={panel?.parametros ?? null}
          isAdmin={isAdmin}
          onSaved={() => void loadPanel()}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </>
  );
}
