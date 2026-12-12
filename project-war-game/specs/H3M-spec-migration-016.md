# H3-M: especificação da migration 016 (fila só inclusão, referência de cancelamento, retrato do veículo)

> Autor: arquiteto, só leitura. 2026-12-12. Não editei nada, não rodei nada que grave e não conectei ao banco.
> Gates: D-68r, D-71r, D-78r, D-85, D-88, D-90 aprovadas e D-91 = (b) (`project-war-game/ledger-v6-addendum-01.md:245`). Aplicar continua exigindo "pode aplicar 016".
> Destino sugerido: `s:\18-Sistemas\01-SoftHam Frotas 360\project-war-game\specs\H3M-spec-migration-016.md`

---

## 0. Recomendação e decisões de desenho

**Recomendação.** Uma migration, `016_frotas_fila_renave_so_inclusao_retrato.sql` com `.down.sql`, no padrão da 015 (REVOKE e pós-checagem `has_table_privilege`, `015:40,55-63`) e da 014 (backfill com NO FORCE e FORCE restaurado e conferido, `014:110-182`). A ela se somam três coisas que a §4 do adendo não detalha:

1. **Trava explícita no início**, na ordem do app: `LOCK TABLE veículos, fila`. O app trava o veículo (`renave-dealer-pg.ts:1191-1194`, `:1375-1378`) antes de inserir na fila (`:1286`, `:1450`).
2. **Prova do preenchimento que não depende da RLS.** Depois do UPDATE vêm a contagem por `GET DIAGNOSTICS`, a contagem de divergência e o `SET NOT NULL`. O `SET NOT NULL` lê todas as linhas da tabela, sem RLS.
3. **Autoteste numa subtransação desfeita.** O autoteste assume `frotas_app`, define `app.empresa_id`, insere uma operação com retrato forjado e prova:
   - que o gatilho grava a identidade real sob RLS FORCE (fecha a H-V6-13 e a R-160 já no ensaio);
   - que UPDATE e DELETE falham com 42501;
   - que o CHECK, a FK e o índice único parcial recusam o que devem.

   Depois desfaz tudo. Sem o autoteste, o ensaio do runner só executa DDL (`run-migrations.mjs:186-191`) e não prova o gatilho com `frotas_app`.

**Acréscimos além da lista da §4. O revisor aceita ou corta; cada um custa poucas linhas:**
- O gatilho recusa **cancelamento de cancelamento** e **cancelamento de operação de outro veículo**. A FK composta não cobre o segundo caso, e a §3 do adendo diz "cancelamento não se cancela".
- Os retratos são `TEXT`, não `VARCHAR(17/8)`. Assim não ficam presos à largura das colunas do veículo (`009:32-36`).
- A pós-checagem usa também `has_any_column_privilege(...,'UPDATE')`, que pega GRANT por coluna. O `has_table_privilege` da 015 não pega.

**Duas correções ao pedido:**
- **`--expect-pending 1` falha.** O runner completa o número com zeros: `String(v).padStart(3,'0')` vira `'001'` (`scripts/run-migrations.mjs:171`), e o resultado é "Pendentes divergentes: esperado [001], encontrado [016]". O comando certo é `--expect-pending 016`.
- **Número do teste.** `fase55`, `fase56` e `fase57` já existem: `fase55-h2fix-*`, `fase56-h2fix2-*`, `fase57-painel-uma-tela`. A reserva do ledger §8 (`ledger-v6-addendum-01.md:215`) está desatualizada. Use `tests/integration/fase58-h3m-migration-016.test.mjs` e atualize a reserva.

### Alternativas descartadas (1 linha cada)
- **App grava o retrato, sem gatilho:** o 1.2.0 no ar não grava, e o NOT NULL quebraria a entrada e a venda. O gatilho é o que torna a 016 compatível.
- **Gatilho SECURITY DEFINER:** rodaria como o dono (`webadmin`, superusuário), fora da RLS. INVOKER mantém o isolamento por empresa.
- **Laço por empresa com `set_config` (estilo da 011):** desnecessário. O JOIN usa `(empresa_id, id)` e não cruza empresas, nada é inserido, e o `SET NOT NULL` dá a prova independente de RLS.
- **REVOKE por coluna mantendo UPDATE de `status`/`attempts`:** YAGNI. Nenhum código atualiza a fila hoje, e a D-78r pede só inclusão.
- **FK tripla `(empresa_id, stock_vehicle_id, cancels_operation_id)`:** exigiria um UNIQUE novo. A conferência no gatilho custa uma leitura pelo PK.
- **Gatilho BEFORE UPDATE/DELETE (WORM também para o dono):** fora do escopo aprovado. O dono pode desligar gatilhos, e o REVOKE já cobre o app.
- **Sem autoteste:** a R-160 (crítica) só apareceria no primeiro INSERT em produção.

