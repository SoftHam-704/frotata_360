-- ============================================================================
-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 014
-- SO VALE ENQUANTO NADA NOVO TIVER SIDO GRAVADO PELA API NOVA (a origem do prazo, o cabimento da NIC e o "desconhecido"
-- de sne_eligible nao existem antes da 014; reverter depois de usados apagaria informacao de auditoria).
-- A reversao RECUSA (RAISE EXCEPTION, transacao desfeita) se encontrar qualquer um destes sinais de gravacao posterior:
--   * origem NOTIFICACAO em multa ou veiculo (so a API nova grava);
--   * origem INFORMADO em linha criada ou alterada DEPOIS do instante em que a 014 foi aplicada
--     (public.schema_migrations.applied_at; se esse registro nao existir, qualquer INFORMADO/NOTIFICACAO recusa);
--   * admite_indicacao nao nulo; sne_eligible_source = 'INFORMADO';
--   * sne_eligible NULL sem marca LEGADO_PADRAO (desconhecido gravado pela API nova: virar FALSE afirmaria "nao elegivel");
--   * economia (audited_savings) com audit_status = 'AUDITADA' (so a API nova cria; as anteriores a 014 marcou NAO_AUDITADA).
-- Quando nada disso existe, reverter e seguro: so restaura a forma antiga (sne_eligible NOT NULL DEFAULT FALSE, com o
-- valor antigo devolvido de sne_eligible_legacy) e remove as colunas aditivas. O backfill LEGADO_PADRAO/INFORMADO e
-- derivado e pode ser refeito. As economias 'NAO_AUDITADA' voltam a nao ter a marca (ficam como antes da 014).
-- Nenhum DELETE de linha; nenhuma tabela e removida; RLS/FORCE preservados.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m014_down$
DECLARE
  v_applied timestamptz;
  v_n bigint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'frotas' AND table_name = 'traffic_fines' AND column_name = 'admite_indicacao') THEN
    RAISE EXCEPTION 'M014 DOWN abortado: a 014 nao esta aplicada. Nada foi alterado.';
  END IF;

  IF to_regclass('public.schema_migrations') IS NOT NULL THEN
    EXECUTE $q$SELECT applied_at FROM public.schema_migrations WHERE version = '014'$q$ INTO v_applied;
  END IF;

  -- Contagem sob dono sem BYPASSRLS exige NO FORCE (senao conta 0 e reverteria dado)
  ALTER TABLE frotas.traffic_fines NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.vehicles NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.audited_savings NO FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_n FROM frotas.traffic_fines
   WHERE driver_id_deadline_source = 'NOTIFICACAO' OR sne_deadline_source = 'NOTIFICACAO'
      OR admite_indicacao IS NOT NULL
      OR sne_eligible_source = 'INFORMADO'
      OR notification_date IS NOT NULL
      OR (sne_eligible IS NULL AND sne_eligible_source IS NULL)
      OR (v_applied IS NULL AND (driver_id_deadline_source = 'INFORMADO' OR sne_deadline_source = 'INFORMADO'))
      OR (v_applied IS NOT NULL
          AND (driver_id_deadline_source = 'INFORMADO' OR sne_deadline_source = 'INFORMADO')
          AND (created_at > v_applied OR updated_at > v_applied));
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M014 DOWN abortado: % multa(s) com origem/cabimento/elegibilidade gravados depois da 014. Reverter apagaria informacao de auditoria.', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM frotas.vehicles
   WHERE crlv_expires_at_source = 'NOTIFICACAO'
      OR (v_applied IS NULL AND crlv_expires_at_source = 'INFORMADO')
      OR (v_applied IS NOT NULL AND crlv_expires_at_source = 'INFORMADO'
          AND (created_at > v_applied OR updated_at > v_applied));
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M014 DOWN abortado: % veiculo(s) com origem do CRLV gravada depois da 014.', v_n;
  END IF;

  -- economias pre-014 foram marcadas NAO_AUDITADA pela propria 014; qualquer AUDITADA nasceu depois (API nova)
  SELECT count(*) INTO v_n FROM frotas.audited_savings WHERE audit_status = 'AUDITADA';
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M014 DOWN abortado: % economia(s) AUDITADA(s) criada(s) depois da 014.', v_n;
  END IF;

  -- Seguro reverter: devolve a forma antiga
  UPDATE frotas.traffic_fines SET sne_eligible = coalesce(sne_eligible_legacy, FALSE) WHERE sne_eligible IS NULL;
  ALTER TABLE frotas.traffic_fines ALTER COLUMN sne_eligible SET DEFAULT FALSE;
  ALTER TABLE frotas.traffic_fines ALTER COLUMN sne_eligible SET NOT NULL;

  ALTER TABLE frotas.traffic_fines
    DROP CONSTRAINT IF EXISTS chk_fines_driver_id_deadline_coherent,
    DROP CONSTRAINT IF EXISTS chk_fines_sne_deadline_coherent,
    DROP COLUMN IF EXISTS driver_id_deadline_source,
    DROP COLUMN IF EXISTS sne_deadline_source,
    DROP COLUMN IF EXISTS notification_date,
    DROP COLUMN IF EXISTS admite_indicacao,
    DROP COLUMN IF EXISTS sne_eligible_source,
    DROP COLUMN IF EXISTS sne_eligible_legacy;
  ALTER TABLE frotas.vehicles
    DROP CONSTRAINT IF EXISTS chk_vehicles_crlv_coherent,
    DROP COLUMN IF EXISTS crlv_expires_at_source;
  ALTER TABLE frotas.audited_savings
    DROP COLUMN IF EXISTS audit_status,
    DROP COLUMN IF EXISTS audit_status_reason;

  ALTER TABLE frotas.traffic_fines FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.vehicles FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.audited_savings FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid IN ('frotas.traffic_fines'::regclass, 'frotas.vehicles'::regclass, 'frotas.audited_savings'::regclass)
     AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'M014 DOWN: RLS/FORCE nao restaurado nas 3 tabelas (% de 3)', v_n;
  END IF;
END $m014_down$;
