import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { hashPassword } from '../apps/api/src/infra/security.ts';
import { normalizeLoginPart } from '../apps/api/src/infra/auth-service.ts';
import { assertValidEmpresaId } from '../apps/api/src/infra/tenant-schema.ts';
import { defaultSubtitleForProfile } from '../apps/api/src/infra/company-settings-pg.ts';
import {
  deriveBusinessProfile,
  normalizeNicheList,
  validateCnaeForNiches,
} from '../packages/shared-domain/src/niches-catalog.ts';
import {
  formatCnaeCode,
  isValidCnpj,
} from '../packages/shared-domain/src/value-objects/br-validators.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV = path.resolve(__dirname, '../.env');

const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
}

export function parseOnboardArgs(argv) {
  const out = {};
  const flags = new Set(['help', 'confirm-apply', 'allow-135', 'no-force-password-change']);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      out.help = true;
    } else if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (flags.has(key)) {
        out[key] = true;
      } else if (i + 1 < argv.length) {
        out[key] = argv[i + 1];
        i += 1;
      }
    }
  }
  return out;
}

function defaultCnaeForPrimaryNiche(primaryNiche) {
  if (primaryNiche === 'REVENDA_USADOS') return '4511-1/02';
  if (primaryNiche === 'CONCESSIONARIA') return '4511-1/01';
  return '4930-2/02';
}

