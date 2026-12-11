import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Send, X } from 'lucide-react';
import type { InfractionItem } from '../data/fleetData';
import { askIrisPhaseAApi } from '../lib/apiClient';

interface IrisAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  infractions: InfractionItem[];
  elapsedSeconds: number;
  onOpenDriverFlow: (infractionId: string) => void;
  authToken?: string | null;
}

interface ChatMessage {
  id: string;
  role: 'iris' | 'user';
  text: string;
  sources?: string[];
  actionId?: string;
  actionLabel?: string;
}

const QUICK_PROMPTS = [
  'Como funciona o desconto SNE de 40%?',
  'O que gera multa NIC e como funciona o Zero-App?',
  'Como funciona o bloqueio de e-CNPJ A1 vencido?',
  'O Frotas 360 emite NF-e ou MDF-e?',
];

function buildOfflinePhaseAFallback(question: string): Omit<ChatMessage, 'id' | 'role'> {
  const lower = question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(quantas|quantos|quanto economizei|meu risco|hoje|neste mes|este mes|vencem)\b/i.test(lower)) {
    return {
      text: 'Estou na Fase A (Conhecimento) e sem acesso ao banco de dados — nao vou inventar nenhum numero. Consulte os valores exatos na Torre de Controle 360°.',
      sources: ['PLY-006', 'CODEX-DA-IRIS'],
    };
  }
  if (/\b(nf-e|nfe|mdf-e|mdfe|ct-e|cte|sefaz)\b/i.test(lower)) {
    return {
      text: 'O Frotas 360 nao emite NF-e, CT-e ou MDF-e na Fase 1. A emissao fiscal da casa e realizada pelo MeuDFe.',
      sources: ['contexto.md §7'],
    };
  }
  return {
    text: 'API local indisponivel no momento. Na Fase A (Conhecimento), respondo regras de SNE 40%, NIC, Fluxo Zero-App, bloqueio e-CNPJ Art. 30 e fronteiras com MeuDFe/TyresControl via /api/v1/iris/ask.',
    sources: ['PLY-006'],
  };
}

export function IrisAssistantDrawer({
  open,
  onClose,
  infractions,
  onOpenDriverFlow,
  authToken,
}: IrisAssistantDrawerProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'iris',
      text: 'Olá. Sou a IRIS (Fase A — Conhecimento) do SoftHam Frotas 360. Posso tirar dúvidas sobre SNE 40%, multa NIC, Fluxo Zero-App, bloqueio e-CNPJ A1 (Art. 30) e fronteiras com MeuDFe e TyresControl. Para números vivos da frota, consulte a Torre de Controle 360°.',
      sources: ['PLY-006', 'contexto.md'],
    },
  ]);

  const submitQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const apiReply = await askIrisPhaseAApi(trimmed, authToken);
      const firstInfraction = infractions[0];
      setMessages((prev) => [
        ...prev,
        {
          id: `i-${Date.now() + 1}`,
          role: 'iris',
          text: apiReply.answer,
          sources: apiReply.sources,
          // D-49: o simulador do motorista so existe em desenvolvimento; em producao a IRIS nao oferece o atalho
          actionId:
            import.meta.env.DEV && apiReply.suggestedView === 'driver-zero-app' && firstInfraction
              ? firstInfraction.id
              : undefined,
          actionLabel:
            import.meta.env.DEV && apiReply.suggestedView === 'driver-zero-app' && firstInfraction
              ? `Abrir Zero-App de ${firstInfraction.plate}`
              : undefined,
        },
      ]);
    } catch {
      const fallback = buildOfflinePhaseAFallback(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `i-${Date.now() + 1}`,
          role: 'iris',
          ...fallback,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md bg-[#0C1114] border-l border-[#9CB9C1]/20 flex flex-col shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#9CB9C1]/15 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[#047C94]" />
                  <h2 className="text-sm font-bold text-[#FDFEFF]">IRIS · SoftHam Frotas 360</h2>
                </div>
                <p className="text-[11px] font-mono text-[#78959D] mt-0.5">
                  Fase A (Conhecimento · mode: disk · tools: 0)
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#78959D] hover:text-[#FDFEFF] hover:bg-white/5 transition-colors"
                aria-label="Fechar IRIS"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#9CB9C1]/10 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void submitQuestion(prompt)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-[#033744]/70 hover:bg-[#047C94] text-[#FDFEFF] border border-[#9CB9C1]/20 transition-colors text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[#047C94] text-[#FDFEFF]'
                        : 'bg-[#033744]/50 text-[#FDFEFF] border border-[#9CB9C1]/15'
                    }`}
                  >
                    {msg.text}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t border-[#9CB9C1]/15 text-[10px] font-mono text-[#9CB9C1]">
                        Fontes: {msg.sources.join(' · ')}
                      </div>
                    )}
                    {msg.actionId && msg.actionLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenDriverFlow(msg.actionId!);
                          onClose();
                        }}
                        className="mt-2.5 w-full py-1.5 px-3 rounded-lg bg-[#047C94] hover:bg-[#68ACBF] text-[#FDFEFF] font-medium text-[11px] transition-colors"
                      >
                        {msg.actionLabel}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="text-[11px] font-mono text-[#78959D]">Consultando Corpus...</div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitQuestion(input);
              }}
              className="p-4 border-t border-[#9CB9C1]/15 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Pergunte sobre SNE, NIC, CRLV-e, e-CNPJ..."
                className="flex-1 rounded-lg bg-[#010101] border border-[#9CB9C1]/20 px-3 py-2 text-xs text-[#FDFEFF] placeholder:text-[#78959D] focus:outline-none focus:border-[#047C94]"
              />
              <button
                type="submit"
                disabled={loading}
                className="p-2 rounded-lg bg-[#047C94] hover:bg-[#68ACBF] disabled:opacity-50 text-[#FDFEFF] transition-colors"
                aria-label="Enviar pergunta"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
