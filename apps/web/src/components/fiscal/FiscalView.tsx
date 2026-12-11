import React, { useRef, useState } from 'react';
import { FiscalDocumentsTab } from './FiscalDocumentsTab';
import { FiscalReconciliationTab } from './FiscalReconciliationTab';
import { FiscalRulesTab } from './FiscalRulesTab';
import { canWriteFiscal, isFiscalAdmin } from './fiscalFormat';

type FiscalTabId = 'documents' | 'rules' | 'reconciliation';

const TABS: Array<{ id: FiscalTabId; label: string }> = [
  { id: 'documents', label: 'Documentos' },
  { id: 'rules', label: 'Regras fiscais' },
  { id: 'reconciliation', label: 'Conciliação' },
];

interface FiscalViewProps {
  authToken: string;
  userRole?: string;
  companyName?: string;
}

/** Modulo fiscal para todos os nichos: documentos (55, 57, 58), matriz do contador e conciliacao. */
export function FiscalView({ authToken, userRole, companyName }: FiscalViewProps) {
  const [tab, setTab] = useState<FiscalTabId>('documents');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const canWrite = canWriteFiscal(userRole);
  const isAdmin = isFiscalAdmin(userRole);

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = (index + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length;
    setTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="space-y-4 min-w-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)]">Fiscal</h1>
          <span
            className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-0.5 font-data text-[10px] font-bold text-[var(--text-muted)]"
            title="A emissão de notas pelo sistema ainda não está disponível."
          >
            Emissão própria: em breve
          </span>
        </div>
        {companyName && <p className="mt-1 font-data text-xs text-[var(--text-muted)] break-words">{companyName}</p>}
      </div>

      <div role="tablist" aria-label="Seções do módulo fiscal" className="flex flex-wrap gap-1 border-b border-[var(--border-subtle)]">
        {TABS.map((t, i) => {
          const selected = tab === t.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`fiscal-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`fiscal-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`px-4 py-2 text-xs font-bold border-b-2 -mb-px cursor-pointer focus-visible:outline-2 focus-visible:outline-[#68ACBF] ${
                selected
                  ? 'border-[#047C94] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`fiscal-panel-${tab}`} aria-labelledby={`fiscal-tab-${tab}`}>
        {tab === 'documents' && <FiscalDocumentsTab authToken={authToken} canWrite={canWrite} isAdmin={isAdmin} />}
        {tab === 'rules' && <FiscalRulesTab authToken={authToken} canWrite={canWrite} isAdmin={isAdmin} />}
        {tab === 'reconciliation' && <FiscalReconciliationTab authToken={authToken} />}
      </div>
    </div>
  );
}
