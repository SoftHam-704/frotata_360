import { RefreshCw } from 'lucide-react';
import { useAppUpdate } from '../../lib/appUpdate';

/** Aviso fixo e discreto de nova versao. Nao recarrega sozinho: o usuario pode estar no meio de um formulario. */
export function AppUpdateBanner() {
  const { updateAvailable, update } = useAppUpdate();
  if (!updateAvailable) return null;
  return (
    <div
      role="status"
      className="fixed bottom-12 left-1/2 z-[80] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-3 rounded-xl border border-[#047C94]/50 bg-[#0C1114]/95 px-4 py-2.5 text-xs text-[#FDFEFF] shadow-2xl backdrop-blur-xl"
    >
      <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[#68ACBF]" aria-hidden="true" />
      <span>Nova versão do Frotas 360 disponível</span>
      <button
        type="button"
        onClick={update}
        className="shrink-0 cursor-pointer rounded-lg bg-[#047C94] px-3 py-1.5 text-xs font-bold text-[#FDFEFF] transition hover:bg-[#068ba6]"
      >
        Atualizar agora
      </button>
    </div>
  );
}
