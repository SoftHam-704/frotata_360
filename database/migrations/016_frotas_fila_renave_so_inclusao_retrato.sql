-- ============================================================================
-- SoftHam Frotas 360 — Migration 016 (Livro RENAVE: fila so inclusao + referencia de cancelamento + retrato do veiculo)
-- War game v6, adendo 01, fase H3-M. D-68r, D-78r, D-85, D-88, D-90 aprovadas e D-91 = (b) em 2026-12-12.
-- ADITIVA: retira UPDATE e DELETE do frotas_app na fila; cria 5 colunas, 2 CHECKs, 1 FK, 1 indice unico parcial,
-- 1 funcao e 1 gatilho; preenche o retrato das operacoes existentes. Nenhum dado apagado; nada existente sai,
-- muda de nome ou de tipo. (O unico DELETE do arquivo e a tentativa, que DEVE falhar, dentro do autoteste desfeito.)
--
-- O que muda:
--   1. frotas_app perde UPDATE e DELETE em frotas.renave_operations_queue (SELECT e INSERT continuam): o Livro do
--      art. 330 do CTB fica so de inclusao no proprio PostgreSQL. O app nunca altera nem apaga a fila.
--   2. cancels_operation_id: preenchida se e somente se operation_type = 'CANCELAMENTO'; FK composta
--      (empresa_id, cancels_operation_id) -> (empresa_id, id); nao referencia a si mesma; no maximo um cancelamento
--      por operacao (indice unico parcial, que tambem serve a regra de operacao efetiva).
--   3. Retrato (chassi, placa, marca, modelo) em cada operacao, gravado pelo gatilho BEFORE INSERT a partir da linha do
--      veiculo da mesma empresa. AUTORITATIVO: o que vier no INSERT e ignorado. O gatilho tambem recusa cancelamento
--      de cancelamento e cancelamento de operacao de outro veiculo.
--   As operacoes existentes recebem a identidade atual do veiculo, que e a de cada uma: nenhum UPDATE do app altera
--   chassi, placa, marca ou modelo (renave-dealer-pg.ts:1100,1241,1416,1505,1544,1718).
--
-- RLS: fila e veiculos continuam ENABLE + FORCE. Leituras e preenchimento rodam com NO FORCE (dono sem BYPASSRLS
-- enxerga tudo; superusuario ignora a RLS de qualquer forma) e o FORCE volta na mesma transacao, conferido.
-- O SET NOT NULL do retrato e verificado pelo motor sobre todas as linhas, independente de RLS.
-- Autoteste: com veiculo no banco, prova o gatilho sob RLS como frotas_app numa subtransacao desfeita; se o aplicador
-- nao puder assumir frotas_app, a migration aborta. Sem veiculo (base nova): NOTICE e o autoteste nao roda.
-- Transacao unica: aberta e fechada por scripts/run-migrations.mjs (este arquivo nao contem controle de transacao).
-- Aplicador: dono das tabelas (hoje webadmin, D-91 (b)). Banco alvo: renave (PostgreSQL 16). Depois de aplicada, CONGELADA.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '5min';

-- ---------------------------------------------------------------------------
-- 0. Pre-checagem de catalogo (aborta antes de qualquer alteracao)
-- ---------------------------------------------------------------------------
DO $m016_pre$
DECLARE
  v_n bigint;
