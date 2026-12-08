-- ============================================================================
-- SoftHam Frotas 360 — Seed Oficial de Capacidade das 27 UFs (Referencia Ago/2026)
-- 11 UFs ativas no RENAVE Usados | 3 em homologacao | 13 nao aderidas (ATPV-e)
-- ============================================================================

INSERT INTO uf_capabilities (
  uf, state_name, renave_used_status, renave_new_status,
  atpv_digital_supported, dispenses_entry_inspection_1032, source_reference
) VALUES
  -- 11 UFs ATIVAS NO RENAVE USADOS
  ('ES', 'Espirito Santo',      'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('GO', 'Goias',               'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('MG', 'Minas Gerais',        'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('MS', 'Mato Grosso do Sul',  'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('MT', 'Mato Grosso',         'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('PE', 'Pernambuco',          'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('PR', 'Parana',              'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('RS', 'Rio Grande do Sul',   'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('SC', 'Santa Catarina',      'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('SE', 'Sergipe',             'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),
  ('SP', 'Sao Paulo',           'ACTIVE',       'ACTIVE', TRUE, TRUE,  'SENATRAN Mapa Adesao RENAVE 2026 + Res. 1032/2026'),

  -- 3 UFs EM HOMOLOGACAO RENAVE USADOS (Operacao em producao via ATPV-e Digital)
  ('BA', 'Bahia',               'HOMOLOGATION', 'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('PB', 'Paraiba',             'HOMOLOGATION', 'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('RO', 'Rondonia',            'HOMOLOGATION', 'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),

  -- 13 UFs NAO ADERIDAS AO RENAVE USADOS (Operacao via ATPV-e Digital Res. 1027/2026)
  ('AC', 'Acre',                'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('AL', 'Alagoas',             'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('AM', 'Amazonas',            'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('AP', 'Amapa',               'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('CE', 'Ceara',               'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('DF', 'Distrito Federal',    'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('MA', 'Maranhao',            'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('PA', 'Para',                'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('PI', 'Piaui',               'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('RJ', 'Rio de Janeiro',      'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('RN', 'Rio Grande do Norte', 'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('RR', 'Roraima',             'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026'),
  ('TO', 'Tocantins',           'NOT_ADHERED',  'ACTIVE', TRUE, FALSE, 'SENATRAN Mapa Adesao RENAVE 2026')
ON CONFLICT (uf) DO UPDATE SET
  renave_used_status = EXCLUDED.renave_used_status,
  renave_new_status = EXCLUDED.renave_new_status,
  atpv_digital_supported = EXCLUDED.atpv_digital_supported,
  dispenses_entry_inspection_1032 = EXCLUDED.dispenses_entry_inspection_1032,
  updated_at = NOW(),
  source_reference = EXCLUDED.source_reference;
