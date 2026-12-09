import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Search,
  ShieldCheck,
} from 'lucide-react';

export interface SidebarItemDef {
  id: string;
  label: string;
  caption: string;
  counter?: string;
}

export interface SidebarCategoryDef {
  label: string;
  tone: 'cyan' | 'amber' | 'emerald';
  icon: React.ComponentType<{ className?: string }>;
  items: SidebarItemDef[];
}

interface RepOneSidebarProps {
  activeView: string;
  onSelectView: (viewId: string) => void;
  onOpenIris: () => void;
  onLogout: () => void;
  companyName: string;
  userName: string;
  userRole: string;
  categories: SidebarCategoryDef[];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const RAIL_W = 64;
const FULL_W = 260;
const CHAVE_AUTO_OCULTAR = 'frotas360.sidebar.auto-ocultar';

const PAPEL: Record<string, string> = {
  ADMIN: 'Administrador',
  FLEET_MANAGER: 'Gestor de Frota',
  OPERATOR: 'Operador',
  admin: 'Administrador',
  manager: 'Gerência',
  user: 'Operador',
};

const TONE_CHIP: Record<SidebarCategoryDef['tone'], string> = {
  cyan: 'text-[#68ACBF]',
  amber: 'text-[#F59E0B]',
  emerald: 'text-[#10B981]',
};

function lerAutoOcultar(): boolean {
  try {
    return localStorage.getItem(CHAVE_AUTO_OCULTAR) !== 'false';
  } catch {
    return true;
  }
}

export function RepOneSidebar({
  activeView,
  onSelectView,
  onOpenIris,
  onLogout,
  companyName,
  userName,
  userRole,
  categories,
}: RepOneSidebarProps) {
  const [autoOcultar, setAutoOcultar] = useState(lerAutoOcultar);
  const [hover, setHover] = useState(false);
  const [secao, setSecao] = useState<string | null>(() => {
    const found = categories.find((c) => c.items.some((i) => i.id === activeView));
    return found?.label ?? categories[0]?.label ?? null;
  });
  const [q, setQ] = useState('');

  const expandida = !autoOcultar || hover;
  const largura = expandida ? FULL_W : RAIL_W;
  const reservado = autoOcultar ? RAIL_W : FULL_W;

  useEffect(() => {
    document.documentElement.style.setProperty('--sb-w', `${reservado}px`);
    return () => {
      document.documentElement.style.removeProperty('--sb-w');
    };
  }, [reservado]);

  const alternarAutoOcultar = (v: boolean) => {
    setAutoOcultar(v);
    setHover(false);
    setSecao(null);
    try {
      localStorage.setItem(CHAVE_AUTO_OCULTAR, String(v));
    } catch {
      // ignore
    }
  };

  const categoriasFiltradas = useMemo(() => {
    const termos = norm(q.trim()).split(/\s+/).filter(Boolean);
    return categories
      .map((cat) => ({
        cat,
        itens: cat.items.filter((item) => {
          if (!termos.length) return true;
          const palheiro = norm(`${item.label} ${item.caption} ${cat.label}`);
          return termos.every((t) => palheiro.includes(t));
        }),
      }))
      .filter((c) => c.itens.length > 0);
  }, [q, categories]);

  const buscando = q.trim().length > 0;
  const partesNome = userName.trim().split(/\s+/).filter(Boolean);
  const iniciais =
    [partesNome[0]?.[0], partesNome[partesNome.length > 1 ? partesNome.length - 1 : 0]?.[0]]
      .filter(Boolean)
      .join('')
      .toUpperCase() || '?';

  return (
    <aside
      aria-label="Menu lateral"
      onMouseEnter={() => autoOcultar && setHover(true)}
      onMouseLeave={() => {
        if (!autoOcultar) return;
        setHover(false);
        setSecao(null);
      }}
      style={{ width: largura }}
      className="hidden lg:flex fixed bottom-9 left-0 top-14 z-[70] flex-col gap-2 overflow-hidden rounded-r-[22px] border border-l-0 border-[var(--border-subtle)] bg-[#0C1114]/95 backdrop-blur-xl p-2 text-[#FDFEFF] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)] transition-[width] duration-200 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
    >
      {/* Busca — no trilho vira só a lupa */}
      {expandida ? (
        <label className="mx-1 flex h-9 shrink-0 items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[#010101]/65 px-2.5 text-[#9CB9C1] focus-within:border-[#68ACBF]/60">
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar módulo…"
            aria-label="Buscar módulo"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-[#FDFEFF] outline-none placeholder:text-[#9CB9C1]/70"
          />
        </label>
      ) : (
        <div
          className="flex h-9 shrink-0 items-center justify-center text-[#9CB9C1]"
          aria-hidden="true"
        >
          <Search className="h-4 w-4" />
        </div>
      )}

      {/* Navegação em Acordeão (padrão RepOne v2) */}
      <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden">
        {categoriasFiltradas.length === 0 && expandida && (
          <p className="px-2 py-4 text-[12px] text-[#9CB9C1]">
            Nada encontrado para “{q}”.
          </p>
        )}

        {categoriasFiltradas.map(({ cat, itens }) => {
          const Icone = cat.icon;
          const aberta = expandida && (buscando || secao === cat.label);
          const temAtivo = itens.some((i) => i.id === activeView);

          return (
            <div key={cat.label}>
              <button
                type="button"
                aria-expanded={aberta}
                title={expandida ? undefined : cat.label}
                onClick={() => setSecao(secao === cat.label ? null : cat.label)}
                className={`flex h-11 w-full cursor-pointer items-center gap-3 rounded-md text-left text-[13.5px] text-[#FDFEFF] transition hover:bg-white/[0.06] ${
                  expandida ? 'px-3' : 'justify-center px-0'
                } ${aberta || temAtivo ? 'bg-white/[0.08]' : ''}`}
              >
                <Icone className={`h-[18px] w-[18px] shrink-0 ${TONE_CHIP[cat.tone]}`} />
                {expandida && (
                  <>
                    <span className="flex-1 truncate font-medium">{cat.label}</span>
                    <span className="font-data text-[11px] tabular-nums text-[#9CB9C1]">
                      {itens.length}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#9CB9C1] transition-transform duration-300 ${
                        aberta ? 'rotate-180' : ''
                      }`}
                    />
                  </>
                )}
              </button>

              {/* 0fr → 1fr: altura dinâmica sem número fixo */}
              <div
                className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${
                  aberta ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <ul className="min-h-0 overflow-hidden">
                  {itens.map((item) => {
                    const isActive = item.id === activeView;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => onSelectView(item.id)}
                          title={item.caption}
                          className={`relative flex h-9 w-full cursor-pointer items-center gap-2 rounded-md pl-[44px] pr-3 text-left text-[12.5px] transition before:absolute before:left-5 before:top-1/2 before:h-[5px] before:w-[5px] before:-translate-y-1/2 before:rounded-full ${
                            isActive
                              ? 'bg-[#033744]/95 text-[#FDFEFF] font-semibold before:bg-[#68ACBF]'
                              : 'text-[#FDFEFF]/80 before:bg-[#68ACBF]/35 hover:bg-white/[0.06] hover:text-[#FDFEFF] hover:before:bg-[#68ACBF]'
                          }`}
                        >
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.counter && (
                            <span className="font-data text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#047C94] text-[#FDFEFF]">
                              {item.counter}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Card da IRIS (padrão RepOne v2) */}
      <button
        type="button"
        onClick={onOpenIris}
        title="Abrir a IRIS (Ctrl+K)"
        className={`relative flex shrink-0 cursor-pointer overflow-hidden rounded-[10px] border border-[#68ACBF]/30 bg-[#047C94]/12 text-left transition hover:border-[#68ACBF]/60 hover:bg-[#047C94]/22 ${
          expandida
            ? 'mx-1 flex-col gap-1 px-2.5 py-1.5'
            : 'mx-auto h-[46px] w-[46px] items-center justify-center'
        }`}
      >
        <span className="flex items-center gap-2">
          <img
            src="/iris-avatar.png"
            alt="IRIS"
            className={`shrink-0 rounded-full border-[1.5px] border-[#68ACBF]/75 object-cover object-top ${
              expandida ? 'h-9 w-9' : 'h-8 w-8'
            }`}
          />
          {expandida && (
            <>
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#68ACBF]">
                IRIS · ativa
              </span>
              <kbd className="ml-auto rounded border border-[var(--border-subtle)] px-1.5 py-px font-data text-[10px] text-[#9CB9C1]">
                Ctrl K
              </kbd>
            </>
          )}
        </span>
        {expandida && (
          <span className="truncate text-[11px] text-[#9CB9C1]">
            Pergunte sobre a sua frota
          </span>
        )}
      </button>

      {/* Rodapé: Auto-ocultar, Empresa, Usuário e Sair (padrão RepOne v2) */}
      <footer className="shrink-0 border-t border-[var(--border-subtle)] pt-1.5">
        {expandida && (
          <label className="flex cursor-pointer items-center gap-2 px-2 pb-1.5">
            <input
              type="checkbox"
              checked={autoOcultar}
              onChange={(e) => alternarAutoOcultar(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-[#047C94]"
            />
            <span className="select-none text-[11.5px] font-medium text-[#9CB9C1]">
              Auto-ocultar menu lateral
            </span>
          </label>
        )}

        {expandida && companyName && (
          <div className="px-2 pb-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#9CB9C1]">
              Empresa
            </div>
            <div className="truncate text-[12px] font-semibold text-[#FDFEFF]" title={companyName}>
              {companyName}
            </div>
          </div>
        )}

        <div
          className={`flex items-center gap-2.5 ${
            expandida ? 'px-2 pb-1' : 'justify-center pb-1'
          }`}
        >
          <div
            title={expandida ? undefined : `${userName} · ${PAPEL[userRole] ?? userRole}`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#68ACBF]/30 bg-[#033744]/80 text-[12px] font-semibold text-[#FDFEFF]"
          >
            {iniciais}
          </div>
          {expandida && (
            <>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-semibold text-[#FDFEFF]">{userName}</div>
                <div className="text-[11px] text-[#9CB9C1]">{PAPEL[userRole] ?? userRole}</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sair"
                aria-label="Sair"
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-[var(--border-subtle)] text-[#9CB9C1] transition hover:bg-white/[0.08] hover:text-[#FDFEFF]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </footer>
    </aside>
  );
}

export const SIDEBAR_CATEGORY_ICONS = {
  executive: LayoutDashboard,
  cadastros: FolderKanban,
  sistema: ShieldCheck,
};
