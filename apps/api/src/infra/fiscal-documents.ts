import crypto from 'node:crypto';
import { matchGroup } from './route-match.ts';
import { checkIssuerCoherence, checkNumberAndSeriesMatchKey, checkQuantityPerChassis, type NfeRuleFinding } from '../../../../packages/shared-domain/src/nfe-structural-rules.ts';
import { getFiscalOperationType } from '../../../../packages/shared-domain/src/fiscal-operation-types.ts';
import { readFiscalAccessKey, fiscalKeyModel, FISCAL_DOCUMENT_MODELS } from '../../../../packages/shared-domain/src/fiscal-access-key.ts';
import { NFE_KEY_UF_CODES } from '../../../../packages/shared-domain/src/nfe-access-key.ts';
import { reconcileFiscalFacts, type ReconciliationFact, type ReconciliationResult } from '../../../../packages/shared-domain/src/fiscal-reconciliation.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { requireAdmin, requireRoles } from './authz-roles.ts';
import { authorizePolicy, findRoutePolicy, FISCAL_ROUTE_POLICIES } from './garage-authz.ts';
import { checkReason, maskCpfDocumentFields } from '../../../../packages/shared-domain/src/personal-data.ts';
import { readFiscalXml, sha256Hex, XmlReadError, XML_MAX_FILES, XML_MAX_BYTES, XML_MAX_BODY_BYTES, type FiscalXmlReading } from './fiscal-xml-reader.ts';
import { withTenantContext, type PgClientLike, type PgPoolLike } from './tenant-schema.ts';

/**
 * Modulo fiscal (War Game v4, G6; escopo de TODOS os nichos). Documento fiscal, importacao de XML, matriz
 * fiscal com aprovacao e conciliacao generica (documento x operacao x registro externo declarado).
 * Vocabulario neutro: o vinculo com bens/operacoes de um nicho entra por uma PORTA (`FiscalNichePort`),
 * implementada fora deste arquivo. Mesmo codigo de regra nos dois modos: so o repositorio (PG ou memoria) muda.
 * Nenhum codigo fiscal ou aliquota aqui: so o que o contador digita na matriz.
 */

