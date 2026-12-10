> Especificação do `arquiteto` (somente leitura), 2026-12-10. Fonte normativa da fase G2. Seção 8 = passos do executor.

# G2 / migration 011: especificação executável (arquiteto, somente leitura)

## 0. Recomendação

Uma migration aditiva, `database/migrations/011_frotas_painel_fiscal.sql`, com a reversão `011_frotas_painel_fiscal.down.sql`. Ela roda dentro da transação que o executor de migrations abre, então o arquivo não tem BEGIN nem COMMIT.

**Como funciona o preenchimento.** As gravações são feitas empresa por empresa, com `set_config('app.empresa_id', ..., true)` (D-37). A política de cada tabela confere toda escrita pelo WITH CHECK.

**A trava de contagem precisa de uma referência que não dependa da RLS.**
- O que ela faz: compara o que cada empresa enxerga no laço com uma contagem de referência.
- De onde vem a referência: de uma leitura com `NO FORCE ROW LEVEL SECURITY` ativado só durante a contagem, dentro da mesma transação, e restaurado logo em seguida.
- Por que isso é necessário: sem essa referência, a trava compararia o mecanismo com ele mesmo. A `frotas.empresa` tem FORCE (001:284-289), então um dono sem BYPASSRLS nem consegue listar as empresas sem contexto.

**Segurança da reversão e do executor.**
- A reversão aplica o mesmo truque antes de contar, porque senão daria "0 linhas" e apagaria dado.
- O executor de migrations ganha quatro coisas: `--status` passa a só ler, uma guarda `--expect-pending`, um modo `--rehearse` (BEGIN, SQL, ROLLBACK) e SSL configurável.

**Por que o `--rehearse` importa.** Não há PostgreSQL local, então sem ele a primeira execução real do SQL seria em produção, na hora do commit, e depois da G4 e da G6.

Alternativas descartadas:
- **Fazer a trava só com contagens dentro do laço.** Descartada porque a trava conferiria a si mesma: com a RLS cega, tudo dá 0 = 0 e passa.
- **Usar `pg_class.reltuples` ou ANALYZE como referência.** Descartada porque são estimativas, não contagens exatas.
- **Fazer o preenchimento inteiro em `NO FORCE`.** Descartada porque contraria a D-37 (a) e perde a conferência do WITH CHECK nas gravações.
- **FK para `public.uf_capabilities` na matriz.** Descartada porque o papel futuro da D-37 é dono só de `frotas` e de `public.schema_migrations`, e criar a FK exige REFERENCES numa tabela de `public`. Uso CHECK de formato no lugar.
- **CHECK com lista fixa em `status` e em `fiscal_operation_type`.** Descartada porque a G6 já precisa de um estado ("não autorizado", war-game linha 317) que não está na lista da G8 (adendo, instrução 4).

---

## 1. DDL completo: `011_frotas_painel_fiscal.sql` (pronto para colar)

Regras para o executor:
- Não escrever as palavras DROP, RENAME, TRUNCATE, CASCADE nem `SET DEFAULT` em nenhum lugar do arquivo, nem em comentário. O teste estático procura por elas.
- Toda variável PL/pgSQL começa com `v_`.

```sql
-- ============================================================================
-- SoftHam Frotas 360 — Migration 011 (Painel da Garagem + Documento Fiscal NF-e)
-- War Game v4 — Fase G2. Decisoes D-28, D-29, D-30, D-32, D-35, D-36, D-37.
-- Adendo 01 (auditoria pre-G2), instrucoes 1 a 16.
-- 100% ADITIVA E IDEMPOTENTE: so cria colunas, tabelas, restricoes, indices,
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
      OR (stock_entry_at IS NOT NULL AND stock_entry_at_source IN ('DERIVADA', 'INFORMADA', 'NOTA_FISCAL'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_ready_for_sale_at_source'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_ready_for_sale_at_source CHECK (
      (ready_for_sale_at IS NULL AND ready_for_sale_at_source IS NULL)
      OR (ready_for_sale_at IS NOT NULL AND ready_for_sale_at_source IN ('DERIVADA', 'INFORMADA', 'NOTA_FISCAL'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_rsv_sold_at_source'
                  AND conrelid = 'frotas.renave_stock_vehicles'::regclass) THEN
    ALTER TABLE frotas.renave_stock_vehicles ADD CONSTRAINT chk_rsv_sold_at_source CHECK (
      (sold_at IS NULL AND sold_at_source IS NULL)
      OR (sold_at IS NOT NULL AND sold_at_source IN ('DERIVADA', 'INFORMADA', 'NOTA_FISCAL'))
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
      OR (btrim(aptitude_source) <> '' AND btrim(aptitude_declared_by) <> '' AND aptitude_declared_at IS NOT NULL)
    );
  END IF;
END $m011_a$;

COMMENT ON COLUMN frotas.renave_stock_vehicles.stock_entry_at IS
  'Entrada no estoque (instante, timestamptz). Dia civil calculado em America/Sao_Paulo enquanto nao houver fuso por empresa. Nulo = sem dado.';
COMMENT ON COLUMN frotas.renave_stock_vehicles.stock_entry_at_source IS
  'DERIVADA (operacao RENAVE gravada, inclusive simulada) | INFORMADA (usuario) | NOTA_FISCAL (data da NF-e). Precedencia registrada no ledger v4.';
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
           count(*) FILTER (WHERE g.n_papel > 1 OR g.papel = 'DESCONHECIDO' OR g.n_veh > 1 OR g.n_op > 1),
           coalesce(jsonb_agg(jsonb_build_object('chave', g.chave, 'papel', g.papel,
                                                 'veh_id', g.veh_id, 'op_id', g.op_id)), '[]'::jsonb)
      INTO v_bad_format, v_conflicts, v_docs
      FROM grp g;

    IF v_bad_format > 0 THEN
      RAISE EXCEPTION 'M011: empresa % tem % chave(s) fora do formato [0-9A-Z]{44}; nada foi gravado', v_emp, v_bad_format;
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
```