### Trade-offs
- **Ganha:**
  - o Livro fica só inclusão no motor;
  - a referência de cancelamento fica indexada (serve à regra da §3);
  - a identidade de cada operação fica congelada;
  - a R-160 é provada no ensaio;
  - nada muda para o 1.2.0.
- **Custa:**
  - ACCESS EXCLUSIVE em veículos e fila durante a aplicação (abaixo de 1 s com cerca de 5 operações; `lock_timeout` de 10 s);
  - 5 colunas e uma leitura pelo PK em cada INSERT;
  - migration mais longa (autoteste de cerca de 90 linhas).
- **Fecha para o futuro:**
  - o app nunca mais faz UPDATE na fila. A integração real com a integradora (status PENDENTE→ENVIADA→CONFIRMADA, `attempts`, `response_payload`, `009:125-139`) terá de registrar tentativas e respostas **em linhas novas ou numa tabela própria**, não atualizando a operação;
  - `SELECT … FOR UPDATE/FOR SHARE` na fila também passa a falhar com 42501, porque exige o privilégio UPDATE. A H3 tem de travar a **linha do veículo**, nunca a da fila.

---

## Ajustes da auditoria do revisor (valem sobre o texto abaixo)

- **F1:** o autoteste escolhe o veículo primeiro; sem veículo, NOTICE e segue. Com veículo e sem poder assumir `frotas_app`, a migration **aborta** (nunca só avisa). O `--up` também exige a NOTICE "autoteste OK" (§C.3).
- **F2 (H3):** linha `CANCELAMENTO` só é gravada com status final de sucesso. Recusa **não** grava linha de cancelamento (ela ocuparia o índice único e a fila não aceita UPDATE nem DELETE).
- **F3:** os testes removem comentários antes de conferir o SQL, procuram `TRUNCATE` só como instrução e conferem a ordem por marcadores exatos.
- **F4:** o autoteste tem o caso (h): cancelamento de operação de outro veículo da mesma empresa (se houver segundo veículo).
- **F5:** `40P01` e `55P03` não contam como erro de ensaio (§C.2).
- **F6:** o COMMENT da função do gatilho avisa que restauração lógica da fila exige `--disable-triggers` ou `session_replication_role = replica`.
- **F7:** a D.7 usa a empresa informada na NOTICE, não um número fixo.

O SQL da §A.1 é o anterior a F1, F4 e F6; o que vale é o arquivo em `database/migrations/`.

---

## A) SQL

### A.1 `database/migrations/016_frotas_fila_renave_so_inclusao_retrato.sql`

Nomes conferidos:
- tabela e colunas: `009:108-147` (`id TEXT`, `empresa_id INTEGER`, `stock_vehicle_id TEXT`, `operation_type VARCHAR(32)` com 'CANCELAMENTO');
- veículo: `009:29-36` (`vin_chassi`, `plate`, `brand`, `model`);
- FK do veículo: `fk_renave_op_vehicle` (`009:141-143`);
- âncora: `uq_renave_ops_empresa_id` (`011:116-118`);
- política: `p_tenant_isolation` (`009:178-181`);
- `frotas.app_empresa_id()`: `001_frotas_schema_unico_rls.sql:27-31`.

```sql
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
-- Autoteste: se o aplicador pode assumir frotas_app, prova o gatilho sob RLS numa subtransacao desfeita.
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
  'D-88 + D-68r: grava o retrato do veiculo em toda operacao (ignora o que vier no INSERT) e recusa cancelamento de cancelamento ou de outro veiculo.';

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
  v_ok    boolean := false;
  v_match boolean;
  v_con   text;
  v_msg   text;
  r_vin   text;
  r_plate text;
  r_brand text;
  r_model text;
BEGIN
  IF NOT pg_has_role('frotas_app', 'SET') THEN
    RAISE NOTICE 'M016 AUTOTESTE NAO EXECUTADO: % nao pode assumir frotas_app. Nao aplique sem provar o gatilho sob RLS.', v_me;
    RETURN;
  END IF;

  ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
  SELECT v.empresa_id, v.id INTO v_emp, v_veh
    FROM frotas.renave_stock_vehicles v ORDER BY v.empresa_id, v.id LIMIT 1;
  ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;

  IF v_emp IS NULL THEN
    RAISE NOTICE 'M016 AUTOTESTE NAO EXECUTADO: nenhum veiculo no banco (base nova).';
    RETURN;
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
```