export class FiscalError extends Error {
  readonly statusCode: number;
  readonly extra: Record<string, unknown>;
  constructor(statusCode: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = 'FiscalError';
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

export type FiscalDirection = 'ENTRADA' | 'SAIDA';
export interface FiscalDocument {
  id: string;
  accessKey: string;
  /** Modelo do documento lido da chave (55 NF-e, 57 CT-e, 58 MDF-e). */
  model: string | null;
  direction: FiscalDirection;
  operationType: string | null;
  status: string | null;
  origin: 'DIGITADA' | 'XML_IMPORTADO';
  issuerDocument: string | null;
  issuerName: string | null;
  recipientDocument: string | null;
  recipientName: string | null;
  series: number | null;
  number: number | null;
  issuedAt: string | null;
  totalValueCents: number | null;
  authorizationProtocol: string | null;
  linkedAssetId: string | null;
  linkedOperationId: string | null;
  /** Vinculo generico ao ativo de qualquer nicho (012): ambos ou nenhum. A existencia e validada pela porta do nicho. */
  assetKind: string | null;
  assetId: string | null;
  hasXml: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
interface NewDocument extends Omit<FiscalDocument, 'id' | 'hasXml' | 'createdAt' | 'updatedAt'> {
  keyParts: { uf: string; ym: string; issuer: string; model: string; series: number; number: number } | null;
}

export interface FiscalRule {
  id: string;
  operationType: string;
  originUf: string;
  destinationUf: string;
  taxRegime: string;
  counterpartyType: string;
  cfop: string | null;
  icmsCst: string | null;
  icmsCsosn: string | null;
  notes: string | null;
  version: number;
  previousRuleId: string | null;
  validFrom: string | null;
  validTo: string | null;
  status: 'RASCUNHO' | 'APROVADA' | 'REVOGADA';
  accountantName: string | null;
  accountantRegistration: string | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  revokedByUserId: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}
const REGIMES = ['SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL', 'MEI', 'OUTRO'];

/** Porta do nicho: so quem tem bens/operacoes proprios a vincular implementa. Sem porta, documento existe sem vinculo. */
export interface ReconciliationSeed {
  fact: Omit<ReconciliationFact, 'document'>;
  /** Tipo fiscal da operacao (texto livre do nicho), ou null se nao classificado. */
  fiscalType: string | null;
  noteRequired: boolean;
  assetLabel: string | null;
  operationId: string | null;
  assetId: string | null;
  expectedDirection: FiscalDirection;
}
export interface FiscalNichePort {
  /** Confere que o bem/operacao existem e combinam; devolve avisos (nao bloqueantes) ou lanca FiscalError. */
  validateLink(input: { assetId: string | null; operationId: string | null; direction: FiscalDirection }): Promise<{ avisos: string[] }>;
  /** Vinculo generico (assetKind/assetId): o ativo existe NESTA empresa? Ausente ou false = 422. */
  assetExists?(kind: string, id: string): Promise<boolean>;
  loadReconciliationSeeds(): Promise<ReconciliationSeed[]>;
}

// ---------------------------------------------------------------------------
// Utilitarios
// ---------------------------------------------------------------------------
const nowIso = () => new Date().toISOString();
export const todayBr = (): string => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number): string => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const newId = (p: string) => `${p}_${crypto.randomUUID().slice(0, 12)}`;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const iso = (v: unknown): string | null => (v ? new Date(String(v)).toISOString() : null);
function dateOnly(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
}
export function parseDateOnly(raw: unknown, label: string): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw);
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
  if (!ok) throw new FiscalError(422, `${label} deve ser uma data AAAA-MM-DD valida.`);
  return s;
}
const digits = (v: unknown) => String(v ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();

function docFromRow(r: Record<string, unknown>): FiscalDocument {
  return {
    id: String(r.id), accessKey: String(r.access_key).trim(), model: r.key_model ? String(r.key_model).trim() : null, direction: String(r.direction) as FiscalDirection,
    operationType: r.fiscal_operation_type ? String(r.fiscal_operation_type) : null, status: r.status ? String(r.status) : null,
    origin: String(r.origin) as FiscalDocument['origin'],
    issuerDocument: r.issuer_document ? String(r.issuer_document) : null, issuerName: r.issuer_name ? String(r.issuer_name) : null,
    recipientDocument: r.recipient_document ? String(r.recipient_document) : null, recipientName: r.recipient_name ? String(r.recipient_name) : null,
    series: num(r.doc_series), number: num(r.doc_number), issuedAt: iso(r.issued_at), totalValueCents: num(r.total_value_cents),
    authorizationProtocol: r.authorization_protocol ? String(r.authorization_protocol) : null,
    linkedAssetId: r.stock_vehicle_id ? String(r.stock_vehicle_id) : null, linkedOperationId: r.operation_id ? String(r.operation_id) : null,
    assetKind: r.asset_kind ? String(r.asset_kind) : null, assetId: r.asset_id ? String(r.asset_id) : null,
    hasXml: Boolean(r.has_xml), createdBy: String(r.created_by), createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
  };
}
const DOC_COLS = `d.id, d.access_key, d.key_model, d.direction, d.fiscal_operation_type, d.status, d.origin, d.issuer_document, d.issuer_name,
  d.recipient_document, d.recipient_name, d.doc_series, d.doc_number, d.issued_at, d.total_value_cents, d.authorization_protocol,
  d.stock_vehicle_id, d.operation_id, d.asset_kind, d.asset_id, d.created_by, d.created_at, d.updated_at,
  EXISTS (SELECT 1 FROM frotas.fiscal_document_xml x WHERE x.empresa_id = d.empresa_id AND x.fiscal_document_id = d.id) AS has_xml`;

function ruleFromRow(r: Record<string, unknown>): FiscalRule {
  const s = (k: string) => (r[k] ? String(r[k]) : null);
  return {
    id: String(r.id), operationType: String(r.fiscal_operation_type), originUf: String(r.origin_uf).trim(), destinationUf: String(r.destination_uf).trim(),
    taxRegime: String(r.tax_regime), counterpartyType: String(r.counterparty_type), cfop: s('cfop'), icmsCst: s('icms_cst'), icmsCsosn: s('icms_csosn'),
    notes: s('notes'), version: Number(r.version), previousRuleId: s('previous_rule_id'), validFrom: dateOnly(r.valid_from), validTo: dateOnly(r.valid_to),
    status: String(r.status) as FiscalRule['status'], accountantName: s('accountant_name'), accountantRegistration: s('accountant_registration'),
    approvedByUserId: s('approved_by_user_id'), approvedAt: iso(r.approved_at), revokedByUserId: s('revoked_by_user_id'), revokedAt: iso(r.revoked_at),
    revocationReason: s('revocation_reason'), createdByUserId: String(r.created_by_user_id), createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
  };
}
const RULE_COLS = `id, fiscal_operation_type, origin_uf, destination_uf, tax_regime, counterparty_type, cfop, icms_cst, icms_csosn, notes, version,
  previous_rule_id, valid_from, valid_to, status, accountant_name, accountant_registration, approved_by_user_id, approved_at, revoked_by_user_id,
  revoked_at, revocation_reason, created_by_user_id, created_at, updated_at`;

// ---------------------------------------------------------------------------
// Repositorio (PG e memoria) — mesma interface, mesma logica por cima
// ---------------------------------------------------------------------------
type Combo = { operationType: string; originUf: string; destinationUf: string; taxRegime: string; counterpartyType: string };
export interface RuleFields extends Combo { cfop: string | null; icmsCst: string | null; icmsCsosn: string | null; notes: string | null; validFrom: string | null; validTo: string | null }

/** Resultado da gravacao: criado; ou chave ja existente (enriquecido = nota digitada completada pelo XML, sem mudar identidade). */
export interface InsertResult {
  created: boolean; existingId: string | null; enriched: boolean; doc: FiscalDocument | null;
  /** XML autorizado completou nota recebida sem protocolo (so status/protocolo mudam; o XML novo e acrescentado). */
  promoted?: boolean;
  /** Chave ja existente com direcao diferente da pretendida: nada foi ligado. */
  directionMismatch?: boolean;
  /** Direcao do documento ja existente (chave repetida), para a resposta dizer qual nota e. */
  existingDirection?: FiscalDirection | null;
}
export interface InsertOptions {
  /** Completa o vinculo vazio de documento ja existente (nota declarada antes da operacao). Padrao true; o POST manual passa false. */
  completeLinks?: boolean;
}
export interface FiscalRepo {
  insertDocument(d: NewDocument, xml: { content: string; sha: string } | null, opts?: InsertOptions): Promise<InsertResult>;
  getDocument(id: string): Promise<FiscalDocument | null>;
  listDocuments(f: { limit: number; offset: number; assetId: string | null; assetKind?: string | null; direction: string | null; model: string | null }): Promise<{ total: number; items: FiscalDocument[] }>;
  setLinks(id: string, links: { assetId: string | null; operationId: string | null }): Promise<FiscalDocument | null>;
  /** Corrige a direcao de nota digitada sem XML e sem vinculo (documento travado, regras conferidas dentro da transacao); null = nao existe. */
  setDirection(id: string, p: { actor: string; direction: FiscalDirection; reason: string; storeDocuments: string[] }): Promise<FiscalDocument | null>;
  /** Documentos que casam com as sementes da pagina (operacao, chave ou bem), no maximo RECONCILIATION_MAX_DOCS; sem XML. */
  reconciliationDocuments(f: { operationIds: string[]; accessKeys: string[]; assetIds: string[] }): Promise<FiscalDocument[]>;
  /** Chassi lido do XML SO dos documentos pedidos (nunca do cadastro inteiro). */
  chassisFor(ids: string[]): Promise<Map<string, string>>;
  insertRule(r: RuleFields & { id: string; version: number; previousRuleId: string | null; actor: string }): Promise<FiscalRule | 'CONFLITO'>;
  getRule(id: string): Promise<FiscalRule | null>;
  listRules(f: { status: string | null; limit: number; offset: number }): Promise<{ total: number; items: FiscalRule[] }>;
  maxVersion(c: Combo): Promise<number>;
  updateDraft(id: string, f: RuleFields): Promise<FiscalRule | 'CONFLITO'>;
  approve(id: string, p: { actor: string; accountantName: string; accountantRegistration: string; validFrom: string }): Promise<FiscalRule>;
  revoke(id: string, p: { actor: string; reason: string }): Promise<FiscalRule>;
  resolve(c: Combo, today: string): Promise<FiscalRule | null>;
  typesWithApprovedRule(types: string[], today: string): Promise<Set<string>>;
}

const isUnique = (e: unknown) => (e as { code?: string })?.code === '23505';
/** Teto por chamada da conciliacao: documentos casados e XML reparseados (a resposta declara `truncado`). */
export const RECONCILIATION_MAX_DOCS = 200;
/** Fim de vigencia aberto, para comparar intervalos como texto AAAA-MM-DD. */
const OPEN_END = '9999-12-31';
const rangesOverlap = (aFrom: string | null, aTo: string | null, bFrom: string | null, bTo: string | null) =>
  (aFrom ?? '') <= (bTo ?? OPEN_END) && (bFrom ?? '') <= (aTo ?? OPEN_END);
const CONFLICT_409 = 'Ja existe regra aprovada para esta combinacao com vigencia sobreposta. Crie uma nova versao a partir dela.';
const WORM_ENTITY = 'fiscal_rule_matrix';
const WORM_DOC_ENTITY = 'fiscal_document';
const COMBO_CHANGED_409 = 'A combinacao (operacao, UFs, regime e contraparte) desta regra e diferente da regra anterior que ela substitui. Crie a nova versao a partir da regra anterior, sem trocar a combinacao.';
/** Cede o event loop (parse de XML e sincrono: sem isto um lote ou uma conciliacao bloqueia o servidor inteiro). */
const COMBO_LOCKED_422 = 'A nova versao herda a combinacao da regra anterior (operacao, UFs, regime e contraparte) e nao pode troca-la; para outra combinacao, crie uma regra nova.';
const yieldLoop = () => new Promise<void>((resolve) => setImmediate(resolve));
/** Nota recebida sem protocolo so e completada por XML autorizado da mesma chave e do mesmo emitente; autorizado nunca e sobrescrito. */
const canPromote = (existingStatus: unknown, existingIssuer: unknown, d: Pick<NewDocument, 'origin' | 'status' | 'issuerDocument' | 'authorizationProtocol'>) =>
  existingStatus === 'RECEBIDA_NAO_AUTORIZADA' && d.origin === 'XML_IMPORTADO' && d.status === 'AUTORIZADA' && Boolean(d.authorizationProtocol)
  && Boolean(existingIssuer) && String(existingIssuer) === d.issuerDocument;

const FOREIGN_ISSUER_422 = 'Esta nota foi emitida por outro CNPJ/CPF; para a empresa ela e de ENTRADA.';
/** Nota emitida por terceiro (emitente da chave nao e documento da empresa) so e ENTRADA para a empresa. Sem documento da empresa configurado, nao ha como saber: nao valida. */
export function assertDirectionPossible(accessKey: string, direction: FiscalDirection, stores: Iterable<string | null | undefined>): void {
  const own = new Set([...stores].map((x) => digits(x)).filter(Boolean));
  if (!own.size || direction !== 'SAIDA') return;
  const issuer = readFiscalAccessKey(accessKey).parts?.issuerDocument;
  if (issuer && !own.has(digits(issuer))) throw new FiscalError(422, FOREIGN_ISSUER_422);
}
/** Regras da correcao de direcao, as mesmas no PG e na memoria: so nota digitada, sem XML guardado e sem vinculo. */
function assertDirectionFixAllowed(doc: FiscalDocument, to: FiscalDirection, stores: string[]): void {
  if (doc.origin !== 'DIGITADA') throw new FiscalError(409, 'A direcao de documento importado de XML nao pode ser corrigida: ela foi lida do proprio XML.');
  if (doc.hasXml) throw new FiscalError(409, 'Documento com XML guardado nao pode ter a direcao corrigida.');
  if (doc.linkedAssetId || doc.linkedOperationId || doc.assetKind || doc.assetId) throw new FiscalError(409, 'Documento vinculado a bem ou operacao nao pode ter a direcao corrigida.');
  if (doc.direction === to) throw new FiscalError(422, `O documento ja esta como ${doc.direction}: informe a outra direcao.`);
  assertDirectionPossible(doc.accessKey, to, stores);
}
const DIRECTION_AUDIT = 'FISCAL_DOCUMENT_DIRECTION_CORRECTED';

export function createPgFiscalRepo(pool: PgPoolLike, empresaId: number): FiscalRepo {
  const tx = <T>(fn: (c: PgClientLike) => Promise<T>) => withTenantContext(pool, empresaId, fn);
  const getRuleTx = async (c: PgClientLike, id: string, lock = false) => {
    const r = await c.query(`SELECT ${RULE_COLS} FROM frotas.fiscal_rule_matrix WHERE empresa_id = $1 AND id = $2 ${lock ? 'FOR UPDATE' : ''}`, [empresaId, id]);
    return r.rows[0] ? ruleFromRow(r.rows[0] as Record<string, unknown>) : null;
  };
  return {
    insertDocument: (d, xml, opts) => tx(async (c) => {
      const id = newId('fdoc');
      const k = d.keyParts;
      const ins = await c.query(
        `INSERT INTO frotas.fiscal_documents (id, empresa_id, access_key, direction, fiscal_operation_type, status, origin, key_uf_code, key_year_month,
           key_issuer_document, key_model, key_series, key_number, issuer_document, issuer_name, recipient_document, recipient_name, doc_series, doc_number,
           issued_at, total_value_cents, authorization_protocol, stock_vehicle_id, operation_id, asset_kind, asset_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)
         ON CONFLICT (empresa_id, access_key) DO NOTHING RETURNING id`,
        [id, empresaId, d.accessKey, d.direction, d.operationType, d.status, d.origin, k?.uf ?? null, k?.ym ?? null, k?.issuer ?? null, k?.model ?? null,
          k?.series ?? null, k?.number ?? null, d.issuerDocument, d.issuerName, d.recipientDocument, d.recipientName, d.series, d.number, d.issuedAt,
          d.totalValueCents, d.authorizationProtocol, d.linkedAssetId, d.linkedOperationId, d.assetKind, d.assetId, d.createdBy],
      );
      if (ins.rows.length === 0) {
        const ex = await c.query(`SELECT d.id, d.origin, d.stock_vehicle_id, d.operation_id, d.direction, d.status, d.issuer_document,
             EXISTS (SELECT 1 FROM frotas.fiscal_document_xml x WHERE x.empresa_id = d.empresa_id AND x.fiscal_document_id = d.id) AS has_xml
           FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.access_key = $2 FOR UPDATE OF d`, [empresaId, d.accessKey]);
        const row = ex.rows[0] as Record<string, unknown> | undefined;
        // D (G6): XML de nota ja DIGITADA e sem XML enriquece so campos fora da identidade; o gatilho da 011 protege o resto
        if (row && xml && d.origin === 'XML_IMPORTADO' && row.origin === 'DIGITADA' && !row.has_xml) {
          await c.query(
            `UPDATE frotas.fiscal_documents SET issuer_document = $3, issuer_name = $4, recipient_document = $5, recipient_name = $6, total_value_cents = $7,
               issued_at = $8, authorization_protocol = $9, status = $10 WHERE empresa_id = $1 AND id = $2`,
            [empresaId, String(row.id), d.issuerDocument, d.issuerName, d.recipientDocument, d.recipientName, d.totalValueCents, d.issuedAt, d.authorizationProtocol, d.status],
          );
          await c.query(
            `INSERT INTO frotas.fiscal_document_xml (id, empresa_id, fiscal_document_id, xml_content, xml_sha256, imported_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
            [newId('fxml'), empresaId, String(row.id), xml.content, xml.sha, d.createdBy],
          );
          const up = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2`, [empresaId, String(row.id)]);
          return { created: false, existingId: String(row.id), enriched: true, doc: docFromRow(up.rows[0] as Record<string, unknown>) };
        }
        // nota recebida sem protocolo completada pelo XML autorizado (linha ja travada acima: o segundo import simultaneo ja a ve AUTORIZADA):
        // so campos fora da identidade (valor, data, partes, numero, protocolo, situacao); o XML novo e ACRESCENTADO (a tabela so aceita INSERT)
        if (row && xml && canPromote(row.status, row.issuer_document, d)) {
          await c.query(`UPDATE frotas.fiscal_documents SET total_value_cents = $3, issued_at = $4, issuer_name = $5, recipient_document = $6, recipient_name = $7,
               doc_series = $8, doc_number = $9, authorization_protocol = $10, status = $11 WHERE empresa_id = $1 AND id = $2 AND status = 'RECEBIDA_NAO_AUTORIZADA'`,
            [empresaId, String(row.id), d.totalValueCents, d.issuedAt, d.issuerName, d.recipientDocument, d.recipientName, d.series, d.number, d.authorizationProtocol, d.status]);
          await c.query(
            `INSERT INTO frotas.fiscal_document_xml (id, empresa_id, fiscal_document_id, xml_content, xml_sha256, imported_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
            [newId('fxml'), empresaId, String(row.id), xml.content, xml.sha, d.createdBy],
          );
          const up = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2`, [empresaId, String(row.id)]);
          return { created: false, existingId: String(row.id), enriched: false, promoted: true, doc: docFromRow(up.rows[0] as Record<string, unknown>) };
        }
        // nota declarada antes da operacao: completa o vinculo vazio SEM mudar a identidade, e so se a direcao for a mesma; senao nada e escrito
        const wantsLink = Boolean(row) && (opts?.completeLinks ?? true) && !row!.stock_vehicle_id && !row!.operation_id && Boolean(d.linkedAssetId || d.linkedOperationId) && d.origin === 'DIGITADA';
        if (wantsLink && row!.direction && String(row!.direction) !== d.direction) {
          return { created: false, existingId: String(row!.id), enriched: false, doc: null, directionMismatch: true, existingDirection: String(row!.direction) as FiscalDirection };
        }
        if (wantsLink) {
          await c.query(`UPDATE frotas.fiscal_documents SET stock_vehicle_id = $3, operation_id = $4 WHERE empresa_id = $1 AND id = $2`,
            [empresaId, String(row!.id), d.linkedAssetId, d.linkedOperationId]);
        }
        return { created: false, existingId: String(row?.id), enriched: false, doc: null, existingDirection: row?.direction ? String(row.direction) as FiscalDirection : null };
      }
      if (xml) {
        await c.query(
          `INSERT INTO frotas.fiscal_document_xml (id, empresa_id, fiscal_document_id, xml_content, xml_sha256, imported_by_user_id) VALUES ($1,$2,$3,$4,$5,$6)`,
          [newId('fxml'), empresaId, id, xml.content, xml.sha, d.createdBy],
        );
      }
      const r = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2`, [empresaId, id]);
      return { created: true, existingId: null, enriched: false, doc: docFromRow(r.rows[0] as Record<string, unknown>) };
    }),
    getDocument: (id) => tx(async (c) => {
      const r = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2`, [empresaId, id]);
      return r.rows[0] ? docFromRow(r.rows[0] as Record<string, unknown>) : null;
    }),
    listDocuments: (f) => tx(async (c) => {
      const where = ['d.empresa_id = $1']; const p: unknown[] = [empresaId];
      // assetId olha o vinculo legado e o generico; com assetKind, o par (kind, id) do generico
      if (f.assetId && f.assetKind) { p.push(f.assetKind, f.assetId); where.push(`d.asset_kind = $${p.length - 1} AND d.asset_id = $${p.length}`); }
      else if (f.assetId) { p.push(f.assetId); where.push(`(d.stock_vehicle_id = $${p.length} OR d.asset_id = $${p.length})`); }
      if (f.direction) { p.push(f.direction); where.push(`d.direction = $${p.length}`); }
      if (f.model) { p.push(f.model); where.push(`d.key_model = $${p.length}`); }
      const w = where.join(' AND ');
      const cnt = await c.query(`SELECT count(*)::int AS n FROM frotas.fiscal_documents d WHERE ${w}`, p);
      const r = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE ${w} ORDER BY d.created_at DESC, d.id LIMIT ${f.limit} OFFSET ${f.offset}`, p);
      return { total: Number((cnt.rows[0] as { n?: number })?.n ?? 0), items: r.rows.map((x) => docFromRow(x as Record<string, unknown>)) };
    }),
    setLinks: (id, l) => tx(async (c) => {
      const u = await c.query(`UPDATE frotas.fiscal_documents SET stock_vehicle_id = $3, operation_id = $4 WHERE empresa_id = $1 AND id = $2 RETURNING id`, [empresaId, id, l.assetId, l.operationId]);
      if (!u.rows.length) return null;
      const r = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2`, [empresaId, id]);
      return docFromRow(r.rows[0] as Record<string, unknown>);
    }),
    setDirection: (id, p) => tx(async (c) => {
      // linha travada ANTES de conferir as regras: XML ou vinculo que chegue em paralelo espera e e visto
      const cur = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2 FOR UPDATE OF d`, [empresaId, id]);
      if (!cur.rows[0]) return null;
      const doc = docFromRow(cur.rows[0] as Record<string, unknown>);
      assertDirectionFixAllowed(doc, p.direction, p.storeDocuments);
      await c.query(`SELECT set_config('app.fiscal_direction_fix', 'on', true)`);
      const upd = await c.query(`UPDATE frotas.fiscal_documents SET direction = $3 WHERE empresa_id = $1 AND id = $2 RETURNING id`, [empresaId, id, p.direction]);
      if (!upd.rows.length) throw new FiscalError(409, 'Nao foi possivel corrigir a direcao: o documento mudou. Tente novamente.');
      await appendWormEventTx(c, empresaId, { actorUserId: p.actor, action: DIRECTION_AUDIT, entityType: WORM_DOC_ENTITY, entityId: id,
        payload: { documentId: id, previousDirection: doc.direction, newDirection: p.direction, reason: p.reason } });
      const r = await c.query(`SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1 AND d.id = $2`, [empresaId, id]);
      return docFromRow(r.rows[0] as Record<string, unknown>);
    }),
    reconciliationDocuments: (f) => tx(async (c) => {
      const r = await c.query(
        `SELECT ${DOC_COLS} FROM frotas.fiscal_documents d WHERE d.empresa_id = $1
           AND (d.operation_id = ANY($2) OR d.access_key = ANY($3) OR d.stock_vehicle_id = ANY($4)) ORDER BY d.created_at, d.id LIMIT ${RECONCILIATION_MAX_DOCS}`,
        [empresaId, f.operationIds, f.accessKeys, f.assetIds],
      );
      return r.rows.map((x) => docFromRow(x as Record<string, unknown>));
    }),
    chassisFor: async (ids) => {
      if (!ids.length) return new Map<string, string>();
      const r = await tx((c) => c.query(
        // o mais recente por ultimo: o XML autorizado que completou uma nota recebida prevalece no mapa
        `SELECT fiscal_document_id, xml_content FROM frotas.fiscal_document_xml WHERE empresa_id = $1 AND fiscal_document_id = ANY($2) ORDER BY imported_at, id LIMIT ${RECONCILIATION_MAX_DOCS * 2}`,
        [empresaId, ids.slice(0, RECONCILIATION_MAX_DOCS)],
      ));
      // o parse (sincrono) roda FORA da transacao, cedendo o loop a cada XML
      return chassisMap((r.rows as Array<Record<string, unknown>>).map((x) => [String(x.fiscal_document_id), String(x.xml_content)] as [string, string]));
    },
    insertRule: (r) => tx(async (c) => {
      try {
        await c.query(
          `INSERT INTO frotas.fiscal_rule_matrix (id, empresa_id, fiscal_operation_type, origin_uf, destination_uf, tax_regime, counterparty_type, cfop, icms_cst,
             icms_csosn, notes, version, previous_rule_id, valid_from, valid_to, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [r.id, empresaId, r.operationType, r.originUf, r.destinationUf, r.taxRegime, r.counterpartyType, r.cfop, r.icmsCst, r.icmsCsosn, r.notes, r.version,
            r.previousRuleId, r.validFrom, r.validTo, r.actor],
        );
      } catch (e) { if (isUnique(e)) return 'CONFLITO' as const; throw e; }
      return (await getRuleTx(c, r.id))!;
    }),
    getRule: (id) => tx((c) => getRuleTx(c, id)),
    listRules: (f) => tx(async (c) => {
      const p: unknown[] = [empresaId]; let w = 'empresa_id = $1';
      if (f.status) { p.push(f.status); w += ` AND status = $${p.length}`; }
      const cnt = await c.query(`SELECT count(*)::int AS n FROM frotas.fiscal_rule_matrix WHERE ${w}`, p);
      const r = await c.query(`SELECT ${RULE_COLS} FROM frotas.fiscal_rule_matrix WHERE ${w} ORDER BY created_at DESC, id LIMIT ${f.limit} OFFSET ${f.offset}`, p);
      return { total: Number((cnt.rows[0] as { n?: number })?.n ?? 0), items: r.rows.map((x) => ruleFromRow(x as Record<string, unknown>)) };
    }),
    maxVersion: (k) => tx(async (c) => {
      const r = await c.query(
        `SELECT COALESCE(max(version), 0)::int AS v FROM frotas.fiscal_rule_matrix WHERE empresa_id = $1 AND fiscal_operation_type = $2 AND origin_uf = $3
           AND destination_uf = $4 AND tax_regime = $5 AND counterparty_type = $6`,
        [empresaId, k.operationType, k.originUf, k.destinationUf, k.taxRegime, k.counterpartyType],
      );
      return Number((r.rows[0] as { v?: number })?.v ?? 0);
    }),
    updateDraft: (id, f) => tx(async (c) => {
      try {
        await c.query(
          `UPDATE frotas.fiscal_rule_matrix SET fiscal_operation_type=$3, origin_uf=$4, destination_uf=$5, tax_regime=$6, counterparty_type=$7, cfop=$8, icms_cst=$9,
             icms_csosn=$10, notes=$11, valid_from=$12, valid_to=$13, updated_at = NOW() WHERE empresa_id = $1 AND id = $2 AND status = 'RASCUNHO'`,
          [empresaId, id, f.operationType, f.originUf, f.destinationUf, f.taxRegime, f.counterpartyType, f.cfop, f.icmsCst, f.icmsCsosn, f.notes, f.validFrom, f.validTo],
        );
      } catch (e) { if (isUnique(e)) return 'CONFLITO' as const; throw e; }
      return (await getRuleTx(c, id))!;
    }),
    approve: (id, p) => tx(async (c) => {
      // a situacao e conferida DENTRO da transacao, com a linha travada
      const rule = await getRuleTx(c, id, true);
      if (!rule || rule.status !== 'RASCUNHO') throw new FiscalError(409, 'So rascunho pode ser aprovado.');
      // serializa aprovacoes da MESMA combinacao do mesmo tenant: a checagem de choque abaixo so enxerga regras ja commitadas
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))',
        [[empresaId, rule.operationType, rule.originUf, rule.destinationUf, rule.taxRegime, rule.counterpartyType].join('|')]);
      let closingPrevId: string | null = null;
      if (rule.previousRuleId) {
        const prev = await getRuleTx(c, rule.previousRuleId, true);
        // a nova versao so substitui regra da MESMA combinacao: senao aprovar encerraria uma regra sem relacao
        if (prev && !sameCombo(prev, rule)) throw new FiscalError(409, COMBO_CHANGED_409);
        if (prev && prev.status === 'APROVADA' && !prev.validTo) closingPrevId = prev.id;
      }
      // vigencia sobreposta com outra regra aprovada da mesma combinacao (exceto a anterior que esta sendo encerrada)
      const clash = await c.query(
        `SELECT id FROM frotas.fiscal_rule_matrix WHERE empresa_id = $1 AND id <> $2 AND status = 'APROVADA' AND fiscal_operation_type = $3 AND origin_uf = $4
           AND destination_uf = $5 AND tax_regime = $6 AND counterparty_type = $7 AND ($8::text IS NULL OR id <> $8::text)
           AND valid_from <= COALESCE($9::date, '9999-12-31'::date) AND COALESCE(valid_to, '9999-12-31'::date) >= $10::date LIMIT 1 FOR UPDATE`,
        [empresaId, id, rule.operationType, rule.originUf, rule.destinationUf, rule.taxRegime, rule.counterpartyType, closingPrevId, rule.validTo, p.validFrom],
      );
      if (clash.rows.length) throw new FiscalError(409, CONFLICT_409);
      if (closingPrevId) {
        await c.query(`UPDATE frotas.fiscal_rule_matrix SET valid_to = $3, updated_at = NOW() WHERE empresa_id = $1 AND id = $2`, [empresaId, closingPrevId, addDays(p.validFrom, -1)]);
      }
      let upd;
      try {
        upd = await c.query(
          `UPDATE frotas.fiscal_rule_matrix SET status = 'APROVADA', accountant_name = $3, accountant_registration = $4, approved_by_user_id = $5, approved_at = NOW(),
             valid_from = $6, updated_at = NOW() WHERE empresa_id = $1 AND id = $2 AND status = 'RASCUNHO' RETURNING id`,
          [empresaId, id, p.accountantName, p.accountantRegistration, p.actor, p.validFrom],
        );
      } catch (e) {
        if (isUnique(e)) throw new FiscalError(409, 'Ja existe regra aprovada e aberta para esta combinacao. Crie uma nova versao a partir dela.');
        throw e;
      }
      // nada atualizado = nao houve aprovacao: nao grava evidencia (WORM) falsa
      if (!upd.rows.length) throw new FiscalError(409, 'So rascunho pode ser aprovado.');
      await appendWormEventTx(c, empresaId, { actorUserId: p.actor, action: 'FISCAL_RULE_APPROVED', entityType: WORM_ENTITY, entityId: id,
        payload: { ruleId: id, version: rule.version, operationType: rule.operationType, validFrom: p.validFrom } });
      return (await getRuleTx(c, id))!;
    }),
    revoke: (id, p) => tx(async (c) => {
      const rule = await getRuleTx(c, id, true);
      if (!rule || rule.status !== 'APROVADA') throw new FiscalError(409, 'So regra aprovada pode ser revogada.');
      const upd = await c.query(`UPDATE frotas.fiscal_rule_matrix SET status = 'REVOGADA', revoked_by_user_id = $3, revoked_at = NOW(), revocation_reason = $4, updated_at = NOW()
                      WHERE empresa_id = $1 AND id = $2 AND status = 'APROVADA' RETURNING id`, [empresaId, id, p.actor, p.reason]);
      if (!upd.rows.length) throw new FiscalError(409, 'So regra aprovada pode ser revogada.');
      await appendWormEventTx(c, empresaId, { actorUserId: p.actor, action: 'FISCAL_RULE_REVOKED', entityType: WORM_ENTITY, entityId: id, payload: { ruleId: id } });
      return (await getRuleTx(c, id))!;
    }),
    resolve: (k, today) => tx(async (c) => {
      const r = await c.query(
        `SELECT ${RULE_COLS} FROM frotas.fiscal_rule_matrix WHERE empresa_id = $1 AND status = 'APROVADA' AND fiscal_operation_type = $2 AND origin_uf = $3
           AND destination_uf = $4 AND tax_regime = $5 AND counterparty_type = $6 AND valid_from <= $7::date AND (valid_to IS NULL OR valid_to >= $7::date)
          ORDER BY version DESC LIMIT 1`,
        [empresaId, k.operationType, k.originUf, k.destinationUf, k.taxRegime, k.counterpartyType, today],
      );
      return r.rows[0] ? ruleFromRow(r.rows[0] as Record<string, unknown>) : null;
    }),
    typesWithApprovedRule: (types, today) => tx(async (c) => {
      if (!types.length) return new Set<string>();
      const r = await c.query(
        `SELECT DISTINCT fiscal_operation_type FROM frotas.fiscal_rule_matrix WHERE empresa_id = $1 AND status = 'APROVADA' AND fiscal_operation_type = ANY($2)
           AND valid_from <= $3::date AND (valid_to IS NULL OR valid_to >= $3::date)`,
        [empresaId, types, today],
      );
      return new Set((r.rows as Array<Record<string, unknown>>).map((x) => String(x.fiscal_operation_type)));
    }),
  };
}

