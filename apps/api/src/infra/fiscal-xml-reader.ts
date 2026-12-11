import crypto from 'node:crypto';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

/**
 * Leitor de XML de documento fiscal eletronico (War Game v4, G6): NF-e (55), CT-e (57) e MDF-e (58).
 * Funcao PURA sobre texto: nao toca banco, rede ou log. O nucleo e agnostico de modelo: a raiz do XML escolhe o
 * extrator no registro `EXTRACTORS`; os campos comuns saem sempre, o que o modelo nao extrai fica nulo e a
 * leitura marca `extracaoParcial: true`.
 * Arquivo de terceiros e hostil por padrao: DOCTYPE/ENTITY recusados ANTES de parsear, tamanho e
 * quantidade limitados, so as raizes conhecidas aceitas. O XML nunca e escrito em log nem em mensagem de erro.
 * Dinheiro vira centavos inteiros por texto (sem float). `autorizada` so com protocolo e cStat 100/150
 * (120 so na NF-e; lista do MeuDFe: lib/nfe-status.ts).
 * A autenticidade na SEFAZ NAO e consultada aqui: a resposta sempre diz isso.
 */

export const XML_MAX_BYTES = 1_048_576; // 1 MiB por arquivo (CHECK da 011)
export const XML_MAX_FILES = 20;
/** Limite de corpo da rota de importacao em lote (20 x 1 MiB + folga do JSON); o limite global do servidor continua 5 MB. */
export const XML_MAX_BODY_BYTES = 25 * 1_048_576;
/** cStat de autorizada por modelo (120 = autorizada fora de prazo, so NF-e). */
export const FISCAL_AUTHORIZED_CSTAT: Readonly<Record<string, readonly number[]>> = { '55': [100, 120, 150], '57': [100, 150], '58': [100, 150] };
export const XML_AUTHENTICITY_NOTICE =
  'Estrutura lida e conferida; autenticidade na SEFAZ nao consultada.';

export class XmlReadError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'XmlReadError';
    this.code = code;
  }
}

export type XmlChassisOrigin = 'VEICPROD' | 'TEXTO_LIVRE';
export type FiscalXmlParty = { documento: string | null; nome: string | null };

export interface FiscalXmlItem {
  descricao: string | null;
  valorCents: number | null;
  quantidade: number | null;
  chassi: string | null;
  chassiOrigem: XmlChassisOrigin | null;
  placa: string | null;
  renavam: string | null;
}

export interface FiscalXmlReading {
  chave: string;
  /** Modelo declarado no XML (ide/mod). */
  modelo: string | null;
  /** Modelo pela raiz do arquivo: 55, 57 ou 58. */
  modeloDetectado: '55' | '57' | '58';
  serie: number | null;
  numero: number | null;
  /** tpNF da NF-e: 0 entrada, 1 saida (papel para o EMITENTE). Nulo nos demais modelos. */
  tipoNota: 0 | 1 | null;
  emitidaEm: string | null;
  emitente: FiscalXmlParty;
  /** NF-e: destinatario. CT-e: destinatario da carga. MDF-e: nulo. */
  destinatario: FiscalXmlParty | null;
  /** CT-e: remetente e tomador do servico. */
  remetente: FiscalXmlParty | null;
  tomador: FiscalXmlParty | null;
  valorTotalCents: number | null;
  protocolo: string | null;
  cStat: number | null;
  autorizada: boolean;
  situacao: 'AUTORIZADA' | 'RECEBIDA_NAO_AUTORIZADA';
  itens: FiscalXmlItem[];
  /** NF-e: primeiro veiculo achado (chassi 17 / placa / RENAVAM), de veicProd ou de texto livre. */
  chassi: string | null;
  chassiOrigem: XmlChassisOrigin | null;
  placa: string | null;
  renavam: string | null;
  /** CT-e/MDF-e: chaves de documentos vinculados (NF-e no CT-e; CT-e e NF-e no MDF-e). */
  chavesVinculadas: string[];
  /** MDF-e/CT-e: UF de inicio e fim do percurso. */
  ufInicio: string | null;
  ufFim: string | null;
  /** MDF-e: placa do veiculo de tracao. */
  placaTracao: string | null;
  /** true quando o modelo tem campos que este leitor ainda nao extrai. */
  extracaoParcial: boolean;
  avisos: string[];
  autenticidadeSefazConsultada: false;
  mensagemAutenticidade: string;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: false,
  removeNSPrefix: true,
});