BEGIN
  IF to_regclass('frotas.renave_operations_queue') IS NULL OR to_regclass('frotas.renave_stock_vehicles') IS NULL THEN
    RAISE EXCEPTION 'M016 abortada: fila ou veiculos RENAVE ausentes (009 nao aplicada). Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frotas_app') THEN
    RAISE EXCEPTION 'M016 abortada: papel frotas_app ausente. Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_renave_ops_empresa_id' AND contype = 'u'
                  AND conrelid = 'frotas.renave_operations_queue'::regclass) THEN
    RAISE EXCEPTION 'M016 abortada: ancora uq_renave_ops_empresa_id ausente (011 nao aplicada). Nada foi alterado.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_renave_op_vehicle' AND contype = 'f'
                  AND conrelid = 'frotas.renave_operations_queue'::regclass) THEN
    RAISE EXCEPTION 'M016 abortada: FK fk_renave_op_vehicle ausente; o retrato depende dela. Nada foi alterado.';
  END IF;
  SELECT count(*) INTO v_n FROM pg_attribute
   WHERE attrelid = 'frotas.renave_stock_vehicles'::regclass AND NOT attisdropped
     AND attname IN ('vin_chassi', 'plate', 'brand', 'model');
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'M016 abortada: renave_stock_vehicles sem vin_chassi/plate/brand/model (% de 4). Nada foi alterado.', v_n;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'frotas.renave_operations_queue'::regclass AND NOT attisdropped
              AND attname IN ('cancels_operation_id', 'vehicle_vin_snapshot', 'vehicle_plate_snapshot',
                              'vehicle_brand_snapshot', 'vehicle_model_snapshot')) THEN
    RAISE EXCEPTION 'M016 abortada: coluna da 016 ja existe na fila (016 parcial ou criada fora do repositorio). Nada foi alterado.';
  END IF;
  IF to_regprocedure('frotas.fn_renave_ops_before_insert()') IS NOT NULL THEN
    RAISE EXCEPTION 'M016 abortada: frotas.fn_renave_ops_before_insert() ja existe. Nada foi alterado.';
  END IF;
  IF coalesce(current_setting('app.empresa_id', true), '') <> '' THEN
    RAISE EXCEPTION 'M016 abortada: app.empresa_id ja definido; aplique por conexao limpa. Nada foi alterado.';
  END IF;
END $m016_pre$;

-- ---------------------------------------------------------------------------
-- 1. Travas na ordem do app (veiculo antes da fila: renave-dealer-pg.ts:1191 -> 1286; 1375 -> 1450)
-- ---------------------------------------------------------------------------
LOCK TABLE frotas.renave_stock_vehicles, frotas.renave_operations_queue IN ACCESS EXCLUSIVE MODE;

-- ---------------------------------------------------------------------------
-- 2. Pre-checagem de dados: nenhum CANCELAMENTO antigo (H0: nenhum). Contagem com NO FORCE (dono sem BYPASSRLS).
-- ---------------------------------------------------------------------------
DO $m016_pre_dados$
DECLARE
  v_n bigint;
BEGIN
  ALTER TABLE frotas.renave_operations_queue NO FORCE ROW LEVEL SECURITY;
  SELECT count(*) INTO v_n FROM frotas.renave_operations_queue WHERE operation_type = 'CANCELAMENTO';
  ALTER TABLE frotas.renave_operations_queue FORCE ROW LEVEL SECURITY;
  IF v_n > 0 THEN
    RAISE EXCEPTION 'M016 abortada: % operacao(oes) CANCELAMENTO ja existem sem referencia; a regra CANCELAMENTO <=> referencia nao se aplica a elas. Nada foi alterado.', v_n;
  END IF;
END $m016_pre_dados$;

-- ---------------------------------------------------------------------------
-- 3. So inclusao: frotas_app nao altera nem apaga o Livro
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE ON frotas.renave_operations_queue FROM frotas_app;

-- ---------------------------------------------------------------------------
-- 4. Colunas novas (anulaveis ate o preenchimento; sem IF NOT EXISTS: estado parcial aborta na pre-checagem)
-- ---------------------------------------------------------------------------
ALTER TABLE frotas.renave_operations_queue
  ADD COLUMN cancels_operation_id   TEXT,
  ADD COLUMN vehicle_vin_snapshot   TEXT,
  ADD COLUMN vehicle_plate_snapshot TEXT,
  ADD COLUMN vehicle_brand_snapshot TEXT,
  ADD COLUMN vehicle_model_snapshot TEXT;

