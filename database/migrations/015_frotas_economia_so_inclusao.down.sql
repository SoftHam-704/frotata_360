-- ============================================================================
-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 015
-- Devolve o GRANT de UPDATE e DELETE em frotas.audited_savings ao frotas_app e o DEFAULT antigo de audit_status ('AUDITADA').
-- ATENCAO: reverter reabre a possibilidade de o app reescrever/apagar economia e de uma linha sem audit_status entrar como
-- AUDITADA. Use so para voltar ao codigo anterior a T5. Nenhum dado e alterado; nenhum DELETE; RLS/FORCE preservados.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m015_down_pre$
BEGIN
  IF to_regclass('frotas.audited_savings') IS NULL THEN
    RAISE EXCEPTION 'M015 DOWN abortado: frotas.audited_savings ausente. Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frotas_app') THEN
    RAISE EXCEPTION 'M015 DOWN abortado: papel frotas_app ausente. Nada foi alterado.';
  END IF;
END $m015_down_pre$;

GRANT UPDATE, DELETE ON frotas.audited_savings TO frotas_app;
ALTER TABLE frotas.audited_savings ALTER COLUMN audit_status SET DEFAULT 'AUDITADA';

DO $m015_down_post$
DECLARE
  v_n bigint;
BEGIN
  IF NOT has_table_privilege('frotas_app', 'frotas.audited_savings', 'UPDATE')
     OR NOT has_table_privilege('frotas_app', 'frotas.audited_savings', 'DELETE') THEN
    RAISE EXCEPTION 'M015 DOWN: GRANT de UPDATE/DELETE nao restaurado';
  END IF;
  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid = 'frotas.audited_savings'::regclass AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'M015 DOWN: RLS/FORCE de audited_savings nao esta intacto';
  END IF;
END $m015_down_post$;