export interface LocalFiscalStore {
  docs: Map<string, FiscalDocument[]>;
  xml: Map<string, Array<{ docId: string; content: string; sha: string }>>;
  rules: Map<string, FiscalRule[]>;
  worm: Array<{ tenantId: string; action: string; entityId: string; payload: unknown }>;
}
export function createInMemoryFiscalStore(): LocalFiscalStore {
  return { docs: new Map(), xml: new Map(), rules: new Map(), worm: [] };
}
const list = <T>(m: Map<string, T[]>, k: string): T[] => { if (!m.has(k)) m.set(k, []); return m.get(k)!; };
const sameCombo = (a: Combo, b: Combo) => a.operationType === b.operationType && a.originUf === b.originUf && a.destinationUf === b.destinationUf && a.taxRegime === b.taxRegime && a.counterpartyType === b.counterpartyType;

export function createLocalFiscalRepo(store: LocalFiscalStore, tenantId: string): FiscalRepo {
  const docs = () => list(store.docs, tenantId);
  const rules = () => list(store.rules, tenantId);
  const withXml = (d: FiscalDocument) => ({ ...d, hasXml: list(store.xml, tenantId).some((x) => x.docId === d.id) });
  const byId = (id: string) => rules().find((r) => r.id === id) ?? null;
  const vigente = (r: FiscalRule, today: string) => r.status === 'APROVADA' && r.validFrom !== null && r.validFrom <= today && (!r.validTo || r.validTo >= today);
  return {
    async insertDocument(d, xml, opts) {
      const ex = docs().find((x) => x.accessKey === d.accessKey);
      if (ex) {
        if (xml && d.origin === 'XML_IMPORTADO' && ex.origin === 'DIGITADA' && !withXml(ex).hasXml) {
          Object.assign(ex, { issuerDocument: d.issuerDocument, issuerName: d.issuerName, recipientDocument: d.recipientDocument, recipientName: d.recipientName,
            totalValueCents: d.totalValueCents, issuedAt: d.issuedAt, authorizationProtocol: d.authorizationProtocol, status: d.status, updatedAt: nowIso() });
          list(store.xml, tenantId).push({ docId: ex.id, content: xml.content, sha: xml.sha });
          return { created: false, existingId: ex.id, enriched: true, doc: withXml(ex) };
        }
        if (xml && canPromote(ex.status, ex.issuerDocument, d)) {
          Object.assign(ex, { totalValueCents: d.totalValueCents, issuedAt: d.issuedAt, issuerName: d.issuerName, recipientDocument: d.recipientDocument, recipientName: d.recipientName,
            series: d.series, number: d.number, authorizationProtocol: d.authorizationProtocol, status: d.status, updatedAt: nowIso() });
          list(store.xml, tenantId).push({ docId: ex.id, content: xml.content, sha: xml.sha });
          return { created: false, existingId: ex.id, enriched: false, promoted: true, doc: withXml(ex) };
        }
        const wantsLink = (opts?.completeLinks ?? true) && !ex.linkedAssetId && !ex.linkedOperationId && Boolean(d.linkedAssetId || d.linkedOperationId) && d.origin === 'DIGITADA';
        if (wantsLink && ex.direction !== d.direction) return { created: false, existingId: ex.id, enriched: false, doc: null, directionMismatch: true, existingDirection: ex.direction };
        if (wantsLink) { ex.linkedAssetId = d.linkedAssetId; ex.linkedOperationId = d.linkedOperationId; }
        return { created: false, existingId: ex.id, enriched: false, doc: null, existingDirection: ex.direction };
      }
      const t = nowIso();
      const { keyParts: _k, ...rest } = d;
      const doc: FiscalDocument = { ...rest, id: newId('fdoc'), hasXml: false, createdAt: t, updatedAt: t };
      docs().push(doc);
      if (xml) list(store.xml, tenantId).push({ docId: doc.id, content: xml.content, sha: xml.sha });
      return { created: true, existingId: null, enriched: false, doc: withXml(doc) };
    },
    async getDocument(id) { const d = docs().find((x) => x.id === id); return d ? withXml(d) : null; },
    async listDocuments(f) {
      const all = docs().filter((d) => (!f.assetId || (f.assetKind ? d.assetKind === f.assetKind && d.assetId === f.assetId : d.linkedAssetId === f.assetId || d.assetId === f.assetId)) && (!f.direction || d.direction === f.direction) && (!f.model || d.model === f.model))
        .sort((a, b) => (a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.id < b.id ? -1 : 1));
      return { total: all.length, items: all.slice(f.offset, f.offset + f.limit).map(withXml) };
    },
    async setLinks(id, l) {
      const d = docs().find((x) => x.id === id);
      if (!d) return null;
      d.linkedAssetId = l.assetId; d.linkedOperationId = l.operationId; d.updatedAt = nowIso();
      return withXml(d);
    },
    async setDirection(id, p) {
      const d = docs().find((x) => x.id === id);
      if (!d) return null;
      assertDirectionFixAllowed(withXml(d), p.direction, p.storeDocuments);
      store.worm.push({ tenantId, action: DIRECTION_AUDIT, entityId: id, payload: { documentId: id, previousDirection: d.direction, newDirection: p.direction, reason: p.reason } });
      d.direction = p.direction; d.updatedAt = nowIso();
      return withXml(d);
    },
    async reconciliationDocuments(f) {
      return docs().filter((d) => (d.linkedOperationId && f.operationIds.includes(d.linkedOperationId)) || f.accessKeys.includes(d.accessKey)
        || (d.linkedAssetId && f.assetIds.includes(d.linkedAssetId))).slice(0, RECONCILIATION_MAX_DOCS).map(withXml);
    },
    async chassisFor(ids) {
      const want = new Set(ids.slice(0, RECONCILIATION_MAX_DOCS));
      // ordem de insercao: o XML mais recente prevalece no mapa
      return chassisMap(list(store.xml, tenantId).filter((x) => want.has(x.docId)).map((x) => [x.docId, x.content] as [string, string]));
    },
    async insertRule(r) {
      if (rules().some((x) => sameCombo(x, r) && x.version === r.version)) return 'CONFLITO';
      const t = nowIso();
      const rule: FiscalRule = { id: r.id, operationType: r.operationType, originUf: r.originUf, destinationUf: r.destinationUf, taxRegime: r.taxRegime,
        counterpartyType: r.counterpartyType, cfop: r.cfop, icmsCst: r.icmsCst, icmsCsosn: r.icmsCsosn, notes: r.notes, version: r.version,
        previousRuleId: r.previousRuleId, validFrom: r.validFrom, validTo: r.validTo, status: 'RASCUNHO', accountantName: null, accountantRegistration: null,
        approvedByUserId: null, approvedAt: null, revokedByUserId: null, revokedAt: null, revocationReason: null, createdByUserId: r.actor, createdAt: t, updatedAt: t };
      rules().push(rule);
      return { ...rule };
    },
    async getRule(id) { const r = byId(id); return r ? { ...r } : null; },
    async listRules(f) {
      const all = rules().filter((r) => !f.status || r.status === f.status).sort((a, b) => (a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.id < b.id ? -1 : 1));
      return { total: all.length, items: all.slice(f.offset, f.offset + f.limit).map((r) => ({ ...r })) };
    },
    async maxVersion(c) { return Math.max(0, ...rules().filter((r) => sameCombo(r, c)).map((r) => r.version)); },
    async updateDraft(id, f) {
      const r = byId(id)!;
      if (rules().some((x) => x.id !== id && sameCombo(x, f) && x.version === r.version)) return 'CONFLITO';
      Object.assign(r, f, { updatedAt: nowIso() });
      return { ...r };
    },
    async approve(id, p) {
      const r = byId(id)!;
      const prev = r.previousRuleId ? byId(r.previousRuleId) : null;
      if (prev && !sameCombo(prev, r)) throw new FiscalError(409, COMBO_CHANGED_409);
      const closingPrev = prev && prev.status === 'APROVADA' && !prev.validTo ? prev : null;
      if (rules().some((x) => x.id !== id && sameCombo(x, r) && x.status === 'APROVADA' && x.id !== closingPrev?.id && rangesOverlap(p.validFrom, r.validTo, x.validFrom, x.validTo))) {
        throw new FiscalError(409, CONFLICT_409);
      }
      if (closingPrev) closingPrev.validTo = addDays(p.validFrom, -1);
      Object.assign(r, { status: 'APROVADA', accountantName: p.accountantName, accountantRegistration: p.accountantRegistration, approvedByUserId: p.actor,
        approvedAt: nowIso(), validFrom: p.validFrom, updatedAt: nowIso() });
      store.worm.push({ tenantId, action: 'FISCAL_RULE_APPROVED', entityId: id, payload: { ruleId: id, version: r.version, operationType: r.operationType, validFrom: p.validFrom } });
      return { ...r };
    },
    async revoke(id, p) {
      const r = byId(id)!;
      Object.assign(r, { status: 'REVOGADA', revokedByUserId: p.actor, revokedAt: nowIso(), revocationReason: p.reason, updatedAt: nowIso() });
      store.worm.push({ tenantId, action: 'FISCAL_RULE_REVOKED', entityId: id, payload: { ruleId: id } });
      return { ...r };
    },
    async resolve(c, today) {
      const r = rules().filter((x) => sameCombo(x, c) && vigente(x, today)).sort((a, b) => b.version - a.version)[0];
      return r ? { ...r } : null;
    },
    async typesWithApprovedRule(types, today) {
      return new Set(rules().filter((r) => types.includes(r.operationType) && vigente(r, today)).map((r) => r.operationType));
    },
  };
}

