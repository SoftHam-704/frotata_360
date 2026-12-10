import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  DEMO_DEFAULT_PASSWORD,
  DEMO_TENANTS_BY_NICHE,
  DEMO_TENANT_ID_MAX,
  DEMO_TENANT_ID_MIN,
} from '../apps/api/src/infra/demo-niches-catalog.ts';
import { hashPassword } from '../apps/api/src/infra/security.ts';
import { normalizeLoginPart } from '../apps/api/src/infra/auth-service.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV = path.resolve(__dirname, '../.env');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
}

function assertDemoRange(empresaId) {
  if (
    !Number.isInteger(empresaId) ||
    empresaId < DEMO_TENANT_ID_MIN ||
    empresaId > DEMO_TENANT_ID_MAX ||
    empresaId === 135
  ) {
    throw new Error(
      `empresa_id ${empresaId} fora da faixa reservada de demonstracao (${DEMO_TENANT_ID_MIN}..${DEMO_TENANT_ID_MAX}).`,
    );
  }
}

export async function seedDemoNichesTx(client, tenants = DEMO_TENANTS_BY_NICHE) {
  await client.query(`SET LOCAL search_path TO frotas, public`);
  const seeded = [];

  for (const t of tenants) {
    assertDemoRange(t.empresaId);
    await client.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(t.empresaId)]);

    await client.query(
      `INSERT INTO frotas.empresa (id, razao_social, cnpj, ativo)
       VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [t.empresaId, t.legalName, t.cnpj],
    );

    const leId = `le_demo_${t.empresaId}_matriz`;
    await client.query(
      `INSERT INTO frotas.legal_entities (
         id, empresa_id, cnpj, legal_name, trade_name, tax_regime,
         uf, primary_cnae, represented_brands, cep, address_street,
         address_number, address_district, address_city, phone, whatsapp,
         email_general, legal_rep_name, legal_rep_role, uf_pending, is_primary
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16,
         $17, $18, $19, FALSE, TRUE
       )
       ON CONFLICT (id) DO NOTHING`,
      [
        leId,
        t.empresaId,
        t.cnpj,
        t.legalName,
        t.tradeName,
        t.taxRegime,
        t.uf,
        t.primaryCnae.replace(/\D/g, ''),
        t.representedBrands,
        t.cep,
        t.addressStreet,
        t.addressNumber,
        t.addressDistrict,
        t.addressCity,
        t.phone,
        t.whatsapp,
        t.emailGeneral,
        t.legalRepName,
        t.legalRepRole,
      ],
    );

    await client.query(
      `INSERT INTO frotas.company_settings (
         empresa_id, business_profile, brand_subtitle,
         dealer_cnae_principal, dealer_uf, renave_integrator_provider,
         show_dealer_prep_costs, active_niches, primary_niche
       ) VALUES ($1, $2, $3, $4, $5, 'SERPRO_HOMOLOG', TRUE, $6, $7)
       ON CONFLICT (empresa_id) DO NOTHING`,
      [
        t.empresaId,
        t.businessProfile,
        t.brandSubtitle,
        t.primaryCnae,
        t.uf,
        t.activeNiches,
        t.primaryNiche,
      ],
    );

    const passHash = hashPassword(DEMO_DEFAULT_PASSWORD);
    for (const u of t.users) {
      await client.query(
        `INSERT INTO frotas.usuarios (
           id, empresa_id, nome, sobrenome, nome_norm, sobrenome_norm,
           email, senha_hash, role, deve_trocar_senha, ativo
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [
          u.id,
          t.empresaId,
          u.nome,
          u.sobrenome,
          normalizeLoginPart(u.nome),
          normalizeLoginPart(u.sobrenome),
          u.email,
          passHash,
          u.role,
          u.deveTrocarSenha,
        ],
      );
    }

    for (const v of t.sampleFleetVehicles ?? []) {
      await client.query(
        `INSERT INTO frotas.vehicles (
           id, empresa_id, legal_entity_id, plate, renavam, uf, model_name, has_active_gravame, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, 'ACTIVE')
         ON CONFLICT (id) DO NOTHING`,
        [v.id, t.empresaId, leId, v.plate, v.renavam, v.uf, v.modelName],
      );
    }

    for (const gv of t.sampleGarageVehicles ?? []) {
      await client.query(
        `INSERT INTO frotas.renave_stock_vehicles (
           id, empresa_id, vin_chassi, plate, renavam, brand, model,
           year_fab, year_model, color, odometer_km, uf, stock_state, purchase_value_cents
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'EM_ESTOQUE', $13)
         ON CONFLICT (id) DO NOTHING`,
        [
          gv.id,
          t.empresaId,
          gv.vinChassi,
          gv.plate,
          gv.renavam,
          gv.brand,
          gv.model,
          gv.yearFab,
          gv.yearModel,
          gv.color,
          gv.odometerKm,
          t.uf,
          gv.purchaseValueCents,
        ],
      );
    }

    seeded.push({
      empresaId: t.empresaId,
      niche: t.niche,
      cnpj: t.cnpj,
      uf: t.uf,
      usersCount: t.users.length,
    });
  }

  return seeded;
}

export async function cleanupDemoNichesTx(client) {
  await client.query(`SET LOCAL search_path TO frotas, public`);
  const tablesInOrder = [
    'frotas.renave_stock_vehicles',
    'frotas.vehicles',
    'frotas.usuarios',
    'frotas.company_settings',
    'frotas.legal_entities',
    'frotas.empresa',
  ];
  const removed = {};
  for (const tbl of tablesInOrder) {
    const col = tbl === 'frotas.empresa' ? 'id' : 'empresa_id';
    const res = await client.query(
      `DELETE FROM ${tbl} WHERE ${col} BETWEEN $1 AND $2`,
      [DEMO_TENANT_ID_MIN, DEMO_TENANT_ID_MAX],
    );
    removed[tbl] = res.rowCount ?? 0;
  }
  return { range: [DEMO_TENANT_ID_MIN, DEMO_TENANT_ID_MAX], removed };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const argv = new Set(process.argv.slice(2));
  const confirmApply = argv.has('--confirm-apply');
  const isCleanup = argv.has('--cleanup');

  loadEnvFile(ROOT_ENV);
  const dbName = process.env.DB_NAME || 'renave';
  const dbUser = process.env.DB_USER || 'desconhecido';

  console.log(
    JSON.stringify(
      {
        action: isCleanup ? 'CLEANUP_DEMO_NICHES' : 'SEED_DEMO_NICHES',
        mode: confirmApply ? 'APPLY' : 'DRY_RUN',
        database: dbName,
        role: dbUser,
        reservedRange: `${DEMO_TENANT_ID_MIN}..${DEMO_TENANT_ID_MAX}`,
        tenants: DEMO_TENANTS_BY_NICHE.map((t) => ({
          empresaId: t.empresaId,
          niche: t.niche,
          cnpj: t.cnpj,
          uf: t.uf,
          primaryCnae: t.primaryCnae,
          representedBrands: t.representedBrands,
        })),
      },
      null,
      2,
    ),
  );

  if (!confirmApply) {
    console.log('Dry-run concluido. Nenhuma linha alterada. Passe --confirm-apply para executar.');
    process.exit(0);
  }

  const pool = new pg.Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: dbName,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = isCleanup ? await cleanupDemoNichesTx(client) : await seedDemoNichesTx(client);
    await client.query('COMMIT');
    console.log(JSON.stringify({ ok: true, result }, null, 2));
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(`Falha no seed/cleanup: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}
