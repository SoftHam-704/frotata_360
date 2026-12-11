import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, FileUp, RefreshCw } from 'lucide-react';
import {
  correctFiscalDocumentDirectionApi,
  createFiscalDocumentApi,
  fetchFiscalDocumentsApi,
  importFiscalXmlApi,
  FiscalApiError,
  type FiscalDirectionApi,
  type FiscalDocumentApi,
  type FiscalDocumentCreatedApi,
  type FiscalImportFileResultApi,
  type FiscalImportResponseApi,
  type FiscalPagedApi,
} from '../../lib/apiClient';
import { Button } from '../ui/Primitives';
import {
  cleanAccessKey,
  documentStatusLabel,
  documentStatusTone,
  fiscalErrorMessage,
  formatCents,
  formatCivilDaySp,
  groupAccessKey,
  modelLabel,
} from './fiscalFormat';
import {
  EmptyBlock,
  FIELD_CLASS,
  Field,
  LoadingBlock,
  Modal,
  Notice,
  Panel,
  Pill,
  TD_CLASS,
  TH_CLASS,
  TableScroll,
} from './fiscalUi';

// Limites do contrato da API (conferidos tambem no servidor): 20 arquivos, 1 MiB cada, 25 MiB por lote.
const XML_MAX_FILES = 20;
const XML_MAX_FILE_BYTES = 1 << 20;
const XML_MAX_BATCH_BYTES = 25 << 20;
const PAGE_SIZE = 25;
const REASON_MIN = 10;
const REASON_MAX = 500;

const DV_LABELS: Record<string, string> = {
  OK: 'Dígito verificador conferido',
  INVALIDO: 'Dígito verificador inválido',
  NAO_VERIFICADO_ALFANUMERICO: 'Dígito verificador não verificado (chave com letras)',
};

function mib(bytes: number): string {
  return `${(bytes / (1 << 20)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MiB`;
}

function CopyKeyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label="Copiar chave de acesso"
        title="Copiar chave de acesso"
        className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#68ACBF]"
      >
        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Chave copiada' : ''}
      </span>
    </>
  );
}

function DocStatus({ doc }: { doc: FiscalDocumentApi }) {
  return (
    <div>
      <Pill tone={documentStatusTone(doc)}>{documentStatusLabel(doc)}</Pill>
      <p className="mt-1 text-[11px] text-[var(--text-muted)]">Não consultada na SEFAZ</p>
    </div>
  );
}

function AssetLink({ doc }: { doc: FiscalDocumentApi }) {
  if (doc.assetKind && doc.assetId) {
    return (
      <span className="break-all">
        {doc.assetKind} · {doc.assetId}
      </span>
    );
  }
  if (doc.linkedAssetId) return <span className="break-all">Ativo · {doc.linkedAssetId}</span>;
  return <span className="text-[var(--text-muted)]">Sem vínculo</span>;
}

// Corrigivel: digitada, sem XML e sem nenhum vinculo (a API confere de novo e recusa com 409)
function canCorrectDirection(d: FiscalDocumentApi): boolean {
  return d.origin === 'DIGITADA' && !d.hasXml && !d.linkedAssetId && !d.linkedOperationId && !d.assetKind && !d.assetId;
}

function DocActions({ doc, isAdmin, onCorrect }: { doc: FiscalDocumentApi; isAdmin: boolean; onCorrect: (d: FiscalDocumentApi) => void }) {
  if (!isAdmin || !canCorrectDirection(doc)) return null;
  return (
    <Button variant="secondary" size="sm" onClick={() => onCorrect(doc)}>
      Corrigir direção
    </Button>
  );
}

