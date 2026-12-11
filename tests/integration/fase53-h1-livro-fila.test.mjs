import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { livePendingOperations } from '../../apps/api/src/infra/renave-dealer-pg.ts';

// H1 do v6, itens 13 e 14: livro paginado com mapa de status; fila nao mostra rejeicao ja superada.
const read = (rel) => fs.readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');

test('H1 livro: a tela usa o livro paginado e o mapa de status (sem comparar com CONFIRMED)', () => {
  const ops = read('apps/web/src/components/renave/GarageOperationsViews.tsx');
  const fmt = read('apps/web/src/components/garage/format.ts');
  assert.ok(ops.includes('fetchRenaveBookPageApi'));
  assert.ok(ops.includes('getBookStatusMeta'));
  assert.ok(!/['"]CONFIRMED['"]/.test(ops), 'status "CONFIRMED" nao existe no servidor');
  assert.ok(fmt.includes('Confirmada (simulada)'));
  assert.ok(fmt.includes('SERPRO_HOMOLOG'));
});

test('H1 livro: a exportacao e o cabecalho usam "registro_interno"', () => {
  assert.ok(read('apps/web/src/components/renave/GarageOperationsViews.tsx').includes('registro_interno'));
});

test('H1 fila: livePendingOperations descarta rejeicao de aptidao ja superada', () => {
  assert.equal(typeof livePendingOperations, 'function');
  const ops = [
    { id: 'o1', stockVehicleId: 'v1', operationType: 'CONSULTA_APTIDAO', status: 'REJEITADA_COM_CRITICA', occurredAt: '2026-01-01T10:00:00Z' },
    { id: 'o2', stockVehicleId: 'v1', operationType: 'CONSULTA_APTIDAO', status: 'CONFIRMADA', occurredAt: '2026-01-02T10:00:00Z' },
    { id: 'o3', stockVehicleId: 'v2', operationType: 'CONSULTA_APTIDAO', status: 'REJEITADA_COM_CRITICA', occurredAt: '2026-01-01T10:00:00Z' },
    { id: 'o4', stockVehicleId: 'v2', operationType: 'SAIDA_VENDA', status: 'PENDENTE', occurredAt: '2026-01-03T10:00:00Z' },
  ];
  const vehicles = [{ id: 'v1', stockState: 'EM_ESTOQUE' }, { id: 'v2', stockState: 'APTIDAO_CONSULTADA' }];
  const live = livePendingOperations(ops, vehicles);
  assert.ok(!live.some((o) => o.id === 'o1'), 'rejeicao antiga some da fila');
  assert.ok(live.some((o) => o.id === 'o3'), 'rejeicao viva (veiculo ainda em avaliacao) continua');
  assert.ok(live.some((o) => o.id === 'o4'), 'pendencia de venda continua');
});