async function chassisMap(entries: Array<[string, string]>): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (const [id, xml] of entries) {
    await yieldLoop();
    try { const c = readFiscalXml(xml).chassi; if (c) m.set(id, c); } catch { /* XML ja aceito na entrada; falha de leitura = sem dado */ }
  }
  return m;
}

/** Documento declarado so pela chave (usado pelo adaptador do nicho): ON CONFLICT DO NOTHING; completa vinculo vazio. */
export async function insertDeclaredDocument(repo: FiscalRepo, input: { accessKey: string; direction: FiscalDirection; actor: string; assetId: string | null; operationId: string | null }): Promise<void> {
  const r = await repo.insertDocument(buildDigitada({ accessKey: digits(input.accessKey), direction: input.direction, operationType: null, actor: input.actor, assetId: input.assetId, operationId: input.operationId }), null);
  if (r.directionMismatch) throw new FiscalError(409, 'Esta chave de acesso ja esta cadastrada com outra direcao (entrada ou saida); o vinculo nao foi gravado.', { documentoExistenteId: r.existingId });
}

function keyPartsOf(key: string): NewDocument['keyParts'] {
  const p = readFiscalAccessKey(key).parts;
  return p ? { uf: p.ufCode, ym: p.yearMonth, issuer: p.issuerDocument, model: p.model, series: p.series, number: p.number } : null;
}
function buildDigitada(i: { accessKey: string; direction: FiscalDirection; operationType: string | null; actor: string; assetId: string | null; operationId: string | null; number?: number | null; series?: number | null; assetKind?: string | null; assetId2?: string | null }): NewDocument {
  const keyParts = keyPartsOf(i.accessKey);
  return { accessKey: i.accessKey, model: keyParts?.model ?? null, direction: i.direction, operationType: i.operationType, status: null, origin: 'DIGITADA', issuerDocument: null, issuerName: null,
    recipientDocument: null, recipientName: null, series: i.series ?? null, number: i.number ?? null, issuedAt: null, totalValueCents: null, authorizationProtocol: null,
    linkedAssetId: i.assetId, linkedOperationId: i.operationId, assetKind: i.assetKind ?? null, assetId: i.assetId2 ?? null, createdBy: i.actor, keyParts };
}

