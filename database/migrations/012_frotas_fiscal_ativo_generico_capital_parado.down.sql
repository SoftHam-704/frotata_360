-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 012. Remove SOMENTE o que a 012 criou.
-- Aborta se houver dado nas colunas novas (nao apaga informacao informada pelo usuario).
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m012_down_guard$
DECLARE v_n bigint;
BEGIN
  ALTER TABLE frotas.fiscal_documents NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.garage_dashboard_settings NO FORCE ROW LEVEL SECURITY;
  SELECT count(*) INTO v_n FROM frotas.fiscal_documents WHERE asset_kind IS NOT NULL;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M012 DOWN abortado: % documento(s) com ativo vinculado. Corrija com a 013.', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM frotas.garage_dashboard_settings WHERE capital_parado_limit_days IS NOT NULL;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M012 DOWN abortado: % loja(s) com capital parado configurado. Corrija com a 013.', v_n;
  END IF;
END $m012_down_guard$;

DROP INDEX IF EXISTS frotas.idx_fd_asset;
ALTER TABLE frotas.fiscal_documents
  DROP CONSTRAINT IF EXISTS chk_fd_asset_shape,
  DROP CONSTRAINT IF EXISTS chk_fd_asset_pair,
  DROP COLUMN IF EXISTS asset_id,
  DROP COLUMN IF EXISTS asset_kind;
ALTER TABLE frotas.garage_dashboard_settings
  DROP CONSTRAINT IF EXISTS chk_gds_capital_parado,
  DROP COLUMN IF EXISTS capital_parado_limit_days;

ALTER TABLE frotas.fiscal_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE frotas.garage_dashboard_settings FORCE ROW LEVEL SECURITY;
