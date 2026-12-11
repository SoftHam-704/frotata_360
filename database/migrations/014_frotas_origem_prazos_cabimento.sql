-- ============================================================================
-- SoftHam Frotas 360 — Migration 014 (origem dos prazos, cabimento da NIC, elegibilidade SNE desconhecida,
-- economias antigas "nao auditadas")
-- War game v5, fase T2 (D-54, D-55, D-56, D-44 revisada, adendo 01 ajuste 6). Fontes juridicas: TF-fontes-juridicas.md.
-- 100% ADITIVA: so adiciona colunas/restricoes e relaxa NOT NULL de sne_eligible. Nenhuma tabela, politica, FORCE
-- ou permissao e removida. NENHUM DELETE. Nenhum dado e apagado: o que muda de estado (sne_eligible, audit_status)
-- preserva o valor antigo em coluna propria.
--
-- O que muda:
--   1. traffic_fines.driver_id_deadline_source / sne_deadline_source e vehicles.crlv_expires_at_source:
--      origem do prazo = NOTIFICACAO | INFORMADO | LEGADO_PADRAO (ou NULL = sem prazo/desconhecido).
--   2. traffic_fines.notification_date (DATE): dia civil de Sao Paulo da notificacao (base do prazo de indicacao).
--   3. traffic_fines.admite_indicacao BOOLEAN NULL (D-56): cabe indicacao de condutor? NULL = sem dado.
--   4. traffic_fines.sne_eligible passa a aceitar NULL (desconhecido) e perde o DEFAULT FALSE. O legado com TRUE
--      fixo (valor padrao gravado pela API, nao informado) vira NULL; o valor antigo fica em sne_eligible_legacy e a
--      marca em sne_eligible_source = 'LEGADO_PADRAO'. FALSE antigo permanece FALSE (conservador: nao credita).
--   5. audited_savings.audit_status / audit_status_reason: toda economia existente na data desta migration vira
--      'NAO_AUDITADA' (sem apagar, a trilha e so inclusao). Motivo: o criterio novo (D-52 a) exige admite_indicacao = true,
--      prazo de fonte e aceite do proprio condutor, e nenhum desses dados existia. Linhas novas nascem 'AUDITADA'.
--
-- REGRA DO BACKFILL (medida por comparacao de intervalo, sem adivinhar por hora do dia):
--   a) driver_id_deadline - created_at igual a 48 horas  -> LEGADO_PADRAO (prazo padrao da API antiga)
--   b) sne_deadline       - created_at igual a 5 dias    -> LEGADO_PADRAO (idem)
--   c) crlv_expires_at    - created_at (ou updated_at) igual a 365 dias -> LEGADO_PADRAO (idem; a API antiga gravava
--      agora + 365 d quando a data nao vinha, na criacao e na edicao do veiculo)
--   d) qualquer outro prazo nao nulo -> INFORMADO (veio de alguem; a origem exata nao e recuperavel).
--   e) prazo nulo -> origem NULL.
--   "Igual" tem tolerancia de +-300 segundos: a API calculava agora + 48 h no processo Node e o banco gravava created_at
--   = NOW() depois, com algum atraso de rede/fila; a igualdade em microssegundos nao acontece. O erro tolerado cai do
--   lado seguro: marcar como LEGADO_PADRAO um prazo realmente informado so o mostra como "prazo a confirmar".
--   Residual conhecido: CRLV padrao gravado por edicao em data diferente de created_at/updated_at nao e detectavel
--   e fica INFORMADO.
--
-- RLS: as 3 tabelas continuam ENABLE + FORCE. O backfill roda com NO FORCE (dono sem BYPASSRLS enxerga tudo) e o FORCE
-- e restaurado na mesma transacao, com conferencia de contagem antes/depois e do estado do FORCE.
-- Transacao unica: aberta e fechada por scripts/run-migrations.mjs (este arquivo nao contem controle de transacao).
-- Banco alvo: renave (PostgreSQL 16) — schema unico frotas. Depois de aplicada, fica CONGELADA.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '5min';

