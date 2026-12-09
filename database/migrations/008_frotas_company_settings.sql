-- ============================================================================
-- SoftHam Frotas 360 — Migration 008 (Configuracoes da Empresa / Seletor Boot)
-- Schema unico `frotas` + RLS + FORCE + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.company_settings (
  empresa_id                 INTEGER     PRIMARY KEY REFERENCES frotas.empresa(id),
  business_profile           VARCHAR(24) NOT NULL DEFAULT 'FROTA'
                             CHECK (business_profile IN ('FROTA', 'GARAGEM_RENAVE', 'HIBRIDO')),
  brand_subtitle             TEXT        NOT NULL DEFAULT 'Gestão de Frotas & Compliance CONTRAN',
  dealer_cnae_principal      VARCHAR(16),
  dealer_uf                  CHAR(2)     REFERENCES public.uf_capabilities(uf),
  renave_integrator_provider VARCHAR(32) NOT NULL DEFAULT 'SERPRO_HOMOLOG'
                             CHECK (renave_integrator_provider IN ('SERPRO_HOMOLOG', 'DATASTOCK_TRILLIA', 'B3', 'OUTRA')),
  show_dealer_prep_costs     BOOLEAN     NOT NULL DEFAULT TRUE,
  updated_by_user_id         TEXT,
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE frotas.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.company_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.company_settings;
CREATE POLICY p_tenant_isolation ON frotas.company_settings
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.company_settings TO frotas_app;
