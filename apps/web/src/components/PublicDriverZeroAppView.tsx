import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  decidePublicNominationApi,
  fetchPublicNominationApi,
  type PublicNominationDecisionResponse,
  type PublicNominationPreview,
} from '../lib/apiClient';
import { SoftHamLogo } from './ui/Primitives';

interface PublicDriverZeroAppViewProps {
  token: string;
}

function formatBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBr(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export function PublicDriverZeroAppView({ token }: PublicDriverZeroAppViewProps) {
  const [data, setData] = useState<PublicNominationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'idle' | 'accept' | 'contest'>('idle');
  const [cpfLast4, setCpfLast4] = useState('');
  const [contestReason, setContestReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [decisionResult, setDecisionResult] = useState<PublicNominationDecisionResponse | null>(
    null,
  );

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchPublicNominationApi(token);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Link de indicação inválido ou expirado.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await decidePublicNominationApi(token, {
        decision: 'ACCEPTED',
        cpfLast4: cpfLast4.replace(/\D/g, '').slice(0, 4),
      });
      setDecisionResult(res);
      await loadPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao confirmar indicação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleContest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await decidePublicNominationApi(token, {
        decision: 'CONTESTED',
        contestReason,
      });
      setDecisionResult(res);
      await loadPreview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar contestação.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen softham-ambient-canvas text-[var(--text-primary)] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-[430px] rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 sm:p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <SoftHamLogo />
          <span className="px-2.5 py-1 rounded-full bg-[#033744]/85 border border-[#68ACBF]/40 font-data text-[10px] font-bold text-[#68ACBF]">
            ZERO-APP · SEM LOGIN
          </span>
        </div>

        {loading ? (
          <div className="py-10 text-center font-data text-xs text-[var(--text-muted)]">
            Carregando notificação oficial...
          </div>
        ) : !data ? (
          <div className="rounded-xl p-4 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Link indisponível</p>
              <p className="mt-1">{error || 'Solicite um novo link ao gestor da frota.'}</p>
            </div>
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs text-[var(--text-secondary)]">
                Olá, <strong className="text-[var(--text-primary)]">{data.driverFirstName}</strong>
              </p>
              <h1 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                Indicação de Condutor (NIC)
              </h1>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{data.companyName}</p>
            </div>

            {/* Fine Summary Card */}
            <div className="rounded-xl p-4 bg-[var(--bg-surface-elevated)]/75 border border-[var(--border-subtle)] flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded bg-[#033744] border border-[#68ACBF]/40 font-data text-sm font-bold text-[#FDFEFF] tracking-widest">
                  {data.plate}
                </span>
                <span className="font-data text-[11px] text-[var(--text-muted)]">
                  AIT {data.aitNumber}
                </span>
              </div>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                {data.description}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-subtle)] font-data text-[11px]">
                <div>
                  <span className="text-[var(--text-muted)] block text-[10px]">Órgão / Data</span>
                  <span>
                    {data.issuingAgency} · {formatDateBr(data.infractionDateIso)}
                  </span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[10px]">Valor / SNE 40%</span>
                  <span>
                    {formatBrl(data.originalAmountCents)} →{' '}
                    <strong className="text-[var(--status-regular)]">
                      {formatBrl(data.sneDiscountedAmountCents)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {data.decision === 'PENDING' && !decisionResult && !data.unavailableReason && !data.expired && data.driverIdDeadlineIso && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Este link vale até o prazo legal para indicar o condutor, em{' '}
                <strong className="text-[var(--text-secondary)]">{formatDateBr(data.driverIdDeadlineIso)}</strong>.
              </p>
            )}

            {error && (
              <div className="rounded-xl px-3.5 py-2.5 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Already decided or expired */}
            {data.decision === 'ACCEPTED' || decisionResult?.decision === 'ACCEPTED' ? (
              <div className="rounded-xl p-4 bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] flex flex-col gap-2">
                <div className="flex items-center gap-2 text-[var(--status-regular)] font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  Indicação confirmada
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Sua indicação foi registrada dentro do prazo legal. Guarde o código abaixo como comprovante.
                </p>
                <div className="font-data text-[10px] text-[var(--text-muted)] break-all pt-1 border-t border-[var(--status-regular-border)]/40">
                  SHA-256: {decisionResult?.termHashSha256 ?? data.termHashSha256 ?? 'registrado'}
                </div>
              </div>
            ) : data.decision === 'CONTESTED' || decisionResult?.decision === 'CONTESTED' ? (
              <div className="rounded-xl p-4 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-[var(--status-warning)] font-bold text-sm">
                  <XCircle className="w-5 h-5" />
                  Contestação Registrada
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Motivo enviado ao gestor:{' '}
                  <strong>{decisionResult?.contestReason ?? data.contestReason}</strong>
                </p>
              </div>
            ) : data.unavailableReason || data.expired ? (
              <div className="rounded-xl p-4 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  {data.unavailableMessage ??
                    'O prazo legal para indicar o condutor desta multa terminou, e este link não vale mais. Fale com o gestor da frota.'}
                </span>
              </div>
            ) : mode === 'idle' ? (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('accept')}
                  className="h-11 rounded-xl bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Confirmar que eu dirigia (2 toques)
                </button>
                <button
                  type="button"
                  onClick={() => setMode('contest')}
                  className="h-10 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Não era eu · Contestar indicação
                </button>
              </div>
            ) : mode === 'accept' ? (
              <form onSubmit={(e) => void handleConfirm(e)} className="flex flex-col gap-3">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Digite os <strong>4 últimos dígitos do seu CPF</strong> para assinar o termo:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={cpfLast4}
                  onChange={(e) => setCpfLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Ex: 4821"
                  required
                  className="h-11 px-4 rounded-xl bg-[var(--bg-surface-elevated)] border border-[#047C94] font-data text-center text-base tracking-[0.4em] text-[var(--text-primary)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('idle')}
                    className="h-10 px-4 rounded-xl border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || cpfLast4.length !== 4}
                    className="flex-1 h-10 rounded-xl bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Assinando...' : 'Assinar Termo Digital'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={(e) => void handleContest(e)} className="flex flex-col gap-3">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Informe o motivo da contestação (quem estava com o veículo):
                </label>
                <textarea
                  rows={3}
                  value={contestReason}
                  onChange={(e) => setContestReason(e.target.value)}
                  placeholder="Ex: Veículo estava na oficina ou com outro motorista..."
                  required
                  className="p-3 rounded-xl bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode('idle')}
                    className="h-10 px-4 rounded-xl border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || contestReason.trim().length < 3}
                    className="flex-1 h-10 rounded-xl bg-[var(--status-warning)] text-black text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Enviando...' : 'Enviar Contestação'}
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-center gap-1.5 font-data text-[10px] text-[var(--text-muted)]">
          <Lock className="w-3 h-3" />
          SoftHam Frotas 360 · Registro auditável com hash SHA-256
        </div>
      </div>
    </div>
  );
}
