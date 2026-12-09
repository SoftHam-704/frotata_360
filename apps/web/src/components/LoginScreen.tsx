import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Clock, Eye, EyeOff, Monitor, Server, TriangleAlert, Wifi } from 'lucide-react';
import { fetchApiHealth, loginByCnpjAndNameApi, type LoginByNameResponse } from '../lib/apiClient';
import { SoftHamLogo } from './ui/Primitives';

const CHAVE_CNPJ = 'frotas360_cnpj';
const CHAVE_DADOS = 'frotas360_lembrar';

function maskCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

interface LoginScreenProps {
  onLoginSuccess: (session: LoginByNameResponse) => void;
}

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [cnpj, setCnpj] = useState('');
  const [nome, setNome] = useState('');
  const [sobrenome, setSobrenome] = useState('');
  const [senha, setSenha] = useState('');
  const [lembrar, setLembrar] = useState(false);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [erro, setErro] = useState('');
  const [modoSucesso, setModoSucesso] = useState(false);
  const [sucessoNome, setSucessoNome] = useState('operador');

  // Telemetria real do terminal (padrao Alvenar)
  const [serverStatus, setServerStatus] = useState<'VERIFICANDO' | 'RESPONDENDO' | 'OFFLINE'>('VERIFICANDO');
  const [serverMs, setServerMs] = useState<number | null>(null);
  const [clockStatus, setClockStatus] = useState<'VERIFICANDO' | 'CERTO' | 'DIFERENCA'>('VERIFICANDO');
  const [horaAtual, setHoraAtual] = useState('--:--:--');
  const [screenSize, setScreenSize] = useState('');

  const cnpjRef = useRef<HTMLInputElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const sobrenomeRef = useRef<HTMLInputElement>(null);
  const senhaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let savedCnpj = '';
    let savedNome = '';
    let savedSobrenome = '';
    try {
      const storedCnpj = localStorage.getItem(CHAVE_CNPJ);
      if (storedCnpj) {
        savedCnpj = maskCnpj(storedCnpj);
        setCnpj(savedCnpj);
      }
      const dados = JSON.parse(localStorage.getItem(CHAVE_DADOS) ?? 'null') as {
        nome?: string;
        sobrenome?: string;
      } | null;
      if (dados && typeof dados === 'object') {
        savedNome = String(dados.nome ?? '');
        savedSobrenome = String(dados.sobrenome ?? '');
        setNome(savedNome);
        setSobrenome(savedSobrenome);
        setLembrar(true);
      }
    } catch {
      // Navegador sem localStorage
    }

    // Foco automatico no primeiro campo vazio (padrao Alvenar)
    const target = !savedCnpj
      ? cnpjRef.current
      : !savedNome
        ? nomeRef.current
        : !savedSobrenome
          ? sobrenomeRef.current
          : senhaRef.current;
    target?.focus();
  }, []);

  useEffect(() => {
    const updateClockAndScreen = () => {
      setHoraAtual(new Date().toLocaleTimeString('pt-BR'));
      setScreenSize(`${window.innerWidth} × ${window.innerHeight}`);
    };
    updateClockAndScreen();
    const timer = window.setInterval(updateClockAndScreen, 1000);
    window.addEventListener('resize', updateClockAndScreen);

    const checkServer = async () => {
      const start = performance.now();
      try {
        const health = await fetchApiHealth();
        const elapsed = Math.round(performance.now() - start);
        setServerStatus('RESPONDENDO');
        setServerMs(elapsed);

        const clock = health.clock as { serverTimeIso?: string; maxDriftMs?: number } | undefined;
        if (clock?.serverTimeIso) {
          const drift = Math.abs(Date.now() - new Date(clock.serverTimeIso).getTime());
          setClockStatus(drift <= (clock.maxDriftMs ?? 500) * 10 ? 'CERTO' : 'DIFERENCA');
        } else {
          setClockStatus('CERTO');
        }
      } catch {
        setServerStatus('OFFLINE');
        setClockStatus('VERIFICANDO');
      }
    };
    void checkServer();

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', updateClockAndScreen);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setSubmitting(true);

    try {
      const session = await loginByCnpjAndNameApi({
        cnpj,
        nome,
        sobrenome,
        senha,
      });

      // Guarda CNPJ + Nome + Sobrenome (NUNCA a senha)
      try {
        localStorage.setItem(CHAVE_CNPJ, cnpj.replace(/\D/g, ''));
        if (lembrar) {
          localStorage.setItem(
            CHAVE_DADOS,
            JSON.stringify({ nome: nome.trim(), sobrenome: sobrenome.trim() }),
          );
        } else {
          localStorage.removeItem(CHAVE_DADOS);
        }
      } catch {
        // ignore
      }

      setSenha('');
      setSucessoNome((session.user.name || nome).split(' ')[0] ?? 'operador');
      setModoSucesso(true);

      window.setTimeout(() => {
        onLoginSuccess(session);
      }, 750);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'CNPJ, nome, sobrenome ou senha inválidos.');
      setSenha('');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#010101] text-[#FDFEFF] flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden">
      {/* Glow ambiental Obsidian + Petrol */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(4,124,148,0.22),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(3,55,68,0.28),transparent_55%)]"
      />

      {/* Cartao principal com lamina chanfrada (modelo Alvenar) */}
      <main className="relative z-10 w-full max-w-[960px] rounded-2xl overflow-hidden shadow-2xl border border-[#9CB9C1]/20 grid grid-cols-1 lg:grid-cols-12 bg-[#FDFEFF]">
        {/* PAINEL ESQUERDO: FORMULARIO (4 campos padrao SoftHam/Alvenar) */}
        <section
          aria-label="Acesso ao sistema"
          className="lg:col-span-6 p-7 sm:p-10 text-[#0C1114] flex flex-col justify-between bg-[#FDFEFF]"
        >
          <div>
            <div className="flex items-center gap-2.5 mb-6">
              <SoftHamLogo size="sm" />
              <span className="text-xs font-bold tracking-wider uppercase text-[#033744]">
                SoftHam Frotas 360
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#0C1114]">Entrar</h1>
            <p className="text-xs text-[#475569] mt-1 mb-6">
              Acesso restrito à torre de controle de multas e compliance da frota.
            </p>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              <div>
                <label htmlFor="cnpj" className="block text-xs font-bold text-[#0C1114] mb-1">
                  CNPJ
                </label>
                <input
                  ref={cnpjRef}
                  id="cnpj"
                  name="cnpj"
                  type="text"
                  inputMode="numeric"
                  autoComplete="organization"
                  required
                  maxLength={18}
                  spellCheck={false}
                  placeholder="00.000.000/0000-00"
                  value={cnpj}
                  onChange={(e) => setCnpj(maskCnpj(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-[#0C1114] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/20"
                />
              </div>

              <div>
                <label htmlFor="nome" className="block text-xs font-bold text-[#0C1114] mb-1">
                  Nome
                </label>
                <input
                  ref={nomeRef}
                  id="nome"
                  name="nome"
                  type="text"
                  autoComplete="given-name"
                  required
                  maxLength={120}
                  spellCheck={false}
                  placeholder="seu nome"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0C1114] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/20"
                />
              </div>

              <div>
                <label htmlFor="sobrenome" className="block text-xs font-bold text-[#0C1114] mb-1">
                  Sobrenome
                </label>
                <input
                  ref={sobrenomeRef}
                  id="sobrenome"
                  name="sobrenome"
                  type="text"
                  autoComplete="family-name"
                  required
                  maxLength={120}
                  spellCheck={false}
                  placeholder="seu sobrenome"
                  value={sobrenome}
                  onChange={(e) => setSobrenome(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0C1114] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/20"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="senha" className="text-xs font-bold text-[#0C1114]">
                    Senha
                  </label>
                  <span className="text-[11px] font-medium text-[#047C94]">
                    Esqueceu? Fale com o administrador
                  </span>
                </div>
                <div className="relative">
                  <input
                    ref={senhaRef}
                    id="senha"
                    name="senha"
                    type={mostrarSenha ? 'text' : 'password'}
                    autoComplete="off"
                    required
                    maxLength={1024}
                    placeholder="sua senha"
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    onKeyUp={(e) => setCapsLockOn(e.getModifierState('CapsLock'))}
                    className="w-full rounded-lg border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#0C1114] focus:outline-none focus:border-[#047C94] focus:ring-2 focus:ring-[#047C94]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenha((v) => !v)}
                    aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#033744]"
                  >
                    {mostrarSenha ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {capsLockOn && (
                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                    <TriangleAlert className="w-3.5 h-3.5" />
                    Caps Lock está ligado
                  </p>
                )}
              </div>

              <label
                className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-1"
                title="Guarda CNPJ, nome e sobrenome neste computador. A senha nunca é guardada."
              >
                <input
                  type="checkbox"
                  checked={lembrar}
                  onChange={(e) => setLembrar(e.target.checked)}
                  className="rounded border-slate-300 text-[#047C94] focus:ring-[#047C94]"
                />
                <span>Lembrar meus dados neste computador</span>
              </label>

              <button
                type="submit"
                disabled={submitting || modoSucesso}
                className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#047C94] hover:bg-[#033744] disabled:opacity-60 text-[#FDFEFF] font-bold text-sm flex items-center justify-center gap-2 transition-colors shadow-md"
              >
                <span>{submitting ? 'Validando acesso...' : 'Entrar no sistema'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {erro && (
                <p role="alert" className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {erro}
                </p>
              )}
            </form>
          </div>

          <p className="mt-5 text-[11px] text-center text-slate-500 bg-slate-100/90 border border-slate-200/80 rounded-lg px-3 py-2">
            Primeiro acesso? Entre com a senha provisória — o sistema pede a troca em seguida.
          </p>
        </section>

        {/* PAINEL DIREITO: LAMINA CHANFRADA OBSIDIAN + PETROL */}
        <aside className="lg:col-span-6 relative bg-gradient-to-br from-[#0C1114] via-[#033744] to-[#0C1114] p-8 sm:p-10 flex flex-col justify-between text-[#FDFEFF] border-t lg:border-t-0 lg:border-l-2 border-[#047C94]">
          <div className="flex items-center gap-2.5">
            <SoftHamLogo size="sm" />
            <span className="text-sm font-bold tracking-wide">SOFTHAM FROTAS 360</span>
          </div>

          {!modoSucesso ? (
            <div className="my-10">
              <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#68ACBF]">
                GESTÃO DE FROTAS 360°
              </span>
              <h2 className="text-3xl font-bold mt-2 leading-tight">
                Bem-vindo de <em className="not-italic text-[#68ACBF]">volta.</em>
              </h2>
              <p className="text-sm text-[#9CB9C1] mt-3 leading-relaxed">
                Monitoramento SERPRO e-Frotas, prazos SNE 40%, prevenção de multa NIC em 2 toques via WhatsApp e compliance documental num sistema só.
              </p>
            </div>
          ) : (
            <div className="my-10">
              <div className="w-12 h-12 rounded-full bg-[#10B981]/20 border border-[#10B981]/50 flex items-center justify-center mb-4">
                <Check className="w-6 h-6 text-[#10B981]" />
              </div>
              <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#10B981]">
                SESSÃO AUTORIZADA
              </span>
              <h2 className="text-3xl font-bold mt-2">
                Bem-vindo, <em className="not-italic text-[#68ACBF]">{sucessoNome}.</em>
              </h2>
              <p className="text-sm text-[#9CB9C1] mt-2">Abrindo a Torre de Controle 360°…</p>
            </div>
          )}

          <div className="text-[11px] font-mono text-[#78959D]">
            SoftHam Sistemas · Padrão RLS+FORCE · CONTRAN 2026
          </div>
        </aside>
      </main>

      {/* TELEMETRIA REAL DO TERMINAL (padrao Alvenar) */}
      <footer
        aria-label="Telemetria deste terminal"
        className="relative z-10 mt-4 w-full max-w-[960px] rounded-xl bg-[#0C1114]/95 border border-[#9CB9C1]/15 px-4 py-2.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-mono text-[#9CB9C1]"
      >
        <span className="inline-flex items-center gap-1.5">
          <Server className="w-3.5 h-3.5 text-[#68ACBF]" />
          <span>Servidor:</span>
          <strong className={serverStatus === 'RESPONDENDO' ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
            {serverStatus}
          </strong>
          {serverMs !== null && <span className="text-[#78959D]">({serverMs} ms)</span>}
        </span>

        <span className="text-[#78959D]">•</span>

        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#68ACBF]" />
          <span>Relógio:</span>
          <strong className={clockStatus === 'CERTO' ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
            {clockStatus}
          </strong>
          <span className="text-[#68ACBF]">{horaAtual}</span>
        </span>

        <span className="text-[#78959D]">•</span>

        <span className="inline-flex items-center gap-1.5">
          <Wifi className="w-3.5 h-3.5 text-[#68ACBF]" />
          <span>Endereço:</span>
          <span className="text-[#FDFEFF]">
            {typeof window !== 'undefined' ? window.location.host : 'localhost'}
          </span>
        </span>

        <span className="text-[#78959D]">•</span>

        <span className="inline-flex items-center gap-1.5">
          <Monitor className="w-3.5 h-3.5 text-[#68ACBF]" />
          <span>Tela:</span>
          <strong className="text-[#10B981]">OK</strong>
          <span className="text-[#78959D]">{screenSize}</span>
        </span>
      </footer>
    </div>
  );
}
