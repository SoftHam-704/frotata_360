-- ============================================================================
-- SoftHam Frotas 360 — Schema Inicial PostgreSQL 16
-- Isolamento Multi-Tenant via Row-Level Security (RLS)
-- Conformidade: Res. CONTRAN 1.026/2026, 1.027/2026, 1.032/2026 e Circ. 2/2026
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helper seguro para leitura do tenant corrente na transacao
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant_id', true), '')::UUID;
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================================
-- 1. TABELA GLOBAL DE CAPACIDADE DAS 27 UFs (RENAVE x ATPV-e)
-- ============================================================================
CREATE TABLE IF NOT EXISTS uf_capabilities (
  uf CHAR(2) PRIMARY KEY,
  state_name VARCHAR(60) NOT NULL,
  renave_used_status VARCHAR(20) NOT NULL CHECK (renave_used_status IN ('ACTIVE', 'HOMOLOGATION', 'NOT_ADHERED')),
  renave_new_status VARCHAR(20) NOT NULL CHECK (renave_new_status IN ('ACTIVE', 'HOMOLOGATION', 'NOT_ADHERED')),
  atpv_digital_supported BOOLEAN NOT NULL DEFAULT TRUE,
  dispenses_entry_inspection_1032 BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source_reference VARCHAR(160) NOT NULL
);

-- ============================================================================
-- 2. IDENTIDADE, TENANTS, CNPJs E COFRE DE CERTIFICADOS A1
-- ============================================================================
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_name VARCHAR(150) NOT NULL,
  plan_tier VARCHAR(30) NOT NULL DEFAULT 'STARTER' CHECK (plan_tier IN ('STARTER', 'GROWTH', 'ENTERPRISE')),
  demobilization_addon_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  renave_provider_preference VARCHAR(30) NOT NULL DEFAULT 'partner-a',
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS legal_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  cnpj CHAR(14) NOT NULL,
  corporate_name VARCHAR(180) NOT NULL,
  primary_cnae VARCHAR(10) NOT NULL,
  uf CHAR(2) NOT NULL REFERENCES uf_capabilities(uf),
  is_vehicle_dealer_cnae BOOLEAN NOT NULL DEFAULT FALSE,
  efrotas_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  credencia_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, cnpj)
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  email VARCHAR(160) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  role VARCHAR(30) NOT NULL CHECK (role IN ('ADMIN', 'FLEET_MANAGER', 'FINANCE', 'YARD_INSPECTOR', 'DRIVER', 'AUDITOR')),
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, email)
);

-- Cofre de certificados A1 com Envelope Encryption (KMS/HSM)
CREATE TABLE IF NOT EXISTS certificates_a1 (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  legal_entity_id UUID NOT NULL REFERENCES legal_entities(id) ON DELETE RESTRICT,
  thumbprint_sha256 CHAR(64) NOT NULL,
  subject_cnpj CHAR(14) NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_to TIMESTAMPTZ NOT NULL,
  encrypted_pfx_blob BYTEA NOT NULL,
  encrypted_passphrase BYTEA NOT NULL,
  encrypted_dek BYTEA NOT NULL,
  kms_key_id VARCHAR(255) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'EXPIRED_BLOCKED', 'REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, thumbprint_sha256)
);

-- ============================================================================
-- 3. FROTA PROPRIA, MOTORISTAS E HISTORICO DE ALOCACAO
-- ============================================================================
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  legal_entity_id UUID NOT NULL REFERENCES legal_entities(id) ON DELETE RESTRICT,
  plate VARCHAR(7) NOT NULL,
  renavam VARCHAR(11) NOT NULL,
  vin_chassi VARCHAR(17) NOT NULL,
  brand VARCHAR(60) NOT NULL,
  model VARCHAR(90) NOT NULL,
  manufacture_year SMALLINT NOT NULL,
  model_year SMALLINT NOT NULL,
  uf CHAR(2) NOT NULL REFERENCES uf_capabilities(uf),
  current_odometer_km INTEGER NOT NULL DEFAULT 0,
  lifecycle_status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE_FLEET'
    CHECK (lifecycle_status IN ('ACTIVE_FLEET', 'MAINTENANCE', 'DEMOBILIZATION_QUEUE', 'SOLD', 'TOTAL_LOSS')),
  health_score SMALLINT NOT NULL DEFAULT 100 CHECK (health_score BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, plate),
  UNIQUE (tenant_id, renavam)
);

CREATE TABLE IF NOT EXISTS drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  cpf CHAR(11) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  cnh_number VARCHAR(20) NOT NULL,
  cnh_category VARCHAR(5) NOT NULL,
  cnh_expires_at DATE NOT NULL,
  phone_e164 VARCHAR(20),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, cpf)
);

