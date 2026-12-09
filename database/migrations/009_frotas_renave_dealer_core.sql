-- ============================================================================
-- SoftHam Frotas 360 — Migration 009 (Modulo Garagens & Concessionarias RENAVE — Bloco 1)
-- Res. CONTRAN 1.026/2026, 1.027/2026 & Art. 330 CTB
-- Schema unico `frotas` + RLS + FORCE + FKs compostas + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

-- 1. Pessoas da Loja (Vendedores, Compradores, Consignantes — PF/PJ)
CREATE TABLE IF NOT EXISTS frotas.renave_dealer_people (
  id          TEXT        PRIMARY KEY,
  empresa_id  INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  person_type VARCHAR(4)  NOT NULL CHECK (person_type IN ('PF', 'PJ')),
  document    VARCHAR(14) NOT NULL,
  full_name   TEXT        NOT NULL,
  phone       VARCHAR(24),
  email       TEXT,
  city        TEXT,
  uf          CHAR(2)     REFERENCES public.uf_capabilities(uf),
  role_tags   TEXT[]      NOT NULL DEFAULT ARRAY['COMPRADOR'],
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, document)
);

-- 2. Veiculos no Estoque da Loja (Chassi/VIN como chave natural + CRV + Maquina de Estados RENAVE)
CREATE TABLE IF NOT EXISTS frotas.renave_stock_vehicles (
  id                    TEXT        PRIMARY KEY,
  empresa_id            INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  vin_chassi            VARCHAR(17) NOT NULL,
  plate                 VARCHAR(8)  NOT NULL,
  renavam               VARCHAR(11) NOT NULL,
  brand                 TEXT        NOT NULL,
  model                 TEXT        NOT NULL,
  version               TEXT,
  year_fab              INTEGER     NOT NULL CHECK (year_fab >= 1950 AND year_fab <= 2100),
  year_model            INTEGER     NOT NULL CHECK (year_model >= 1950 AND year_model <= 2100),
  color                 TEXT        NOT NULL DEFAULT 'Prata',
  odometer_km           INTEGER     NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  crv_number            VARCHAR(32),
  crv_type              VARCHAR(16) NOT NULL DEFAULT 'DIGITAL' CHECK (crv_type IN ('DIGITAL', 'PAPEL')),
  crv_security_code     VARCHAR(32),
  uf                    CHAR(2)     NOT NULL DEFAULT 'PE' REFERENCES public.uf_capabilities(uf),
  stock_state           VARCHAR(36) NOT NULL DEFAULT 'EM_AVALIACAO'
                        CHECK (stock_state IN (
                          'EM_AVALIACAO',
                          'APTIDAO_CONSULTADA',
                          'ENTRADA_SOLICITADA',
                          'EM_ESTOQUE',
                          'ESTOQUE_VINCULADO',
                          'CONSIGNADO_EM_TRANSFERENCIA',
                          'SAIDA_SOLICITADA',
                          'AGUARDANDO_CONFIRMACAO_LOJA',
                          'VENDIDO_AGUARDANDO_CRV',
                          'BAIXADO_CRV_EMITIDO',
                          'DEVOLVIDO_PROPRIETARIO'
                        )),
  renave_annotation     VARCHAR(48),
  aptitude_status       VARCHAR(24) NOT NULL DEFAULT 'NAO_CONSULTADA'
                        CHECK (aptitude_status IN ('NAO_CONSULTADA', 'APTO', 'BLOQUEADO_DEBITO', 'BLOQUEADO_RESTRICAO')),
  aptitude_notes        TEXT,
  aptitude_checked_at   TIMESTAMPTZ,
  entry_title           VARCHAR(40)
                        CHECK (entry_title IS NULL OR entry_title IN (
                          'COMPRA',
                          'VENDA',
                          'TRANSFERENCIA_ESTABELECIMENTO',
                          'CONSIGNACAO',
                          'EXECUCAO_GARANTIA',
                          'ENTRADA_VEICULO_PROPRIO',
                          'ENTRADA_VEICULO_RETOMADO'
                        )),
  seller_person_id      TEXT,
  buyer_person_id       TEXT,
  purchase_value_cents  BIGINT      NOT NULL DEFAULT 0 CHECK (purchase_value_cents >= 0),
  prep_cost_cents       BIGINT      NOT NULL DEFAULT 0 CHECK (prep_cost_cents >= 0),
  sale_value_cents      BIGINT      CHECK (sale_value_cents IS NULL OR sale_value_cents >= 0),
  nfe_entry_number      VARCHAR(32),
  nfe_entry_key         CHAR(44),
  nfe_exit_number       VARCHAR(32),
  nfe_exit_key          CHAR(44),
  seller_signed_at      TIMESTAMPTZ,
  atpv_signed_at        TIMESTAMPTZ,
  has_active_gravame    BOOLEAN     NOT NULL DEFAULT FALSE,
  has_open_debts        BOOLEAN     NOT NULL DEFAULT FALSE,
  renave_stock_code     TEXT,
  renave_entry_protocol TEXT,
  renave_exit_protocol  TEXT,
  new_crv_issued_at     TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, vin_chassi),
  CONSTRAINT fk_renave_veh_seller
    FOREIGN KEY (empresa_id, seller_person_id)
    REFERENCES frotas.renave_dealer_people (empresa_id, id),
  CONSTRAINT fk_renave_veh_buyer
    FOREIGN KEY (empresa_id, buyer_person_id)
    REFERENCES frotas.renave_dealer_people (empresa_id, id)
);