export function validateOnboardInput(rawArgs) {
  const cnpjDigits = String(rawArgs.cnpj ?? '').replace(/\D/g, '');
  if (!isValidCnpj(cnpjDigits)) {
    throw new Error('CNPJ invalido (verifique os 14 digitos e os digitos verificadores).');
  }

  const razao = String(rawArgs.razao ?? '').trim();
  if (razao.length < 3) {
    throw new Error('Razao social obrigatoria (--razao).');
  }

  const uf = String(rawArgs.uf ?? '').trim().toUpperCase();
  if (!VALID_UFS.has(uf)) {
    throw new Error('UF obrigatoria e valida (--uf, ex.: PE, SP).');
  }

  const nome = String(rawArgs.nome ?? '').trim();
  const sobrenome = String(rawArgs.sobrenome ?? '').trim();
  const senha = String(rawArgs.senha ?? '');
  if (!nome || !sobrenome) {
    throw new Error('Nome e sobrenome do administrador sao obrigatorios (--nome, --sobrenome).');
  }
  if (senha.length < 8) {
    throw new Error('Senha do administrador deve ter ao menos 8 caracteres (--senha).');
  }

  const rawNiches = String(rawArgs.niche ?? 'FROTA')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const activeNiches = normalizeNicheList(rawNiches);
  if (activeNiches.length === 0) {
    throw new Error('Informe ao menos um nicho valido (--niche REVENDA_USADOS|CONCESSIONARIA|FROTA).');
  }

  const requestedPrimary = rawArgs['primary-niche']
    ? String(rawArgs['primary-niche']).trim().toUpperCase()
    : activeNiches[0];
  const primaryNiche = activeNiches.includes(requestedPrimary) ? requestedPrimary : activeNiches[0];
  const businessProfile = deriveBusinessProfile(activeNiches);

  const rawCnae = rawArgs.cnae ? String(rawArgs.cnae).trim() : defaultCnaeForPrimaryNiche(primaryNiche);
  const cnaeCheck = validateCnaeForNiches({
    niches: activeNiches,
    primaryCnae: rawCnae,
    secondaryCnaes: [],
    isIteBodybuilder: false,
  });
  if (!cnaeCheck.valid) {
    throw new Error(`CNAE incompativel com o nicho selecionado: ${cnaeCheck.reason}`);
  }

  const representedBrands = rawArgs.brands
    ? String(rawArgs.brands)
        .split(/[,;]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  let empresaId = null;
  if (rawArgs['empresa-id'] !== undefined) {
    empresaId = assertValidEmpresaId(Number(rawArgs['empresa-id']));
    if (empresaId === 135 && !rawArgs['allow-135']) {
      throw new Error('Protecao ativa: empresa_id 135 nao pode ser alterada sem --allow-135.');
    }
  }

  return {
    empresaId,
    cnpj: cnpjDigits,
    razao,
    tradeName: rawArgs.fantasia ? String(rawArgs.fantasia).trim() : null,
    uf,
    primaryCnae: formatCnaeCode(rawCnae),
    activeNiches,
    primaryNiche,
    businessProfile,
    representedBrands,
    nome,
    sobrenome,
    senha,
    deveTrocarSenha: !rawArgs['no-force-password-change'],
    confirmApply: Boolean(rawArgs['confirm-apply']),
  };
}

/**
 * Provisiona empresa + estabelecimento principal + company_settings + usuario ADMIN
 * de forma idempotente (ON CONFLICT DO NOTHING) dentro do banco `renave` (schema `frotas`).
 * Nunca escreve em `salesmasters_master` (D-24).
 */
export async function provisionTenantTx(client, input) {
  const empresaId = assertValidEmpresaId(input.empresaId);
  await client.query(`SET LOCAL search_path TO frotas, public`);
  await client.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(empresaId)]);

  await client.query(
    `INSERT INTO frotas.empresa (id, razao_social, cnpj, ativo)
     VALUES ($1, $2, $3, TRUE)
     ON CONFLICT (id) DO NOTHING`,
    [empresaId, input.razao, input.cnpj],
  );

  const leId = `le_${empresaId}_matriz`;
  const cnaeDigits = input.primaryCnae.replace(/\D/g, '');
  await client.query(
    `INSERT INTO frotas.legal_entities (
       id, empresa_id, cnpj, legal_name, trade_name, uf, primary_cnae,
       represented_brands, uf_pending, is_primary
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, TRUE)
     ON CONFLICT (id) DO NOTHING`,
    [
      leId,
      empresaId,
      input.cnpj,
      input.razao,
      input.tradeName,
      input.uf,
      cnaeDigits,
      input.representedBrands,
    ],
  );

  const subtitle = defaultSubtitleForProfile(input.businessProfile);
  await client.query(
    `INSERT INTO frotas.company_settings (
       empresa_id, business_profile, brand_subtitle,
       dealer_cnae_principal, dealer_uf, renave_integrator_provider,
       show_dealer_prep_costs, active_niches, primary_niche
     ) VALUES ($1, $2, $3, $4, $5, 'SERPRO_HOMOLOG', TRUE, $6, $7)
     ON CONFLICT (empresa_id) DO NOTHING`,
    [
      empresaId,
      input.businessProfile,
      subtitle,
      input.primaryCnae,
      input.uf,
      input.activeNiches,
      input.primaryNiche,
    ],
  );

  const userId = `usr_${empresaId}_${crypto.randomUUID().slice(0, 8)}`;
  const passHash = hashPassword(input.senha);
  await client.query(
    `INSERT INTO frotas.usuarios (
       id, empresa_id, nome, sobrenome, nome_norm, sobrenome_norm,
       senha_hash, role, deve_trocar_senha, ativo
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'ADMIN', $8, TRUE)
     ON CONFLICT DO NOTHING`,
    [
      userId,
      empresaId,
      input.nome,
      input.sobrenome,
      normalizeLoginPart(input.nome),
      normalizeLoginPart(input.sobrenome),
      passHash,
      input.deveTrocarSenha,
    ],
  );

  return {
    ok: true,
    empresaId,
    legalEntityId: leId,
    cnpj: input.cnpj,
    uf: input.uf,
    activeNiches: input.activeNiches,
    primaryNiche: input.primaryNiche,
    businessProfile: input.businessProfile,
    adminUser: `${input.nome} ${input.sobrenome}`,
    deveTrocarSenha: input.deveTrocarSenha,
  };
}

