import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchFiscalReconciliationApi, type FiscalReconciliationApi, type FiscalReconciliationDivergenceApi } from '../../lib/apiClient';
import { Button } from '../ui/Primitives';
import { fiscalErrorMessage, formatCents, formatCivilDaySp, type FiscalTone } from './fiscalFormat';
import { EmptyBlock, LoadingBlock, Notice, Panel, Pill, TD_CLASS, TH_CLASS, TableScroll } from './fiscalUi';

const VIA_LABEL: Record<string, string> = {
  OPERACAO: 'Operação',
  DOCUMENTO: 'Documento fiscal',
  RENAVE: 'RENAVE (simulado)',
  CONTAGEM_FISICA: 'Contagem física',
};
const FIELD_LABEL: Record<string, string> = {
  VALOR: 'Valor',
  DATA: 'Data',
  PARTES: 'Partes',
  CHASSI: 'Chassi',
  CHAVE: 'Chave',
};
const STATUS_LABEL: Record<string, string> = {
  CONCILIADO: 'Conciliado',
  DIVERGENTE: 'Divergente',
  SEM_DADO: 'Sem dado para comparar',
};
const STATUS_TONE: Record<string, FiscalTone> = {
  CONCILIADO: 'regular',
  DIVERGENTE: 'critical',
  SEM_DADO: 'warning',
};

const via = (v: string) => VIA_LABEL[v] ?? v;
const field = (f: string | null) => (f ? FIELD_LABEL[f] ?? f : 'geral');

function valueText(tipo: string, valor: string | number | null): string {
  if (valor === null || valor === undefined || valor === '') return 'sem dado';
  if (tipo === 'VALOR') {
    const n = typeof valor === 'number' ? valor : Number(valor);
    return Number.isFinite(n) ? formatCents(n) : 'sem dado';
  }
  if (tipo === 'DATA') {
    const s = String(valor);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.split('-').reverse().join('/') : formatCivilDaySp(s);
  }
  return String(valor);
}

