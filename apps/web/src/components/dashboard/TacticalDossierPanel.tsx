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
import { InfractionItem } from '../../data/fleetData';
import { Button, MercosulPlate } from '../ui/Primitives';
import {
  DEADLINE_STATE_LABEL,
  NIC_RULE_TEXT,
  NIC_TOTAL_EXPOSURE_TEXT,
  BAND_CRITICAL_SECONDS,
  dispatchBlockReason,
  formatClock,
  formatInstantSP,
  formatReais,
  isSemDado,
  liveDeadline,
  nicStatusOf,
  sneStatusOf,
} from '../tower/towerModel';

interface TacticalDossierPanelProps {
  item: InfractionItem | null;
  elapsedSeconds: number;
  onSendWhatsAppLink: (item: InfractionItem) => void;
  onOpenDriverFlow: (infractionId: string) => void;
  sending?: boolean;
}

const SOURCE_LABEL: Record<string, string> = {
  NOTIFICACAO: 'da notificação',
  INFORMADO: 'informado pelo gestor',
  LEGADO_PADRAO: 'valor antigo, sem origem',
};

export function TacticalDossierPanel({
  item,
  elapsedSeconds,
  onSendWhatsAppLink,
  onOpenDriverFlow,
  sending = false,
}: TacticalDossierPanelProps) {
  if (!item) {
    return (
      <div className="h-full min-h-[380px] p-8 flex flex-col items-center justify-center text-center gap-2 text-[var(--text-muted)]">
        <ShieldCheck className="w-8 h-8 opacity-60" aria-hidden="true" />
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Selecione um auto na fila
        </p>
        <p className="text-xs max-w-xs">
          Clique em qualquer autuação à esquerda para inspecionar o impacto financeiro NIC e disparar o Fluxo Zero-App.
        </p>
      </div>
    );
  }

  const live = liveDeadline(item, elapsedSeconds);
  const isConfirmed = item.status === 'driver_confirmed';
  const isContested = item.status === 'contested';
  const isLinkSent = item.status === 'link_sent';
  const hasClock = live.remainingSeconds !== null;
  const isCriticalClock = !isConfirmed && hasClock && (live.remainingSeconds as number) <= BAND_CRITICAL_SECONDS;
  const blockReason = isConfirmed ? null : dispatchBlockReason(item, live);
  const deadlineAt = item.nominationDeadline?.at ?? null;
  const deadlineSource = item.nominationDeadline?.source ?? null;

  const nicStatus = nicStatusOf(item);
  const sneStatus = sneStatusOf(item);
  // Sem indicação: só soma NIC quando a multa admite indicação (cabimento confirmado).
  const worstCaseTotal =
    nicStatus === 'RISCO' ? item.originalValue + item.nicRiskValue : nicStatus === 'NAO_CABE' ? item.originalValue : null;
  const bestCaseTotal = sneStatus === 'ELEGIVEL' ? item.sne40Value : null;
  const immediateSavingsAtStake =
    worstCaseTotal !== null && bestCaseTotal !== null && nicStatus === 'RISCO' ? worstCaseTotal - bestCaseTotal : null;

  const steps = [
    { label: 'Autuação registrada', done: true, active: false },
    { label: 'Condutor identificado', done: !item.semCondutor, active: Boolean(item.semCondutor) },
    {
      label: 'Link WhatsApp',
      done: isLinkSent || isConfirmed || isContested,
      active: item.status === 'pending_driver' && !item.semCondutor,
    },
    {
      label: isContested ? 'Contestação' : 'Indicação',
      done: isConfirmed,
      active: isLinkSent || isContested,
    },
  ];

  const crlvExpires = item.crlv.expiresAt;
  const crlvLabel = isSemDado(crlvExpires)
    ? 'Validade sem dado'
    : crlvExpires === 'A confirmar'
    ? 'Validade a confirmar'
    : item.crlv.status === 'regular'
    ? `Regular · até ${crlvExpires}`
    : item.crlv.status === 'critical'
    ? `Vencido · ${crlvExpires}`
    : `Vencendo · até ${crlvExpires}`;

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
          {/* Header: Plate + AIT + prazo de indicação */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-[var(--border-subtle)]">
            <div className="flex items-start gap-3 min-w-0">
              <MercosulPlate plate={item.plate} size="md" />
              <div className="min-w-0">
                <p className="font-data text-xs font-bold text-[#047C94] dark:text-[#68ACBF] break-all">
                  {item.aitNumber}
                </p>
                <h3 className="mt-0.5 text-sm font-bold text-[var(--text-primary)] truncate">
                  {item.vehicleModel}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {[item.fleetCode, item.filial].filter((v) => !isSemDado(v)).join(' · ') || 'Unidade sem dado'}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0 max-w-full">
              <p className="text-[11px] text-[var(--text-muted)]">
                {isConfirmed ? 'Indicação' : 'Prazo para indicar o condutor'}
              </p>
              {isConfirmed ? (
                <p className="mt-0.5 font-data text-xs font-bold text-[var(--status-regular)]">
                  Registrada
                </p>
              ) : hasClock ? (
                <p
                  className={`mt-0.5 font-data text-sm font-bold inline-flex items-center gap-1.5 ${
                    isCriticalClock ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {formatClock(live.remainingSeconds as number)}
                </p>
              ) : (
                <p
                  className={`mt-0.5 font-data text-sm font-bold ${
                    live.state === 'VENCIDO' ? 'text-[var(--status-critical)]' : 'text-[var(--status-warning)]'
                  }`}
                >
                  {DEADLINE_STATE_LABEL[live.state]}
                </p>
              )}
              {!isConfirmed && deadlineAt && (
                <p className="mt-0.5 font-data text-[10px] text-[var(--text-muted)]">
                  {formatInstantSP(deadlineAt)}
                  {deadlineSource ? ` · ${SOURCE_LABEL[deadlineSource] ?? deadlineSource}` : ''}
                </p>
              )}
            </div>
          </div>

          {/* Pipeline operacional (4 etapas, todas reais) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {steps.map((step, idx) => (
              <div key={step.label} className="flex flex-col gap-1.5 min-w-0">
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

          {/* Impacto financeiro: só com cabimento / elegibilidade confirmados */}
          <div className="rounded-xl bg-[var(--bg-surface-elevated)]/80 border border-[var(--border-subtle)] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-data text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">
                Impacto Financeiro em Jogo
              </span>
              {immediateSavingsAtStake !== null && !isConfirmed && (
                <span className="font-data text-xs font-bold text-[var(--status-regular)]">
                  Proteger Agora: {formatReais(immediateSavingsAtStake)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg bg-[var(--bg-surface)]/75 border border-[var(--border-subtle)] px-3 py-2.5 min-w-0">
                <p className="text-[11px] text-[var(--text-muted)]">
                  {nicStatus === 'RISCO'
                    ? `Sem indicação: ${NIC_TOTAL_EXPOSURE_TEXT}`
                    : nicStatus === 'NAO_CABE'
                    ? 'Sem indicação: a multa não admite indicação'
                    : 'Sem indicação: cabimento da NIC sem dado'}
                </p>
                <p
                  className={`mt-1 font-data text-base font-bold ${
                    worstCaseTotal === null
                      ? 'text-[var(--text-muted)]'
                      : isConfirmed
                      ? 'line-through text-[var(--text-muted)]'
                      : 'text-[var(--status-critical)]'
                  }`}
                >
                  {formatReais(worstCaseTotal)}
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)] leading-snug">
                  {nicStatus === 'RISCO'
                    ? `Multa ${formatReais(item.originalValue)} + NIC ${formatReais(item.nicRiskValue)} (${NIC_RULE_TEXT})`
                    : nicStatus === 'NAO_CABE'
                    ? `Multa original ${formatReais(item.originalValue)}; sem risco de NIC`
                    : 'Informe no cadastro da multa se ela admite indicação do condutor'}
                </p>
              </div>

              <div className="rounded-lg bg-[var(--bg-surface)]/75 border border-[var(--status-regular-border)] px-3 py-2.5 min-w-0">
                <p className="text-[11px] text-[var(--text-muted)]">
                  {sneStatus === 'ELEGIVEL'
                    ? 'Com SNE (pagamento com desconto de 40%)'
                    : sneStatus === 'NAO_ELEGIVEL'
                    ? 'SNE: multa não elegível'
                    : 'SNE: elegibilidade sem dado'}
                </p>
                <p
                  className={`mt-1 font-data text-base font-bold ${
                    bestCaseTotal === null ? 'text-[var(--text-muted)]' : 'text-[var(--status-regular)]'
                  }`}
                >
                  {formatReais(bestCaseTotal)}
                </p>
              </div>
            </div>
          </div>

          {/* Infração + condutor + CRLV */}
          <div className="flex flex-col gap-3 text-xs">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-muted)]">
                <span className="font-data font-bold text-[var(--text-primary)]">{item.ctbArticle}</span>
                <span aria-hidden="true">·</span>
                <span>{item.organ}</span>
              </div>
              <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{item.description}</p>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)] flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#68ACBF] shrink-0 mt-px" aria-hidden="true" />
                <span>
                  {item.location} · {item.dateTime}
                </span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="flex items-start gap-2.5 min-w-0">
                <UserRound className="w-4 h-4 text-[#68ACBF] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Condutor{isSemDado(item.suggestionSource) ? '' : ` · ${item.suggestionSource}`}
                  </p>
                  <p
                    className={`font-bold truncate ${
                      item.semCondutor ? 'text-[var(--status-warning)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {item.driverName}
                  </p>
                  {item.semCondutor ? (
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Nenhum motorista atribuído a esta multa ou ao veículo.
                    </p>
                  ) : (
                    <p className="font-data text-[11px] text-[var(--text-secondary)] mt-0.5 break-words">
                      CPF {item.driverCpfMasked || '—'} · {item.driverPhone}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-2.5 min-w-0">
                <FileBadge2 className="w-4 h-4 text-[#68ACBF] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11px] text-[var(--text-muted)]">CRLV-e Digital</p>
                  <p className="font-data font-bold text-[var(--text-primary)] break-words">
                    RENAVAM {item.crlv.renavam}
                  </p>
                  <p
                    className={`text-[11px] font-medium mt-0.5 ${
                      item.crlv.status === 'regular' && !isSemDado(crlvExpires) && crlvExpires !== 'A confirmar'
                        ? 'text-[var(--status-regular)]'
                        : item.crlv.status === 'critical'
                        ? 'text-[var(--status-critical)]'
                        : 'text-[var(--status-warning)]'
                    }`}
                  >
                    {crlvLabel}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {isContested && item.contestReason && (
            <div className="rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] px-3 py-2.5 flex items-start gap-2 text-xs text-[var(--status-warning)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold">Contestação registrada pelo motorista</p>
                <p className="text-[var(--text-primary)] mt-0.5 break-words">{item.contestReason}</p>
              </div>
            </div>
          )}

          {isConfirmed && (
            <div className="rounded-lg bg-[var(--status-regular-bg)] border border-[var(--status-regular-border)] px-3 py-2.5 flex items-start gap-2 text-xs text-[var(--status-regular)]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-bold">Indicação do condutor registrada</p>
                {item.confirmedAt && (
                  <p className="font-data text-[11px] text-[var(--text-secondary)] mt-0.5">
                    {item.confirmedAt}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Ações diretas */}
        <div className="pt-3.5 border-t border-[var(--border-subtle)] flex flex-col gap-2.5">
          <div className="flex items-start gap-1.5 text-[11px] text-[var(--text-muted)]">
            {isConfirmed ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-regular)] shrink-0 mt-px" />
                <span>Indicação registrada para esta multa</span>
              </>
            ) : blockReason ? (
              <>
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0 mt-px" />
                <span>{blockReason}</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0 mt-px" />
                <span>
                  {item.linkSentAt ? `Último envio às ${item.linkSentAt}` : 'Aguardando 1º disparo Zero-App'}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {import.meta.env.DEV && (
              <Button variant="outline" size="sm" onClick={() => onOpenDriverFlow(item.id)}>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                Abrir Zero-App
              </Button>
            )}
            {!isConfirmed && (
              <Button
                variant="primary"
                size="sm"
                disabled={blockReason !== null || sending}
                title={blockReason ?? undefined}
                onClick={() => onSendWhatsAppLink(item)}
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                {sending ? 'Enviando...' : isLinkSent ? 'Reenviar WhatsApp' : 'Enviar Link ao Motorista'}
              </Button>
            )}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
