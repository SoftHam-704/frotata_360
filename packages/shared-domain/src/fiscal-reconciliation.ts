/**
 * Conciliacao entre vias (operacao x documento fiscal x registro RENAVE). Funcao PURA sobre fatos.
 * Regras: campo nulo numa via NUNCA conta como "igual": a via fica em `viasSemDado`.
 * Contagem fisica: sempre sem dado nesta fase. RENAVE: declarado simulado.
 * O status 'CONCILIADO' so sai com ao menos um campo realmente comparado e nenhuma divergencia.
 */
import { findRepeatedAccessKeys } from './nfe-structural-rules.ts';
import { normalizeNfeKey } from './nfe-access-key.ts';
import { getFiscalOperationType } from './fiscal-operation-types.ts';

export type ReconciliationVia = 'OPERACAO' | 'DOCUMENTO' | 'RENAVE' | 'CONTAGEM_FISICA';
export type ReconciliationField = 'VALOR' | 'DATA' | 'PARTES' | 'CHASSI' | 'CHAVE';
export type ReconciliationDivergenceType = 'VALOR' | 'DATA' | 'PARTES' | 'CHASSI' | 'CHAVE_AUSENTE' | 'CHAVE_DIVERGENTE' | 'CHAVE_REPETIDA';
export type ReconciliationStatus = 'CONCILIADO' | 'DIVERGENTE' | 'SEM_DADO';

export interface ReconciliationFact {
  /** Identificador do fato (um veiculo pode ter varios: entrada e saida). */
  factId: string;
  vehicleId: string;
  companyId: string | number;
  operation?: {
    typeId: string | null;
    valueCents?: number | null;
    date?: Date | string | null;
    buyerDocument?: string | null;
    sellerDocument?: string | null;
    chassis?: string | null;
    accessKey?: string | null;
  } | null;
  document?: {
    accessKey?: string | null;
    totalValueCents?: number | null;
    issuedAt?: Date | string | null;
    issuerDocument?: string | null;
    recipientDocument?: string | null;
    chassis?: string | null;
  } | null;
  /** Registro RENAVE (nesta fase, sempre simulado). */
  renave?: {
    valueCents?: number | null;
    date?: Date | string | null;
    buyerDocument?: string | null;
    sellerDocument?: string | null;
    chassis?: string | null;
  } | null;
}

export interface ReconciliationDivergence {
  tipo: ReconciliationDivergenceType;
  severidade: 'ERRO' | 'ALERTA';
  vias: ReconciliationVia[];
  mensagem: string;
}
export interface ReconciliationCompared { campo: ReconciliationField; vias: ReconciliationVia[]; simulado: boolean }
export interface ReconciliationNoData { via: ReconciliationVia; campo: ReconciliationField | null; motivo: string }

export interface ReconciliationResult {
  factId: string;
  vehicleId: string;
  status: ReconciliationStatus;
  divergencias: ReconciliationDivergence[];
  viasComparadas: ReconciliationCompared[];
  viasSemDado: ReconciliationNoData[];
}

const FIELD_TYPE: Record<ReconciliationField, ReconciliationDivergenceType | null> = {
  VALOR: 'VALOR', DATA: 'DATA', PARTES: 'PARTES', CHASSI: 'CHASSI', CHAVE: null,
};
const FIELD_SEVERITY: Record<ReconciliationDivergenceType, 'ERRO' | 'ALERTA'> = {
  VALOR: 'ERRO', CHASSI: 'ERRO', CHAVE_REPETIDA: 'ERRO', DATA: 'ALERTA', PARTES: 'ALERTA', CHAVE_AUSENTE: 'ALERTA', CHAVE_DIVERGENTE: 'ERRO',
};
const FIELD_LABEL: Record<ReconciliationField, string> = {
  VALOR: 'o valor', DATA: 'a data', PARTES: 'as partes', CHASSI: 'o chassi', CHAVE: 'a chave',
};