### A.2 `database/migrations/016_frotas_fila_renave_so_inclusao_retrato.down.sql`

```sql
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
```

---

## B) Compatibilidade com o que está no ar (1.2.0, build 5071983)

### B.1 Gravações na fila (todas são INSERT com colunas nomeadas, sem retrato e sem `cancels_operation_id`)

| Ponto | Arquivo:linha | Por que não quebra |
|---|---|---|
| Aptidão (`CONSULTA_APTIDAO`) | `apps/api/src/infra/renave-dealer-pg.ts:1117-1135`; o UPDATE do veículo vem antes, na mesma transação (`:1099-1115`), dentro de `withTenantContext` (`:1098`) | O gatilho lê a linha do veículo, visível na própria transação e na RLS da empresa, e preenche o retrato. `cancels_operation_id` NULL com tipo ≠ CANCELAMENTO satisfaz o CHECK. O UPDATE anterior não mexe em identidade |
| Entrada (`ENTRADA_*`) | `:1284-1304`; trava do veículo `:1191-1194`; UPDATE `:1240-1282` | Igual à linha acima. O `SELECT` do gatilho não pede trava, e a linha já está travada pela própria transação |
| Venda (`SAIDA_VENDA`) | `:1448-1466`; trava `:1375-1378`; UPDATE `:1415-1446` | Igual |
| `RETURNING *` nas três | `:1123`, `:1290`, `:1454` → `mapOperationRow` (`:819-840`) | O mapeador só lê campos nomeados, então as 5 colunas novas são ignoradas e não chegam à API |
| Seed de demonstração | `scripts/seed-renave-demo-pe.mjs:222-226` (`frotas_app`, `:28-30`; veículos inseridos antes, `:186-210`) | `ON CONFLICT … DO NOTHING` exige só INSERT. O gatilho BEFORE INSERT dispara antes da checagem de conflito, mas a operação já existente implica, pela FK, que o veículo existe: nada muda |

**UPDATE/DELETE/TRUNCATE na fila:** busca no repositório inteiro, exceto `node_modules`, com `(UPDATE|DELETE FROM|TRUNCATE)\s+(frotas\.)?renave_operations_queue`: **zero ocorrências**. O REVOKE não tira nada que o código use.

**Travas de linha na fila (`FOR UPDATE/SHARE`, que exigem o privilégio UPDATE):** nenhuma. As ocorrências em `apps/api/src` são todas em outras tabelas:
- veículos: `renave-dealer-pg.ts:1192,1376,1708`;
- Fiscal: `fiscal-documents.ts:255,275,348,433`;
- configurações do painel: `renave-dealer-panel.ts:579`;
- Torre: `public-zero-app-pg.ts:320`;
- worker: `efrotas-worker.ts:59`.

**FK de `fiscal_documents.operation_id` para a fila** (`011:201-202`; gravação em `fiscal-garage-adapter.ts:49-67`): a checagem de integridade referencial roda como **dono** da tabela referenciada e fora da RLS (comportamento do PostgreSQL). O REVOKE do `frotas_app` não a afeta, e o mesmo vale para a FK nova `fk_renave_ops_cancels`.

### B.2 Leituras (só ganham colunas que ninguém lê)
- `renave-dealer-pg.ts:852` (`SELECT *`, mapeado em `:882`);
- `:1200` (contagem de entradas);
- `:1206` (`SELECT *`, mapeado em `:1211`);
- Livro `:1659-1668`: colunas explícitas e `LEFT JOIN` no veículo. Continua lendo a identidade atual até a H3 trocar para o retrato;
- painel `renave-dealer-panel.ts:613-638`;
- `company-profile-service.ts:631`;
- `server.ts:956-967` (`OP_COLS` explícito).

O modo memória (`renave-dealer-pg.ts:1885-1905, 1965-1985, 2025-2045`) não toca o banco. O retrato em memória é o item 8 da H3.

