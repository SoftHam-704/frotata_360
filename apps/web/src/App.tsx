import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRightLeft,
  BellRing,
  CalendarClock,
  FileCheck2,
  FileWarning,
  Gauge,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Palette,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sun,
  Truck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { LoginBladeView } from './components/auth/LoginBladeView';
import { ControlTower, type DashboardNavigateTarget } from './components/ControlTower';
import { DesignSystemShowcase } from './components/DesignSystemShowcase';
import { DriverZeroApp } from './components/DriverZeroApp';
import { IrisAssistantDrawer } from './components/IrisAssistantDrawer';
import { WhatsappChannelView } from './components/WhatsappChannelView';
import { CertificateVaultView } from './components/CertificateVaultView';
import { DemobilizationView } from './components/DemobilizationView';
import { AuditWormView } from './components/AuditWormView';
import { PublicDriverZeroAppView } from './components/PublicDriverZeroAppView';
import { FleetScaleAndDocsView } from './components/FleetScaleAndDocsView';
import { TcoOperationsView } from './components/TcoOperationsView';
import { AlertAutomationView } from './components/AlertAutomationView';
import { CompanySettingsView, type SettingsTab } from './components/CompanySettingsView';
import { GaragePanelContainer } from './components/garage/GaragePanelContainer';
import { RenaveDealerOperationsView } from './components/renave/RenaveDealerOperationsView';
import { FiscalView } from './components/fiscal/FiscalView';
import {
  RepOneSidebar,
  SIDEBAR_CATEGORY_ICONS,
  type SidebarCategoryDef,
} from './components/layout/RepOneSidebar';
import { RepOneStatusBar } from './components/layout/RepOneStatusBar';
import { WorkspaceTabsBar, type WorkspaceTabItem } from './components/layout/WorkspaceTabsBar';
import { DriversCrud } from './components/crud/modules/DriversCrud';
import { FinesCrud } from './components/crud/modules/FinesCrud';
import { UsersCrud } from './components/crud/modules/UsersCrud';
import { VehiclesCrud } from './components/crud/modules/VehiclesCrud';
import { SoftHamLogo } from './components/ui/Primitives';
import { InstallAppButton } from './components/pwa/InstallAppButton';
import {
  cancelFineApi,
  confirmFineIndicationApi,
  contestFineIndicationApi,
  createDriverApi,
  createFineApi,
  createUserApi,
  createVehicleApi,
  deleteDriverApi,
  deleteFineApi,
  deleteUserApi,
  deleteVehicleApi,
  dispatchFineBatchApi,
  dispatchFineLinkApi,
  fetchControlTowerOverviewApi,
  fetchCompanySettingsApi,
  fetchCurrentUserApi,
  fetchUsersApi,
  updateDriverApi,
  updateFineApi,
  updateUserApi,
  updateVehicleApi,
  type BusinessProfile,
  type CompanySettingsApiRecord,
  type CompanyUserApiItem,
  type ControlTowerOverviewResponse,
  type LoginByNameResponse,
  type TowerPeriodKey,
} from './lib/apiClient';

type ActiveView =
  | 'control-tower'
  | 'driver-zero-app'
  | 'scale-docs'
  | 'tco-ops'
  | 'crud-vehicles'
  | 'crud-drivers'
  | 'crud-fines'
  | 'crud-users'
  | 'whatsapp-channel'
  | 'certificates-serpro'
  | 'demobilization'
  | 'audit-worm'
  | 'alert-engine'
  | 'company-settings'
  | 'renave-dealer-dashboard'
  | 'renave-dealer-ops'
  | 'dealer-stock'
  | 'dealer-entry'
  | 'dealer-sale'
  | 'dealer-people'
  | 'dealer-renave-book'
  | 'fiscal'
  | 'design-system';

const STORAGE_KEY_THEME = 'softham_frotas360_theme_v1';
const STORAGE_KEY_SESSION = 'softham_frotas360_session_v1';

function formatCnpjDisplay(raw?: string | null): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length !== 14) return raw;
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function loadStoredSession(): LoginByNameResponse | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoginByNameResponse;
    if (parsed?.accessToken && parsed?.user?.id) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

interface SidebarNavItem {
  id: ActiveView;
  label: string;
  caption: string;
  icon: React.ReactNode;
  counter?: string;
}

function resolveEnabledModulesFromState(
  settings: CompanySettingsApiRecord | null,
  fallbackProfile?: BusinessProfile,
): Set<string> {
  // FISCAL serve a todos os nichos (a API o habilita sempre): entra mesmo se a lista salva for anterior a ele
  if (settings?.enabledModules && settings.enabledModules.length > 0) {
    return new Set([...settings.enabledModules, 'FISCAL']);
  }
  const prof = settings?.businessProfile ?? fallbackProfile ?? 'FROTA';
  if (prof === 'GARAGEM_RENAVE') {
    return new Set(['GARAGE_SALES', 'GARAGE_RENAVE_DOCS', 'SYSTEM_COMPLIANCE', 'FISCAL']);
  }
  if (prof === 'HIBRIDO') {
    return new Set([
      'GARAGE_SALES',
      'GARAGE_RENAVE_DOCS',
      'FLEET_EXECUTIVE',
      'FLEET_CRUDS',
      'FLEET_DEMOBILIZATION',
      'SYSTEM_COMPLIANCE',
      'FISCAL',
    ]);
  }
  return new Set(['FLEET_EXECUTIVE', 'FLEET_CRUDS', 'FLEET_DEMOBILIZATION', 'SYSTEM_COMPLIANCE', 'FISCAL']);
}

function resolveHomeViewFromState(
  settings: CompanySettingsApiRecord | null,
  fallbackProfile?: BusinessProfile,
): ActiveView {
  if (settings?.homeView === 'renave-dealer-dashboard' || settings?.homeView === 'control-tower') {
    return settings.homeView;
  }
  const prof = settings?.businessProfile ?? fallbackProfile ?? 'FROTA';
  return prof === 'GARAGEM_RENAVE' ? 'renave-dealer-dashboard' : 'control-tower';
}

