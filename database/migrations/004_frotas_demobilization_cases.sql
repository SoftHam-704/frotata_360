-- ============================================================================
-- SoftHam Frotas 360 — Migration 004 (Tabela frotas.demobilization_cases)
-- Schema unico `frotas` + RLS + FORCE + FK composta + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.demobilization_cases (
  id                              TEXT        PRIMARY KEY,
  empresa_id                      INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  vehicle_id                      TEXT        NOT NULL,
  plate                           VARCHAR(10) NOT NULL,
  vehicle_uf                      CHAR(2)     NOT NULL,
  seller_cnpj                     VARCHAR(14) NOT NULL,
  seller_primary_cnae             VARCHAR(12) NOT NULL,
  buyer_name                      TEXT,
  buyer_document                  VARCHAR(18),
  sale_value_cents                BIGINT      NOT NULL DEFAULT 0 CHECK (sale_value_cents >= 0),
  recommended_track               VARCHAR(32) NOT NULL CHECK (recommended_track IN ('RENAVE_PARTNER', 'ATPV_E_DIGITAL')),
  routing_reason                  TEXT        NOT NULL,
  dispenses_physical_inspection   BOOLEAN     NOT NULL DEFAULT FALSE,
  sale_notification_deadline_days INTEGER     NOT NULL DEFAULT 30,
  status                          VARCHAR(32) NOT NULL DEFAULT 'READY_FOR_DISPATCH'
                                  CHECK (status IN ('READY_FOR_DISPATCH', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  created_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_demob_vehicle
    FOREIGN KEY (empresa_id, vehicle_id)
    REFERENCES frotas.vehicles (empresa_id, id)
);

CREATE INDEX IF NOT EXISTS idx_frotas_demob_empresa_created
  ON frotas.demobilization_cases (empresa_id, created_at DESC);

COMMENT ON TABLE frotas.demobilization_cases IS
  'Processos de desmobilizacao de frota com roteamento automatico RENAVE Usados vs ATPV-e Digital (27 UFs, Res. CONTRAN 1.026/2026 e Circular SENATRAN 2/2026).';

ALTER TABLE frotas.demobilization_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.demobilization_cases FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.demobilization_cases;
CREATE POLICY p_tenant_isolation ON frotas.demobilization_cases
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.demobilization_cases TO frotas_app;
