-- ============================================================================
-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 011
-- So vale ANTES da primeira gravacao real (adendo 01, instrucao 5).
-- Depois disso a correcao e a migration 012. XML guardado nunca e apagado por reversao.
-- Remove EXCLUSIVAMENTE o que a 011 criou, sem efeito em objetos de terceiros.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m011_down_guard$
DECLARE
  v_t text;
  v_n bigint;
BEGIN
  -- Contagem sob dono sem BYPASSRLS exige NO FORCE (senao conta 0 e apagaria dado)
  FOREACH v_t IN ARRAY ARRAY['fiscal_document_xml', 'fiscal_rule_matrix',
                             'garage_dashboard_settings', 'renave_stock_price_history'] LOOP
    IF to_regclass('frotas.' || v_t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE frotas.%I NO FORCE ROW LEVEL SECURITY', v_t);
      EXECUTE format('SELECT count(*) FROM frotas.%I', v_t) INTO v_n;
      IF v_n > 0 THEN
        RAISE EXCEPTION 'M011 DOWN abortado: frotas.% tem % linha(s). A reversao so vale antes da primeira gravacao real; corrija com a 012.', v_t, v_n;
      END IF;
    END IF;
  END LOOP;

  IF to_regclass('frotas.fiscal_documents') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE frotas.fiscal_documents NO FORCE ROW LEVEL SECURITY';
    EXECUTE $q$
      SELECT count(*) FROM frotas.fiscal_documents
       WHERE NOT (created_by = 'migration:011' AND origin = 'DIGITADA' AND updated_at = created_at
                  AND status IS NULL AND fiscal_operation_type IS NULL
                  AND issuer_document IS NULL AND issuer_name IS NULL
                  AND recipient_document IS NULL AND recipient_name IS NULL
                  AND doc_series IS NULL AND doc_number IS NULL AND issued_at IS NULL
                  AND total_value_cents IS NULL AND authorization_protocol IS NULL)
    $q$ INTO v_n;
    IF v_n > 0 THEN
      RAISE EXCEPTION 'M011 DOWN abortado: % documento(s) fiscal(is) com gravacao real. Corrija com a 012.', v_n;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'frotas.renave_stock_vehicles'::regclass
              AND attname = 'stock_entry_at' AND NOT attisdropped) THEN
    ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
    EXECUTE $q$
      SELECT count(*) FROM frotas.renave_stock_vehicles
       WHERE (stock_entry_at IS NOT NULL AND stock_entry_at_source IS DISTINCT FROM 'DERIVADA')
          OR (ready_for_sale_at IS NOT NULL AND ready_for_sale_at_source IS DISTINCT FROM 'DERIVADA')
          OR ready_for_sale_at IS NOT NULL
          OR (sold_at IS NOT NULL AND sold_at_source IS DISTINCT FROM 'DERIVADA')
          OR listed_price_cents IS NOT NULL
          OR aptitude_source IS NOT NULL OR aptitude_declared_by IS NOT NULL OR aptitude_declared_at IS NOT NULL
    $q$ INTO v_n;
    ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;
    IF v_n > 0 THEN
      RAISE EXCEPTION 'M011 DOWN abortado: % veiculo(s) com data, preco ou aptidao informados. Corrija com a 012.', v_n;
    END IF;
  END IF;
END $m011_down_guard$;

DROP TABLE IF EXISTS frotas.fiscal_document_xml;
DROP TABLE IF EXISTS frotas.fiscal_documents;
DROP TABLE IF EXISTS frotas.renave_stock_price_history;
DROP TABLE IF EXISTS frotas.fiscal_rule_matrix;
DROP TABLE IF EXISTS frotas.garage_dashboard_settings;
DROP FUNCTION IF EXISTS frotas.fn_fiscal_rule_matrix_guard();
DROP FUNCTION IF EXISTS frotas.fn_fiscal_documents_touch();
DROP FUNCTION IF EXISTS frotas.fn_fiscal_documents_identity_guard();

ALTER TABLE frotas.renave_operations_queue DROP CONSTRAINT IF EXISTS uq_renave_ops_empresa_id;

DROP INDEX IF EXISTS frotas.idx_rsv_empresa_stock_entry_at;
DROP INDEX IF EXISTS frotas.idx_rsv_empresa_sold_at;

ALTER TABLE frotas.renave_stock_vehicles
  DROP CONSTRAINT IF EXISTS chk_rsv_aptitude_declaration,
  DROP CONSTRAINT IF EXISTS chk_rsv_listed_price,
  DROP CONSTRAINT IF EXISTS chk_rsv_sold_at_source,
  DROP CONSTRAINT IF EXISTS chk_rsv_ready_for_sale_at_source,
  DROP CONSTRAINT IF EXISTS chk_rsv_stock_entry_at_source;

ALTER TABLE frotas.renave_stock_vehicles
  DROP COLUMN IF EXISTS aptitude_declared_at,
  DROP COLUMN IF EXISTS aptitude_declared_by,
  DROP COLUMN IF EXISTS aptitude_source,
  DROP COLUMN IF EXISTS listed_price_cents,
  DROP COLUMN IF EXISTS sold_at_source,
  DROP COLUMN IF EXISTS sold_at,
  DROP COLUMN IF EXISTS ready_for_sale_at_source,
  DROP COLUMN IF EXISTS ready_for_sale_at,
  DROP COLUMN IF EXISTS stock_entry_at_source,
  DROP COLUMN IF EXISTS stock_entry_at;

DO $m011_down_assert$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'frotas.renave_stock_vehicles'::regclass
                  AND relrowsecurity AND relforcerowsecurity)
  OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'frotas.renave_operations_queue'::regclass
                  AND relrowsecurity AND relforcerowsecurity) THEN
    RAISE EXCEPTION 'M011 DOWN: FORCE ROW LEVEL SECURITY nao restaurado nas tabelas RENAVE';
  END IF;
END $m011_down_assert$;
