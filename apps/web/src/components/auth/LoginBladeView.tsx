import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import {
  CompanyUserRecord,
  INITIAL_COMPANY_USERS,
} from '../../data/crudSeedData';
import {
  changePasswordApi,
  loginByCnpjAndNameApi,
  type LoginByNameResponse,
} from '../../lib/apiClient';
import { maskCnpj } from '../crud/CrudFormSection';
import { PetrolAtmosphere, ReticleMark } from '../ui/PetrolAtmosphere';
import { SoftHamEmblem } from '../ui/SoftHamBrandMark';

const STORAGE_KEY_CNPJ = 'softham_frotas360_login_cnpj';
const STORAGE_KEY_REMEMBER = 'softham_frotas360_login_lembrar';

export interface AuthenticatedOperator {
  id: string;
  firstName: string;
  lastName: string;
  companyCnpj: string;
  role: CompanyUserRecord['role'];
}

interface LoginBladeViewProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onAuthenticated: (session: LoginByNameResponse) => void;
  onCancelPreview?: () => void;
}

type BladeMode = 'login' | 'change-password' | 'sucesso';

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/* ============================================================================
 * Precision 360° Orbital Geometry for the Auth Blade Backdrop
 * ============================================================================ */
function BladeOrbitalBackdrop({ locked }: { locked: boolean }) {
  return (
    <svg
      viewBox="0 0 420 420"
      className="pointer-events-none absolute -right-24 -bottom-24 w-[420px] h-[420px] opacity-65"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="blade-orb-ring" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={locked ? '#10B981' : '#68ACBF'} stopOpacity="0.6" />
          <stop offset="50%" stopColor="#047C94" stopOpacity="0.2" />
          <stop offset="100%" stopColor={locked ? '#10B981' : '#74A7AA'} stopOpacity="0.04" />
        </linearGradient>
      </defs>

      {/* Outer slow orbital dashed track */}
      <motion.g
        style={{ transformOrigin: '210px 210px' }}
        animate={{ rotate: locked ? 0 : 360 }}
        transition={{ duration: 48, repeat: locked ? 0 : Infinity, ease: 'linear' }}
      >
        <circle
          cx="210"
          cy="210"
          r="182"
          fill="none"
          stroke="url(#blade-orb-ring)"
          strokeWidth="1.2"
          strokeDasharray="6 10"
        />
        <circle cx="210" cy="28" r="3" fill={locked ? '#10B981' : '#68ACBF'} />
      </motion.g>

      {/* Middle counter-rotating calibrated ring */}
      <motion.g
        style={{ transformOrigin: '210px 210px' }}
        animate={{ rotate: locked ? 0 : -360 }}
        transition={{ duration: 36, repeat: locked ? 0 : Infinity, ease: 'linear' }}
      >
        <circle
          cx="210"
          cy="210"
          r="138"
          fill="none"
          stroke={locked ? 'rgba(16, 185, 129, 0.35)' : 'rgba(104, 172, 191, 0.22)'}
          strokeWidth="1"
        />
        <path
          d="M 210 72 A 138 138 0 0 1 348 210"
          fill="none"
          stroke={locked ? '#10B981' : '#68ACBF'}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </motion.g>

      {/* Inner core ring */}
      <circle
        cx="210"
        cy="210"
        r="92"
        fill="none"
        stroke="rgba(156, 185, 193, 0.14)"
        strokeWidth="1"
        strokeDasharray="2 6"
      />
    </svg>
  );
}

