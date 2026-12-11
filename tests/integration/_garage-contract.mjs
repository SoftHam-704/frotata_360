// Apoio dos testes HTTP da garagem (H2 do v6, D-86): emula o cliente atual. Toda gravacao em /renave-dealer/ leva o
// cabecalho de versao do app e o marcador `contratoGaragem` no corpo; sem eles o servidor responde 409 APP_DESATUALIZADO.
// Nao e teste: so ferramentas. Os testes que PROVAM a recusa usam `rawFetch` (o fetch sem marcador).
export const GARAGE_CONTRACT = 2;
export const rawFetch = globalThis.fetch;

export function withGarageContract(url, init = {}) {
  const method = String(init.method ?? 'GET').toUpperCase();
  const isGarageWrite = String(url).includes('/api/v1/renave-dealer/') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  if (!isGarageWrite) return init;
  let body = init.body;
  if (typeof body === 'string' && body.trim().startsWith('{')) {
    const parsed = JSON.parse(body);
    if (!('contratoGaragem' in parsed)) body = JSON.stringify({ ...parsed, contratoGaragem: GARAGE_CONTRACT });
  } else if (body === undefined) {
    body = JSON.stringify({ contratoGaragem: GARAGE_CONTRACT });
  }
  return { ...init, body, headers: { 'X-Frotas-App-Version': 'teste-h2', ...(init.headers ?? {}) } };
}

/** Substitui o `fetch` global nos testes da garagem (importe como `fetch`). */
export function garageFetch(url, init) {
  return rawFetch(url, withGarageContract(url, init));
}