export default function App() {
  const publicDriverToken =
    typeof window !== 'undefined'
      ? /^\/m\/([^/]+)$/.exec(window.location.pathname)?.[1] ?? null
      : null;

  const [session, setSession] = useState<LoginByNameResponse | null>(loadStoredSession);
  const [companySettings, setCompanySettings] = useState<CompanySettingsApiRecord | null>(null);
  const [lastPublicLink, setLastPublicLink] = useState<string>('');
  const [activeView, setActiveView] = useState<ActiveView>(() =>
    resolveHomeViewFromState(null, loadStoredSession()?.user?.businessProfile),
  );
  // Veículo escolhido em "Registrar venda" (painel ou lista da garagem): a tela de venda abre já com ele.
  const [dealerSaleVehicleId, setDealerSaleVehicleId] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<ActiveView[]>(() => [
    resolveHomeViewFromState(null, loadStoredSession()?.user?.businessProfile),
  ]);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('empresa');
  const [settingsTabNonce, setSettingsTabNonce] = useState<number>(0);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_THEME);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });
  const [overview, setOverview] = useState<ControlTowerOverviewResponse | null>(null);
  const [users, setUsers] = useState<CompanyUserApiItem[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [selectedInfractionId, setSelectedInfractionId] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  // Periodo da Torre: o servidor recalcula tudo (T3); o padrao da tela e 90d.
  const [towerPeriod, setTowerPeriod] = useState<TowerPeriodKey>('90d');
  const [towerPeriodLoading, setTowerPeriodLoading] = useState(false);
  const towerPeriodRef = useRef<TowerPeriodKey>('90d');
  const towerPeriodRequestRef = useRef(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [irisOpen, setIrisOpen] = useState(false);
  const [dismissedProfileBanner, setDismissedProfileBanner] = useState(false);

  const reloadAll = useCallback(async (token: string) => {
    setLoadingOverview(true);
    setOverviewError('');
    try {
      const [usrRes, cfgRes] = await Promise.all([
        fetchUsersApi(token).catch(() => ({ items: [] as CompanyUserApiItem[] })),
        fetchCompanySettingsApi(token).catch(() => null),
      ]);
      setUsers(usrRes.items);
      if (cfgRes) {
        setCompanySettings(cfgRes);
      }
      const fallbackProfile = loadStoredSession()?.user?.businessProfile;
      const mods = resolveEnabledModulesFromState(cfgRes, fallbackProfile);
      const shouldLoadFleet = mods.has('FLEET_EXECUTIVE') || mods.has('FLEET_CRUDS');

      if (cfgRes) {
        const syncedHome = resolveHomeViewFromState(cfgRes, fallbackProfile);
        setOpenTabs((prev) => {
          if (
            prev.length === 1 &&
            (prev[0] === 'control-tower' || prev[0] === 'renave-dealer-dashboard') &&
            prev[0] !== syncedHome
          ) {
            setActiveView(syncedHome);
            return [syncedHome];
          }
          return prev;
        });
      }

      if (shouldLoadFleet) {
        const ov = await fetchControlTowerOverviewApi(token, towerPeriodRef.current);
        setOverview(ov);
        setSelectedInfractionId((prev) =>
          ov.infractions.some((i) => i.id === prev) ? prev : ov.infractions[0]?.id ?? '',
        );
      } else {
        setOverview(null);
      }
      setElapsedSeconds(0);
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : 'Falha ao carregar dados do SaveInCloud.',
      );
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    if (!session?.accessToken) {
      setOverview(null);
      setUsers([]);
      return;
    }
    let cancelled = false;
    fetchCurrentUserApi(session.accessToken).catch((err: unknown) => {
      if (cancelled) return;
      const status = (err as { status?: number } | null)?.status;
      if (status === 401 || status === 403) {
        try {
          sessionStorage.removeItem(STORAGE_KEY_SESSION);
        } catch {
          // ignore
        }
        setSession(null);
      }
    });
    void reloadAll(session.accessToken);
    return () => {
      cancelled = true;
    };
  }, [session?.accessToken, reloadAll]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Atalho global Ctrl+K (padrão RepOne v2) abre/fecha a IRIS
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIrisOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleLoginSuccess = (nextSession: LoginByNameResponse) => {
    try {
      sessionStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(nextSession));
    } catch {
      // ignore
    }
    setSession(nextSession);
    setDismissedProfileBanner(false);
    const nextHome = resolveHomeViewFromState(null, nextSession.user.businessProfile);
    setOpenTabs([nextHome]);
    setActiveView(nextHome);
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY_SESSION);
    } catch {
      // ignore
    }
    setIrisOpen(false);
    setMobileMenuOpen(false);
    setDismissedProfileBanner(false);
    setSession(null);
    setOpenTabs(['control-tower']);
  };

  const infractions = overview?.infractions ?? [];

  const handleSendWhatsAppLink = async (infractionId: string) => {
    if (!session?.accessToken) return;
    const res = await dispatchFineLinkApi(session.accessToken, infractionId);
    if (res.publicPath && typeof window !== 'undefined') {
      setLastPublicLink(`${window.location.origin}${res.publicPath}`);
    }
    await reloadAll(session.accessToken);
    // A Torre mostra o que o servidor respondeu (entregue ou nao), sem afirmar "enviado" por conta propria.
    return { whatsappDelivered: res.whatsappDelivered, deliveryReason: res.deliveryReason };
  };

  const handleBatchSendWhatsAppLinks = async (infractionIds: string[]) => {
    if (!session?.accessToken || infractionIds.length === 0) return;
    const res = await dispatchFineBatchApi(session.accessToken, infractionIds);
    await reloadAll(session.accessToken);
    return { dispatchedCount: res.dispatchedCount, blockedCount: res.blockedCount };
  };

  // Troca de periodo: busca de novo no servidor (sem fator local) e so troca a tela quando a resposta chega.
  const handleTowerPeriodChange = async (next: TowerPeriodKey) => {
    if (!session?.accessToken || next === towerPeriodRef.current) return;
    const previous = towerPeriodRef.current;
    const requestId = towerPeriodRequestRef.current + 1;
    towerPeriodRequestRef.current = requestId;
    towerPeriodRef.current = next;
    setTowerPeriod(next);
    setTowerPeriodLoading(true);
    try {
      const ov = await fetchControlTowerOverviewApi(session.accessToken, next);
      if (towerPeriodRequestRef.current !== requestId) return;
      setOverview(ov);
      setElapsedSeconds(0);
    } catch (err) {
      if (towerPeriodRequestRef.current !== requestId) return;
      towerPeriodRef.current = previous;
      setTowerPeriod(previous);
      setOverviewError(
        err instanceof Error ? err.message : 'Falha ao carregar o período da Torre de Controle.',
      );
    } finally {
      if (towerPeriodRequestRef.current === requestId) setTowerPeriodLoading(false);
    }
  };

  const openViewTab = useCallback((view: ActiveView) => {
    if (view === 'certificates-serpro') {
      setSettingsInitialTab('certificado');
      setSettingsTabNonce((n) => n + 1);
      setOpenTabs((prev) =>
        prev.includes('company-settings') ? prev : [...prev, 'company-settings'],
      );
      setActiveView('company-settings');
      return;
    }
    setOpenTabs((prev) => (prev.includes(view) ? prev : [...prev, view]));
    setActiveView(view);
  }, []);

  const handleOpenDriverFlow = (infractionId: string) => {
    setSelectedInfractionId(infractionId);
    // D-49: o simulador do motorista (390px) so existe em desenvolvimento; em producao o motorista usa o link real /m/:token
    openViewTab(import.meta.env.DEV ? 'driver-zero-app' : 'control-tower');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmIndication = async (infractionId: string, cpfLast4: string) => {
    if (!session?.accessToken) return;
    await confirmFineIndicationApi(session.accessToken, infractionId, cpfLast4);
    await reloadAll(session.accessToken);
  };

  const handleContestInfraction = async (infractionId: string, reason: string) => {
    if (!session?.accessToken) return;
    await contestFineIndicationApi(session.accessToken, infractionId, reason);
    await reloadAll(session.accessToken);
  };

  const handleNavigateModule = (target: DashboardNavigateTarget) => {
    openViewTab(target);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // urgente = prazo de fonte a 72 h ou menos (deadlineStatus); vencido e prazo sem fonte nao entram
  const openUrgentCount = infractions.filter(
    (i) =>
      (i.status === 'pending_driver' || i.status === 'link_sent') &&
      i.nominationDeadline?.state === 'URGENTE',
  ).length;

  const executiveNavItems: SidebarNavItem[] = [
    {
      id: 'control-tower',
      label: 'Torre de Controle 360°',
      caption: 'KPIs, Fila de Urgência & Dossiê',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
      counter: openUrgentCount > 0 ? String(openUrgentCount).padStart(2, '0') : undefined,
    },
    // D-49: simulador so em desenvolvimento (import.meta.env.DEV); producao usa o link real /m/:token
    ...(import.meta.env.DEV
      ? [
          {
            id: 'driver-zero-app' as const,
            label: 'Fluxo Zero-App (390px)',
            caption: 'Simulador do motorista (somente dev)',
            icon: <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />,
          },
        ]
      : []),
    {
      id: 'scale-docs',
      label: 'Escala, SNE & CRLV-e',
      caption: 'Vínculos · Pagamentos · PDFs',
      icon: <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'tco-ops',
      label: 'TCO, Combustível & OS',
      caption: 'R$/km · Abastec. · Manutenção',
      icon: <Gauge className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  const crudNavItems: SidebarNavItem[] = [
    {
      id: 'crud-vehicles',
      label: 'Veículos',
      caption: 'Frota Circulante & CRLV-e',
      icon: <Truck className="w-4 h-4 shrink-0" aria-hidden="true" />,
      counter: overview ? String(overview.vehicles.length).padStart(2, '0') : undefined,
    },
    {
      id: 'crud-drivers',
      label: 'Motoristas',
      caption: 'Condutores, CNH & Zero-App',
      icon: <UserRound className="w-4 h-4 shrink-0" aria-hidden="true" />,
      counter: overview ? String(overview.drivers.length).padStart(2, '0') : undefined,
    },
    {
      id: 'crud-fines',
      label: 'Multas / AITs',
      caption: 'e-Frotas, SNE 40% & NIC',
      icon: <FileWarning className="w-4 h-4 shrink-0" aria-hidden="true" />,
      counter: overview ? String(overview.infractions.length).padStart(2, '0') : undefined,
    },
    {
      id: 'crud-users',
      label: 'Usuários da Empresa',
      caption: 'Acesso Padrão Alvenar',
      icon: <Users className="w-4 h-4 shrink-0" aria-hidden="true" />,
      counter: users.length > 0 ? String(users.length).padStart(2, '0') : undefined,
    },
  ];

  const systemNavItems: SidebarNavItem[] = [
    {
      id: 'whatsapp-channel',
      label: 'Canal WhatsApp',
      caption: 'Evolution API · QR Code',
      icon: <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'certificates-serpro',
      label: 'Cofre e-CNPJ A1',
      caption: 'Aba Certificado em Configurações · Art. 30',
      icon: <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'demobilization',
      label: 'Desmobilização RENAVE',
      caption: 'ATPV-e · 27 UFs · Gravame',
      icon: <ArrowRightLeft className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'audit-worm',
      label: 'Auditoria WORM SHA-256',
      caption: 'Dossiê Forense · 5 anos',
      icon: <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'alert-engine',
      label: 'Robô de Alertas',
      caption: 'CNH · CRLV-e · 72h · WPP',
      icon: <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'company-settings',
      label: 'Configurações',
      caption: 'Ramo de Atividade · Boot',
      icon: <Sliders className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'design-system',
      label: 'Design System Oficial',
      caption: 'Tokens, Tipografia & UI',
      icon: <Palette className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  const currentBreadcrumb: Record<ActiveView, string> = {
    'control-tower': 'Torre de Controle 360°',
    'driver-zero-app': 'Fluxo Zero-App do Motorista',
    'scale-docs': 'Operação · Escala, Liquidação SNE & CRLV-e',
    'tco-ops': 'Operação · TCO, Abastecimentos & Manutenção',
    'crud-vehicles': 'Cadastros · Veículos',
    'crud-drivers': 'Cadastros · Motoristas',
    'crud-fines': 'Cadastros · Multas / AITs',
    'crud-users': 'Cadastros · Usuários da Empresa',
    'whatsapp-channel': 'Integrações · Canal WhatsApp',
    'certificates-serpro': 'Segurança · Cofre e-CNPJ A1 & SERPRO',
    'demobilization': 'Operação · Desmobilização RENAVE / ATPV-e',
    'audit-worm': 'Compliance · Auditoria Forense WORM',
    'alert-engine': 'Automação · Robô de Alertas Automáticos',
    'company-settings': 'Configurações · Ramo de Atividade & Boot',
    'renave-dealer-dashboard': 'Painel da Garagem — Gestão & Vendas',
    'renave-dealer-ops': 'Garagem · Operação & Estoque',
    'dealer-stock': 'Garagem · Pátio & Estoque',
    'dealer-entry': 'Garagem · Compra & Entrada de Veículos',
    'dealer-sale': 'Garagem · Vendas & Fechamento',
    'dealer-people': 'Garagem · Clientes & Parceiros',
    'dealer-renave-book': 'Documentação · RENAVE & Livro Art. 330',
    'fiscal': 'Fiscal · Documentos, Regras & Conciliação',
    'design-system': 'Design System Oficial',
  };

  if (publicDriverToken) {
    return <PublicDriverZeroAppView token={decodeURIComponent(publicDriverToken)} />;
  }

  if (!session) {
    return (
      <LoginBladeView
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onAuthenticated={handleLoginSuccess}
      />
    );
  }

  const companyCnpjDisplay =
    formatCnpjDisplay(companySettings?.profile?.cnpj) ||
    overview?.company.cnpj ||
    formatCnpjDisplay(session.user.cnpj) ||
    '55.360.360/0001-96';
  const companyDisplayName =
    companySettings?.profile?.tradeName ||
    companySettings?.profile?.legalName ||
    overview?.company.name ||
    session.user.tenantName ||
    'SoftHam Frotas 360';

  const activeProfile: BusinessProfile =
    companySettings?.businessProfile ?? session.user.businessProfile ?? 'FROTA';

  const enabledModules = resolveEnabledModulesFromState(
    companySettings,
    session.user.businessProfile,
  );

  const homeView: ActiveView = resolveHomeViewFromState(
    companySettings,
    session.user.businessProfile,
  );

  const tabLabels: Record<ActiveView, string> = {
    'control-tower': 'Torre 360°',
    'driver-zero-app': 'Zero-App Motorista',
    'scale-docs': 'Escala & SNE',
    'tco-ops': 'TCO & Custos',
    'crud-vehicles': 'Veículos',
    'crud-drivers': 'Motoristas',
    'crud-fines': 'Multas / AITs',
    'crud-users': 'Usuários',
    'whatsapp-channel': 'WhatsApp',
    'certificates-serpro': 'Cofre A1 & SERPRO',
    'demobilization': 'Mapa 27 UFs',
    'audit-worm': 'Auditoria WORM',
    'alert-engine': 'Robô de Alertas',
    'company-settings': 'Configurações',
    'renave-dealer-dashboard': 'Painel da Garagem',
    'renave-dealer-ops': 'Pátio & Estoque',
    'dealer-stock': 'Pátio & Estoque',
    'dealer-entry': 'Compra & Entrada',
    'dealer-sale': 'Vendas & Saída',
    'dealer-people': 'Clientes',
    'dealer-renave-book': 'RENAVE & Art. 330',
    'fiscal': 'Fiscal',
    'design-system': 'Design System',
  };

  const effectiveTabs: ActiveView[] = openTabs.includes(homeView)
    ? openTabs
    : [homeView, ...openTabs];

  const workspaceTabItems: WorkspaceTabItem[] = effectiveTabs.map((id) => ({
    id,
    label: tabLabels[id] ?? id,
    closable: id !== homeView,
    isHome: id === homeView,
  }));

  const handleCloseTab = (tabId: string) => {
    const view = tabId as ActiveView;
    if (view === homeView) return;
    setOpenTabs((prev) => {
      const idx = prev.indexOf(view);
      const next = prev.filter((id) => id !== view);
      const safeNext = next.length > 0 ? next : [homeView];
      if (activeView === view) {
        const fallback = safeNext[Math.max(0, idx - 1)] ?? homeView;
        setActiveView(fallback);
      }
      return safeNext;
    });
  };

  const handleCloseOtherTabs = () => {
    setOpenTabs([homeView]);
    setActiveView(homeView);
  };

  const activeNiches = companySettings?.activeNiches ?? [];
  const profileBadgeLabel =
    activeNiches.length > 0
      ? activeNiches.includes('FROTA') &&
        (activeNiches.includes('REVENDA_USADOS') || activeNiches.includes('CONCESSIONARIA'))
        ? 'HÍBRIDO'
        : activeNiches.includes('CONCESSIONARIA') && activeNiches.includes('REVENDA_USADOS')
          ? 'GARAGEM & CONCESS.'
          : activeNiches.includes('CONCESSIONARIA')
            ? 'CONCESSIONÁRIA'
            : activeNiches.includes('REVENDA_USADOS')
              ? 'GARAGEM & REVENDA'
              : 'FROTA'
      : activeProfile === 'GARAGEM_RENAVE'
        ? 'GARAGEM & REVENDA'
        : activeProfile === 'HIBRIDO'
          ? 'HÍBRIDO'
          : 'FROTA';

  const garageCommercialCategory: SidebarCategoryDef = {
    label: 'Garagem & Vendas',
    tone: 'cyan',
    icon: SIDEBAR_CATEGORY_ICONS.executive,
    items: [
      {
        id: 'renave-dealer-dashboard',
        label: 'Painel da Garagem',
        caption: 'Giro · Margem · Estoque',
      },
      {
        id: 'dealer-stock',
        label: 'Pátio & Estoque',
        caption: 'Veículos · Preparação · Custos',
      },
      {
        id: 'dealer-entry',
        label: 'Compra & Entrada',
        caption: 'Avaliação · NF-e · Entrada',
      },
      {
        id: 'dealer-sale',
        label: 'Vendas & Fechamento',
        caption: 'Venda · Saída · Margem',
      },
      {
        id: 'dealer-people',
        label: 'Clientes & Parceiros',
        caption: 'Compradores · Vendedores',
      },
    ],
  };

  const garageDocsRenaveCategory: SidebarCategoryDef = {
    label: 'Documentação & RENAVE',
    tone: 'amber',
    icon: SIDEBAR_CATEGORY_ICONS.cadastros,
    items: [
      {
        id: 'dealer-renave-book',
        label: 'RENAVE & Livro Art. 330',
        caption: 'Integração · Fila · Taxas UF',
      },
      {
        id: 'demobilization',
        label: 'Mapa 27 UFs & Regras',
        caption: 'RENAVE Usados vs ATPV-e',
      },
      {
        id: 'crud-users',
        label: 'Equipe & Despachantes',
        caption: 'Vendedores · Admin',
        counter: String(users.length),
      },
    ],
  };

  const fiscalCategory: SidebarCategoryDef = {
    label: 'Fiscal',
    tone: 'amber',
    icon: SIDEBAR_CATEGORY_ICONS.cadastros,
    items: [
      {
        id: 'fiscal',
        label: 'Fiscal',
        caption: 'Documentos · Regras · Conciliação',
      },
    ],
  };

  const filteredSystemNavItems = systemNavItems.filter(
    (item) =>
      item.id !== 'demobilization' ||
      enabledModules.has('FLEET_DEMOBILIZATION') ||
      enabledModules.has('GARAGE_RENAVE_DOCS'),
  );

  const repOneCategories: SidebarCategoryDef[] = [
    ...(enabledModules.has('GARAGE_SALES') ? [garageCommercialCategory] : []),
    ...(enabledModules.has('GARAGE_RENAVE_DOCS') ? [garageDocsRenaveCategory] : []),
    ...(enabledModules.has('FLEET_EXECUTIVE')
      ? [
          {
            label: 'Operação Executiva',
            tone: 'cyan' as const,
            icon: SIDEBAR_CATEGORY_ICONS.executive,
            items: executiveNavItems.map((i) => ({
              id: i.id,
              label: i.label,
              caption: i.caption,
              counter: i.counter,
            })),
          },
        ]
      : []),
    ...(enabledModules.has('FLEET_CRUDS')
      ? [
          {
            label: 'Cadastros (2 Abas)',
            tone: 'amber' as const,
            icon: SIDEBAR_CATEGORY_ICONS.cadastros,
            items: crudNavItems.map((i) => ({
              id: i.id,
              label: i.label,
              caption: i.caption,
              counter: i.counter,
            })),
          },
        ]
      : []),
    ...(enabledModules.has('FISCAL') ? [fiscalCategory] : []),
    {
      label: 'Sistema & Compliance',
      tone: 'emerald',
      icon: SIDEBAR_CATEGORY_ICONS.sistema,
      items: filteredSystemNavItems.map((i) => ({
        id: i.id,
        label: i.label,
        caption: i.caption,
        counter: i.counter,
      })),
    },
  ];

  const navIconByView: Partial<Record<ActiveView, React.ReactNode>> = {
    ...Object.fromEntries(
      [...executiveNavItems, ...crudNavItems, ...systemNavItems].map((i) => [i.id, i.icon]),
    ),
    'renave-dealer-dashboard': <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
    'dealer-stock': <Truck className="w-4 h-4 shrink-0" aria-hidden="true" />,
    'dealer-entry': <ArrowRightLeft className="w-4 h-4 shrink-0" aria-hidden="true" />,
    'dealer-sale': <Gauge className="w-4 h-4 shrink-0" aria-hidden="true" />,
    'dealer-people': <Users className="w-4 h-4 shrink-0" aria-hidden="true" />,
    'dealer-renave-book': <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />,
    'fiscal': <FileCheck2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
  };

  const renderNavGroup = (heading: string, items: SidebarNavItem[]) => (
    <div className="flex flex-col gap-1">
      <p className="px-3 pt-2 pb-1 font-data text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
        {heading}
      </p>
      {items.map((item) => {
        const active = activeView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              openViewTab(item.id);
              setMobileMenuOpen(false);
            }}
            className={`relative w-full text-left px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 transition-colors cursor-pointer ${
              active
                ? 'text-[#FDFEFF]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)]/70 hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId="sidebar-active-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-[#033744]/95 border border-[#68ACBF]/40 shadow-[0_8px_24px_-12px_rgba(4,124,148,0.65)]"
              />
            )}
            <div className="relative z-10 flex items-center gap-3 min-w-0">
              <span className={active ? 'text-[#68ACBF]' : 'text-[var(--text-muted)]'}>
                {item.icon}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{item.label}</p>
                <p
                  className={`text-[11px] truncate ${
                    active ? 'text-[#9CB9C1]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {item.caption}
                </p>
              </div>
            </div>
            {item.counter && (
              <span
                className={`relative z-10 font-data text-[11px] font-bold px-1.5 py-0.5 rounded ${
                  active
                    ? 'bg-[#047C94] text-[#FDFEFF]'
                    : 'bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {item.counter}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const pendingReadinessItems = (companySettings?.readiness?.items ?? []).filter(
    (item) => item.status !== 'ok',
  );
  const showCompleteProfileBanner =
    session.user.role.toUpperCase() === 'ADMIN' &&
    !dismissedProfileBanner &&
    activeView !== 'company-settings' &&
    Boolean(
      companySettings?.readiness &&
        !companySettings.readiness.isReady &&
        pendingReadinessItems.length > 0,
    );

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between overflow-y-auto">
      <div>
        <div className="h-16 px-5 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0">
          <SoftHamLogo />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="lg:hidden p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Navegação principal" className="p-3.5 flex flex-col gap-3">
          {repOneCategories.map((cat) => (
            <React.Fragment key={cat.label}>
              {renderNavGroup(
                cat.label,
                cat.items.map((item) => ({
                  id: item.id as ActiveView,
                  label: item.label,
                  caption: item.caption ?? '',
                  icon:
                    navIconByView[item.id as ActiveView] ?? (
                      <Sliders className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ),
                  counter: item.counter,
                })),
              )}
            </React.Fragment>
          ))}
        </nav>
      </div>

      {/* Bottom Workspace Controls */}
      <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col gap-2.5 shrink-0">
        <div className="text-xs">
          <p className="font-bold text-[var(--text-primary)] truncate">
            {overview?.company.name || session.user.tenantName || 'SoftHam Frotas 360'}
          </p>
          <p className="font-data text-[11px] text-[var(--text-muted)] mt-0.5">
            CNPJ {companyCnpjDisplay}
          </p>
          <p className="font-data text-[11px] text-[#047C94] dark:text-[#68ACBF] mt-0.5 truncate">
            {session.user.name} · {session.user.role}
          </p>
          <p className="font-data text-[10px] text-[var(--status-regular)] mt-1">
            SaveInCloud RLS+FORCE · {overview?.auditCount ?? 0} WORM
          </p>
        </div>

        <button
          type="button"
          onClick={() => void reloadAll(session.accessToken)}
          disabled={loadingOverview}
          className="w-full h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {loadingOverview ? 'Sincronizando...' : 'Atualizar dados (SaveInCloud)'}
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full h-9 px-3 rounded-lg text-xs font-medium text-[var(--status-critical)] hover:bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)]/60 flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          Sair
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen softham-ambient-canvas text-[var(--text-primary)] flex flex-col">
      {/* Desktop Sidebar Padrão RepOne v2 (Trilho 64px ↔ 260px auto-ocultável) */}
      <RepOneSidebar
        activeView={activeView}
        onSelectView={(id) => openViewTab(id as ActiveView)}
        onOpenIris={() => setIrisOpen(true)}
        onLogout={handleLogout}
        companyName={companyDisplayName}
        userName={session.user.name}
        userRole={session.user.role}
        categories={repOneCategories}
      />

      {/* Mobile Drawer Overlay */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-black/65 backdrop-blur-md"
              onClick={() => setMobileMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative z-10 w-[272px] max-w-[85vw] glass-chrome border-r border-[var(--border-subtle)] h-full"
            >
              {renderSidebarContent()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col lg:pl-[var(--sb-w,64px)] pb-10 transition-[padding] duration-200 ease-[cubic-bezier(.2,.8,.2,1)]">
        <header className="h-14 px-4 sm:px-6 lg:px-8 glass-chrome border-b border-[var(--border-subtle)] sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden lg:flex items-center mr-2">
              <SoftHamLogo />
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-[var(--text-muted)] hidden sm:inline whitespace-nowrap">
                SoftHam Frotas 360
              </span>
              <span className="text-[var(--text-muted)] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-bold text-[var(--text-primary)] truncate">
                {currentBreadcrumb[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openViewTab('company-settings')}
              title="Alterar ramo de atividade no boot"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.1em] text-[#2DD4BF] hover:bg-[#2DD4BF]/20 transition-colors cursor-pointer"
            >
              <Sliders className="w-3 h-3" />
              {profileBadgeLabel}
            </button>
            <InstallAppButton />
            <button
              type="button"
              onClick={() => setIrisOpen(true)}
              className="h-9 px-3 rounded-lg text-xs font-medium text-[#047C94] dark:text-[#68ACBF] hover:text-[#FDFEFF] bg-[#047C94]/12 hover:bg-[#047C94] hover:shadow-[0_0_16px_rgba(104,172,191,0.32)] border border-[#047C94]/35 inline-flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquareText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Perguntar à IRIS</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
              className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)]/80 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
                  <span className="hidden sm:inline">Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#047C94]" aria-hidden="true" />
                  <span className="hidden sm:inline">Dark Mode</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Barra de Abas MDI de Formulários Abertos (Estilo RepOne v1) */}
        <WorkspaceTabsBar
          tabs={workspaceTabItems}
          activeTabId={activeView}
          onSelectTab={(id) => setActiveView(id as ActiveView)}
          onCloseTab={handleCloseTab}
          onCloseOthers={handleCloseOtherTabs}
        />

        <main className="flex-1 w-full px-4 sm:px-5 lg:px-6 py-4 lg:py-5">
          {lastPublicLink && (
            <div className="mb-4 rounded-xl px-4 py-3 bg-[#033744]/85 border border-[#68ACBF]/45 text-xs text-[#FDFEFF] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-bold text-[#68ACBF]">Link Zero-App gerado (sem login): </span>
                <a
                  href={lastPublicLink}
                  target="_blank"
                  rel="noreferrer"
                  className="font-data underline break-all"
                >
                  {lastPublicLink}
                </a>
              </div>
              <button
                type="button"
                onClick={() => setLastPublicLink('')}
                className="text-[11px] text-[#9CB9C1] hover:text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}
          {showCompleteProfileBanner && companySettings?.readiness && (
            <div className="mb-4 rounded-xl px-4 py-3 glass-surface border border-amber-500/40 bg-amber-500/12 text-xs flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-amber-900 dark:text-amber-200">
                  Complete o cadastro da empresa ({companySettings.readiness.readyCount}/
                  {companySettings.readiness.totalCount} itens prontos ·{' '}
                  {companySettings.readiness.scorePct}%)
                </p>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-100/80 mt-0.5 line-clamp-2 sm:line-clamp-1">
                  Pendências:{' '}
                  {pendingReadinessItems
                    .slice(0, 2)
                    .map((item) => item.label)
                    .join(', ')}
                  {pendingReadinessItems.length > 2
                    ? ` (+${pendingReadinessItems.length - 2})`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openViewTab('company-settings')}
                  className="h-8 px-3 rounded-lg bg-[#047C94] hover:bg-[#058CA8] text-[#FDFEFF] font-bold text-[11px] cursor-pointer transition-colors"
                >
                  Completar cadastro
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedProfileBanner(true)}
                  className="h-8 px-2.5 rounded-lg text-[11px] text-amber-800 hover:text-amber-950 dark:text-amber-200/80 dark:hover:text-white cursor-pointer transition-colors"
                >
                  Lembrar depois
                </button>
              </div>
            </div>
          )}
          {effectiveTabs.map((tabId) => (
            <div key={tabId} className={activeView === tabId ? 'block' : 'hidden'}>
              {tabId === 'control-tower' &&
                (overviewError ? (
                  <div className="rounded-xl glass-surface p-6 text-center">
                    <p className="text-sm font-bold text-[var(--status-critical)]">
                      {overviewError}
                    </p>
                    <button
                      type="button"
                      onClick={() => void reloadAll(session.accessToken)}
                      className="mt-3 px-4 py-2 rounded-lg bg-[#047C94] text-[#FDFEFF] text-xs font-bold cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  </div>
                ) : !overview ? (
                  <div className="rounded-xl glass-surface p-8 text-center font-data text-xs text-[var(--text-muted)]">
                    Carregando Torre de Controle 360° do SaveInCloud (RLS+FORCE)...
                  </div>
                ) : (
                  <ControlTower
                    company={overview.company}
                    infractions={overview.infractions}
                    complianceAlerts={overview.complianceAlerts}
                    driverRankings={overview.driverRankings}
                    plateRankings={overview.plateRankings}
                    periodReport={overview.periodReport}
                    period={towerPeriod}
                    periodLoading={towerPeriodLoading}
                    onPeriodChange={(next) => void handleTowerPeriodChange(next)}
                    elapsedSeconds={elapsedSeconds}
                    onSendWhatsAppLink={handleSendWhatsAppLink}
                    onBatchSendWhatsAppLinks={handleBatchSendWhatsAppLinks}
                    onOpenDriverFlow={handleOpenDriverFlow}
                    onNavigateModule={handleNavigateModule}
                  />
                ))}

              {tabId === 'crud-vehicles' && (
                <VehiclesCrud
                  companyCnpj={companyCnpjDisplay}
                  vehicles={overview?.vehicles ?? []}
                  onCreate={async (payload) => {
                    await createVehicleApi(session.accessToken, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onUpdate={async (id, payload) => {
                    await updateVehicleApi(session.accessToken, id, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onDelete={async (id) => {
                    await deleteVehicleApi(session.accessToken, id);
                    await reloadAll(session.accessToken);
                  }}
                />
              )}

              {tabId === 'crud-drivers' && (
                <DriversCrud
                  drivers={overview?.drivers ?? []}
                  onCreate={async (payload) => {
                    await createDriverApi(session.accessToken, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onUpdate={async (id, payload) => {
                    await updateDriverApi(session.accessToken, id, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onDelete={async (id) => {
                    await deleteDriverApi(session.accessToken, id);
                    await reloadAll(session.accessToken);
                  }}
                />
              )}

              {tabId === 'crud-fines' && (
                <FinesCrud
                  infractions={infractions}
                  drivers={overview?.drivers ?? []}
                  onCreate={async (payload) => {
                    await createFineApi(session.accessToken, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onUpdate={async (id, payload) => {
                    await updateFineApi(session.accessToken, id, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onDelete={async (id) => {
                    await deleteFineApi(session.accessToken, id);
                    await reloadAll(session.accessToken);
                  }}
                  onCancel={async (id, reason) => {
                    await cancelFineApi(session.accessToken, id, reason);
                    await reloadAll(session.accessToken);
                  }}
                />
              )}

              {tabId === 'crud-users' && (
                <UsersCrud
                  companyCnpj={companyCnpjDisplay}
                  hasFleetAndGarage={
                    activeNiches.includes('FROTA') &&
                    (activeNiches.includes('REVENDA_USADOS') || activeNiches.includes('CONCESSIONARIA'))
                  }
                  users={users}
                  onCreate={async (payload) => {
                    await createUserApi(session.accessToken, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onUpdate={async (id, payload) => {
                    await updateUserApi(session.accessToken, id, payload);
                    await reloadAll(session.accessToken);
                  }}
                  onDelete={async (id) => {
                    await deleteUserApi(session.accessToken, id);
                    await reloadAll(session.accessToken);
                  }}
                />
              )}

              {import.meta.env.DEV && tabId === 'driver-zero-app' && (
                <DriverZeroApp
                  infractions={infractions}
                  selectedInfractionId={selectedInfractionId}
                  elapsedSeconds={elapsedSeconds}
                  onSelectInfraction={setSelectedInfractionId}
                  onConfirmIndication={handleConfirmIndication}
                  onContestInfraction={handleContestInfraction}
                  onBackToTower={() => setActiveView('control-tower')}
                />
              )}

              {tabId === 'scale-docs' && (
                <FleetScaleAndDocsView
                  authToken={session.accessToken}
                  vehicles={overview?.vehicles ?? []}
                  drivers={overview?.drivers ?? []}
                  infractions={infractions}
                  onDataChanged={() => reloadAll(session.accessToken)}
                />
              )}

              {tabId === 'tco-ops' && (
                <TcoOperationsView
                  authToken={session.accessToken}
                  vehicles={overview?.vehicles ?? []}
                  drivers={overview?.drivers ?? []}
                  onDataChanged={() => reloadAll(session.accessToken)}
                />
              )}

              {tabId === 'whatsapp-channel' && (
                <WhatsappChannelView
                  authToken={session.accessToken}
                  companyCnpj={companyCnpjDisplay}
                />
              )}

              {tabId === 'certificates-serpro' && (
                <CertificateVaultView
                  authToken={session.accessToken}
                  companyCnpj={companyCnpjDisplay}
                  onDataChanged={() => reloadAll(session.accessToken)}
                />
              )}

              {tabId === 'demobilization' && (
                <DemobilizationView
                  authToken={session.accessToken}
                  vehicles={overview?.vehicles ?? []}
                  onDataChanged={() => reloadAll(session.accessToken)}
                />
              )}

              {tabId === 'audit-worm' && (
                <AuditWormView
                  authToken={session.accessToken}
                  companyCnpj={companyCnpjDisplay}
                />
              )}

              {tabId === 'alert-engine' && (
                <AlertAutomationView authToken={session.accessToken} />
              )}

              {tabId === 'company-settings' && (
                <CompanySettingsView
                  authToken={session.accessToken}
                  userRole={session.user.role}
                  companyName={companyDisplayName}
                  currentSettings={companySettings}
                  initialTab={settingsInitialTab}
                  initialTabNonce={settingsTabNonce}
                  onOpenView={(v) => openViewTab(v as ActiveView)}
                  onSettingsSaved={(saved) => {
                    const prevHome = resolveHomeViewFromState(
                      companySettings,
                      session.user.businessProfile,
                    );
                    const nextHome = resolveHomeViewFromState(saved, saved.businessProfile);
                    const prevNichesKey = (companySettings?.activeNiches ?? []).join(',');
                    const nextNichesKey = (saved.activeNiches ?? []).join(',');
                    const profileChanged =
                      saved.businessProfile !==
                        (companySettings?.businessProfile ?? session.user.businessProfile) ||
                      nextNichesKey !== prevNichesKey ||
                      nextHome !== prevHome;

                    setCompanySettings(saved);
                    const updatedSession: LoginByNameResponse = {
                      ...session,
                      user: {
                        ...session.user,
                        businessProfile: saved.businessProfile,
                      },
                    };
                    setSession(updatedSession);
                    try {
                      sessionStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(updatedSession));
                    } catch {
                      // ignore
                    }
                    if (profileChanged) {
                      setOpenTabs([nextHome]);
                      setActiveView(nextHome);
                    }
                    void reloadAll(session.accessToken);
                  }}
                />
              )}

              {tabId === 'renave-dealer-dashboard' && (
                <GaragePanelContainer
                  authToken={session.accessToken}
                  companyName={companyDisplayName}
                  userRole={session.user.role}
                  activeNiches={activeNiches}
                  onNavigate={(target) => openViewTab(target)}
                  onPickSaleVehicle={setDealerSaleVehicleId}
                />
              )}

              {(tabId === 'renave-dealer-ops' ||
                tabId === 'dealer-stock' ||
                tabId === 'dealer-entry' ||
                tabId === 'dealer-sale' ||
                tabId === 'dealer-people' ||
                tabId === 'dealer-renave-book') && (
                <RenaveDealerOperationsView
                  authToken={session.accessToken}
                  userRole={session.user.role}
                  onNavigate={(target) => openViewTab(target)}
                  saleVehicleId={dealerSaleVehicleId}
                  onPickSaleVehicle={setDealerSaleVehicleId}
                  onSaleVehicleConsumed={() => setDealerSaleVehicleId(null)}
                  initialTab={
                    tabId === 'dealer-entry'
                      ? 'entry'
                      : tabId === 'dealer-sale'
                        ? 'sale'
                        : tabId === 'dealer-people'
                          ? 'people'
                          : tabId === 'dealer-renave-book'
                            ? 'book'
                            : 'stock'
                  }
                />
              )}

              {tabId === 'fiscal' && (
                <FiscalView
                  authToken={session.accessToken}
                  userRole={session.user.role}
                  companyName={companyDisplayName}
                />
              )}

              {tabId === 'design-system' && (
                <DesignSystemShowcase
                  theme={theme}
                  onToggleTheme={() =>
                    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
                  }
                />
              )}
            </div>
          ))}
        </main>
      </div>

      <IrisAssistantDrawer
        open={irisOpen}
        onClose={() => setIrisOpen(false)}
        infractions={infractions}
        elapsedSeconds={elapsedSeconds}
        onOpenDriverFlow={handleOpenDriverFlow}
        authToken={session.accessToken}
      />

      <RepOneStatusBar
        cnpj={companyCnpjDisplay}
        companyName={companyDisplayName}
        dbMode="cloud"
      />
    </div>
  );
}
