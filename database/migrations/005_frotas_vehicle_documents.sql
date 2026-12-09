-- ============================================================================
-- SoftHam Frotas 360 — Migration 005 (Tabela frotas.vehicle_documents — CRLV-e & Docs)
-- Schema unico `frotas` + RLS + FORCE + FK composta + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.vehicle_documents (
  id              TEXT         PRIMARY KEY,
  empresa_id      INTEGER      NOT NULL REFERENCES frotas.empresa(id),
  vehicle_id      TEXT         NOT NULL,
  doc_type        VARCHAR(32)  NOT NULL
                  CHECK (doc_type IN ('CRLV_E', 'APOLICE_SEGURO', 'LAUDO_VISTORIA', 'OUTRO')),
  exercise_year   INTEGER,
  file_name       TEXT         NOT NULL,
  mime_type       VARCHAR(120) NOT NULL,
  file_size_bytes INTEGER      NOT NULL CHECK (file_size_bytes > 0),
  content_base64  TEXT         NOT NULL,
  expires_at      TIMESTAMPTZ,
  uploaded_by     TEXT         NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_vdoc_vehicle
    FOREIGN KEY (empresa_id, vehicle_id)
    REFERENCES frotas.vehicles (empresa_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_frotas_vdoc_empresa_vehicle
  ON frotas.vehicle_documents (empresa_id, vehicle_id, created_at DESC);

COMMENT ON TABLE frotas.vehicle_documents IS
  'Cofre de documentos veiculares (CRLV-e PDF, apolice de seguro, laudo de vistoria) isolado por tenant via RLS+FORCE.';

ALTER TABLE frotas.vehicle_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.vehicle_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.vehicle_documents;
CREATE POLICY p_tenant_isolation ON frotas.vehicle_documents
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.vehicle_documents TO frotas_app;
