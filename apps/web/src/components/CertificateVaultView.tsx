import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileKey2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  fetchCertificatesApi,
  fetchSerproReadinessApi,
  revokeCertificateApi,
  simulateSerproWebhookApi,
  uploadCertificateApi,
  type CertificateA1Item,
  type SerproReadinessResponse,
} from '../lib/apiClient';

interface CertificateVaultViewProps {
  authToken: string;
  companyCnpj: string;
  onDataChanged: () => Promise<void> | void;
}

function formatDateBr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

function formatCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length !== 14) return raw;
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

export function CertificateVaultView({
  authToken,
  companyCnpj,
  onDataChanged,
}: CertificateVaultViewProps) {
  const [certificates, setCertificates] = useState<CertificateA1Item[]>([]);
  const [readiness, setReadiness] = useState<SerproReadinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Upload form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [uploading, setUploading] = useState(false);

  // Revoke inline confirmation
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // SERPRO webhook simulator
  const [simulating, setSimulating] = useState(false);
  const [lastSimResult, setLastSimResult] = useState<{
    durationMs: number;
    withinSla1s: boolean;
    aitNumber: string;
    plate: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [certsRes, readyRes] = await Promise.all([
        fetchCertificatesApi(authToken),
        fetchSerproReadinessApi(authToken),
      ]);
      setCertificates(certsRes.items);
      setReadiness(readyRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha ao consultar Cofre A1 e status SERPRO.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Selecione o arquivo do certificado e-CNPJ A1 (.pfx, .p12 ou .pem).');
      return;
    }
    if (!passphrase.trim()) {
      setError('Informe a senha do certificado A1.');
      return;
    }

    setUploading(true);
    setError('');
    setFeedback('');
    try {
      const buffer = await selectedFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      const pfxBase64 = btoa(binary);

      const created = await uploadCertificateApi(authToken, {
        pfxBase64,
        passphrase,
        fileName: selectedFile.name,
      });

      setSelectedFile(null);
      setPassphrase('');
      setFeedback(
        `Certificado A1 selado no cofre AES-256-GCM (Thumbprint ${created.thumbprintSha256.slice(0, 12)}..., válido até ${formatDateBr(created.validToIso)}).`,
      );
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao selar certificado no cofre AES-256-GCM.',
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRevoke = async (certId: string) => {
    setRevokingId(certId);
    setError('');
    setFeedback('');
    try {
      await revokeCertificateApi(authToken, certId);
      setConfirmRevokeId(null);
      setFeedback('Certificado revogado com registro imutável na trilha WORM.');
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao revogar certificado.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleSimulateWebhook = async () => {
    setSimulating(true);
    setError('');
    setFeedback('');
    try {
      const res = await simulateSerproWebhookApi(authToken);
      setLastSimResult({
        durationMs: res.durationMs,
        withinSla1s: res.withinSla1s,
        aitNumber: res.aitNumber,
        plate: res.plate,
      });
      setFeedback(
        `Webhook e-Frotas ingerido em ${res.durationMs}ms (SLA <1s ${res.withinSla1s ? 'APROVADO' : 'EXCEDIDO'}) — AIT ${res.aitNumber} criado para placa ${res.plate}.`,
      );
      await loadAll();
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao simular ingestão SERPRO e-Frotas.');
    } finally {
      setSimulating(false);
    }
  };

  const activeCert = readiness?.activeCertificate ?? null;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#033744]/80 border border-[#68ACBF]/35 text-[11px] font-data text-[#68ACBF] mb-2">
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            AES-256-GCM Envelope · Art. 30 Res. CONTRAN 1.026/2026
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Cofre e-CNPJ A1 &amp; Homologação SERPRO e-Frotas
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Empresa CNPJ <span className="font-data text-[var(--text-primary)]">{companyCnpj}</span>{' '}
            · Proteção por RLS+FORCE no SaveInCloud e trilha WORM SHA-256.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="h-9 px-3.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] inline-flex items-center gap-2 transition-colors self-start sm:self-auto cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar Status
        </button>
      </div>

      {/* Feedback / Error banners */}
      {error && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-critical-bg)] border border-[var(--status-critical-border)] text-xs text-[var(--status-critical)] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="rounded-xl px-4 py-3 bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] text-xs text-[var(--status-regular)] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Top Status Card — Art. 30 CONTRAN */}
      <div className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
              activeCert
                ? 'bg-[var(--status-regular-bg)] border-[var(--status-regular-border)] text-[var(--status-regular)]'
                : 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]'
            }`}
          >
            {activeCert ? (
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-5 h-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <p className="font-data text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Status Operacional Art. 30 CONTRAN
            </p>
            <h2 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
              {activeCert
                ? `e-CNPJ A1 Ativo · ${activeCert.compliance.daysRemaining} dias restantes`
                : 'Nenhum Certificado e-CNPJ A1 Ativo no Cofre'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              {activeCert
                ? `CNPJ ${formatCnpj(activeCert.subjectCnpj)} · Validade até ${formatDateBr(activeCert.validToIso)} · Thumbprint ${activeCert.thumbprintSha256.slice(0, 16)}...`
                : 'Envie o arquivo .pfx/.p12 abaixo para habilitar operações externas e homologação mTLS com o SERPRO.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`px-3 py-1.5 rounded-lg font-data text-xs font-bold border ${
              readiness?.mode === 'SERPRO_CONNECTED'
                ? 'bg-[var(--status-regular-bg)] border-[var(--status-regular-border)] text-[var(--status-regular)]'
                : 'bg-[#033744]/80 border-[#68ACBF]/40 text-[#68ACBF]'
            }`}
          >
            {readiness?.mode === 'SERPRO_CONNECTED'
              ? 'SERPRO PRODUÇÃO/HOMOLOG'
              : 'MODO HOMOLOGAÇÃO LOCAL'}
          </span>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Upload & Vault */}
        <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-5">
          <div className="flex items-center gap-2.5">
            <FileKey2 className="w-4 h-4 text-[#68ACBF]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Enviar Certificado e-CNPJ A1 (.pfx / .p12)
            </h3>
          </div>

          <form onSubmit={(e) => void handleUpload(e)} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="cert-file-input"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Arquivo ICP-Brasil (.pfx, .p12 ou .pem — máx. 512 KB)
              </label>
              <input
                id="cert-file-input"
                type="file"
                accept=".pfx,.p12,.pem,.crt"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-[var(--text-secondary)] file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border file:border-[#68ACBF]/35 file:bg-[#033744]/80 file:text-[#FDFEFF] file:text-xs file:font-semibold hover:file:bg-[#047C94] cursor-pointer"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="cert-passphrase-input"
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                Senha do Certificado A1
              </label>
              <input
                id="cert-passphrase-input"
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Digite a senha do .pfx/.p12"
                autoComplete="off"
                className="h-10 px-3 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[#047C94]"
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                A senha e o binário são cifrados em memória com DEK efêmera + AES-256-GCM antes de
                tocar o banco. Nunca retornam pela API.
              </p>
            </div>

            <button
              type="submit"
              disabled={uploading}
              className="h-10 px-4 rounded-lg bg-[#047C94] hover:bg-[#0594B0] text-[#FDFEFF] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {uploading ? 'Validando & Selando no Cofre...' : 'Validar e Selar no Cofre A1'}
            </button>
          </form>

          {/* Certificates List */}
          <div className="border-t border-[var(--border-subtle)] pt-4 flex flex-col gap-3">
            <h4 className="font-data text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Certificados Registrados ({certificates.length})
            </h4>

            {certificates.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3">
                Nenhum certificado armazenado para este tenant ainda.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {certificates.map((cert) => {
                  const isActive = cert.status === 'ACTIVE' && cert.compliance.operationAllowed;
                  return (
                    <div
                      key={cert.id}
                      className="rounded-xl p-3.5 bg-[var(--bg-surface-elevated)]/70 border border-[var(--border-subtle)] flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-data text-xs font-bold text-[var(--text-primary)]">
                          {formatCnpj(cert.subjectCnpj)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-data text-[10px] font-bold ${
                            isActive
                              ? 'bg-[var(--status-regular-bg)] text-[var(--status-regular)]'
                              : cert.status === 'REVOKED'
                                ? 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                                : 'bg-[var(--status-critical-bg)] text-[var(--status-critical)]'
                          }`}
                        >
                          {isActive
                            ? `ATIVO · ${cert.compliance.daysRemaining}d`
                            : cert.status === 'REVOKED'
                              ? 'REVOGADO'
                              : 'VENCIDO'}
                        </span>
                      </div>

                      <div className="font-data text-[11px] text-[var(--text-muted)] flex flex-wrap gap-x-4 gap-y-1">
                        <span>SHA-256: {cert.thumbprintSha256.slice(0, 16)}...</span>
                        <span>Validade: {formatDateBr(cert.validToIso)}</span>
                      </div>

                      {cert.status === 'ACTIVE' && (
                        <div className="pt-1 flex items-center justify-end gap-2">
                          {confirmRevokeId === cert.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="px-2.5 py-1 rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                disabled={revokingId === cert.id}
                                onClick={() => void handleRevoke(cert.id)}
                                className="px-2.5 py-1 rounded bg-[var(--status-critical)] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {revokingId === cert.id ? 'Revogando...' : 'Confirmar Revogação'}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(cert.id)}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--status-critical)] hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              Revogar certificado
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: SERPRO e-Frotas Homologation Readiness */}
        <section className="rounded-2xl glass-surface border border-[var(--border-subtle)] p-5 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Zap className="w-4 h-4 text-[#68ACBF]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Checklist de Homologação SERPRO e-Frotas
              </h3>
            </div>
            <span className="font-data text-[11px] text-[var(--text-muted)]">
              Inbox: {readiness?.inboxCount ?? 0} evento(s)
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {(readiness?.steps ?? []).map((step) => (
              <div
                key={step.id}
                className="rounded-xl p-3.5 bg-[var(--bg-surface-elevated)]/60 border border-[var(--border-subtle)] flex items-start gap-3"
              >
                {step.ok ? (
                  <CheckCircle2
                    className="w-4 h-4 text-[var(--status-regular)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    className="w-4 h-4 text-[var(--status-warning)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--text-primary)]">{step.label}</p>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Simulator Box: A2, so em desenvolvimento (a rota tambem responde 404 em producao) */}
          {import.meta.env.DEV && (
            <div className="mt-auto rounded-xl p-4 bg-[#033744]/40 border border-[#68ACBF]/30 flex flex-col gap-3">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Simulador de Ingestão Webhook e-Frotas (SLA &lt; 1s)
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Dispara um evento <span className="font-data">NOVA_INFRACAO_RENAINF</span> direto na
                  inbox RLS + cria um AIT real na Torre de Controle + grava prova WORM.
                </p>
              </div>

              <button
                type="button"
                disabled={simulating}
                onClick={() => void handleSimulateWebhook()}
                className="h-10 px-4 rounded-lg bg-[#033744] hover:bg-[#047C94] border border-[#68ACBF]/45 text-[#FDFEFF] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                {simulating ? 'Ingerindo evento e-Frotas...' : 'Testar Ingestão e-Frotas (<1s)'}
              </button>

              {lastSimResult && (
                <div className="font-data text-[11px] text-[#68ACBF] flex flex-wrap gap-x-4 gap-y-1">
                  <span>Latência: {lastSimResult.durationMs}ms</span>
                  <span>AIT: {lastSimResult.aitNumber}</span>
                  <span>Placa: {lastSimResult.plate}</span>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
