import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileJson,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { fetchAuditTrailApi, type AuditTrailResponse } from '../lib/apiClient';

interface AuditWormViewProps {
  authToken: string;
  companyCnpj: string;
}

function formatDateTimeBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AuditWormView({ authToken, companyCnpj }: AuditWormViewProps) {
  const [audit, setAudit] = useState<AuditTrailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAuditTrailApi(authToken);
      setAudit(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar trilha WORM.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const filteredItems = useMemo(() => {
    const items = audit?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (ev) =>
        ev.action.toLowerCase().includes(q) ||
        ev.entity_type.toLowerCase().includes(q) ||
        ev.entity_id.toLowerCase().includes(q) ||
        ev.actor_user_id.toLowerCase().includes(q),
    );
  }, [audit, query]);

  const handleExportJson = () => {
    if (!audit) return;
    downloadBlob(
      `dossie-worm-frotas360-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(audit, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const handleExportCsv = () => {
    if (!audit) return;
    const header = 'id,occurred_at_ntp,action,entity_type,entity_id,actor_user_id,prev_hash,event_hash';
    const lines = audit.items.map((ev) =>
      [
        ev.id,
        ev.occurred_at_ntp,
        ev.action,
        ev.entity_type,
        ev.entity_id,
        ev.actor_user_id,
        ev.prev_hash,
        ev.event_hash,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    downloadBlob(
      `dossie-worm-frotas360-${new Date().toISOString().slice(0, 10)}.csv`,
      [header, ...lines].join('\n'),
      'text/csv;charset=utf-8',
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#033744]/80 border border-[#68ACBF]/35 text-[11px] font-data text-[#68ACBF] mb-2">
            <Lock className="w-3.5 h-3.5" />
            WORM Append-Only · Retenção Legal 5 Anos · Cadeia SHA-256
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Trilha de Auditoria Forense WORM SHA-256
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            CNPJ <span className="font-data text-[var(--text-primary)]">{companyCnpj}</span> ·
            Sem permissão de UPDATE/DELETE para <span className="font-data">frotas_app</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!audit}
            className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={!audit}
            className="h-9 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FileJson className="w-3.5 h-3.5" />
            Exportar JSON
          </button>
          <button
            type="button"
            onClick={() => void loadAudit()}
            disabled={loading}
            className="h-9 px-3 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Revalidar Cadeia
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Cryptographic Integrity Banner */}
      {audit && (
        <div
          className={`rounded-2xl p-5 border flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
            audit.valid
              ? 'bg-[var(--status-regular-bg)] border-[var(--status-regular-border)]'
              : 'bg-[var(--status-critical-bg)] border-[var(--status-critical-border)]'
          }`}
        >
          <div className="flex items-start gap-3">
            {audit.valid ? (
              <ShieldCheck className="w-6 h-6 text-[var(--status-regular)] shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-6 h-6 text-[var(--status-critical)] shrink-0 mt-0.5" />
            )}
            <div>
              <h2
                className={`text-sm font-bold ${
                  audit.valid ? 'text-[var(--status-regular)]' : 'text-[var(--status-critical)]'
                }`}
              >
                {audit.valid
                  ? `CADEIA WORM SHA-256 ÍNTEGRA (${audit.totalEvents} eventos encadeados)`
                  : `ALERTA DE INTEGRIDADE NO EVENTO #${audit.brokenEventId}`}
              </h2>
              <p className="font-data text-[11px] text-[var(--text-secondary)] mt-1 break-all">
                Último Hash: {audit.latestHash ?? 'GENESIS'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Search + Table */}
      <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4">
        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar por ação, entidade ou usuário..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Data/Hora NTP</th>
                <th className="py-2 pr-3">Ação</th>
                <th className="py-2 pr-3">Entidade</th>
                <th className="py-2">Hash SHA-256 (Elo)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/60">
              {filteredItems.map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 pr-3 font-data text-[11px] text-[var(--text-muted)]">
                    {ev.id}
                  </td>
                  <td className="py-2.5 pr-3 font-data text-[11px] whitespace-nowrap">
                    {formatDateTimeBr(ev.occurred_at_ntp)}
                  </td>
                  <td className="py-2.5 pr-3 font-data text-[11px] font-bold text-[#68ACBF]">
                    {ev.action}
                  </td>
                  <td className="py-2.5 pr-3 text-[var(--text-secondary)]">
                    <span className="font-data text-[11px]">{ev.entity_type}</span>
                    <span className="text-[10px] text-[var(--text-muted)] block truncate max-w-[200px]">
                      {ev.entity_id}
                    </span>
                  </td>
                  <td className="py-2.5 font-data text-[10px] text-[var(--text-muted)]">
                    <div>prev: {ev.prev_hash.slice(0, 14)}...</div>
                    <div className="text-[var(--text-primary)]">
                      hash: {ev.event_hash.slice(0, 14)}...
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