function printUsage() {
  console.log(
    [
      'Uso: node scripts/onboard-tenant.mjs --cnpj <14 digitos> --razao "<Razao Social>" --uf <UF> --nome <Nome> --sobrenome <Sobrenome> --senha "<Senha8+>" [opcoes]',
      '',
      'Opcoes:',
      '  --empresa-id <N>           ID ja existente no porteiro (ou modo local sem consulta ao porteiro)',
      '  --niche <lista>            REVENDA_USADOS | CONCESSIONARIA | FROTA (separado por virgula; default: FROTA)',
      '  --primary-niche <nicho>    Nicho principal (default: primeiro de --niche)',
      '  --cnae <codigo>            CNAE principal (default coerente com o nicho)',
      '  --brands <lista>           Marcas representadas para CONCESSIONARIA (ex.: "Volkswagen,Audi")',
      '  --fantasia "<Nome>"        Nome fantasia opcional',
      '  --confirm-apply            Aplica de fato no banco (sem esta flag roda apenas em dry-run)',
      '  --no-force-password-change Nao obriga troca de senha no primeiro acesso (default: obrigatoria)',
      '',
      'Regra D-24: este script NUNCA escreve em salesmasters_master.public.empresas.',
    ].join('\n'),
  );
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const rawArgs = parseOnboardArgs(process.argv.slice(2));
  if (rawArgs.help || !rawArgs.cnpj || !rawArgs.razao || !rawArgs.uf || !rawArgs.nome || !rawArgs.sobrenome || !rawArgs.senha) {
    printUsage();
    process.exit(rawArgs.help ? 0 : 1);
  }

  let validated;
  try {
    validated = validateOnboardInput(rawArgs);
  } catch (err) {
    console.error(`Erro de validacao: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  loadEnvFile(ROOT_ENV);

  const dbName = process.env.DB_NAME || 'renave';
  const dbUser = process.env.DB_USER || 'desconhecido';
  console.log(
    JSON.stringify(
      {
        mode: validated.confirmApply ? 'APPLY' : 'DRY_RUN',
        database: dbName,
        role: dbUser,
        empresaId: validated.empresaId ?? '(sera lido do porteiro em modo somente leitura)',
        cnpj: validated.cnpj,
        uf: validated.uf,
        primaryCnae: validated.primaryCnae,
        activeNiches: validated.activeNiches,
        primaryNiche: validated.primaryNiche,
        businessProfile: validated.businessProfile,
        deveTrocarSenha: validated.deveTrocarSenha,
      },
      null,
      2,
    ),
  );

  if (!validated.confirmApply) {
    console.log('Dry-run concluido. Nenhuma linha gravada. Passe --confirm-apply para executar.');
    process.exit(0);
  }

  let empresaId = validated.empresaId;
  if (!empresaId) {
    const masterPool = new pg.Pool({
      host: process.env.MASTER_DB_HOST || process.env.DB_HOST,
      port: Number(process.env.MASTER_DB_PORT || process.env.DB_PORT || 5432),
      database: process.env.MASTER_DB_DATABASE || process.env.MASTER_DB_NAME || 'salesmasters_master',
      user: process.env.MASTER_DB_USER || process.env.DB_USER,
      password: process.env.MASTER_DB_PASSWORD || process.env.DB_PASSWORD,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    });
    try {
      const empRes = await masterPool.query(
        `SELECT id FROM public.empresas WHERE regexp_replace(cnpj, '\\D', '', 'g') = $1 LIMIT 1`,
        [validated.cnpj],
      );
      empresaId = empRes.rows[0]?.id ?? null;
    } finally {
      await masterPool.end();
    }
    if (!empresaId) {
      console.error(
        'Empresa nao encontrada no porteiro (salesmasters_master.public.empresas). Cadastre primeiro pelo procedimento oficial da SoftHam (D-24) ou informe --empresa-id.',
      );
      process.exit(1);
    }
    if (empresaId === 135 && !rawArgs['allow-135']) {
      console.error('Protecao ativa: empresa_id 135 nao pode ser alterada sem --allow-135.');
      process.exit(1);
    }
  }

  const appPool = new pg.Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: dbName,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    const summary = await provisionTenantTx(client, { ...validated, empresaId });
    await client.query('COMMIT');
    console.log(JSON.stringify(summary, null, 2));
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(`Falha no onboarding: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  } finally {
    client.release();
    await appPool.end();
  }
}