Notas de projeto, para o revisor:
- **`renave_stock_vehicles` já tem `UNIQUE (empresa_id, id)`** (009:94). Só a fila de operações precisava da âncora nova (009:140 tem apenas `(empresa_id, idempotency_key)`).
- **Sequências: nenhuma.** Os ids são TEXT, como em 009:12/30/109. O código gera ids com `crypto.randomUUID` (renave-dealer-pg.ts:558/630/711). Por isso não há `GRANT USAGE` em sequência.
- **`updated_at` dos veículos não é alterado pelo preenchimento.** O painel ordena por ele (renave-dealer-pg.ts:501).
- **A precisão das datas vem de não converter.** As datas são TIMESTAMPTZ e a origem `occurred_at` também é TIMESTAMPTZ (009:138). Copiar o instante não tem perda; converter é que deslocaria o horário. O fuso America/Sao_Paulo vale só para calcular o dia civil: está declarado nos COMMENTs e a G4 aplica com `AT TIME ZONE 'America/Sao_Paulo'`. A migration confere o tipo antes de copiar (H.0).
- **Mesma chave no veículo e na operação vira um único documento.** O código grava a mesma chave nos dois lugares (renave-dealer-pg.ts:812-813 com 850-851, e 935-936 com 970). Nesse caso o documento fica vinculado ao veículo e à operação. "Conflito" é só uma destas situações: a chave em dois veículos, em duas operações, como entrada e saída ao mesmo tempo, ou numa operação de tipo inesperado.

## 2. Por que o preenchimento funciona nos dois papéis

**Com o `webadmin`, que é superusuário.** O superusuário ignora a RLS mesmo com FORCE.
- O `NO FORCE`/`FORCE` e o `set_config` não mudam nada para ele.
- O que garante o isolamento é o filtro explícito `empresa_id = v_emp` em todas as consultas do laço. Por isso esse filtro é obrigatório.
- As contagens de referência e as do laço batem naturalmente.

**Com um dono sem SUPERUSER e sem BYPASSRLS (D-37).**
- Com FORCE ligado e sem contexto, a função `frotas.app_empresa_id()` devolve NULL (001:27-31) e toda leitura dá 0 linhas. Era isso que fazia a trava passar sobre um conjunto vazio (achado C1).
- Em H.1, o `NO FORCE` faz o dono ficar isento da política só dentro desta transação. Outras sessões não veem a mudança, porque o ALTER segura um bloqueio ACCESS EXCLUSIVE até o COMMIT.
- O `frotas_app` não é dono, então continua sob RLS de qualquer forma: o FORCE só afeta o dono. Assim, a referência é exata.
- O FORCE volta antes do laço. No laço, `set_config(..., true)` faz cada empresa enxergar só as próprias linhas, e o WITH CHECK confere cada INSERT e UPDATE.
- Se o contexto não pegar, a contagem do laço dá 0 contra a referência maior que 0, e a migration aborta.
- As FKs compostas são verificadas pelo mecanismo de integridade referencial, que não passa pela RLS.
- Se quem aplica não for dono nem superusuário, o `ALTER TABLE` falha e a migration aborta inteira, o que é seguro.

## 3. `011_frotas_painel_fiscal.down.sql`

Sobre a instrução 5 do adendo: o preenchimento sempre cria documentos quando há chaves, que hoje são de 6 a 10. Se a regra literal "aborta se houver linhas" fosse seguida, a reversão nunca funcionaria depois de um `up`. Por isso a reversão aceita apenas linhas intactas do próprio preenchimento: `created_by='migration:011'`, nunca alteradas (o gatilho `touch` marca qualquer alteração) e sem dado declarado. Qualquer outra linha aborta. Ver a seção 7, item A2.