function Divergence({ d }: { d: FiscalReconciliationDivergenceApi }) {
  return (
    <li className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={d.severidade === 'ERRO' ? 'critical' : 'warning'}>{d.severidade === 'ERRO' ? 'Erro' : 'Alerta'}</Pill>
        <span className="text-[var(--text-muted)] text-[11px]">{d.vias.map(via).join(' × ')}</span>
      </div>
      <p className="break-words">{d.mensagem}</p>
      {d.valores && d.valores.length > 0 && (
        <ul className="text-[11px] text-[var(--text-secondary)]">
          {d.valores.map((v) => (
            <li key={v.via} className="whitespace-nowrap">
              {via(v.via)}: {valueText(d.tipo, v.valor)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function FiscalReconciliationTab({ authToken }: { authToken: string }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FiscalReconciliationApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchFiscalReconciliationApi(authToken, page));
    } catch (err) {
      setData(null);
      setError(fiscalErrorMessage(err, 'Não foi possível carregar a conciliação.'));
    } finally {
      setLoading(false);
    }
  }, [authToken, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const total = data?.resumo.total ?? 0;
  const divergent = (data?.resultados ?? []).filter((r) => r.status === 'DIVERGENTE');
  const truncated = Boolean(data?.truncado || data?.pagina?.truncado);

  return (
    <div className="space-y-4 min-w-0">
      <Panel
        title="Conciliação"
        description="Compara operação, documento fiscal e registro externo declarado. Campo sem dado em uma via nunca conta como igual."
        actions={
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar
          </Button>
        }
      >
        <div aria-live="polite" className="space-y-2">
          {loading && <LoadingBlock label="Carregando conciliação" />}
          {!loading && error && (
            <>
              <Notice tone="error">{error}</Notice>
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                Tentar de novo
              </Button>
            </>
          )}
          {!loading && !error && data && total === 0 && (
            <EmptyBlock>
              Nada a conciliar. {data.aviso ?? 'Não há operações com documento fiscal para comparar.'}
            </EmptyBlock>
          )}
        </div>

        {!loading && !error && data && total > 0 && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {[
                { k: 'Total comparado', v: data.resumo.total, tone: 'neutral' as FiscalTone },
                { k: 'Conciliado', v: data.resumo.conciliado, tone: 'regular' as FiscalTone },
                { k: 'Divergente', v: data.resumo.divergente, tone: 'critical' as FiscalTone },
                { k: 'Sem dado', v: data.resumo.semDado, tone: 'warning' as FiscalTone },
              ].map((c) => (
                <div key={c.k} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3">
                  <dt className="text-[11px] font-bold text-[var(--text-muted)]">{c.k}</dt>
                  <dd
                    className="mt-1 text-xl font-bold"
                    style={{ color: c.tone === 'neutral' ? 'var(--text-primary)' : `var(--status-${c.tone})` }}
                  >
                    {c.v}
                  </dd>
                </div>
              ))}
            </dl>
            {data.resumo.semDado > 0 && (
              <Notice tone="warning">
                {data.resumo.semDado} operação(ões) sem dado suficiente para comparar. Isso não significa que estejam conciliadas.
              </Notice>
            )}
            {data.aviso && <Notice tone="info">{data.aviso}</Notice>}
            {truncated && (
              <div className="flex flex-wrap items-center gap-2">
                <Notice tone="warning">
                  Há mais operações do que cabem nesta página da conciliação (página {data.pagina?.page ?? page}).
                </Notice>
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Anterior
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setPage((p) => p + 1)}>
                  Próxima página
                </Button>
              </div>
            )}
          </div>
        )}
      </Panel>

      {!loading && !error && data && total > 0 && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel title="Vias comparadas" description="Campos que tinham dado em duas ou mais vias.">
              {data.viasComparadas.length === 0 ? (
                <EmptyBlock>Nenhum campo pôde ser comparado entre vias.</EmptyBlock>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {data.viasComparadas.map((c) => (
                    <li key={`${c.campo}-${c.vias.join('+')}`} className="break-words">
                      <strong>{field(c.campo)}</strong>: {c.vias.map(via).join(' × ')} · {c.ocorrencias} ocorrência(s)
                      {c.simulado && <span className="text-[var(--text-muted)]"> · inclui via simulada</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Vias sem dado" description="O que ficou de fora da comparação e por quê.">
              {data.viasSemDado.length === 0 ? (
                <EmptyBlock>Nenhuma via ficou sem dado.</EmptyBlock>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {data.viasSemDado.map((n) => (
                    <li key={`${n.via}-${n.campo}-${n.motivo}`} className="break-words">
                      <strong>{via(n.via)}</strong>
                      {n.campo ? ` · ${field(n.campo)}` : ''}: {n.motivo}
                      {n.ocorrencias > 0 && <span className="text-[var(--text-muted)]"> ({n.ocorrencias})</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {data.alertas.length > 0 && (
            <Panel title="Alertas da matriz fiscal">
              <div className="space-y-2">
                {data.alertas.map((a, i) => (
                  <Notice key={`${a.codigo ?? 'alerta'}-${i}`} tone="warning">
                    {a.mensagem}
                  </Notice>
                ))}
              </div>
            </Panel>
          )}

          <Panel title="Divergências" description="Operações em que as vias não concordam.">
            {divergent.length === 0 ? (
              <EmptyBlock>Nenhuma divergência encontrada entre as vias que puderam ser comparadas.</EmptyBlock>
            ) : (
              <TableScroll label="Tabela de divergências (role para o lado para ver todas as colunas)">
                <table className="w-full min-w-[640px] border-collapse">
                  <caption className="sr-only">Operações com divergência entre as vias</caption>
                  <thead>
                    <tr>
                      <th scope="col" className={TH_CLASS}>Operação ou ativo</th>
                      <th scope="col" className={TH_CLASS}>Situação</th>
                      <th scope="col" className={TH_CLASS}>Divergências</th>
                    </tr>
                  </thead>
                  <tbody>
                    {divergent.map((r) => (
                      <tr key={r.factId}>
                        <td className={`${TD_CLASS} break-all`}>{r.assetLabel || r.assetId || r.operationId || r.factId}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>
                          <Pill tone={STATUS_TONE[r.status] ?? 'neutral'}>{STATUS_LABEL[r.status] ?? r.status}</Pill>
                        </td>
                        <td className={TD_CLASS}>
                          <ul className="space-y-3">
                            {r.divergencias.map((d, i) => (
                              <Divergence key={`${d.tipo}-${i}`} d={d} />
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
