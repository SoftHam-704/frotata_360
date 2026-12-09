-- ============================================================================
-- SoftHam Frotas 360 — Migration 003 (Tabela frotas.wpp_canal — Padrao RepOne 083)
-- Schema unico `frotas` + RLS + FORCE + grants para `frotas_app`
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.wpp_canal (
  id                SERIAL       PRIMARY KEY,
  empresa_id        INTEGER      NOT NULL REFERENCES frotas.empresa(id),
  provedor          VARCHAR(30)  NOT NULL DEFAULT 'evolution',
  instancia         VARCHAR(120) NOT NULL,
  numero_vinculado  VARCHAR(20),
  status            VARCHAR(20)  NOT NULL DEFAULT 'desconectado',
  webhook_secret    TEXT,
  api_url           TEXT,
  ativo             BOOLEAN      NOT NULL DEFAULT TRUE,
  ultima_conexao_at TIMESTAMPTZ,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT wpp_canal_empresa_instancia_uq UNIQUE (empresa_id, instancia),
  CONSTRAINT wpp_canal_status_chk CHECK (status IN ('desconectado', 'pareando', 'conectado', 'erro'))
);

COMMENT ON TABLE frotas.wpp_canal IS
  'Config operacional do canal WhatsApp do tenant (padrao RepOne 083_wpp_canal). Control-plane permanece em salesmasters_master.public.empresas.';

ALTER TABLE frotas.wpp_canal ENABLE ROW LEVEL SECURITY;
ALTER TABLE frotas.wpp_canal FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS p_tenant_isolation ON frotas.wpp_canal;
CREATE POLICY p_tenant_isolation ON frotas.wpp_canal
  USING (empresa_id = frotas.app_empresa_id())
  WITH CHECK (empresa_id = frotas.app_empresa_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.wpp_canal TO frotas_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA frotas TO frotas_app;