```sql
-- ============================================================================
-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 011
-- So vale ANTES da primeira gravacao real (adendo 01, instrucao 5).
-- Depois disso a correcao e a migration 012. XML guardado nunca e apagado por reversao.
-- Remove EXCLUSIVAMENTE o que a 011 criou. Sem CASCADE.
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';

DO $m011_down_guard$
DECLARE
  v_t text;
  v_n bigint;
BEGIN
  -- Contagem sob dono sem BYPASSRLS exige NO FORCE (senao conta 0 e apagaria dado)
  FOREACH v_t IN ARRAY ARRAY['fiscal_document_xml', 'fiscal_rule_matrix',
                             'garage_dashboard_settings', 'renave_stock_price_history'] LOOP
    IF to_regclass('frotas.' || v_t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE frotas.%I NO FORCE ROW LEVEL SECURITY', v_t);
      EXECUTE format('SELECT count(*) FROM frotas.%I', v_t) INTO v_n;
      IF v_n > 0 THEN
        RAISE EXCEPTION 'M011 DOWN abortado: frotas.% tem % linha(s). A reversao so vale antes da primeira gravacao real; corrija com a 012.', v_t, v_n;
      END IF;
    END IF;
  END LOOP;

  IF to_regclass('frotas.fiscal_documents') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE frotas.fiscal_documents NO FORCE ROW LEVEL SECURITY';
    EXECUTE $q$
      SELECT count(*) FROM frotas.fiscal_documents
       WHERE NOT (created_by = 'migration:011' AND origin = 'DIGITADA' AND updated_at = created_at
                  AND status IS NULL AND fiscal_operation_type IS NULL
                  AND issuer_document IS NULL AND issuer_name IS NULL
                  AND recipient_document IS NULL AND recipient_name IS NULL
                  AND doc_series IS NULL AND doc_number IS NULL AND issued_at IS NULL
                  AND total_value_cents IS NULL AND authorization_protocol IS NULL)
    $q$ INTO v_n;
    IF v_n > 0 THEN
      RAISE EXCEPTION 'M011 DOWN abortado: % documento(s) fiscal(is) com gravacao real. Corrija com a 012.', v_n;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'frotas.renave_stock_vehicles'::regclass
              AND attname = 'stock_entry_at' AND NOT attisdropped) THEN
    ALTER TABLE frotas.renave_stock_vehicles NO FORCE ROW LEVEL SECURITY;
    EXECUTE $q$
      SELECT count(*) FROM frotas.renave_stock_vehicles
       WHERE (stock_entry_at_source IS NOT NULL AND stock_entry_at_source <> 'DERIVADA')
          OR ready_for_sale_at IS NOT NULL
          OR (sold_at_source IS NOT NULL AND sold_at_source <> 'DERIVADA')
          OR listed_price_cents IS NOT NULL
          OR aptitude_source IS NOT NULL OR aptitude_declared_by IS NOT NULL OR aptitude_declared_at IS NOT NULL
    $q$ INTO v_n;
    ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY;
    IF v_n > 0 THEN
      RAISE EXCEPTION 'M011 DOWN abortado: % veiculo(s) com data, preco ou aptidao informados. Corrija com a 012.', v_n;
    END IF;
  END IF;
END $m011_down_guard$;

DROP TABLE IF EXISTS frotas.fiscal_document_xml;
DROP TABLE IF EXISTS frotas.fiscal_documents;
DROP TABLE IF EXISTS frotas.renave_stock_price_history;
DROP TABLE IF EXISTS frotas.fiscal_rule_matrix;
DROP TABLE IF EXISTS frotas.garage_dashboard_settings;
DROP FUNCTION IF EXISTS frotas.fn_fiscal_rule_matrix_guard();
DROP FUNCTION IF EXISTS frotas.fn_fiscal_documents_touch();

ALTER TABLE frotas.renave_operations_queue DROP CONSTRAINT IF EXISTS uq_renave_ops_empresa_id;

DROP INDEX IF EXISTS frotas.idx_rsv_empresa_stock_entry_at;
DROP INDEX IF EXISTS frotas.idx_rsv_empresa_sold_at;

ALTER TABLE frotas.renave_stock_vehicles
  DROP CONSTRAINT IF EXISTS chk_rsv_aptitude_declaration,
  DROP CONSTRAINT IF EXISTS chk_rsv_listed_price,
  DROP CONSTRAINT IF EXISTS chk_rsv_sold_at_source,
  DROP CONSTRAINT IF EXISTS chk_rsv_ready_for_sale_at_source,
  DROP CONSTRAINT IF EXISTS chk_rsv_stock_entry_at_source;

ALTER TABLE frotas.renave_stock_vehicles
  DROP COLUMN IF EXISTS aptitude_declared_at,
  DROP COLUMN IF EXISTS aptitude_declared_by,
  DROP COLUMN IF EXISTS aptitude_source,
  DROP COLUMN IF EXISTS listed_price_cents,
  DROP COLUMN IF EXISTS sold_at_source,
  DROP COLUMN IF EXISTS sold_at,
  DROP COLUMN IF EXISTS ready_for_sale_at_source,
  DROP COLUMN IF EXISTS ready_for_sale_at,
  DROP COLUMN IF EXISTS stock_entry_at_source,
  DROP COLUMN IF EXISTS stock_entry_at;

DO $m011_down_assert$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'frotas.renave_stock_vehicles'::regclass
                  AND relrowsecurity AND relforcerowsecurity)
  OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'frotas.renave_operations_queue'::regclass
                  AND relrowsecurity AND relforcerowsecurity) THEN
    RAISE EXCEPTION 'M011 DOWN: FORCE ROW LEVEL SECURITY nao restaurado nas tabelas RENAVE';
  END IF;
END $m011_down_assert$;
```

## 4. Ajustes em `scripts/run-migrations.mjs` (mudança mínima)

O que está errado hoje:
- `runMigrationsPlan` chama `ensureMigrationsTable` antes de saber o modo (run-migrations.mjs:94).
- `ensureMigrationsTable` roda `CREATE TABLE IF NOT EXISTS public.schema_migrations` (:49-57), que exige CREATE no schema `public` mesmo quando a tabela já existe: a permissão é conferida antes do IF NOT EXISTS. Também roda `ALTER TABLE` (:58-72), que exige ser dono.
- O SSL está fixo em `false` (:197, :205).

