-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 013. Restaura o corpo EXATO da funcao da 011:
-- a direcao volta a ser imutavel. Nao toca em dado: documentos ja corrigidos ficam com a direcao corrigida.
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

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
     OR NEW.direction IS DISTINCT FROM OLD.direction
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'fiscal_documents: identidade do documento % (chave, origem, direcao, criacao) nao muda', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$fn$;
