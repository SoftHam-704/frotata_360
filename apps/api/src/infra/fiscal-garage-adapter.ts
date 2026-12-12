import crypto from 'node:crypto';
import { readFiscalAccessKey } from '../../../../packages/shared-domain/src/fiscal-access-key.ts';
import { effectiveOperations } from '../../../../packages/shared-domain/src/garage-operations.ts';
import { rollbackToSavepointInTenant, type PgClientLike } from './tenant-schema.ts';
import { FiscalError, type FiscalDirection, type FiscalNichePort, type ReconciliationSeed } from './fiscal-documents.ts';
import type { RenaveOperationRecord, RenaveStockVehicle } from './renave-dealer-pg.ts';

/**
 * Adaptador da garagem para o modulo fiscal (War Game v4, G6). SO a garagem usa este arquivo: ele implementa a porta
 * `FiscalNichePort` (vinculo com veiculo/operacao e fatos de conciliacao) e grava o documento declarado na entrada e
 * na venda. O nucleo fiscal nao importa nada daqui; a garagem importa o nucleo. Origem DIGITADA, so dados da chave.
 */

export interface GarageDataSource {
  vehicles(): Promise<RenaveStockVehicle[]>;
  operations(): Promise<RenaveOperationRecord[]>;
  /** Busca pontual (vinculo): nunca carrega a lista inteira. */
  vehicleById(id: string): Promise<RenaveStockVehicle | null>;
  operationById(id: string): Promise<(RenaveOperationRecord & { effective?: boolean }) | null>;
  /** Documento (CPF/CNPJ) so das pessoas pedidas; nunca o cadastro inteiro. */
  peopleDocuments(ids: string[]): Promise<Map<string, string>>;
}

