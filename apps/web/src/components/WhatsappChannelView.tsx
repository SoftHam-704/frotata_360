import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Power,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  connectWhatsappQrApi,
  disconnectWhatsappApi,
  fetchWhatsappStatusApi,
  sendWhatsappTestApi,
  type WhatsappStatusResponse,
} from '../lib/apiClient';
import { maskWhatsapp } from './crud/CrudFormSection';
import { Button } from './ui/Primitives';

interface WhatsappChannelViewProps {
  authToken: string;
  companyCnpj: string;
}

export function WhatsappChannelView({ authToken, companyCnpj }: WhatsappChannelViewProps) {
  const [statusData, setStatusData] = useState<WhatsappStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(
    null,
  );
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    'SoftHam Frotas 360 — Teste de integração Evolution API (padrão RepOne). Canal Zero-App pronto para disparo de indicações NIC.',
  );
  const [sendingTest, setSendingTest] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWhatsappStatusApi(authToken);
      setStatusData(data);
      if (data.status === 'conectado') {
        setQrImage(null);
      }
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Falha ao consultar status do WhatsApp.',
      });
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Auto-refresh status every 5s while QR Code is visible
  useEffect(() => {
    if (!qrImage) return;
    const timer = window.setInterval(() => {
      void loadStatus();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [qrImage, loadStatus]);

  const handleGenerateQr = async () => {
    setQrLoading(true);
    setFeedback(null);
    try {
      const res = await connectWhatsappQrApi(authToken);
      if (res.status === 'CONNECTED') {
        setQrImage(null);
        setFeedback({ tone: 'ok', text: 'Instância já está conectada ao WhatsApp.' });
        await loadStatus();
      } else if (res.status === 'QR_CODE' && res.qrcode) {
        setQrImage(res.qrcode);
        setFeedback({
          tone: 'ok',
          text: 'QR Code gerado. Abra o WhatsApp > Aparelhos conectados > Conectar um aparelho.',
        });
      } else {
        setFeedback({
          tone: 'warn',
          text: res.message || 'Instância inicializando. Aguarde alguns segundos e tente novamente.',
        });
      }
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Erro ao solicitar QR Code na Evolution API.',
      });
    } finally {
      setQrLoading(false);
    }
  };

  const handleDisconnect = async () => {
    setConfirmDisconnect(false);
    setFeedback(null);
    try {
      await disconnectWhatsappApi(authToken);
      setQrImage(null);
      setFeedback({
        tone: 'warn',
        text: 'Sessão WhatsApp encerrada. A instância permanece preservada para novo pareamento.',
      });
      await loadStatus();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Erro ao desconectar instância.',
      });
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSendingTest(true);
    try {
      const res = await sendWhatsappTestApi(authToken, {
        number: testPhone,
        text: testMessage,
      });
      setFeedback({
        tone: 'ok',
        text: `Mensagem enviada via Evolution API para final ${res.phoneLast4} (auditada na trilha WORM).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Falha no envio de teste.',
      });
    } finally {
      setSendingTest(false);
    }
  };

  const isConnected = statusData?.status === 'conectado';

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="rounded-2xl glass-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-data text-[10px] font-bold uppercase tracking-[0.14em] text-[#047C94] dark:text-[#68ACBF]">
            Integrações · Evolution API · Padrão RepOne
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Canal WhatsApp (Fluxo Zero-App)
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Instância isolada pelo CNPJ da empresa ({companyCnpj}) para envio automático de indicação de condutor (NIC).
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button variant="outline" size="sm" onClick={() => void loadStatus()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar Status
          </Button>
          {isConnected ? (
            confirmDisconnect ? (
              <div className="flex items-center gap-2">
                <Button variant="danger" size="sm" onClick={() => void handleDisconnect()}>
                  Confirmar Desconexão
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDisconnect(false)}>
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button variant="danger" size="sm" onClick={() => setConfirmDisconnect(true)}>
                <Power className="w-3.5 h-3.5" />
                Desconectar
              </Button>
            )
          ) : (
            <Button variant="primary" size="sm" onClick={() => void handleGenerateQr()} disabled={qrLoading}>
              <QrCode className="w-3.5 h-3.5" />
              {qrLoading ? 'Gerando QR...' : 'Gerar QR Code'}
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            feedback.tone === 'ok'
              ? 'bg-[var(--status-regular-bg)] text-[var(--status-regular)] border-[var(--status-regular-border)]'
              : feedback.tone === 'warn'
                ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]'
                : 'bg-[var(--status-critical-bg)] text-[var(--status-critical)] border-[var(--status-critical-border)]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Status & QR Pairing Card */}
        <section className="rounded-2xl glass-surface p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-center gap-2.5">
              <MessageCircle className="w-4 h-4 text-[#047C94] dark:text-[#68ACBF]" />
              <h2 className="font-data text-xs font-bold uppercase tracking-[0.1em] text-[var(--text-primary)]">
                Estado da Instância
              </h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-data text-[11px] font-bold border ${
                isConnected
                  ? 'bg-[var(--status-regular-bg)] text-[var(--status-regular)] border-[var(--status-regular-border)]'
                  : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]'
              }`}
            >
              {isConnected ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              {statusData?.status?.toUpperCase() ?? 'VERIFICANDO'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl bg-[var(--bg-surface-elevated)]/60 border border-[var(--border-subtle)] p-3.5">
              <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">Instância (CNPJ)</p>
              <p className="mt-1 font-data font-bold text-[var(--text-primary)]">
                {statusData?.instance ?? companyCnpj.replace(/\D/g, '')}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-surface-elevated)]/60 border border-[var(--border-subtle)] p-3.5">
              <p className="font-data text-[10px] uppercase text-[var(--text-muted)]">Número Vinculado</p>
              <p className="mt-1 font-data font-bold text-[var(--text-primary)]">
                {statusData?.numeroVinculado || 'Aguardando pareamento'}
              </p>
            </div>
          </div>

          {qrImage ? (
            <div className="flex flex-col items-center gap-3 pt-2">
              <div className="p-4 rounded-2xl bg-white shadow-lg">
                <img src={qrImage} alt="QR Code WhatsApp Evolution" className="w-56 h-56 object-contain" />
              </div>
              <p className="text-xs text-center text-[var(--text-muted)]">
                Escaneie com o WhatsApp da empresa. O status atualiza automaticamente a cada 5 segundos.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-xs text-[var(--text-secondary)] flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#047C94] dark:text-[#68ACBF] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-[var(--text-primary)]">
                  Proteção anti-reset ativa (padrão RepOne)
                </p>
                <p className="mt-1 text-[var(--text-muted)] leading-relaxed">
                  A instância só é criada na Evolution quando comprovadamente inexistente (HTTP 404). Oscilações de rede nunca apagam um pareamento saudável.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Test Message Dispatch Card */}
        <section className="rounded-2xl glass-surface p-6 flex flex-col gap-5">
          <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] pb-4">
            <Send className="w-4 h-4 text-[#047C94] dark:text-[#68ACBF]" />
            <h2 className="font-data text-xs font-bold uppercase tracking-[0.1em] text-[var(--text-primary)]">
              Teste de Disparo Real (Evolution API)
            </h2>
          </div>

          <form onSubmit={(e) => void handleSendTest(e)} className="flex flex-col gap-4">
            <div>
              <label className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                WhatsApp de Destino (com DDD)
              </label>
              <input
                required
                placeholder="(67) 99999-0000"
                value={testPhone}
                onChange={(e) => setTestPhone(maskWhatsapp(e.target.value))}
                className="w-full h-10 px-3 rounded-[9px] text-xs font-data bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:outline-none focus:border-[#047C94]"
              />
            </div>

            <div>
              <label className="block font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-secondary)] mb-1.5">
                Mensagem de Teste
              </label>
              <textarea
                required
                rows={4}
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full p-3 rounded-[9px] text-xs bg-[#F4F7FA] dark:bg-[#070B0D] text-[var(--text-primary)] border border-[var(--border-subtle)] focus:outline-none focus:border-[#047C94]"
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" disabled={sendingTest || !isConnected}>
                <Send className="w-3.5 h-3.5" />
                {sendingTest ? 'Enviando...' : 'Enviar Mensagem de Teste'}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
