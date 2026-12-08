-- ============================================================================
-- SoftHam Frotas 360 — Migration 001 (Schema do Tenant — Fase 1 Core)
-- Executada DENTRO do schema isolado do tenant via SET LOCAL search_path
-- ============================================================================

CREATE TABLE IF NOT EXISTS legal_entities (
  id TEXT PRIMARY KEY,
  cnpj CHAR(14) NOT NULL UNIQUE,
  legal_name TEXT NOT NULL,
  uf CHAR(2) NOT NULL REFERENCES public.uf_capabilities(uf),
  primary_cnae TEXT NOT NULL,
  secondary_cnaes TEXT[] NOT NULL DEFAULT '{}',
  is_ite_bodybuilder BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS certificates_a1 (
  id TEXT PRIMARY KEY,
  legal_entity_id TEXT NOT NULL REFERENCES legal_entities(id),
  thumbprint_sha256 TEXT NOT NULL,
  subject_cnpj CHAR(14) NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_to TIMESTAMPTZ NOT NULL,
  encrypted_pfx_blob TEXT NOT NULL,
  dek_encrypted TEXT NOT NULL,
  iv_hex TEXT NOT NULL,
  auth_tag_hex TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  legal_entity_id TEXT NOT NULL REFERENCES legal_entities(id),
  plate VARCHAR(7) NOT NULL UNIQUE,
  renavam VARCHAR(11) NOT NULL UNIQUE,
  uf CHAR(2) NOT NULL REFERENCES public.uf_capabilities(uf),
  model_name TEXT,
  crlv_expires_at TIMESTAMPTZ,
  has_active_gravame BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MAINTENANCE', 'DEMOBILIZING', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drivers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cpf CHAR(11) NOT NULL UNIQUE,
  cnh_number TEXT NOT NULL,
  cnh_category VARCHAR(5) NOT NULL,
  cnh_expires_at TIMESTAMPTZ NOT NULL,
  phone_whatsapp TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ON_LEAVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_driver_assignments (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
  driver_id TEXT NOT NULL REFERENCES drivers(id),
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  source TEXT NOT NULL DEFAULT 'LOCAL' CHECK (source IN ('LOCAL', 'TYRESCONTROL', 'MEUDFE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignments_vehicle_period
  ON vehicle_driver_assignments (vehicle_id, started_at, ended_at);

-- Transactional Inbox SERPRO e-Frotas (SLA < 1s, sem Redis na Fase 1 — ADR-003 rev. 2)
CREATE TABLE IF NOT EXISTS efrotas_webhook_inbox (
  id BIGSERIAL PRIMARY KEY,
  external_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  signature_valid BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'PROCESSING', 'PROCESSED', 'DEAD_LETTER')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_efrotas_inbox_pending
  ON efrotas_webhook_inbox (next_retry_at)
  WHERE status = 'RECEIVED';

CREATE TABLE IF NOT EXISTS traffic_fines (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT REFERENCES vehicles(id),
  plate VARCHAR(7) NOT NULL,
  ait_number TEXT NOT NULL UNIQUE,
  issuing_agency TEXT NOT NULL,
  infraction_code TEXT,
  description TEXT NOT NULL,
  infraction_date TIMESTAMPTZ NOT NULL,
  sne_deadline TIMESTAMPTZ,
  driver_id_deadline TIMESTAMPTZ,
  original_amount_cents BIGINT NOT NULL CHECK (original_amount_cents >= 0),
  sne_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  driver_id_pending BOOLEAN NOT NULL DEFAULT TRUE,
  nominated_driver_id TEXT REFERENCES drivers(id),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    status IN ('OPEN', 'DRIVER_NOMINATED', 'DRIVER_CONTESTED', 'PAID_SNE', 'PAID_FULL', 'UNMATCHED_PLATE', 'CANCELLED')
  ),
  paid_amount_cents BIGINT,
  paid_at TIMESTAMPTZ,
  external_event_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS driver_nomination_terms (
  id TEXT PRIMARY KEY,
  fine_id TEXT NOT NULL REFERENCES traffic_fines(id),
  driver_id TEXT NOT NULL REFERENCES drivers(id),
  token_hash_sha256 TEXT NOT NULL UNIQUE,
  decision TEXT NOT NULL DEFAULT 'PENDING' CHECK (decision IN ('PENDING', 'ACCEPTED', 'CONTESTED')),
  contest_reason TEXT,
  cpf_last4_verified BOOLEAN NOT NULL DEFAULT FALSE,
  signed_at_ntp TIMESTAMPTZ,
  ip_address TEXT,
  user_agent TEXT,
  term_hash_sha256 TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_nomination_accepted_fine
  ON driver_nomination_terms (fine_id)
  WHERE decision = 'ACCEPTED';

-- Extrato forense de economia real medida (UNIQUE impede dupla contagem — R-08)
CREATE TABLE IF NOT EXISTS audited_savings (
  id TEXT PRIMARY KEY,
  fine_id TEXT NOT NULL REFERENCES traffic_fines(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('SNE_DEADLINE_RESCUED', 'NIC_AVOIDED_BY_NOMINATION')),
  avoided_cost_cents BIGINT NOT NULL CHECK (avoided_cost_cents >= 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (fine_id, event_type)
);

-- Trilha imutavel WORM (append-only, guarda de 5 anos — ADR-005)
CREATE TABLE IF NOT EXISTS audit_events (
  id BIGSERIAL PRIMARY KEY,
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