// ---------------------------------------------------------------------------
// Achados estruturais (G3) do documento
// ---------------------------------------------------------------------------
export function documentFindings(doc: Pick<FiscalDocument, 'accessKey' | 'number' | 'series' | 'operationType' | 'issuerDocument' | 'recipientDocument'>, storeDocument: string | null): NfeRuleFinding[] {
  const out: NfeRuleFinding[] = [];
  if (doc.number !== null || doc.series !== null) {
    out.push(...checkNumberAndSeriesMatchKey({ accessKey: doc.accessKey, series: doc.series, number: doc.number }).filter((f) => f.severidade !== 'SEM_DADO'));
  }
  // coerencia de emitente por tipo de operacao: regra da NF-e (modelo 55)
  if (fiscalKeyModel(doc.accessKey) === '55' && doc.operationType && getFiscalOperationType(doc.operationType)) {
    const keyIssuer = readFiscalAccessKey(doc.accessKey).parts?.issuerDocument ?? null;
    const counterparty = storeDocument && keyIssuer === storeDocument ? doc.recipientDocument : keyIssuer;
    out.push(...checkIssuerCoherence({ operationTypeId: doc.operationType, accessKey: doc.accessKey, storeDocument, counterpartyDocument: counterparty }));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Despachante
// ---------------------------------------------------------------------------
export interface FiscalRouteContext {
  method: string;
  pathname: string;
  query: URLSearchParams;
  actor: { id: string; role: string | undefined };
  storeDocument: string | null;
  /** Todos os CNPJs da empresa (matriz + filiais); vazio/ausente = so `storeDocument`. */
  storeDocuments?: string[];
  repo: FiscalRepo;
  /** Quando o nicho tem bens/operacoes a vincular; ausente = documento sem vinculo. */
  port: FiscalNichePort | null;
  readBody: () => Promise<Record<string, unknown>>;
  send: (status: number, body: unknown) => void;
}
const PREFIX = '/api/v1/fiscal/';
const WRITERS = ['ADMIN', 'FLEET_MANAGER'] as const;

function parsePage(q: URLSearchParams, def: number, max: number) {
  const page = q.get('page') === null ? 1 : Number(q.get('page'));
  const pageSize = q.get('pageSize') === null ? def : Number(q.get('pageSize'));
  if (!Number.isSafeInteger(page) || page < 1) throw new FiscalError(400, 'page deve ser um inteiro maior ou igual a 1.');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > max) throw new FiscalError(400, `pageSize deve ser um inteiro entre 1 e ${max}.`);
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(offset)) throw new FiscalError(400, 'page fora do intervalo permitido.');
  return { page, pageSize, offset };
}
const paged = <T>(r: { total: number; items: T[] }, page: number, pageSize: number) => ({ page, pageSize, total: r.total, totalPages: Math.ceil(r.total / pageSize), items: r.items });

function parseRuleFields(body: Record<string, unknown>, base: Partial<RuleFields> = {}): RuleFields {
  const pick = <K extends keyof RuleFields>(k: K): unknown => (k in body ? body[k] : base[k]);
  const operationType = str(pick('operationType'));
  if (!operationType || operationType.length > 60) throw new FiscalError(422, 'Informe o tipo de operacao fiscal (texto de ate 60 caracteres).');
  const uf = (k: 'originUf' | 'destinationUf', label: string) => {
    const v = str(pick(k))?.toUpperCase() ?? '';
    if (!Object.values(NFE_KEY_UF_CODES).includes(v)) throw new FiscalError(422, `${label} deve ser uma sigla de UF valida.`);
    return v;
  };
  const originUf = uf('originUf', 'UF de origem'), destinationUf = uf('destinationUf', 'UF de destino');
  const taxRegime = str(pick('taxRegime'));
  if (!taxRegime || !REGIMES.includes(taxRegime)) throw new FiscalError(422, `Regime tributario deve ser um de: ${REGIMES.join(', ')}.`);
  const counterpartyType = str(pick('counterpartyType'))?.toUpperCase();
  if (!counterpartyType || counterpartyType.length > 30) throw new FiscalError(422, 'Informe o tipo de contraparte (ex.: PF ou PJ).');
  const code = (k: 'cfop' | 'icmsCst' | 'icmsCsosn', re: RegExp, label: string) => {
    const v = pick(k);
    if (v === null || v === undefined || v === '') return null;
    if (typeof v !== 'string' || !re.test(v.trim())) throw new FiscalError(422, `${label} em formato invalido.`);
    return v.trim();
  };
  const validFrom = parseDateOnly(pick('validFrom'), 'Inicio da vigencia'), validTo = parseDateOnly(pick('validTo'), 'Fim da vigencia');
  if (validTo && (!validFrom || validTo < validFrom)) throw new FiscalError(422, 'O fim da vigencia exige inicio e nao pode ser anterior a ele.');
  const notes = pick('notes');
  return { operationType, originUf, destinationUf, taxRegime, counterpartyType, cfop: code('cfop', /^\d{4}$/, 'CFOP'), icmsCst: code('icmsCst', /^\d{2}$/, 'CST'),
    icmsCsosn: code('icmsCsosn', /^\d{3}$/, 'CSOSN'), notes: typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 2000) : null, validFrom, validTo };
}
const comboOf = (r: Combo): Combo => ({ operationType: r.operationType, originUf: r.originUf, destinationUf: r.destinationUf, taxRegime: r.taxRegime, counterpartyType: r.counterpartyType });
const deny = (ctx: FiscalRouteContext, a: { ok: boolean; statusCode?: number; error?: string }) => {
  if (a.ok) return false;
  ctx.send(a.statusCode ?? 403, { error: a.error });
  return true;
};
function parseNewDocFields(body: Record<string, unknown>) {
  const operationType = body.operationType === undefined || body.operationType === null ? null : str(body.operationType);
  if (body.operationType !== undefined && body.operationType !== null && (!operationType || operationType.length > 60)) throw new FiscalError(422, 'Tipo de operacao fiscal deve ser um texto de ate 60 caracteres.');
  return { operationType, assetId: str(body.assetId), operationId: str(body.operationId) };
}
/** assetKind + assetId (012): ambos ou nenhum. assetId sozinho segue como o vinculo legado do nicho (stock_vehicle_id). */
function parseGenericAsset(body: Record<string, unknown>): { kind: string; id: string } | null {
  const hasKind = body.assetKind !== undefined && body.assetKind !== null;
  if (!hasKind) return null;
  const kind = typeof body.assetKind === 'string' ? body.assetKind : '';
  if (!/^[A-Z][A-Z0-9_]{1,23}$/.test(kind)) throw new FiscalError(422, 'assetKind invalido: use letras maiusculas, numeros e _ (2 a 24 caracteres, comecando por letra).');
  const id = str(body.assetId);
  if (!id) throw new FiscalError(422, 'Informe assetKind e assetId juntos: um nao existe sem o outro.');
  if (id.length > 80) throw new FiscalError(422, 'assetId longo demais (maximo de 80 caracteres).');
  return { kind, id };
}
function directionFor(body: Record<string, unknown>, operationType: string | null): FiscalDirection {
  const d = str(body.direction)?.toUpperCase();
  if (d === 'ENTRADA' || d === 'SAIDA') return d;
  if (d) throw new FiscalError(422, 'Direcao deve ser ENTRADA ou SAIDA.');
  const role = getFiscalOperationType(operationType)?.role;
  if (role) return role;
  throw new FiscalError(422, 'Informe a direcao da nota para a loja (ENTRADA ou SAIDA).');
}

/** Um arquivo ruim nao derruba o lote: erro inesperado vira resposta DAQUELE arquivo (42P01 segue para a degradacao do despachante). */
async function importOne(ctx: FiscalRouteContext, file: unknown) {
  try {
    return await importOneUnsafe(ctx, file);
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === '42P01') throw e;
    const name = file && typeof file === 'object' ? str((file as Record<string, unknown>).name) : null;
    const res = (status: number, codigo: string, mensagem: string) => ({ status, body: { arquivo: name, sucesso: false, erro: { codigo, mensagem }, autenticidadeSefazConsultada: false } });
    if (e instanceof FiscalError) return res(e.statusCode, 'ARQUIVO_RECUSADO', e.message);
    if (code === '23505') {
      const dupXml = (e as { constraint?: string })?.constraint === 'uq_fdx_document_sha' || /uq_fdx_document_sha/.test(e instanceof Error ? e.message : '');
      return dupXml ? res(409, 'XML_JA_IMPORTADO', 'Este XML ja foi importado.') : res(409, 'CHAVE_REPETIDA', 'Esta chave de acesso ja esta cadastrada nesta empresa.');
    }
    console.error('[fiscal] falha ao gravar arquivo do lote', code ?? 'sem_codigo');
    return res(500, 'FALHA_AO_GRAVAR', 'Nao foi possivel gravar este arquivo. Nada dele foi gravado; os demais arquivos tem resposta propria.');
  }
}