### B.3 Gatilho sob RLS FORCE
- A função é `SECURITY INVOKER`: roda como `frotas_app`, sob `p_tenant_isolation` (`009:179-181`).
- `withTenantContext` define `app.empresa_id` antes de qualquer INSERT (`tenant-schema.ts:140-142`).
- O WITH CHECK obriga `NEW.empresa_id = app_empresa_id()`, então a linha do veículo da mesma empresa sempre está visível.
- Sem contexto, que só acontece com código com defeito, o gatilho recusa com 23503 antes do 42501 do WITH CHECK. A operação falha nos dois casos.
- Com `search_path = pg_catalog`, a política resolve `frotas.app_empresa_id()` pelo OID, e o corpo dela só usa funções de `pg_catalog` (`001:27-31`).
- O autoteste (§A.1, bloco 8) **prova** isso com `frotas_app` real no ensaio.

### B.4 Preenchimento: o dono sob RLS FORCE vê as linhas?
- **Hoje o aplicador é o `webadmin`**, superusuário com BYPASSRLS e dono das tabelas (`ledger-v4-garagem-painel-nfe.md:75`; `specs/G2-spec-migration-011.md:770`). Ele vê e atualiza tudo, com FORCE ou sem.
- **Com papel próprio da D-37** (dono sem BYPASSRLS): sob FORCE, o UPDATE atualizaria **0 linhas sem erro** (achado C1 do v4, `war-game-v4-addendum-01-auditoria-pre-G2.md:13`). Por isso:
  1. `NO FORCE` durante o preenchimento. A trava ACCESS EXCLUSIVE esconde a mudança das outras sessões, e o `frotas_app`, que não é dono, segue sob RLS (`G2-spec:777-778`);
  2. referência `count(*)` com NO FORCE e `GET DIAGNOSTICS ROW_COUNT` igual à referência;
  3. divergência retrato × veículo = 0;
  4. **`SET NOT NULL`**, que o motor confere sobre todas as linhas físicas, sem RLS. Se alguma linha ficou sem retrato, a migration aborta. É a garantia de que não há "0 linhas em silêncio";
  5. FORCE restaurado e conferido no mesmo bloco.
- Quem não é dono nem superusuário falha já no `LOCK`/`ALTER` e aborta inteiro.

### B.5 Pgpool (NO LOAD BALANCE)
- **Runner:** o proxy põe `/*NO LOAD BALANCE*/` na frente de cada consulta (`run-migrations.mjs:51-64`), e o arquivo inteiro vai numa única consulta (`:188`, `:202`). Tudo roda no primário.
- **Autoteste:** as subtransações são internas ao servidor, dentro dessa mesma consulta. O Pgpool não vê SAVEPOINT, então a armadilha da volta de SAVEPOINT (`tenant-schema.ts:158-175`) não se aplica.
- **App:** todo pool já é fixado no primário (`tenant-schema.ts:262-318`). O gatilho roda dentro do INSERT, no primário. A 016 não cria SAVEPOINT novo no app. O SAVEPOINT existente (`fiscal-garage-adapter.ts:46,72`) já refaz o `set_config`.
- **Consultas de verificação (§D):** a dica tem de ser a primeira coisa do texto. Sem ela, uma leitura que caia na réplica atrasada pode "não ver" a 016 e dar falso alarme.

### B.6 Testes existentes
- `fase23-…:367-399` usa como aplicadas todas as versões menos a 011: com a 016 em disco, continua passando.
- `fase18-…:113-160` roda tudo no pool simulado, que não interpreta o SQL.
- Nenhum teste fixa "última = 015" (busca por `'015'` em `tests/`: vazia).
- `fase53-h1-registro.test.mjs:8-19` exige registrar o teste novo em `scripts.test`.

---

## C) Testes e ensaio

### C.1 `tests/integration/fase58-h3m-migration-016.test.mjs` (estático + runner com pool simulado; registrar no `package.json`)

Padrão: `fase51-t5-correcoes.test.mjs:764-808` e `fase23-…:54-100,335-399`. Ler os dois arquivos por constantes de nome (se a D-90 renumerar, só a constante muda).