const dig = (v: unknown) => String(v ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const ENTRY_OPS = ['ENTRADA_USADO', 'ENTRADA_PROPRIO'];

/** Aviso (nao bloqueante) quando um veiculo de entrada propria recebe nota de entrada: ele nao tem nota de compra. */
export const OWN_VEHICLE_NOTE_WARNING =
  'Veiculo de entrada propria normalmente nao tem nota fiscal de entrada. Confira se a nota pertence mesmo a este veiculo.';

export function garageEntryWarnings(isOwnVehicle: boolean, informedKey: string | null | undefined): string[] {
  return isOwnVehicle && dig(informedKey) ? [OWN_VEHICLE_NOTE_WARNING] : [];
}

/**
 * Grava, na MESMA transacao da operacao, o documento declarado so pela chave. ON CONFLICT DO NOTHING; a tabela ausente
 * (011 nao aplicada) nao derruba a operacao da garagem: o SAVEPOINT isola a falha.
 */
export async function recordGarageDocumentTx(
  client: PgClientLike,
  empresaId: number,
  input: { accessKey: string | null | undefined; direction: FiscalDirection; actor: string; vehicleId: string; operationId: string | null },
): Promise<GarageDocumentLinkResult> {
  const key = dig(input.accessKey);
  const k = readFiscalAccessKey(key).parts;
  if (!key || !k) return { linked: false };
  await client.query('SAVEPOINT fiscal_declared_doc');
  let conflict: GarageDocumentLinkResult['conflict'];
  let elsewhere = false;
  try {
    await client.query(
      `INSERT INTO frotas.fiscal_documents (id, empresa_id, access_key, direction, origin, key_uf_code, key_year_month, key_issuer_document, key_model,
         key_series, key_number, stock_vehicle_id, operation_id, created_by)
       VALUES ($1,$2,$3,$4,'DIGITADA',$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (empresa_id, access_key) DO NOTHING`,
      [`fdoc_${crypto.randomUUID().slice(0, 12)}`, empresaId, key, input.direction, k.ufCode, k.yearMonth, k.issuerDocument, k.model, k.series, k.number,
        input.vehicleId, input.operationId, input.actor],
    );
    // documento ja existente com direcao diferente da pretendida: nao liga nada e NAO bloqueia a operacao (devolve o conflito)
    const existing = await client.query(`SELECT id, direction FROM frotas.fiscal_documents WHERE empresa_id = $1 AND access_key = $2`, [empresaId, key]);
    const row = existing.rows?.[0] as { id?: string; direction?: string } | undefined;
    if (row?.direction && row.direction !== input.direction) {
      conflict = { documentId: String(row.id ?? ''), existingDirection: row.direction as FiscalDirection };
    } else {
      // nota declarada antes da operacao: completa o vinculo vazio SEM tocar a identidade (igual ao modo local)
      const linked = await client.query(
        `UPDATE frotas.fiscal_documents SET stock_vehicle_id = $3, operation_id = $4
           WHERE empresa_id = $1 AND access_key = $2 AND stock_vehicle_id IS NULL AND operation_id IS NULL`,
        [empresaId, key, input.vehicleId, input.operationId],
      );
      // estado real: nada atualizado num documento que ja existia = confere onde ele esta ligado
      if (row && !linked.rowCount) {
        const real = await client.query(`SELECT stock_vehicle_id, operation_id FROM frotas.fiscal_documents WHERE empresa_id = $1 AND access_key = $2`, [empresaId, key]);
        const at = real.rows?.[0] as { operation_id?: string | null } | undefined;
        elsewhere = Boolean(at) && (at!.operation_id ?? null) !== input.operationId;
      }
    }
    await client.query('RELEASE SAVEPOINT fiscal_declared_doc');
  } catch (e) {
    // volta + set_config de novo (Pgpool): a operacao da garagem segue na mesma transacao e nao pode cair no standby
    await rollbackToSavepointInTenant(client, 'fiscal_declared_doc', empresaId);
    const code = (e as { code?: string })?.code;
    // so a tabela ausente (42P01, 011 nao aplicada) e degradacao; o resto propaga (so o codigo e registrado, nunca dados)
    if (code === '42P01') return { linked: false };
    console.error('[fiscal] falha ao gravar documento declarado da garagem', code ?? 'sem_codigo');
    throw e;
  }
  if (conflict) return { linked: false, conflict };
  return elsewhere ? { linked: false, elsewhere } : { linked: true };
}

/** Consulta o documento fiscal isolada por SAVEPOINT: sem a tabela (011 nao aplicada) devolve `fallback`. */
async function onFiscalTableTx<T>(client: PgClientLike, empresaId: number, fallback: T, run: () => Promise<T>): Promise<T> {
  await client.query('SAVEPOINT fiscal_garage_doc');
  try {
    const out = await run();
    await client.query('RELEASE SAVEPOINT fiscal_garage_doc');
    return out;
  } catch (e) {
    await rollbackToSavepointInTenant(client, 'fiscal_garage_doc', empresaId);
    if ((e as { code?: string })?.code === '42P01') return fallback;
    throw e;
  }
}

/** Onde a chave ja esta registrada como SAIDA (veiculo/operacao); null = sem documento ou de outra direcao. */
export function findGarageSaleKeyDocumentTx(client: PgClientLike, empresaId: number, accessKey: string): Promise<{ vehicleId: string | null; operationId: string | null } | null> {
  return onFiscalTableTx(client, empresaId, null, async () => {
    const res = await client.query(
      `SELECT stock_vehicle_id, operation_id FROM frotas.fiscal_documents WHERE empresa_id = $1 AND access_key = $2 AND direction = 'SAIDA' LIMIT 1`,
      [empresaId, accessKey],
    );
    const row = res.rows?.[0] as { stock_vehicle_id?: string | null; operation_id?: string | null } | undefined;
    return row ? { vehicleId: row.stock_vehicle_id ?? null, operationId: row.operation_id ?? null } : null;
  });
}

/** Cancelamento (H3): solta do veiculo e da operacao os documentos ligados a operacao cancelada. Devolve os ids. */
export function unlinkGarageDocumentsTx(client: PgClientLike, empresaId: number, operationId: string): Promise<string[]> {
  return onFiscalTableTx(client, empresaId, [] as string[], async () => {
    const res = await client.query(
      `UPDATE frotas.fiscal_documents SET operation_id = NULL, stock_vehicle_id = NULL WHERE empresa_id = $1 AND operation_id = $2 RETURNING id`,
      [empresaId, operationId],
    );
    return (res.rows ?? []).map((r) => String((r as { id: unknown }).id));
  });
}

export interface GarageDocumentLinkResult {
  linked: boolean;
  /** O documento existe e esta ligado a outro registro. */
  elsewhere?: boolean;
  conflict?: { documentId: string; existingDirection: FiscalDirection };
}

/** Aviso (sem chave nem dado pessoal) quando a nota ja existe no modulo Fiscal com a direcao oposta. */
export function garageDirectionConflictWarning(c: NonNullable<GarageDocumentLinkResult['conflict']>): string {
  return `A NF-e informada ja esta registrada no modulo Fiscal como ${c.existingDirection} (documento ${c.documentId}). O vinculo com esta operacao nao foi feito; corrija a direcao no modulo Fiscal.`;
}

/** Mesma gravacao para o modo local (sem banco): usa o repositorio em memoria do nucleo. */
export async function recordGarageDocumentLocal(
  declare: (i: { accessKey: string; direction: FiscalDirection; actor: string; assetId: string | null; operationId: string | null }) => Promise<void>,
  input: { accessKey: string | null | undefined; direction: FiscalDirection; actor: string; vehicleId: string; operationId: string | null },
): Promise<void> {
  const key = dig(input.accessKey);
  if (!key || !readFiscalAccessKey(key).parts) return;
  await declare({ accessKey: key, direction: input.direction, actor: input.actor, assetId: input.vehicleId, operationId: input.operationId });
}

export function createGarageFiscalPort(src: GarageDataSource, ctx: { companyId: string | number; storeDocument: string | null }): FiscalNichePort {
  return {
    async validateLink({ assetId, operationId, direction }) {
      const avisos: string[] = [];
      const vehicle = assetId ? await src.vehicleById(assetId) : null;
      if (assetId && !vehicle) throw new FiscalError(404, 'Veiculo nao encontrado nesta empresa.');
      if (operationId) {
        const op = await src.operationById(operationId);
        if (!op) throw new FiscalError(404, 'Operacao nao encontrada nesta empresa.');
        if (assetId && op.stockVehicleId !== assetId) throw new FiscalError(422, 'A operacao informada pertence a outro veiculo.');
        const opDirection: FiscalDirection | null = ENTRY_OPS.includes(op.operationType) ? 'ENTRADA' : op.operationType === 'SAIDA_VENDA' ? 'SAIDA' : null;
        if (!opDirection) throw new FiscalError(422, 'Esta operacao nao e de entrada nem de venda: nao leva nota fiscal.');
        if (opDirection !== direction) throw new FiscalError(422, `A nota e de ${direction}, mas a operacao e de ${opDirection}.`);
        if (op.effective === false) throw new FiscalError(409, 'Esta operacao foi cancelada: ligue a nota a uma operacao ativa.');
      }
      if (vehicle && direction === 'ENTRADA' && vehicle.entryTitle === 'ENTRADA_VEICULO_PROPRIO') avisos.push(OWN_VEHICLE_NOTE_WARNING);
      return { avisos };
    },

    async assetExists(kind, id) {
      // vinculo generico: so VEICULO_ESTOQUE existe na garagem; a busca e por empresa (RLS + empresa_id) no GarageDataSource
      if (kind !== 'VEICULO_ESTOQUE') return false;
      return Boolean(await src.vehicleById(id));
    },

    async loadReconciliationSeeds() {
      // so operacoes efetivas viram fato: original cancelada e cancelamento nao contam (adendo 01 §3)
      const [vehicles, allOps] = await Promise.all([src.vehicles(), src.operations()]);
      const ops = effectiveOperations(allOps);
      const personIds = [...new Set(vehicles.flatMap((v) => [v.sellerPersonId, v.buyerPersonId]).filter((x): x is string => Boolean(x)))];
      const people = await src.peopleDocuments(personIds);
      const docOf = (id: string | null) => (id ? people.get(id) ?? null : null);
      const store = ctx.storeDocument;
      const seeds: ReconciliationSeed[] = [];
      const at = (o: RenaveOperationRecord) => Date.parse(o.occurredAt) || 0;
      // 1 semente por OPERACAO confirmada de entrada/venda (ordenadas por occurredAt): ciclos de recompra nao se misturam
      for (const v of vehicles) {
        const vOps = ops
          .filter((o) => o.stockVehicleId === v.id && (ENTRY_OPS.includes(o.operationType) || o.operationType === 'SAIDA_VENDA'))
          .sort((x, y) => at(x) - at(y));
        const entries = vOps.filter((o) => ENTRY_OPS.includes(o.operationType));
        const sales = vOps.filter((o) => o.operationType === 'SAIDA_VENDA');
        const lastEntry = entries[entries.length - 1] ?? null;
        const lastSale = sales[sales.length - 1] ?? null;
        // o registro do veiculo reflete so o ciclo ATUAL; ciclos anteriores declaram "sem dado" em vez de herdar valores
        const currentSale = lastSale && v.soldAt && (!lastEntry || at(lastSale) > at(lastEntry)) ? lastSale : null;
        const label = `${v.brand} ${v.model} ${v.plate}`.trim();
        for (const op of vOps) {
          if (ENTRY_OPS.includes(op.operationType)) {
            const current = op === lastEntry;
            const own = (op.legalTitle ?? v.entryTitle) === 'ENTRADA_VEICULO_PROPRIO';
            seeds.push({
              fact: {
                factId: `op:${op.id}`, vehicleId: v.id, companyId: ctx.companyId,
                operation: current
                  ? { typeId: null, valueCents: v.purchaseValueCents, date: v.stockEntryAt, buyerDocument: store, sellerDocument: docOf(v.sellerPersonId), chassis: v.vinChassi, accessKey: v.nfeEntryKey }
                  : { typeId: null, valueCents: null, date: null, buyerDocument: null, sellerDocument: null, chassis: v.vinChassi, accessKey: op.nfeKey },
                renave: { valueCents: op.operationValueCents, date: op.occurredAt, chassis: v.vinChassi },
              },
              fiscalType: null, noteRequired: !own, assetLabel: label, operationId: op.id, assetId: v.id, expectedDirection: 'ENTRADA',
            });
          } else {
            const current = op === currentSale;
            seeds.push({
              fact: {
                factId: `op:${op.id}`, vehicleId: v.id, companyId: ctx.companyId,
                operation: current
                  ? { typeId: 'VENDA_USADO', valueCents: v.saleValueCents, date: v.soldAt, buyerDocument: docOf(v.buyerPersonId), sellerDocument: store, chassis: v.vinChassi, accessKey: v.nfeExitKey }
                  : { typeId: 'VENDA_USADO', valueCents: null, date: null, buyerDocument: null, sellerDocument: null, chassis: v.vinChassi, accessKey: op.nfeKey },
                renave: { valueCents: op.operationValueCents, date: op.occurredAt, chassis: v.vinChassi },
              },
              fiscalType: 'VENDA_USADO', noteRequired: true, assetLabel: label, operationId: op.id, assetId: v.id, expectedDirection: 'SAIDA',
            });
          }
        }
      }
      return seeds;
    },
  };
}