async function importOneUnsafe(ctx: FiscalRouteContext, file: unknown) {
  const name = file && typeof file === 'object' ? str((file as Record<string, unknown>).name) : null;
  const fail = (status: number, codigo: string, mensagem: string, extra: Record<string, unknown> = {}) => ({
    status, body: { arquivo: name, sucesso: false, erro: { codigo, mensagem }, autenticidadeSefazConsultada: false, ...extra },
  });
  let reading: FiscalXmlReading;
  const xml = file && typeof file === 'object' ? (file as Record<string, unknown>).xml : undefined;
  try { reading = readFiscalXml(xml); } catch (e) {
    if (e instanceof XmlReadError) return fail(e.code === 'XML_GRANDE_DEMAIS' ? 413 : 422, e.code, e.message);
    return fail(422, 'XML_ILEGIVEL', 'Nao foi possivel ler este XML.');
  }
  // pertinencia contra o CONJUNTO de CNPJs da empresa (matriz + filiais)
  const stores = new Set([...(ctx.storeDocuments ?? []), ...(ctx.storeDocument ? [ctx.storeDocument] : [])]);
  if (!stores.size) return fail(422, 'EMPRESA_SEM_CNPJ', 'Nao foi possivel identificar o CNPJ da empresa para conferir o XML.');
  const isStore = (d: string | null | undefined) => Boolean(d) && stores.has(d as string);
  const model = reading.modeloDetectado;
  const isIssuer = isStore(reading.emitente.documento);
  // pertinencia por modelo: NF-e = emitente ou destinatario; CT-e = emitente, remetente, destinatario ou tomador; MDF-e = so emitente
  const isParty = model === '55' ? isStore(reading.destinatario?.documento)
    : model === '57' ? [reading.remetente, reading.destinatario, reading.tomador].some((p) => isStore(p?.documento)) : false;
  if (!isIssuer && !isParty) return fail(422, 'XML_DE_OUTRA_EMPRESA', model === '58'
    ? 'Este MDF-e nao pertence a esta empresa: so aceito MDF-e emitido por ela.'
    : 'Este documento nao pertence a esta empresa: ela nao e emitente nem parte (destinataria, remetente ou tomadora).');
  let direction: FiscalDirection;
  if (model === '55') {
    if (reading.tipoNota === null) return fail(422, 'XML_SEM_TIPO_NOTA', 'A nota nao informa o tipo (entrada ou saida), entao nao da para saber o papel dela para a empresa.');
    direction = isIssuer ? (reading.tipoNota === 1 ? 'SAIDA' : 'ENTRADA') : (reading.tipoNota === 1 ? 'ENTRADA' : 'SAIDA');
  } else direction = isIssuer ? 'SAIDA' : 'ENTRADA';
  const keyReading = readFiscalAccessKey(reading.chave);
  if (!keyReading.structurallyValid) return fail(422, 'CHAVE_INVALIDA', `Chave do documento invalida: ${keyReading.errors.map((x) => x.message).join(' ')}`);
  if (keyReading.parts?.model !== model) return fail(422, 'XML_MODELO_DIVERGE_DA_CHAVE', 'O modelo da chave e diferente do tipo do XML; o arquivo e inconsistente.');
  const base: Pick<FiscalDocument, 'accessKey' | 'number' | 'series' | 'operationType' | 'issuerDocument' | 'recipientDocument'> = {
    accessKey: reading.chave, number: reading.numero, series: reading.serie, operationType: null,
    issuerDocument: reading.emitente.documento, recipientDocument: reading.destinatario?.documento ?? null };
  const findings: NfeRuleFinding[] = [
    ...checkNumberAndSeriesMatchKey({ accessKey: reading.chave, series: reading.serie, number: reading.numero }).filter((f) => f.severidade !== 'SEM_DADO'),
    // quantidade 1 por chassi: regra da NF-e (modelo 55)
    ...(model === '55' ? checkQuantityPerChassis(reading.itens.filter((i) => i.chassi).map((i) => ({ chassis: i.chassi, quantity: i.quantidade }))).filter((f) => f.severidade !== 'SEM_DADO') : []),
  ];
  const errors = findings.filter((f) => f.severidade === 'ERRO');
  if (errors.length) return fail(422, 'ACHADO_ESTRUTURAL', errors.map((f) => f.mensagem).join(' '), { alertas: findings });
  const doc: NewDocument = { ...base, model, direction, status: reading.situacao, origin: 'XML_IMPORTADO', issuerName: reading.emitente.nome,
    recipientName: reading.destinatario?.nome ?? null, issuedAt: reading.emitidaEm, totalValueCents: reading.valorTotalCents, authorizationProtocol: reading.protocolo,
    linkedAssetId: null, linkedOperationId: null, assetKind: null, assetId: null, createdBy: ctx.actor.id, keyParts: keyPartsOf(reading.chave) };
  const saved = await ctx.repo.insertDocument(doc, { content: xml as string, sha: sha256Hex(xml as string) });
  if (!saved.created && !saved.enriched && !saved.promoted) return fail(409, 'CHAVE_REPETIDA', 'Esta chave de acesso ja esta cadastrada nesta empresa.', { documentoExistenteId: saved.existingId });
  const extraAvisos: string[] = [];
  if (saved.enriched && saved.doc && saved.doc.direction !== direction) extraAvisos.push(`A nota ja estava cadastrada como ${saved.doc.direction}; o XML indica ${direction}. A direcao cadastrada foi mantida.`);
  const { itens, avisos, autorizada, cStat, chassi, chassiOrigem, placa, renavam, chavesVinculadas, ufInicio, ufFim, placaTracao, extracaoParcial, remetente, tomador } = reading;
  const completed = saved.enriched || Boolean(saved.promoted);
  return { status: completed ? 200 : 201, body: {
    arquivo: name, sucesso: true, enriquecido: saved.enriched, ...(saved.promoted ? { promovido: true } : {}), documento: saved.doc, alertas: findings,
    ...(saved.promoted ? { aviso: 'Nota que estava recebida sem protocolo: o XML autorizado completou o documento (situacao e protocolo atualizados; chave, origem e direcao nao mudam). O XML anterior foi mantido.' } : {}),
    ...(saved.enriched ? { aviso: 'Nota ja cadastrada pela chave: os dados do XML completaram o documento sem mudar sua identidade (chave, origem, direcao).' } : {}),
    leitura: { modelo: model, situacao: reading.situacao, autorizada, cStat, extracaoParcial, chassi, chassiOrigem, placa, renavam, itens, remetente, tomador,
      chavesVinculadas, ufInicio, ufFim, placaTracao, avisos: [...avisos, ...extraAvisos] },
    autenticidadeSefazConsultada: false, mensagemAutenticidade: reading.mensagemAutenticidade,
    ...(autorizada || completed ? {} : { aviso: 'Recebido, nao autorizado: fica fora da conciliacao.' }) } };
}

export async function handleFiscalRoute(rawCtx: FiscalRouteContext): Promise<boolean> {
  if (!rawCtx.pathname.startsWith(PREFIX)) return false;
  // H2 (D-65r, D-87): a tabela de papeis confere ANTES do despachante; OPERATOR nunca recebe CPF inteiro de pessoa fisica
  const policy = findRoutePolicy(FISCAL_ROUTE_POLICIES, rawCtx.method, rawCtx.pathname.slice(PREFIX.length));
  // negado por padrao: rota sem linha na tabela nao chega ao despachante
  if (!policy) {
    rawCtx.send(404, { error: `Rota nao encontrada: ${rawCtx.method} ${rawCtx.pathname}` });
    return true;
  }
  const authz = authorizePolicy(policy, rawCtx.actor.role);
  if (!authz.ok) {
    rawCtx.send(authz.statusCode, { error: authz.error });
    return true;
  }
  const ctx: FiscalRouteContext =
    rawCtx.actor.role === 'OPERATOR'
      ? { ...rawCtx, send: (status, body) => rawCtx.send(status, maskCpfDocumentFields(body)) }
      : rawCtx;
  try {
    return await dispatch(ctx, ctx.pathname.slice(PREFIX.length));
  } catch (err) {
    if (err instanceof FiscalError) { ctx.send(err.statusCode, { error: err.message, ...err.extra }); return true; }
    if ((err as { code?: string })?.code === '42P01') {
      if (ctx.method === 'GET' && ctx.pathname === `${PREFIX}rules/resolve`) {
        ctx.send(200, { semRegraAprovada: true, degradado: true, mensagem: 'Modulo fiscal indisponivel: a estrutura de dados ainda nao foi aplicada nesta base. Nao ha regra aprovada.' });
      } else if (ctx.method === 'GET') {
        ctx.send(200, { items: [], total: 0, degradado: true, aviso: 'Modulo fiscal indisponivel: a estrutura de dados ainda nao foi aplicada nesta base.' });
      } else ctx.send(503, { error: 'Modulo fiscal indisponivel: a estrutura de dados ainda nao foi aplicada nesta base. Nada foi gravado.' });
      return true;
    }
    throw err;
  }
}

