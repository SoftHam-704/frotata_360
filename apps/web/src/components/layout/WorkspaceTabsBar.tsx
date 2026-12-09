import React from 'react';
import { motion } from 'motion/react';
import { LayoutDashboard, X } from 'lucide-react';

export interface WorkspaceTabItem {
  id: string;
  label: string;
  closable: boolean;
  isHome?: boolean;
}

interface WorkspaceTabsBarProps {
  tabs: WorkspaceTabItem[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseOthers?: () => void;
}

export function WorkspaceTabsBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onCloseOthers,
}: WorkspaceTabsBarProps) {
  if (tabs.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="Formulários abertos"
      className="h-10 min-h-[40px] flex items-end px-4 pt-1 overflow-x-auto overflow-y-hidden select-none border-b-2 border-[#047C94]/50 bg-[#E6EFF2] dark:bg-[#070B0D] shrink-0 relative z-20"
      style={{ scrollbarWidth: 'none' }}
    >
      <div className="flex items-end min-w-0">
        {tabs.map((tab, idx) => {
          const isActive = activeTabId === tab.id;
          return (
            <motion.div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(tab.id)}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="relative group cursor-pointer h-9 flex items-center px-7 shrink-0 transition-all duration-150"
              style={{
                zIndex: isActive ? 40 : 20 - Math.min(idx, 18),
                marginLeft: idx === 0 ? 0 : '-12px',
                minWidth: 'max-content',
              }}
            >
              {/* Fundo trapezoidal estilo RepOne v1 na paleta SoftHam Frotas 360 */}
              <div
                className={`absolute inset-0 transition-all duration-200 ${
                  isActive
                    ? 'bg-[#033744] shadow-[0_-4px_14px_rgba(4,124,148,0.28)]'
                    : 'bg-[#F4F8FA] dark:bg-[#0E1519] group-hover:bg-[#E8F1F4] dark:group-hover:bg-[#132028]'
                }`}
                style={{
                  clipPath: 'polygon(12px 0%, 100% 0%, calc(100% - 12px) 100%, 0% 100%)',
                }}
              />

              {/* Borda sutil superior/lateral nas abas inativas */}
              {!isActive && (
                <div
                  className="pointer-events-none absolute inset-x-3 top-0 h-px bg-[#9CB9C1]/30 dark:bg-[#9CB9C1]/15"
                />
              )}

              {/* Conteúdo da aba */}
              <div className="relative z-10 flex items-center gap-2">
                {tab.isHome && (
                  <LayoutDashboard
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive ? 'text-[#2DD4BF]' : 'text-[#047C94] dark:text-[#68ACBF]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`font-data text-[10px] font-bold uppercase tracking-[0.06em] whitespace-nowrap ${
                    isActive ? 'text-[#FDFEFF]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {tab.label}
                </span>

                {tab.closable && (
                  <button
                    type="button"
                    aria-label={`Fechar aba ${tab.label}`}
                    title="Fechar aba"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    className={`w-4 h-4 rounded-full inline-flex items-center justify-center transition-colors ml-0.5 cursor-pointer ${
                      isActive
                        ? 'text-[#9CB9C1] hover:text-white hover:bg-white/20'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/10 dark:hover:bg-white/15'
                    }`}
                  >
                    <X className="w-2.5 h-2.5" strokeWidth={3} />
                  </button>
                )}
              </div>

              {/* Linha luminosa inferior na aba ativa */}
              {isActive && (
                <motion.div
                  layoutId="workspace-active-tab-bar"
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  className="absolute bottom-0 left-[14%] right-[14%] h-[3px] rounded-t-full bg-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.75)]"
                />
              )}
            </motion.div>
          );
        })}
      </div>

      {tabs.length > 2 && onCloseOthers && (
        <div className="ml-auto pl-4 pb-1.5 shrink-0">
          <button
            type="button"
            onClick={onCloseOthers}
            className="px-2 py-0.5 rounded-md font-data text-[10px] font-bold uppercase tracking-[0.05em] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] border border-transparent hover:border-[var(--border-subtle)] transition-colors cursor-pointer whitespace-nowrap"
          >
            Fechar abas
          </button>
        </div>
      )}
    </div>
  );
}