As mudanças:
1. **`readAppliedMigrations(client)` (nova, exportada).** Faz o mesmo `SELECT version, filename, checksum_sha256, applied_at FROM public.schema_migrations ORDER BY version ASC`. Se der erro com `err.code === '42P01'`, devolve `[]`; outros erros sobem. O mock da fase18 continua funcionando, porque a consulta começa com `SELECT` e contém `FROM public.schema_migrations`.
2. **Em `runMigrationsPlan`:**
   ```js
   const readOnly = mode === 'status' || mode === 'dry-run';
   if (!readOnly) {
     if (!confirmApply) throw new Error('Operacao bloqueada por seguranca: informe --confirm-apply para alterar o banco.');
     if (mode === 'up' || mode === 'down') await ensureMigrationsTable(client);
   }
   const appliedRows = await readAppliedMigrations(client);
   ```
   `status` e `dry-run` nunca executam CREATE, ALTER, DO, INSERT nem DELETE. A mensagem de `--confirm-apply` continua igual, então o teste fase18:126-130 segue válido.
3. **`ensureMigrationsTable`.** Antes do CREATE, rodar `SELECT to_regclass('public.schema_migrations') AS reg` e só criar se `reg` for nulo. O bloco DO de colunas e default de `scope` continua igual; ele funciona para o dono, que a D-37 transfere.
4. **Registro da 011.** Continua o INSERT de hoje (:129-131): `version='011'`, `filename='011_frotas_painel_fiscal.sql'`, `checksum_sha256` e `scope` pelo default `'frotas'`, que o ensure já define. Fica na mesma transação da migration.
5. **Guarda `expectPending`.** Novo parâmetro `expectPending` (lista de versões). Em `up` e `rehearse`, se a lista de pendentes não for exatamente a esperada, lança `Pendentes divergentes: esperado [011], encontrado [...]. Nada foi aplicado.` antes de qualquer BEGIN. Na linha de comando, `--expect-pending 011` passa a ser obrigatório para `--up` e `--rehearse` (sem ele, a linha de comando sai com código 1). A função continua aceitando ausência, então o T3 da fase18 não muda.
6. **Modo `rehearse`.** Exige `--confirm-apply` e exatamente 1 pendente igual a `expectPending`. Faz `BEGIN`, roda o SQL e faz `ROLLBACK` sempre, num `finally`. Não chama `ensureMigrationsTable` e não grava em `schema_migrations`. Devolve `{ mode, roleName, rehearsed: filename, committed: false }`. Na linha de comando é `--rehearse`.
7. **SSL.** Exportar `buildPoolSslOption(env = process.env)`, que devolve `env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false`, no mesmo padrão de onboard-tenant.mjs:317/346. Usar nos dois `new Pool` (:197, :205). O padrão continua `false`, então nada muda sem decisão. Ligar o SSL é decisão da direção (recado do Supervisor, item 1.4).

## 5. Testes

### 5.1 Ajuste obrigatório em `tests/integration/fase18-migration-010-and-runner.test.mjs`

As linhas 113-116 afirmam que a última migration é a 010 e quebram quando a 011 entrar. Trocar por `const m010 = list.find((m) => m.version === '010');` e afirmar `downFile` e checksum em `m010`. O restante do T3 continua válido: o `up` do mock aplica a 010 e a 011, e depois de `down 010` sobra pendente `['010']`. Registrar no relatório da G2 que o teste afirmava "última = 010", e não um comportamento.

### 5.2 Novo `tests/integration/fase23-migration-011-painel-fiscal.test.mjs`

Incluir no script `test` do package.json, depois da fase22.

Preparação:
- Ler os dois arquivos.
- `norm = s => s.replace(/\s+/g,' ')`.
- `NEW_TABLES = ['renave_stock_price_history','fiscal_documents','fiscal_document_xml','fiscal_rule_matrix','garage_dashboard_settings']`.
- `tableBlock(sql,t)` = trecho de `CREATE TABLE IF NOT EXISTS frotas.${t} (` até o primeiro `\n);`.

**T1 — aditiva e sem controle de transação (arquivo up):**
- `doesNotMatch` para:
  - `/\bDROP\b/i`
  - `/\bRENAME\b/i`
  - `/\bCASCADE\b/i`
  - `/\bTRUNCATE\s+(TABLE\s+)?frotas\./i`
  - `/\bDELETE\s+FROM\b/i`
  - `/ALTER\s+COLUMN\s+\w+\s+(SET\s+DATA\s+)?TYPE/i`
  - `/SET\s+DEFAULT/i`
  - `/^\s*(BEGIN|COMMIT|ROLLBACK|START\s+TRANSACTION)\s*;/im`
  - `/\bCOMMIT\b/i`
  - `/\b(BIG)?SERIAL\b|GENERATED\s+.*AS\s+IDENTITY|CREATE\s+SEQUENCE/i`
- `includes('SET LOCAL lock_timeout')`.

**T2 — cada tabela nova:**
- O conjunto de `CREATE TABLE IF NOT EXISTS frotas.(\w+)` é igual a `NEW_TABLES`.
- Para cada `t`, o texto normalizado contém:
  - `ALTER TABLE frotas.${t} ENABLE ROW LEVEL SECURITY;`
  - `ALTER TABLE frotas.${t} FORCE ROW LEVEL SECURITY;`
  - `CREATE POLICY p_tenant_isolation ON frotas.${t} USING (empresa_id = frotas.app_empresa_id()) WITH CHECK (empresa_id = frotas.app_empresa_id())`
  - `REVOKE ALL ON frotas.${t} FROM frotas_app;`
  - o GRANT exato:
    - `SELECT, INSERT` para `renave_stock_price_history` e `fiscal_document_xml`;
    - `SELECT, INSERT, UPDATE` para as outras três.
