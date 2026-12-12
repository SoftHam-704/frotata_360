import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import {
  fetchRenaveDealerPanelSettingsApi,
  saveRenaveDealerPanelSettingsApi,
  type PanelMilestone,
  type RenaveDealerPanelApi,
} from '../../lib/apiClient';

interface GarageSettingsPanelProps {
  authToken: string;
  /** Valores atuais vindos do painel; a leitura da API os refina ao abrir. */
  parametros: RenaveDealerPanelApi['parametros'] | null;
  isAdmin: boolean;
  onSaved: () => void;
  onClose: () => void;
}

const FIELD_CLASS =
  'mt-1 w-full min-h-[40px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand-cyan-teal)] focus:outline-none';

/**
 * Parâmetros do painel (modal). Definidos pela loja: o sistema não traz faixa, marco
 * nem limite padrão. Só administrador salva (PUT /panel-settings); os demais apenas leem.
 */
export function GarageSettingsPanel({
  authToken,
  parametros,
  isAdmin,
  onSaved,
  onClose,
}: GarageSettingsPanelProps) {
  const [milestone, setMilestone] = useState<PanelMilestone | ''>(
    parametros?.marcoEntrada ?? ''
  );
  const [limits, setLimits] = useState(
    (parametros?.limitesAgingDias ?? []).join(', ')
  );
  const [idleDays, setIdleDays] = useState(
    parametros?.capitalParadoLimitDays != null
      ? String(parametros.capitalParadoLimitDays)
      : ''
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    fetchRenaveDealerPanelSettingsApi(authToken)
      .then((s) => {
        if (!alive) return;
        if (s.stockEntryMilestone) setMilestone(s.stockEntryMilestone);
        if (s.agingBandLimitsDays) setLimits(s.agingBandLimitsDays.join(', '));
        if (s.capitalParadoLimitDays != null) setIdleDays(String(s.capitalParadoLimitDays));
      })
      .catch(() => {
        /* a leitura so preenche o formulario; o painel ja traz os valores atuais */
      });
    return () => {
      alive = false;
    };
  }, [authToken]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const submit = async () => {
    setErr('');
    const parts = limits
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nums = parts.map(Number);
    if (!milestone) return setErr('Escolha o marco de entrada.');
    if (nums.length < 1 || nums.length > 12) return setErr('Informe de 1 a 12 limites de dias.');
    if (nums.some((n) => !Number.isInteger(n) || n <= 0)) return setErr('Os limites devem ser números inteiros positivos.');
    if (nums.some((n, i) => i > 0 && n <= nums[i - 1])) return setErr('Os limites devem ser crescentes (cada um maior que o anterior).');
    const idle = idleDays.trim() === '' ? null : Number(idleDays);
    if (idle !== null && (!Number.isInteger(idle) || idle < 1 || idle > 3650)) return setErr('O limite de capital parado deve ser um número inteiro de dias entre 1 e 3650.');
    setSaving(true);
    try {
      await saveRenaveDealerPanelSettingsApi(authToken, {
        stockEntryMilestone: milestone,
        agingBandLimitsDays: nums,
        capitalParadoLimitDays: idle,
      });
      onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Não foi possível salvar os parâmetros.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[var(--brand-obsidian-frame)]/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="garage-settings-title"
        className="w-full max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 shadow-2xl min-w-0"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <SlidersHorizontal
              className="w-4 h-4 mt-0.5 text-[var(--brand-cyan-teal)] dark:text-[var(--brand-luminous-cyan)] shrink-0"
              aria-hidden="true"
            />
            <div>
              <h2 id="garage-settings-title" className="text-sm font-bold text-[var(--text-primary)]">
                Parâmetros do painel
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Definidos pela loja. O sistema não traz faixa nem marco padrão.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar parâmetros"
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!isAdmin ? (
          <div className="mt-4 text-xs text-[var(--text-secondary)] space-y-1">
            <p>
              Marco de entrada:{' '}
              {milestone === 'ENTRADA_ESTOQUE'
                ? 'entrada no estoque'
                : milestone === 'PRONTO_PARA_VENDA'
                  ? 'pronto para venda'
                  : 'não definido'}
              .
            </p>
            <p>Faixas de idade (dias): {limits || 'não definidas'}.</p>
            <p>Limite de capital parado (dias): {idleDays || 'não definido'}.</p>
            <p className="pt-2 text-[var(--text-muted)]">
              Somente um administrador altera os parâmetros. Peça a um administrador.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-3 min-h-[40px] px-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-xs font-bold text-[var(--text-primary)] cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block text-xs text-[var(--text-secondary)] md:col-span-2">
                Marco da entrada no estoque
                <select
                  value={milestone}
                  onChange={(e) => setMilestone(e.target.value as PanelMilestone | '')}
                  className={FIELD_CLASS}
                >
                  <option value="">Escolha…</option>
                  <option value="ENTRADA_ESTOQUE">Data de entrada no estoque</option>
                  <option value="PRONTO_PARA_VENDA">Data em que ficou pronto para venda</option>
                </select>
              </label>
              <label className="block text-xs text-[var(--text-secondary)]">
                Faixas de idade (limites em dias, separados por vírgula)
                <input
                  type="text"
                  inputMode="numeric"
                  value={limits}
                  onChange={(e) => setLimits(e.target.value)}
                  placeholder="limites crescentes"
                  className={FIELD_CLASS}
                />
              </label>
              <label className="block text-xs text-[var(--text-secondary)]">
                Limite de capital parado (dias no pátio)
                <input
                  type="text"
                  inputMode="numeric"
                  value={idleDays}
                  onChange={(e) => setIdleDays(e.target.value)}
                  placeholder="Sem valor padrão: você define"
                  className={FIELD_CLASS}
                />
                <span className="mt-1 block text-[11px] text-[var(--text-muted)]">
                  Sem valor padrão: você define
                </span>
              </label>
            </div>
            {err && (
              <p role="alert" className="mt-3 text-xs text-[var(--status-critical)]">
                {err}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void submit()}
                className="min-h-[40px] px-4 rounded-lg bg-[var(--brand-cyan-teal)] hover:bg-[var(--brand-deep-petrol)] disabled:opacity-50 text-[var(--brand-pure-white)] text-xs font-bold cursor-pointer"
              >
                {saving ? 'Salvando…' : 'Salvar parâmetros'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-xs font-bold text-[var(--text-primary)] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </>
        )}
      </section>
    </div>,
    document.body,
  );
}
