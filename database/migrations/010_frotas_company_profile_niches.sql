-- ============================================================================
-- SoftHam Frotas 360 — Migration 010 (Cadastro da Empresa + Nichos de Mercado)
-- War Game v3 — Fase N2 (Decisoes D-13, D-14, D-20, D-23)
-- 100% ADITIVA E IDEMPOTENTE: nenhuma tabela ou coluna existente e removida
-- ou renomeada. Backfill executado ANTES das constraints.
-- Banco alvo: renave (PostgreSQL 16.11 — SaveInCloud, schema unico `frotas`)
-- ============================================================================

SET search_path = frotas, public;

-- ============================================================================
-- PARTE A — Estender frotas.legal_entities (D-13 / D-20)
-- ============================================================================
ALTER TABLE frotas.legal_entities
  ADD COLUMN IF NOT EXISTS trade_name TEXT,
  ADD COLUMN IF NOT EXISTS state_registration TEXT,
  ADD COLUMN IF NOT EXISTS state_registration_exempt BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS municipal_registration TEXT,
  ADD COLUMN IF NOT EXISTS tax_regime VARCHAR(32),
  ADD COLUMN IF NOT EXISTS represented_brands TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS cep VARCHAR(9),
  ADD COLUMN IF NOT EXISTS address_street TEXT,
  ADD COLUMN IF NOT EXISTS address_number VARCHAR(20),
  ADD COLUMN IF NOT EXISTS address_complement TEXT,
  ADD COLUMN IF NOT EXISTS address_district TEXT,
  ADD COLUMN IF NOT EXISTS address_city TEXT,
  ADD COLUMN IF NOT EXISTS address_ibge_code VARCHAR(7),
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp TEXT,
  ADD COLUMN IF NOT EXISTS email_general TEXT,
  ADD COLUMN IF NOT EXISTS email_fiscal TEXT,
  ADD COLUMN IF NOT EXISTS legal_rep_name TEXT,
  ADD COLUMN IF NOT EXISTS legal_rep_cpf CHAR(11),
  ADD COLUMN IF NOT EXISTS legal_rep_role TEXT,
  ADD COLUMN IF NOT EXISTS legal_rep_email TEXT,
  ADD COLUMN IF NOT EXISTS legal_rep_phone TEXT,
  ADD COLUMN IF NOT EXISTS credencia_status VARCHAR(32) NOT NULL DEFAULT 'NAO_INICIADO',
  ADD COLUMN IF NOT EXISTS nfe_issuer_provider VARCHAR(32) NOT NULL DEFAULT 'NAO_CONFIGURADO',
  ADD COLUMN IF NOT EXISTS uf_pending BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT FALSE;

-- ============================================================================
-- PARTE B — Estender frotas.company_settings com nichos de mercado (D-14)
-- ============================================================================
ALTER TABLE frotas.company_settings
  ADD COLUMN IF NOT EXISTS active_niches TEXT[] NOT NULL DEFAULT ARRAY['FROTA']::TEXT[],
  ADD COLUMN IF NOT EXISTS primary_niche VARCHAR(32) NOT NULL DEFAULT 'FROTA';

-- ============================================================================
-- PARTE C — Backfill idempotente (ANTES das constraints e indice parcial)
-- ============================================================================

-- C.1: Empresa sem linha em frotas.legal_entities recebe estabelecimento principal
--      defensivo (uf_pending = TRUE quando dealer_uf for nulo — nunca inventa UF).
INSERT INTO frotas.legal_entities (
  id,
  empresa_id,
  cnpj,
  legal_name,
  uf,
  primary_cnae,
  uf_pending,
  is_primary
)
SELECT
  'le_primary_' || e.id,
  e.id,
  e.cnpj,
  e.razao_social,
  COALESCE(cs.dealer_uf, 'PE'),
  COALESCE(cs.dealer_cnae_principal, ''),
  (cs.dealer_uf IS NULL),
  TRUE
FROM frotas.empresa e
LEFT JOIN frotas.company_settings cs ON cs.empresa_id = e.id
WHERE NOT EXISTS (
  SELECT 1 FROM frotas.legal_entities le WHERE le.empresa_id = e.id
)
ON CONFLICT DO NOTHING;