CREATE TABLE IF NOT EXISTS vehicle_driver_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. INGESTAO WEBHOOK e-FROTAS (<1s), CRLV-e E RESTRICOES
-- ============================================================================
CREATE TABLE IF NOT EXISTS efrotas_webhook_inbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  provider_event_id VARCHAR(120) NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  payload_json JSONB NOT NULL,
  received_at_ntp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processing_status VARCHAR(20) NOT NULL DEFAULT 'RECEIVED'
    CHECK (processing_status IN ('RECEIVED', 'QUEUED', 'PROCESSED', 'FAILED_DLQ')),
  processed_at TIMESTAMPTZ,
  error_message TEXT,
  UNIQUE (tenant_id, provider_event_id)
);

CREATE TABLE IF NOT EXISTS vehicle_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  doc_type VARCHAR(30) NOT NULL CHECK (doc_type IN ('CRLV_E', 'ATPV_E', 'IPVA', 'INSURANCE', 'LAUDO_VISTORIA')),
  exercise_year SMALLINT,
  expires_at DATE,
  s3_object_key VARCHAR(255) NOT NULL,
  qr_validation_hash VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_restrictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  restriction_type VARCHAR(40) NOT NULL
    CHECK (restriction_type IN ('GRAVAME_FINANCIAMENTO', 'RENAJUD', 'RECALL_PENDENTE', 'ROUBO_FURTO', 'BLOQUEIO_DETRAN')),
  severity VARCHAR(15) NOT NULL CHECK (severity IN ('BLOCKER', 'WARNING')),
  description TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- ============================================================================
-- 5. MULTAS RENAINF, SNE 40% E INDICACAO DE CONDUTOR (NIC)
-- ============================================================================
CREATE TABLE IF NOT EXISTS fines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
  ait_number VARCHAR(40) NOT NULL,
  infraction_code VARCHAR(10) NOT NULL,
  infraction_description VARCHAR(240) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  due_date DATE NOT NULL,
  driver_id_deadline DATE,
  original_amount_cents INTEGER NOT NULL CHECK (original_amount_cents >= 0),
  sne_discount_40_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  sne_discounted_amount_cents INTEGER,
  nic_risk_amount_cents INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'DRIVER_PENDING_ACK', 'DRIVER_INDICATED', 'SCHEDULED_PAYMENT', 'PAID', 'CONTESTED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, ait_number)
);

CREATE TABLE IF NOT EXISTS fine_nic_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  fine_id UUID NOT NULL REFERENCES fines(id) ON DELETE RESTRICT,
  driver_id UUID NOT NULL REFERENCES drivers(id) ON DELETE RESTRICT,
  driver_decision VARCHAR(25) NOT NULL DEFAULT 'PENDING'
    CHECK (driver_decision IN ('PENDING', 'ACCEPTED', 'CONTESTED')),
  signed_term_s3_key VARCHAR(255),
  signed_at TIMESTAMPTZ,
  submitted_to_authority_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. OPERACAO PROPRIA E TCO (CHECKLISTS, MANUTENCAO E ABASTECIMENTO)
-- ============================================================================
CREATE TABLE IF NOT EXISTS vehicle_checklists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  inspector_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  checklist_kind VARCHAR(30) NOT NULL CHECK (checklist_kind IN ('DAILY_TRIP', 'HANDOVER', 'PRE_DEMOBILIZATION', 'DAMAGE_REPORT')),
  odometer_km INTEGER NOT NULL,
  latitude NUMERIC(10, 7),
  longitude NUMERIC(10, 7),
  items_json JSONB NOT NULL,
  photos_s3_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS maintenance_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  order_type VARCHAR(20) NOT NULL CHECK (order_type IN ('PREVENTIVE', 'CORRECTIVE', 'BODYSHOP', 'TIRES')),
  supplier_name VARCHAR(150) NOT NULL,
  odometer_km INTEGER NOT NULL,
  total_cost_cents INTEGER NOT NULL CHECK (total_cost_cents >= 0),
  downtime_hours INTEGER NOT NULL DEFAULT 0,
  performed_at DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fuel_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES drivers(id) ON DELETE SET NULL,
  odometer_km INTEGER NOT NULL,
  liters NUMERIC(10, 3) NOT NULL CHECK (liters > 0),
  total_cost_cents INTEGER NOT NULL CHECK (total_cost_cents >= 0),
  fuel_type VARCHAR(20) NOT NULL,
  fueled_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 7. DESMOBILIZACAO (RENAVE PARCEIRO OU ATPV-e) E EMISSAO FISCAL STANDALONE