COMMENT ON COLUMN frotas.renave_operations_queue.cancels_operation_id IS
  'So em CANCELAMENTO: id da operacao cancelada (mesma empresa e mesmo veiculo). A operacao original nunca e alterada (D-68r).';
COMMENT ON COLUMN frotas.renave_operations_queue.vehicle_vin_snapshot IS
  'Retrato do chassi no momento da operacao, gravado pelo gatilho trg_renave_ops_before_insert (D-88). Operacoes anteriores a 016: identidade vigente na aplicacao.';
COMMENT ON COLUMN frotas.renave_operations_queue.vehicle_plate_snapshot IS 'Retrato da placa (D-88). Ver vehicle_vin_snapshot.';
COMMENT ON COLUMN frotas.renave_operations_queue.vehicle_brand_snapshot IS 'Retrato da marca (D-88). Ver vehicle_vin_snapshot.';
COMMENT ON COLUMN frotas.renave_operations_queue.vehicle_model_snapshot IS 'Retrato do modelo (D-88). Ver vehicle_vin_snapshot.';

-- ---------------------------------------------------------------------------
-- 5. Preenchimento do retrato (NO FORCE so neste bloco; FORCE restaurado e conferido; trava de contagem)
-- ---------------------------------------------------------------------------
DO $m016_fill$
DECLARE
  v_ref_ops     bigint;
  v_orphans     bigint;
  v_upd         bigint;
  v_null        bigint;
  v_diff        bigint;
  v_n           bigint;
  v_por_empresa text;
BEGIN
  ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.renave_operations_queue NO FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_ref_ops FROM frotas.renave_operations_queue;
  SELECT count(*) INTO v_orphans FROM frotas.renave_operations_queue o
   WHERE NOT EXISTS (SELECT 1 FROM frotas.renave_stock_vehicles v
                      WHERE v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id);
  IF v_orphans > 0 THEN
    RAISE EXCEPTION 'M016: % operacao(oes) sem linha de veiculo na mesma empresa (FK violada?); nada foi gravado', v_orphans;
  END IF;

  UPDATE frotas.renave_operations_queue o
     SET vehicle_vin_snapshot   = v.vin_chassi,
         vehicle_plate_snapshot = v.plate,
         vehicle_brand_snapshot = v.brand,
         vehicle_model_snapshot = v.model
    FROM frotas.renave_stock_vehicles v
   WHERE v.empresa_id = o.empresa_id
     AND v.id = o.stock_vehicle_id;
  GET DIAGNOSTICS v_upd = ROW_COUNT;
  IF v_upd <> v_ref_ops THEN
    RAISE EXCEPTION 'M016 trava de contagem: retrato gravado em % de % operacao(oes)', v_upd, v_ref_ops;
  END IF;

  SELECT count(*) INTO v_null FROM frotas.renave_operations_queue
   WHERE vehicle_vin_snapshot IS NULL OR vehicle_plate_snapshot IS NULL
      OR vehicle_brand_snapshot IS NULL OR vehicle_model_snapshot IS NULL;
  IF v_null > 0 THEN
    RAISE EXCEPTION 'M016: % operacao(oes) sem retrato apos o preenchimento', v_null;
  END IF;

  SELECT count(*) INTO v_diff
    FROM frotas.renave_operations_queue o
    JOIN frotas.renave_stock_vehicles v ON v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id
   WHERE o.vehicle_vin_snapshot   IS DISTINCT FROM v.vin_chassi
      OR o.vehicle_plate_snapshot IS DISTINCT FROM v.plate
      OR o.vehicle_brand_snapshot IS DISTINCT FROM v.brand
      OR o.vehicle_model_snapshot IS DISTINCT FROM v.model;
  IF v_diff > 0 THEN
    RAISE EXCEPTION 'M016: % retrato(s) diferente(s) da linha do veiculo apos o preenchimento', v_diff;
  END IF;

  SELECT coalesce(string_agg(s.empresa_id::text || ':' || s.n::text, ', ' ORDER BY s.empresa_id), 'nenhuma')
    INTO v_por_empresa
    FROM (SELECT empresa_id, count(*) AS n FROM frotas.renave_operations_queue GROUP BY empresa_id) s;

  ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.renave_operations_queue FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid IN ('frotas.renave_stock_vehicles'::regclass, 'frotas.renave_operations_queue'::regclass)
     AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'M016: RLS/FORCE nao restaurado em veiculos e fila (% de 2)', v_n;
  END IF;

  RAISE NOTICE 'M016 retrato: % operacao(oes) preenchida(s) de %; divergencias 0 (empresa:operacoes = %)',
    v_upd, v_ref_ops, v_por_empresa;
