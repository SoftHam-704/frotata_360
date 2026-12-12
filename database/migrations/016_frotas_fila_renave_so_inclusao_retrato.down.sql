-- ============================================================================
-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 016
-- Devolve UPDATE e DELETE na fila ao frotas_app e remove gatilho, funcao, indice, CHECKs, FK e as 5 colunas da 016.
-- So vale enquanto nao houver CANCELAMENTO gravado e enquanto todo retrato for igual a identidade atual do veiculo
-- (senao a reversao apagaria historia do Livro). Use para voltar ao codigo anterior a H3 (1.2.0).
-- Nenhum DELETE de dado; sem CASCADE; RLS/FORCE preservados e conferidos.
-- Transacao unica aberta e fechada por scripts/run-migrations.mjs (--down 016 --confirm-apply).
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m016_down_pre$
BEGIN
  IF to_regclass('frotas.renave_operations_queue') IS NULL OR to_regclass('frotas.renave_stock_vehicles') IS NULL THEN
    RAISE EXCEPTION 'M016 DOWN abortado: fila ou veiculos ausentes. Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frotas_app') THEN
    RAISE EXCEPTION 'M016 DOWN abortado: papel frotas_app ausente. Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'frotas.renave_operations_queue'::regclass
                  AND attname = 'cancels_operation_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'M016 DOWN abortado: a 016 nao esta aplicada (cancels_operation_id ausente). Nada foi alterado.';
  END IF;
END $m016_down_pre$;

LOCK TABLE frotas.renave_stock_vehicles, frotas.renave_operations_queue IN ACCESS EXCLUSIVE MODE;

DO $m016_down_guard$
DECLARE
  v_n bigint;
BEGIN
  -- Contagem sob dono sem BYPASSRLS exige NO FORCE (senao conta 0 e apagaria historia)
  ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.renave_operations_queue NO FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_n FROM frotas.renave_operations_queue
   WHERE operation_type = 'CANCELAMENTO' OR cancels_operation_id IS NOT NULL;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M016 DOWN abortado: % cancelamento(s) gravado(s); a referencia se perderia. Volte o codigo, nao o schema.', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM frotas.renave_operations_queue o
    JOIN frotas.renave_stock_vehicles v ON v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id
   WHERE o.vehicle_vin_snapshot   IS DISTINCT FROM v.vin_chassi
      OR o.vehicle_plate_snapshot IS DISTINCT FROM v.plate
      OR o.vehicle_brand_snapshot IS DISTINCT FROM v.brand
      OR o.vehicle_model_snapshot IS DISTINCT FROM v.model;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M016 DOWN abortado: % operacao(oes) com retrato diferente da identidade atual do veiculo; apagar o retrato reescreveria o Livro.', v_n;
  END IF;

  ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.renave_operations_queue FORCE ROW LEVEL SECURITY;
END $m016_down_guard$;

DROP TRIGGER IF EXISTS trg_renave_ops_before_insert ON frotas.renave_operations_queue;
DROP FUNCTION IF EXISTS frotas.fn_renave_ops_before_insert();
DROP INDEX IF EXISTS frotas.uq_renave_ops_cancels;

ALTER TABLE frotas.renave_operations_queue
  DROP CONSTRAINT IF EXISTS fk_renave_ops_cancels,
  DROP CONSTRAINT IF EXISTS chk_renave_ops_cancel_not_self,
  DROP CONSTRAINT IF EXISTS chk_renave_ops_cancel_ref;

ALTER TABLE frotas.renave_operations_queue
  DROP COLUMN IF EXISTS vehicle_model_snapshot,
  DROP COLUMN IF EXISTS vehicle_brand_snapshot,
  DROP COLUMN IF EXISTS vehicle_plate_snapshot,
  DROP COLUMN IF EXISTS vehicle_vin_snapshot,
  DROP COLUMN IF EXISTS cancels_operation_id;

GRANT UPDATE, DELETE ON frotas.renave_operations_queue TO frotas_app;

DO $m016_down_post$
DECLARE
  v_n bigint;
BEGIN
  IF NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'UPDATE')
     OR NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'DELETE') THEN
    RAISE EXCEPTION 'M016 DOWN: GRANT de UPDATE/DELETE nao restaurado';
  END IF;
  IF NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'SELECT')
     OR NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'INSERT') THEN
    RAISE EXCEPTION 'M016 DOWN: frotas_app perdeu SELECT ou INSERT na fila';
  END IF;
  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid IN ('frotas.renave_stock_vehicles'::regclass, 'frotas.renave_operations_queue'::regclass)
     AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'M016 DOWN: RLS/FORCE nao esta intacto em veiculos e fila (% de 2)', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM pg_attribute
   WHERE attrelid = 'frotas.renave_operations_queue'::regclass AND NOT attisdropped
     AND attname IN ('cancels_operation_id', 'vehicle_vin_snapshot', 'vehicle_plate_snapshot',
                     'vehicle_brand_snapshot', 'vehicle_model_snapshot');
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'M016 DOWN: % coluna(s) da 016 ainda presente(s)', v_n;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_renave_ops_before_insert'
              AND tgrelid = 'frotas.renave_operations_queue'::regclass) THEN
    RAISE EXCEPTION 'M016 DOWN: gatilho ainda presente';
  END IF;
END $m016_down_post$;