const asArray = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : v == null || v === '' ? [] : [v as T]);
/** Entidades predefinidas do XML, decodificadas depois do parse (o parser nao expande entidades; nada de &#...; nem DTD). */
const PREDEFINED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeEntities = (s: string): string => s.replace(/&(amp|lt|gt|quot|apos);/g, (_m, n: string) => PREDEFINED_ENTITIES[n] ?? _m);
const text = (v: unknown): string | null => {
  if (v == null || typeof v === 'object') return null;
  const s = decodeEntities(String(v)).trim();
  return s ? s : null;
};
const rec = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** "1234.50" -> 123450. Aceita no maximo 2 casas (vNF/vProd); outro formato = sem dado. */
export function decimalTextToCents(raw: unknown): number | null {
  const s = text(raw);
  if (!s) return null;
  const m = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

function quantityOf(raw: unknown): number | null {
  const s = text(raw);
  if (!s || !/^\d{1,9}(?:\.\d{1,4})?$/.test(s)) return null;
  return Number(s);
}

const CHASSIS_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
export function normalizeChassis(raw: unknown): string | null {
  const s = (text(raw) ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CHASSIS_RE.test(s) ? s : null;
}

/** Texto livre (infCpl): chassi de 17 posicoes (de preferencia depois da palavra "chassi"), placa e RENAVAM. */
export function scanFreeText(raw: string | null): { chassi: string | null; placa: string | null; renavam: string | null } {
  const t = (raw ?? '').toUpperCase();
  let chassi: string | null = null;
  const labelled = /CHASSI\s*[:\-]?\s*([A-Z0-9]{17})(?![A-Z0-9])/.exec(t);
  if (labelled) chassi = normalizeChassis(labelled[1]);
  if (!chassi) {
    for (const m of t.matchAll(/(?<![A-Z0-9])[A-Z0-9]{17}(?![A-Z0-9])/g)) {
      const c = normalizeChassis(m[0]);
      if (c && /\d/.test(c) && /[A-Z]/.test(c)) { chassi = c; break; }
    }
  }
  const pl = /PLACA\s*[:\-]?\s*([A-Z]{3}-?\d[A-Z0-9]\d{2})(?![A-Z0-9])/.exec(t) ?? /(?<![A-Z0-9])([A-Z]{3}-?\d[A-Z0-9]\d{2})(?![A-Z0-9])/.exec(t);
  const rn = /RENAVAM\s*[:\-]?\s*(\d{9,11})(?!\d)/.exec(t);
  return { chassi, placa: pl?.[1]?.replace('-', '') ?? null, renavam: rn?.[1] ?? null };
}

function onlyDigitsOrKey(v: unknown): string | null {
  const s = (text(v) ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s || null;
}

/** Documento de parte: so ate 14 posicoes alfanumericas (coluna da 011); fora disso e sem dado, nunca truncado. */
function partyDocument(node: Record<string, unknown> | null): string | null {
  if (!node) return null;
  for (const raw of [node.CNPJ, node.CPF, node.idEstrangeiro]) {
    const d = onlyDigitsOrKey(raw);
    if (d && /^[0-9A-Z]{1,14}$/.test(d)) return d;
  }
  return null;
}

export function sha256Hex(xml: string): string {
  return crypto.createHash('sha256').update(xml, 'utf8').digest('hex');
}

/** Valida tamanho/forma ANTES de qualquer parse. Nunca ecoa o conteudo. */
export function assertXmlSafe(xml: unknown): string {
  if (typeof xml !== 'string' || !xml.trim()) throw new XmlReadError('XML_VAZIO', 'O arquivo esta vazio ou nao e texto XML.');
  if (Buffer.byteLength(xml, 'utf8') > XML_MAX_BYTES) {
    throw new XmlReadError('XML_GRANDE_DEMAIS', `O arquivo passa do limite de ${XML_MAX_BYTES / 1_048_576} MiB por XML.`);
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(xml)) {
    throw new XmlReadError('XML_CARACTERE_INVALIDO', 'O XML traz caracteres de controle que nao sao permitidos em XML.');
  }
  if (/<!\s*(DOCTYPE|ENTITY)/i.test(xml)) {
    throw new XmlReadError('XML_DOCTYPE_RECUSADO', 'O XML traz declaracao DOCTYPE ou ENTITY, que nao e aceita por seguranca. Use o XML original da nota.');
  }
  return xml;
}

const intOrNull = (v: unknown): number | null => {
  const s = text(v);
  return s && /^\d{1,9}$/.test(s) ? Number(s) : null;
};
const party = (n: Record<string, unknown> | null): FiscalXmlParty | null => (n ? { documento: partyDocument(n), nome: text(n.xNome) } : null);
const ufOrNull = (v: unknown): string | null => {
  const s = (text(v) ?? '').toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : null;
};

/** Fatias de leitura entregues pelo extrator do modelo; o resto vem do comum. */
type ModelPart = Partial<Pick<FiscalXmlReading,
  'tipoNota' | 'destinatario' | 'remetente' | 'tomador' | 'valorTotalCents' | 'itens' | 'chassi' | 'chassiOrigem' | 'placa' | 'renavam'
  | 'chavesVinculadas' | 'ufInicio' | 'ufFim' | 'placaTracao'>> & { extracaoParcial: boolean };
interface Extractor {
  model: '55' | '57' | '58';
  procName: string; docName: string; infName: string; protName: string; protKeyField: string; idPrefix: RegExp; numberField: string;
  extract(inf: Record<string, unknown>, ide: Record<string, unknown>, avisos: string[]): ModelPart;
}

function extractNfe(inf: Record<string, unknown>, ide: Record<string, unknown>, avisos: string[]): ModelPart {
  const tp = text(ide.tpNF);
  const dest = rec(inf.dest);
  const itens: FiscalXmlItem[] = asArray<Record<string, unknown>>(inf.det).map((d) => {
    const prod = rec(rec(d)?.prod) ?? {};
    const vp = rec(prod.veicProd);
    const chassiVp = vp ? normalizeChassis(vp.chassi) : null;
    return {
      descricao: text(prod.xProd), valorCents: decimalTextToCents(prod.vProd), quantidade: quantityOf(prod.qCom),
      chassi: chassiVp, chassiOrigem: chassiVp ? ('VEICPROD' as const) : null, placa: null, renavam: null,
    };
  });
  const infAdic = rec(inf.infAdic);
  const free = scanFreeText([text(infAdic?.infCpl), text(infAdic?.infAdFisco)].filter(Boolean).join(' '));
  let chassi = itens.find((i) => i.chassi)?.chassi ?? null;
  let chassiOrigem: XmlChassisOrigin | null = chassi ? 'VEICPROD' : null;
  if (!chassi && free.chassi) {
    chassi = free.chassi;
    chassiOrigem = 'TEXTO_LIVRE';
    avisos.push('Chassi encontrado em texto livre (informacoes complementares), nao no grupo do veiculo: confira.');
    const only = itens.length === 1 ? itens[0] : null;
    if (only) { only.chassi = free.chassi; only.chassiOrigem = 'TEXTO_LIVRE'; }
  }
  if (free.placa || free.renavam) {
    const target = itens.find((i) => i.chassi) ?? (itens.length === 1 ? itens[0] : null);
    if (target) { target.placa = free.placa; target.renavam = free.renavam; }
  }
  if (!chassi) avisos.push('Nenhum chassi de 17 posicoes foi encontrado na nota.');
  return {
    tipoNota: tp === '0' ? 0 : tp === '1' ? 1 : null, destinatario: party(dest),
    valorTotalCents: decimalTextToCents(rec(rec(inf.total)?.ICMSTot)?.vNF), itens, chassi, chassiOrigem, placa: free.placa, renavam: free.renavam, extracaoParcial: false,
  };
}

function extractCte(inf: Record<string, unknown>, ide: Record<string, unknown>): ModelPart {
  const rem = rec(inf.rem), dest = rec(inf.dest), exped = rec(inf.exped), receb = rec(inf.receb);
  // tomador: toma3 aponta para um papel (0 remetente, 1 expedidor, 2 recebedor, 3 destinatario); toma4 traz os dados
  const toma3 = rec(ide.toma3), toma4 = rec(ide.toma4);
  const roles: Record<string, Record<string, unknown> | null> = { '0': rem, '1': exped, '2': receb, '3': dest };
  const tomadorNode = toma4 ?? (toma3 ? roles[text(toma3.toma) ?? ''] ?? null : null);
  const infDoc = rec(rec(inf.infCTeNorm)?.infDoc);
  const chaves = asArray<Record<string, unknown>>(infDoc?.infNFe).map((n) => onlyDigitsOrKey(rec(n)?.chave)).filter((k): k is string => Boolean(k) && /^[0-9A-Z]{44}$/.test(k as string));
  return {
    destinatario: party(dest), remetente: party(rem), tomador: party(tomadorNode),
    valorTotalCents: decimalTextToCents(rec(inf.vPrest)?.vTPrest), chavesVinculadas: [...new Set(chaves)],
    ufInicio: ufOrNull(ide.UFIni), ufFim: ufOrNull(ide.UFFim), extracaoParcial: true,
  };
}

function extractMdfe(inf: Record<string, unknown>, ide: Record<string, unknown>): ModelPart {
  const rodo = rec(rec(inf.infModal)?.rodo);
  const placaRaw = (text(rec(rodo?.veicTracao)?.placa) ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const keys: string[] = [];
  for (const mun of asArray<Record<string, unknown>>(rec(inf.infDoc)?.infMunDescarga)) {
    for (const n of asArray<Record<string, unknown>>(rec(mun)?.infCTe)) keys.push(onlyDigitsOrKey(rec(n)?.chCTe) ?? '');
    for (const n of asArray<Record<string, unknown>>(rec(mun)?.infNFe)) keys.push(onlyDigitsOrKey(rec(n)?.chNFe) ?? '');
  }
  return {
    chavesVinculadas: [...new Set(keys.filter((k) => /^[0-9A-Z]{44}$/.test(k)))],
    ufInicio: ufOrNull(ide.UFIni), ufFim: ufOrNull(ide.UFFim), placaTracao: /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(placaRaw) ? placaRaw : null, extracaoParcial: true,
  };
}

/** Registro por modelo: acrescentar um modelo e acrescentar uma linha aqui. */
const EXTRACTORS: Extractor[] = [
  { model: '55', procName: 'nfeProc', docName: 'NFe', infName: 'infNFe', protName: 'protNFe', protKeyField: 'chNFe', idPrefix: /^NFe/i, numberField: 'nNF',
    extract: (inf, ide, avisos) => extractNfe(inf, ide, avisos) },
  { model: '57', procName: 'cteProc', docName: 'CTe', infName: 'infCte', protName: 'protCTe', protKeyField: 'chCTe', idPrefix: /^CTe/i, numberField: 'nCT',
    extract: (inf, ide) => extractCte(inf, ide) },
  { model: '58', procName: 'mdfeProc', docName: 'MDFe', infName: 'infMDFe', protName: 'protMDFe', protKeyField: 'chMDFe', idPrefix: /^MDFe/i, numberField: 'nMDF',
    extract: (inf, ide) => extractMdfe(inf, ide) },
];

export function readFiscalXml(xmlInput: unknown): FiscalXmlReading {
  const xml = assertXmlSafe(xmlInput);
  const valid = XMLValidator.validate(xml);
  if (valid !== true) throw new XmlReadError('XML_MALFORMADO', 'O arquivo nao e um XML valido (estrutura quebrada).');
  let doc: Record<string, unknown>;
  try {
    doc = (parser.parse(xml) as Record<string, unknown>) ?? {};
  } catch {
    throw new XmlReadError('XML_MALFORMADO', 'O arquivo nao e um XML valido (nao foi possivel ler).');
  }
  const rootNames = Object.keys(doc).filter((k) => !k.startsWith('?') && !k.startsWith('#'));
  if (rootNames.length !== 1) throw new XmlReadError('XML_RAIZ_INVALIDA', 'O arquivo deve ter exatamente um documento (uma unica raiz).');
  let ex: Extractor | null = null;
  let proc: Record<string, unknown> | null = null;
  let node: Record<string, unknown> | null = null;
  for (const e of EXTRACTORS) {
    const p = rec(doc[e.procName]);
    const n = rec(p?.[e.docName]) ?? rec(doc[e.docName]);
    if (n) { ex = e; proc = p; node = n; break; }
  }
  if (!ex || !node) {
    const isEvent = rootNames.some((k) => /^(procEvento(NFe|CTe|MDFe)?|evento|retEvento|envEvento|eventoCTe|eventoMDFe)$/.test(k));
    throw new XmlReadError(
      isEvent ? 'XML_EVENTO' : 'XML_NAO_SUPORTADO',
      isEvent
        ? 'Este XML e de um evento (cancelamento, carta de correcao etc.), nao do documento. Envie o XML da NF-e, CT-e ou MDF-e.'
        : 'Este arquivo nao e um documento aceito (so NF-e, CT-e e MDF-e nos formatos nfeProc/NFe, cteProc/CTe, mdfeProc/MDFe). Confira se nao e DANFE ou outro documento.',
    );
  }
  const inf = rec(node[ex.infName]);
  if (!inf) throw new XmlReadError('XML_SEM_INFDOC', `O documento nao tem o bloco ${ex.infName}.`);

  const chave = (text(inf['@_Id']) ?? '').replace(ex.idPrefix, '').toUpperCase();
  if (!/^[0-9A-Z]{44}$/.test(chave)) throw new XmlReadError('XML_CHAVE_INVALIDA', 'A chave de acesso (Id) do documento nao tem 44 posicoes validas.');

  const ide = rec(inf.ide) ?? {};
  const infProt = rec(rec(proc?.[ex.protName])?.infProt);
  const avisos: string[] = [];
  const protKey = onlyDigitsOrKey(infProt?.[ex.protKeyField]);
  if (protKey && protKey !== chave) throw new XmlReadError('XML_PROTOCOLO_DE_OUTRA_CHAVE', 'O protocolo de autorizacao e de outra chave de acesso; o arquivo e inconsistente.');
  const cStatRaw = text(infProt?.cStat);
  const cStat = cStatRaw && /^\d{1,4}$/.test(cStatRaw) ? Number(cStatRaw) : null;
  const protocolo = text(infProt?.nProt);
  // a chave do protocolo e parte da prova de autorizacao: ausente = nao autorizada
  const autorizada = Boolean(infProt) && protKey === chave && cStat !== null && FISCAL_AUTHORIZED_CSTAT[ex.model]?.includes(cStat) === true && Boolean(protocolo);
  if (!infProt) avisos.push(`XML sem protocolo de autorizacao (${ex.protName}): o documento consta como recebido, nao autorizado.`);
  else if (!protKey) avisos.push(`O protocolo nao traz a chave do documento (${ex.protKeyField}): nao conta como autorizacao.`);
  else if (!autorizada) avisos.push(`O protocolo traz o codigo ${cStat ?? 'ilegivel'}, que nao e de documento autorizado.`);

  const dhEmi = text(ide.dhEmi);
  let emitidaEm: string | null = null;
  if (dhEmi && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(dhEmi)) {
    const t = Date.parse(dhEmi);
    emitidaEm = Number.isFinite(t) ? new Date(t).toISOString() : null;
  }
  if (!emitidaEm) avisos.push('Data de emissao (dhEmi) ausente ou ilegivel; fica sem dado.');

  const part = ex.extract(inf, ide, avisos);
  const emit = rec(inf.emit);
  // emitente do XML = emitente da chave (posicoes 7 a 20; CPF vem completado com zeros a esquerda)
  const emitDoc = party(emit)?.documento ?? null;
  if (!emitDoc || emitDoc.padStart(14, '0') !== chave.slice(6, 20)) {
    throw new XmlReadError('XML_EMITENTE_DIVERGE_DA_CHAVE', 'O emitente do XML e diferente do emitente da chave de acesso; o arquivo e inconsistente.');
  }
  return {
    chave,
    modelo: text(ide.mod),
    modeloDetectado: ex.model,
    serie: intOrNull(ide.serie),
    numero: intOrNull(ide[ex.numberField]),
    tipoNota: part.tipoNota ?? null,
    emitidaEm,
    emitente: party(emit) ?? { documento: null, nome: null },
    destinatario: part.destinatario ?? null,
    remetente: part.remetente ?? null,
    tomador: part.tomador ?? null,
    valorTotalCents: part.valorTotalCents ?? null,
    protocolo: protocolo ?? null,
    cStat,
    autorizada,
    situacao: autorizada ? 'AUTORIZADA' : 'RECEBIDA_NAO_AUTORIZADA',
    itens: part.itens ?? [],
    chassi: part.chassi ?? null,
    chassiOrigem: part.chassiOrigem ?? null,
    placa: part.placa ?? null,
    renavam: part.renavam ?? null,
    chavesVinculadas: part.chavesVinculadas ?? [],
    ufInicio: part.ufInicio ?? null,
    ufFim: part.ufFim ?? null,
    placaTracao: part.placaTracao ?? null,
    extracaoParcial: part.extracaoParcial,
    avisos,
    autenticidadeSefazConsultada: false,
    mensagemAutenticidade: XML_AUTHENTICITY_NOTICE,
  };
}