async function dispatch(ctx: FiscalRouteContext, route: string): Promise<boolean> {
  const { method, repo, send } = ctx;

  // ---- documentos ----
  if (route === 'documents' && method === 'GET') {
    const { page, pageSize, offset } = parsePage(ctx.query, 25, 100);
    const direction = ctx.query.get('direction');
    if (direction && direction !== 'ENTRADA' && direction !== 'SAIDA') throw new FiscalError(400, 'direction deve ser ENTRADA ou SAIDA.');
    const model = ctx.query.get('model');
    if (model && !FISCAL_DOCUMENT_MODELS[model]) throw new FiscalError(400, 'model deve ser um modelo fiscal conhecido (55, 57, 58...).');
    send(200, paged(await repo.listDocuments({ limit: pageSize, offset, assetId: ctx.query.get('assetId'), assetKind: ctx.query.get('assetKind'), direction, model }), page, pageSize));
    return true;
  }
  const docMatch = /^documents\/([^/]+)$/.exec(route);
  if (docMatch && method === 'GET') {
    const doc = await repo.getDocument(matchGroup(docMatch, 1));
    if (!doc) throw new FiscalError(404, 'Documento fiscal nao encontrado.');
    send(200, { documento: doc, alertas: documentFindings(doc, ctx.storeDocument) });
    return true;
  }
  if (route === 'documents' && method === 'POST') {
    if (deny(ctx, requireRoles(ctx.actor.role, WRITERS, 'cadastrar documentos fiscais'))) return true;
    const body = await ctx.readBody();
    const reading = readFiscalAccessKey(body.accessKey);
    if (!reading.structurallyValid) throw new FiscalError(422, `Chave de acesso invalida: ${reading.errors.map((e) => e.message).join(' ')}`, { erros: reading.errors });
    const f = parseNewDocFields(body);
    const direction = directionFor(body, f.operationType);
    // emitente terceiro nao gera SAIDA da empresa: recusa antes de qualquer consulta ou escrita
    assertDirectionPossible(digits(body.accessKey), direction, [...(ctx.storeDocuments ?? []), ctx.storeDocument]);
    const number = body.number === undefined || body.number === null ? null : Number(body.number);
    const series = body.series === undefined || body.series === null ? null : Number(body.series);
    if ((number !== null && !Number.isSafeInteger(number)) || (series !== null && !Number.isSafeInteger(series))) throw new FiscalError(422, 'Numero e serie devem ser inteiros.');
    const key = digits(body.accessKey);
    const findings = documentFindings({ accessKey: key, number, series, operationType: f.operationType, issuerDocument: null, recipientDocument: null }, ctx.storeDocument);
    const errs = findings.filter((x) => x.severidade === 'ERRO');
    if (errs.length) throw new FiscalError(422, errs.map((x) => x.mensagem).join(' '), { alertas: findings });
    let avisos: string[] = [];
    const generic = parseGenericAsset(body);
    // com assetKind, assetId e o id GENERICO (asset_id); sem assetKind, assetId segue sendo o vinculo legado do nicho (stock_vehicle_id)
    const legacyAssetId = generic ? null : f.assetId;
    if (legacyAssetId || f.operationId) {
      if (!ctx.port) throw new FiscalError(422, 'Este nicho nao tem bens ou operacoes para vincular.');
      avisos = (await ctx.port.validateLink({ assetId: legacyAssetId, operationId: f.operationId, direction })).avisos;
    }
    if (generic && !ctx.port) throw new FiscalError(422, 'Vinculo de ativo ainda nao disponivel para este nicho.');
    if (generic && !(ctx.port?.assetExists && (await ctx.port.assetExists(generic.kind, generic.id)))) {
      throw new FiscalError(422, 'Ativo nao encontrado para esta empresa.');
    }
    // chave ja cadastrada = 409 SEM nenhuma escrita (nem vinculo): o POST manual nunca completa o vinculo de documento existente
    const saved = await repo.insertDocument(buildDigitada({ accessKey: key, direction, operationType: f.operationType, actor: ctx.actor.id, assetId: legacyAssetId, operationId: f.operationId, number, series, assetKind: generic?.kind ?? null, assetId2: generic?.id ?? null }), null, { completeLinks: false });
    if (!saved.created) throw new FiscalError(409, 'Esta chave de acesso ja esta cadastrada nesta empresa.', { documentoExistenteId: saved.existingId, direcaoExistente: saved.existingDirection ?? null });
    send(201, { documento: saved.doc, modelo: reading.model, alertas: findings, avisos, dv: reading.dv });
    return true;
  }
  if (route === 'documents/import-xml' && method === 'POST') {
    if (deny(ctx, requireRoles(ctx.actor.role, WRITERS, 'importar XML de documento fiscal'))) return true;
    const body = await ctx.readBody();
    const files = Array.isArray(body.files) ? body.files : null;
    if (!files || files.length < 1 || files.length > XML_MAX_FILES) throw new FiscalError(422, `Envie de 1 a ${XML_MAX_FILES} arquivos XML em "files" (ate ${XML_MAX_BYTES / 1_048_576} MiB cada e ${XML_MAX_BODY_BYTES / 1_048_576} MiB no total da requisicao).`, { limites: { maxArquivos: XML_MAX_FILES, maxBytesPorArquivo: XML_MAX_BYTES, maxBytesCorpo: XML_MAX_BODY_BYTES } });
    const results: Array<{ status: number; body: Record<string, unknown> }> = [];
    for (const f of files) { if (results.length) await yieldLoop(); results.push(await importOne(ctx, f)); }
    const ok = results.filter((r) => r.status === 201 || r.status === 200).length;
    const firstStatus = results[0]?.status;
    send(ok === 0 ? firstStatus === 413 ? 413 : results.every((r) => r.status === firstStatus) ? firstStatus ?? 422 : 422 : 200, {
      resumo: { recebidos: results.length, importados: ok, recusados: results.length - ok },
      resultados: results.map((r) => r.body), autenticidadeSefazConsultada: false,
      limites: { maxArquivos: XML_MAX_FILES, maxBytesPorArquivo: XML_MAX_BYTES, maxBytesCorpo: XML_MAX_BODY_BYTES } });
    return true;
  }
  const dirMatch = /^documents\/([^/]+)\/direction$/.exec(route);
  if (dirMatch && method === 'POST') {
    if (deny(ctx, requireAdmin(ctx.actor.role, 'corrigir a direcao de documentos fiscais'))) return true;
    const body = await ctx.readBody();
    const direction = str(body.direction)?.toUpperCase();
    if (direction !== 'ENTRADA' && direction !== 'SAIDA') throw new FiscalError(422, 'Direcao deve ser ENTRADA ou SAIDA.');
    const reason = str(body.reason);
    if (!reason || reason.length < 10) throw new FiscalError(422, 'Informe o motivo da correcao (minimo 10 caracteres).');
    if (reason.length > 500) throw new FiscalError(422, 'O motivo deve ter no maximo 500 caracteres.');
    // D-66r: o motivo vai para a trilha de auditoria (nao se apaga), entao nao carrega CPF/CNPJ
    const checked = checkReason(reason, 'Correção de direção', 10, 500);
    if (!checked.ok) throw new FiscalError(422, checked.error);
    const doc = await repo.setDirection(matchGroup(dirMatch, 1), { actor: ctx.actor.id, direction, reason, storeDocuments: [...(ctx.storeDocuments ?? []), ...(ctx.storeDocument ? [ctx.storeDocument] : [])] });
    if (!doc) throw new FiscalError(404, 'Documento fiscal nao encontrado.');
    send(200, { documento: doc });
    return true;
  }
  const linkMatch = /^documents\/([^/]+)\/link$/.exec(route);
  if (linkMatch && method === 'PUT') {
    if (deny(ctx, requireRoles(ctx.actor.role, WRITERS, 'vincular documentos fiscais'))) return true;
    const body = await ctx.readBody();
    const doc = await repo.getDocument(matchGroup(linkMatch, 1));
    if (!doc) throw new FiscalError(404, 'Documento fiscal nao encontrado.');
    if (!('assetId' in body) && !('operationId' in body)) throw new FiscalError(422, 'Informe assetId e/ou operationId (null desfaz o vinculo).');
    const assetId = 'assetId' in body ? str(body.assetId) : doc.linkedAssetId;
    const operationId = 'operationId' in body ? str(body.operationId) : doc.linkedOperationId;
    let avisos: string[] = [];
    if (assetId || operationId) {
      if (!ctx.port) throw new FiscalError(422, 'Este nicho nao tem bens ou operacoes para vincular.');
      avisos = (await ctx.port.validateLink({ assetId, operationId, direction: doc.direction })).avisos;
    }
    send(200, { documento: await repo.setLinks(doc.id, { assetId, operationId }), avisos });
    return true;
  }

  // ---- matriz ----
  if (route === 'rules' && method === 'GET') {
    const { page, pageSize, offset } = parsePage(ctx.query, 50, 200);
    const status = ctx.query.get('status');
    if (status && !['RASCUNHO', 'APROVADA', 'REVOGADA'].includes(status)) throw new FiscalError(400, 'status invalido.');
    send(200, paged(await repo.listRules({ status, limit: pageSize, offset }), page, pageSize));
    return true;
  }
  if (route === 'rules/resolve' && method === 'GET') {
    const q = ctx.query;
    const need = ['operation', 'originUf', 'destUf', 'regime', 'counterparty'].filter((k) => !q.get(k)?.trim());
    if (need.length) throw new FiscalError(400, `Parametros obrigatorios ausentes: ${need.join(', ')}.`);
    const c: Combo = { operationType: q.get('operation')!.trim(), originUf: q.get('originUf')!.trim().toUpperCase(), destinationUf: q.get('destUf')!.trim().toUpperCase(),
      taxRegime: q.get('regime')!.trim(), counterpartyType: q.get('counterparty')!.trim().toUpperCase() };
    const rule = await repo.resolve(c, todayBr());
    send(200, rule ? { semRegraAprovada: false, regra: rule } : { semRegraAprovada: true, mensagem: 'Nao ha regra aprovada e vigente para esta combinacao. Peca ao contador para cadastrar e aprovar.' });
    return true;
  }
  if (route === 'rules' && method === 'POST') {
    if (deny(ctx, requireRoles(ctx.actor.role, WRITERS, 'criar regras da matriz fiscal'))) return true;
    const f = parseRuleFields(await ctx.readBody());
    const r = await repo.insertRule({ ...f, id: newId('frule'), version: (await repo.maxVersion(f)) + 1, previousRuleId: null, actor: ctx.actor.id });
    if (r === 'CONFLITO') throw new FiscalError(409, 'Ja existe regra para esta combinacao e versao. Use "nova versao".');
    send(201, r);
    return true;
  }
  const ruleMatch = /^rules\/([^/]+)(?:\/(approve|revoke|new-version))?$/.exec(route);
  if (ruleMatch && (method === 'PUT' || method === 'POST') && (method === 'PUT') === !ruleMatch[2]) {
    const id = matchGroup(ruleMatch, 1);
    const action = ruleMatch[2];
    if (action === 'approve' && deny(ctx, requireAdmin(ctx.actor.role, 'aprovar regras da matriz fiscal'))) return true;
    if (action === 'revoke' && deny(ctx, requireAdmin(ctx.actor.role, 'revogar regras da matriz fiscal'))) return true;
    if (action !== 'approve' && action !== 'revoke' && deny(ctx, requireRoles(ctx.actor.role, WRITERS, 'alterar regras da matriz fiscal'))) return true;
    const body = await ctx.readBody();
    const rule = await repo.getRule(id);
    if (!rule) throw new FiscalError(404, 'Regra nao encontrada.');
    if (!action) {
      if (rule.status !== 'RASCUNHO') throw new FiscalError(409, 'So rascunho pode ser editado. Regra aprovada e imutavel: crie uma nova versao.');
      const fields = parseRuleFields(body, rule);
      // rascunho de nova versao herda a combinacao da regra anterior: nao pode troca-la (aprovar encerraria uma regra sem relacao)
      if (rule.previousRuleId && !sameCombo(fields, rule)) throw new FiscalError(422, COMBO_LOCKED_422);
      const r = await repo.updateDraft(id, fields);
      if (r === 'CONFLITO') throw new FiscalError(409, 'Ja existe regra para esta combinacao e versao.');
      send(200, r);
    } else if (action === 'new-version') {
      if (rule.status === 'RASCUNHO') throw new FiscalError(409, 'Esta regra ainda e rascunho: edite-a em vez de criar nova versao.');
      const f = parseRuleFields(body, { ...rule, validFrom: null, validTo: null });
      // a nova versao herda a combinacao: so cfop, ICMS, observacoes e vigencia mudam
      if (!sameCombo(f, rule)) throw new FiscalError(422, COMBO_LOCKED_422);
      const r = await repo.insertRule({ ...f, id: newId('frule'), version: (await repo.maxVersion(f)) + 1, previousRuleId: rule.id, actor: ctx.actor.id });
      if (r === 'CONFLITO') throw new FiscalError(409, 'Ja existe uma versao para esta combinacao.');
      send(201, r);
    } else if (action === 'approve') {
      if (rule.status !== 'RASCUNHO') throw new FiscalError(409, 'So rascunho pode ser aprovado.');
      const accountantName = str(body.accountantName), accountantRegistration = str(body.accountantRegistration);
      if (!accountantName || !accountantRegistration) throw new FiscalError(422, 'A aprovacao exige o nome e o registro profissional (CRC) do contador responsavel.');
      const validFrom = parseDateOnly(body.validFrom, 'Inicio da vigencia') ?? rule.validFrom;
      if (!validFrom) throw new FiscalError(422, 'A aprovacao exige o inicio da vigencia.');
      if (rule.validTo && rule.validTo < validFrom) throw new FiscalError(422, 'O fim da vigencia nao pode ser anterior ao inicio.');
      if (!rule.cfop || (!rule.icmsCst && !rule.icmsCsosn)) throw new FiscalError(422, 'Regra incompleta: faltam os codigos que o contador deve preencher antes de aprovar.');
      const today = todayBr();
      if (validFrom < today) throw new FiscalError(422, 'A vigencia nao pode comecar no passado.');
      if (rule.previousRuleId) {
        const prev = await repo.getRule(rule.previousRuleId);
        if (prev && prev.status === 'APROVADA' && !prev.validTo) {
          if (validFrom <= today) throw new FiscalError(422, 'A nova versao so pode valer a partir de amanha; a regra anterior continua valendo ate la.');
          if (prev.validFrom && addDays(validFrom, -1) < prev.validFrom) throw new FiscalError(422, 'A vigencia da nova versao deve ser posterior ao inicio da anterior.');
        }
      }
      send(200, await repo.approve(id, { actor: ctx.actor.id, accountantName, accountantRegistration, validFrom }));
    } else {
      if (rule.status !== 'APROVADA') throw new FiscalError(409, 'So regra aprovada pode ser revogada.');
      const reason = str(body.reason);
      if (!reason || reason.length < 5) throw new FiscalError(422, 'Informe o motivo da revogacao (minimo 5 caracteres).');
      // D-66r: o motivo fica gravado e volta na lista de regras, entao nao carrega CPF/CNPJ (teto de 500 como nos demais)
      const checked = checkReason(reason, 'Revogação da regra', 5, 500);
      if (!checked.ok) throw new FiscalError(422, checked.error);
      send(200, await repo.revoke(id, { actor: ctx.actor.id, reason }));
    }
    return true;
  }

  // ---- conciliacao ----
  if (route === 'reconciliation' && method === 'GET') {
    const { page, pageSize } = parsePage(ctx.query, RECONCILIATION_MAX_DOCS, RECONCILIATION_MAX_DOCS);
    send(200, await buildReconciliation(ctx, { page, pageSize }));
    return true;
  }
  return false;
}

