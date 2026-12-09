import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertNonPrivilegedDbRole,
  createAppPgPoolFromEnv,
  withTenantContext,
} from '../apps/api/src/infra/tenant-schema.ts';
import { computeNfeCheckDigit } from '../apps/api/src/infra/renave-dealer-pg.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const EMPRESA_ID = 135;

function nfeKey(seq) {
  const base43 = `2626125536036000019655001${String(seq).padStart(9, '0')}112345678`;
  return `${base43}${computeNfeCheckDigit(base43)}`;
}

async function main() {
  const pool = await createAppPgPoolFromEnv();
  try {
    await assertNonPrivilegedDbRole(pool);

    await withTenantContext(pool, EMPRESA_ID, async (client) => {
      const people = [
        ['rnp_pe_01', 'PF', '11122233344', 'Carlos Henrique Cavalcanti', '81998123344', 'carlos@recife.exemplo.br', 'Recife', 'PE', ['VENDEDOR']],
        ['rnp_pe_02', 'PF', '55566677788', 'Fernanda Albuquerque Melo', '81997224455', 'fernanda@olinda.exemplo.br', 'Olinda', 'PE', ['COMPRADOR']],
        ['rnp_pe_03', 'PJ', '22333444000155', 'Boa Viagem Seminovos Ltda', '8133221100', 'comercial@bvseminovos.exemplo.br', 'Recife', 'PE', ['VENDEDOR', 'COMPRADOR']],
      ];
      for (const p of people) {
        await client.query(
          `INSERT INTO frotas.renave_dealer_people
             (id, empresa_id, person_type, document, full_name, phone, email, city, uf, role_tags)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (empresa_id, document) DO NOTHING`,
          [p[0], EMPRESA_ID, p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8]],
        );
      }

      const vehicles = [
        {
          id: 'rnv_pe_01',
          vin: '9BRK9AAG5R0148201',
          plate: 'PEB4E21',
          renavam: '01384920115',
          brand: 'Toyota',
          model: 'Corolla Cross XRE',
          version: '2.0 Flex CVT',
          yf: 2024,
          ym: 2024,
          color: 'Branco Pérola',
          km: 18400,
          crv: 'CRV-PE-88210',
          sec: '94182736',
          state: 'EM_ESTOQUE',
          annot: 'VEICULO_EM_ESTOQUE',
          apt: 'APTO',
          notes: 'Aptidão limpa em PE (Art. 11 §2º). Sem débitos ou gravame.',
          title: 'COMPRA',
          seller: 'rnp_pe_01',
          buyer: null,
          purchase: 14800000,
          prep: 220000,
          sale: null,
          nfeInNum: '4012',
          nfeInKey: nfeKey(4012),
          nfeOutNum: null,
          nfeOutKey: null,
          gravame: false,
          debts: false,
          stockCode: 'EST-PE-48201A',
          entProto: 'RENAVE-ENT-PE4012',
          saiProto: null,
        },
        {
          id: 'rnv_pe_02',
          vin: '988675126PK082341',
          plate: 'PEF8H90',
          renavam: '01299481022',
          brand: 'Jeep',
          model: 'Compass Longitude',
          version: 'T270 Turbo Flex',
          yf: 2023,
          ym: 2023,
          color: 'Cinza Granite',
          km: 34200,
          crv: 'CRV-PE-77419',
          sec: '55192044',
          state: 'ESTOQUE_VINCULADO',
          annot: 'VEICULO_EM_ESTOQUE_VINCULADO',
          apt: 'BLOQUEADO_DEBITO',
          notes: 'Débito IPVA/multa DETRAN-PE detectado após entrada. Regularizar antes da venda.',
          title: 'COMPRA',
          seller: 'rnp_pe_03',
          buyer: null,
          purchase: 13200000,
          prep: 190000,
          sale: null,
          nfeInNum: '4015',
          nfeInKey: nfeKey(4015),
          nfeOutNum: null,
          nfeOutKey: null,
          gravame: false,
          debts: true,
          stockCode: 'EST-PE-82341B',
          entProto: 'RENAVE-ENT-PE4015',
          saiProto: null,
        },
        {
          id: 'rnv_pe_03',
          vin: '9BHBG41DARP319042',
          plate: 'PEJ2C14',
          renavam: '01351029488',
          brand: 'Hyundai',
          model: 'Creta Platinum',
          version: '1.0 TGDI Automático',
          yf: 2024,
          ym: 2024,
          color: 'Prata Brisk',
          km: 12900,
          crv: 'CRV-PE-90311',
          sec: '77410922',
          state: 'VENDIDO_AGUARDANDO_CRV',
          annot: 'VEICULO_EM_ESTOQUE',
          apt: 'APTO',
          notes: 'Saída registrada no RENAVE. Aguardando emissão do novo CRV no DETRAN-PE (Art. 18 §4º).',
          title: 'COMPRA',
          seller: 'rnp_pe_01',
          buyer: 'rnp_pe_02',
          purchase: 11800000,
          prep: 180000,
          sale: 13490000,
          nfeInNum: '4008',
          nfeInKey: nfeKey(4008),
          nfeOutNum: '5091',
          nfeOutKey: nfeKey(5091),
          gravame: false,
          debts: false,
          stockCode: 'EST-PE-19042C',
          entProto: 'RENAVE-ENT-PE4008',
          saiProto: 'RENAVE-SAI-PE5091',
        },
        {
          id: 'rnv_pe_04',
          vin: '93HRU1850PZ410877',
          plate: 'PEK9D55',
          renavam: '01311204955',
          brand: 'Honda',
          model: 'HR-V Touring',
          version: '1.5 Turbo CVT',
          yf: 2023,
          ym: 2024,
          color: 'Azul Cósmico',
          km: 21600,
          crv: 'CRV-PE-66201',
          sec: '33881920',
          state: 'BAIXADO_CRV_EMITIDO',
          annot: null,
          apt: 'APTO',
          notes: 'Ciclo completo concluído: novo CRV emitido em nome do comprador.',
          title: 'COMPRA',
          seller: 'rnp_pe_03',
          buyer: 'rnp_pe_02',
          purchase: 13900000,
          prep: 180000,
          sale: 15650000,
          nfeInNum: '3994',
          nfeInKey: nfeKey(3994),
          nfeOutNum: '5084',
          nfeOutKey: nfeKey(5084),
          gravame: false,
          debts: false,
          stockCode: 'EST-PE-10877D',
          entProto: 'RENAVE-ENT-PE3994',
          saiProto: 'RENAVE-SAI-PE5084',
        },
      ];

      for (const v of vehicles) {
        await client.query(
          `INSERT INTO frotas.renave_stock_vehicles (
             id, empresa_id, vin_chassi, plate, renavam, brand, model, version,
             year_fab, year_model, color, odometer_km, crv_number, crv_type, crv_security_code,
             uf, stock_state, renave_annotation, aptitude_status, aptitude_notes, aptitude_checked_at,
             entry_title, seller_person_id, buyer_person_id, purchase_value_cents, prep_cost_cents,
             sale_value_cents, nfe_entry_number, nfe_entry_key, nfe_exit_number, nfe_exit_key,
             has_active_gravame, has_open_debts, renave_stock_code, renave_entry_protocol,
             renave_exit_protocol, new_crv_issued_at
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'DIGITAL',$14,
             'PE',$15,$16,$17,$18,NOW(),$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,
             $29,$30,$31,$32,$33,$34
           )
           ON CONFLICT (empresa_id, vin_chassi) DO NOTHING`,
          [
            v.id, EMPRESA_ID, v.vin, v.plate, v.renavam, v.brand, v.model, v.version,
            v.yf, v.ym, v.color, v.km, v.crv, v.sec,
            v.state, v.annot, v.apt, v.notes,
            v.title, v.seller, v.buyer, v.purchase, v.prep, v.sale,
            v.nfeInNum, v.nfeInKey, v.nfeOutNum, v.nfeOutKey,
            v.gravame, v.debts, v.stockCode, v.entProto, v.saiProto,
            v.state === 'BAIXADO_CRV_EMITIDO' ? new Date().toISOString() : null,
          ],
        );
      }

      const ops = [
        ['rop_pe_01', 'rnv_pe_01', 'seed_ent_pe_01', 'ENTRADA_USADO', 'COMPRA', 'CONFIRMADA', 14800000, '4012', nfeKey(4012), 'RENAVE-ENT-PE4012', 200, null],
        ['rop_pe_02', 'rnv_pe_02', 'seed_ent_pe_02', 'ENTRADA_USADO', 'COMPRA', 'CONFIRMADA', 13200000, '4015', nfeKey(4015), 'RENAVE-ENT-PE4015', 200, null],
        ['rop_pe_03', 'rnv_pe_02', 'seed_vinc_pe_02', 'MARCAR_ESTOQUE_VINCULADO', null, 'REJEITADA_COM_CRITICA', 0, null, null, 'DETRAN-PE-VINC-90', 422, 'Débito superveniente detectado no DETRAN-PE.'],
        ['rop_pe_04', 'rnv_pe_03', 'seed_sai_pe_03', 'SAIDA_VENDA', 'VENDA', 'CONFIRMADA', 13490000, '5091', nfeKey(5091), 'RENAVE-SAI-PE5091', 200, null],
        ['rop_pe_05', 'rnv_pe_04', 'seed_sai_pe_04', 'SAIDA_VENDA', 'VENDA', 'CONFIRMADA', 15650000, '5084', nfeKey(5084), 'RENAVE-SAI-PE5084', 200, null],
      ];
      for (const o of ops) {
        await client.query(
          `INSERT INTO frotas.renave_operations_queue
             (id, empresa_id, stock_vehicle_id, idempotency_key, operation_type, legal_title, status,
              operation_value_cents, nfe_number, nfe_key, protocol_id, http_status, error_message_user, operator_user_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'usr_seed_pe')
           ON CONFLICT (empresa_id, idempotency_key) DO NOTHING`,
          [o[0], EMPRESA_ID, o[1], o[2], o[3], o[4], o[5], o[6], o[7], o[8], o[9], o[10], o[11]],
        );
      }
    });
    console.log('SEED_RENAVE_PE_OK');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