| Caso | Prova |
|---|---|
| T1 só inclusão | `REVOKE UPDATE, DELETE ON frotas.renave_operations_queue FROM frotas_app;` presente; nenhum `GRANT … UPDATE` ou `DELETE` ao `frotas_app` no up; pós-checagem com `has_table_privilege` para UPDATE, DELETE e TRUNCATE, `has_any_column_privilege` para UPDATE, e SELECT/INSERT preservados |
| T2 colunas | `ADD COLUMN` exatos para as 5 colunas, todas `TEXT`, **sem** `IF NOT EXISTS`; `SET NOT NULL` nas 4 de retrato; `cancels_operation_id` sem NOT NULL |
| T3 referência | texto exato de `chk_renave_ops_cancel_ref`, `chk_renave_ops_cancel_not_self`, `fk_renave_ops_cancels` (`REFERENCES frotas.renave_operations_queue (empresa_id, id)`) e do `CREATE UNIQUE INDEX uq_renave_ops_cancels … WHERE cancels_operation_id IS NOT NULL` |
| T4 gatilho | `BEFORE INSERT … FOR EACH ROW EXECUTE FUNCTION frotas.fn_renave_ops_before_insert()`; função com `SET search_path = pg_catalog` e sem `SECURITY DEFINER`; filtro `v.empresa_id = NEW.empresa_id AND v.id = NEW.stock_vehicle_id`; as 4 atribuições `NEW.vehicle_*_snapshot :=` **sem condição** (nenhum `NEW.vehicle_…_snapshot IS NULL` e nenhum `coalesce(NEW.vehicle`); recusas "nao se cancela" e "mesmo veiculo" |
| T5 ordem | pré-checagem → `LOCK TABLE frotas.renave_stock_vehicles, frotas.renave_operations_queue` (veículos primeiro) → pré-checagem de dados → REVOKE → ADD COLUMN → preenchimento → `SET NOT NULL` → restrições → `CREATE TRIGGER` → autoteste → pós-checagem (por `indexOf` crescente) |
| T6 RLS | cada `ALTER TABLE X NO FORCE` é seguido de `ALTER TABLE X FORCE` (laço igual a `fase23:225-228`), no up e no down; o UPDATE do preenchimento junta por `v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id`; `GET DIAGNOSTICS`; mensagem "trava de contagem"; `relrowsecurity AND relforcerowsecurity`; política conferida |
| T7 sem destruição | sem comentários e **sem o bloco `$m016_autoteste$`**: nenhum `DELETE FROM`, `TRUNCATE`, `DROP` ou `CASCADE`; exatamente um `UPDATE frotas.`, cujo SET só tem `vehicle_*_snapshot`; sem controle de transação (regex de `fase51:779`); `SET LOCAL lock_timeout` e `statement_timeout` |
| T8 pré-checagens | mensagens "M016 abortada" para: fila ausente, `frotas_app`, `uq_renave_ops_empresa_id`, `fk_renave_op_vehicle`, coluna já existente, função já existente, `app.empresa_id`, CANCELAMENTO > 0 |
| T9 autoteste | `pg_has_role('frotas_app', 'SET')`; `SET LOCAL ROLE frotas_app` dentro de `BEGIN … EXCEPTION WHEN SQLSTATE 'M0160'`; recusas esperadas (2× `insufficient_privilege`, `unique_violation` + `uq_renave_ops_cancels`, `check_violation` + `chk_renave_ops_cancel_ref`, "nao se cancela", `foreign_key_violation` + `fk_renave_ops_cancels`); NOTICEs "M016 autoteste OK" e "AUTOTESTE NAO EXECUTADO"; conferência de `current_user` e do contexto depois |
| T10 down | `GRANT UPDATE, DELETE ON frotas.renave_operations_queue TO frotas_app;`; `DROP COLUMN IF EXISTS` exatamente com as 5 colunas novas; `DROP CONSTRAINT` exatamente com os 3 nomes; DROP do índice, do gatilho e da função; abortos "cancelamento(s) gravado(s)" e "retrato diferente"; NO FORCE antes das contagens e FORCE depois; sem `CASCADE`, sem `DELETE FROM`, sem controle de transação; `lock_timeout` |
| T11 código do app | varre `apps/api/src/**/*.ts` e `scripts/*.mjs`: zero `UPDATE`, `DELETE FROM` ou `TRUNCATE` em `renave_operations_queue`; zero `FOR (NO KEY )?UPDATE\|FOR (KEY )?SHARE` em instrução com `FROM frotas.renave_operations_queue`; nenhum INSERT na fila com `DO UPDATE`; no mínimo 3 INSERTs encontrados (sanidade da varredura). Protege a H3 de travar a fila |
| T12 runner | `listOrderedMigrations` traz a 016 com `downFile`. Ensaio com o pool simulado, tendo como aplicadas todas menos a 016: `BEGIN`, o SQL (contém `m016_fill`), `ROLLBACK`; sem `COMMIT`; sem INSERT em `schema_migrations`. `expectPending ['1']` → "Pendentes divergentes: esperado [001]" (documenta a armadilha); `['016']` → passa |