- O bloco da tabela casa `/empresa_id\s+INTEGER\s+(NOT NULL|PRIMARY KEY)\s+REFERENCES frotas\.empresa\(id\)/`.
- FKs compostas esperadas, comparadas com o texto normalizado:
  - histórico de preço: `(empresa_id, stock_vehicle_id) REFERENCES frotas.renave_stock_vehicles (empresa_id, id)`;
  - documentos: a FK de veículo e `(empresa_id, operation_id) REFERENCES frotas.renave_operations_queue (empresa_id, id)`;
  - XML: `(empresa_id, fiscal_document_id) REFERENCES frotas.fiscal_documents (empresa_id, id)`;
  - matriz: `(empresa_id, previous_rule_id) REFERENCES frotas.fiscal_rule_matrix (empresa_id, id)`;
  - parâmetros do painel: nenhuma.
- `doesNotMatch(/REFERENCES frotas\.(renave_stock_vehicles|renave_operations_queue|fiscal_documents|fiscal_rule_matrix)\s*\(\s*id\s*\)/)`, que barra FK simples.
- `doesNotMatch(/REFERENCES public\./)`, por compatibilidade com a D-37.

**T3 — UNIQUE aditivo:**
- O arquivo contém `ADD CONSTRAINT uq_renave_ops_empresa_id UNIQUE (empresa_id, id)`.
- A posição dele vem antes de `fk_fd_operation`.

**T4 — documento fiscal:**
- O arquivo contém `CHECK (access_key ~ '^[0-9A-Z]{44}$')` e `UNIQUE (empresa_id, access_key)`.
- As linhas das colunas `status`, `fiscal_operation_type`, `stock_vehicle_id`, `operation_id`, `issuer_*`, `recipient_*`, `doc_series`, `doc_number`, `issued_at`, `total_value_cents` e `authorization_protocol` não contêm `NOT NULL` nem `CHECK (... IN (`.
- O XML tem `octet_length(xml_content) BETWEEN 1 AND 1048576`.

**T5 — matriz sem seed e com trava:**
- `doesNotMatch(/INSERT\s+INTO\s+frotas\.(fiscal_rule_matrix|garage_dashboard_settings|fiscal_document_xml|renave_stock_price_history)/i)`.
- `chk_frm_approved_requirements` contém `accountant_name`, `accountant_registration`, `approved_by_user_id`, `approved_at` e `valid_from`.
- O índice `uq_frm_one_open_approved` existe com `WHERE status = 'APROVADA' AND valid_to IS NULL`.
- O arquivo contém `BEFORE INSERT OR UPDATE OR DELETE ON frotas.fiscal_rule_matrix` e a frase `nasce como RASCUNHO`.

**T6 — painel sem padrão (D-28):**
- O bloco de `garage_dashboard_settings` casa `/stock_entry_milestone\s+VARCHAR\(24\),/` e `/aging_band_limits_days\s+INTEGER\[\],/`.
- O bloco não casa `/(stock_entry_milestone|aging_band_limits_days)[^,\n]*DEFAULT/`.

**T7 — preenchimento e trava:**
- O arquivo contém `set_config('app.empresa_id', v_emp::text, true)` e `set_config('app.empresa_id', '', true)`.
- Contém as três mensagens `trava de contagem (antes)`, `(depois)` e `(total)`, e `repetida(s)`.
- Para cada `ALTER TABLE (frotas\.\w+) NO FORCE ROW LEVEL SECURITY`, existe um `ALTER TABLE <mesma> FORCE ROW LEVEL SECURITY` depois.
- O trecho de `INSERT INTO frotas.fiscal_documents` até `ON CONFLICT` não casa `\b(total_value_cents|issuer_document|issuer_name|recipient_document|recipient_name|issued_at|doc_series|doc_number|authorization_protocol|status|fiscal_operation_type)\b`.
- `doesNotMatch(/operation_value_cents/)` no arquivo inteiro.
- O arquivo contém `stock_entry_at_source = 'DERIVADA'` e `sold_at_source = 'DERIVADA'`.
- O arquivo não casa `/ready_for_sale_at\s*=|listed_price_cents\s*=/`.
- No trecho entre `FOREACH v_emp` e `END LOOP`, a quantidade de `/(FROM|UPDATE|JOIN)\s+frotas\.(renave_stock_vehicles|renave_operations_queue|fiscal_documents)\b/g` é menor ou igual à de `/\.empresa_id = v_emp\b/g`.

**T8 — reversão:**
- Contém `M011 DOWN abortado`.
- Para cada nova tabela de `NEW_TABLES` (com `%I` no laço) e para `fiscal_documents`, `NO FORCE` vem antes do `count(*)`.
- Os nomes de `DROP TABLE IF EXISTS frotas.(\w+)` formam um subconjunto de `NEW_TABLES`.
- Os nomes de `DROP COLUMN IF EXISTS (\w+)` são exatamente as 10 colunas novas.
- Contém `DROP CONSTRAINT IF EXISTS uq_renave_ops_empresa_id`.
- Não casa `/CASCADE/i`.
- Não casa `/DROP COLUMN IF EXISTS\s+(nfe_entry_key|nfe_exit_key|nfe_entry_number|aptitude_status|sale_value_cents)\b/`.
- Contém `ALTER TABLE frotas.renave_stock_vehicles FORCE ROW LEVEL SECURITY`.

