-- ============================================================================
-- SoftHam Frotas 360 — Migration 001 (Schema Unico `frotas` + RLS + FORCE)
-- Padrao E3 SoftHam (QuickCash v2 / RepGo — ADR-006 rev. 3)
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
--
-- MODELO DE SEGURANCA (4 TRANCAS):
--   1. Schema unico `frotas` com `empresa_id INTEGER NOT NULL` (= salesmasters_master.public.empresas.id)
--   2. ENABLE + FORCE ROW LEVEL SECURITY em 100% das 11 tabelas
--   3. FKs compostas (empresa_id, col) REFERENCES pai(empresa_id, id) anti-cross-tenant
--   4. Dois papeis:
--        - webadmin   : dono/migrations/provision (NUNCA serve HTTP — guarda de boot)
--        - frotas_app : papel da aplicacao (NOSUPERUSER NOBYPASSRLS; audit_events append-only)
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS frotas;
SET search_path = frotas, public;

-- Papel da aplicacao (nasce NOLOGIN; LOGIN e senha sao geridos fora do Git)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frotas_app') THEN
    CREATE ROLE frotas_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

-- Helper fail-closed: sem set_config('app.empresa_id', ..., true) retorna NULL -> 0 linhas
CREATE OR REPLACE FUNCTION frotas.app_empresa_id() RETURNS integer
LANGUAGE sql STABLE
AS $$
  SELECT nullif(current_setting('app.empresa_id', true), '')::integer
$$;

COMMENT ON FUNCTION frotas.app_empresa_id() IS
  'Tenant da transacao (SET LOCAL app.empresa_id = salesmasters_master.public.empresas.id). NULL = acesso zero (fail-closed).';

-- ============================================================================
-- 1. Espelho minimo de salesmasters_master.public.empresas (ancora das FKs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.empresa (
  id INTEGER PRIMARY KEY,
  cnpj CHAR(14) NOT NULL UNIQUE,
  razao_social TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. CNPJs da conta / grupo economico (matriz, filiais, seminovos)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.legal_entities (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  cnpj CHAR(14) NOT NULL,
  legal_name TEXT NOT NULL,
  uf CHAR(2) NOT NULL REFERENCES public.uf_capabilities(uf),
  primary_cnae TEXT NOT NULL,
  secondary_cnaes TEXT[] NOT NULL DEFAULT '{}',
  is_ite_bodybuilder BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, cnpj)
);

-- ============================================================================
-- 3. Cofre de Certificados Digitais e-CNPJ A1 (AES-256-GCM Envelope)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.certificates_a1 (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  legal_entity_id TEXT NOT NULL,
  thumbprint_sha256 TEXT NOT NULL,
  subject_cnpj CHAR(14) NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_to TIMESTAMPTZ NOT NULL,
  encrypted_pfx_blob TEXT NOT NULL,
  dek_encrypted TEXT NOT NULL,
  iv_hex TEXT NOT NULL,
  auth_tag_hex TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_cert_legal_entity
    FOREIGN KEY (empresa_id, legal_entity_id)
    REFERENCES frotas.legal_entities (empresa_id, id)
);

-- ============================================================================
-- 4. Veiculos da frota
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.vehicles (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  legal_entity_id TEXT NOT NULL,
  plate VARCHAR(7) NOT NULL,
  renavam VARCHAR(11) NOT NULL,
  uf CHAR(2) NOT NULL REFERENCES public.uf_capabilities(uf),
  model_name TEXT,
  crlv_expires_at TIMESTAMPTZ,
  has_active_gravame BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'DEMOBILIZING', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, plate),
  UNIQUE (empresa_id, renavam),
  CONSTRAINT fk_vehicle_legal_entity
    FOREIGN KEY (empresa_id, legal_entity_id)
    REFERENCES frotas.legal_entities (empresa_id, id)
);

-- ============================================================================
-- 5. Motoristas
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.drivers (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  name TEXT NOT NULL,
  cpf CHAR(11) NOT NULL,
  cnh_number TEXT NOT NULL,
  cnh_category VARCHAR(5) NOT NULL,
  cnh_expires_at TIMESTAMPTZ NOT NULL,
  phone_whatsapp TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ON_LEAVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, cpf)
);