Executar: C1 `npm test` (exit 0, `fail 0`), C2 `tsc` da API, e C8 `git status --porcelain` dentro de "pode tocar":
- os 2 SQL;
- o teste;
- `package.json`;
- a spec;
- `outputs/fases/H3M.md`.

### C.2 Ensaio (`--rehearse`), fora do horário de uso, com "pode de ensaio"

1. Confirmar que não há troca de senha do `webadmin` agendada no dia (R-151) nem publicação no mesmo dia.
2. `node scripts/run-migrations.mjs --dry-run` → `pending` = só `016_frotas_fila_renave_so_inclusao_retrato.sql`, `hasDown: true`. Anotar o checksum. Mais de uma pendente: parar (D-90).
3. `node scripts/run-migrations.mjs --rehearse --expect-pending 016 --confirm-apply` (**não** `1`, `run-migrations.mjs:171`). Esperado:
   - na saída padrão, `{"mode":"rehearse","roleName":"webadmin","rehearsed":"016_…sql","committed":false}`;
   - no stderr, `[NOTICE] M016 retrato: N operacao(oes) preenchida(s) de N; divergencias 0 (empresa:operacoes = 135:N)`;
   - no stderr, `[NOTICE] M016 autoteste OK: …`.

   **Sem a linha "autoteste OK" (ou com "AUTOTESTE NAO EXECUTADO") = parar.** Qualquer erro: registrar a mensagem e o SQLSTATE; a segunda falha aborta a fase (§6.2). `40P01` (bloqueio mútuo) e `55P03` (`lock_timeout`) **não** contam como erro de ensaio: são disputa de trava, repetir fora do horário de uso.
4. `--dry-run` de novo → a 016 continua pendente (o ensaio deu ROLLBACK, `run-migrations.mjs:186-191`). A consulta D.4 devolve 0 colunas.
5. Gravar em `outputs/fases/H3M.md`: papel, checksum, N, as duas NOTICEs e a duração.

### C.3 Aplicação (só com "pode aplicar 016"), fora do horário de uso
- `node scripts/run-migrations.mjs --up --expect-pending 016 --confirm-apply` → `executed: ["016_…sql"]`, e no stderr a NOTICE `M016 autoteste OK: …` (exigida também aqui; sem ela, parar e relatar).
- `--dry-run` → `pending: []`.
- Consultas da §D.
- Acompanhar o log de erros do frota360 nas primeiras gravações: `permission denied for table renave_operations_queue` = código antigo travando ou atualizando a fila (não esperado, B.1); "retrato do Livro" = R-160.
- **Volta:** `node scripts/run-migrations.mjs --down 016 --confirm-apply` (o modo `--down` não exige `--expect-pending`, `run-migrations.mjs:262-267`). Só sem CANCELAMENTO e com o código pré-H3 no ar.

---

## D) Consultas de verificação pós-aplicação

Somente leitura, sem dado pessoal: só contagens e catálogo, nenhum chassi ou placa impresso. Método da H0: papel `frotas_app`, transação `READ ONLY` + `ROLLBACK`, `/*NO LOAD BALANCE*/` como **primeira** coisa de cada consulta. A D.1 vem da saída `--dry-run` do runner, porque o `frotas_app` não lê `public.schema_migrations` (`H0.md:24`).

