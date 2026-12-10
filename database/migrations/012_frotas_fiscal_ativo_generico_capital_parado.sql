-- ============================================================================
-- SoftHam Frotas 360 — Migration 012 (vinculo generico do documento fiscal ao ativo + capital parado)
-- War Game v4 — B-V4-20 (aprovada pela direcao em 2026-12-10). Corrige/estende a 011 (congelada).
-- 100% ADITIVA: 3 colunas nulas, 2 restricoes, 1 indice. Nada existente sai, muda de nome ou de tipo.
-- Nao aperta nenhuma regra de linha existente: tudo nasce NULO (= "sem dado").
--
--  Parte A — frotas.fiscal_documents: asset_kind + asset_id (vinculo generico a outros nichos:
--            frota, maquinas, transportadora...). SEM chave estrangeira por desenho: o ativo mora em
--            tabelas diferentes por nicho; a existencia e a posse do ativo sao validadas pelo adaptador
--            do nicho dentro da transacao do tenant. stock_vehicle_id (011) segue sendo o vinculo da garagem.
--  Parte B — frotas.garage_dashboard_settings: capital_parado_limit_days (parametro proprio do card
--            "capital parado"; nulo = a loja ainda nao configurou, sem valor padrao).
-- Transacao unica aberta e fechada por scripts/run-migrations.mjs (sem controle de transacao aqui).
-- ============================================================================
SET LOCAL search_path = frotas, public;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '5min';

DO $m012_pre$
BEGIN
  IF to_regclass('frotas.fiscal_documents') IS NULL OR to_regclass('frotas.garage_dashboard_settings') IS NULL THEN
    RAISE EXCEPTION 'M012 abortada: a 011 nao esta aplicada. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'frotas'
              AND ((table_name = 'fiscal_documents' AND column_name IN ('asset_kind', 'asset_id'))
                OR (table_name = 'garage_dashboard_settings' AND column_name = 'capital_parado_limit_days'))) THEN
    RAISE EXCEPTION 'M012 abortada: coluna da 012 ja existe (criada fora do repositorio?). Nada foi alterado.';
  END IF;
END $m012_pre$;

-- PARTE A
ALTER TABLE frotas.fiscal_documents
  ADD COLUMN asset_kind VARCHAR(24),
  ADD COLUMN asset_id   TEXT;

ALTER TABLE frotas.fiscal_documents
  ADD CONSTRAINT chk_fd_asset_pair CHECK ((asset_kind IS NULL) = (asset_id IS NULL)),
  ADD CONSTRAINT chk_fd_asset_shape CHECK (
    asset_kind IS NULL OR (asset_kind ~ '^[A-Z][A-Z0-9_]{1,23}$' AND btrim(asset_id) <> '')
  );
CREATE INDEX IF NOT EXISTS idx_fd_asset ON frotas.fiscal_documents (empresa_id, asset_kind, asset_id)
  WHERE asset_kind IS NOT NULL;
COMMENT ON COLUMN frotas.fiscal_documents.asset_kind IS
  'Tipo do ativo vinculado em nichos que nao sao garagem (ex.: VEICULO_FROTA). Nulo = sem vinculo. Lista validada pelo adaptador do nicho, nao pelo banco.';
COMMENT ON COLUMN frotas.fiscal_documents.asset_id IS
  'Identificador do ativo na tabela do nicho. Sem FK por desenho (tabelas diferentes por nicho); o adaptador valida existencia e empresa.';

-- PARTE B
ALTER TABLE frotas.garage_dashboard_settings
  ADD COLUMN capital_parado_limit_days INTEGER;
ALTER TABLE frotas.garage_dashboard_settings
  ADD CONSTRAINT chk_gds_capital_parado CHECK (
    capital_parado_limit_days IS NULL OR capital_parado_limit_days BETWEEN 1 AND 3650
  );
COMMENT ON COLUMN frotas.garage_dashboard_settings.capital_parado_limit_days IS
  'Dias no patio a partir dos quais o veiculo conta como capital parado. Nulo = nao configurado: o card pede configuracao (sem padrao nem benchmark).';

DO $m012_assert$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'frotas.fiscal_documents'::regclass
                  AND relrowsecurity AND relforcerowsecurity) THEN
    RAISE EXCEPTION 'M012: FORCE ROW LEVEL SECURITY ausente em fiscal_documents';
  END IF;
END $m012_assert$;
