import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Link2,
  Receipt,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type { InfractionItem } from '../data/fleetData';
import {
  closeAssignmentApi,
  createAssignmentApi,
  deleteDocumentApi,
  downloadDocumentApi,
  fetchAssignmentsApi,
  fetchDocumentsApi,
  settleFineApi,
  uploadDocumentApi,
  type ControlTowerDriver,
  type ControlTowerVehicle,
  type VehicleDocumentMeta,
  type VehicleDriverAssignmentItem,
} from '../lib/apiClient';

interface FleetScaleAndDocsViewProps {
  authToken: string;
  vehicles: ControlTowerVehicle[];
  drivers: ControlTowerDriver[];
  infractions: InfractionItem[];
  onDataChanged: () => Promise<void> | void;
}

function formatDateTimeBr(iso: string | null): string {
  if (!iso) return 'Em aberto (Ativo)';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatBrl(reais: number): string {
  return reais.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function FleetScaleAndDocsView({
  authToken,
  vehicles,
  drivers,
  infractions,
  onDataChanged,
}: FleetScaleAndDocsViewProps) {
  const [activeTab, setActiveTab] = useState<'scale' | 'settle' | 'docs'>('scale');
  const [assignments, setAssignments] = useState<VehicleDriverAssignmentItem[]>([]);
  const [documents, setDocuments] = useState<VehicleDocumentMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Scale form
  const [assignVehicleId, setAssignVehicleId] = useState('');
  const [assignDriverId, setAssignDriverId] = useState('');
  const [assigning, setAssigning] = useState(false);

  // Settle state
  const [receiptRef, setReceiptRef] = useState('');
  const [settlingId, setSettlingId] = useState<string | null>(null);

  // Docs form
  const [docVehicleId, setDocVehicleId] = useState('');
  const [docType, setDocType] = useState<'CRLV_E' | 'APOLICE_SEGURO' | 'LAUDO_VISTORIA' | 'OUTRO'>(
    'CRLV_E',
  );
  const [docYear, setDocYear] = useState(String(new Date().getFullYear()));
  const [docExpiresAt, setDocExpiresAt] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [asgRes, docRes] = await Promise.all([
        fetchAssignmentsApi(authToken),
        fetchDocumentsApi(authToken),
      ]);
      setAssignments(asgRes.items);
      setDocuments(docRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar escala e documentos.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!assignVehicleId && vehicles.length > 0) setAssignVehicleId(vehicles[0].id);
    if (!docVehicleId && vehicles.length > 0) setDocVehicleId(vehicles[0].id);
  }, [vehicles, assignVehicleId, docVehicleId]);

  useEffect(() => {
    if (!assignDriverId && drivers.length > 0) setAssignDriverId(drivers[0].id);
  }, [drivers, assignDriverId]);

  const openFines = useMemo(
    () => infractions.filter((f) => f.status !== 'contested'),
    [infractions],
  );

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignVehicleId || !assignDriverId) return;
    setAssigning(true);
    setError('');
    setFeedback('');
    try {
      await createAssignmentApi(authToken, {
        vehicleId: assignVehicleId,
        driverId: assignDriverId,
      });
      setFeedback('Vínculo Motorista ↔ Veículo registrado com prova WORM (vínculo anterior encerrado).');
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar vínculo.');
    } finally {
      setAssigning(false);
    }
  };

  const handleCloseAssignment = async (id: string) => {
    setError('');
    setFeedback('');
    try {
      await closeAssignmentApi(authToken, id);
      setFeedback('Vínculo encerrado no histórico da frota.');
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao encerrar vínculo.');
    }
  };

  const handleSettle = async (fineId: string, mode: 'PAID_SNE' | 'PAID_FULL') => {
    setSettlingId(fineId);
    setError('');
    setFeedback('');
    try {
      const res = await settleFineApi(authToken, fineId, {
        mode,
        receiptRef: receiptRef.trim() || undefined,
      });
      setReceiptRef('');
      setFeedback(
        `Multa liquidada como ${res.status} (${(res.paidAmountCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}). ${
          res.auditedRescuedCents > 0
            ? `Resgate crítico SNE auditado: ${(res.auditedRescuedCents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`
            : 'Desconto SNE registrado como referência legal (ROI honesto).'
        }`,
      );
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao liquidar multa.');
    } finally {
      setSettlingId(null);
    }
  };

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docVehicleId || !docFile) {
      setError('Selecione o veículo e o arquivo (PDF ou imagem até 3 MB).');
      return;
    }
    setUploadingDoc(true);
    setError('');
    setFeedback('');
    try {
      const buf = await docFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
      const contentBase64 = btoa(binary);

      await uploadDocumentApi(authToken, {
        vehicleId: docVehicleId,
        docType,
        exerciseYear: Number(docYear) || null,
        fileName: docFile.name,
        mimeType: docFile.type || 'application/pdf',
        contentBase64,
        expiresAtIso: docExpiresAt ? new Date(`${docExpiresAt}T23:59:59Z`).toISOString() : null,
      });
      setDocFile(null);
      setDocExpiresAt('');
      setFeedback('Documento salvo no cofre RLS+FORCE com registro WORM.');
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar documento.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDownloadDoc = async (docId: string) => {
    try {
      const doc = await downloadDocumentApi(authToken, docId);
      const bin = atob(doc.contentBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: doc.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao baixar documento.');
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      await deleteDocumentApi(authToken, docId);
      setFeedback('Documento removido com registro WORM.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir documento.');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#033744]/80 border border-[#68ACBF]/35 text-[11px] font-data text-[#68ACBF] mb-2">
            <CalendarClock className="w-3.5 h-3.5" />
            Escala Forense · Liquidação SNE 40% · Cofre CRLV-e PDF
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Escala Motorista ↔ Veículo, Liquidação SNE &amp; CRLV-e
          </h1>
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

      {/* 3-Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('scale')}
          className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'scale'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          1. Escala Motorista ↔ Veículo ({assignments.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('settle')}
          className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'settle'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          2. Liquidação de Multas SNE ({openFines.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('docs')}
          className={`px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'docs'
              ? 'bg-[#033744] text-[#FDFEFF] border border-[#68ACBF]/40'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          3. Cofre CRLV-e &amp; PDFs ({documents.length})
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

      {/* TAB 1: SCALE */}
      {activeTab === 'scale' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => void handleAssign(e)}
            className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4"
          >
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Vincular Condutor ao Veículo
            </h2>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-[var(--text-secondary)]">Veículo</label>
              <select
                value={assignVehicleId}
                onChange={(e) => setAssignVehicleId(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate} · {v.modelName}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-[var(--text-secondary)]">Motorista</label>
              <select
                value={assignDriverId}
                onChange={(e) => setAssignDriverId(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.cpfMasked})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={assigning || !assignVehicleId || !assignDriverId}
              className="h-10 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {assigning ? 'Salvando...' : 'Registrar Vínculo na Escala'}
            </button>
          </form>

          <section className="lg:col-span-2 rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Histórico de Condução ({assignments.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                    <th className="py-2 pr-3">Placa</th>
                    <th className="py-2 pr-3">Motorista</th>
                    <th className="py-2 pr-3">Início / Fim</th>
                    <th className="py-2 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/60">
                  {assignments.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3 font-data font-bold">
                        {a.plate}
                        <span className="block text-[10px] font-normal text-[var(--text-muted)]">
                          {a.modelName}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">{a.driverName}</td>
                      <td className="py-2.5 pr-3 font-data text-[11px] text-[var(--text-secondary)]">
                        <div>{formatDateTimeBr(a.startedAtIso)}</div>
                        <div className={a.active ? 'text-[var(--status-regular)]' : 'text-[var(--text-muted)]'}>
                          {formatDateTimeBr(a.endedAtIso)}
                        </div>
                      </td>
                      <td className="py-2.5 text-right">
                        {a.active ? (
                          <button
                            type="button"
                            onClick={() => void handleCloseAssignment(a.id)}
                            className="px-2.5 py-1 rounded border border-[var(--status-warning-border)] text-[var(--status-warning)] text-[11px] cursor-pointer"
                          >
                            Encerrar
                          </button>
                        ) : (
                          <span className="font-data text-[10px] text-[var(--text-muted)]">
                            Encerrado
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: SETTLE FINES */}
      {activeTab === 'settle' && (
        <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Liquidação de Multas (SNE 40% ou Integral)
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                ROI Honesto: só entra como economia resgatada a multa com elegibilidade SNE confirmada
                e paga com desconto até o vencimento.
              </p>
            </div>
            <input
              type="text"
              value={receiptRef}
              onChange={(e) => setReceiptRef(e.target.value)}
              placeholder="Ref. comprovante PIX/Boleto (opcional)"
              className="h-9 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] w-full sm:w-72"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] font-data text-[10px] uppercase text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Placa / AIT</th>
                  <th className="py-2 pr-3">Condutor</th>
                  <th className="py-2 pr-3">Original → SNE 40%</th>
                  <th className="py-2 text-right">Liquidar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]/60">
                {openFines.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3 font-data font-bold">
                      {f.plate}
                      <span className="block text-[10px] font-normal text-[var(--text-muted)]">
                        {f.aitNumber}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">{f.driverName}</td>
                    <td className="py-2.5 pr-3 font-data">
                      {formatBrl(f.originalValue)} →{' '}
                      <strong className="text-[var(--status-regular)]">
                        {formatBrl(f.sne40Value)}
                      </strong>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={settlingId === f.id}
                          onClick={() => void handleSettle(f.id, 'PAID_SNE')}
                          className="px-2.5 py-1 rounded bg-[#047C94] text-[#FDFEFF] text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Liquidar SNE 40%
                        </button>
                        <button
                          type="button"
                          disabled={settlingId === f.id}
                          onClick={() => void handleSettle(f.id, 'PAID_FULL')}
                          className="px-2.5 py-1 rounded border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] cursor-pointer disabled:opacity-50"
                        >
                          Integral
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: CRLV-E & DOCUMENTS */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={(e) => void handleUploadDoc(e)}
            className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-4"
          >
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Enviar CRLV-e / Documento (máx. 3 MB)
            </h2>
            <select
              value={docVehicleId}
              onChange={(e) => setDocVehicleId(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} · {v.modelName}
                </option>
              ))}
            </select>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as typeof docType)}
              className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="CRLV_E">CRLV-e Digital (PDF)</option>
              <option value="APOLICE_SEGURO">Apólice de Seguro</option>
              <option value="LAUDO_VISTORIA">Laudo de Vistoria</option>
              <option value="OUTRO">Outro Documento</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={docYear}
                onChange={(e) => setDocYear(e.target.value)}
                placeholder="Exercício"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="date"
                value={docExpiresAt}
                onChange={(e) => setDocExpiresAt(e.target.value)}
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="text-xs text-[var(--text-secondary)] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#033744] file:text-[#FDFEFF] file:text-xs"
            />
            <button
              type="submit"
              disabled={uploadingDoc || !docFile}
              className="h-10 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingDoc ? 'Enviando...' : 'Salvar no Cofre de Documentos'}
            </button>
          </form>

          <section className="lg:col-span-2 rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-3">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Documentos Armazenados ({documents.length})
            </h2>
            {documents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Nenhum documento enviado ainda.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {documents.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl p-3 bg-[var(--bg-surface-elevated)]/70 border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {d.plate} · {d.docType} — {d.fileName}
                      </p>
                      <p className="font-data text-[10px] text-[var(--text-muted)]">
                        {formatBytes(d.fileSizeBytes)} · Exercício {d.exerciseYear ?? '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleDownloadDoc(d.id)}
                        className="p-2 rounded-lg bg-[#033744] text-[#FDFEFF] cursor-pointer"
                        title="Baixar"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDoc(d.id)}
                        className="p-2 rounded-lg border border-[var(--status-critical-border)] text-[var(--status-critical)] cursor-pointer"
                        title="Excluir"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
