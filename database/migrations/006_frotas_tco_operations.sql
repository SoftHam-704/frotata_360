-- ============================================================================
-- SoftHam Frotas 360 — Migration 006 (TCO: fuel_logs + maintenance_orders)
-- Schema unico `frotas` + RLS + FORCE + FKs compostas + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.fuel_logs (
  id               TEXT          PRIMARY KEY,
  empresa_id       INTEGER       NOT NULL REFERENCES frotas.empresa(id),
  vehicle_id       TEXT          NOT NULL,
  driver_id        TEXT,
  fueled_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  odometer_km      INTEGER       NOT NULL CHECK (odometer_km >= 0),
  fuel_type        VARCHAR(24)   NOT NULL
                   CHECK (fuel_type IN ('DIESEL_S10', 'DIESEL_S500', 'GASOLINA', 'ETANOL', 'GNV', 'ELETRICO', 'ARLA32')),
  liters           NUMERIC(10,3) NOT NULL CHECK (liters > 0),
  total_cost_cents BIGINT        NOT NULL CHECK (total_cost_cents >= 0),
  station_name     TEXT,
  notes            TEXT,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_fuel_vehicle
    FOREIGN KEY (empresa_id, vehicle_id)
    REFERENCES frotas.vehicles (empresa_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_fuel_driver
    FOREIGN KEY (empresa_id, driver_id)
    REFERENCES frotas.drivers (empresa_id, id)
    ON DELETE SET NULL (driver_id)
);

CREATE INDEX IF NOT EXISTS idx_frotas_fuel_empresa_vehicle
  ON frotas.fuel_logs (empresa_id, vehicle_id, fueled_at DESC);

CREATE TABLE IF NOT EXISTS frotas.maintenance_orders (
  id            TEXT        PRIMARY KEY,
  empresa_id    INTEGER     NOT NULL REFERENCES frotas.empresa(id),
  vehicle_id    TEXT        NOT NULL,
  order_type    VARCHAR(24) NOT NULL
                CHECK (order_type IN ('PREVENTIVA', 'CORRETIVA', 'PNEUS', 'SINISTRO', 'DOCUMENTACAO')),
  status        VARCHAR(24) NOT NULL DEFAULT 'OPEN'
                CHECK (status IN ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  description   TEXT        NOT NULL,
  provider_name TEXT,
  odometer_km   INTEGER     NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  next_due_km   INTEGER,
  next_due_date TIMESTAMPTZ,
  cost_cents    BIGINT      NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  opened_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_maint_vehicle
    FOREIGN KEY (empresa_id, vehicle_id)
    REFERENCES frotas.vehicles (empresa_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_frotas_maint_empresa_vehicle
  ON frotas.maintenance_orders (empresa_id, vehicle_id, opened_at DESC);

ALTER TABLE frotas.fuel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.fuel_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.fuel_logs;
CREATE POLICY p_tenant_isolation ON frotas.fuel_logs
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

ALTER TABLE frotas.maintenance_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.maintenance_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.maintenance_orders;
CREATE POLICY p_tenant_isolation ON frotas.maintenance_orders
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.fuel_logs TO frotas_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.maintenance_orders TO frotas_app;