END $m016_fill$;

-- O motor confere todas as linhas aqui, independente de RLS: qualquer retrato nulo aborta a transacao.
ALTER TABLE frotas.renave_operations_queue
  ALTER COLUMN vehicle_vin_snapshot   SET NOT NULL,
  ALTER COLUMN vehicle_plate_snapshot SET NOT NULL,
  ALTER COLUMN vehicle_brand_snapshot SET NOT NULL,
  ALTER COLUMN vehicle_model_snapshot SET NOT NULL;

-- ---------------------------------------------------------------------------
-- 6. Referencia de cancelamento
-- ---------------------------------------------------------------------------
ALTER TABLE frotas.renave_operations_queue
  ADD CONSTRAINT chk_renave_ops_cancel_ref
    CHECK ((operation_type = 'CANCELAMENTO') = (cancels_operation_id IS NOT NULL)),
  ADD CONSTRAINT chk_renave_ops_cancel_not_self
    CHECK (cancels_operation_id IS NULL OR cancels_operation_id <> id),
  ADD CONSTRAINT fk_renave_ops_cancels
    FOREIGN KEY (empresa_id, cancels_operation_id)
    REFERENCES frotas.renave_operations_queue (empresa_id, id);

CREATE UNIQUE INDEX uq_renave_ops_cancels
  ON frotas.renave_operations_queue (empresa_id, cancels_operation_id)
  WHERE cancels_operation_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 7. Gatilho BEFORE INSERT: retrato autoritativo + guarda da referencia (SECURITY INVOKER: roda sob a RLS de quem insere)
-- ---------------------------------------------------------------------------
CREATE FUNCTION frotas.fn_renave_ops_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
DECLARE
  v_vin            text;
  v_plate          text;
  v_brand          text;
  v_model          text;
  v_target_type    text;
  v_target_vehicle text;
BEGIN
  SELECT v.vin_chassi, v.plate, v.brand, v.model
    INTO v_vin, v_plate, v_brand, v_model
    FROM frotas.renave_stock_vehicles v
   WHERE v.empresa_id = NEW.empresa_id AND v.id = NEW.stock_vehicle_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'renave_operations_queue: veiculo % nao encontrado na empresa % (retrato do Livro)',
      NEW.stock_vehicle_id, NEW.empresa_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  NEW.vehicle_vin_snapshot   := v_vin;
  NEW.vehicle_plate_snapshot := v_plate;
  NEW.vehicle_brand_snapshot := v_brand;
  NEW.vehicle_model_snapshot := v_model;

  IF NEW.cancels_operation_id IS NOT NULL THEN
    SELECT o.operation_type, o.stock_vehicle_id
      INTO v_target_type, v_target_vehicle
      FROM frotas.renave_operations_queue o
     WHERE o.empresa_id = NEW.empresa_id AND o.id = NEW.cancels_operation_id;
    IF FOUND THEN
      IF v_target_type = 'CANCELAMENTO' THEN
        RAISE EXCEPTION 'renave_operations_queue: cancelamento nao se cancela (operacao %)', NEW.cancels_operation_id
          USING ERRCODE = 'check_violation';
      END IF;
      IF v_target_vehicle IS DISTINCT FROM NEW.stock_vehicle_id THEN
        RAISE EXCEPTION 'renave_operations_queue: o cancelamento deve ser do mesmo veiculo da operacao %', NEW.cancels_operation_id
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    -- referencia inexistente: a FK fk_renave_ops_cancels recusa (23503)
  END IF;

  RETURN NEW;
