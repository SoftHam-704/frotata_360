import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Moon,
  Palette,
  RefreshCw,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { ControlTower } from './components/ControlTower';
import { DesignSystemShowcase } from './components/DesignSystemShowcase';
import { DriverZeroApp } from './components/DriverZeroApp';
import { IrisAssistantDrawer } from './components/IrisAssistantDrawer';
import { LoginScreen } from './components/LoginScreen';
import { SoftHamLogo } from './components/ui/Primitives';
import {
  confirmFineIndicationApi,
  contestFineIndicationApi,
  createDriverApi,
  createFineApi,
  createVehicleApi,
  dispatchFineLinkApi,
  fetchControlTowerOverviewApi,
  fetchCurrentUserApi,
  type ControlTowerOverviewResponse,
  type LoginByNameResponse,
} from './lib/apiClient';

type ActiveView = 'control-tower' | 'driver-zero-app' | 'design-system';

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

export default function App() {
  const [session, setSession] = useState<LoginByNameResponse | null>(loadStoredSession);
  const [activeView, setActiveView] = useState<ActiveView>('control-tower');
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
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [selectedInfractionId, setSelectedInfractionId] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [irisOpen, setIrisOpen] = useState(false);

  const reloadOverview = useCallback(async (token: string) => {
    setLoadingOverview(true);
    setOverviewError('');
    try {
      const data = await fetchControlTowerOverviewApi(token);
      setOverview(data);
      setElapsedSeconds(0);
      setSelectedInfractionId((prev) =>
        data.infractions.some((i) => i.id === prev) ? prev : data.infractions[0]?.id ?? '',
      );
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Falha ao carregar dados do SaveInCloud.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  // Sync Tailwind .dark class on <html>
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

  // Load live SaveInCloud Postgres overview when authenticated
  useEffect(() => {
    if (!session?.accessToken) {
      setOverview(null);
      return;
    }
    void reloadOverview(session.accessToken);
  }, [session?.accessToken, reloadOverview]);

  // Validate hydrated session token against API (clear on 401/403)
  useEffect(() => {
    if (!session?.accessToken) return;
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
    return () => {
      cancelled = true;
    };
  }, [session?.accessToken]);

  const handleLoginSuccess = (nextSession: LoginByNameResponse) => {
    try {
      sessionStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(nextSession));
    } catch {
      // ignore
    }
    setSession(nextSession);
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY_SESSION);
    } catch {
      // ignore
    }
    setIrisOpen(false);
    setMobileMenuOpen(false);
    setSession(null);
  };

  // Live 1-second clock for 72h urgency countdowns
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const infractions = overview?.infractions ?? [];

  const handleSendWhatsAppLink = async (infractionId: string) => {
    if (!session?.accessToken) return;
    await dispatchFineLinkApi(session.accessToken, infractionId);
    await reloadOverview(session.accessToken);
  };

  const handleOpenDriverFlow = (infractionId: string) => {
    setSelectedInfractionId(infractionId);
    setActiveView('driver-zero-app');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmIndication = async (infractionId: string, cpfLast4: string) => {
    if (!session?.accessToken) return;
    await confirmFineIndicationApi(session.accessToken, infractionId, cpfLast4);
    await reloadOverview(session.accessToken);
  };

  const handleContestInfraction = async (infractionId: string, reason: string) => {
    if (!session?.accessToken) return;
    await contestFineIndicationApi(session.accessToken, infractionId, reason);
    await reloadOverview(session.accessToken);
  };

  const handleCreateVehicle = async (payload: {
    plate: string;
    renavam: string;
    uf: string;
    modelName: string;
    crlvExpiresAt?: string;
  }) => {
    if (!session?.accessToken) return;
    await createVehicleApi(session.accessToken, payload);
    await reloadOverview(session.accessToken);
  };

  const handleCreateDriver = async (payload: {
    name: string;
    cpf: string;
    cnhNumber: string;
    cnhCategory: string;
    cnhExpiresAt: string;
    phoneWhatsapp?: string;
  }) => {
    if (!session?.accessToken) return;
    await createDriverApi(session.accessToken, payload);
    await reloadOverview(session.accessToken);
  };

  const handleCreateFine = async (payload: {
    plate: string;
    aitNumber: string;
    issuingAgency?: string;
    infractionCode?: string;
    description: string;
    originalAmountCents: number;
    driverId?: string | null;
  }) => {
    if (!session?.accessToken) return;
    await createFineApi(session.accessToken, payload);
    await reloadOverview(session.accessToken);
  };

  const openUrgentCount = infractions.filter(
    (i) => i.status === 'pending_driver' || i.status === 'link_sent'
  ).length;

  const navItems: {
    id: ActiveView;
    label: string;
    caption: string;
    icon: React.ReactNode;
    counter?: string;
  }[] = [
    {
      id: 'control-tower',
      label: 'Torre de Controle 360°',
      caption: 'KPIs, Fila 72h & Ranking',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
      counter: openUrgentCount > 0 ? String(openUrgentCount).padStart(2, '0') : undefined,
    },
    {
      id: 'driver-zero-app',
      label: 'Fluxo Zero-App (390px)',
      caption: 'PWA Motorista & CRLV-e',
      icon: <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'design-system',
      label: 'Design System Oficial',
      caption: 'Tokens, Tipografia & UI',
      icon: <Palette className="w-4 h-4 shrink-0" aria-hidden="true" />,
    },
  ];

  const currentBreadcrumb = {
    'control-tower': 'Torre de Controle 360°',
    'driver-zero-app': 'Fluxo Zero-App do Motorista',
    'design-system': 'Design System Oficial',
  }[activeView];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="h-16 px-5 border-b border-[var(--border-subtle)] flex items-center justify-between">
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

        <nav aria-label="Navegação principal" className="p-3.5 flex flex-col gap-1.5">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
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
                        : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                    }`}
                  >
                    {item.counter}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Workspace Controls */}
      <div className="p-4 border-t border-[var(--border-subtle)] flex flex-col gap-3">
        <div className="text-xs">
          <p className="font-bold text-[var(--text-primary)] truncate">
            {overview?.company.name || session?.user.tenantName || 'SoftHam Frotas 360'}
          </p>
          {(overview?.company.cnpj || session?.user.cnpj) && (
            <p className="font-data text-[11px] text-[var(--text-muted)] mt-0.5">
              CNPJ {overview?.company.cnpj || formatCnpjDisplay(session?.user.cnpj)}
            </p>
          )}
          <p className="font-data text-[11px] text-[#047C94] dark:text-[#68ACBF] mt-0.5 truncate">
            {session?.user.name} · {session?.user.role}
          </p>
          <p className="font-data text-[10px] text-[var(--status-regular)] mt-1">
            SaveInCloud RLS+FORCE · {overview?.auditCount ?? 0} WORM
          </p>
        </div>

        <button
          type="button"
          onClick={() => session?.accessToken && void reloadOverview(session.accessToken)}
          disabled={loadingOverview}
          className="w-full h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} aria-hidden="true" />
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

  if (!session) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen softham-ambient-canvas text-[var(--text-primary)] flex">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col w-[260px] shrink-0 glass-chrome border-r border-[var(--border-subtle)] sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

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
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Glass Top Bar */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 glass-chrome border-b border-[var(--border-subtle)] sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir navegação"
              className="lg:hidden min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-[var(--text-muted)] hidden sm:inline whitespace-nowrap">
                SoftHam Frotas 360
              </span>
              <span className="text-[var(--text-muted)] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-bold text-[var(--text-primary)] truncate">
                {currentBreadcrumb}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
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

        {/* Viewport Container with Smooth View Transitions */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'control-tower' && (
                overviewError ? (
                  <div className="rounded-xl glass-surface p-6 text-center">
                    <p className="text-sm font-bold text-[var(--status-critical)]">{overviewError}</p>
                    <button
                      type="button"
                      onClick={() => void reloadOverview(session.accessToken)}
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
                    monthlyHistory={overview.monthlyHistory}
                    kpis={overview.kpis}
                    vehicles={overview.vehicles}
                    drivers={overview.drivers}
                    elapsedSeconds={elapsedSeconds}
                    onSendWhatsAppLink={handleSendWhatsAppLink}
                    onOpenDriverFlow={handleOpenDriverFlow}
                    onCreateVehicle={handleCreateVehicle}
                    onCreateDriver={handleCreateDriver}
                    onCreateFine={handleCreateFine}
                  />
                )
              )}

              {activeView === 'driver-zero-app' && (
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

              {activeView === 'design-system' && (
                <DesignSystemShowcase
                  theme={theme}
                  onToggleTheme={() =>
                    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
                  }
                />
              )}
            </motion.div>
          </AnimatePresence>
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
    </div>
  );
}
