-- ============================================================================
-- SoftHam Frotas 360 — Migration 007 (Motor de Alertas Automaticos + Anti-Spam)
-- Schema unico `frotas` + RLS + FORCE + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.alert_rules_config (
  empresa_id              INTEGER     PRIMARY KEY REFERENCES frotas.empresa(id),
  enabled                 BOOLEAN     NOT NULL DEFAULT TRUE,
  manager_whatsapp        VARCHAR(20),
  notify_drivers_whatsapp BOOLEAN     NOT NULL DEFAULT TRUE,
  alert_days_tiers        INTEGER[]   NOT NULL DEFAULT ARRAY[60, 30, 15, 7, 1],
  nic_urgent_hours        INTEGER     NOT NULL DEFAULT 72 CHECK (nic_urgent_hours > 0),
  check_interval_minutes  INTEGER     NOT NULL DEFAULT 60 CHECK (check_interval_minutes >= 5),
  last_sweep_at           TIMESTAMPTZ,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS frotas.alert_dispatches (
  id              TEXT        PRIMARY KEY,
  empresa_id      INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  dedup_key       TEXT        NOT NULL,
  category        VARCHAR(24) NOT NULL
                  CHECK (category IN ('CNH', 'CRLV_E', 'ECNPJ_A1', 'NIC_72H', 'SNE_7D', 'MAINT_DUE')),
  severity        VARCHAR(16) NOT NULL
                  CHECK (severity IN ('CRITICAL', 'WARNING', 'INFO')),
  entity_id       TEXT        NOT NULL,
  recipient_role  VARCHAR(16) NOT NULL
                  CHECK (recipient_role IN ('MANAGER', 'DRIVER')),
  recipient_phone VARCHAR(20),
  channel         VARCHAR(24) NOT NULL
                  CHECK (channel IN ('WHATSAPP_EVOLUTION', 'IN_APP_QUEUE')),
  status          VARCHAR(24) NOT NULL
                  CHECK (status IN ('SENT', 'QUEUED', 'FAILED', 'ACKNOWLEDGED')),
  message_text    TEXT        NOT NULL,
  error_detail    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, dedup_key)
);

CREATE INDEX IF NOT EXISTS idx_frotas_alerts_empresa_created
  ON frotas.alert_dispatches (empresa_id, created_at DESC);

ALTER TABLE frotas.alert_rules_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.alert_rules_config FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.alert_rules_config;
CREATE POLICY p_tenant_isolation ON frotas.alert_rules_config
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

ALTER TABLE frotas.alert_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.alert_dispatches FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.alert_dispatches;
CREATE POLICY p_tenant_isolation ON frotas.alert_dispatches
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.alert_rules_config TO frotas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.alert_dispatches TO frotas_app;
