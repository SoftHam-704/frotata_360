-- ============================================================================
-- SoftHam Frotas 360 — Migration 002 (Autenticacao Alvenar/SoftHam: CNPJ + Nome + Sobrenome + Senha)
-- Padrao E3 SoftHam:
--   - Schema unico `frotas` + RLS + FORCE
--   - E-mail NAO e UNIQUE (varios usuarios da mesma empresa podem compartilhar e-mail corporativo)
--   - Missao 131 (Alvenar): nome_normalizado + sobrenome_normalizado (sem acento/caixa) UNIQUE por empresa
--   - login_attempts append-only para frotas_app (SELECT, INSERT apenas)
-- ============================================================================

SET search_path = frotas, public;

CREATE TABLE IF NOT EXISTS frotas.usuarios (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  nome VARCHAR(120) NOT NULL,
  sobrenome VARCHAR(120) NOT NULL,
  nome_normalizado TEXT NOT NULL,
  sobrenome_normalizado TEXT NOT NULL,
  email VARCHAR(160),
  senha_hash TEXT NOT NULL,
  role VARCHAR(24) NOT NULL DEFAULT 'OPERATOR' CHECK (role IN ('ADMIN', 'FLEET_MANAGER', 'OPERATOR')),
  deve_trocar_senha BOOLEAN NOT NULL DEFAULT TRUE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ultimo_login_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, nome_normalizado, sobrenome_normalizado)
);

CREATE INDEX IF NOT EXISTS idx_frotas_usuarios_empresa
  ON frotas.usuarios (empresa_id);

CREATE TABLE IF NOT EXISTS frotas.refresh_tokens (
  id TEXT PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  usuario_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_refresh_token_usuario
    FOREIGN KEY (empresa_id, usuario_id)
    REFERENCES frotas.usuarios (empresa_id, id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS frotas.login_attempts (
  id BIGSERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES frotas.empresa(id),
  login_key TEXT NOT NULL,
  ip_address TEXT,
  success BOOLEAN NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_frotas_login_attempts_key
  ON frotas.login_attempts (empresa_id, login_key, attempted_at DESC);

-- ENABLE + FORCE ROW LEVEL SECURITY + POLICIES
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['usuarios', 'refresh_tokens', 'login_attempts']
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

-- GRANTS para frotas_app
GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.usuarios, frotas.refresh_tokens TO frotas_app;

-- login_attempts append-only para frotas_app (sem UPDATE nem DELETE)
REVOKE ALL ON frotas.login_attempts FROM frotas_app;
GRANT SELECT, INSERT ON frotas.login_attempts TO frotas_app;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA frotas TO frotas_app;
