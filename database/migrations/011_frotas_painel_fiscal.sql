-- ============================================================================
-- SoftHam Frotas 360 — Migration 011 (Painel da Garagem + Documento Fiscal NF-e)
-- War Game v4 — Fase G2. Decisoes D-28, D-29, D-30, D-32, D-35, D-36, D-37.
-- Adendo 01 (auditoria pre-G2), instrucoes 1 a 16.
-- 100% ADITIVA (aborta se as tabelas novas ja existirem): so cria colunas, tabelas, restricoes, indices,
-- funcoes de gatilho, politicas e permissoes. Nada existente sai, muda de nome
-- ou muda de tipo.
-- Transacao unica: aberta e fechada por scripts/run-migrations.mjs
-- (este arquivo nao contem controle de transacao).
-- Aplicador: superusuario (webadmin) OU papel dono do schema frotas sem
-- SUPERUSER/BYPASSRLS (D-37). Preenchimento por empresa com
-- set_config('app.empresa_id', ..., true) e trava de contagem.
-- Banco alvo: renave (PostgreSQL 16) — schema unico frotas.
-- Depois de aplicada, esta migration fica CONGELADA: correcao vira 012.
-- ============================================================================

SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '5min';

-- Pre-checagem: objeto criado fora do repositorio nao passa por IF NOT EXISTS em silencio.
DO $m011_pre$
DECLARE
  v_t text;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['renave_stock_price_history', 'fiscal_documents', 'fiscal_document_xml',
                             'fiscal_rule_matrix', 'garage_dashboard_settings'] LOOP
    IF to_regclass('frotas.' || v_t) IS NOT NULL THEN
      RAISE EXCEPTION 'M011 abortada: frotas.% ja existe antes da 011 (criada fora do repositorio?). Nada foi alterado; investigue antes de aplicar.', v_t;
    END IF;
  END LOOP;
END $m011_pre$;

-- ============================================================================
-- PARTE A — Colunas opcionais em frotas.renave_stock_vehicles (D-29, D-30)
-- ============================================================================
ALTER TABLE frotas.renave_stock_vehicles
  ADD COLUMN IF NOT EXISTS stock_entry_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stock_entry_at_source    VARCHAR(16),
  ADD COLUMN IF NOT EXISTS ready_for_sale_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ready_for_sale_at_source VARCHAR(16),
  ADD COLUMN IF NOT EXISTS sold_at                  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sold_at_source           VARCHAR(16),
  ADD COLUMN IF NOT EXISTS listed_price_cents       BIGINT,
  ADD COLUMN IF NOT EXISTS aptitude_source          TEXT,
  ADD COLUMN IF NOT EXISTS aptitude_declared_by     TEXT,
  ADD COLUMN IF NOT EXISTS aptitude_declared_at     TIMESTAMPTZ;