**T9 — executor de migrations.** Usa um mock próprio que registra todas as consultas e aceita `appliedVersions` e `selectError`.
- `listOrderedMigrations`: a última é `011`, com `downFile` igual a `011_frotas_painel_fiscal.down.sql`.
- `status` e `dry-run`: nenhuma consulta casa `/^(CREATE|ALTER|DO|INSERT|DELETE|UPDATE|BEGIN)/i`.
- Com `selectError:'42P01'`, `status` devolve `applied` vazio.
- `up` com `expectPending:['011']` e nada aplicado rejeita com `/Pendentes divergentes/`, e nenhum `BEGIN` aparece.
- Com `appliedVersions` de `000` a `010` e `expectPending:['011']`, o `up` executa só a 011 e o INSERT recebe os parâmetros `['011','011_frotas_painel_fiscal.sql',<64 hex>]`.
- `rehearse`: aparecem `BEGIN`, o SQL e `ROLLBACK`; não aparecem `COMMIT` nem INSERT em `schema_migrations`.
- `buildPoolSslOption({})` dá `false` e `buildPoolSslOption({DB_SSL:'true'})` dá `{rejectUnauthorized:false}`.
- `frotas_app` continua bloqueado.

## 6. Instrução de aplicação para a direção (uma página)

**Quando aplicar.** No gate final, na mesma janela do deploy da G4 e da G6 (instrução 14 do adendo). Antes disso, só o ensaio da etapa 2, com "pode".

**1. Pré-checagens.** São somente leitura: rodar como `webadmin` dentro de `BEGIN TRANSACTION READ ONLY; ... ROLLBACK;`.
- P1, papel e posse:
  ```sql
  SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;
  SELECT c.relname, pg_get_userbyid(c.relowner) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'frotas' AND c.relname IN ('empresa','renave_stock_vehicles','renave_operations_queue');
  ```
  Quem aplica precisa ser superusuário ou dono dessas tabelas. Se a pertença for NOINHERIT, rodar `SET ROLE` antes.
- P2, registro de migrations:
  ```sql
  SELECT version, scope, filename, checksum_sha256 FROM public.schema_migrations ORDER BY version;
  SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='schema_migrations';
  ```
  A 011 deve estar ausente, e deve existir um índice único só em `(version)`.
- P3: `node scripts/run-migrations.mjs --status`. Os pendentes devem ser exatamente `[011]`, e o `checksumSha256` deve ser igual ao registrado no relatório da G2. **Qualquer outro pendente: parar.**
- P4, chaves (esperado `conflitos=0`, `fora_do_formato=0`):
  ```sql
  WITH src AS (
    SELECT empresa_id, upper(btrim(nfe_entry_key)) chave, 'ENTRADA' papel, id veh, NULL::text op FROM frotas.renave_stock_vehicles WHERE nullif(btrim(nfe_entry_key),'') IS NOT NULL
    UNION ALL SELECT empresa_id, upper(btrim(nfe_exit_key)), 'SAIDA', id, NULL FROM frotas.renave_stock_vehicles WHERE nullif(btrim(nfe_exit_key),'') IS NOT NULL
    UNION ALL SELECT empresa_id, upper(btrim(nfe_key)), CASE WHEN operation_type IN ('ENTRADA_USADO','ENTRADA_PROPRIO') THEN 'ENTRADA' WHEN operation_type='SAIDA_VENDA' THEN 'SAIDA' ELSE 'DESCONHECIDO' END, stock_vehicle_id, id
      FROM frotas.renave_operations_queue WHERE nullif(btrim(nfe_key),'') IS NOT NULL)
  SELECT empresa_id, count(*) chaves_distintas,
         count(*) FILTER (WHERE np>1 OR p='DESCONHECIDO' OR nv>1 OR no>1) conflitos,
         count(*) FILTER (WHERE chave !~ '^[0-9A-Z]{44}$') fora_do_formato
  FROM (SELECT empresa_id, chave, count(DISTINCT papel) np, min(papel) p, count(DISTINCT veh) nv, count(DISTINCT op) no FROM src GROUP BY 1,2) g GROUP BY 1;
  ```
  Anotar `chaves_distintas`. É o número esperado de documentos: 6 se as chaves das operações repetem as dos veículos, como o código grava; até 10 se não repetem.
- P5, linha de base: `SELECT empresa_id, count(*) FROM frotas.renave_stock_vehicles GROUP BY 1;` e o mesmo para `renave_operations_queue`. Hoje: 135 → 4 veículos e 5 operações.
- P6, cópia antes: `pg_dump -n frotas` do banco `renave`. Decisão da direção; o custo é desprezível.

**2. Ensaio** (com "pode"; não grava nada): `node scripts/run-migrations.mjs --rehearse --confirm-apply --expect-pending 011`. O resultado esperado é `"committed": false` sem erro.

**Avisos operacionais (revisao do revisor).**
- (a) A 011 toma ACCESS EXCLUSIVE em `renave_stock_vehicles` e depois em `renave_operations_queue` (ordem inversa da rota de entrada, que toca a fila e depois o veiculo): risco de impasse (deadlock) com trafego. Ensaio e aplicacao em horario de pouco movimento; o `lock_timeout` de 10 s aborta sem alterar nada.
- (b) `DB_SSL=true` usa `rejectUnauthorized:false` (nao valida o certificado). Pendencia Q6.
- (c) Roteiro de ensaio em transacao com SAVEPOINTs, depois ROLLBACK: (1) inserir regra ja APROVADA em `fiscal_rule_matrix` (deve falhar); (2) inserir RASCUNHO e aprova-lo; (3) alterar o CFOP da aprovada (deve falhar); (4) revogar; (5) gravar data (`sold_at`, `stock_entry_at`, `ready_for_sale_at`) sem origem (deve falhar); (6) trocar `access_key` de documento fiscal (deve falhar). Cada passo dentro de `SAVEPOINT` + `ROLLBACK TO`.
- (d) Saida do ensaio/aplicacao: os `RAISE NOTICE` por empresa (documentos esperados/encontrados, datas atualizadas) saem em stderr com prefixo `[NOTICE]`. Se alguma das 5 tabelas novas ja existir, a 011 aborta com `M011 abortada`.

