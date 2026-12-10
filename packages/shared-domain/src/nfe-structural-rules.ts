/**
 * Regras ESTRUTURAIS de NF-e (War Game v4, G3). Funcoes PURAS. Nao decidem regra fiscal:
 * so conferem coerencia entre chave, nota e operacao tipificada.
 * Cada regra devolve achados `{codigo, severidade, mensagem}`; lista vazia = nada a apontar.
 * SEM_DADO = a regra nao pode ser avaliada (falta dado); nunca e tratado como conforme.
 */
import { readNfeAccessKey, normalizeNfeKey } from './nfe-access-key.ts';
import { getFiscalOperationType } from './fiscal-operation-types.ts';

export type NfeRuleSeverity = 'ERRO' | 'ALERTA' | 'SEM_DADO';
export interface NfeRuleFinding { codigo: string; severidade: NfeRuleSeverity; mensagem: string }

const semDado = (codigo: string, mensagem: string): NfeRuleFinding => ({ codigo, severidade: 'SEM_DADO', mensagem });

/** Numero e serie da nota iguais aos embutidos na chave. */
export function checkNumberAndSeriesMatchKey(input: {
  accessKey: string | null | undefined;
  series: number | null | undefined;
  number: number | null | undefined;
}): NfeRuleFinding[] {
  const reading = readNfeAccessKey(input.accessKey);
  if (!reading.parts) return [semDado('NOTA_CHAVE_ILEGIVEL', 'Nao foi possivel ler a chave para conferir numero e serie.')];
  const out: NfeRuleFinding[] = [];
  if (input.number == null) out.push(semDado('NOTA_NUMERO_SEM_DADO', 'O numero da nota nao foi informado; nao deu para conferir com a chave.'));
  else if (input.number !== reading.parts.number) out.push({ codigo: 'NOTA_NUMERO_DIVERGE_DA_CHAVE', severidade: 'ERRO', mensagem: `O numero da nota (${input.number}) e diferente do numero da chave (${reading.parts.number}).` });
  if (input.series == null) out.push(semDado('NOTA_SERIE_SEM_DADO', 'A serie da nota nao foi informada; nao deu para conferir com a chave.'));
  else if (input.series !== reading.parts.series) out.push({ codigo: 'NOTA_SERIE_DIVERGE_DA_CHAVE', severidade: 'ERRO', mensagem: `A serie da nota (${input.series}) e diferente da serie da chave (${reading.parts.series}).` });
  return out;
}

/**
 * Emitente coerente com a operacao. Divergencia vira ALERTA, nunca bloqueio.
 * Na troca (entrada) depende de a contraparte ser PF ou PJ.
 */
export function checkIssuerCoherence(input: {
  operationTypeId: string | null | undefined;
  accessKey: string | null | undefined;
  storeDocument: string | null | undefined;
  counterpartyDocument: string | null | undefined;
  counterpartyKind?: 'PF' | 'PJ' | null;
}): NfeRuleFinding[] {
  const type = getFiscalOperationType(input.operationTypeId);
  if (!type) return [semDado('EMITENTE_OPERACAO_DESCONHECIDA', 'Operacao fiscal nao tipificada; nao deu para conferir o emitente.')];
  if (type.issuer === 'NENHUM') return [];
  const reading = readNfeAccessKey(input.accessKey);
  if (!reading.parts) return [semDado('EMITENTE_CHAVE_ILEGIVEL', 'Nao foi possivel ler a chave para conferir o emitente.')];
  let who: 'LOJA' | 'CONTRAPARTE' | null = null;
  if (type.issuer === 'LOJA' || type.issuer === 'CONTRAPARTE') who = type.issuer;
  else if (type.id === 'TROCA_ENTRADA' && input.counterpartyKind) who = input.counterpartyKind === 'PF' ? 'LOJA' : 'CONTRAPARTE';
  if (!who) return [semDado('EMITENTE_SEM_DADO', 'Esta operacao depende do caso e faltam dados para dizer quem deveria emitir.')];
  const expected = (who === 'LOJA' ? input.storeDocument : input.counterpartyDocument)?.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (!expected) return [semDado('EMITENTE_DOCUMENTO_SEM_DADO', `Falta o documento da ${who === 'LOJA' ? 'loja' : 'contraparte'} para conferir o emitente.`)];
  if (reading.parts.issuerDocument !== expected) {
    return [{ codigo: 'EMITENTE_INCOERENTE_COM_OPERACAO', severidade: 'ALERTA', mensagem: `Nesta operacao (${type.label}) o emitente esperado e a ${who === 'LOJA' ? 'loja' : 'contraparte'}, mas a chave traz outro emitente. Confira com o contador.` }];
  }
  return [];
}