-- C.2: Para empresas que ja possuem legal_entities mas nenhuma marcada is_primary,
--      marca o registro mais antigo como estabelecimento principal.
WITH empresas_sem_primary AS (
  SELECT DISTINCT le.empresa_id
  FROM frotas.legal_entities le
  WHERE NOT EXISTS (
    SELECT 1
    FROM frotas.legal_entities p
    WHERE p.empresa_id = le.empresa_id AND p.is_primary = TRUE
  )
),
primeiro_por_empresa AS (
  SELECT DISTINCT ON (le.empresa_id) le.id
  FROM frotas.legal_entities le
  JOIN empresas_sem_primary esp ON esp.empresa_id = le.empresa_id
  ORDER BY le.empresa_id, le.created_at ASC, le.id ASC
)
UPDATE frotas.legal_entities
SET is_primary = TRUE, updated_at = NOW()
WHERE id IN (SELECT id FROM primeiro_por_empresa);

-- C.3: Derivar active_niches e primary_niche a partir de business_profile atual
UPDATE frotas.company_settings
SET
  active_niches = CASE
    WHEN business_profile = 'GARAGEM_RENAVE' THEN ARRAY['REVENDA_USADOS']::TEXT[]
    WHEN business_profile = 'HIBRIDO'        THEN ARRAY['REVENDA_USADOS', 'FROTA']::TEXT[]
    ELSE ARRAY['FROTA']::TEXT[]
  END,
  primary_niche = CASE
    WHEN business_profile = 'GARAGEM_RENAVE' THEN 'REVENDA_USADOS'
    WHEN business_profile = 'HIBRIDO'        THEN 'REVENDA_USADOS'
    ELSE 'FROTA'
  END
WHERE
  (business_profile = 'GARAGEM_RENAVE' AND NOT ('REVENDA_USADOS' = ANY(active_niches) OR 'CONCESSIONARIA' = ANY(active_niches)))
  OR (business_profile = 'HIBRIDO' AND NOT (('REVENDA_USADOS' = ANY(active_niches) OR 'CONCESSIONARIA' = ANY(active_niches)) AND 'FROTA' = ANY(active_niches)))
  OR (business_profile = 'FROTA' AND active_niches <> ARRAY['FROTA']::TEXT[]);

-- ============================================================================
-- PARTE D — Indice unico parcial + Constraints de integridade (DEPOIS backfill)
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_legal_entities_primary_per_empresa
  ON frotas.legal_entities (empresa_id)
  WHERE is_primary = TRUE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_legal_entities_tax_regime') THEN
    ALTER TABLE frotas.legal_entities
      ADD CONSTRAINT chk_legal_entities_tax_regime
      CHECK (tax_regime IS NULL OR tax_regime IN ('SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL', 'MEI', 'OUTRO'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_legal_entities_credencia_status') THEN
    ALTER TABLE frotas.legal_entities
      ADD CONSTRAINT chk_legal_entities_credencia_status
      CHECK (credencia_status IN ('NAO_INICIADO', 'EM_ANALISE', 'HABILITADO', 'SUSPENSO'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_legal_entities_nfe_issuer') THEN
    ALTER TABLE frotas.legal_entities
      ADD CONSTRAINT chk_legal_entities_nfe_issuer
      CHECK (nfe_issuer_provider IN ('NAO_CONFIGURADO', 'MEUDFE', 'SEFAZ_PROPRIO', 'OUTRO'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_company_settings_niches_valid') THEN
    ALTER TABLE frotas.company_settings
      ADD CONSTRAINT chk_company_settings_niches_valid
      CHECK (
        array_length(active_niches, 1) >= 1
        AND active_niches <@ ARRAY['REVENDA_USADOS', 'CONCESSIONARIA', 'FROTA']::TEXT[]
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_company_settings_primary_in_active') THEN
    ALTER TABLE frotas.company_settings
      ADD CONSTRAINT chk_company_settings_primary_in_active
      CHECK (primary_niche = ANY(active_niches));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_company_settings_profile_consistent') THEN
    ALTER TABLE frotas.company_settings
      ADD CONSTRAINT chk_company_settings_profile_consistent
      CHECK (
        (
          ('REVENDA_USADOS' = ANY(active_niches) OR 'CONCESSIONARIA' = ANY(active_niches))
          AND 'FROTA' = ANY(active_niches)
          AND business_profile = 'HIBRIDO'
        )
        OR (
          ('REVENDA_USADOS' = ANY(active_niches) OR 'CONCESSIONARIA' = ANY(active_niches))
          AND NOT ('FROTA' = ANY(active_niches))
          AND business_profile = 'GARAGEM_RENAVE'
        )
        OR (
          NOT ('REVENDA_USADOS' = ANY(active_niches) OR 'CONCESSIONARIA' = ANY(active_niches))
          AND 'FROTA' = ANY(active_niches)
          AND business_profile = 'FROTA'
        )
      );
  END IF;
END $$;

-- ============================================================================
-- PARTE E — Grants explicitos para o papel sem privilegio `frotas_app`
-- ============================================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON frotas.legal_entities, frotas.company_settings TO frotas_app;