END
$fn$;

COMMENT ON FUNCTION frotas.fn_renave_ops_before_insert() IS
  'D-88 + D-68r: grava o retrato do veiculo em toda operacao (ignora o que vier no INSERT) e recusa cancelamento de cancelamento ou de outro veiculo. Restauracao logica da fila exige --disable-triggers ou session_replication_role = replica (senao o gatilho regrava o retrato com a identidade atual).';

CREATE TRIGGER trg_renave_ops_before_insert
  BEFORE INSERT ON frotas.renave_operations_queue
  FOR EACH ROW EXECUTE FUNCTION frotas.fn_renave_ops_before_insert();

-- ---------------------------------------------------------------------------
-- 8. Autoteste sob frotas_app + RLS (subtransacao SEMPRE desfeita; nenhuma linha fica)
-- ---------------------------------------------------------------------------
DO $m016_autoteste$
DECLARE
  v_me    text := current_user;
  v_emp   integer;
  v_veh   text;
  v_veh2  text;
  v_ok    boolean := false;
  v_match boolean;
  v_con   text;
  v_msg   text;
  r_vin   text;
  r_plate text;
  r_brand text;
  r_model text;
BEGIN
  ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
  SELECT v.empresa_id, v.id INTO v_emp, v_veh
    FROM frotas.renave_stock_vehicles v ORDER BY v.empresa_id, v.id LIMIT 1;
  ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;

  IF v_emp IS NULL THEN
    RAISE NOTICE 'M016 AUTOTESTE NAO EXECUTADO: nenhum veiculo no banco (base nova).';
    RETURN;
  END IF;

  IF NOT pg_has_role('frotas_app', 'SET') THEN
    RAISE EXCEPTION 'M016 abortada: ha veiculos e o aplicador nao pode assumir frotas_app; o gatilho nao seria provado sob RLS. Nada foi alterado.';
  END IF;

  BEGIN
    PERFORM set_config('app.empresa_id', v_emp::text, true);
    SET LOCAL ROLE frotas_app;

    -- a) INSERT com retrato forjado: o gatilho grava a identidade da linha do veiculo
    INSERT INTO frotas.renave_operations_queue
      (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id,
       vehicle_vin_snapshot, vehicle_plate_snapshot, vehicle_brand_snapshot, vehicle_model_snapshot)
    VALUES ('rop_m016_teste_base', v_emp, v_veh, 'm016_autoteste_base', 'CONSULTA_APTIDAO', 'PENDENTE', 'migration:016',
            'FORJADO', 'FORJADO', 'FORJADO', 'FORJADO')
    RETURNING vehicle_vin_snapshot, vehicle_plate_snapshot, vehicle_brand_snapshot, vehicle_model_snapshot
      INTO r_vin, r_plate, r_brand, r_model;
    SELECT (v.vin_chassi = r_vin AND v.plate = r_plate AND v.brand = r_brand AND v.model = r_model)
      INTO v_match
      FROM frotas.renave_stock_vehicles v WHERE v.empresa_id = v_emp AND v.id = v_veh;
    IF v_match IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'M016 autoteste: o retrato nao veio da linha do veiculo' USING ERRCODE = 'M0169';
    END IF;

    -- b) frotas_app nao altera nem apaga (a tentativa tem de falhar com 42501)
    BEGIN
      UPDATE frotas.renave_operations_queue SET attempts = attempts
       WHERE empresa_id = v_emp AND id = 'rop_m016_teste_base';
      RAISE EXCEPTION 'M016 autoteste: frotas_app ainda faz UPDATE na fila' USING ERRCODE = 'M0169';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      DELETE FROM frotas.renave_operations_queue WHERE empresa_id = v_emp AND id = 'rop_m016_teste_base';
      RAISE EXCEPTION 'M016 autoteste: frotas_app ainda faz DELETE na fila' USING ERRCODE = 'M0169';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    -- c) cancelamento valido
    INSERT INTO frotas.renave_operations_queue
      (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
    VALUES ('rop_m016_teste_c1', v_emp, v_veh, 'm016_autoteste_c1', 'CANCELAMENTO', 'PENDENTE', 'migration:016',
            'rop_m016_teste_base');

    -- d) segundo cancelamento da mesma operacao: indice unico parcial
    BEGIN
      INSERT INTO frotas.renave_operations_queue
        (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
      VALUES ('rop_m016_teste_c2', v_emp, v_veh, 'm016_autoteste_c2', 'CANCELAMENTO', 'PENDENTE', 'migration:016',
              'rop_m016_teste_base');
      RAISE EXCEPTION 'M016 autoteste: dois cancelamentos da mesma operacao foram aceitos' USING ERRCODE = 'M0169';
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
      IF v_con IS DISTINCT FROM 'uq_renave_ops_cancels' THEN
        RAISE EXCEPTION 'M016 autoteste: duplicidade recusada pela restricao errada (%)', v_con USING ERRCODE = 'M0169';
      END IF;
    END;

    -- e) cancelamento de cancelamento: gatilho
    BEGIN
      INSERT INTO frotas.renave_operations_queue
        (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
      VALUES ('rop_m016_teste_c3', v_emp, v_veh, 'm016_autoteste_c3', 'CANCELAMENTO', 'PENDENTE', 'migration:016',
              'rop_m016_teste_c1');
      RAISE EXCEPTION 'M016 autoteste: cancelamento de cancelamento aceito' USING ERRCODE = 'M0169';
    EXCEPTION WHEN check_violation THEN
      GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
      IF v_msg NOT LIKE '%nao se cancela%' THEN
        RAISE EXCEPTION 'M016 autoteste: recusa inesperada no cancelamento de cancelamento' USING ERRCODE = 'M0169';
      END IF;
    END;

    -- f) CANCELAMENTO sem referencia; referencia fora de CANCELAMENTO: CHECK
    BEGIN
      INSERT INTO frotas.renave_operations_queue
        (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
      VALUES ('rop_m016_teste_c4', v_emp, v_veh, 'm016_autoteste_c4', 'CANCELAMENTO', 'PENDENTE', 'migration:016', NULL);
      RAISE EXCEPTION 'M016 autoteste: CANCELAMENTO sem referencia aceito' USING ERRCODE = 'M0169';
    EXCEPTION WHEN check_violation THEN
      GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
      IF v_con IS DISTINCT FROM 'chk_renave_ops_cancel_ref' THEN
        RAISE EXCEPTION 'M016 autoteste: restricao errada (%)', v_con USING ERRCODE = 'M0169';
      END IF;
    END;
    BEGIN
      INSERT INTO frotas.renave_operations_queue
        (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
      VALUES ('rop_m016_teste_c5', v_emp, v_veh, 'm016_autoteste_c5', 'CONSULTA_APTIDAO', 'PENDENTE', 'migration:016',
              'rop_m016_teste_base');
      RAISE EXCEPTION 'M016 autoteste: referencia em operacao que nao e CANCELAMENTO aceita' USING ERRCODE = 'M0169';
    EXCEPTION WHEN check_violation THEN
      GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
      IF v_con IS DISTINCT FROM 'chk_renave_ops_cancel_ref' THEN
        RAISE EXCEPTION 'M016 autoteste: restricao errada (%)', v_con USING ERRCODE = 'M0169';
      END IF;
    END;

    -- g) referencia inexistente: FK composta
    BEGIN
      INSERT INTO frotas.renave_operations_queue
        (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
      VALUES ('rop_m016_teste_c6', v_emp, v_veh, 'm016_autoteste_c6', 'CANCELAMENTO', 'PENDENTE', 'migration:016',
              'rop_m016_inexistente');
      RAISE EXCEPTION 'M016 autoteste: referencia inexistente aceita' USING ERRCODE = 'M0169';
    EXCEPTION WHEN foreign_key_violation THEN
      GET STACKED DIAGNOSTICS v_con = CONSTRAINT_NAME;
      IF v_con IS DISTINCT FROM 'fk_renave_ops_cancels' THEN
        RAISE EXCEPTION 'M016 autoteste: restricao errada (%)', v_con USING ERRCODE = 'M0169';
      END IF;
    END;

    -- h) cancelamento apontando para operacao de outro veiculo: gatilho (exige segundo veiculo na mesma empresa)
    SELECT v.id INTO v_veh2
      FROM frotas.renave_stock_vehicles v WHERE v.empresa_id = v_emp AND v.id <> v_veh ORDER BY v.id LIMIT 1;
    IF v_veh2 IS NULL THEN
      RAISE NOTICE 'M016 autoteste: recusa de cancelamento de outro veiculo nao exercitada (empresa % com um unico veiculo)', v_emp;
    ELSE
      BEGIN
        INSERT INTO frotas.renave_operations_queue
          (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, status, operator_user_id, cancels_operation_id)
        VALUES ('rop_m016_teste_c7', v_emp, v_veh2, 'm016_autoteste_c7', 'CANCELAMENTO', 'PENDENTE', 'migration:016',
                'rop_m016_teste_base');
        RAISE EXCEPTION 'M016 autoteste: cancelamento de outro veiculo aceito' USING ERRCODE = 'M0169';
      EXCEPTION WHEN check_violation THEN
        GET STACKED DIAGNOSTICS v_msg = MESSAGE_TEXT;
        IF v_msg NOT LIKE '%mesmo veiculo%' THEN
          RAISE EXCEPTION 'M016 autoteste: recusa inesperada no cancelamento de outro veiculo' USING ERRCODE = 'M0169';
        END IF;
      END;
    END IF;

    -- desfaz TUDO o que o autoteste gravou (linhas, papel e contexto)
    RAISE EXCEPTION 'M016 autoteste concluido' USING ERRCODE = 'M0160';
  EXCEPTION WHEN SQLSTATE 'M0160' THEN
    v_ok := true;
  END;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'M016: autoteste nao concluiu';
  END IF;
  IF current_user <> v_me THEN
    RAISE EXCEPTION 'M016: papel nao voltou de frotas_app (atual %)', current_user;
  END IF;
  IF coalesce(current_setting('app.empresa_id', true), '') <> '' THEN
    RAISE EXCEPTION 'M016: contexto app.empresa_id nao foi limpo apos o autoteste';
  END IF;
  RAISE NOTICE 'M016 autoteste OK: gatilho sob RLS com frotas_app (empresa %); retrato autoritativo; UPDATE e DELETE negados; referencia de cancelamento conferida; linhas de teste desfeitas', v_emp;
END $m016_autoteste$;

-- ---------------------------------------------------------------------------
-- 9. Pos-checagem (qualquer falha desfaz a transacao inteira)
-- ---------------------------------------------------------------------------
DO $m016_post$
DECLARE
  v_n bigint;
  v_t text;
BEGIN
  IF has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'UPDATE') THEN
    RAISE EXCEPTION 'M016: frotas_app ainda tem UPDATE na fila';
  END IF;
  IF has_any_column_privilege('frotas_app', 'frotas.renave_operations_queue', 'UPDATE') THEN
    RAISE EXCEPTION 'M016: frotas_app ainda tem UPDATE em alguma coluna da fila';
  END IF;
  IF has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'DELETE') THEN
    RAISE EXCEPTION 'M016: frotas_app ainda tem DELETE na fila';
  END IF;
  IF has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'TRUNCATE') THEN
    RAISE EXCEPTION 'M016: frotas_app tem TRUNCATE na fila';
  END IF;
  IF NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'SELECT')
     OR NOT has_table_privilege('frotas_app', 'frotas.renave_operations_queue', 'INSERT') THEN
    RAISE EXCEPTION 'M016: frotas_app perdeu SELECT ou INSERT na fila';
  END IF;

  SELECT count(*) INTO v_n FROM pg_class
   WHERE oid IN ('frotas.renave_stock_vehicles'::regclass, 'frotas.renave_operations_queue'::regclass)
     AND relrowsecurity AND relforcerowsecurity;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'M016: RLS/FORCE de veiculos e fila nao esta intacto (% de 2)', v_n;
  END IF;
  FOREACH v_t IN ARRAY ARRAY['renave_stock_vehicles', 'renave_operations_queue'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies p
                    WHERE p.schemaname = 'frotas' AND p.tablename = v_t AND p.policyname = 'p_tenant_isolation'
                      AND p.cmd = 'ALL' AND p.qual LIKE '%app_empresa_id()%' AND p.with_check LIKE '%app_empresa_id()%') THEN
      RAISE EXCEPTION 'M016: politica p_tenant_isolation ausente ou alterada em frotas.%', v_t;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_n FROM pg_attribute
   WHERE attrelid = 'frotas.renave_operations_queue'::regclass AND NOT attisdropped AND attnotnull
     AND attname IN ('vehicle_vin_snapshot', 'vehicle_plate_snapshot', 'vehicle_brand_snapshot', 'vehicle_model_snapshot');
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'M016: retrato sem NOT NULL (% de 4 colunas)', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM pg_constraint
   WHERE conrelid = 'frotas.renave_operations_queue'::regclass AND convalidated
     AND ((conname = 'chk_renave_ops_cancel_ref' AND contype = 'c')
       OR (conname = 'chk_renave_ops_cancel_not_self' AND contype = 'c')
       OR (conname = 'fk_renave_ops_cancels' AND contype = 'f'
           AND confrelid = 'frotas.renave_operations_queue'::regclass));
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'M016: CHECKs/FK da referencia de cancelamento ausentes (% de 3)', v_n;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_index i
                  WHERE i.indexrelid = to_regclass('frotas.uq_renave_ops_cancels')
                    AND i.indrelid = 'frotas.renave_operations_queue'::regclass
                    AND i.indisunique AND i.indisvalid AND i.indpred IS NOT NULL) THEN
    RAISE EXCEPTION 'M016: indice unico parcial uq_renave_ops_cancels ausente';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgname = 'trg_renave_ops_before_insert'
                    AND t.tgrelid = 'frotas.renave_operations_queue'::regclass
                    AND NOT t.tgisinternal AND t.tgenabled = 'O') THEN
    RAISE EXCEPTION 'M016: gatilho trg_renave_ops_before_insert ausente ou desligado';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p
                  WHERE p.oid = 'frotas.fn_renave_ops_before_insert()'::regprocedure
                    AND NOT p.prosecdef AND 'search_path=pg_catalog' = ANY (p.proconfig)) THEN
    RAISE EXCEPTION 'M016: funcao do gatilho deve ser SECURITY INVOKER com search_path = pg_catalog';
  END IF;

  IF coalesce(current_setting('app.empresa_id', true), '') <> '' THEN
    RAISE EXCEPTION 'M016: contexto app.empresa_id nao foi limpo';
  END IF;
END $m016_post$;
