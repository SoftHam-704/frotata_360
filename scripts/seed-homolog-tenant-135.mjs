import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertNonPrivilegedDbRole,
  createAppPgPoolFromEnv,
  withTenantContext,
} from '../apps/api/src/infra/tenant-schema.ts';
import { appendWormEventTx } from '../apps/api/src/infra/control-tower-pg.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const EMPRESA_ID = 135;
const LEGAL_ENTITY_ID = 'le_homolog_matriz';

async function main() {
  const pool = await createAppPgPoolFromEnv();
  try {
    const { rolname } = await assertNonPrivilegedDbRole(pool);
    const now = Date.now();
    const day = 86400000;
    const hour = 3600000;

    const summary = await withTenantContext(pool, EMPRESA_ID, async (client) => {
      const vehicles = [
        {
          id: 'veh_homolog_01',
          plate: 'FTR3A10',
          renavam: '01284930214',
          uf: 'SP',
          model: 'Volvo FH 540 6x4',
          crlv: new Date(now + 320 * day).toISOString(),
        },
        {
          id: 'veh_homolog_02',
          plate: 'FTR5B22',
          renavam: '01349018827',
          uf: 'SP',
          model: 'Scania R 450 A6x2',
          crlv: new Date(now + 290 * day).toISOString(),
        },
        {
          id: 'veh_homolog_03',
          plate: 'FTR7C34',
          renavam: '01190448273',
          uf: 'PR',
          model: 'Mercedes-Benz Actros 2651',
          crlv: new Date(now + 18 * day).toISOString(),
        },
        {
          id: 'veh_homolog_04',
          plate: 'FTR9D48',
          renavam: '01092837461',
          uf: 'MG',
          model: 'Volvo VM 270 6x2',
          crlv: new Date(now - 6 * day).toISOString(),
        },
      ];

      for (const v of vehicles) {
        await client.query(
          `INSERT INTO frotas.vehicles (
             id, empresa_id, legal_entity_id, plate, renavam, uf, model_name, crlv_expires_at, has_active_gravame, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, 'ACTIVE')
           ON CONFLICT DO NOTHING`,
          [v.id, EMPRESA_ID, LEGAL_ENTITY_ID, v.plate, v.renavam, v.uf, v.model, v.crlv],
        );
      }

      const drivers = [
        {
          id: 'drv_homolog_01',
          name: 'Carlos Eduardo Mendes',
          cpf: '38492018219',
          cnh: '04829103847',
          cat: 'AE',
          exp: new Date(now + 410 * day).toISOString(),
          phone: '19998427710',
        },
        {
          id: 'drv_homolog_02',
          name: 'Rafael Augusto Silveira',
          cpf: '51903821044',
          cnh: '05910293841',
          cat: 'AE',
          exp: new Date(now + 12 * day).toISOString(),
          phone: '11987143302',
        },
        {
          id: 'drv_homolog_03',
          name: 'Marcos Vinícius Antunes',
          cpf: '62910480571',
          cnh: '06718293045',
          cat: 'E',
          exp: new Date(now + 260 * day).toISOString(),
          phone: '41991205581',
        },
        {
          id: 'drv_homolog_04',
          name: 'Juliano Ferreira Lima',
          cpf: '73829104108',
          cnh: '07819203456',
          cat: 'D',
          exp: new Date(now + 520 * day).toISOString(),
          phone: '11976401193',
        },
      ];

      for (const d of drivers) {
        await client.query(
          `INSERT INTO frotas.drivers (
             id, empresa_id, name, cpf, cnh_number, cnh_category, cnh_expires_at, phone_whatsapp, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE')
           ON CONFLICT DO NOTHING`,
          [d.id, EMPRESA_ID, d.name, d.cpf, d.cnh, d.cat, d.exp, d.phone],
        );
      }

      const assignments = [
        { id: 'asg_homolog_01', v: 'veh_homolog_01', d: 'drv_homolog_01', src: 'MEUDFE' },
        { id: 'asg_homolog_02', v: 'veh_homolog_02', d: 'drv_homolog_02', src: 'TYRESCONTROL' },
        { id: 'asg_homolog_03', v: 'veh_homolog_03', d: 'drv_homolog_03', src: 'MEUDFE' },
        { id: 'asg_homolog_04', v: 'veh_homolog_04', d: 'drv_homolog_04', src: 'LOCAL' },
      ];

      for (const a of assignments) {
        await client.query(
          `INSERT INTO frotas.vehicle_driver_assignments (
             id, empresa_id, vehicle_id, driver_id, started_at, source
           ) VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT DO NOTHING`,
          [a.id, EMPRESA_ID, a.v, a.d, new Date(now - 30 * day).toISOString(), a.src],
        );
      }

      const fines = [
        {
          id: 'fin_homolog_01',
          v: 'veh_homolog_01',
          plate: 'FTR3A10',
          ait: 'PRF-2026-8841209',
          agency: 'PRF · Polícia Rodoviária Federal',
          code: '745-50',
          desc: 'Transitar em velocidade superior à máxima permitida em mais de 20% até 50%',
          cents: 19523,
          deadline: new Date(now + 5 * hour).toISOString(),
          driver: 'drv_homolog_01',
          pending: true,
          status: 'OPEN',
        },
        {
          id: 'fin_homolog_02',
          v: 'veh_homolog_02',
          plate: 'FTR5B22',
          ait: 'DER-SP-2026-441092',
          agency: 'DER-SP · Rodovias Estaduais',
          code: '596-70',
          desc: 'Ultrapassar pela contramão outro veículo em faixa contínua',
          cents: 146735,
          deadline: new Date(now + 11 * hour).toISOString(),
          driver: 'drv_homolog_02',
          pending: true,
          status: 'OPEN',
        },
        {
          id: 'fin_homolog_03',
          v: 'veh_homolog_03',
          plate: 'FTR7C34',
          ait: 'DNIT-2026-5920144',
          agency: 'DNIT · Rodovias Federais',
          code: '606-81',
          desc: 'Evadir-se para não efetuar pagamento de pedágio',
          cents: 19523,
          deadline: new Date(now + 22 * hour).toISOString(),
          driver: 'drv_homolog_03',
          pending: true,
          status: 'OPEN',
        },
        {
          id: 'fin_homolog_04',
          v: 'veh_homolog_04',
          plate: 'FTR9D48',
          ait: 'ARTESP-2026-712840',
          agency: 'ARTESP · Concessionárias SP',
          code: '745-50',
          desc: 'Transitar em velocidade superior à máxima permitida em até 20%',
          cents: 13016,
          deadline: new Date(now + 48 * hour).toISOString(),
          driver: 'drv_homolog_04',
          pending: false,
          status: 'DRIVER_NOMINATED',
        },
      ];

      for (const f of fines) {
        await client.query(
          `INSERT INTO frotas.traffic_fines (
             id, empresa_id, vehicle_id, plate, ait_number, issuing_agency, infraction_code,
             description, infraction_date, sne_deadline, driver_id_deadline,
             original_amount_cents, sne_eligible, driver_id_pending, nominated_driver_id, status
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, $13, $14, $15)
           ON CONFLICT DO NOTHING`,
          [
            f.id,
            EMPRESA_ID,
            f.v,
            f.plate,
            f.ait,
            f.agency,
            f.code,
            f.desc,
            new Date(now - 2 * day).toISOString(),
            new Date(now + 5 * day).toISOString(),
            f.deadline,
            f.cents,
            f.pending,
            f.driver,
            f.status,
          ],
        );
      }

      // Termo PENDING para fin_homolog_02 (link_sent) e ACCEPTED para fin_homolog_04
      const pendingHash = crypto.createHash('sha256').update('homolog-pending-fin_homolog_02').digest('hex');
      await client.query(
        `INSERT INTO frotas.driver_nomination_terms (
           id, empresa_id, fine_id, driver_id, token_hash_sha256, decision, expires_at
         ) VALUES ('trm_homolog_02', $1, 'fin_homolog_02', 'drv_homolog_02', $2, 'PENDING', $3)
         ON CONFLICT DO NOTHING`,
        [EMPRESA_ID, pendingHash, new Date(now + 72 * hour).toISOString()],
      );

      const acceptedHash = crypto.createHash('sha256').update('homolog-accepted-fin_homolog_04').digest('hex');
      await client.query(
        `INSERT INTO frotas.driver_nomination_terms (
           id, empresa_id, fine_id, driver_id, token_hash_sha256, decision,
           cpf_last4_verified, signed_at_ntp, ip_address, term_hash_sha256, expires_at
         ) VALUES ('trm_homolog_04', $1, 'fin_homolog_04', 'drv_homolog_04', $2, 'ACCEPTED', TRUE, $3, '127.0.0.1', $2, $4)
         ON CONFLICT DO NOTHING`,
        [EMPRESA_ID, acceptedHash, new Date(now - 6 * hour).toISOString(), new Date(now + 72 * hour).toISOString()],
      );

      await client.query(
        `INSERT INTO frotas.audited_savings (id, empresa_id, fine_id, event_type, avoided_cost_cents, occurred_at)
         VALUES ('sav_homolog_04', $1, 'fin_homolog_04', 'NIC_AVOIDED_BY_NOMINATION', 26032, $2)
         ON CONFLICT (empresa_id, fine_id, event_type) DO NOTHING`,
        [EMPRESA_ID, new Date(now - 6 * hour).toISOString()],
      );

      const auditCheck = await client.query('SELECT count(*)::int AS n FROM frotas.audit_events');
      if (Number(auditCheck.rows[0]?.n ?? 0) === 0) {
        await appendWormEventTx(client, EMPRESA_ID, {
          actorUserId: 'usr_hamilton_admin',
          action: 'HOMOLOG_TENANT_SEEDED',
          entityType: 'empresa',
          entityId: String(EMPRESA_ID),
          payload: { vehicles: 4, drivers: 4, fines: 4 },
        });
      }

      const out = {};
      for (const tbl of ['vehicles', 'drivers', 'traffic_fines', 'audited_savings', 'audit_events']) {
        const r = await client.query(`SELECT count(*)::int AS n FROM frotas.${tbl}`);
        out[tbl] = r.rows[0].n;
      }
      return out;
    });

    console.log(`SEED_OK (role=${rolname}, empresa_id=${EMPRESA_ID}):`, JSON.stringify(summary));
  } finally {
    await pool.end?.();
  }
}

main().catch((err) => {
  console.error('SEED_ERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