**3. Aplicação:** `node scripts/run-migrations.mjs --up --confirm-apply --expect-pending 011`. A saída esperada é `{"mode":"up","roleName":"...","executed":["011_frotas_painel_fiscal.sql"]}`. Se der erro, a transação inteira volta e nada muda; ler a mensagem `M011 ...`.

**4. Pós-aplicação** (somente leitura; o `webadmin` vê tudo, um papel sem BYPASSRLS precisa de `set_config` por empresa):
```sql
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='frotas' AND c.relname IN ('renave_stock_vehicles','renave_operations_queue','renave_stock_price_history','fiscal_documents','fiscal_document_xml','fiscal_rule_matrix','garage_dashboard_settings');
-- tudo true/true
SELECT tablename, policyname, permissive, cmd, qual, with_check FROM pg_policies
 WHERE schemaname='frotas' AND tablename IN ('renave_stock_price_history','fiscal_documents','fiscal_document_xml','fiscal_rule_matrix','garage_dashboard_settings');
SELECT t, p, has_table_privilege('frotas_app','frotas.'||t,p) FROM
 unnest(ARRAY['renave_stock_price_history','fiscal_documents','fiscal_document_xml','fiscal_rule_matrix','garage_dashboard_settings']) t
 CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p ORDER BY 1,2;
-- esperado: xml e historico = so SELECT/INSERT; os outros tres = SELECT/INSERT/UPDATE; DELETE e TRUNCATE sempre false
SELECT empresa_id, count(*) docs, count(*) FILTER (WHERE direction='ENTRADA') ent, count(*) FILTER (WHERE direction='SAIDA') sai,
       count(*) FILTER (WHERE total_value_cents IS NOT NULL OR issuer_name IS NOT NULL OR recipient_document IS NOT NULL OR issued_at IS NOT NULL OR status IS NOT NULL) deve_ser_zero
  FROM frotas.fiscal_documents GROUP BY 1;            -- docs = chaves_distintas da P4
SELECT empresa_id, count(*) veiculos, count(stock_entry_at) entrada_derivada, count(sold_at) venda_derivada,
       count(ready_for_sale_at) zero1, count(listed_price_cents) zero2, count(aptitude_source) zero3
  FROM frotas.renave_stock_vehicles GROUP BY 1;
SELECT count(*) FROM frotas.fiscal_rule_matrix;        -- 0
SELECT count(*) FROM frotas.garage_dashboard_settings; -- 0
SELECT version, scope, filename, checksum_sha256, applied_by FROM public.schema_migrations WHERE version='011';
```
Por fim, `node scripts/run-migrations.mjs --status` deve mostrar pendentes `[]` e a linha `011` com `filename` em `applied`. **A partir daqui a 011 fica congelada**: qualquer correção vira a 012.

**Reversão** (só enquanto nada real tiver sido gravado): `node scripts/run-migrations.mjs --down 011 --confirm-apply`. Se houver gravação real, ela aborta sozinha.

## 7. Riscos residuais, divergências e perguntas

**Decisões minhas (arquiteto). O revisor deve auditar:**
- **A1.** O `NO FORCE` temporário é usado só para a leitura de referência da trava. A gravação continua no laço da D-37 (a).
- **A2.** A reversão aceita linhas intactas do próprio preenchimento. Diverge da letra da instrução 5 do adendo: pela letra, a reversão nunca funcionaria depois de um `up`.
- **A3.** A matriz não tem FK para `public.uf_capabilities`, por compatibilidade com o papel da D-37. O custo é aceitar sigla de UF válida no formato e inexistente, que o domínio valida. Também não cobre "EX" (exportação), que está fora de escopo.
- **A4.** `status` e `fiscal_operation_type` ficam sem lista. `origin`, `direction`, `*_source` e `tax_regime` ficam com lista, que pode ser relaxada numa migration futura (adendo, linha 28). A G8 vai precisar de uma 012 para acrescentar a origem de nota emitida.
- **A5.** Limite de 1 MiB por XML. A SEFAZ limita a mensagem de envio a 500 KB, e o XML autorizado (procNFe) acrescenta só o protocolo. Estimativa de volume: 20 KB × 100 notas por mês × 60 meses ≈ 120 MB por loja antes da compressão TOAST. Resposta proposta para o B-V4-17.
- **A6.** O `frotas_app` não pode apagar documentos, matriz nem parâmetros: descarte é por situação (rascunho → REVOGADA). Se um dia for preciso, adicionar um GRANT não é destrutivo.
- **A7.** "Nenhuma regra nasce aprovada" é garantido no próprio banco por gatilho (restrição 6).
- **A8.** Colunas `key_*` (lidas da chave) ficam separadas das lidas do XML. Assim a G6 compara as duas sem misturar, o que fecha o A1 e o R-71.
- **A9.** A data derivada só é gravada com exatamente uma operação confirmada. A venda exige ainda estado vendido; nos outros casos a data fica nula e conta como "sem dado" (R-74).
- **A10.** O modo `--rehearse` foi pensado para a estação sem PostgreSQL (armadilha 3 do plano).

