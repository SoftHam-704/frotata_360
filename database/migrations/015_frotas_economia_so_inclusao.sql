-- ============================================================================
-- SoftHam Frotas 360 — Migration 015 (economia auditada so por inclusao; audit_status sem padrao "bom")
-- War game v5, fase T5 (correcoes da auditoria), D-61 aprovada pela direcao em 2026-12-11.
-- 100% ADITIVA em dados: so retira permissoes e troca um valor padrao. NENHUM DELETE, nenhuma tabela/coluna/politica removida.
--
-- O que muda:
--   1. frotas_app perde UPDATE e DELETE em frotas.audited_savings (SELECT e INSERT continuam). O extrato de economia passa a
--      ser so de inclusao no proprio motor do PostgreSQL: nem um bug do app nem uma conta comprometida reescreve ou apaga
--      economia ja registrada. O codigo do app so faz INSERT ... ON CONFLICT DO NOTHING (exige INSERT, nao UPDATE) e SELECT;
--      deleteFinePg ja recusa apagar multa com economia (T4).
--   2. audit_status passa a ter DEFAULT 'NAO_AUDITADA' (a 014 deixou 'AUDITADA'). So o codigo grava 'AUDITADA', de forma
--      EXPLICITA e depois de passar por evaluateNicAvoidedCredit/evaluateSneCredit. Linha inserida sem esse campo (script,
--      SQL manual, codigo antigo) nunca entra nos totais por acidente.
--   As linhas que ja existem nao sao tocadas (continuam com o audit_status que tem).
--
-- RLS: audited_savings continua ENABLE + FORCE (conferido no fim). Transacao unica: aberta e fechada por
-- scripts/run-migrations.mjs (este arquivo nao contem controle de transacao).
-- Banco alvo: renave (PostgreSQL 16) — schema unico frotas. Depois de aplicada, fica CONGELADA.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m015_pre$
BEGIN
  IF to_regclass('frotas.audited_savings') IS NULL THEN
    RAISE EXCEPTION 'M015 abortada: frotas.audited_savings ausente (001 nao aplicada). Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'frotas' AND table_name = 'audited_savings' AND column_name = 'audit_status') THEN
    RAISE EXCEPTION 'M015 abortada: audited_savings.audit_status ausente (014 nao aplicada). Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frotas_app') THEN
    RAISE EXCEPTION 'M015 abortada: papel frotas_app ausente. Nada foi alterado.';
  END IF;
END $m015_pre$;

-- ---------------------------------------------------------------------------
-- 1. So inclusao: frotas_app nao altera nem apaga economia registrada
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE ON frotas.audited_savings FROM frotas_app;

-- ---------------------------------------------------------------------------
-- 2. audit_status explicito: o padrao deixa de ser "auditada"
-- ---------------------------------------------------------------------------
ALTER TABLE frotas.audited_savings ALTER COLUMN audit_status SET DEFAULT 'NAO_AUDITADA';

-- ---------------------------------------------------------------------------
-- 3. Pos-checagem (qualquer falha desfaz a transacao inteira)
-- ---------------------------------------------------------------------------
DO $m015_post$
DECLARE
  v_default text;
  v_n bigint;
BEGIN
  IF has_table_privilege('frotas_app', 'frotas.audited_savings', 'UPDATE') THEN
    RAISE EXCEPTION 'M015: frotas_app ainda tem UPDATE em audited_savings';
  END IF;
  IF has_table_privilege('frotas_app', 'frotas.audited_savings', 'DELETE') THEN
    RAISE EXCEPTION 'M015: frotas_app ainda tem DELETE em audited_savings';
  END IF;
  IF NOT has_table_privilege('frotas_app', 'frotas.audited_savings', 'SELECT')
     OR NOT has_table_privilege('frotas_app', 'frotas.audited_savings', 'INSERT') THEN
    RAISE EXCEPTION 'M015: frotas_app perdeu SELECT ou INSERT em audited_savings';
  END IF;

  SELECT column_default INTO v_default
    FROM information_schema.columns
   WHERE table_schema = 'frotas' AND table_name = 'audited_savings' AND column_name = 'audit_status';
  IF v_default IS NULL OR v_default NOT LIKE '%NAO_AUDITADA%' THEN
    RAISE EXCEPTION 'M015: audit_status sem DEFAULT NAO_AUDITADA (atual: %)', coalesce(v_default, 'nenhum');
  END IF;

  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid = 'frotas.audited_savings'::regclass AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'M015: RLS/FORCE de audited_savings nao esta intacto';
  END IF;
END $m015_post$;
