/**
 * Identificador do build (aviso de nova versao): hash curto do commit; com alteracoes nao commitadas ganha "-dirty"
 * (dois builds do mesmo commit com codigo diferente nao podem ter o mesmo id); sem git vira o timestamp do build,
 * para o aviso sempre disparar. `run` executa um comando git e devolve a saida (lanca erro se nao houver git).
 */
export function resolveBuildId(run: (command: string) => string, buildTimeIso: string): string {
  try {
    const hash = run('git rev-parse --short HEAD').trim();
    if (!hash) throw new Error('sem hash');
    // arquivos novos fora do Git (ex.: anotacoes de terceiros) nao mudam o codigo do app: so o rastreado conta
    const dirty = run('git status --porcelain --untracked-files=no').trim() !== '';
    return dirty ? `${hash}-dirty` : hash;
  } catch {
    return `build-${buildTimeIso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}`;
  }
}