function DirectionModal({
  authToken,
  doc,
  onClose,
  onDone,
}: {
  authToken: string;
  doc: FiscalDocumentApi;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next: FiscalDirectionApi = doc.direction === 'ENTRADA' ? 'SAIDA' : 'ENTRADA';
  const label = (v: FiscalDirectionApi) => (v === 'ENTRADA' ? 'Entrada' : 'Saída');
  const size = reason.trim().length;
  const valid = size >= REASON_MIN && size <= REASON_MAX;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await correctFiscalDocumentDirectionApi(authToken, doc.id, { direction: next, reason: reason.trim() });
      onDone();
    } catch (err) {
      setError(fiscalErrorMessage(err, 'Não foi possível corrigir a direção.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Corrigir direção do documento" onClose={onClose}>
      <p className="text-xs text-[var(--text-secondary)] break-all">{groupAccessKey(doc.accessKey)}</p>
      <dl className="mt-2 grid grid-cols-2 gap-3 text-xs">
        <div><dt className="text-[11px] text-[var(--text-muted)]">Direção atual</dt><dd>{label(doc.direction)}</dd></div>
        <div><dt className="text-[11px] text-[var(--text-muted)]">Nova direção</dt><dd>{label(next)}</dd></div>
      </dl>
      <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3" noValidate>
        <Field label="Motivo da correção" htmlFor="direction-reason" hint={`${size}/${REASON_MAX} caracteres (mínimo ${REASON_MIN})`}>
          <textarea
            id="direction-reason"
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-describedby="direction-reason-warning"
            className={`${FIELD_CLASS} h-auto py-2`}
          />
        </Field>
        <p id="direction-reason-warning" className="text-xs text-[var(--text-secondary)]">
          O motivo fica guardado na trilha de auditoria. Não escreva nomes, CPF ou CNPJ.
        </p>
        <div aria-live="polite">{error && <Notice tone="error">{error}</Notice>}</div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={busy || !valid}>
            {busy ? 'Corrigindo...' : 'Corrigir direção'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- */
/* Lista                                                                     */
/* ------------------------------------------------------------------------- */

function DocumentsList({ authToken, reloadKey, isAdmin, onChanged }: { authToken: string; reloadKey: number; isAdmin: boolean; onChanged: () => void }) {
  const [model, setModel] = useState('');
  const [direction, setDirection] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<FiscalPagedApi<FiscalDocumentApi> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [correcting, setCorrecting] = useState<FiscalDocumentApi | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchFiscalDocumentsApi(authToken, { model, direction, page, pageSize: PAGE_SIZE }));
    } catch (err) {
      setData(null);
      setError(fiscalErrorMessage(err, 'Não foi possível carregar os documentos fiscais.'));
    } finally {
      setLoading(false);
    }
  }, [authToken, model, direction, page]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const items = data?.items ?? [];

  return (
    <Panel
      title="Documentos fiscais"
      description="NF-e (55), CT-e (57) e MDF-e (58) registrados ou importados. A autenticidade na SEFAZ não é consultada por esta tela."
      actions={
        <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 text-[#68ACBF] ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Atualizar
        </Button>
      }
    >
      <div className="flex flex-wrap items-end gap-3 mb-3">
        <Field label="Modelo" htmlFor="fiscal-filter-model">
          <select
            id="fiscal-filter-model"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              setPage(1);
            }}
            className={FIELD_CLASS}
          >
            <option value="">Todos</option>
            <option value="55">NF-e (55)</option>
            <option value="57">CT-e (57)</option>
            <option value="58">MDF-e (58)</option>
          </select>
        </Field>
        <Field label="Direção" htmlFor="fiscal-filter-direction">
          <select
            id="fiscal-filter-direction"
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value);
              setPage(1);
            }}
            className={FIELD_CLASS}
          >
            <option value="">Todas</option>
            <option value="ENTRADA">Entrada</option>
            <option value="SAIDA">Saída</option>
          </select>
        </Field>
      </div>

      <div aria-live="polite">
        {loading && <LoadingBlock label="Carregando documentos fiscais" />}
        {!loading && error && (
          <div className="space-y-2">
            <Notice tone="error">{error}</Notice>
            <Button variant="secondary" size="sm" onClick={() => void load()}>
              Tentar de novo
            </Button>
          </div>
        )}
        {!loading && !error && data?.degradado && (
          <Notice tone="warning">{data.aviso || 'Módulo fiscal indisponível nesta base.'}</Notice>
        )}
        {!loading && !error && !data?.degradado && items.length === 0 && (
          <EmptyBlock>
            {model || direction
              ? 'Nenhum documento com estes filtros.'
              : 'Nenhum documento fiscal registrado ainda. Registre uma chave ou importe um XML abaixo.'}
          </EmptyBlock>
        )}
      </div>

      {!loading && !error && items.length > 0 && (
        <>
          {/* abaixo de md: cartoes empilhados */}
          <ul role="list" aria-label="Documentos fiscais" className="space-y-3 md:hidden">
            {items.map((d) => (
              <li
                key={d.id}
                role="listitem"
                aria-label={`Documento ${groupAccessKey(d.accessKey)}`}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] p-3 space-y-2"
              >
                <div className="flex items-start gap-1">
                  <code className="font-data text-[11px] break-all">{groupAccessKey(d.accessKey)}</code>
                  <CopyKeyButton value={d.accessKey} />
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  <div><dt className="text-[11px] text-[var(--text-muted)]">Modelo</dt><dd>{modelLabel(d.model)}</dd></div>
                  <div><dt className="text-[11px] text-[var(--text-muted)]">Direção</dt><dd>{d.direction === 'ENTRADA' ? 'Entrada' : 'Saída'}</dd></div>
                  <div><dt className="text-[11px] text-[var(--text-muted)]">Emissão</dt><dd>{formatCivilDaySp(d.issuedAt)}</dd></div>
                  <div><dt className="text-[11px] text-[var(--text-muted)]">Valor</dt><dd className="whitespace-nowrap">{formatCents(d.totalValueCents)}</dd></div>
                  <div className="col-span-2"><dt className="text-[11px] text-[var(--text-muted)]">Vínculo de ativo</dt><dd><AssetLink doc={d} /></dd></div>
                </dl>
                <DocStatus doc={d} />
                <DocActions doc={d} isAdmin={isAdmin} onCorrect={setCorrecting} />
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
          <TableScroll label="Tabela de documentos fiscais (role para o lado para ver todas as colunas)">
            <table className="w-full min-w-[860px] border-collapse">
              <caption className="sr-only">Documentos fiscais da empresa</caption>
              <thead>
                <tr>
                  <th scope="col" className={TH_CLASS}>Chave</th>
                  <th scope="col" className={TH_CLASS}>Modelo</th>
                  <th scope="col" className={TH_CLASS}>Direção</th>
                  <th scope="col" className={TH_CLASS}>Emissão</th>
                  <th scope="col" className={`${TH_CLASS} text-right`}>Valor</th>
                  <th scope="col" className={TH_CLASS}>Situação</th>
                  <th scope="col" className={TH_CLASS}>Vínculo de ativo</th>
                  {isAdmin && <th scope="col" className={TH_CLASS}>Ações</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d.id}>
                    <td className={TD_CLASS}>
                      <div className="flex items-start gap-1">
                        <code className="font-data text-[11px] break-all max-w-[17rem]">{groupAccessKey(d.accessKey)}</code>
                        <CopyKeyButton value={d.accessKey} />
                      </div>
                    </td>
                    <td className={`${TD_CLASS} whitespace-nowrap`}>{modelLabel(d.model)}</td>
                    <td className={`${TD_CLASS} whitespace-nowrap`}>{d.direction === 'ENTRADA' ? 'Entrada' : 'Saída'}</td>
                    <td className={`${TD_CLASS} whitespace-nowrap`}>{formatCivilDaySp(d.issuedAt)}</td>
                    <td className={`${TD_CLASS} whitespace-nowrap text-right`}>{formatCents(d.totalValueCents)}</td>
                    <td className={TD_CLASS}>
                      <DocStatus doc={d} />
                    </td>
                    <td className={TD_CLASS}>
                      <AssetLink doc={d} />
                    </td>
                    {isAdmin && (
                      <td className={TD_CLASS}>
                        <DocActions doc={d} isAdmin={isAdmin} onCorrect={setCorrecting} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              {data?.total ?? 0} documento(s) · página {data?.page ?? 1} de {Math.max(1, data?.totalPages ?? 1)}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Anterior
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= (data?.totalPages ?? 1)}
                onClick={() => setPage((p) => p + 1)}
              >
                Próxima
              </Button>
            </div>
          </div>
        </>
      )}
      {correcting && (
        <DirectionModal
          authToken={authToken}
          doc={correcting}
          onClose={() => setCorrecting(null)}
          onDone={() => {
            setCorrecting(null);
            onChanged();
          }}
        />
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------------- */
/* Registrar por chave                                                       */
/* ------------------------------------------------------------------------- */

function RegisterByKey({ authToken, onSaved }: { authToken: string; onSaved: () => void }) {
  const [key, setKey] = useState('');
  const [direction, setDirection] = useState<'' | FiscalDirectionApi>('');
  const [assetKind, setAssetKind] = useState('');
  const [assetId, setAssetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<FiscalDocumentCreatedApi | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResult(null);
    setError('');
    if (key.length !== 44) {
      setError('A chave de acesso tem 44 caracteres (números; letras só em chaves alfanuméricas).');
      return;
    }
    if (!direction) {
      setError('Informe se a nota é de entrada ou de saída para a empresa.');
      return;
    }
    const kind = assetKind.trim().toUpperCase();
    const id = assetId.trim();
    if ((kind && !id) || (!kind && id)) {
      setError('Informe o tipo e o identificador do ativo juntos, ou deixe os dois em branco.');
      return;
    }
    if (kind && !/^[A-Z][A-Z0-9_]{1,23}$/.test(kind)) {
      setError('O tipo do ativo usa letras maiúsculas, números e _ (2 a 24 caracteres, começando por letra).');
      return;
    }
    setBusy(true);
    try {
      const res = await createFiscalDocumentApi(authToken, {
        accessKey: key,
        direction,
        ...(kind ? { assetKind: kind, assetId: id } : {}),
      });
      setResult(res);
      setKey('');
      onSaved();
    } catch (err) {
      const extra = err instanceof FiscalApiError && err.status === 409 ? ' Ela já está na lista de documentos.' : '';
      setError(`${fiscalErrorMessage(err, 'Não foi possível registrar a chave.')}${extra}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Registrar por chave"
      description="Cadastra só a chave de 44 caracteres. Valor, datas e partes só aparecem depois de importar o XML."
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-3" noValidate>
        <Field label="Chave de acesso (44 caracteres)" htmlFor="fiscal-key" hint={`${key.length}/44 caracteres`}>
          <input
            id="fiscal-key"
            type="text"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            value={groupAccessKey(key)}
            onChange={(e) => setKey(cleanAccessKey(e.target.value))}
            className={`${FIELD_CLASS} font-data`}
            aria-describedby="fiscal-key-help"
          />
        </Field>
        <p id="fiscal-key-help" className="sr-only">
          A chave é mostrada em grupos de quatro caracteres; os espaços não fazem parte dela.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Direção" htmlFor="fiscal-direction">
            <select
              id="fiscal-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as '' | FiscalDirectionApi)}
              className={FIELD_CLASS}
            >
              <option value="">Selecione</option>
              <option value="ENTRADA">Entrada</option>
              <option value="SAIDA">Saída</option>
            </select>
          </Field>
          <Field label="Tipo do ativo (opcional)" htmlFor="fiscal-asset-kind" hint="Informe junto com o identificador.">
            <input
              id="fiscal-asset-kind"
              type="text"
              autoComplete="off"
              value={assetKind}
              onChange={(e) => setAssetKind(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 24))}
              className={FIELD_CLASS}
            />
          </Field>
          <Field label="Identificador do ativo (opcional)" htmlFor="fiscal-asset-id">
            <input
              id="fiscal-asset-id"
              type="text"
              autoComplete="off"
              maxLength={80}
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              className={FIELD_CLASS}
            />
          </Field>
        </div>
        <Button type="submit" variant="primary" size="sm" disabled={busy}>
          {busy ? 'Registrando...' : 'Registrar chave'}
        </Button>
      </form>

      <div className="mt-3 space-y-2" aria-live="polite">
        {error && <Notice tone="error">{error}</Notice>}
        {result && (
          <>
            <Notice tone="success">
              Chave registrada ({modelLabel(result.documento.model)}).{' '}
              {typeof result.dv === 'string' && (DV_LABELS[result.dv] ?? '')}
            </Notice>
            {(result.alertas ?? []).map((a, i) => (
              <Notice key={`al-${i}`} tone={a.severidade === 'ERRO' ? 'error' : 'warning'}>
                {a.mensagem}
              </Notice>
            ))}
            {(result.avisos ?? []).map((a, i) => (
              <Notice key={`av-${i}`} tone="info">
                {a}
              </Notice>
            ))}
          </>
        )}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------------- */
/* Importar XML                                                              */
/* ------------------------------------------------------------------------- */

interface PickedFile {
  file: File;
  problem: string | null;
}

function fileOutcome(r: FiscalImportFileResultApi): { label: string; tone: 'regular' | 'warning' | 'critical'; detail: string } {
  if (!r.sucesso) {
    return { label: 'Recusado', tone: 'critical', detail: r.erro?.mensagem ?? 'Arquivo recusado pela API.' };
  }
  const notes = [r.aviso, ...(r.leitura?.avisos ?? [])].filter(Boolean).join(' ');
  if (r.enriquecido) {
    return { label: 'Enriquecido', tone: 'warning', detail: notes || 'Nota já cadastrada pela chave: os dados do XML completaram o documento.' };
  }
  return { label: 'Importado', tone: 'regular', detail: notes };
}

function ImportXml({ authToken, onImported }: { authToken: string; onImported: () => void }) {
  const [picked, setPicked] = useState<PickedFile[]>([]);
  const [selectionNotice, setSelectionNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [response, setResponse] = useState<FiscalImportResponseApi | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const all = Array.from(e.target.files ?? []);
    setResponse(null);
    setError('');
    const notices: string[] = [];
    let list = all;
    if (list.length > XML_MAX_FILES) {
      notices.push(`Foram escolhidos ${list.length} arquivos; o máximo é ${XML_MAX_FILES} por envio. Só os ${XML_MAX_FILES} primeiros ficam na lista.`);
      list = list.slice(0, XML_MAX_FILES);
    }
    const next: PickedFile[] = list.map((file) => {
      let problem: string | null = null;
      if (!file.name.toLowerCase().endsWith('.xml')) problem = 'Não é um arquivo .xml.';
      else if (file.size === 0) problem = 'Arquivo vazio.';
      else if (file.size > XML_MAX_FILE_BYTES) problem = `Maior que o limite de ${mib(XML_MAX_FILE_BYTES)} por arquivo.`;
      return { file, problem };
    });
    const validBytes = next.filter((p) => !p.problem).reduce((s, p) => s + p.file.size, 0);
    if (validBytes > XML_MAX_BATCH_BYTES) {
      notices.push(`O lote soma ${mib(validBytes)}; o limite é ${mib(XML_MAX_BATCH_BYTES)} por envio. Divida em lotes menores.`);
    }
    setSelectionNotice(notices.join(' '));
    setPicked(next);
  };

  const valid = picked.filter((p) => !p.problem);
  const validBytes = valid.reduce((s, p) => s + p.file.size, 0);
  const batchTooBig = validBytes > XML_MAX_BATCH_BYTES;

  const send = async () => {
    if (valid.length === 0 || batchTooBig) return;
    setBusy(true);
    setError('');
    setResponse(null);
    try {
      // o conteudo do XML fica so em variavel local, durante o envio
      const files = await Promise.all(valid.map(async (p) => ({ name: p.file.name, xml: await p.file.text() })));
      const res = await importFiscalXmlApi(authToken, files);
      setResponse(res);
      onImported();
    } catch (err) {
      const body = err instanceof FiscalApiError ? err.body : null;
      if (body && Array.isArray((body as { resultados?: unknown }).resultados)) {
        // todos os arquivos recusados: a API ainda devolve o resultado por arquivo
        setResponse(body as unknown as FiscalImportResponseApi);
      } else {
        setError(fiscalErrorMessage(err, 'Não foi possível importar os XML.'));
      }
    } finally {
      setBusy(false);
      setPicked([]);
      setSelectionNotice('');
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <Panel
      title="Importar XML"
      description={`Até ${XML_MAX_FILES} arquivos .xml por envio, ${mib(XML_MAX_FILE_BYTES)} cada e ${mib(XML_MAX_BATCH_BYTES)} no lote. O conteúdo do XML não é exibido nem guardado nesta tela.`}
    >
      <div className="space-y-3">
        <Field label="Arquivos XML" htmlFor="fiscal-xml-files">
          <input
            id="fiscal-xml-files"
            ref={inputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            multiple
            onChange={onPick}
            className="block w-full text-xs text-[var(--text-secondary)] file:mr-3 file:h-9 file:rounded-lg file:border file:border-[var(--border-subtle)] file:bg-[var(--bg-surface-elevated)] file:px-3 file:text-xs file:font-bold file:text-[var(--text-primary)] file:cursor-pointer"
          />
        </Field>

        {selectionNotice && <Notice tone="warning">{selectionNotice}</Notice>}

        {picked.length > 0 && (
          <ul className="space-y-1 text-xs" aria-label="Arquivos escolhidos">
            {picked.map((p, i) => (
              <li key={`${p.file.name}-${i}`} className="flex flex-wrap items-center gap-2 break-all">
                <span className="text-[var(--text-primary)]">{p.file.name}</span>
                <span className="text-[var(--text-muted)] whitespace-nowrap">{mib(p.file.size)}</span>
                {p.problem && <Pill tone="critical">{p.problem}</Pill>}
              </li>
            ))}
          </ul>
        )}

        <Button variant="primary" size="sm" onClick={() => void send()} disabled={busy || valid.length === 0 || batchTooBig}>
          <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
          {busy ? 'Enviando...' : valid.length > 0 ? `Importar ${valid.length} arquivo(s)` : 'Importar'}
        </Button>
      </div>

      <div className="mt-3 space-y-2" aria-live="polite">
        {error && <Notice tone="error">{error}</Notice>}
        {response && (
          <>
            <Notice tone={response.resumo.importados > 0 ? 'success' : 'warning'}>
              {response.resumo.recebidos} recebido(s): {response.resumo.importados} importado(s) ou enriquecido(s),{' '}
              {response.resumo.recusados} recusado(s). Estrutura lida e conferida; autenticidade na SEFAZ{' '}
              {response.autenticidadeSefazConsultada ? 'consultada' : 'não consultada'}.
            </Notice>
            <TableScroll label="Resultado da importação, por arquivo">
              <table className="w-full min-w-[560px] border-collapse">
                <caption className="sr-only">Resultado da importação por arquivo</caption>
                <thead>
                  <tr>
                    <th scope="col" className={TH_CLASS}>Arquivo</th>
                    <th scope="col" className={TH_CLASS}>Resultado</th>
                    <th scope="col" className={TH_CLASS}>Motivo ou observação</th>
                  </tr>
                </thead>
                <tbody>
                  {response.resultados.map((r, i) => {
                    const o = fileOutcome(r);
                    return (
                      <tr key={`${r.arquivo ?? 'arquivo'}-${i}`}>
                        <td className={`${TD_CLASS} break-all`}>{r.arquivo ?? '—'}</td>
                        <td className={`${TD_CLASS} whitespace-nowrap`}>
                          <Pill tone={o.tone}>{o.label}</Pill>
                        </td>
                        <td className={`${TD_CLASS} break-words`}>{o.detail || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          </>
        )}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------------- */

export function FiscalDocumentsTab({ authToken, canWrite, isAdmin }: { authToken: string; canWrite: boolean; isAdmin: boolean }) {
  const [reloadKey, setReloadKey] = useState(0);
  const bump = useCallback(() => setReloadKey((k) => k + 1), []);
  return (
    <div className="space-y-4 min-w-0">
      <DocumentsList authToken={authToken} reloadKey={reloadKey} isAdmin={isAdmin} onChanged={bump} />
      {canWrite ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <RegisterByKey authToken={authToken} onSaved={bump} />
          <ImportXml authToken={authToken} onImported={bump} />
        </div>
      ) : (
        <Notice tone="info">Seu perfil só consulta documentos fiscais. Registrar chave e importar XML exigem administrador ou gestor de frota.</Notice>
      )}
    </div>
  );
}