DO $m014_pre$
BEGIN
  IF to_regclass('frotas.traffic_fines') IS NULL
     OR to_regclass('frotas.vehicles') IS NULL
     OR to_regclass('frotas.audited_savings') IS NULL THEN
    RAISE EXCEPTION 'M014 abortada: tabelas traffic_fines/vehicles/audited_savings ausentes (001 nao aplicada). Nada foi alterado.';
  END IF;
  IF to_regprocedure('frotas.fn_fiscal_documents_identity_guard()') IS NULL THEN
    RAISE EXCEPTION 'M014 abortada: a 013 nao esta aplicada. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'frotas' AND table_name = 'traffic_fines' AND column_name = 'admite_indicacao') THEN
    RAISE EXCEPTION 'M014 abortada: traffic_fines.admite_indicacao ja existe (014 parcial?). Nada foi alterado.';
  END IF;
END $m014_pre$;

-- ---------------------------------------------------------------------------
-- 1. Colunas novas (todas anulaveis, sem DEFAULT, exceto audit_status)
-- ---------------------------------------------------------------------------
ALTER TABLE frotas.traffic_fines
  ADD COLUMN driver_id_deadline_source TEXT
    CONSTRAINT chk_fines_driver_id_deadline_source
    CHECK (driver_id_deadline_source IN ('NOTIFICACAO', 'INFORMADO', 'LEGADO_PADRAO')),
  ADD COLUMN sne_deadline_source TEXT
    CONSTRAINT chk_fines_sne_deadline_source
    CHECK (sne_deadline_source IN ('NOTIFICACAO', 'INFORMADO', 'LEGADO_PADRAO')),
  ADD COLUMN notification_date DATE,
  ADD COLUMN admite_indicacao BOOLEAN,
  ADD COLUMN sne_eligible_source TEXT
    CONSTRAINT chk_fines_sne_eligible_source
    CHECK (sne_eligible_source IN ('INFORMADO', 'LEGADO_PADRAO')),
  ADD COLUMN sne_eligible_legacy BOOLEAN;

ALTER TABLE frotas.vehicles
  ADD COLUMN crlv_expires_at_source TEXT
    CONSTRAINT chk_vehicles_crlv_expires_at_source
    CHECK (crlv_expires_at_source IN ('NOTIFICACAO', 'INFORMADO', 'LEGADO_PADRAO'));

ALTER TABLE frotas.audited_savings
  ADD COLUMN audit_status TEXT NOT NULL DEFAULT 'AUDITADA'
    CONSTRAINT chk_savings_audit_status CHECK (audit_status IN ('AUDITADA', 'NAO_AUDITADA')),
  ADD COLUMN audit_status_reason TEXT;

-- sne_eligible: NULL = desconhecido (adendo 01, ajuste 6). Sem DEFAULT: a API passa a gravar o valor informado ou NULL.
ALTER TABLE frotas.traffic_fines ALTER COLUMN sne_eligible DROP NOT NULL;
ALTER TABLE frotas.traffic_fines ALTER COLUMN sne_eligible DROP DEFAULT;

-- ---------------------------------------------------------------------------
-- 2. Backfill (NO FORCE so durante este bloco; FORCE restaurado ao final; contagens conferidas)
-- ---------------------------------------------------------------------------
DO $m014_backfill$
DECLARE
  v_ctx text;
  v_tol constant numeric := 300;               -- segundos
  v_fines_before bigint;
  v_veh_before bigint;
  v_sav_before bigint;
  v_fines_after bigint;
  v_veh_after bigint;
  v_sav_after bigint;
  v_n bigint;