-- ============================================================================
-- 6. Escala / Vinculo de Conducao (base da auto-sugestao de condutor)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.vehicle_driver_assignments (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  vehicle_id TEXT NOT NULL,
  driver_id TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  source TEXT NOT NULL DEFAULT 'LOCAL' CHECK (source IN ('LOCAL', 'TYRESCONTROL', 'MEUDFE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_assignment_vehicle
    FOREIGN KEY (empresa_id, vehicle_id)
    REFERENCES frotas.vehicles (empresa_id, id),
  CONSTRAINT fk_assignment_driver
    FOREIGN KEY (empresa_id, driver_id)
    REFERENCES frotas.drivers (empresa_id, id)
);

CREATE INDEX IF NOT EXISTS idx_frotas_assignments_vehicle_period
  ON frotas.vehicle_driver_assignments (empresa_id, vehicle_id, started_at, ended_at);

-- ============================================================================
-- 7. Transactional Inbox SERPRO e-Frotas (SLA < 1s, sem Redis — ADR-003 rev. 2)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.efrotas_webhook_inbox (
  id BIGSERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  external_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  signature_valid BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'PROCESSING', 'PROCESSED', 'DEAD_LETTER')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  UNIQUE (empresa_id, external_event_id)
);

CREATE INDEX IF NOT EXISTS idx_frotas_inbox_pending
  ON frotas.efrotas_webhook_inbox (empresa_id, next_retry_at)
  WHERE status = 'RECEIVED';

-- ============================================================================
-- 8. Multas / AITs
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.traffic_fines (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  vehicle_id TEXT,
  plate VARCHAR(7) NOT NULL,
  ait_number TEXT NOT NULL,
  issuing_agency TEXT NOT NULL,
  infraction_code TEXT,
  description TEXT NOT NULL,
  infraction_date TIMESTAMPTZ NOT NULL,
  sne_deadline TIMESTAMPTZ,
  driver_id_deadline TIMESTAMPTZ,
  original_amount_cents BIGINT NOT NULL CHECK (original_amount_cents >= 0),
  sne_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  driver_id_pending BOOLEAN NOT NULL DEFAULT TRUE,
  nominated_driver_id TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    status IN ('OPEN', 'DRIVER_NOMINATED', 'DRIVER_CONTESTED', 'PAID_SNE', 'PAID_FULL', 'UNMATCHED_PLATE', 'CANCELLED')
  ),
  paid_amount_cents BIGINT,
  paid_at TIMESTAMPTZ,
  external_event_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, ait_number),
  CONSTRAINT fk_fine_vehicle
    FOREIGN KEY (empresa_id, vehicle_id)
    REFERENCES frotas.vehicles (empresa_id, id)
    ON DELETE SET NULL (vehicle_id),
  CONSTRAINT fk_fine_nominated_driver
    FOREIGN KEY (empresa_id, nominated_driver_id)
    REFERENCES frotas.drivers (empresa_id, id)
    ON DELETE SET NULL (nominated_driver_id)
);

-- ============================================================================
-- 9. Termos Digitais Zero-App de Indicacao de Condutor (NIC)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.driver_nomination_terms (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  fine_id TEXT NOT NULL,
  driver_id TEXT NOT NULL,
  token_hash_sha256 TEXT NOT NULL UNIQUE,
  decision TEXT NOT NULL DEFAULT 'PENDING' CHECK (decision IN ('PENDING', 'ACCEPTED', 'CONTESTED')),
  contest_reason TEXT,
  cpf_last4_verified BOOLEAN NOT NULL DEFAULT FALSE,
  signed_at_ntp TIMESTAMPTZ,
  ip_address TEXT,
  user_agent TEXT,
  term_hash_sha256 TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_term_fine
    FOREIGN KEY (empresa_id, fine_id)
    REFERENCES frotas.traffic_fines (empresa_id, id),
  CONSTRAINT fk_term_driver
    FOREIGN KEY (empresa_id, driver_id)
    REFERENCES frotas.drivers (empresa_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_frotas_nomination_accepted_fine
  ON frotas.driver_nomination_terms (empresa_id, fine_id)
  WHERE decision = 'ACCEPTED';

-- ============================================================================
-- 10. Extrato Forense de Economia Real Auditada (UNIQUE impede dupla contagem)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.audited_savings (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  fine_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('SNE_DEADLINE_RESCUED', 'NIC_AVOIDED_BY_NOMINATION')),
  avoided_cost_cents BIGINT NOT NULL CHECK (avoided_cost_cents >= 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, fine_id, event_type),
  CONSTRAINT fk_savings_fine
    FOREIGN KEY (empresa_id, fine_id)
    REFERENCES frotas.traffic_fines (empresa_id, id)
);

-- ============================================================================
-- 11. Trilha Imutavel WORM (append-only para frotas_app — sem UPDATE/DELETE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS frotas.audit_events (
  id BIGSERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  occurred_at_ntp TIMESTAMPTZ NOT NULL,
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_frotas_audit_empresa_id
  ON frotas.audit_events (empresa_id, id DESC);

-- ============================================================================
-- ENABLE + FORCE ROW LEVEL SECURITY + POLICIES EM 100% DAS 11 TABELAS
-- ============================================================================
ALTER TABLE frotas.empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.empresa FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.empresa;
CREATE POLICY p_tenant_isolation ON frotas.empresa
  USING (id = frotas.app_empresa_id())
  WITH CHECK (id = frotas.app_empresa_id());

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'legal_entities',
    'certificates_a1',
    'vehicles',
    'drivers',
    'vehicle_driver_assignments',
    'efrotas_webhook_inbox',
    'traffic_fines',
    'driver_nomination_terms',
    'audited_savings',
    'audit_events'
  ]
  LOOP
    EXECUTE format('ALTER TABLE frotas.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE frotas.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS p_tenant_isolation ON frotas.%I', tbl);
    EXECUTE format(
      'CREATE POLICY p_tenant_isolation ON frotas.%I USING (empresa_id = frotas.app_empresa_id()) WITH CHECK (empresa_id = frotas.app_empresa_id())',
      tbl
    );
  END LOOP;
END $$;

-- ============================================================================
-- GRANTS EXPLICITOS PARA frotas_app (menor privilegio)
-- ============================================================================
GRANT USAGE ON SCHEMA frotas, public TO frotas_app;
GRANT EXECUTE ON FUNCTION frotas.app_empresa_id() TO frotas_app;
GRANT SELECT ON public.uf_capabilities TO frotas_app;
GRANT SELECT ON frotas.empresa TO frotas_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  frotas.legal_entities,
  frotas.certificates_a1,
  frotas.vehicles,
  frotas.drivers,
  frotas.vehicle_driver_assignments,
  frotas.efrotas_webhook_inbox,
  frotas.traffic_fines,
  frotas.driver_nomination_terms,
  frotas.audited_savings
TO frotas_app;

-- WORM real no motor do PostgreSQL: frotas_app NUNCA altera nem apaga audit_events
REVOKE ALL ON frotas.audit_events FROM frotas_app;
GRANT SELECT, INSERT ON frotas.audit_events TO frotas_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA frotas TO frotas_app;
