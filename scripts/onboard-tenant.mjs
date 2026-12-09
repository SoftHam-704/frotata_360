import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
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

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg.startsWith('--') && i + 1 < argv.length) {
      out[arg.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.cnpj || !args.razao || !args.nome || !args.sobrenome || !args.senha) {
  console.log(
    [
      'Uso: node scripts/onboard-tenant.mjs --cnpj 00000000000199 --razao "Transportadora Exemplo Ltda" --nome Joao --sobrenome Silva --senha "@SenhaForte1" [--cnae 4930202]',
      'Provisiona um novo tenant no porteiro (salesmasters_master.public.empresas) + renave.frotas (empresa, legal_entities e usuario ADMIN).',
    ].join('\n'),
  );
  process.exit(args.help ? 0 : 1);
}

loadEnvFile(ROOT_ENV);

const cnpjDigits = String(args.cnpj).replace(/\D/g, '');
if (cnpjDigits.length !== 14) {
  console.error('CNPJ invalido (precisa ter 14 digitos).');
  process.exit(1);
}

const masterPool = new pg.Pool({
  host: process.env.MASTER_DB_HOST || process.env.DB_HOST,
  port: Number(process.env.MASTER_DB_PORT || process.env.DB_PORT || 5432),
  database: process.env.MASTER_DB_NAME || 'salesmasters_master',
  user: process.env.MASTER_DB_USER || process.env.DB_USER,
  password: process.env.MASTER_DB_PASSWORD || process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

const appAdminPool = new pg.Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'renave',
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

try {
  // 1. Porteiro em salesmasters_master.public.empresas
  let empRes = await masterPool.query(
    `SELECT id FROM public.empresas WHERE regexp_replace(cnpj, '\\D', '', 'g') = $1 LIMIT 1`,
    [cnpjDigits],
  );
  let empresaId = empRes.rows[0]?.id;
  if (!empresaId) {
    const ins = await masterPool.query(
      `INSERT INTO public.empresas (razao_social, cnpj, db_nome, ativo, bloqueio_ativo)
       VALUES ($1, $2, 'renave', 'S', 'N')
       RETURNING id`,
      [args.razao.trim(), cnpjDigits],
    );
    empresaId = ins.rows[0].id;
  }

  // 2. Provisionamento em renave.frotas
  const client = await appAdminPool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.empresa_id', $1, true)`, [String(empresaId)]);

    await client.query(
      `INSERT INTO frotas.empresa (id, razao_social, cnpj, ativo)
       VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [empresaId, args.razao.trim(), cnpjDigits],
    );

    const leId = `le_${empresaId}_matriz`;
    await client.query(
      `INSERT INTO frotas.legal_entities (id, empresa_id, cnpj, legal_name, primary_cnae)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [leId, empresaId, cnpjDigits, args.razao.trim(), (args.cnae || '4930202').replace(/\D/g, '')],
    );

    const userId = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const passHash = hashPassword(args.senha);
    await client.query(
      `INSERT INTO frotas.usuarios (
         id, empresa_id, nome, sobrenome, nome_norm, sobrenome_norm,
         senha_hash, role, deve_trocar_senha, ativo
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'ADMIN', FALSE, TRUE)`,
      [
        userId,
        empresaId,
        args.nome.trim(),
        args.sobrenome.trim(),
        normalizeLoginPart(args.nome),
        normalizeLoginPart(args.sobrenome),
        passHash,
      ],
    );

    await client.query('COMMIT');
    console.log(
      JSON.stringify({
        ok: true,
        empresaId,
        cnpj: cnpjDigits,
        razaoSocial: args.razao.trim(),
        adminUser: `${args.nome.trim()} ${args.sobrenome.trim()}`,
      }),
    );
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
} finally {
  await masterPool.end();
  await appAdminPool.end();
}
