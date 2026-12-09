import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileBadge2,
  MapPin,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import {
  InfractionItem,
  formatBRL,
  formatCountdown,
} from '../../data/fleetData';
import { Button, MercosulPlate } from '../ui/Primitives';

interface TacticalDossierPanelProps {
  item: InfractionItem | null;
  elapsedSeconds: number;
  onSendWhatsAppLink: (item: InfractionItem) => void;
  onOpenDriverFlow: (infractionId: string) => void;
}

export function TacticalDossierPanel({
  item,
  elapsedSeconds,
  onSendWhatsAppLink,
  onOpenDriverFlow,
}: TacticalDossierPanelProps) {
  if (!item) {
    return (
      <div className="h-full min-h-[380px] p-8 flex flex-col items-center justify-center text-center gap-2 text-[var(--text-muted)]">
        <ShieldCheck className="w-8 h-8 opacity-60" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Selecione um auto na fila 72h
        </p>
        <p className="text-xs max-w-xs">
          Clique em qualquer autuação à esquerda para inspecionar o impacto financeiro NIC e disparar o Fluxo Zero-App.
        </p>
      </div>
    );
  }

  const remaining = Math.max(0, item.initialSecondsRemaining - elapsedSeconds);
  const isConfirmed = item.status === 'driver_confirmed';
  const isContested = item.status === 'contested';
  const isLinkSent = item.status === 'link_sent';
  const isCriticalClock = !isConfirmed && remaining <= 12 * 3600;

  // Financial simulation: No Action (Original + NIC) vs SNE 40% + Indication
  const worstCaseTotal = item.originalValue + item.nicRiskValue;
  const bestCaseTotal = item.sne40Value;
  const immediateSavingsAtStake = worstCaseTotal - bestCaseTotal;

  // 4-step NIC & Zero-App lifecycle status
  const steps = [
    { label: 'SERPRO e-Frotas', done: true, active: false },
    { label: 'Auto-sugestão', done: true, active: false },
    {
      label: 'Link WhatsApp',
      done: isLinkSent || isConfirmed || isContested,
      active: item.status === 'pending_driver',
    },
    {
      label: isContested ? 'Contestação' : 'Protocolo NIC',
      done: isConfirmed,
      active: isLinkSent || isContested,
    },
  ];

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={item.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="p-5 flex flex-col gap-4 h-full justify-between"
      >
        <div className="flex flex-col gap-4">
          {/* Header: Plate + AIT + Live Countdown */}
          <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[var(--border-subtle)]">
            <div className="flex items-start gap-3 min-w-0">
              <MercosulPlate plate={item.plate} size="md" />
              <div className="min-w-0">
                <p className="font-data text-xs font-bold text-[#047C94] dark:text-[#68ACBF]">
                  {item.aitNumber}
                </p>
                <h3 className="mt-0.5 text-sm font-bold text-[var(--text-primary)] truncate">
                  {item.vehicleModel}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {item.fleetCode} · {item.filial}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <p className="text-[11px] text-[var(--text-muted)]">
                {isConfirmed ? 'Protocolo SERPRO' : 'Prazo NIC'}
              </p>
              {isConfirmed ? (
                <p className="mt-0.5 font-data text-xs font-bold text-[var(--status-regular)]">
                  {item.protocolNumber}
                </p>
              ) : (
                <p
                  className={`mt-0.5 font-data text-sm font-bold inline-flex items-center gap-1.5 ${
                    isCriticalClock
                      ? 'text-[var(--status-critical)]'
                      : 'text-[var(--status-warning)]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {formatCountdown(remaining)}
                </p>
              )}
            </div>
          </div>

          {/* 4-Step Operational Pipeline */}
          <div className="grid grid-cols-4 gap-2">
            {steps.map((step, idx) => (
              <div key={step.label} className="flex flex-col gap-1.5">
                <div
                  className={`h-1 rounded-full transition-colors ${
                    step.done
                      ? 'bg-[var(--status-regular)]'
                      : step.active
                      ? 'bg-[#047C94]'
                      : 'bg-[var(--border-subtle)]'
                  }`}
                />
                <span
                  className={`font-data text-[10px] leading-tight truncate ${
                    step.done
                      ? 'text-[var(--status-regular)] font-bold'
                      : step.active
                      ? 'text-[#047C94] dark:text-[#68ACBF] font-bold'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {idx + 1}. {step.label}
                </span>
              </div>
            ))}
          </div>

          {/* Real-Time Financial Decision Simulator (Sem Ação vs Com SNE 40% + Indicação) */}
          <div className="rounded-xl bg-[var(--bg-surface-elevated)]/80 border border-[var(--border-subtle)] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Impacto Financeiro em Jogo
              </span>
              <span className="font-data text-xs font-bold text-[var(--status-regular)]">
                {isConfirmed ? 'Economia Travada: ' : 'Proteger Agora: '}
                {formatBRL(immediateSavingsAtStake)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-[var(--bg-surface)]/75 border border-[var(--border-subtle)] px-3 py-2.5">
                <p className="text-[11px] text-[var(--text-muted)]">
                  Sem indicação (Base + NIC {item.nicMultiplier}x)
                </p>
                <p
                  className={`mt-1 font-data text-base font-bold ${
                    isConfirmed
                      ? 'line-through text-[var(--text-muted)]'
                      : 'text-[var(--status-critical)]'
                  }`}
                >
                  {formatBRL(worstCaseTotal)}
                </p>
              </div>

              <div className="rounded-lg bg-[var(--bg-surface)]/75 border border-[var(--status-regular-border)] px-3 py-2.5">
                <p className="text-[11px] text-[var(--text-muted)]">
                  Com Indicação + SNE 40%
                </p>
                <p className="mt-1 font-data text-base font-bold text-[var(--status-regular)]">
                  {formatBRL(bestCaseTotal)}
                </p>
              </div>
            </div>
          </div>

          {/* Infraction + Driver + CRLV Structured Details */}
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-muted)]">
                <span className="font-data font-bold text-[var(--text-primary)]">
                  {item.ctbArticle}
                </span>
                <span aria-hidden="true">·</span>
                <span>{item.severity} ({item.points} pts)</span>
                <span aria-hidden="true">·</span>
                <span>{item.organ}</span>
              </div>
              <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">
                {item.description}
              </p>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#68ACBF] shrink-0" aria-hidden="true" />
                <span>
                  {item.location} · {item.dateTime}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="flex items-start gap-2.5">
                <UserRound
                  className="w-4 h-4 text-[#68ACBF] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Condutor Sugerido · {item.suggestionSource}
                  </p>
                  <p className="font-bold text-[var(--text-primary)] truncate">
                    {item.driverName}
                  </p>
                  <p className="font-data text-[11px] text-[var(--text-secondary)] mt-0.5">
                    CPF {item.driverCpfMasked} · {item.driverPhone}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <FileBadge2
                  className="w-4 h-4 text-[#68ACBF] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    CRLV-e Digital · Exercício {item.crlv.exerciseYear}
                  </p>
                  <p className="font-data font-bold text-[var(--text-primary)]">
                    RENAVAM {item.crlv.renavam}
                  </p>
                  <p
                    className={`text-[11px] font-medium mt-0.5 ${
                      item.crlv.status === 'regular'
                        ? 'text-[var(--status-regular)]'
                        : 'text-[var(--status-warning)]'
                    }`}
                  >
                    {item.crlv.status === 'regular' ? 'Regular' : 'Vencendo'} · até {item.crlv.expiresAt}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {isContested && item.contestReason && (
            <div className="rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] px-3 py-2.5 flex items-start gap-2 text-xs text-[var(--status-warning)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">Contestação registrada pelo motorista</p>
                <p className="text-[var(--text-primary)] mt-0.5">{item.contestReason}</p>
              </div>
            </div>
          )}

          {isConfirmed && (
            <div className="rounded-lg bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] px-3 py-2.5 flex items-start gap-2 text-xs text-[var(--status-regular)]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">Indicação protocolada com prova digital NTP.br</p>
                <p className="font-data text-[11px] text-[var(--text-secondary)] mt-0.5">
                  {item.confirmedAt} · Multa NIC bloqueada definitivamente.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Direct Tactical Actions */}
        <div className="pt-3.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            {isConfirmed ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-regular)]" />
                <span>Pronto para quitação SNE 40%</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                <span>
                  {item.linkSentAt
                    ? `Último envio às ${item.linkSentAt}`
                    : 'Aguardando 1º disparo Zero-App'}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenDriverFlow(item.id)}
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Abrir Zero-App
            </Button>
            {!isConfirmed && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onSendWhatsAppLink(item)}
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                {isLinkSent ? 'Reenviar WhatsApp' : 'Enviar Link ao Motorista'}
              </Button>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
