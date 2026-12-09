import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Play,
  RefreshCw,
  Save,
  SearchCheck,
} from 'lucide-react';
import {
  ackAlertApi,
  fetchAlertsOverviewApi,
  runAlertSweepApi,
  updateAlertConfigApi,
  type AlertOverviewResponse,
  type AlertSweepResult,
} from '../lib/apiClient';

interface AlertAutomationViewProps {
  authToken: string;
}

function formatDateTimeBr(iso: string | null): string {
  if (!iso) return 'Nunca executada';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

export function AlertAutomationView({ authToken }: AlertAutomationViewProps) {
  const [data, setData] = useState<AlertOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Form state
  const [enabled, setEnabled] = useState(true);
  const [managerWhatsapp, setManagerWhatsapp] = useState('');
  const [notifyDrivers, setNotifyDrivers] = useState(true);
  const [nicUrgentHours, setNicUrgentHours] = useState('72');
  const [checkInterval, setCheckInterval] = useState('60');
  const [saving, setSaving] = useState(false);

  // Sweep state
  const [sweeping, setSweeping] = useState(false);
  const [lastSweep, setLastSweep] = useState<AlertSweepResult | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAlertsOverviewApi(authToken);
      setData(res);
      setEnabled(res.config.enabled);
      setManagerWhatsapp(res.config.managerWhatsapp ?? '');
      setNotifyDrivers(res.config.notifyDriversWhatsapp);
      setNicUrgentHours(String(res.config.nicUrgentHours));
      setCheckInterval(String(res.config.checkIntervalMinutes));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar motor de alertas.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      await updateAlertConfigApi(authToken, {
        enabled,
        managerWhatsapp: managerWhatsapp.trim() || null,
        notifyDriversWhatsapp: notifyDrivers,
        nicUrgentHours: Number(nicUrgentHours) || 72,
        checkIntervalMinutes: Number(checkInterval) || 60,
      });
      setFeedback('Regras do Robô de Alertas salvas no SaveInCloud com registro WORM.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar regras.');
    } finally {
      setSaving(false);
    }
  };

  const handleSweep = async (dryRun: boolean) => {
    setSweeping(true);
    setError('');
    setFeedback('');
    try {
      const res = await runAlertSweepApi(authToken, dryRun);
      setLastSweep(res);
      setFeedback(
        dryRun
          ? `Simulação concluída: ${res.detectedCount} alerta(s) pendente(s) detectado(s) (nenhum disparo realizado).`
          : `Varredura executada: ${res.newDispatchesCount} novo(s) alerta(s) (${res.sentWhatsappCount} enviados no WhatsApp, ${res.queuedCount} na fila do painel).`,
      );
      if (!dryRun) await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao executar varredura.');
    } finally {
      setSweeping(false);
    }
  };

  const handleAck = async (id: string) => {
    try {
      await ackAlertApi(authToken, id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao dar ciência.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#033744]/80 border border-[#68ACBF]/35 text-[11px] font-data text-[#68ACBF] mb-2">
            <BellRing className="w-3.5 h-3.5" />
            Automação RLS+FORCE · Anti-Spam Idempotente · WhatsApp Evolution
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Robô de Alertas Automáticos
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Monitora CNH, CRLV-e, e-CNPJ A1, prazos 72h NIC/SNE e revisões preventivas. Última
            varredura:{' '}
            <span className="font-data text-[var(--text-primary)]">
              {formatDateTimeBr(data?.config.lastSweepAtIso ?? null)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] text-xs text-[var(--status-regular)] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Config Form */}
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4"
        >
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Regras de Disparo</h2>

          <label className="flex items-center justify-between text-xs text-[var(--text-primary)] cursor-pointer">
            <span>Robô automático ligado</span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#047C94]"
            />
          </label>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-secondary)]">
              WhatsApp do Gestor (DDD + Número)
            </label>
            <input
              type="text"
              value={managerWhatsapp}
              onChange={(e) => setManagerWhatsapp(e.target.value)}
              placeholder="Ex: 5567999990000"
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
          </div>

          <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] cursor-pointer">
            <span>Notificar motoristas via WhatsApp</span>
            <input
              type="checkbox"
              checked={notifyDrivers}
              onChange={(e) => setNotifyDrivers(e.target.checked)}
              className="w-4 h-4 accent-[#047C94]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[var(--text-secondary)]">Janela NIC (horas)</label>
              <input
                type="number"
                value={nicUrgentHours}
                onChange={(e) => setNicUrgentHours(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[var(--text-secondary)]">Ciclo (min)</label>
              <input
                type="number"
                value={checkInterval}
                onChange={(e) => setCheckInterval(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="h-10 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Salvando...' : 'Salvar Regras'}
          </button>

          <div className="border-t border-[var(--border-subtle)] pt-3 flex flex-col gap-2">
            <button
              type="button"
              disabled={sweeping}
              onClick={() => void handleSweep(true)}
              className="h-9 rounded-lg bg-[#033744] hover:bg-[#047C94] border border-[#68ACBF]/40 text-[#FDFEFF] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <SearchCheck className="w-3.5 h-3.5" />
              Simular Varredura (Dry-Run)
            </button>
            <button
              type="button"
              disabled={sweeping}
              onClick={() => void handleSweep(false)}
              className="h-9 rounded-lg border border-[#047C94] text-[#68ACBF] hover:bg-[#047C94] hover:text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              Executar Varredura &amp; Disparar Agora
            </button>
          </div>
        </form>

        {/* Right: Dispatches & Dry-Run Preview */}
        <section className="lg:col-span-2 rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4">
          {lastSweep?.dryRun && (
            <div className="rounded-xl p-3.5 bg-[#033744]/50 border border-[#68ACBF]/35 flex flex-col gap-2">
              <p className="font-data text-xs font-bold text-[#68ACBF]">
                Preview Dry-Run ({lastSweep.detectedCount} alerta(s) pendente(s))
              </p>
              {lastSweep.candidates.slice(0, 5).map((c) => (
                <p key={c.dedupKey} className="text-[11px] text-[var(--text-primary)]">
                  • [{c.category}] {c.messageText}
                </p>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Fila &amp; Histórico de Disparos ({data?.dispatches.length ?? 0})
            </h2>
            <div className="font-data text-[11px] text-[var(--text-muted)] flex gap-3">
              <span>Enviados: {data?.summary.sent ?? 0}</span>
              <span>Fila: {data?.summary.queued ?? 0}</span>
              <span>Críticos: {data?.summary.critical ?? 0}</span>
            </div>
          </div>

          {(data?.dispatches ?? []).length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Nenhum alerta disparado ainda. Clique em <strong>Simular Varredura (Dry-Run)</strong>{' '}
              ou <strong>Executar Varredura</strong>.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {(data?.dispatches ?? []).map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl p-3.5 bg-[var(--bg-surface-elevated)]/70 border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-data text-[10px]">
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          d.severity === 'CRITICAL'
                            ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)]'
                            : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
                        }`}
                      >
                        {d.category} · {d.severity}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        {d.channel} · {d.status}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-primary)] mt-1">{d.messageText}</p>
                  </div>
                  {d.status !== 'ACKNOWLEDGED' && (
                    <button
                      type="button"
                      onClick={() => void handleAck(d.id)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer"
                    >
                      Dar Ciência
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
