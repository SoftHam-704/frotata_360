/**
 * Tipos do Painel da Garagem. Os dados vem do servidor (apiClient): dinheiro em centavos inteiros,
 * `null` significa "sem dado" (nunca zero). O front so formata; nao calcula dias nem custo.
 */
import type {
  PanelBlockBase as ApiPanelBlockBase,
  PanelNeedsConfig,
  RenaveDealerPanelApi,
  RenaveDealerPanelVehicleApi,
} from '../../lib/apiClient';

export type Cents = number | null;
export type PanelBlockBase = ApiPanelBlockBase;
export type NeedsConfig = PanelNeedsConfig;
export type GaragePanelData = RenaveDealerPanelApi;
export type GarageVehicleRow = RenaveDealerPanelVehicleApi;
export interface GarageAgingBandItem {
  label: string;
  minDays: number;
  maxDays: number | null;
  count: number;
  capitalCents: Cents;
}

export type GaragePeriodKey = '30d' | '90d' | 'ano';

export interface GarageStoreMeta {
  companyName: string;
  storeType: string;
}

/** Referencia minima a um veiculo vindo da fila (id + placa), sem dados inventados. */
export interface GarageVehicleRef {
  id: string;
  placa: string | null;
}

export interface GarageVehicleListState {
  items: GarageVehicleRow[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  contagemPorEstado: Record<string, number>;
  /** Carregando a pagina/filtro atual (a barra de filtros continua visivel). */
  loading: boolean;
  error: string | null;
  stateFilter: string;
  /** Marca clicada no grafico de composicao (aplicada ao servidor via `q`). */
  brandFilter: string | null;
  search: string;
}

export interface GarageDossierState {
  vehicle: GarageVehicleRow | null;
  loading: boolean;
  error: string | null;
}

export interface GaragePanelViewProps {
  data: GaragePanelData | null;
  loading: boolean;
  error: string | null;
  period: GaragePeriodKey;
  onPeriodChange: (period: GaragePeriodKey) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onNewEntry: () => void;
  onNewSale: (vehicle?: GarageVehicleRow) => void;
  /** Abre o livro RENAVE (selo de homologacao simulada). */
  onOpenRenaveBook?: () => void;
  /** Leva à tela de Estoque existente (card "Veículos da loja" e "Abrir no estoque" do dossiê). */
  onOpenStock: () => void;
  /** Metadados da empresa/loja (sem nomes fixos no layout). */
  storeMeta?: GarageStoreMeta;
  /** Somente administrador altera os parametros (Configurar agora / Peca a um administrador). */
  canConfigure: boolean;
  vehicleList: GarageVehicleListState;
  onListPageChange: (page: number) => void;
  onListStateFilterChange: (state: string) => void;
  onListSearchChange: (q: string) => void;
  onListBrandFilterChange: (brand: string | null) => void;
  onListRetry: () => void;
  /** Veiculo selecionado no cockpit/lista/hero (o container busca o dossie na API). */
  selectedVehicle: GarageVehicleRef | null;
  onSelectVehicle: (ref: GarageVehicleRef) => void;
  dossier: GarageDossierState;
  /** Confirma a transferencia do CRV (confirmRenaveNewCrvApi no container). */
  onConfirmCrv?: (vehicle: GarageVehicleRow) => void;
  busyVehicleId?: string | null;
  actionError?: string | null;
}
