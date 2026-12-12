/**
 * Limite por usuario em janela deslizante, em memoria do processo (H2-fix2 I-A). Serve a um unico processo (PM2 sem
 * cluster): reiniciar zera a contagem e uma segunda instancia contaria a parte. A tentativa recusada nao conta.
 */
export function createUserRateLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const at = now();
    const recent = (hits.get(key) ?? []).filter((t) => at - t < windowMs);
    const allowed = recent.length < max;
    if (allowed) recent.push(at);
    hits.set(key, recent);
    return allowed;
  };
}