export function LoginBladeView({
  theme,
  onToggleTheme,
  onAuthenticated,
  onCancelPreview,
}: LoginBladeViewProps) {
  const [cnpj, setCnpj] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CNPJ);
      if (saved) return maskCnpj(saved);
    } catch {
      // ignore
    }
    return '';
  });

  const [firstName, setFirstName] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_REMEMBER);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.nome === 'string') return parsed.nome;
      }
    } catch {
      // ignore
    }
    return '';
  });

  const [lastName, setLastName] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_REMEMBER);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.sobrenome === 'string') return parsed.sobrenome;
      }
    } catch {
      // ignore
    }
    return '';
  });

  const [rememberMe, setRememberMe] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(STORAGE_KEY_REMEMBER));
    } catch {
      return false;
    }
  });

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  // Forced password change step (Alvenar first-access rule)
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [pendingSession, setPendingSession] = useState<LoginByNameResponse | null>(null);
  const [pendingOperator, setPendingOperator] = useState<AuthenticatedOperator | null>(null);

  const [mode, setMode] = useState<BladeMode>('login');
  const [errorMessage, setErrorMessage] = useState('');
  const [shakeTick, setShakeTick] = useState(0);
  const [successOperator, setSuccessOperator] = useState<AuthenticatedOperator | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Subtle cursor-reactive glass spotlight inside the right Auth Blade
  const bladeRef = useRef<HTMLDivElement | null>(null);
  const [bladeSpot, setBladeSpot] = useState({ x: 240, y: 180, active: false });

  const cnpjInputRef = useRef<HTMLInputElement | null>(null);
  const firstNameInputRef = useRef<HTMLInputElement | null>(null);
  const lastNameInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  // Smart autofocus on the first empty field (Alvenar behavior)
  useEffect(() => {
    if (mode !== 'login') return;
    if (!cnpj.trim()) cnpjInputRef.current?.focus();
    else if (!firstName.trim()) firstNameInputRef.current?.focus();
    else if (!lastName.trim()) lastNameInputRef.current?.focus();
    else passwordInputRef.current?.focus();
  }, [mode]);

  const cnpjDigits = cnpj.replace(/\D/g, '');
  const companyMatched = cnpjDigits.length === 14;

  const triggerError = (msg: string) => {
    setErrorMessage(msg);
    setShakeTick((t) => t + 1);
  };

  const triggerSuccessBladeSweep = (
    session: LoginByNameResponse,
    operator: AuthenticatedOperator,
  ) => {
    setSuccessOperator(operator);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      onAuthenticated(session);
      return;
    }

    setMode('sucesso');
    window.setTimeout(() => {
      onAuthenticated(session);
    }, 1250);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (cnpjDigits.length !== 14) {
      triggerError('Informe o CNPJ completo da empresa (14 dígitos).');
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !password.trim()) {
      triggerError('CNPJ, nome, sobrenome ou senha inválidos.');
      return;
    }

    setSubmitting(true);

    try {
      const session = await loginByCnpjAndNameApi({
        cnpj,
        nome: firstName.trim(),
        sobrenome: lastName.trim(),
        senha: password,
      });

      // Persist CNPJ + optional Remember Me (password is NEVER persisted)
      try {
        localStorage.setItem(STORAGE_KEY_CNPJ, cnpjDigits);
        if (rememberMe) {
          localStorage.setItem(
            STORAGE_KEY_REMEMBER,
            JSON.stringify({
              nome: firstName.trim(),
              sobrenome: lastName.trim(),
            }),
          );
        } else {
          localStorage.removeItem(STORAGE_KEY_REMEMBER);
        }
      } catch {
        // ignore
      }

      setPassword('');

      const nameParts = (session.user.name || `${firstName} ${lastName}`).trim().split(/\s+/);
      const operator: AuthenticatedOperator = {
        id: session.user.id,
        firstName: session.user.nome || nameParts[0] || firstName.trim(),
        lastName: session.user.sobrenome || nameParts.slice(1).join(' ') || lastName.trim(),
        companyCnpj: maskCnpj(session.user.cnpj || cnpjDigits),
        role: (session.user.role as CompanyUserRecord['role']) || 'OPERATOR',
      };

      if (session.user.deveTrocarSenha) {
        setSubmitting(false);
        setPendingSession(session);
        setPendingOperator(operator);
        setMode('change-password');
        return;
      }

      triggerSuccessBladeSweep(session, operator);
    } catch (err) {
      setSubmitting(false);
      setPassword('');
      triggerError(
        err instanceof Error ? err.message : 'CNPJ, nome, sobrenome ou senha inválidos.',
      );
      passwordInputRef.current?.focus();
    }
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (newPassword.length < 6) {
      triggerError('A nova senha deve conter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      triggerError('A confirmação da nova senha não confere.');
      return;
    }
    if (!pendingSession || !pendingOperator) return;
    setSubmitting(true);
    try {
      await changePasswordApi(pendingSession.accessToken, newPassword);
      triggerSuccessBladeSweep(
        {
          ...pendingSession,
          user: { ...pendingSession.user, deveTrocarSenha: false },
        },
        pendingOperator,
      );
    } catch (err) {
      setSubmitting(false);
      triggerError(err instanceof Error ? err.message : 'Erro ao atualizar a senha.');
    }
  };

  const fillDemoUser = (userIndex: number) => {
    const sample = INITIAL_COMPANY_USERS[userIndex];
    if (!sample) return;
    setCnpj(sample.companyCnpj);
    setFirstName(sample.firstName);
    setLastName(sample.lastName);
    setPassword('frotas360');
    setErrorMessage('');
  };

  const handleKeyState = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleBladeMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = bladeRef.current?.getBoundingClientRect();
    if (!rect) return;
    setBladeSpot({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  const isSuccess = mode === 'sucesso';

  return (
    <div className="min-h-screen softham-ambient-canvas text-[var(--text-primary)] relative overflow-hidden flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Ambient architectural matrix */}
      <div
        className="pointer-events-none fixed inset-0 softham-dot-matrix opacity-40"
        aria-hidden="true"
      />

      {/* Minimal Top Bar */}
      <header className="relative z-20 w-full max-w-[1120px] mx-auto flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2.5">
          <img
            src="/frotas360-icon.png"
            alt="Frotas 360"
            className="w-9 h-9 rounded-[9px] shrink-0 shadow-[0_8px_22px_-6px_rgba(0,216,255,0.45)]"
          />
          <span
            className="h-6 w-px bg-gradient-to-b from-transparent via-[#00D8FF]/70 to-transparent"
            aria-hidden="true"
          />
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-medium tracking-[0.06em] text-[var(--text-secondary)]">
              SoftHam
            </span>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span className="text-[17px] font-bold tracking-[-0.03em] text-[var(--text-primary)]">
                Frotas
              </span>
              <span className="text-[17px] font-bold tracking-[-0.03em] text-[#047C94] dark:text-[#00D4FF]">
                360
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onCancelPreview && !isSuccess && (
            <button
              type="button"
              onClick={onCancelPreview}
              className="h-9 px-3.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors cursor-pointer whitespace-nowrap"
            >
              Voltar à Torre
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro'}
            className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)]/80 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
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

      {/* ====================================================================
       * CINEMATIC ARCHITECTURAL AUTH STAGE (Elevated Diagonal Blade Sweep)
       * ==================================================================== */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center py-6">
        <motion.div
          id="authCard"
          data-mode={mode}
          key={shakeTick}
          animate={
            shakeTick > 0
              ? { x: [0, -7, 7, -5, 5, -2, 0] }
              : { opacity: 1, y: 0 }
          }
          transition={{ duration: 0.36, ease: 'easeOut' }}
          className="relative w-full max-w-[1120px] min-h-[630px] rounded-[22px] overflow-hidden grid grid-cols-1 lg:grid-cols-12 glass-surface shadow-[0_38px_96px_-36px_rgba(1,1,1,0.95)]"
        >
          {/* ---------------- LEFT PANEL (6 cols): CLEAN EDITORIAL FORM ---------------- */}
          <section
            aria-label="Acesso ao sistema"
            className="lg:col-span-6 relative z-[2] p-7 sm:p-10 lg:py-11 lg:pl-12 lg:pr-16 flex flex-col justify-between bg-[var(--bg-surface)]/95"
          >
            <div>
              {/* Quiet Editorial Kicker */}
              <div className="flex items-center justify-between gap-2 mb-5">
                <span className="font-data text-[10px] font-bold uppercase tracking-[0.14em] text-[#047C94] dark:text-[#68ACBF]">
                  Autenticação Corporativa · Padrão Alvenar
                </span>
              </div>

              {/* Animated Recognized Company Strip */}
              <AnimatePresence initial={false}>
                {companyMatched && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                    animate={{ opacity: 1, height: 'auto', marginBottom: 18 }}
                    exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#033744]/12 dark:bg-[#033744]/40 border border-[#68ACBF]/30 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldCheck
                          className="w-4 h-4 text-[var(--status-regular)] shrink-0"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--text-primary)] truncate">
                            CNPJ {maskCnpj(cnpjDigits)}
                          </p>
                          <p className="font-data text-[10px] text-[var(--text-muted)]">
                            Porteiro SaveInCloud · RLS+FORCE
                          </p>
                        </div>
                      </div>
                      <span className="font-data text-[10px] font-bold text-[var(--status-regular)] shrink-0">
                        e-CNPJ A1
                      </span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {mode === 'change-password' && pendingOperator ? (
                <div>
                  <h1 className="text-[28px] font-bold tracking-[-0.025em] text-[var(--text-primary)] leading-tight">
                    Definir nova senha
                  </h1>
                  <p className="mt-1.5 text-xs text-[var(--text-muted)] leading-relaxed">
                    Olá, <strong className="text-[var(--text-primary)]">{pendingOperator.firstName}</strong>. Este é seu primeiro acesso — crie sua senha definitiva para entrar na Torre de Controle.
                  </p>

                  <form onSubmit={handlePasswordChangeSubmit} className="mt-6 flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="login-new-pwd"
                        className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                      >
                        Nova Senha
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="login-new-pwd"
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="w-full h-11 pl-3.5 pr-10 rounded-[10px] font-data text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border border-[var(--border-subtle)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          className="absolute right-1.5 w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {showNewPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="login-confirm-pwd"
                        className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                      >
                        Confirmar Nova Senha
                      </label>
                      <input
                        id="login-confirm-pwd"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Repita a nova senha"
                        className="w-full h-11 px-3.5 rounded-[10px] font-data text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border border-[var(--border-subtle)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25"
                      />
                    </div>

                    {errorMessage && (
                      <p role="alert" className="text-xs font-medium text-[var(--status-critical)]">
                        {errorMessage}
                      </p>
                    )}

                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('login');
                          setPendingOperator(null);
                          setErrorMessage('');
                        }}
                        className="h-11 px-4 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] cursor-pointer"
                      >
                        Voltar
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 h-11 px-4 rounded-xl text-xs font-bold bg-[#047C94] hover:bg-[#058CA8] hover:shadow-[0_0_24px_rgba(104,172,191,0.4)] text-[#FDFEFF] inline-flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound className="w-4 h-4" aria-hidden="true" />
                        Confirmar e Entrar
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div>
                  <h1 className="text-[28px] sm:text-[30px] font-bold tracking-[-0.03em] text-[var(--text-primary)] leading-none">
                    Entrar na Torre
                  </h1>
                  <p className="mt-2 text-xs text-[var(--text-muted)] leading-relaxed">
                    Identifique sua empresa e operador para acessar a gestão de multas e compliance CONTRAN.
                  </p>

                  <form onSubmit={handleLoginSubmit} className="mt-6 flex flex-col gap-3.5">
                    {/* CNPJ */}
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="login-cnpj"
                        className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                      >
                        CNPJ da Empresa
                      </label>
                      <input
                        ref={cnpjInputRef}
                        id="login-cnpj"
                        name="cnpj"
                        type="text"
                        inputMode="numeric"
                        autoComplete="organization"
                        required
                        maxLength={18}
                        spellCheck={false}
                        value={cnpj}
                        onChange={(e) => setCnpj(maskCnpj(e.target.value))}
                        placeholder="00.000.000/0000-00"
                        className="w-full h-11 px-3.5 rounded-[10px] font-data text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25 transition-all"
                      />
                    </div>

                    {/* Nome + Sobrenome */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="login-nome"
                          className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                        >
                          Nome
                        </label>
                        <input
                          ref={firstNameInputRef}
                          id="login-nome"
                          name="nome"
                          type="text"
                          autoComplete="given-name"
                          required
                          maxLength={120}
                          spellCheck={false}
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Seu nome"
                          className="w-full h-11 px-3.5 rounded-[10px] text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25 transition-all"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="login-sobrenome"
                          className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                        >
                          Sobrenome
                        </label>
                        <input
                          ref={lastNameInputRef}
                          id="login-sobrenome"
                          name="sobrenome"
                          type="text"
                          autoComplete="family-name"
                          required
                          maxLength={120}
                          spellCheck={false}
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Seu sobrenome"
                          className="w-full h-11 px-3.5 rounded-[10px] text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25 transition-all"
                        />
                      </div>
                    </div>

                    {/* Senha + Caps Lock */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="login-senha"
                          className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)]"
                        >
                          Senha
                        </label>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Esqueceu? Fale com o administrador
                        </span>
                      </div>
                      <div className="relative flex items-center">
                        <input
                          ref={passwordInputRef}
                          id="login-senha"
                          name="senha"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="off"
                          required
                          maxLength={1024}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onKeyUp={handleKeyState}
                          onKeyDown={handleKeyState}
                          placeholder="Sua senha"
                          className="w-full h-11 pl-3.5 pr-10 rounded-[10px] font-data text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/75 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/25 transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          aria-pressed={showPassword}
                          className="absolute right-1.5 w-8 h-8 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] transition-colors cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {capsLockOn && (
                        <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--status-warning)]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Caps Lock está ligado
                        </p>
                      )}
                    </div>

                    {/* Lembrar meus dados (nunca guarda senha) */}
                    <label
                      className="mt-0.5 inline-flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none"
                      title="Guarda CNPJ, nome e sobrenome neste computador. A senha nunca é guardada."
                    >
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#047C94] cursor-pointer"
                      />
                      <span>Lembrar meus dados neste computador</span>
                    </label>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="mt-2 h-12 w-full rounded-xl text-sm font-bold bg-[#047C94] hover:bg-[#058CA8] hover:shadow-[0_0_28px_rgba(104,172,191,0.45)] text-[#FDFEFF] border border-[#68ACBF]/35 inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-55"
                    >
                      <span>Entrar no sistema</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>

                    {errorMessage && (
                      <p
                        role="alert"
                        aria-live="polite"
                        className="text-xs font-medium text-[var(--status-critical)]"
                      >
                        {errorMessage}
                      </p>
                    )}
                  </form>
                </div>
              )}
            </div>

            {/* Bottom Help + Quick Test Personas */}
            <div className="mt-6 pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <p className="text-[11px] text-[var(--text-muted)]">
                Primeiro acesso? Use sua senha provisória.
              </p>

              {/* Atalhos de demonstracao (empresa ficticia, senha de teste): so em desenvolvimento. Em producao eles
                  preenchiam um CNPJ que nao existe no porteiro e o login falhava (visto em 11/12/2026). */}
              {mode === 'login' && import.meta.env.DEV && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => fillDemoUser(0)}
                    className="px-2.5 py-1 rounded-lg font-data text-[10px] font-bold bg-[var(--bg-surface-elevated)] hover:bg-[#033744] hover:text-[#FDFEFF] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Hamilton · Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => fillDemoUser(2)}
                    className="px-2.5 py-1 rounded-lg font-data text-[10px] font-bold bg-[var(--bg-surface-elevated)] hover:bg-[#033744] hover:text-[#FDFEFF] text-[var(--text-secondary)] border border-[var(--border-subtle)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Bruno · 1º Acesso
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* ---------------- RIGHT PANEL: KINETIC DIAGONAL AUTH BLADE ---------------- */}
          <div
            ref={bladeRef}
            onMouseMove={handleBladeMouseMove}
            onMouseLeave={() => setBladeSpot((s) => ({ ...s, active: false }))}
            aria-hidden={!isSuccess}
            className="hidden lg:block absolute top-0 right-0 bottom-0 z-[5] overflow-hidden"
            style={{
              width: isSuccess ? '100%' : '51.5%',
              transformOrigin: 'bottom left',
              transform: isSuccess ? 'skewX(0deg)' : 'skewX(-6deg)',
              background:
                'radial-gradient(circle at 80% 15%, rgba(4, 124, 148, 0.36) 0%, transparent 48%), radial-gradient(circle at 18% 85%, rgba(16, 185, 129, 0.14) 0%, transparent 48%), linear-gradient(140deg, #010101 0%, #0C1114 42%, #033744 100%)',
              boxShadow:
                '-18px 0 46px rgba(1, 1, 1, 0.78), inset 0 0 0 1px rgba(156, 185, 193, 0.14)',
              transition:
                'transform 0.72s cubic-bezier(0.65, 0, 0.35, 1), width 0.72s cubic-bezier(0.65, 0, 0.35, 1)',
            }}
          >
            {/* Atmospheric Layers inside the Blade */}
            <div className="absolute inset-0 softham-dot-matrix opacity-55 pointer-events-none" />
            <PetrolAtmosphere
              variant="hero"
              className="absolute inset-0 w-full h-full opacity-95"
            />
            <BladeOrbitalBackdrop locked={isSuccess} />

            {/* Subtle Cursor-Reactive Cyan Glass Spotlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 transition-opacity duration-300"
              style={{
                opacity: bladeSpot.active && !isSuccess ? 1 : 0,
                background: `radial-gradient(320px circle at ${bladeSpot.x}px ${bladeSpot.y}px, rgba(104, 172, 191, 0.14), transparent 72%)`,
              }}
            />

            {/* Costura Iluminada na Borda de Corte + Traveler Pulse */}
            <div
              className="absolute -top-[18%] -bottom-[18%] left-0 w-[3.5px] z-10 pointer-events-none overflow-hidden"
              style={{
                background:
                  'linear-gradient(180deg, transparent 0%, #047C94 20%, #68ACBF 50%, #10B981 80%, transparent 100%)',
                boxShadow:
                  '0 0 16px 2px rgba(104, 172, 191, 0.85), 0 0 32px 6px rgba(4, 124, 148, 0.45)',
                opacity: isSuccess ? 0 : 1,
                transition: 'opacity 0.38s ease',
              }}
            >
              <motion.span
                className="block w-full h-24 bg-gradient-to-b from-transparent via-[#FDFEFF] to-transparent"
                animate={{ y: ['-120%', '680%'] }}
                transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
              />
            </div>

            {/* Miolo com Contra-Transformação (skewX(+6deg) mantém 100% da tipografia reta) */}
            <div
              className="absolute inset-0 w-full h-full flex flex-col justify-between text-[#FDFEFF]"
              style={{
                transformOrigin: 'bottom left',
                transform: isSuccess ? 'skewX(0deg)' : 'skewX(6deg)',
                padding: isSuccess ? '44px' : '42px 44px 42px 86px',
                transition:
                  'transform 0.72s cubic-bezier(0.65, 0, 0.35, 1), padding 0.72s cubic-bezier(0.65, 0, 0.35, 1)',
              }}
            >
              <ReticleMark className="absolute top-6 right-6" />

              {/* Conteúdo Inicial (Executive Product Stage) */}
              <div
                className="flex flex-col justify-between h-full"
                style={{
                  opacity: isSuccess ? 0 : 1,
                  pointerEvents: isSuccess ? 'none' : 'auto',
                  transition: 'opacity 0.28s ease',
                }}
              >
                {/* Official Neon Brand Banner */}
                <div className="rounded-xl overflow-hidden border border-[#00D4FF]/25 bg-[#020A0E] shadow-[0_12px_32px_-12px_rgba(0,212,255,0.35)]">
                  <img
                    src="/frotas360-banner.png"
                    alt="SoftHam Frotas 360"
                    className="w-full h-auto block object-cover"
                  />
                </div>

                {/* Editorial Value Headline */}
                <div className="my-auto py-6">
                  <span className="font-data text-[10px] font-bold uppercase tracking-[0.16em] text-[#68ACBF] block mb-2.5">
                    TORRE DE CONTROLE EXECUTIVA
                  </span>
                  <h2 className="text-[36px] font-bold tracking-[-0.03em] leading-[1.08] text-[#FDFEFF]">
                    Menos ruído.{' '}
                    <span className="block text-[#68ACBF] drop-shadow-[0_0_24px_rgba(104,172,191,0.45)]">
                      Zero multa NIC.
                    </span>
                  </h2>
                  <p className="mt-3.5 text-[13px] text-[#9CB9C1] leading-relaxed max-w-[360px]">
                    Resgate o desconto SNE 40% em prazos críticos, acione motoristas sem login no WhatsApp e audite o compliance CONTRAN da sua frota.
                  </p>

                  {/* 2 Clean Architectural Proof Glass Tiles (Domain-Real Pillars) */}
                  <div className="mt-6 grid grid-cols-2 gap-3 max-w-[380px]">
                    <div className="rounded-xl bg-[#0C1114]/70 backdrop-blur-md border border-[#9CB9C1]/18 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[#68ACBF]">
                          SNE 40% & NIC
                        </span>
                        <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                      </div>
                      <p className="mt-1.5 text-xs font-bold text-[#FDFEFF]">
                        Economia Auditada
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#78959D] leading-snug">
                        Multa NIC = 2× a original (CTB art. 257 §8º)
                      </p>
                    </div>

                    <div className="rounded-xl bg-[#0C1114]/70 backdrop-blur-md border border-[#9CB9C1]/18 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[#68ACBF]">
                          Zero-App 390px
                        </span>
                        <Smartphone className="w-3.5 h-3.5 text-[#68ACBF]" aria-hidden="true" />
                      </div>
                      <p className="mt-1.5 text-xs font-bold text-[#FDFEFF]">
                        Indicação em 15s
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#78959D] leading-snug">
                        Link no WhatsApp, sem senha e sem app
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quiet Footer Line */}
                <div className="pt-4 border-t border-[#9CB9C1]/18 flex items-center justify-between text-[11px] font-data text-[#9CB9C1]">
                  <span>SERPRO e-Frotas · SENATRAN</span>
                  <span className="text-[#10B981]">Procuração e-CNPJ A1</span>
                </div>
              </div>

              {/* Conteúdo de Transição Cinematográfica (Modo Sucesso — Blade Sweep 100%) */}
              <div
                className="absolute inset-0 flex flex-col items-center justify-center text-center p-10"
                style={{
                  opacity: isSuccess ? 1 : 0,
                  pointerEvents: isSuccess ? 'auto' : 'none',
                  transition: 'opacity 0.35s ease',
                  transitionDelay: isSuccess ? '0.2s' : '0s',
                }}
              >
                {/* Locking Emerald Orbital Verification Halo */}
                <div className="relative w-24 h-24 flex items-center justify-center mb-5">
                  <motion.span
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={isSuccess ? { scale: 1, opacity: 1 } : { scale: 0.7, opacity: 0 }}
                    transition={{ duration: 0.45, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-full border border-[#10B981]/35 bg-[#10B981]/10 shadow-[0_0_48px_rgba(16,185,129,0.35)]"
                  />
                  <div className="relative w-16 h-16 rounded-full bg-[#0C1114] border-2 border-[#10B981] flex items-center justify-center text-[#10B981]">
                    <Check className="w-8 h-8 stroke-[2.6]" aria-hidden="true" />
                  </div>
                </div>

                <span className="font-data text-[11px] font-bold uppercase tracking-[0.16em] text-[#10B981]">
                  SESSÃO AUTORIZADA · {successOperator?.role ?? 'OPERADOR'}
                </span>
                <h2 className="mt-2.5 text-3xl sm:text-[40px] font-bold tracking-[-0.025em] text-[#FDFEFF]">
                  Bem-vindo,{' '}
                  <span className="text-[#68ACBF]">
                    {successOperator?.firstName ?? 'operador'}.
                  </span>
                </h2>
                <p className="mt-2 text-sm text-[#9CB9C1]">
                  Sincronizando Torre de Controle 360° e fila de prazos críticos…
                </p>

                {/* Crisp Luminous Progress Sweep */}
                <div className="mt-6 w-60 h-1 rounded-full bg-[#010101]/70 border border-[#9CB9C1]/18 overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={isSuccess ? { scaleX: 1 } : { scaleX: 0 }}
                    transition={{ duration: 0.85, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="h-full origin-left bg-gradient-to-r from-[#047C94] via-[#68ACBF] to-[#10B981]"
                  />
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 w-full max-w-[1120px] mx-auto text-center text-[11px] text-[var(--text-muted)]">
        SoftHam Frotas 360 · Autenticação por CNPJ + Nome + Sobrenome · A senha nunca é armazenada no navegador
      </footer>
    </div>
  );
}