```sql
/*NO LOAD BALANCE*/ BEGIN TRANSACTION READ ONLY;

-- D.2 privilegios (esperado: t, t, f, f, f, f)
/*NO LOAD BALANCE*/ SELECT has_table_privilege('frotas_app','frotas.renave_operations_queue','SELECT')  AS sel,
       has_table_privilege('frotas_app','frotas.renave_operations_queue','INSERT')  AS ins,
       has_table_privilege('frotas_app','frotas.renave_operations_queue','UPDATE')  AS upd,
       has_any_column_privilege('frotas_app','frotas.renave_operations_queue','UPDATE') AS upd_col,
       has_table_privilege('frotas_app','frotas.renave_operations_queue','DELETE')  AS del,
       has_table_privilege('frotas_app','frotas.renave_operations_queue','TRUNCATE') AS trunc;

-- D.3 RLS (esperado: 2 linhas, t/t)
/*NO LOAD BALANCE*/ SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
 WHERE oid IN ('frotas.renave_operations_queue'::regclass, 'frotas.renave_stock_vehicles'::regclass);

-- D.4 colunas (esperado: 5 linhas, text; attnotnull t nas 4 de retrato, f em cancels_operation_id)
/*NO LOAD BALANCE*/ SELECT attname, format_type(atttypid, atttypmod) AS tipo, attnotnull FROM pg_attribute
 WHERE attrelid = 'frotas.renave_operations_queue'::regclass AND NOT attisdropped
   AND attname IN ('cancels_operation_id','vehicle_vin_snapshot','vehicle_plate_snapshot','vehicle_brand_snapshot','vehicle_model_snapshot')
 ORDER BY attname;

-- D.5 restricoes e indice (esperado: 3 restricoes convalidated t; indice unico, valido, parcial)
/*NO LOAD BALANCE*/ SELECT conname, contype, convalidated, pg_get_constraintdef(oid) FROM pg_constraint
 WHERE conrelid = 'frotas.renave_operations_queue'::regclass
   AND conname IN ('chk_renave_ops_cancel_ref','chk_renave_ops_cancel_not_self','fk_renave_ops_cancels');
/*NO LOAD BALANCE*/ SELECT i.indisunique, i.indisvalid, pg_get_indexdef(i.indexrelid) FROM pg_index i
 WHERE i.indexrelid = to_regclass('frotas.uq_renave_ops_cancels');

-- D.6 gatilho e funcao (esperado: tgenabled 'O'; prosecdef f; proconfig {search_path=pg_catalog})
/*NO LOAD BALANCE*/ SELECT tgname, tgenabled FROM pg_trigger
 WHERE tgrelid = 'frotas.renave_operations_queue'::regclass AND NOT tgisinternal;
/*NO LOAD BALANCE*/ SELECT prosecdef, proconfig FROM pg_proc WHERE oid = 'frotas.fn_renave_ops_before_insert()'::regprocedure;

-- D.7 dados da empresa da NOTICE, so contagens (esperado: ops = n daquela empresa na NOTICE "empresa:operacoes"; demais 0)
-- Trocar <EMPRESA> pelo numero da NOTICE; havendo mais de uma empresa, repetir para cada.
/*NO LOAD BALANCE*/ SELECT set_config('app.empresa_id', '<EMPRESA>', true);
/*NO LOAD BALANCE*/ SELECT count(*) AS ops,
       count(*) FILTER (WHERE o.vehicle_vin_snapshot IS DISTINCT FROM v.vin_chassi
                           OR o.vehicle_plate_snapshot IS DISTINCT FROM v.plate
                           OR o.vehicle_brand_snapshot IS DISTINCT FROM v.brand
                           OR o.vehicle_model_snapshot IS DISTINCT FROM v.model) AS retrato_divergente,
       count(*) FILTER (WHERE o.cancels_operation_id IS NOT NULL) AS com_referencia,
       count(*) FILTER (WHERE o.operation_type = 'CANCELAMENTO') AS cancelamentos,
       count(*) FILTER (WHERE o.id LIKE 'rop_m016_%') AS sobra_autoteste
  FROM frotas.renave_operations_queue o
  JOIN frotas.renave_stock_vehicles v ON v.empresa_id = o.empresa_id AND v.id = o.stock_vehicle_id
 WHERE o.empresa_id = <EMPRESA>;

/*NO LOAD BALANCE*/ ROLLBACK;
```

**Depois da primeira operação real** (aptidão, entrada ou venda feita pela tela, nunca criada só para testar): repetir a D.7. Esperado `ops = N+1` e `retrato_divergente = 0`.

---

## E) Riscos residuais e o que NÃO verifiquei

**Riscos residuais**
1. **Bloqueio mútuo (deadlock) na aplicação.** O Livro lê a fila antes do JOIN com veículos (`renave-dealer-pg.ts:1658-1671`), ordem inversa à do `LOCK`. Se o Livro estiver aberto no exato instante, uma das duas transações cai: a migration é desfeita inteira, ou a leitura dá erro uma vez. Mitigação: horário sem uso, `lock_timeout` de 10 s, repetir.
2. **Integração real futura.** Sem UPDATE na fila, a mudança de status, tentativas e resposta da integradora (`009:125-139`) exige um desenho por inclusão. Registrar no war game da H10 ou da integradora.
3. **H3 não pode travar a fila** (`FOR UPDATE/SHARE` → 42501). Tem de travar o veículo e mapear para 409:
   - 23505 `uq_renave_ops_cancels`;
   - 23514 `chk_renave_ops_cancel_ref` e "nao se cancela"/"mesmo veiculo".

   O T11 protege a primeira parte.
