-- ============================================================================
-- SoftHam Frotas 360 — Reversao (DOWN) da Migration 010
-- Remove EXCLUSIVAMENTE as constraints, indice parcial e colunas adicionadas
-- pela migration 010. Nenhuma tabela ou coluna pre-existente e afetada.
-- ============================================================================

SET search_path = frotas, public;

ALTER TABLE frotas.company_settings
  DROP CONSTRAINT IF EXISTS chk_company_settings_profile_consistent,
  DROP CONSTRAINT IF EXISTS chk_company_settings_primary_in_active,
  DROP CONSTRAINT IF EXISTS chk_company_settings_niches_valid;

ALTER TABLE frotas.legal_entities
  DROP CONSTRAINT IF EXISTS chk_legal_entities_nfe_issuer,
  DROP CONSTRAINT IF EXISTS chk_legal_entities_credencia_status,
  DROP CONSTRAINT IF EXISTS chk_legal_entities_tax_regime;

DROP INDEX IF EXISTS frotas.uq_legal_entities_primary_per_empresa;

ALTER TABLE frotas.company_settings
  DROP COLUMN IF EXISTS primary_niche,
  DROP COLUMN IF EXISTS active_niches;

ALTER TABLE frotas.legal_entities
  DROP COLUMN IF EXISTS is_primary,
  DROP COLUMN IF EXISTS uf_pending,
  DROP COLUMN IF EXISTS nfe_issuer_provider,
  DROP COLUMN IF EXISTS credencia_status,
  DROP COLUMN IF EXISTS legal_rep_phone,
  DROP COLUMN IF EXISTS legal_rep_email,
  DROP COLUMN IF EXISTS legal_rep_role,
  DROP COLUMN IF EXISTS legal_rep_cpf,
  DROP COLUMN IF EXISTS legal_rep_name,
  DROP COLUMN IF EXISTS email_fiscal,
  DROP COLUMN IF EXISTS email_general,
  DROP COLUMN IF EXISTS whatsapp,
  DROP COLUMN IF EXISTS phone,
  DROP COLUMN IF EXISTS address_ibge_code,
  DROP COLUMN IF EXISTS address_city,
  DROP COLUMN IF EXISTS address_district,
  DROP COLUMN IF EXISTS address_complement,
  DROP COLUMN IF EXISTS address_number,
  DROP COLUMN IF EXISTS address_street,
  DROP COLUMN IF EXISTS cep,
  DROP COLUMN IF EXISTS represented_brands,
  DROP COLUMN IF EXISTS tax_regime,
  DROP COLUMN IF EXISTS municipal_registration,
  DROP COLUMN IF EXISTS state_registration_exempt,
  DROP COLUMN IF EXISTS state_registration,
  DROP COLUMN IF EXISTS trade_name;