/** Dia civil em America/Sao_Paulo (UTC-3, sem horario de verao). Data pura (AAAA-MM-DD) passa direto. */
function civilDay(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const t = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(t)) return null;
  return new Date(t - 3 * 3_600_000).toISOString().slice(0, 10);
}
const cents = (v: number | null | undefined): string | null => (typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : null);
const clean = (v: string | null | undefined): string | null => {
  const s = String(v ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return s || null;
};
const pair = (a: string | null | undefined, b: string | null | undefined): string | null => {
  const x = clean(a), y = clean(b);
  return x && y ? [x, y].sort().join('|') : null;
};
const keyOrNull = (v: string | null | undefined): string | null => normalizeNfeKey(v) || null;

type ViaValues = Partial<Record<ReconciliationVia, Record<ReconciliationField, string | null>>>;

function extract(fact: ReconciliationFact): ViaValues {
  const out: ViaValues = {};
  const op = fact.operation, doc = fact.document, rn = fact.renave;
  if (op) out.OPERACAO = { VALOR: cents(op.valueCents), DATA: civilDay(op.date), PARTES: pair(op.buyerDocument, op.sellerDocument), CHASSI: clean(op.chassis), CHAVE: keyOrNull(op.accessKey) };
  if (doc) out.DOCUMENTO = { VALOR: cents(doc.totalValueCents), DATA: civilDay(doc.issuedAt), PARTES: pair(doc.issuerDocument, doc.recipientDocument), CHASSI: clean(doc.chassis), CHAVE: keyOrNull(doc.accessKey) };
  if (rn) out.RENAVE = { VALOR: cents(rn.valueCents), DATA: civilDay(rn.date), PARTES: pair(rn.buyerDocument, rn.sellerDocument), CHASSI: clean(rn.chassis), CHAVE: null };
  return out;
}

export function reconcileFiscalFacts(facts: ReconciliationFact[]): ReconciliationResult[] {
  // Chave repetida: mesma chave em fatos diferentes da mesma empresa (veiculos, entrada/saida).
  const keyUses: Array<{ companyId: string | number; accessKey: string; factId: string }> = [];
  for (const f of facts) {
    const keys = new Set([keyOrNull(f.operation?.accessKey), keyOrNull(f.document?.accessKey)].filter((k): k is string => !!k));
    keys.forEach((k) => keyUses.push({ companyId: f.companyId, accessKey: k, factId: f.factId }));
  }
  const repeated = new Set(findRepeatedAccessKeys(keyUses).map((r) => `${r.companyId}|${r.accessKey}`));

  return facts.map((fact) => {
    const values = extract(fact);
    const divergencias: ReconciliationDivergence[] = [];
    const viasComparadas: ReconciliationCompared[] = [];
    const viasSemDado: ReconciliationNoData[] = [
      { via: 'CONTAGEM_FISICA', campo: null, motivo: 'Contagem fisica ainda nao existe nesta fase.' },
    ];
    for (const via of ['OPERACAO', 'DOCUMENTO', 'RENAVE'] as const) {
      if (!values[via]) viasSemDado.push({ via, campo: null, motivo: `Sem ${via === 'RENAVE' ? 'registro RENAVE' : via === 'DOCUMENTO' ? 'documento fiscal' : 'operacao'} para este veiculo.` });
    }

    (Object.keys(FIELD_TYPE) as ReconciliationField[]).forEach((campo) => {
      const present: Array<{ via: ReconciliationVia; value: string }> = [];
      (['OPERACAO', 'DOCUMENTO', 'RENAVE'] as const).forEach((via) => {
        const row = values[via];
        if (!row) return;
        const v = row[campo];
        if (v === null) {
          if (campo === 'CHAVE' && via === 'RENAVE') return; // RENAVE nao traz chave: nao e falta de dado
          viasSemDado.push({ via, campo, motivo: `A via ${via} esta sem ${FIELD_LABEL[campo]}.` });
        } else present.push({ via, value: v });
      });
      if (present.length < 2) return; // um campo so numa via nao e comparacao
      viasComparadas.push({ campo, vias: present.map((p) => p.via), simulado: present.some((p) => p.via === 'RENAVE') });
      const base = present[0];
      if (base === undefined) return;
      for (const other of present.slice(1)) {
        if (other.value === base.value) continue;
        const tipo = FIELD_TYPE[campo];
        if (!tipo) {
          divergencias.push({ tipo: 'CHAVE_DIVERGENTE', severidade: 'ERRO', vias: [base.via, other.via], mensagem: `A chave da operacao e a do documento fiscal sao diferentes.` });
          continue;
        }
        divergencias.push({ tipo, severidade: FIELD_SEVERITY[tipo], vias: [base.via, other.via], mensagem: `${FIELD_LABEL[campo].charAt(0).toUpperCase()}${FIELD_LABEL[campo].slice(1)} difere entre ${base.via} e ${other.via}.` });
      }
    });

    const type = getFiscalOperationType(fact.operation?.typeId);
    const hasKey = !!(values.OPERACAO?.CHAVE || values.DOCUMENTO?.CHAVE);
    if (type?.requiresNfe && !hasKey && !divergencias.some((d) => d.tipo === 'CHAVE_AUSENTE')) {
      divergencias.push({ tipo: 'CHAVE_AUSENTE', severidade: FIELD_SEVERITY.CHAVE_AUSENTE, vias: ['OPERACAO', 'DOCUMENTO'], mensagem: 'Esta operacao exige nota fiscal e nao ha chave registrada.' });
    }
    for (const k of new Set([values.OPERACAO?.CHAVE, values.DOCUMENTO?.CHAVE])) {
      if (k && repeated.has(`${fact.companyId}|${k}`)) {
        divergencias.push({ tipo: 'CHAVE_REPETIDA', severidade: FIELD_SEVERITY.CHAVE_REPETIDA, vias: ['DOCUMENTO'], mensagem: 'Esta chave de NF-e aparece em mais de um veiculo ou operacao da empresa.' });
      }
    }

    const status: ReconciliationStatus = divergencias.length ? 'DIVERGENTE' : viasComparadas.length ? 'CONCILIADO' : 'SEM_DADO';
    return { factId: fact.factId, vehicleId: fact.vehicleId, status, divergencias, viasComparadas, viasSemDado };
  });
}