**Divergências e pontos que contradizem o código:**
- **Aptidão sem origem continua sendo gravada.** Não pus CHECK que exija `aptitude_source` quando o status é APTO. Hoje renave-dealer-pg.ts:697-707 grava APTO sem origem, então essa trava quebraria a rota atual (regressão). A exigência fica na API da G4, e o A-18 continua aberto (adendo §3).
- **Um caso latente na 010.** A parte C.1 dela (010:55-79) lê `frotas.empresa`, que tem FORCE (001:284-289). Sob o papel da D-37 ela não inseriria nada, sem erro. A 010 já está aplicada; regra: nunca reaplicá-la com o papel novo.
- **Limpeza das demos vai falhar quando houver dados nas tabelas novas.** `cleanupDemoNichesTx` (seed-demo-niches.mjs:183-196) apaga veículos e a empresa direto. Quando houver documento, histórico, matriz ou parâmetro de uma demo, as FKs vão barrar. Já hoje barraria se a demo tivesse operações. A G6 acrescenta as tabelas novas à ordem de limpeza.
- **A contra-ação do plano para chave repetida foi substituída.** O plano (linha 188) mandava "marcar conflito"; vale o adendo, instrução 2: abortar. A unicidade total é aplicável pela consulta de 10/12.
- **O teste fase18:114 precisa mudar** (ver 5.1). Não é regressão de comportamento.

**Perguntas para a direção:**
- **Q1. Precedência das origens de data, para o ledger.** Proposta: INFORMADA > NOTA_FISCAL > DERIVADA, e uma data derivada nunca sobrescreve outra.
- **Q2. Nota com mais de um veículo** (por exemplo, compra de lote de locadora). O plano §6 e esta migration proíbem: uma chave, um veículo. Se a operação real precisar disso, vira uma tabela de vínculo na 012. A direção confirma?
- **Q3. Janela única** para a migration e o deploy da G4 e da G6. Fora dela, as vendas feitas entre a aplicação e o deploy ficam sem documento e sem data derivada.
- **Q4.** "Pode" para o `--rehearse` na nuvem ao fim da G2.
- **Q5. Retenção de 5 anos (D-36).** O app nunca apaga XML; o expurgo será um ato do dono, com política a definir.
- **Q6.** Ligar `DB_SSL=true` se o servidor aceitar.
- **Q7. Checklist que a 011 acrescenta à D-37:**
  - o papel novo precisa ser dono de `frotas.empresa`, `renave_stock_vehicles`, `renave_operations_queue`, do schema `frotas` e de `public.schema_migrations`;
  - se a 011 for aplicada antes da D-37, a transferência de posse inclui 5 tabelas e 2 funções novas;
  - não usar `REASSIGN OWNED BY webadmin`, porque o banco é compartilhado;
  - depois da troca, tirar do executor de migrations o recurso de usar `DB_USER` (run-migrations.mjs:198-206);
  - se a D-37 acontecer antes do gate, repetir o `--rehearse` com o papel novo. É a única execução real do caminho sem BYPASSRLS.

**Riscos residuais:**
- **Vigências aprovadas podem se sobrepor.** O índice parcial só barra duas aprovadas com vigência aberta. Vigências fechadas que se sobrepõem ficam a cargo da G6, com bloqueio por combinação na aprovação. Uma restrição de exclusão exigiria `btree_gist` e privilégio de extensão.
- **A imutabilidade da matriz não resiste a quem é dono.** Um superusuário ou o dono pode desligar o gatilho.
- **A aplicação bloqueia as tabelas RENAVE.** A 011 segura ACCESS EXCLUSIVE em `renave_stock_vehicles` e na fila por menos de 1 s; o `lock_timeout` de 10 s protege.
- **Conteúdo pessoal.** O XML tem CPF e endereço. Ele mora em tabela separada; a G6 nunca faz `SELECT *` nem grava XML em log.

## 8. Passos para o executor

1. Criar `S:\18-Sistemas\01-SoftHam Frotas 360\database\migrations\011_frotas_painel_fiscal.sql` com o SQL da seção 1, sem alterar nada.
2. Criar `S:\18-Sistemas\01-SoftHam Frotas 360\database\migrations\011_frotas_painel_fiscal.down.sql` com o SQL da seção 3.
3. Editar `S:\18-Sistemas\01-SoftHam Frotas 360\scripts\run-migrations.mjs` conforme a seção 4, itens 1 a 7. Não mexer em mais nada.
4. Editar `S:\18-Sistemas\01-SoftHam Frotas 360\tests\integration\fase18-migration-010-and-runner.test.mjs`, só as linhas 113-116 (seção 5.1).
5. Criar `S:\18-Sistemas\01-SoftHam Frotas 360\tests\integration\fase23-migration-011-painel-fiscal.test.mjs` (seção 5.2) e acrescentá-lo ao script `test` de `S:\18-Sistemas\01-SoftHam Frotas 360\package.json`.
6. Rodar a suíte completa e `tsc --noEmit`. Se algum teste estático acusar uma palavra proibida num comentário, mudar o comentário, nunca o teste.
7. Registrar em `project-war-game/outputs/fases/G2.md`: o sha256 da 011 (saída de `--status`), a contagem de testes, os pontos A1 a A10 e as perguntas Q1 a Q7. Atualizar o ledger (B-V4-17 com 1 MiB).
8. Não aplicar nada no banco, nem `--rehearse`, sem "pode". Parar e entregar ao `revisor`.