-- ============================================================================
CREATE TABLE IF NOT EXISTS fiscal_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  legal_entity_id UUID NOT NULL REFERENCES legal_entities(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  operation_kind VARCHAR(30) NOT NULL CHECK (operation_kind IN ('FIXED_ASSET_SALE', 'STOCK_ENTRY_PURCHASE', 'STOCK_EXIT_SALE')),
  cfop CHAR(4) NOT NULL,
  nfe_access_key CHAR(44),
  sefaz_status VARCHAR(25) NOT NULL DEFAULT 'DRAFT' CHECK (sefaz_status IN ('DRAFT', 'PROCESSING', 'AUTHORIZED', 'REJECTED', 'CANCELLED')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  xml_s3_key VARCHAR(255),
  danfe_s3_key VARCHAR(255),
  authorized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS demobilization_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  seller_legal_entity_id UUID NOT NULL REFERENCES legal_entities(id) ON DELETE RESTRICT,
  buyer_document VARCHAR(14) NOT NULL,
  buyer_name VARCHAR(160) NOT NULL,
  routing_track VARCHAR(25) NOT NULL CHECK (routing_track IN ('RENAVE_PARTNER', 'ATPV_E_DIGITAL')),
  renave_provider VARCHAR(30),
  external_protocol VARCHAR(120),
  fiscal_invoice_id UUID REFERENCES fiscal_invoices(id) ON DELETE RESTRICT,
  sale_price_cents BIGINT NOT NULL CHECK (sale_price_cents > 0),
  status VARCHAR(35) NOT NULL DEFAULT 'PRECHECK'
    CHECK (status IN ('PRECHECK', 'BLOCKED_RESTRICTION', 'AWAITING_NFE', 'AWAITING_SIGNATURE', 'IN_RENAVE_STOCK', 'COMPLETED', 'CANCELLED')),
  last_error_user_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. PAGAMENTOS EM LOTE (SNE / IPVA / LICENCIAMENTO)
-- ============================================================================
CREATE TABLE IF NOT EXISTS payment_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  batch_kind VARCHAR(25) NOT NULL CHECK (batch_kind IN ('SNE_FINES', 'IPVA_LICENSING', 'SERPRO_PASS_THROUGH')),
  total_amount_cents BIGINT NOT NULL CHECK (total_amount_cents > 0),
  items_count INTEGER NOT NULL CHECK (items_count > 0),
  provider_reference VARCHAR(120),
  status VARCHAR(25) NOT NULL DEFAULT 'PENDING_APPROVAL'
    CHECK (status IN ('PENDING_APPROVAL', 'PROCESSING', 'SETTLED', 'PARTIAL_FAILURE', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settled_at TIMESTAMPTZ
);

-- ============================================================================
-- 9. TRILHA DE AUDITORIA IMUTAVEL DE 5 ANOS (PARTICIONADA + HASH CHAIN SHA-256)
-- ============================================================================
CREATE TABLE IF NOT EXISTS audit_events (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  actor_user_id UUID,
  module_name VARCHAR(50) NOT NULL,
  action_name VARCHAR(80) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id UUID,
  ntp_timestamp_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ntp_drift_ms INTEGER NOT NULL DEFAULT 0,
  ip_address INET,
  payload_digest_sha256 CHAR(64) NOT NULL,
  prev_hash CHAR(64) NOT NULL,
  event_hash CHAR(64) NOT NULL,
  PRIMARY KEY (id, ntp_timestamp_utc)
) PARTITION BY RANGE (ntp_timestamp_utc);

CREATE TABLE IF NOT EXISTS audit_events_2026 PARTITION OF audit_events
  FOR VALUES FROM ('2026-01-01 00:00:00+00') TO ('2027-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS audit_events_2027 PARTITION OF audit_events
  FOR VALUES FROM ('2027-01-01 00:00:00+00') TO ('2028-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS audit_events_2028 PARTITION OF audit_events
  FOR VALUES FROM ('2028-01-01 00:00:00+00') TO ('2029-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS audit_events_2029 PARTITION OF audit_events
  FOR VALUES FROM ('2029-01-01 00:00:00+00') TO ('2030-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS audit_events_2030 PARTITION OF audit_events
  FOR VALUES FROM ('2030-01-01 00:00:00+00') TO ('2031-01-01 00:00:00+00');
CREATE TABLE IF NOT EXISTS audit_events_2031 PARTITION OF audit_events
  FOR VALUES FROM ('2031-01-01 00:00:00+00') TO ('2032-01-01 00:00:00+00');

-- ============================================================================
-- 10. INDICES DE PERFORMANCE E HABILITACAO DE ROW-LEVEL SECURITY (RLS)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_vehicles_tenant_status ON vehicles (tenant_id, lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_fines_tenant_due ON fines (tenant_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_inbox_tenant_status ON efrotas_webhook_inbox (tenant_id, processing_status);
CREATE INDEX IF NOT EXISTS idx_demob_tenant_status ON demobilization_cases (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_time ON audit_events (tenant_id, ntp_timestamp_utc DESC);

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'legal_entities', 'users', 'certificates_a1', 'vehicles', 'drivers',
    'vehicle_driver_assignments', 'efrotas_webhook_inbox', 'vehicle_documents',
    'vehicle_restrictions', 'fines', 'fine_nic_workflows', 'vehicle_checklists',
    'maintenance_orders', 'fuel_records', 'fiscal_invoices',
    'demobilization_cases', 'payment_batches', 'audit_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());',
      tbl
    );
  END LOOP;
END $$;