/** Os dois lados da divergencia (via + valor lido), para a tela mostrar o que difere em vez de so dizer que difere. */
function divergentValues(fact: ReconciliationFact | undefined, tipo: string, vias: string[]): Array<{ via: string; valor: string | number | null }> {
  if (!fact || (tipo !== 'VALOR' && tipo !== 'DATA' && tipo !== 'CHASSI')) return [];
  const pickFrom = (via: string): string | number | null => {
    // a terceira via e o registro externo declarado: o nome do campo vem do contrato do dominio, sem citar o nicho aqui
    const base = ['factId', 'vehicleId', 'companyId', 'operation', 'document'];
    const external = Object.entries(fact).find(([k]) => !base.includes(k))?.[1] as typeof fact.operation | undefined;
    const row = via === 'OPERACAO' ? fact.operation : via === 'DOCUMENTO' ? fact.document : external;
    if (!row) return null;
    if (tipo === 'VALOR') return ('valueCents' in row ? row.valueCents : 'totalValueCents' in row ? row.totalValueCents : null) ?? null;
    if (tipo === 'DATA') { const d = 'date' in row ? row.date : 'issuedAt' in row ? row.issuedAt : null; return d ? String(d) : null; }
    return ('chassis' in row ? row.chassis : null) ?? null;
  };
  const unit = tipo === 'VALOR' ? 'centavos' : null;
  return vias.map((via) => ({ via, valor: pickFrom(via), ...(unit ? { unidade: unit } : {}) }));
}

/**
 * Conciliacao por PAGINA de sementes (ate RECONCILIATION_MAX_DOCS por chamada): sem sementes nao consulta documento nem XML;
 * o XML so e lido (e reparseado) dos documentos casados da pagina, nunca do cadastro inteiro.
 */
export async function buildReconciliation(ctx: Pick<FiscalRouteContext, 'repo' | 'port'>, pg: { page: number; pageSize: number } = { page: 1, pageSize: RECONCILIATION_MAX_DOCS }) {
  const today = todayBr();
  const allSeeds = ctx.port ? await ctx.port.loadReconciliationSeeds() : [];
  const start = (pg.page - 1) * Math.min(pg.pageSize, RECONCILIATION_MAX_DOCS);
  const seeds = allSeeds.slice(start, start + Math.min(pg.pageSize, RECONCILIATION_MAX_DOCS));
  const truncado = allSeeds.length > start + seeds.length;
  const docs = seeds.length
    ? await ctx.repo.reconciliationDocuments({
      operationIds: seeds.map((s) => s.operationId).filter((x): x is string => Boolean(x)),
      accessKeys: seeds.map((s) => digits(s.fact.operation?.accessKey)).filter(Boolean),
      assetIds: seeds.map((s) => s.assetId).filter((x): x is string => Boolean(x)),
    })
    : [];
  const used = new Set<string>();
  const matched: Array<FiscalDocument | undefined> = seeds.map((s) => {
    const key = digits(s.fact.operation?.accessKey);
    const free = (d: FiscalDocument) => !used.has(d.id);
    const doc = docs.find((d) => free(d) && s.operationId && d.linkedOperationId === s.operationId)
      ?? docs.find((d) => free(d) && key && d.accessKey === key)
      ?? docs.find((d) => free(d) && s.assetId && d.linkedAssetId === s.assetId && d.direction === s.expectedDirection && !d.linkedOperationId);
    if (doc) used.add(doc.id);
    return doc;
  });
  // o XML so e lido (e reparseado) onde o chassi lido pode ser comparado: ha documento autorizado com XML E alguma outra via do fato traz chassi
  // (as vias do fato, exceto o documento, vem do contrato do dominio: o nome da terceira nao e citado aqui)
  const hasOtherChassis = (s: ReconciliationSeed) => Object.entries(s.fact).some(([k, v]) => k !== 'document' && Boolean((v as { chassis?: unknown } | null)?.chassis));
  const withXmlIds = matched.flatMap((d, i) => {
    const seed = seeds[i];
    return d && seed && d.status !== 'RECEBIDA_NAO_AUTORIZADA' && d.hasXml && hasOtherChassis(seed) ? [d.id] : [];
  });
  const chassis = withXmlIds.length ? await ctx.repo.chassisFor(withXmlIds) : new Map<string, string>();
  const extra = new Map<string, Array<{ tipo: string; severidade: 'ERRO' | 'ALERTA'; vias: string[]; mensagem: string }>>();
  const facts: ReconciliationFact[] = seeds.map((s, i) => {
    const doc = matched[i];
    const notes: Array<{ tipo: string; severidade: 'ERRO' | 'ALERTA'; vias: string[]; mensagem: string }> = [];
    let document: NonNullable<ReconciliationFact['document']> | null = null;
    if (doc) {
      if (doc.status === 'RECEBIDA_NAO_AUTORIZADA') {
        notes.push({ tipo: 'DOCUMENTO_NAO_AUTORIZADO', severidade: 'ALERTA', vias: ['DOCUMENTO'], mensagem: 'A nota foi recebida sem autorizacao confirmada; fica fora da conciliacao.' });
      } else {
        document = { accessKey: doc.accessKey, totalValueCents: doc.totalValueCents, issuedAt: doc.issuedAt, issuerDocument: doc.issuerDocument, recipientDocument: doc.recipientDocument, chassis: chassis.get(doc.id) ?? null };
      }
    } else if (s.noteRequired) {
      notes.push({ tipo: 'DOCUMENTO_AUSENTE', severidade: 'ALERTA', vias: ['DOCUMENTO'], mensagem: 'Nao ha documento fiscal vinculado a esta operacao.' });
    }
    extra.set(s.fact.factId, notes);
    return { ...s.fact, document };
  });
  const results = reconcileFiscalFacts(facts).map((r: ReconciliationResult) => {
    const seed = seeds.find((s) => s.fact.factId === r.factId)!;
    const more = extra.get(r.factId) ?? [];
    const fact = facts.find((x) => x.factId === r.factId);
    const divergencias = [...r.divergencias.map((d) => ({ ...d, valores: divergentValues(fact, d.tipo, d.vias) })), ...more];
    return { ...r, divergencias, status: divergencias.length ? 'DIVERGENTE' : r.status, operationId: seed.operationId, assetId: seed.assetId, assetLabel: seed.assetLabel };
  });
  const aggC = new Map<string, { campo: string; vias: string[]; simulado: boolean; ocorrencias: number }>();
  const aggN = new Map<string, { via: string; campo: string | null; motivo: string; ocorrencias: number }>();
  aggN.set('CONTAGEM_FISICA||', { via: 'CONTAGEM_FISICA', campo: null, motivo: 'Contagem fisica ainda nao existe nesta fase.', ocorrencias: 0 });
  for (const r of results) {
    for (const c of r.viasComparadas) { const k = `${c.campo}|${c.vias.join('+')}`; const e = aggC.get(k) ?? { ...c, ocorrencias: 0 }; e.ocorrencias++; aggC.set(k, e); }
    for (const n of r.viasSemDado) { const k = `${n.via}|${n.campo}|${n.motivo}`; const e = aggN.get(k) ?? { ...n, ocorrencias: 0 }; e.ocorrencias++; aggN.set(k, e); }
  }
  // D-35: operacao sem regra aprovada = ALERTA (nao bloqueia; o bloqueio e da emissao)
  const types = [...new Set(allSeeds.filter((s) => s.noteRequired && s.fiscalType).map((s) => s.fiscalType as string))];
  const withRule = await ctx.repo.typesWithApprovedRule(types, today);
  const alertas: Array<Record<string, unknown>> = [];
  for (const t of types) {
    if (!withRule.has(t)) alertas.push({ codigo: 'SEM_REGRA_APROVADA', severidade: 'ALERTA', tipoFiscal: t, operacoes: allSeeds.filter((s) => s.fiscalType === t).length,
      mensagem: 'Nao ha regra aprovada e vigente na matriz fiscal para este tipo de operacao. Isto nao bloqueia o registro; bloqueia a emissao.' });
  }
  const unclassified = allSeeds.filter((s) => s.noteRequired && !s.fiscalType).length;
  if (unclassified) alertas.push({ codigo: 'TIPO_FISCAL_NAO_CLASSIFICADO', severidade: 'ALERTA', operacoes: unclassified, mensagem: 'Operacoes sem tipo fiscal classificado: nao da para verificar a matriz.' });
  const count = (s: string) => results.filter((r) => r.status === s).length;
  return {
    geradoEm: nowIso(),
    resumo: { total: results.length, conciliado: count('CONCILIADO'), divergente: count('DIVERGENTE'), semDado: count('SEM_DADO') },
    viasComparadas: [...aggC.values()], viasSemDado: [...aggN.values()], alertas, resultados: results,
    pagina: { page: pg.page, pageSize: Math.min(pg.pageSize, RECONCILIATION_MAX_DOCS), totalOperacoes: allSeeds.length, truncado },
    ...(truncado ? { truncado: true } : {}),
    aviso: !ctx.port ? 'Este nicho nao tem operacoes vinculaveis: nada a conciliar.' : allSeeds.length === 0 ? 'Nao ha operacoes a conciliar.'
      : truncado ? `Conciliacao em paginas de ${RECONCILIATION_MAX_DOCS} operacoes: use page para ver as demais.` : null,
  };
}
