import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchRenaveDealerOverviewApi,
  type RenaveDealerOverviewApi,
} from '../../lib/apiClient';

interface RenaveDealerDashboardViewProps {
  authToken: string;
  companyName: string;
  onNavigate: (target: 'renave-dealer-ops' | 'certificates-serpro' | 'company-settings' | 'demobilization') => void;
}

function fmtBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function RenaveDealerDashboardView({
  authToken,
  companyName,
  onNavigate,
}: RenaveDealerDashboardViewProps) {
  const [data, setData] = useState<RenaveDealerOverviewApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ov = await fetchRenaveDealerOverviewApi(authToken);
      setData(ov);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar painel RENAVE.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#2DD4BF]/35 bg-[#2DD4BF]/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2DD4BF]">
            <CarFront className="h-3.5 w-3.5" />
            RENAVE · Garagens & Concessionárias · UF Piloto {data?.pilotUf ?? 'PE'}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Painel RENAVE da Loja — {companyName}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Escrituração eletrônica de estoque (Res. CONTRAN 1.026/2026 & Art. 330 CTB), conciliação NF-e × RENAVE e livro pronto para fiscalização.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0D1626] dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          <button
            type="button"
            onClick={() => onNavigate('renave-dealer-ops')}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#0EA5E9] to-[#2DD4BF] px-4 py-2 text-xs font-bold text-[#06121F] shadow-lg shadow-[#2DD4BF]/20 hover:brightness-110"
          >
            Abrir Operação RENAVE (Estoque, Entrada & Venda)
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1626]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Em Estoque RENAVE</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-[#2DD4BF]">{data.kpis.emEstoque}</p>
              <p className="mt-1 text-[11px] text-slate-400">{fmtBrl(data.kpis.valorEstoqueCents)}</p>
            </div>
            <div className="rounded-2xl border border-red-500/30 bg-white p-4 dark:bg-[#0D1626]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-red-400">Estoque Vinculado</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-red-400">{data.kpis.estoqueVinculado}</p>
              <p className="mt-1 text-[11px] text-slate-400">Bloqueio de venda</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1626]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Vendidos (Aguard. CRV)</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-amber-400">{data.kpis.vendidosAguardandoCrv}</p>
              <p className="mt-1 text-[11px] text-slate-400">Pós-saída DETRAN</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1626]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Baixados (CRV Emitido)</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-emerald-400">{data.kpis.baixadosCrvEmitido}</p>
              <p className="mt-1 text-[11px] text-slate-400">Margem {fmtBrl(data.kpis.margemRealizadaCents)}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1626]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Fila / Críticas</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-sky-400">{data.kpis.operacoesPendentesOuCritica}</p>
              <p className="mt-1 text-[11px] text-slate-400">{data.operations.length} op. registradas</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1626]">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Divergências SPED</p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-amber-300">{data.kpis.divergenciasConciliacao}</p>
              <p className="mt-1 text-[11px] text-slate-400">Conciliação Art. 29</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1626] lg:col-span-7">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <ClipboardCheck className="h-4 w-4 text-[#2DD4BF]" />
                  Assistente de Adesão & Credenciamento (CNPJ / UF {data.pilotUf})
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('company-settings')}
                  className="cursor-pointer text-xs font-semibold text-[#2DD4BF] hover:underline"
                >
                  Ajustar em Configurações
                </button>
              </div>
              <div className="mt-4 space-y-2.5">
                {data.onboardingChecklist.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#080E1A]"
                  >
                    <div className="flex items-start gap-2.5">
                      {item.ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      )}
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{item.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.detail}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1626] lg:col-span-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <ShieldCheck className="h-4 w-4 text-[#38BDF8]" />
                Fronteiras Legais (Res. CONTRAN 1.026 & 1.027/2026)
              </div>
              <ul className="mt-3 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                <li className="rounded-xl border border-slate-200/70 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#080E1A]">
                  <strong className="text-[#2DD4BF]">O que o RENAVE faz:</strong> escritura a posse para comercialização (entrada, saída, estoque vinculado e livro Art. 330 CTB) via integradora autorizada.
                </li>
                <li className="rounded-xl border border-slate-200/70 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#080E1A]">
                  <strong className="text-amber-400">O que ocorre fora do RENAVE:</strong> transferência definitiva de propriedade e emissão de novo CRV/CRLV-e (DETRAN), NF-e (SEFAZ) e gravame (Registradora).
                </li>
                <li className="rounded-xl border border-slate-200/70 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#080E1A]">
                  <strong className="text-sky-400">Regra de ouro (Art. 29):</strong> a adesão autoriza consulta das NF-es no SPED. Valor, data e partes nascem de uma única fonte aqui na loja.
                </li>
              </ul>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('renave-dealer-ops')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-3 py-1.5 text-xs font-semibold text-[#2DD4BF] hover:bg-[#2DD4BF]/20"
                >
                  <BookOpenCheck className="h-3.5 w-3.5" />
                  Livro Eletrônico Art. 330
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('certificates-serpro')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                >
                  Cofre e-CNPJ A1
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