4. **O pool simulado dos testes não executa o gatilho.** Os testes da H3 que leem o retrato precisam semear o retrato no simulado. O gatilho só é provado no ensaio (autoteste).
5. **O dono continua podendo** fazer UPDATE, DELETE ou desligar o gatilho. O só-inclusão vale para o `frotas_app`, não para o `webadmin` (R-146, D-37 pendente).
6. **O `.down` não é ensaiável pelo runner**, porque o `--rehearse` só roda o up pendente (`run-migrations.mjs:179-192`). Ele fica coberto só pelo teste estático (T10).
7. **Aplicador de papel próprio (D-37) que não seja membro de `frotas_app` com SET:** havendo veículos, a migration aborta (F1). Só base sem veículo pula o autoteste, com NOTICE "AUTOTESTE NAO EXECUTADO".

**Não verificado**
- O estado real do banco:
  - se o `webadmin` ainda é dono da fila e dos veículos, e superusuário (fonte: `ledger-v4:75`, de dezembro, não conferido ao vivo);
  - o número atual de operações (a H0 contou 5 em 11/12, antes do bloco A);
  - se existem GRANTs para PUBLIC ou por coluna na fila. As pós-checagens cobrem esse último ponto em tempo de execução.
- Comportamentos do PostgreSQL 16 em que o desenho se apoia, afirmados por conhecimento e não testados aqui. O autoteste prova a maioria no ensaio:
  - a checagem de FK roda como dono e fora da RLS;
  - mudanças de GUC e de papel voltam ao desfazer a subtransação;
  - `SET LOCAL ROLE` funciona em bloco `DO`;
  - `pg_has_role(…,'SET')` existe no 16;
  - o gatilho BEFORE INSERT roda antes do `ON CONFLICT`;
  - `CONSTRAINT_NAME` traz o nome do índice na violação de unicidade;
  - como o `statement_timeout` se aplica a uma consulta com várias instruções.
- Se algum processo fora deste repositório (TyresControl, BI, scripts do servidor) grava, atualiza ou trava a fila. A busca cobriu só este repositório.
- Se há outra frente criando uma 016 agora (D-90). O disco não tem nenhuma outra 016.
- `apps/web` (não lê a fila diretamente), `fiscal-documents.ts` além das linhas citadas e o conteúdo completo de `fase53-h1-helpers.mjs`.
- A suíte não foi rodada.

---

## Passos para o executor (em ordem)

1. Conferir os gates: spec "APTO" do `revisor`; `ls database/migrations` sem outra pendente (D-90).
2. Criar `s:\18-Sistemas\01-SoftHam Frotas 360\database\migrations\016_frotas_fila_renave_so_inclusao_retrato.sql` com o SQL da §A.1, literal.
3. Criar `s:\18-Sistemas\01-SoftHam Frotas 360\database\migrations\016_frotas_fila_renave_so_inclusao_retrato.down.sql` com a §A.2, literal.
4. Criar `s:\18-Sistemas\01-SoftHam Frotas 360\tests\integration\fase58-h3m-migration-016.test.mjs` com os casos T1–T12 e registrá-lo em `scripts.test` do `package.json`.
5. Rodar C1 (`npm test`), C2 (`tsc` da API) e C8 (`git status --porcelain` contra a lista "pode tocar" e a linha de base).
6. Commit só quando mandarem, com a mensagem pedindo a atualização da reserva `fase55`→`fase58` no ledger §8.
7. `--dry-run` (só a 016 pendente; anotar o checksum).
8. Com "pode de ensaio", fora do horário de uso: `--rehearse --expect-pending 016 --confirm-apply`. Conferir as duas NOTICEs ("retrato … divergencias 0" e "autoteste OK"). `--dry-run` de novo (ainda pendente). Registrar em `outputs/fases/H3M.md`.
9. Com "pode aplicar 016", fora do horário de uso e fora do dia de troca de senha: `--up --expect-pending 016 --confirm-apply`; `--dry-run` sem pendente; consultas da §D; observar o log do frota360.
10. Falha de INSERT na fila em produção (R-160) sem CANCELAMENTO gravado: `--down 016 --confirm-apply` e relatório. Com CANCELAMENTO: não reverter; voltar o código.
