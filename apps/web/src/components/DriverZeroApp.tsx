import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  InfractionItem,
  formatBRL,
  formatCountdown,
} from '../data/fleetData';
import { Button, MercosulPlate, SoftHamLogo } from './ui/Primitives';
import { PetrolAtmosphere, ReticleMark } from './ui/PetrolAtmosphere';

interface DriverZeroAppProps {
  infractions: InfractionItem[];
  selectedInfractionId: string;
  elapsedSeconds: number;
  onSelectInfraction: (id: string) => void;
  onConfirmIndication: (infractionId: string, cpfLast4: string) => void;
  onContestInfraction: (infractionId: string, reason: string) => void;
  onBackToTower: () => void;
}

const CONTEST_REASONS = [
  'Não estava conduzindo o veículo nesta data/horário',
  'Veículo em manutenção ou oficina credenciada',
  'Sinalização divergente ou falha no equipamento fiscalizador',
  'Duplicidade de autuação no mesmo trecho',
];

function downloadCrlvDocument(item: InfractionItem) {
  const { crlv } = item;
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>CRLV-e ${crlv.plate} — ${crlv.exerciseYear}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0C1114; color: #FDFEFF; padding: 32px; }
    .card { max-width: 560px; margin: 0 auto; background: #033744; border: 1px solid rgba(156,185,193,0.28); border-radius: 16px; padding: 24px; }
    .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(156,185,193,0.2); padding-bottom: 16px; margin-bottom: 16px; }
    .plate { background: #FDFEFF; color: #0C1114; font-family: monospace; font-weight: 700; font-size: 20px; padding: 6px 14px; border-radius: 6px; letter-spacing: 0.1em; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(156,185,193,0.14); font-size: 13px; }
    .label { color: #9CB9C1; }
    .val { font-family: monospace; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div><strong>SENATRAN · CRLV-e DIGITAL</strong><br/><small style="color:#9CB9C1">SoftHam Frotas 360 · Exercício ${crlv.exerciseYear}</small></div>
      <div class="plate">${crlv.plate}</div>
    </div>
    <div class="row"><span class="label">Proprietário</span><span class="val">${crlv.ownerName}</span></div>
    <div class="row"><span class="label">CNPJ</span><span class="val">${crlv.ownerCnpj}</span></div>
    <div class="row"><span class="label">Veículo</span><span class="val">${crlv.model} (${crlv.fleetCode})</span></div>
    <div class="row"><span class="label">RENAVAM</span><span class="val">${crlv.renavam}</span></div>
    <div class="row"><span class="label">Chassi</span><span class="val">${crlv.chassi}</span></div>
    <div class="row"><span class="label">Categoria / Combustível</span><span class="val">${crlv.category} · ${crlv.fuel}</span></div>
    <div class="row"><span class="label">Cód. Segurança CLA</span><span class="val">${crlv.securityCode}</span></div>
    <div class="row"><span class="label">Validade</span><span class="val">${crlv.expiresAt}</span></div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `CRLV-e_${crlv.plate}_${crlv.exerciseYear}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function DriverZeroApp({
  infractions,
  selectedInfractionId,
  elapsedSeconds,
  onSelectInfraction,
  onConfirmIndication,
  onContestInfraction,
  onBackToTower,
}: DriverZeroAppProps) {
  const current =
    infractions.find((i) => i.id === selectedInfractionId) || infractions[0];

  const [cpfDigits, setCpfDigits] = useState('');
  const [cpfError, setCpfError] = useState('');
  const [showContestForm, setShowContestForm] = useState(false);
  const [selectedReason, setSelectedReason] = useState(CONTEST_REASONS[0]);
  const [contestNote, setContestNote] = useState('');
  const [showCrlvModal, setShowCrlvModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState(false);

  useEffect(() => {
    setCpfDigits('');
    setCpfError('');
    setShowContestForm(false);
    setContestNote('');
    setShowCrlvModal(false);
  }, [current?.id]);

  if (!current) {
    return (
      <div className="rounded-2xl glass-surface p-8 text-center max-w-lg mx-auto">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Nenhuma autuação pendente na fila Zero-App
        </h2>
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Cadastre uma multa (AIT) na Torre de Controle 360° para testar o fluxo de indicação do motorista.
        </p>
        <div className="mt-5">
          <Button variant="primary" size="sm" onClick={onBackToTower}>
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Voltar à Torre de Controle
          </Button>
        </div>
      </div>
    );
  }

  const remaining = Math.max(0, current.initialSecondsRemaining - elapsedSeconds);
  const deepLink = `https://frotas360.softham.com.br/i/${current.aitNumber}`;
  const isCpfValid = cpfDigits === current.driverCpfLast4;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(deepLink).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleDigitChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 4);
    setCpfDigits(clean);
    if (cpfError) setCpfError('');
  };

  const handleAssumeClick = () => {
    if (cpfDigits.length < 4) {
      setCpfError('Digite os 4 últimos dígitos do seu CPF para assinar a indicação.');
      return;
    }
    if (!isCpfValid) {
      setCpfError(
        `Os dígitos não conferem com o CPF cadastrado (${current.driverCpfMasked}).`
      );
      return;
    }
    onConfirmIndication(current.id, cpfDigits);
  };

  const handleContestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cpfDigits.length < 4 || !isCpfValid) {
      setCpfError(
        `Confirme os últimos 4 dígitos do CPF (${current.driverCpfMasked}) antes de contestar.`
      );
      return;
    }
    const fullReason = contestNote.trim()
      ? `${selectedReason} — ${contestNote.trim()}`
      : selectedReason;
    onContestInfraction(current.id, fullReason);
    setShowContestForm(false);
  };

  const handleDownloadCrlv = () => {
    downloadCrlvDocument(current);
    setDownloadFeedback(true);
    window.setTimeout(() => setDownloadFeedback(false), 2200);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Fluxo Zero-App do Motorista — Mobile PWA 390px
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Experiência aberta direto do WhatsApp sem senha ou download · confirmação em menos de 20 segundos.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={onBackToTower}>
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Voltar à Torre de Controle
        </Button>
      </div>

      {/* Main Layout: 390px Interactive Mobile PWA Stage + Contextual Simulator Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Authentic 390px Mobile PWA Viewport */}
        <div className="lg:col-span-6 xl:col-span-5 flex justify-center">
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[390px] rounded-[28px] bg-[var(--bg-canvas)]/90 backdrop-blur-xl border border-[#68ACBF]/25 shadow-[0_28px_70px_-20px_rgba(1,1,1,0.78),0_0_0_1px_rgba(156,185,193,0.14)] overflow-hidden relative flex flex-col"
          >
            {/* Compact Mobile Top Header (zero-login verified link) */}
            <header className="px-4 py-3.5 glass-chrome border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <SoftHamLogo />
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-regular)] whitespace-nowrap shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Sem login
              </span>
            </header>

            {/* Mobile Scrollable Body */}
            <div className="p-4 flex flex-col gap-4 max-h-[760px] overflow-y-auto">
              {/* WhatsApp Arrival Context Line */}
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>Link oficial via WhatsApp · SERPRO</span>
                <span className="font-data">{current.aitNumber}</span>
              </div>

              {/* Urgent NIC Deadline Bar */}
              {current.status === 'driver_confirmed' ? (
                <div className="rounded-xl p-3.5 bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[var(--status-regular)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--status-regular)]">
                      Indicação de Condutor Confirmada
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Protocolo{' '}
                      <span className="font-data font-bold text-[var(--text-primary)]">
                        {current.protocolNumber}
                      </span>{' '}
                      enviado ao SERPRO e-Frotas. Multa NIC evitada.
                    </p>
                    <p className="mt-1.5 font-data text-[10px] text-[var(--text-muted)] break-all">
                      Registro auditável UTC-3 · sha256:9f4a{current.driverCpfLast4}c81e…{current.plate.toLowerCase()}2b
                    </p>
                  </div>
                </div>
              ) : current.status === 'contested' ? (
                <div className="rounded-xl p-3.5 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-[var(--status-warning)]">
                      Contestação Registrada para Auditoria
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {current.contestReason}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  className={`rounded-xl p-3.5 border flex items-center justify-between gap-3 ${
                    remaining <= 12 * 3600
                      ? 'bg-[var(--status-critical-bg)] border-[var(--status-critical-border)]'
                      : 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)]'
                  }`}
                >
                  <div>
                    <p
                      className={`text-[11px] font-bold ${
                        remaining <= 12 * 3600
                          ? 'text-[var(--status-critical)]'
                          : 'text-[var(--status-warning)]'
                      }`}
                    >
                      Prazo legal para evitar a multa NIC (2× a multa original)
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      Responda antes do encerramento no SENATRAN
                    </p>
                  </div>
                  <div
                    className={`font-data text-sm font-bold whitespace-nowrap flex items-center gap-1 ${
                      remaining <= 12 * 3600
                        ? 'text-[var(--status-critical)]'
                        : 'text-[var(--status-warning)]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {formatCountdown(remaining)}
                  </div>
                </div>
              )}

              {/* Infraction Summary Surface */}
              <div className="rounded-2xl glass-surface p-4 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-3">
                  <MercosulPlate plate={current.plate} size="md" />
                  <div className="text-right min-w-0">
                    <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {current.vehicleModel}
                    </p>
                    <p className="font-data text-[11px] text-[var(--text-muted)]">
                      {current.fleetCode} · {current.filial}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-data text-xs font-bold text-[#047C94] dark:text-[#68ACBF]">
                      {current.ctbArticle}
                    </span>
                    <span className="font-data text-xs text-[var(--text-secondary)]">
                      {current.severity} · {current.points} pts CNH
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[var(--text-primary)] leading-snug">
                    {current.description}
                  </p>
                </div>

                <div className="flex flex-col gap-1.5 text-xs text-[var(--text-secondary)]">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    <span className="font-data">{current.dateTime}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{current.location}</span>
                  </div>
                </div>

                {/* Financial Figures Grid */}
                <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Valor c/ SNE 40%
                    </p>
                    <p className="font-data text-base font-bold text-[var(--status-regular)] mt-0.5">
                      {formatBRL(current.sne40Value)}
                    </p>
                    <p className="font-data text-[11px] text-[var(--text-muted)] line-through">
                      {formatBRL(current.originalValue)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Risco Multa NIC
                    </p>
                    <p className="font-data text-base font-bold text-[var(--status-critical)] mt-0.5">
                      {formatBRL(current.nicRiskValue)}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Se não indicado
                    </p>
                  </div>
                </div>
              </div>

              {/* Driver Identity Quick Confirmation (Last 4 CPF digits) + 2 High-Contrast Actions */}
              {current.status !== 'driver_confirmed' && current.status !== 'contested' && (
                <div className="rounded-2xl glass-surface p-4 flex flex-col gap-3.5">
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Olá, {current.driverName.split(' ')[0]}
                    </p>
                    <label
                      htmlFor="driver-cpf-last4"
                      className="block mt-1 text-xs text-[var(--text-secondary)]"
                    >
                      Confirme os últimos 4 dígitos do seu CPF{' '}
                      <span className="font-data text-[var(--text-primary)]">
                        ({current.driverCpfMasked})
                      </span>
                    </label>
                  </div>

                  <div className="relative">
                    <input
                      id="driver-cpf-last4"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      value={cpfDigits}
                      onChange={(e) => handleDigitChange(e.target.value)}
                      aria-label="Últimos 4 dígitos do CPF"
                      className="peer absolute inset-0 w-full h-full opacity-0 cursor-text z-10"
                    />
                    <div className="grid grid-cols-4 gap-2.5 pointer-events-none">
                      {[0, 1, 2, 3].map((slotIdx) => {
                        const char = cpfDigits[slotIdx] || '';
                        const isActiveSlot =
                          cpfDigits.length === slotIdx ||
                          (cpfDigits.length === 4 && slotIdx === 3);
                        return (
                          <motion.div
                            key={`${slotIdx}-${char}`}
                            initial={char ? { scale: 0.88 } : false}
                            animate={{ scale: 1 }}
                            transition={{ type: 'spring', stiffness: 520, damping: 26 }}
                            className={`h-13 rounded-xl font-data text-xl font-bold flex items-center justify-center bg-[var(--bg-surface-elevated)] border transition-all ${
                              cpfError
                                ? 'border-[var(--status-critical)] text-[var(--status-critical)]'
                                : isCpfValid
                                ? 'border-[var(--status-regular)] text-[var(--status-regular)] shadow-[0_0_12px_-4px_rgba(16,185,129,0.5)]'
                                : char
                                ? 'border-[#047C94] text-[var(--text-primary)]'
                                : 'border-[var(--border-strong)] text-[var(--text-muted)]/40'
                            } ${
                              isActiveSlot
                                ? 'peer-focus:ring-2 peer-focus:ring-[#68ACBF]/50 peer-focus:border-[#68ACBF]'
                                : ''
                            }`}
                          >
                            {char || '•'}
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>

                  {cpfError ? (
                    <p className="text-xs text-[var(--status-critical)]">{cpfError}</p>
                  ) : isCpfValid ? (
                    <p className="text-xs text-[var(--status-regular)] flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      CPF validado — pronto para confirmar
                    </p>
                  ) : import.meta.env.DEV ? (
                    // D-49: atalho de simulacao so em desenvolvimento
                    <button
                      type="button"
                      onClick={() => handleDigitChange(current.driverCpfLast4)}
                      className="text-left text-[11px] text-[#047C94] dark:text-[#68ACBF] hover:underline cursor-pointer"
                    >
                      Preencher dígito de teste ({current.driverCpfLast4})
                    </button>
                  ) : null}

                  {!showContestForm ? (
                    <div className="flex flex-col gap-2.5 pt-1">
                      <Button
                        variant="primary"
                        size="lg"
                        fullWidth
                        onClick={handleAssumeClick}
                      >
                        Assumir Indicação
                      </Button>
                      <Button
                        variant="outline"
                        size="lg"
                        fullWidth
                        onClick={() => setShowContestForm(true)}
                      >
                        Contestar com Motivo
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleContestSubmit} className="flex flex-col gap-3 pt-1">
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="contest-reason"
                          className="text-xs font-medium text-[var(--text-secondary)]"
                        >
                          Motivo da contestação
                        </label>
                        <select
                          id="contest-reason"
                          value={selectedReason}
                          onChange={(e) => setSelectedReason(e.target.value)}
                          className="w-full h-11 px-3 rounded-lg text-xs bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] focus:outline-none focus:border-[#047C94]"
                        >
                          {CONTEST_REASONS.map((reason) => (
                            <option key={reason} value={reason}>
                              {reason}
                            </option>
                          ))}
                        </select>
                      </div>

                      <textarea
                        rows={2}
                        value={contestNote}
                        onChange={(e) => setContestNote(e.target.value)}
                        placeholder="Observação opcional (ex.: nome do condutor reserva ou OS da oficina)"
                        className="w-full p-3 rounded-lg text-xs bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-subtle)] focus:outline-none focus:border-[#047C94] resize-none"
                      />

                      <div className="grid grid-cols-2 gap-2.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="md"
                          onClick={() => setShowContestForm(false)}
                        >
                          Cancelar
                        </Button>
                        <Button type="submit" variant="secondary" size="md">
                          Enviar Contestação
                        </Button>
                      </div>
                    </form>
                  )}

                  {/* Aviso de registro auditável (hora do servidor + hash SHA-256) */}
                  <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-start gap-2 text-[11px] text-[var(--text-muted)]">
                    <ShieldCheck
                      className="w-3.5 h-3.5 text-[#047C94] dark:text-[#68ACBF] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="leading-snug">
                      <p className="font-medium text-[var(--text-secondary)]">
                        Registro auditável · hora do servidor + hash SHA-256
                      </p>
                      <p className="font-data text-[10px] text-[var(--text-muted)] mt-0.5 break-all">
                        UTC-3 · sha256:9f4a{current.driverCpfLast4}c81e…{current.plate.toLowerCase()}2b
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Cartão Rápido CRLV-e Digital do Veículo */}
              <div className="rounded-2xl bg-softham-hero crlv-glass-card text-[#FDFEFF] p-4 border border-[#68ACBF]/35 shadow-[0_16px_38px_-16px_rgba(4,124,148,0.68)] flex flex-col gap-3.5">
                <div className="absolute inset-0 softham-dot-matrix opacity-55 pointer-events-none" />
                <PetrolAtmosphere
                  variant="card"
                  className="absolute inset-0 opacity-85"
                />

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#9CB9C1]">
                      Documento Digital do Veículo
                    </p>
                    <h3 className="text-sm font-bold text-[#FDFEFF] mt-0.5">
                      CRLV-e {current.crlv.exerciseYear} · {current.crlv.uf}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#10B981]">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Regular
                    </span>
                    <ReticleMark className="w-3 h-3" />
                  </div>
                </div>

                <div className="relative z-10 grid grid-cols-2 gap-2 text-xs pt-2 border-t border-[#FDFEFF]/15">
                  <div>
                    <p className="text-[10px] text-[#9CB9C1]">Placa / RENAVAM</p>
                    <p className="font-data font-bold text-[#FDFEFF] mt-0.5">
                      {current.crlv.plate}
                    </p>
                    <p className="font-data text-[11px] text-[#9CB9C1]">
                      {current.crlv.renavam}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-[#9CB9C1]">Validade</p>
                    <p className="font-data font-bold text-[#FDFEFF] mt-0.5">
                      {current.crlv.expiresAt}
                    </p>
                    <p className="font-data text-[11px] text-[#9CB9C1]">
                      {current.crlv.fuel}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowCrlvModal(true)}
                    className="h-11 px-3 rounded-xl bg-[#FDFEFF]/12 hover:bg-[#FDFEFF]/20 border border-[#FDFEFF]/20 text-xs font-bold text-[#FDFEFF] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Visualizar CRLV-e
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCrlv}
                    className="h-11 px-3 rounded-xl bg-[#047C94] hover:bg-[#058CA8] text-xs font-bold text-[#FDFEFF] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {downloadFeedback ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Baixado
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Baixar CRLV-e
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* In-Phone Digital CRLV-e Viewer Overlay */}
            <AnimatePresence>
              {showCrlvModal && (
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Visualização do CRLV-e Digital"
                  initial={{ y: '100%', opacity: 0.7 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: '100%', opacity: 0.7 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                  className="absolute inset-0 z-20 glass-chrome flex flex-col"
                >
                  <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#047C94] dark:text-[#68ACBF]" />
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        CRLV-e Digital · SENATRAN
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCrlvModal(false)}
                      aria-label="Fechar CRLV-e"
                      className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-4">
                    <div className="flex items-center justify-between">
                      <MercosulPlate plate={current.crlv.plate} size="lg" />
                      {/* Crisp SVG QR Code SENATRAN Validation */}
                      <div className="p-2 rounded-lg bg-[#FDFEFF] border border-[var(--border-subtle)]">
                        <svg
                          width="64"
                          height="64"
                          viewBox="0 0 21 21"
                          fill="#0C1114"
                          aria-label="QR Code de validação SENATRAN"
                        >
                          <path d="M0 0h7v7H0V0zm2 2v3h3V2H2zm12-2h7v7h-7V0zm2 2v3h3V2h-3zM0 14h7v7H0v-7zm2 2v3h3v-3H2zM9 0h2v2H9V0zm0 4h2v3H9V4zm2 3h2v2h-2V7zm-2 2h2v2H9V9zm4-2h2v2h-2V7zm2 2h2v2h-2V9zm2-2h2v2h-2V7zm0 4h2v2h-2v-2zm-4 0h2v2h-2v-2zm-4 2h2v2H9v-2zm2 2h2v2h-2v-2zm2-2h2v2h-2v-2zm4 0h2v2h-2v-2zm-2 4h2v2h-2v-2zm-4 0h2v2h-2v-2zm8 0h2v2h-2v-2zM0 9h2v2H0V9zm4 0h3v2H4V9zm2 2h2v2H6v-2z" />
                        </svg>
                      </div>
                    </div>

                    <dl className="divide-y divide-[var(--border-subtle)] text-xs">
                      {[
                        ['Proprietário', current.crlv.ownerName],
                        ['CNPJ', current.crlv.ownerCnpj],
                        ['Marca / Modelo', current.crlv.model],
                        ['RENAVAM', current.crlv.renavam],
                        ['Chassi', current.crlv.chassi],
                        ['Exercício / UF', `${current.crlv.exerciseYear} · ${current.crlv.uf}`],
                        ['Categoria', current.crlv.category],
                        ['Cód. Segurança CLA', current.crlv.securityCode],
                        ['Válido até', current.crlv.expiresAt],
                      ].map(([label, val]) => (
                        <div key={label} className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-[var(--text-muted)]">{label}</dt>
                          <dd className="font-data font-medium text-[var(--text-primary)] text-right">
                            {val}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="p-4 border-t border-[var(--border-subtle)] flex gap-2.5">
                    <Button
                      variant="outline"
                      size="md"
                      fullWidth
                      onClick={() => setShowCrlvModal(false)}
                    >
                      Fechar
                    </Button>
                    <Button
                      variant="primary"
                      size="md"
                      fullWidth
                      onClick={handleDownloadCrlv}
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      Baixar Documento
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        {/* Right: Interactive Context Panel to Test Any Infraction & Inspect Deep Link Sync */}
        <div className="lg:col-span-6 xl:col-span-7 flex flex-col gap-5">
          {/* WhatsApp Deep Link Inspector */}
          <section className="rounded-xl glass-surface p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Link Direto do WhatsApp (Zero-Login)
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Token efêmero vinculado ao AIT e validado pelos últimos 4 dígitos do CPF do condutor.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleCopyLink}>
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copiar link
                  </>
                )}
              </Button>
            </div>
            <div className="px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface-elevated)] border border-[var(--border-subtle)] font-data text-xs text-[#047C94] dark:text-[#68ACBF] break-all">
              {deepLink}
            </div>
          </section>

          {/* Switch Active Infraction in the Mobile Preview */}
          <section className="rounded-xl glass-surface overflow-hidden">
            <div className="p-5 border-b border-[var(--border-subtle)]">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Selecionar Auto da Fila de Urgência para Simulação
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Qualquer confirmação ou contestação feita neste simulador atualiza a Torre de Controle 360° na próxima atualização da tela.
              </p>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {infractions.map((item) => {
                const active = item.id === current.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectInfraction(item.id)}
                    className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#047C94]/12'
                        : 'hover:bg-[var(--bg-surface-hover)]/65'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <MercosulPlate plate={item.plate} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {item.driverName}
                        </p>
                        <p className="font-data text-[11px] text-[var(--text-muted)]">
                          {item.aitNumber} · CPF final {item.driverCpfLast4}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-data text-xs font-bold text-[var(--text-primary)]">
                        {formatBRL(item.nicRiskValue)}
                      </p>
                      <p
                        className={`text-[11px] font-medium ${
                          item.status === 'driver_confirmed'
                            ? 'text-[var(--status-regular)]'
                            : item.status === 'contested'
                            ? 'text-[var(--status-warning)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {item.status === 'driver_confirmed'
                          ? 'Confirmado'
                          : item.status === 'contested'
                          ? 'Contestado'
                          : item.status === 'link_sent'
                          ? 'Link Enviado'
                          : 'Pendente'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