/** Quantidade 1 por chassi: um veiculo nunca entra como "quantidade 2" nem dois chassis na mesma linha. */
export function checkQuantityPerChassis(items: Array<{ chassis: string | null | undefined; quantity: number | null | undefined }>): NfeRuleFinding[] {
  const out: NfeRuleFinding[] = [];
  const seen = new Set<string>();
  items.forEach((it, idx) => {
    const n = idx + 1;
    if (!it.chassis) { out.push(semDado('ITEM_CHASSI_SEM_DADO', `O item ${n} esta sem chassi.`)); return; }
    if (it.quantity == null) out.push(semDado('ITEM_QUANTIDADE_SEM_DADO', `O item ${n} esta sem quantidade.`));
    else if (it.quantity !== 1) out.push({ codigo: 'ITEM_QUANTIDADE_DIFERENTE_DE_1', severidade: 'ERRO', mensagem: `O item ${n} tem quantidade ${it.quantity}; cada chassi deve ter quantidade 1.` });
    const c = it.chassis.toUpperCase();
    if (seen.has(c)) out.push({ codigo: 'ITEM_CHASSI_REPETIDO', severidade: 'ERRO', mensagem: `O chassi ${c} aparece em mais de um item.` });
    seen.add(c);
  });
  return out;
}

/** Troca = duas operacoes (compra que entra + venda que sai), cada uma com seu documento. */
export function checkExchangeIsTwoOperations(ops: Array<{ id: string; operationTypeId: string; exchangeGroupId?: string | null; accessKey?: string | null }>): NfeRuleFinding[] {
  const out: NfeRuleFinding[] = [];
  const groups = new Map<string, typeof ops>();
  for (const op of ops) {
    if (op.operationTypeId !== 'TROCA_ENTRADA' && op.operationTypeId !== 'TROCA_SAIDA') continue;
    if (!op.exchangeGroupId) { out.push(semDado('TROCA_SEM_GRUPO', `A operacao ${op.id} e de troca mas nao diz a qual troca pertence.`)); continue; }
    groups.set(op.exchangeGroupId, [...(groups.get(op.exchangeGroupId) ?? []), op]);
  }
  for (const [group, list] of groups) {
    const entries = list.filter((o) => o.operationTypeId === 'TROCA_ENTRADA').length;
    const exits = list.filter((o) => o.operationTypeId === 'TROCA_SAIDA').length;
    if (entries !== 1 || exits !== 1) out.push({ codigo: 'TROCA_NAO_TEM_DUAS_OPERACOES', severidade: 'ERRO', mensagem: `A troca ${group} deve ter exatamente uma compra (entrada) e uma venda (saida); encontrei ${entries} e ${exits}.` });
    const keys = list.map((o) => normalizeNfeKey(o.accessKey)).filter(Boolean);
    if (new Set(keys).size !== keys.length) out.push({ codigo: 'TROCA_NOTA_UNICA', severidade: 'ERRO', mensagem: `A troca ${group} usa a mesma nota nas duas operacoes; cada uma precisa da sua.` });
  }
  return out;
}

/** Devolucao exige a chave da nota original, valida e diferente da propria chave. */
export function checkReturnReferencesOriginal(input: {
  operationTypeId: string | null | undefined;
  accessKey?: string | null;
  referencedKey: string | null | undefined;
}): NfeRuleFinding[] {
  const type = getFiscalOperationType(input.operationTypeId);
  if (!type || !type.referencesOtherNote) return [];
  const ref = normalizeNfeKey(input.referencedKey);
  if (!ref) return [{ codigo: 'DEVOLUCAO_SEM_CHAVE_REFERENCIADA', severidade: 'ERRO', mensagem: 'A devolucao precisa informar a chave da nota original.' }];
  const reading = readNfeAccessKey(ref);
  if (!reading.structurallyValid) return [{ codigo: 'DEVOLUCAO_CHAVE_REFERENCIADA_INVALIDA', severidade: 'ERRO', mensagem: `A chave da nota original e invalida: ${reading.errors.map((e) => e.message).join(' ')}` }];
  if (ref === normalizeNfeKey(input.accessKey)) return [{ codigo: 'DEVOLUCAO_REFERENCIA_PROPRIA', severidade: 'ERRO', mensagem: 'A devolucao nao pode referenciar a propria chave.' }];
  return [];
}

/** Chave unica por empresa: detecta chaves repetidas num conjunto. */
export function findRepeatedAccessKeys<T extends { companyId: string | number; accessKey: string | null | undefined }>(
  documents: T[],
): Array<{ companyId: string | number; accessKey: string; count: number }> {
  const counts = new Map<string, { companyId: string | number; accessKey: string; count: number }>();
  for (const d of documents) {
    const key = normalizeNfeKey(d.accessKey);
    if (!key) continue;
    const id = `${d.companyId}|${key}`;
    const cur = counts.get(id) ?? { companyId: d.companyId, accessKey: key, count: 0 };
    cur.count++;
    counts.set(id, cur);
  }
  return [...counts.values()].filter((c) => c.count > 1);
}
