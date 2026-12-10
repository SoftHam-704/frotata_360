-- ============================================================================
-- SoftHam Frotas 360 — Migration 013 (correcao de direcao do documento fiscal digitado)
-- Re-auditoria fiscal (decisao aprovada pela direcao em 2026-12-10). Corrige/estende a 011 (congelada).
-- 100% ADITIVA: so substitui o corpo da funcao do gatilho de identidade (CREATE OR REPLACE). Nenhuma tabela,
-- coluna, restricao, politica ou permissao muda; o gatilho continua o mesmo, ligado a mesma funcao.
--
-- Regra nova: a DIRECAO de um documento muda SOMENTE quando, ao mesmo tempo:
--   1. a sessao da transacao declarou app.fiscal_direction_fix = 'on' (so a rota de correcao faz isso, com a linha travada);
--   2. a origem antiga e a nova sao 'DIGITADA';
--   3. nao existe nenhum XML guardado para o documento;
--   4. nao ha vinculo legado (stock_vehicle_id, operation_id) antes nem depois;
--   5. nao ha vinculo generico (asset_kind, asset_id) antes nem depois.
-- Todas as demais protecoes de identidade da 011 (chave, partes da chave, origem, criacao) seguem identicas.
-- Transacao unica: aberta e fechada por scripts/run-migrations.mjs
-- (este arquivo nao contem controle de transacao).
-- Banco alvo: renave (PostgreSQL 16) — schema unico frotas. Depois de aplicada, fica CONGELADA.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '5min';

DO $m013_pre$
BEGIN
  IF to_regclass('frotas.fiscal_documents') IS NULL OR to_regclass('frotas.fiscal_document_xml') IS NULL THEN
    RAISE EXCEPTION 'M013 abortada: a 011 nao esta aplicada. Nada foi alterado.';
  END IF;
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'frotas' AND table_name = 'fiscal_documents'
        AND column_name IN ('asset_kind', 'asset_id')) <> 2 THEN
    RAISE EXCEPTION 'M013 abortada: a 012 nao esta aplicada (colunas asset_kind/asset_id ausentes). Nada foi alterado.';
  END IF;
  IF to_regprocedure('frotas.fn_fiscal_documents_identity_guard()') IS NULL THEN
    RAISE EXCEPTION 'M013 abortada: funcao do gatilho de identidade ausente. Nada foi alterado.';
  END IF;
END $m013_pre$;

CREATE OR REPLACE FUNCTION frotas.fn_fiscal_documents_identity_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
BEGIN
  IF NEW.access_key IS DISTINCT FROM OLD.access_key
     OR NEW.key_uf_code IS DISTINCT FROM OLD.key_uf_code
     OR NEW.key_year_month IS DISTINCT FROM OLD.key_year_month
     OR NEW.key_issuer_document IS DISTINCT FROM OLD.key_issuer_document
     OR NEW.key_model IS DISTINCT FROM OLD.key_model
     OR NEW.key_series IS DISTINCT FROM OLD.key_series
     OR NEW.key_number IS DISTINCT FROM OLD.key_number
     OR NEW.origin IS DISTINCT FROM OLD.origin
     OR (NEW.direction IS DISTINCT FROM OLD.direction
         AND NOT (
               coalesce(current_setting('app.fiscal_direction_fix', true), '') = 'on'
           AND OLD.origin = 'DIGITADA'
           AND NEW.origin = 'DIGITADA'
           AND NOT EXISTS (SELECT 1 FROM frotas.fiscal_document_xml x
                            WHERE x.empresa_id = OLD.empresa_id AND x.fiscal_document_id = OLD.id)
           AND OLD.stock_vehicle_id IS NULL AND NEW.stock_vehicle_id IS NULL
           AND OLD.operation_id IS NULL AND NEW.operation_id IS NULL
           AND OLD.asset_kind IS NULL AND NEW.asset_kind IS NULL
           AND OLD.asset_id IS NULL AND NEW.asset_id IS NULL))
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'fiscal_documents: identidade do documento % (chave, origem, direcao, criacao) nao muda', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;

DO $m013_assert$
BEGIN
  IF to_regprocedure('frotas.fn_fiscal_documents_identity_guard()') IS NULL THEN
    RAISE EXCEPTION 'M013: funcao fn_fiscal_documents_identity_guard ausente ao final';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_fiscal_documents_identity_guard'
                  AND tgrelid = 'frotas.fiscal_documents'::regclass AND NOT tgisinternal AND tgenabled <> 'D') THEN
    RAISE EXCEPTION 'M013: gatilho trg_fiscal_documents_identity_guard ausente ou desligado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'frotas.fiscal_documents'::regclass
                  AND relrowsecurity AND relforcerowsecurity) THEN
    RAISE EXCEPTION 'M013: FORCE ROW LEVEL SECURITY ausente em fiscal_documents';
  END IF;
END $m013_assert$;