DO $m011_a$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_stock_entry_at_source'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_stock_entry_at_source CHECK (
      (stock_entry_at IS NULL AND stock_entry_at_source IS NULL)
      OR (stock_entry_at IS NOT NULL AND stock_entry_at_source IS NOT NULL AND stock_entry_at_source IN ('DERIVADA', 'INFORMADA', 'NOTA_FISCAL'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_ready_for_sale_at_source'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_ready_for_sale_at_source CHECK (
      (ready_for_sale_at IS NULL AND ready_for_sale_at_source IS NULL)
      OR (ready_for_sale_at IS NOT NULL AND ready_for_sale_at_source IS NOT NULL AND ready_for_sale_at_source IN ('DERIVADA', 'INFORMADA', 'NOTA_FISCAL'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_sold_at_source'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_sold_at_source CHECK (
      (sold_at IS NULL AND sold_at_source IS NULL)
      OR (sold_at IS NOT NULL AND sold_at_source IS NOT NULL AND sold_at_source IN ('DERIVADA', 'INFORMADA', 'NOTA_FISCAL'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_listed_price'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_listed_price CHECK (
      listed_price_cents IS NULL OR listed_price_cents >= 0
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_aptitude_declaration'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_aptitude_declaration CHECK (
      (aptitude_source IS NULL AND aptitude_declared_by IS NULL AND aptitude_declared_at IS NULL)
      OR (aptitude_source IS NOT NULL AND btrim(aptitude_source) <> ''
          AND aptitude_declared_by IS NOT NULL AND btrim(aptitude_declared_by) <> ''
          AND aptitude_declared_at IS NOT NULL)
    );
  END IF;
END $m011_a$;

COMMENT ON COLUMN frotas.renave_stock_vehicles.stock_entry_at IS
  'Entrada no estoque (instante, timestamptz). Dia civil calculado em America/Sao_Paulo enquanto nao houver fuso por empresa. Nulo = sem dado.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.stock_entry_at_source IS
  'DERIVADA (operacao RENAVE gravada, inclusive simulada) | INFORMADA (usuario) | NOTA_FISCAL (data da NF-e). Precedencia proposta: INFORMADA > NOTA_FISCAL > DERIVADA (pendente de confirmacao da direcao, ledger v4 Q1).';
COMMENT ON COLUMN frotas.renave_stock_vehicles.ready_for_sale_at IS
  'Pronto para venda (instante, timestamptz; dia civil em America/Sao_Paulo). Nunca derivado pela 011.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.ready_for_sale_at_source IS
  'DERIVADA | INFORMADA | NOTA_FISCAL.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.sold_at IS
  'Data da venda (instante, timestamptz; dia civil em America/Sao_Paulo). Nulo = sem dado.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.sold_at_source IS
  'DERIVADA (operacao SAIDA_VENDA confirmada; RENAVE simulado) | INFORMADA | NOTA_FISCAL.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.listed_price_cents IS
  'Preco anunciado atual em centavos. Historico em frotas.renave_stock_price_history. Nunca copiado de sale_value_cents.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.aptitude_source IS
  'Origem da informacao de aptidao (D-29): declaracao, vistoria, DETRAN, integradora. Texto livre validado no dominio.';

CREATE INDEX IF NOT EXISTS idx_rsv_empresa_stock_entry_at
  ON frotas.renave_stock_vehicles (empresa_id, stock_entry_at) WHERE stock_entry_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_rsv_empresa_sold_at
  ON frotas.renave_stock_vehicles (empresa_id, sold_at) WHERE sold_at IS NOT NULL;

-- ============================================================================
-- PARTE B — Ancora da FK composta em renave_operations_queue (adendo, instr. 3)
-- ============================================================================
DO $m011_b$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_renave_ops_empresa_id'
                  AND conrelid = 'frotas.renave_operations_queue'::regclass) THEN
    ALTER TABLE frotas.renave_operations_queue ADD CONSTRAINT uq_renave_ops_empresa_id UNIQUE (empresa_id, id);
  END IF;
END $m011_b$;

-- ============================================================================
-- PARTE C — Historico de preco anunciado (D-30) — somente SELECT e INSERT
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.renave_stock_price_history (
  id                    TEXT        PRIMARY KEY,
  empresa_id            INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  stock_vehicle_id      TEXT        NOT NULL,
  previous_price_cents  BIGINT,
  new_price_cents       BIGINT      NOT NULL,
  reason                TEXT,
  changed_by_user_id    TEXT        NOT NULL,
  changed_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rsph_empresa_id UNIQUE (empresa_id, id),
  CONSTRAINT chk_rsph_prices CHECK (new_price_cents >= 0 AND (previous_price_cents IS NULL OR previous_price_cents >= 0)),
  CONSTRAINT chk_rsph_author CHECK (btrim(changed_by_user_id) <> ''),
  CONSTRAINT fk_rsph_vehicle
    FOREIGN KEY (empresa_id, stock_vehicle_id) REFERENCES frotas.renave_stock_vehicles (empresa_id, id)
);
CREATE INDEX IF NOT EXISTS idx_rsph_vehicle
  ON frotas.renave_stock_price_history (empresa_id, stock_vehicle_id, changed_at DESC);

ALTER TABLE frotas.renave_stock_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.renave_stock_price_history FORCE ROW LEVEL SECURITY;
DO $m011_pol_rsph$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'frotas'
                  AND tablename = 'renave_stock_price_history' AND policyname = 'p_tenant_isolation') THEN
    CREATE POLICY p_tenant_isolation ON frotas.renave_stock_price_history
      USING (empresa_id = frotas.app_empresa_id())
      WITH CHECK (empresa_id = frotas.app_empresa_id());
  END IF;
END $m011_pol_rsph$;
REVOKE ALL ON frotas.renave_stock_price_history FROM PUBLIC;
REVOKE ALL ON frotas.renave_stock_price_history FROM frotas_app;
GRANT SELECT, INSERT ON frotas.renave_stock_price_history TO frotas_app;

-- ============================================================================
-- PARTE D — Documento fiscal (D-32; adendo instr. 1, 2, 4, 10)
-- key_* = lido da propria chave; demais = lido do XML ou informado (nulos ate la)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.fiscal_documents (
  id                      TEXT        PRIMARY KEY,
  empresa_id              INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  access_key              VARCHAR(44) NOT NULL,
  direction               VARCHAR(8)  NOT NULL,
  fiscal_operation_type   TEXT,
  status                  TEXT,
  origin                  VARCHAR(16) NOT NULL,
  key_uf_code             CHAR(2),
  key_year_month          CHAR(4),
  key_issuer_document     VARCHAR(14),
  key_model               CHAR(2),
  key_series              INTEGER,
  key_number              INTEGER,
  issuer_document         VARCHAR(14),
  issuer_name             TEXT,
  recipient_document      VARCHAR(14),
  recipient_name          TEXT,
  doc_series              INTEGER,
  doc_number              INTEGER,
  issued_at               TIMESTAMPTZ,
  total_value_cents       BIGINT,
  authorization_protocol  TEXT,
  stock_vehicle_id        TEXT,
  operation_id            TEXT,
  created_by              TEXT        NOT NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fiscal_documents_empresa_id UNIQUE (empresa_id, id),
  CONSTRAINT uq_fiscal_documents_empresa_key UNIQUE (empresa_id, access_key),
  CONSTRAINT chk_fd_access_key_format CHECK (access_key ~ '^[0-9A-Z]{44}$'),
  CONSTRAINT chk_fd_direction CHECK (direction IN ('ENTRADA', 'SAIDA')),
  CONSTRAINT chk_fd_origin CHECK (origin IN ('DIGITADA', 'XML_IMPORTADO')),
  CONSTRAINT chk_fd_operation_type_not_blank CHECK (fiscal_operation_type IS NULL OR btrim(fiscal_operation_type) <> ''),
  CONSTRAINT chk_fd_status_not_blank CHECK (status IS NULL OR btrim(status) <> ''),
  CONSTRAINT chk_fd_total_value CHECK (total_value_cents IS NULL OR total_value_cents >= 0),
  CONSTRAINT chk_fd_created_by CHECK (btrim(created_by) <> ''),
  CONSTRAINT fk_fd_vehicle
    FOREIGN KEY (empresa_id, stock_vehicle_id) REFERENCES frotas.renave_stock_vehicles (empresa_id, id),
  CONSTRAINT fk_fd_operation
    FOREIGN KEY (empresa_id, operation_id) REFERENCES frotas.renave_operations_queue (empresa_id, id)
);
CREATE INDEX IF NOT EXISTS idx_fd_vehicle   ON frotas.fiscal_documents (empresa_id, stock_vehicle_id);
CREATE INDEX IF NOT EXISTS idx_fd_operation ON frotas.fiscal_documents (empresa_id, operation_id);
CREATE INDEX IF NOT EXISTS idx_fd_issued_at ON frotas.fiscal_documents (empresa_id, issued_at);

COMMENT ON COLUMN frotas.fiscal_documents.direction IS 'Papel da nota para a loja: ENTRADA ou SAIDA.';
COMMENT ON COLUMN frotas.fiscal_documents.fiscal_operation_type IS 'Operacao tipificada (catalogo da G3). Sem lista fixa no banco.';
COMMENT ON COLUMN frotas.fiscal_documents.status IS 'Situacao (G6/G8). Sem lista fixa no banco. Nulo = sem dado.';
COMMENT ON COLUMN frotas.fiscal_documents.issued_at IS 'Data de emissao (instante; dia civil em America/Sao_Paulo). Nula ate leitura do XML.';

CREATE OR REPLACE FUNCTION frotas.fn_fiscal_documents_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END
$fn$;

CREATE OR REPLACE TRIGGER trg_fiscal_documents_touch
  BEFORE UPDATE ON frotas.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION frotas.fn_fiscal_documents_touch();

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

CREATE OR REPLACE TRIGGER trg_fiscal_documents_identity_guard
  BEFORE UPDATE ON frotas.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION frotas.fn_fiscal_documents_identity_guard();

ALTER TABLE frotas.fiscal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.fiscal_documents FORCE ROW LEVEL SECURITY;
DO $m011_pol_fd$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'frotas'
                  AND tablename = 'fiscal_documents' AND policyname = 'p_tenant_isolation') THEN
    CREATE POLICY p_tenant_isolation ON frotas.fiscal_documents
      USING (empresa_id = frotas.app_empresa_id())
      WITH CHECK (empresa_id = frotas.app_empresa_id());
  END IF;
END $m011_pol_fd$;
REVOKE ALL ON frotas.fiscal_documents FROM PUBLIC;
REVOKE ALL ON frotas.fiscal_documents FROM frotas_app;
GRANT SELECT, INSERT, UPDATE ON frotas.fiscal_documents TO frotas_app;

-- ============================================================================
-- PARTE E — XML guardado (D-36; adendo instr. 8, 16) — somente SELECT e INSERT
-- Limite: 1 MiB por arquivo (SEFAZ limita a mensagem de envio a 500 KB).
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.fiscal_document_xml (
  id                   TEXT        PRIMARY KEY,
  empresa_id           INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  fiscal_document_id   TEXT        NOT NULL,
  xml_content          TEXT        NOT NULL,
  xml_sha256           VARCHAR(64) NOT NULL,
  imported_by_user_id  TEXT        NOT NULL,
  imported_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fdx_empresa_id UNIQUE (empresa_id, id),
  CONSTRAINT uq_fdx_document_sha UNIQUE (empresa_id, fiscal_document_id, xml_sha256),
  CONSTRAINT chk_fdx_size CHECK (octet_length(xml_content) BETWEEN 1 AND 1048576),
  CONSTRAINT chk_fdx_sha256 CHECK (xml_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT chk_fdx_author CHECK (btrim(imported_by_user_id) <> ''),
  CONSTRAINT fk_fdx_document
    FOREIGN KEY (empresa_id, fiscal_document_id) REFERENCES frotas.fiscal_documents (empresa_id, id)
);

ALTER TABLE frotas.fiscal_document_xml ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.fiscal_document_xml FORCE ROW LEVEL SECURITY;
DO $m011_pol_fdx$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'frotas'
                  AND tablename = 'fiscal_document_xml' AND policyname = 'p_tenant_isolation') THEN
    CREATE POLICY p_tenant_isolation ON frotas.fiscal_document_xml
      USING (empresa_id = frotas.app_empresa_id())
      WITH CHECK (empresa_id = frotas.app_empresa_id());
  END IF;
END $m011_pol_fdx$;
REVOKE ALL ON frotas.fiscal_document_xml FROM PUBLIC;
REVOKE ALL ON frotas.fiscal_document_xml FROM frotas_app;
GRANT SELECT, INSERT ON frotas.fiscal_document_xml TO frotas_app;

-- ============================================================================
-- PARTE F — Matriz fiscal (D-35; adendo instr. 9) — NENHUMA linha de seed
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.fiscal_rule_matrix (
  id                       TEXT        PRIMARY KEY,
  empresa_id               INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  fiscal_operation_type    TEXT        NOT NULL,
  origin_uf                CHAR(2)     NOT NULL,
  destination_uf           CHAR(2)     NOT NULL,
  tax_regime               VARCHAR(32) NOT NULL,
  counterparty_type        TEXT        NOT NULL,
  cfop                     VARCHAR(4),
  icms_cst                 VARCHAR(2),
  icms_csosn               VARCHAR(3),
  notes                    TEXT,
  version                  INTEGER     NOT NULL,
  previous_rule_id         TEXT,
  valid_from               DATE,
  valid_to                 DATE,
  status                   VARCHAR(12) NOT NULL DEFAULT 'RASCUNHO',
  accountant_name          TEXT,
  accountant_registration  TEXT,
  approved_by_user_id      TEXT,
  approved_at              TIMESTAMPTZ,
  revoked_by_user_id       TEXT,
  revoked_at               TIMESTAMPTZ,
  revocation_reason        TEXT,
  created_by_user_id       TEXT        NOT NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_frm_empresa_id UNIQUE (empresa_id, id),
  CONSTRAINT uq_frm_combination_version UNIQUE
    (empresa_id, fiscal_operation_type, origin_uf, destination_uf, tax_regime, counterparty_type, version),
  CONSTRAINT chk_frm_operation_not_blank CHECK (btrim(fiscal_operation_type) <> ''),
  CONSTRAINT chk_frm_counterparty_not_blank CHECK (btrim(counterparty_type) <> ''),
  CONSTRAINT chk_frm_ufs CHECK (origin_uf ~ '^[A-Z]{2}$' AND destination_uf ~ '^[A-Z]{2}$'),
  CONSTRAINT chk_frm_tax_regime CHECK (tax_regime IN ('SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL', 'MEI', 'OUTRO')),
  CONSTRAINT chk_frm_code_formats CHECK (
    (cfop IS NULL OR cfop ~ '^[0-9]{4}$')
    AND (icms_cst IS NULL OR icms_cst ~ '^[0-9]{2}$')
    AND (icms_csosn IS NULL OR icms_csosn ~ '^[0-9]{3}$')
  ),
  CONSTRAINT chk_frm_version CHECK (version >= 1),
  CONSTRAINT chk_frm_status CHECK (status IN ('RASCUNHO', 'APROVADA', 'REVOGADA')),
  CONSTRAINT chk_frm_validity CHECK (valid_to IS NULL OR (valid_from IS NOT NULL AND valid_to >= valid_from)),
  CONSTRAINT chk_frm_approved_requirements CHECK (
    status <> 'APROVADA' OR (
      accountant_name IS NOT NULL AND btrim(accountant_name) <> ''
      AND accountant_registration IS NOT NULL AND btrim(accountant_registration) <> ''
      AND approved_by_user_id IS NOT NULL AND btrim(approved_by_user_id) <> ''
      AND approved_at IS NOT NULL
      AND valid_from IS NOT NULL
      AND cfop IS NOT NULL
      AND (icms_cst IS NOT NULL OR icms_csosn IS NOT NULL)
    )
  ),
  CONSTRAINT chk_frm_revoked_requirements CHECK (
    status <> 'REVOGADA' OR (
      revoked_by_user_id IS NOT NULL AND btrim(revoked_by_user_id) <> '' AND revoked_at IS NOT NULL
    )
  ),
  CONSTRAINT fk_frm_previous_rule
    FOREIGN KEY (empresa_id, previous_rule_id) REFERENCES frotas.fiscal_rule_matrix (empresa_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_frm_one_open_approved
  ON frotas.fiscal_rule_matrix (empresa_id, fiscal_operation_type, origin_uf, destination_uf, tax_regime, counterparty_type)
  WHERE status = 'APROVADA' AND valid_to IS NULL;

COMMENT ON TABLE frotas.fiscal_rule_matrix IS
  'Matriz fiscal por empresa. Toda regra nasce RASCUNHO; aprovada e imutavel (so revoga ou encerra vigencia); revogada e imutavel. Sem seed.';

CREATE OR REPLACE FUNCTION frotas.fn_fiscal_rule_matrix_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
DECLARE
  v_mutable CONSTANT text[] := ARRAY['status', 'valid_to', 'revoked_by_user_id', 'revoked_at', 'revocation_reason', 'updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'RASCUNHO' THEN
      RAISE EXCEPTION 'fiscal_rule_matrix: toda regra nasce como RASCUNHO (recebido: %)', NEW.status
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'RASCUNHO' THEN
      RAISE EXCEPTION 'fiscal_rule_matrix: regra % em situacao % nao pode ser apagada', OLD.id, OLD.status
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.status = 'APROVADA' AND NEW.valid_to IS NOT NULL AND NEW.valid_to < (now() AT TIME ZONE 'America/Sao_Paulo')::date
     AND (OLD.status IS DISTINCT FROM 'APROVADA' OR NEW.valid_to IS DISTINCT FROM OLD.valid_to) THEN
    RAISE EXCEPTION 'fiscal_rule_matrix: fim de vigencia da regra aprovada % nao pode ser anterior a hoje', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'REVOGADA' THEN
    RAISE EXCEPTION 'fiscal_rule_matrix: regra revogada % e imutavel', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'APROVADA' THEN
    IF NEW.status NOT IN ('APROVADA', 'REVOGADA') THEN
      RAISE EXCEPTION 'fiscal_rule_matrix: regra aprovada % so pode ser revogada', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
    IF (to_jsonb(NEW) - v_mutable) IS DISTINCT FROM (to_jsonb(OLD) - v_mutable) THEN
      RAISE EXCEPTION 'fiscal_rule_matrix: regra aprovada % e imutavel; crie nova versao', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.valid_to IS NOT NULL AND NEW.valid_to IS DISTINCT FROM OLD.valid_to THEN
      RAISE EXCEPTION 'fiscal_rule_matrix: fim de vigencia ja gravado na regra % nao muda', OLD.id
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status = 'APROVADA' AND (NEW.revoked_by_user_id IS NOT NULL OR NEW.revoked_at IS NOT NULL
                                    OR NEW.revocation_reason IS NOT NULL) THEN
      RAISE EXCEPTION 'fiscal_rule_matrix: dados de revogacao so com situacao REVOGADA'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END
$fn$;

CREATE OR REPLACE TRIGGER trg_fiscal_rule_matrix_guard
  BEFORE INSERT OR UPDATE OR DELETE ON frotas.fiscal_rule_matrix
  FOR EACH ROW EXECUTE FUNCTION frotas.fn_fiscal_rule_matrix_guard();

ALTER TABLE frotas.fiscal_rule_matrix ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.fiscal_rule_matrix FORCE ROW LEVEL SECURITY;
DO $m011_pol_frm$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'frotas'
                  AND tablename = 'fiscal_rule_matrix' AND policyname = 'p_tenant_isolation') THEN
    CREATE POLICY p_tenant_isolation ON frotas.fiscal_rule_matrix
      USING (empresa_id = frotas.app_empresa_id())
      WITH CHECK (empresa_id = frotas.app_empresa_id());
  END IF;
END $m011_pol_frm$;
REVOKE ALL ON frotas.fiscal_rule_matrix FROM PUBLIC;
REVOKE ALL ON frotas.fiscal_rule_matrix FROM frotas_app;
GRANT SELECT, INSERT, UPDATE ON frotas.fiscal_rule_matrix TO frotas_app;

-- ============================================================================
-- PARTE G — Parametros do painel por empresa (D-28) — SEM valor padrao
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.garage_dashboard_settings (
  empresa_id              INTEGER     PRIMARY KEY REFERENCES frotas.empresa(id),
  stock_entry_milestone   VARCHAR(24),
  aging_band_limits_days  INTEGER[],
  updated_by_user_id      TEXT        NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_gds_milestone CHECK (
    stock_entry_milestone IS NULL OR stock_entry_milestone IN ('ENTRADA_ESTOQUE', 'PRONTO_PARA_VENDA')
  ),
  CONSTRAINT chk_gds_aging_bands CHECK (
    aging_band_limits_days IS NULL OR (
      array_ndims(aging_band_limits_days) = 1
      AND cardinality(aging_band_limits_days) BETWEEN 1 AND 12
      AND array_position(aging_band_limits_days, NULL) IS NULL
      AND 0 < ALL (aging_band_limits_days)
    )
  ),
  CONSTRAINT chk_gds_author CHECK (btrim(updated_by_user_id) <> '')
);
COMMENT ON COLUMN frotas.garage_dashboard_settings.aging_band_limits_days IS
  'Limites superiores das faixas de aging, em dias, configurados pela loja. Nulo = nao configurado: o card pede configuracao (D-28). Ordem validada no dominio.';

ALTER TABLE frotas.garage_dashboard_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.garage_dashboard_settings FORCE ROW LEVEL SECURITY;
DO $m011_pol_gds$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'frotas'
                  AND tablename = 'garage_dashboard_settings' AND policyname = 'p_tenant_isolation') THEN
    CREATE POLICY p_tenant_isolation ON frotas.garage_dashboard_settings
      USING (empresa_id = frotas.app_empresa_id())
      WITH CHECK (empresa_id = frotas.app_empresa_id());
  END IF;
END $m011_pol_gds$;
REVOKE ALL ON frotas.garage_dashboard_settings FROM PUBLIC;
REVOKE ALL ON frotas.garage_dashboard_settings FROM frotas_app;
GRANT SELECT, INSERT, UPDATE ON frotas.garage_dashboard_settings TO frotas_app;

-- ============================================================================
-- PARTE H — Preenchimento inicial sob FORCE (D-37) com trava de contagem
-- ============================================================================
DO $m011_fill$
DECLARE
  v_ctx              text;
  v_occ_type         text;
  v_ref_veh_total    bigint;
  v_ref_ops_total    bigint;
  v_ref_veh          jsonb;
  v_ref_ops          jsonb;
  v_ref_keys         jsonb;
  v_empresas         integer[];
  v_emp              integer;
  v_cnt_veh          bigint;
  v_cnt_ops          bigint;
  v_cnt_keys         bigint;
  v_seen_veh_total   bigint := 0;
  v_seen_ops_total   bigint := 0;
  v_bad_format       bigint;
  v_conflicts        bigint;
  v_bad_type         bigint;
  v_upd_entry        bigint;
  v_upd_sold         bigint;
  v_docs             jsonb;
  v_expected_docs    bigint;
  v_found_docs       bigint;
BEGIN
  -- H.0 Conexao limpa e tipo da origem das datas (sem conversao: timestamptz -> timestamptz)
  v_ctx := current_setting('app.empresa_id', true);
  IF coalesce(v_ctx, '') <> '' THEN
    RAISE EXCEPTION 'M011: app.empresa_id ja estava definido (%) antes do preenchimento; aplique por conexao limpa', v_ctx;
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod) INTO v_occ_type
    FROM pg_attribute a
   WHERE a.attrelid = 'frotas.renave_operations_queue'::regclass
     AND a.attname = 'occurred_at'
     AND NOT a.attisdropped;
  IF v_occ_type IS DISTINCT FROM 'timestamp with time zone' THEN
    RAISE EXCEPTION 'M011: renave_operations_queue.occurred_at deveria ser timestamptz (encontrado: %)', v_occ_type;
  END IF;

  -- H.1 Referencia independente da politica: dono sem FORCE enxerga tudo; superusuario sempre enxerga.
  --     So leitura. FORCE e restaurado logo abaixo, na mesma transacao.
  ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.renave_operations_queue NO FORCE ROW LEVEL SECURITY;

  SELECT count(*) INTO v_ref_veh_total FROM frotas.renave_stock_vehicles;
  SELECT count(*) INTO v_ref_ops_total FROM frotas.renave_operations_queue;

  SELECT coalesce(jsonb_object_agg(s.empresa_id::text, s.n), '{}'::jsonb) INTO v_ref_veh
    FROM (SELECT empresa_id, count(*) AS n FROM frotas.renave_stock_vehicles GROUP BY empresa_id) s;
  SELECT coalesce(jsonb_object_agg(s.empresa_id::text, s.n), '{}'::jsonb) INTO v_ref_ops
    FROM (SELECT empresa_id, count(*) AS n FROM frotas.renave_operations_queue GROUP BY empresa_id) s;
  SELECT coalesce(jsonb_object_agg(s.empresa_id::text, s.n), '{}'::jsonb) INTO v_ref_keys
    FROM (
      SELECT k.empresa_id, sum(k.n) AS n
        FROM (
          SELECT empresa_id,
                 (CASE WHEN nullif(btrim(nfe_entry_key), '') IS NULL THEN 0 ELSE 1 END)
               + (CASE WHEN nullif(btrim(nfe_exit_key), '') IS NULL THEN 0 ELSE 1 END) AS n
            FROM frotas.renave_stock_vehicles
          UNION ALL
          SELECT empresa_id, CASE WHEN nullif(btrim(nfe_key), '') IS NULL THEN 0 ELSE 1 END
            FROM frotas.renave_operations_queue
        ) k
       GROUP BY k.empresa_id
    ) s;

  SELECT coalesce(array_agg(u.empresa_id ORDER BY u.empresa_id), ARRAY[]::integer[]) INTO v_empresas
    FROM (SELECT empresa_id FROM frotas.renave_stock_vehicles
          UNION
          SELECT empresa_id FROM frotas.renave_operations_queue) u;

  ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;
  ALTER TABLE frotas.renave_operations_queue FORCE ROW LEVEL SECURITY;

  -- H.2 Laco por empresa. TODA consulta filtra empresa_id = v_emp explicitamente
  --     (superusuario ignora a politica; sem o filtro, cruzaria empresas).
  FOREACH v_emp IN ARRAY v_empresas LOOP
    PERFORM set_config('app.empresa_id', v_emp::text, true);

    -- Trava de contagem (antes)
    SELECT count(*) INTO v_cnt_veh FROM frotas.renave_stock_vehicles v WHERE v.empresa_id = v_emp;
    SELECT count(*) INTO v_cnt_ops FROM frotas.renave_operations_queue o WHERE o.empresa_id = v_emp;
    SELECT coalesce(sum(k.n), 0) INTO v_cnt_keys
      FROM (
        SELECT (CASE WHEN nullif(btrim(v.nfe_entry_key), '') IS NULL THEN 0 ELSE 1 END)
             + (CASE WHEN nullif(btrim(v.nfe_exit_key), '') IS NULL THEN 0 ELSE 1 END) AS n
          FROM frotas.renave_stock_vehicles v WHERE v.empresa_id = v_emp
        UNION ALL
        SELECT CASE WHEN nullif(btrim(o.nfe_key), '') IS NULL THEN 0 ELSE 1 END
          FROM frotas.renave_operations_queue o WHERE o.empresa_id = v_emp
      ) k;

    IF v_cnt_veh  <> coalesce((v_ref_veh  ->> v_emp::text)::bigint, 0)
    OR v_cnt_ops  <> coalesce((v_ref_ops  ->> v_emp::text)::bigint, 0)
    OR v_cnt_keys <> coalesce((v_ref_keys ->> v_emp::text)::bigint, 0) THEN
      RAISE EXCEPTION 'M011 trava de contagem (antes): empresa % enxerga % veiculos, % operacoes, % chaves; referencia %, %, %',
        v_emp, v_cnt_veh, v_cnt_ops, v_cnt_keys,
        coalesce((v_ref_veh  ->> v_emp::text)::bigint, 0),
        coalesce((v_ref_ops  ->> v_emp::text)::bigint, 0),
        coalesce((v_ref_keys ->> v_emp::text)::bigint, 0);
    END IF;
    v_seen_veh_total := v_seen_veh_total + v_cnt_veh;
    v_seen_ops_total := v_seen_ops_total + v_cnt_ops;

    -- Chaves ja digitadas -> documento fiscal (so o que vem da chave; adendo instr. 1)
    WITH src AS (
      SELECT upper(btrim(v.nfe_entry_key)) AS chave, 'ENTRADA'::text AS papel, v.id AS veh_id, NULL::text AS op_id
        FROM frotas.renave_stock_vehicles v
       WHERE v.empresa_id = v_emp AND nullif(btrim(v.nfe_entry_key), '') IS NOT NULL
      UNION ALL
      SELECT upper(btrim(v.nfe_exit_key)), 'SAIDA', v.id, NULL
        FROM frotas.renave_stock_vehicles v
       WHERE v.empresa_id = v_emp AND nullif(btrim(v.nfe_exit_key), '') IS NOT NULL
      UNION ALL
      SELECT upper(btrim(o.nfe_key)),
             CASE WHEN o.operation_type IN ('ENTRADA_USADO', 'ENTRADA_PROPRIO') THEN 'ENTRADA'
                  WHEN o.operation_type = 'SAIDA_VENDA' THEN 'SAIDA'
                  ELSE 'DESCONHECIDO' END,
             o.stock_vehicle_id, o.id
        FROM frotas.renave_operations_queue o
       WHERE o.empresa_id = v_emp AND nullif(btrim(o.nfe_key), '') IS NOT NULL
    ),
    grp AS (
      SELECT s.chave,
             count(DISTINCT s.papel)  AS n_papel, min(s.papel)  AS papel,
             count(DISTINCT s.veh_id) AS n_veh,   min(s.veh_id) AS veh_id,
             count(DISTINCT s.op_id)  AS n_op,    min(s.op_id)  AS op_id
        FROM src s
       GROUP BY s.chave
    )
    SELECT count(*) FILTER (WHERE g.chave !~ '^[0-9A-Z]{44}$'),
           count(*) FILTER (WHERE g.papel = 'DESCONHECIDO'),
           count(*) FILTER (WHERE g.n_papel > 1 OR g.n_veh > 1 OR g.n_op > 1),
           coalesce(jsonb_agg(jsonb_build_object('chave', g.chave, 'papel', g.papel,
                                                 'veh_id', g.veh_id, 'op_id', g.op_id)), '[]'::jsonb)
      INTO v_bad_format, v_bad_type, v_conflicts, v_docs
      FROM grp g;

    IF v_bad_format > 0 THEN
      RAISE EXCEPTION 'M011: empresa % tem % chave(s) fora do formato [0-9A-Z]{44}; nada foi gravado', v_emp, v_bad_format;
    END IF;
    IF v_bad_type > 0 THEN
      RAISE EXCEPTION 'M011: empresa % tem % chave(s) em operacao de tipo inesperado (nao e entrada nem saida de venda, ex.: CANCELAMENTO com chave); nada foi gravado', v_emp, v_bad_type;
    END IF;
    IF v_conflicts > 0 THEN
      RAISE EXCEPTION 'M011: empresa % tem % chave(s) de NF-e repetida(s) entre veiculos, operacoes ou entrada/saida; nada foi gravado (adendo 01, instr. 2)', v_emp, v_conflicts;
    END IF;

    v_expected_docs := jsonb_array_length(v_docs);

    INSERT INTO frotas.fiscal_documents (
      id, empresa_id, access_key, direction, origin,
      key_uf_code, key_year_month, key_issuer_document, key_model, key_series, key_number,
      stock_vehicle_id, operation_id, created_by
    )
    SELECT 'fdoc_m011_' || substr(encode(sha256(convert_to(v_emp::text || ':' || x.chave, 'UTF8')), 'hex'), 1, 24),
           v_emp, x.chave, x.papel, 'DIGITADA',
           substr(x.chave, 1, 2),
           substr(x.chave, 3, 4),
           substr(x.chave, 7, 14),
           substr(x.chave, 21, 2),
           CASE WHEN substr(x.chave, 23, 3) ~ '^[0-9]{3}$' THEN substr(x.chave, 23, 3)::integer END,
           CASE WHEN substr(x.chave, 26, 9) ~ '^[0-9]{9}$' THEN substr(x.chave, 26, 9)::integer END,
           x.veh_id, x.op_id, 'migration:011'
      FROM jsonb_to_recordset(v_docs) AS x(chave text, papel text, veh_id text, op_id text)
    ON CONFLICT (empresa_id, access_key) DO NOTHING;

    -- Trava de contagem (depois)
    SELECT count(*) INTO v_found_docs
      FROM frotas.fiscal_documents d
      JOIN jsonb_to_recordset(v_docs) AS x(chave text) ON x.chave = d.access_key
     WHERE d.empresa_id = v_emp;
    IF v_found_docs <> v_expected_docs THEN
      RAISE EXCEPTION 'M011 trava de contagem (depois): empresa % esperava % documento(s) fiscal(is), encontrou %',
        v_emp, v_expected_docs, v_found_docs;
    END IF;

    -- Datas derivadas: so com exatamente 1 operacao confirmada; origem DERIVADA; nunca sobrescreve
    UPDATE frotas.renave_stock_vehicles v
       SET stock_entry_at = e.first_at,
           stock_entry_at_source = 'DERIVADA'
      FROM (
        SELECT o.stock_vehicle_id, min(o.occurred_at) AS first_at, count(*) AS n
          FROM frotas.renave_operations_queue o
         WHERE o.empresa_id = v_emp
           AND o.operation_type IN ('ENTRADA_USADO', 'ENTRADA_PROPRIO')
           AND o.status = 'CONFIRMADA'
         GROUP BY o.stock_vehicle_id
      ) e
     WHERE v.empresa_id = v_emp
       AND v.id = e.stock_vehicle_id
       AND e.n = 1
       AND v.stock_entry_at IS NULL;
    GET DIAGNOSTICS v_upd_entry = ROW_COUNT;

    UPDATE frotas.renave_stock_vehicles v
       SET sold_at = s.sale_at,
           sold_at_source = 'DERIVADA'
      FROM (
        SELECT o.stock_vehicle_id, min(o.occurred_at) AS sale_at, count(*) AS n
          FROM frotas.renave_operations_queue o
         WHERE o.empresa_id = v_emp
           AND o.operation_type = 'SAIDA_VENDA'
           AND o.status = 'CONFIRMADA'
         GROUP BY o.stock_vehicle_id
      ) s
     WHERE v.empresa_id = v_emp
       AND v.id = s.stock_vehicle_id
       AND s.n = 1
       AND v.stock_state IN ('VENDIDO_AGUARDANDO_CRV', 'BAIXADO_CRV_EMITIDO')
       AND v.sold_at IS NULL;
    GET DIAGNOSTICS v_upd_sold = ROW_COUNT;

    RAISE NOTICE 'M011 empresa %: documentos esperados %, encontrados %; datas de entrada atualizadas %, datas de venda atualizadas %',
      v_emp, v_expected_docs, v_found_docs, v_upd_entry, v_upd_sold;
  END LOOP;

  PERFORM set_config('app.empresa_id', '', true);

  IF v_seen_veh_total <> v_ref_veh_total OR v_seen_ops_total <> v_ref_ops_total THEN
    RAISE EXCEPTION 'M011 trava de contagem (total): preenchimento enxergou % veiculos e % operacoes; referencia % e %',
      v_seen_veh_total, v_seen_ops_total, v_ref_veh_total, v_ref_ops_total;
  END IF;
END $m011_fill$;

-- ============================================================================
-- PARTE I — Autoconferencia final (aborta a transacao se algo faltar)
-- ============================================================================
DO $m011_assert$
DECLARE
  v_t text;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'renave_stock_vehicles', 'renave_operations_queue', 'renave_stock_price_history',
    'fiscal_documents', 'fiscal_document_xml', 'fiscal_rule_matrix', 'garage_dashboard_settings'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'frotas' AND c.relname = v_t AND c.relrowsecurity AND c.relforcerowsecurity
    ) THEN
      RAISE EXCEPTION 'M011: frotas.% sem ENABLE + FORCE ROW LEVEL SECURITY ao final', v_t;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies p
       WHERE p.schemaname = 'frotas' AND p.tablename = v_t AND p.policyname = 'p_tenant_isolation'
         AND p.permissive = 'PERMISSIVE' AND p.cmd = 'ALL'
         AND p.qual LIKE '%empresa_id = %app_empresa_id()%'
         AND p.with_check LIKE '%empresa_id = %app_empresa_id()%'
    ) THEN
      RAISE EXCEPTION 'M011: frotas.% sem politica p_tenant_isolation (USING + WITH CHECK por empresa)', v_t;
    END IF;
    IF NOT has_table_privilege('frotas_app', 'frotas.' || v_t, 'SELECT') THEN
      RAISE EXCEPTION 'M011: frotas_app sem SELECT em frotas.%', v_t;
    END IF;
    IF has_table_privilege('frotas_app', 'frotas.' || v_t, 'TRUNCATE') THEN
      RAISE EXCEPTION 'M011: frotas_app nao pode ter TRUNCATE em frotas.%', v_t;
    END IF;
  END LOOP;

  FOREACH v_t IN ARRAY ARRAY['fiscal_document_xml', 'renave_stock_price_history'] LOOP
    IF has_table_privilege('frotas_app', 'frotas.' || v_t, 'UPDATE')
    OR has_table_privilege('frotas_app', 'frotas.' || v_t, 'DELETE') THEN
      RAISE EXCEPTION 'M011: frotas.% deve ser somente SELECT e INSERT para frotas_app', v_t;
    END IF;
  END LOOP;

  FOREACH v_t IN ARRAY ARRAY['fiscal_documents', 'fiscal_rule_matrix', 'garage_dashboard_settings'] LOOP
    IF has_table_privilege('frotas_app', 'frotas.' || v_t, 'DELETE') THEN
      RAISE EXCEPTION 'M011: frotas_app nao pode apagar em frotas.%', v_t;
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_renave_ops_empresa_id'
                  AND conrelid = 'frotas.renave_operations_queue'::regclass) THEN
    RAISE EXCEPTION 'M011: uq_renave_ops_empresa_id ausente';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_fiscal_rule_matrix_guard'
                  AND tgrelid = 'frotas.fiscal_rule_matrix'::regclass AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'M011: gatilho de imutabilidade da matriz ausente';
  END IF;
  IF coalesce(current_setting('app.empresa_id', true), '') <> '' THEN
    RAISE EXCEPTION 'M011: contexto app.empresa_id nao foi limpo';
  END IF;
END $m011_assert$;