BEGIN
  v_ctx := current_setting('app.empresa_id', true);
  IF coalesce(v_ctx, '') <> '' THEN
    RAISE EXCEPTION 'M014: app.empresa_id ja estava definido (%) antes do preenchimento; aplique por conexao limpa', v_ctx;
  END IF;

  ALTER TABLE frotas.traffic_fines NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.vehicles NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.audited_savings NO FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_fines_before FROM frotas.traffic_fines;
  SELECT count(*) INTO v_veh_before FROM frotas.vehicles;
  SELECT count(*) INTO v_sav_before FROM frotas.audited_savings;

  -- a) prazo de indicacao: 48 h = LEGADO_PADRAO; outro valor nao nulo = INFORMADO
  UPDATE frotas.traffic_fines
     SET driver_id_deadline_source = CASE
           WHEN abs(extract(epoch FROM (driver_id_deadline - created_at)) - 48 * 3600) <= v_tol THEN 'LEGADO_PADRAO'
           ELSE 'INFORMADO' END
   WHERE driver_id_deadline IS NOT NULL AND driver_id_deadline_source IS NULL;

  -- b) prazo SNE: 5 dias = LEGADO_PADRAO; outro valor nao nulo = INFORMADO
  UPDATE frotas.traffic_fines
     SET sne_deadline_source = CASE
           WHEN abs(extract(epoch FROM (sne_deadline - created_at)) - 5 * 86400) <= v_tol THEN 'LEGADO_PADRAO'
           ELSE 'INFORMADO' END
   WHERE sne_deadline IS NOT NULL AND sne_deadline_source IS NULL;

  -- c) elegibilidade SNE: TRUE antigo era valor fixo da API -> desconhecido; valor antigo preservado
  UPDATE frotas.traffic_fines
     SET sne_eligible_legacy = sne_eligible,
         sne_eligible_source = 'LEGADO_PADRAO',
         sne_eligible = NULL
   WHERE sne_eligible IS TRUE AND sne_eligible_source IS NULL;

  -- d) CRLV: agora + 365 d (na criacao ou na edicao) = LEGADO_PADRAO; outro valor nao nulo = INFORMADO
  UPDATE frotas.vehicles
     SET crlv_expires_at_source = CASE
           WHEN abs(extract(epoch FROM (crlv_expires_at - created_at)) - 365 * 86400) <= v_tol
             OR abs(extract(epoch FROM (crlv_expires_at - updated_at)) - 365 * 86400) <= v_tol THEN 'LEGADO_PADRAO'
           ELSE 'INFORMADO' END
   WHERE crlv_expires_at IS NOT NULL AND crlv_expires_at_source IS NULL;

  -- e) economias existentes: nenhuma passa no criterio novo (D-55)
  UPDATE frotas.audited_savings
     SET audit_status = 'NAO_AUDITADA',
         audit_status_reason = 'LEGADO_ANTES_DO_CRITERIO_D52A: sem admite_indicacao, prazo de fonte e aceite verificavel do condutor'
   WHERE audit_status = 'AUDITADA' AND audit_status_reason IS NULL;

  SELECT count(*) INTO v_fines_after FROM frotas.traffic_fines;
  SELECT count(*) INTO v_veh_after FROM frotas.vehicles;
  SELECT count(*) INTO v_sav_after FROM frotas.audited_savings;
  IF v_fines_after <> v_fines_before OR v_veh_after <> v_veh_before OR v_sav_after <> v_sav_before THEN
    RAISE EXCEPTION 'M014 trava de contagem: multas % -> %, veiculos % -> %, economias % -> %',
      v_fines_before, v_fines_after, v_veh_before, v_veh_after, v_sav_before, v_sav_after;
  END IF;

  -- nenhuma linha com prazo nao nulo pode ter ficado sem origem
  SELECT count(*) INTO v_n FROM frotas.traffic_fines
   WHERE (driver_id_deadline IS NOT NULL AND driver_id_deadline_source IS NULL)
      OR (sne_deadline IS NOT NULL AND sne_deadline_source IS NULL);
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M014: % multa(s) com prazo sem origem apos o backfill', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM frotas.vehicles WHERE crlv_expires_at IS NOT NULL AND crlv_expires_at_source IS NULL;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M014: % veiculo(s) com CRLV sem origem apos o backfill', v_n;
  END IF;

  ALTER TABLE frotas.traffic_fines FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.vehicles FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.audited_savings FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid IN ('frotas.traffic_fines'::regclass, 'frotas.vehicles'::regclass, 'frotas.audited_savings'::regclass)
     AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'M014: RLS/FORCE nao restaurado nas 3 tabelas (% de 3)', v_n;
  END IF;
END $m014_backfill$;

-- ---------------------------------------------------------------------------
-- 3. Coerencia (depois do backfill): origem so existe junto do dado a que se refere
-- ---------------------------------------------------------------------------
ALTER TABLE frotas.traffic_fines
  ADD CONSTRAINT chk_fines_driver_id_deadline_coherent
    CHECK (driver_id_deadline IS NOT NULL OR driver_id_deadline_source IS NULL),
  ADD CONSTRAINT chk_fines_sne_deadline_coherent
    CHECK (sne_deadline IS NOT NULL OR sne_deadline_source IS NULL);
ALTER TABLE frotas.vehicles
  ADD CONSTRAINT chk_vehicles_crlv_coherent
    CHECK (crlv_expires_at IS NOT NULL OR crlv_expires_at_source IS NULL);

-- ---------------------------------------------------------------------------
-- 4. Permissoes (explicitas; colunas novas herdam o GRANT de tabela, reafirmado aqui)
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.traffic_fines, frotas.vehicles, frotas.audited_savings TO frotas_app;