CREATE INDEX IF NOT EXISTS idx_renave_stock_empresa_state
  ON frotas.renave_stock_vehicles (empresa_id, stock_state, updated_at DESC);

-- 3. Central de Operacoes & Fila Idempotente RENAVE
CREATE TABLE IF NOT EXISTS frotas.renave_operations_queue (
  id                    TEXT        PRIMARY KEY,
  empresa_id            INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  stock_vehicle_id      TEXT        NOT NULL,
  idempotency_key       TEXT        NOT NULL,
  operation_type        VARCHAR(32) NOT NULL
                        CHECK (operation_type IN (
                          'CONSULTA_APTIDAO',
                          'ENTRADA_USADO',
                          'ENTRADA_PROPRIO',
                          'SAIDA_VENDA',
                          'CANCELAMENTO',
                          'CONFIRMACAO_CRV',
                          'MARCAR_ESTOQUE_VINCULADO'
                        )),
  legal_title           VARCHAR(40),
  provider_id           VARCHAR(32) NOT NULL DEFAULT 'SERPRO_HOMOLOG',
  status                VARCHAR(24) NOT NULL
                        CHECK (status IN ('PENDENTE', 'ENVIADA', 'CONFIRMADA', 'REJEITADA_COM_CRITICA', 'CANCELADA')),
  operation_value_cents BIGINT      NOT NULL DEFAULT 0,
  nfe_number            VARCHAR(32),
  nfe_key               CHAR(44),
  protocol_id           TEXT,
  http_status           INTEGER,
  error_message_user    TEXT,
  trace_log_id          TEXT,
  request_payload       JSONB       NOT NULL DEFAULT '{}'::jsonb,
  response_payload      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  operator_user_id      TEXT        NOT NULL,
  attempts              INTEGER     NOT NULL DEFAULT 1,
  occurred_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, idempotency_key),
  CONSTRAINT fk_renave_op_vehicle
    FOREIGN KEY (empresa_id, stock_vehicle_id)
    REFERENCES frotas.renave_stock_vehicles (empresa_id, id)
);

CREATE INDEX IF NOT EXISTS idx_renave_ops_empresa_occurred
  ON frotas.renave_operations_queue (empresa_id, occurred_at DESC);

-- 4. Tabela Configuravel de Taxas e Procedimentos por UF (Sem tarifa hardcoded de 2022)
CREATE TABLE IF NOT EXISTS frotas.renave_uf_fee_configs (
  empresa_id                INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  uf                        CHAR(2)     NOT NULL REFERENCES public.uf_capabilities(uf),
  serpro_op_fee_cents       INTEGER     CHECK (serpro_op_fee_cents IS NULL OR serpro_op_fee_cents >= 0),
  integrator_fee_cents      INTEGER     CHECK (integrator_fee_cents IS NULL OR integrator_fee_cents >= 0),
  detran_transfer_fee_cents INTEGER     CHECK (detran_transfer_fee_cents IS NULL OR detran_transfer_fee_cents >= 0),
  requires_local_inspection BOOLEAN     NOT NULL DEFAULT FALSE,
  local_notes               TEXT,
  source_reference          TEXT,
  verified_at               DATE,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, uf)
);

-- ENABLE + FORCE ROW LEVEL SECURITY + POLICIES EM TODAS AS 4 NOVAS TABELAS
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'renave_dealer_people',
    'renave_stock_vehicles',
    'renave_operations_queue',
    'renave_uf_fee_configs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE frotas.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE frotas.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS p_tenant_isolation ON frotas.%I', tbl);
    EXECUTE format(
      'CREATE POLICY p_tenant_isolation ON frotas.%I USING (empresa_id = frotas.app_empresa_id()) WITH CHECK (empresa_id = frotas.app_empresa_id())',
      tbl
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.%I TO frotas_app', tbl);
  END LOOP;
END $$;
