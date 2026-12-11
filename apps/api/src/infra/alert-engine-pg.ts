import crypto from 'node:crypto';
import { deadlineStatus } from '../../../../packages/shared-domain/src/fine-rules.ts';
import { appendWormEventTx } from './control-tower-pg.ts';
import { isOpenNicRiskStatus, toDeadline } from './control-tower-domain.ts';
import { withTenantContext, type PgPoolLike } from './tenant-schema.ts';
import { isEvolutionConfigured, sendWhatsappTextPg } from './whatsapp-evolution.ts';

export type AlertCategory = 'CNH' | 'CRLV_E' | 'ECNPJ_A1' | 'NIC_72H' | 'SNE_7D' | 'MAINT_DUE';
export type AlertSeverity = 'CRITICAL' | 'WARNING' | 'INFO';
export type AlertDispatchStatus = 'SENT' | 'QUEUED' | 'FAILED' | 'ACKNOWLEDGED';

export interface AlertRulesConfig {
  enabled: boolean;
  managerWhatsapp: string | null;
  notifyDriversWhatsapp: boolean;
  alertDaysTiers: number[];
  nicUrgentHours: number;
  checkIntervalMinutes: number;
  lastSweepAtIso: string | null;
}

export interface AlertDispatchItem {
  id: string;
  dedupKey: string;
  category: AlertCategory;
  severity: AlertSeverity;
  entityId: string;
  recipientRole: 'MANAGER' | 'DRIVER';
  recipientPhone: string | null;
  channel: 'WHATSAPP_EVOLUTION' | 'IN_APP_QUEUE';
  status: AlertDispatchStatus;
  messageText: string;
  errorDetail: string | null;
  createdAtIso: string;
}

export interface AlertCandidate {
  dedupKey: string;
  category: AlertCategory;
  severity: AlertSeverity;
  entityId: string;
  recipientRole: 'MANAGER' | 'DRIVER';
  recipientPhone: string | null;
  messageText: string;
}

const DEFAULT_CONFIG: AlertRulesConfig = {
  enabled: true,
  managerWhatsapp: null,
  notifyDriversWhatsapp: true,
  alertDaysTiers: [60, 30, 15, 7, 1],
  nicUrgentHours: 72,
  checkIntervalMinutes: 60,
  lastSweepAtIso: null,
};

function computeExpiryTier(daysRemaining: number, tiers: number[]): string | null {
  if (daysRemaining <= 0) return 'EXPIRED';
  const sorted = [...tiers].sort((a, b) => a - b);
  for (const t of sorted) {
    if (daysRemaining <= t) return `${t}D`;
  }
  return null;
}

export async function getAlertOverviewPg(pool: PgPoolLike, empresaId: number) {
  return withTenantContext(pool, empresaId, async (client) => {
    const [cfgRes, dispRes] = await Promise.all([
      client.query<{
        enabled: boolean;
        manager_whatsapp: string | null;
        notify_drivers_whatsapp: boolean;
        alert_days_tiers: number[];
        nic_urgent_hours: number;
        check_interval_minutes: number;
        last_sweep_at: string | null;
      }>(
        `SELECT enabled, manager_whatsapp, notify_drivers_whatsapp, alert_days_tiers,
                nic_urgent_hours, check_interval_minutes, last_sweep_at
           FROM frotas.alert_rules_config
          LIMIT 1`,
      ),
      client.query<{
        id: string;
        dedup_key: string;
        category: AlertCategory;
        severity: AlertSeverity;
        entity_id: string;
        recipient_role: 'MANAGER' | 'DRIVER';
        recipient_phone: string | null;
        channel: 'WHATSAPP_EVOLUTION' | 'IN_APP_QUEUE';
        status: AlertDispatchStatus;
        message_text: string;
        error_detail: string | null;
        created_at: string;
      }>(
        `SELECT id, dedup_key, category, severity, entity_id, recipient_role,
                recipient_phone, channel, status, message_text, error_detail, created_at
           FROM frotas.alert_dispatches
          ORDER BY created_at DESC
          LIMIT 80`,
      ),
    ]);

    const cfgRow = cfgRes.rows[0];
    const config: AlertRulesConfig = cfgRow
      ? {
          enabled: Boolean(cfgRow.enabled),
          managerWhatsapp: cfgRow.manager_whatsapp,
          notifyDriversWhatsapp: Boolean(cfgRow.notify_drivers_whatsapp),
          alertDaysTiers: Array.isArray(cfgRow.alert_days_tiers)
            ? cfgRow.alert_days_tiers.map(Number)
            : DEFAULT_CONFIG.alertDaysTiers,
          nicUrgentHours: Number(cfgRow.nic_urgent_hours ?? 72),
          checkIntervalMinutes: Number(cfgRow.check_interval_minutes ?? 60),
          lastSweepAtIso: cfgRow.last_sweep_at
            ? new Date(cfgRow.last_sweep_at).toISOString()
            : null,
        }
      : { ...DEFAULT_CONFIG };

    const dispatches: AlertDispatchItem[] = dispRes.rows.map((r) => ({
      id: r.id,
      dedupKey: r.dedup_key,
      category: r.category,
      severity: r.severity,
      entityId: r.entity_id,
      recipientRole: r.recipient_role,
      recipientPhone: r.recipient_phone,
      channel: r.channel,
      status: r.status,
      messageText: r.message_text,
      errorDetail: r.error_detail,
      createdAtIso: new Date(r.created_at).toISOString(),
    }));

    return {
      config,
      summary: {
        total: dispatches.length,
        sent: dispatches.filter((d) => d.status === 'SENT').length,
        queued: dispatches.filter((d) => d.status === 'QUEUED').length,
        critical: dispatches.filter((d) => d.severity === 'CRITICAL' && d.status !== 'ACKNOWLEDGED').length,
        acknowledged: dispatches.filter((d) => d.status === 'ACKNOWLEDGED').length,
      },
      dispatches,
    };
  });
}

export async function updateAlertConfigPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  input: Partial<AlertRulesConfig>,
): Promise<AlertRulesConfig> {
  return withTenantContext(pool, empresaId, async (client) => {
    const enabled = input.enabled !== false;
    const managerWhatsapp = input.managerWhatsapp?.replace(/\D/g, '').slice(0, 15) || null;
    const notifyDriversWhatsapp = input.notifyDriversWhatsapp !== false;
    const alertDaysTiers =
      Array.isArray(input.alertDaysTiers) && input.alertDaysTiers.length > 0
        ? input.alertDaysTiers.map((n) => Math.max(1, Math.round(Number(n))))
        : DEFAULT_CONFIG.alertDaysTiers;
    const nicUrgentHours = Math.max(1, Math.round(Number(input.nicUrgentHours ?? 72)));
    const checkIntervalMinutes = Math.max(5, Math.round(Number(input.checkIntervalMinutes ?? 60)));

    await client.query(
      `INSERT INTO frotas.alert_rules_config (
         empresa_id, enabled, manager_whatsapp, notify_drivers_whatsapp,
         alert_days_tiers, nic_urgent_hours, check_interval_minutes, updated_at
       ) VALUES ($1, $2, $3, $4, $5::int[], $6, $7, NOW())
       ON CONFLICT (empresa_id) DO UPDATE SET
         enabled = EXCLUDED.enabled,
         manager_whatsapp = EXCLUDED.manager_whatsapp,
         notify_drivers_whatsapp = EXCLUDED.notify_drivers_whatsapp,
         alert_days_tiers = EXCLUDED.alert_days_tiers,
         nic_urgent_hours = EXCLUDED.nic_urgent_hours,
         check_interval_minutes = EXCLUDED.check_interval_minutes,
         updated_at = NOW()`,
      [
        empresaId,
        enabled,
        managerWhatsapp,
        notifyDriversWhatsapp,
        alertDaysTiers,
        nicUrgentHours,
        checkIntervalMinutes,
      ],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'ALERT_CONFIG_UPDATED',
      entityType: 'alert_rules_config',
      entityId: String(empresaId),
      payload: {
        enabled,
        hasManagerWhatsapp: Boolean(managerWhatsapp),
        notifyDriversWhatsapp,
        nicUrgentHours,
        checkIntervalMinutes,
      },
    });

    return {
      enabled,
      managerWhatsapp,
      notifyDriversWhatsapp,
      alertDaysTiers,
      nicUrgentHours,
      checkIntervalMinutes,
      lastSweepAtIso: null,
    };
  });
}

export async function runAlertSweepForTenantPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  options?: { cnpjDigits?: string | undefined; dryRun?: boolean | undefined; nowMs?: number | undefined },
): Promise<{
  dryRun: boolean;
  detectedCount: number;
  newDispatchesCount: number;
  sentWhatsappCount: number;
  queuedCount: number;
  candidates: AlertCandidate[];
  /** A8: multas pendentes de indicacao sem prazo de fonte; ficam visiveis, nunca somem em silencio. */
  finesPrazoDesconhecido: number;
  finesPrazoAConfirmar: number;
}> {
  const nowMs = options?.nowMs ?? Date.now();
  const dryRun = Boolean(options?.dryRun);

  const scan = await withTenantContext(pool, empresaId, async (client) => {
    const [cfgRes, drvRes, vehRes, certRes, fineRes, maintRes, existingRes, canalRes] =
      await Promise.all([
        client.query<{
          enabled: boolean;
          manager_whatsapp: string | null;
          notify_drivers_whatsapp: boolean;
          alert_days_tiers: number[];
          nic_urgent_hours: number;
        }>(
          `SELECT enabled, manager_whatsapp, notify_drivers_whatsapp, alert_days_tiers, nic_urgent_hours
             FROM frotas.alert_rules_config LIMIT 1`,
        ),
        client.query<{ id: string; name: string; cnh_expires_at: string; phone_whatsapp: string | null }>(
          `SELECT id, name, cnh_expires_at, phone_whatsapp FROM frotas.drivers WHERE status = 'ACTIVE'`,
        ),
        client.query<{ id: string; plate: string; crlv_expires_at: string | null; crlv_expires_at_source: string | null }>(
          `SELECT id, plate, crlv_expires_at, crlv_expires_at_source FROM frotas.vehicles WHERE status = 'ACTIVE' AND crlv_expires_at IS NOT NULL`,
        ),
        client.query<{ id: string; subject_cnpj: string; valid_to: string }>(
          `SELECT id, subject_cnpj, valid_to FROM frotas.certificates_a1 WHERE status = 'ACTIVE'`,
        ),
        client.query<{
          id: string;
          plate: string;
          ait_number: string;
          driver_id_deadline: string | null;
          driver_id_deadline_source: string | null;
          sne_deadline: string | null;
          sne_deadline_source: string | null;
          driver_id_pending: boolean;
          status: string;
        }>(
          `SELECT id, plate, ait_number, driver_id_deadline, driver_id_deadline_source,
                  sne_deadline, sne_deadline_source, driver_id_pending, status
             FROM frotas.traffic_fines
            WHERE status IN ('OPEN', 'UNMATCHED_PLATE', 'DRIVER_NOMINATED')`,
        ),
        client.query<{ id: string; vehicle_id: string; description: string; next_due_date: string }>(
          `SELECT id, vehicle_id, description, next_due_date
             FROM frotas.maintenance_orders
            WHERE status IN ('OPEN', 'IN_PROGRESS') AND next_due_date IS NOT NULL`,
        ),
        client.query<{ dedup_key: string }>('SELECT dedup_key FROM frotas.alert_dispatches'),
        client.query<{ status: string }>(
          `SELECT status FROM frotas.wpp_canal WHERE status = 'conectado' LIMIT 1`,
        ),
      ]);

    const cfg = cfgRes.rows[0];
    const tiers = Array.isArray(cfg?.alert_days_tiers)
      ? cfg.alert_days_tiers.map(Number)
      : DEFAULT_CONFIG.alertDaysTiers;
    const managerPhone = cfg?.manager_whatsapp ?? null;
    const nicUrgentHours = Number(cfg?.nic_urgent_hours ?? 72);
    const existingKeys = new Set(existingRes.rows.map((r) => r.dedup_key));
    const canalConectado = canalRes.rows.length > 0;

    const candidates: AlertCandidate[] = [];

    // 1. CNH vencendo / vencida
    for (const d of drvRes.rows) {
      const days = Math.ceil((new Date(d.cnh_expires_at).getTime() - nowMs) / 86_400_000);
      const tier = computeExpiryTier(days, tiers);
      if (tier) {
        const dedupKey = `CNH:${d.id}:${tier}`;
        if (!existingKeys.has(dedupKey)) {
          candidates.push({
            dedupKey,
            category: 'CNH',
            severity: days <= 7 ? 'CRITICAL' : 'WARNING',
            entityId: d.id,
            recipientRole: 'MANAGER',
            recipientPhone: managerPhone,
            messageText:
              days <= 0
                ? `[SoftHam Frotas 360] ALERTA CRÍTICO: CNH do motorista ${d.name} VENCIDA há ${Math.abs(days)}d.`
                : `[SoftHam Frotas 360] CNH do motorista ${d.name} vence em ${days} dia(s) (${tier}).`,
          });
        }
      }
    }

    // 2. CRLV-e vencendo / vencido
    for (const v of vehRes.rows) {
      if (!v.crlv_expires_at) continue;
      // M3: so a validade com origem (NOTIFICACAO/INFORMADO) gera alerta de vencimento; LEGADO_PADRAO e origem nula (valor
      // padrao antigo) viram um unico aviso "a confirmar", nunca "vence em N dias" nem "VENCIDO".
      if (v.crlv_expires_at_source !== 'NOTIFICACAO' && v.crlv_expires_at_source !== 'INFORMADO') {
        const dedupKey = `CRLV_E:${v.id}:A_CONFIRMAR`;
        if (!existingKeys.has(dedupKey)) {
          candidates.push({
            dedupKey,
            category: 'CRLV_E',
            severity: 'WARNING',
            entityId: v.id,
            recipientRole: 'MANAGER',
            recipientPhone: managerPhone,
            messageText: `[SoftHam Frotas 360] Validade do CRLV-e da placa ${v.plate} a confirmar (valor padrão antigo, sem origem). Informe a data do documento.`,
          });
        }
        continue;
      }
      const days = Math.ceil((new Date(v.crlv_expires_at).getTime() - nowMs) / 86_400_000);
      const tier = computeExpiryTier(days, tiers);
      if (tier) {
        const dedupKey = `CRLV_E:${v.id}:${tier}`;
        if (!existingKeys.has(dedupKey)) {
          candidates.push({
            dedupKey,
            category: 'CRLV_E',
            severity: days <= 7 ? 'CRITICAL' : 'WARNING',
            entityId: v.id,
            recipientRole: 'MANAGER',
            recipientPhone: managerPhone,
            messageText:
              days <= 0
                ? `[SoftHam Frotas 360] ALERTA CRÍTICO: CRLV-e da placa ${v.plate} VENCIDO (risco remoção Art. 230 V CTB).`
                : `[SoftHam Frotas 360] CRLV-e da placa ${v.plate} vence em ${days} dia(s) (${tier}).`,
          });
        }
      }
    }

    // 3. e-CNPJ A1 (Art. 30 CONTRAN)
    for (const c of certRes.rows) {
      const days = Math.ceil((new Date(c.valid_to).getTime() - nowMs) / 86_400_000);
      const tier = computeExpiryTier(days, tiers);
      if (tier) {
        const dedupKey = `ECNPJ_A1:${c.id}:${tier}`;
        if (!existingKeys.has(dedupKey)) {
          candidates.push({
            dedupKey,
            category: 'ECNPJ_A1',
            severity: days <= 15 ? 'CRITICAL' : 'WARNING',
            entityId: c.id,
            recipientRole: 'MANAGER',
            recipientPhone: managerPhone,
            messageText:
              days <= 0
                ? `[SoftHam Frotas 360] BLOQUEIO ART. 30 CONTRAN: Certificado e-CNPJ A1 (${c.subject_cnpj}) VENCIDO.`
                : `[SoftHam Frotas 360] Certificado e-CNPJ A1 (${c.subject_cnpj}) vence em ${days} dia(s) (${tier}).`,
          });
        }
      }
    }

    // 4. Multas — Prazo NIC 72h e SNE 7d
    const finesSemPrazo: string[] = [];
    const finesPrazoAConfirmar: string[] = [];
    for (const f of fineRes.rows) {
      // A8/R-118: prazo nulo ou sem origem nunca some em silencio; LEGADO_PADRAO nao gera contagem de horas
      // I6: risco NIC aberto = definicao unica (status OPEN/UNMATCHED_PLATE); driver_id_pending nao decide mais sozinho
      const nicOpen = isOpenNicRiskStatus(f.status);
      if (nicOpen) {
        const st = deadlineStatus(toDeadline(f.driver_id_deadline, f.driver_id_deadline_source), nowMs).state;
        if (st === 'DESCONHECIDO') finesSemPrazo.push(f.id);
        else if (st === 'A_CONFIRMAR') finesPrazoAConfirmar.push(f.id);
      }
      const nicSourceOk = f.driver_id_deadline_source === 'NOTIFICACAO' || f.driver_id_deadline_source === 'INFORMADO';
      const sneSourceOk = f.sne_deadline_source === 'NOTIFICACAO' || f.sne_deadline_source === 'INFORMADO';
      if (nicOpen && f.driver_id_deadline && nicSourceOk) {
        const deadlineMs = new Date(f.driver_id_deadline).getTime();
        const hours = Math.ceil((deadlineMs - nowMs) / 3_600_000);
        // M3: vencido e urgente sao coisas diferentes; vencido nunca vira "0h restantes"
        const expired = deadlineMs <= nowMs;
        if (expired || hours <= nicUrgentHours) {
          const dedupKey = `NIC_72H:${f.id}:${expired ? 'EXPIRED' : 'URGENT'}`;
          if (!existingKeys.has(dedupKey)) {
            candidates.push({
              dedupKey,
              category: 'NIC_72H',
              severity: 'CRITICAL',
              entityId: f.id,
              recipientRole: 'MANAGER',
              recipientPhone: managerPhone,
              messageText: expired
                ? `[SoftHam Frotas 360] VENCIDO NIC: o prazo para indicar o condutor da placa ${f.plate} (AIT ${f.ait_number}) VENCEU.`
                : `[SoftHam Frotas 360] URGENTE NIC: Placa ${f.plate} (AIT ${f.ait_number}) com ${hours}h restantes para indicação de condutor.`,
            });
          }
        }
      }
      if (f.sne_deadline && sneSourceOk) {
        const days = Math.ceil((new Date(f.sne_deadline).getTime() - nowMs) / 86_400_000);
        if (days >= 0 && days <= 7) {
          const dedupKey = `SNE_7D:${f.id}:7D`;
          if (!existingKeys.has(dedupKey)) {
            candidates.push({
              dedupKey,
              category: 'SNE_7D',
              severity: 'WARNING',
              entityId: f.id,
              recipientRole: 'MANAGER',
              recipientPhone: managerPhone,
              messageText: `[SoftHam Frotas 360] Prazo SNE 40% da placa ${f.plate} (AIT ${f.ait_number}) vence em ${days} dia(s).`,
            });
          }
        }
      }
    }

    // 5. Manutencoes preventivas vencendo em <= 7d
    for (const m of maintRes.rows) {
      const days = Math.ceil((new Date(m.next_due_date).getTime() - nowMs) / 86_400_000);
      if (days <= 7) {
        const dedupKey = `MAINT_DUE:${m.id}:${days <= 0 ? 'EXPIRED' : '7D'}`;
        if (!existingKeys.has(dedupKey)) {
          candidates.push({
            dedupKey,
            category: 'MAINT_DUE',
            severity: days <= 0 ? 'CRITICAL' : 'WARNING',
            entityId: m.id,
            recipientRole: 'MANAGER',
            recipientPhone: managerPhone,
            messageText: `[SoftHam Frotas 360] Manutenção preventiva (${m.description}) prevista para ${days <= 0 ? 'HOJE/ATRASADA' : `daqui ${days}d`}.`,
          });
        }
      }
    }

    return { candidates, canalConectado, finesSemPrazo, finesPrazoAConfirmar };
  });

  if (dryRun) {
    return {
      dryRun: true,
      detectedCount: scan.candidates.length,
      newDispatchesCount: 0,
      sentWhatsappCount: 0,
      queuedCount: 0,
      candidates: scan.candidates,
      finesPrazoDesconhecido: scan.finesSemPrazo.length,
      finesPrazoAConfirmar: scan.finesPrazoAConfirmar.length,
    };
  }

  let newDispatchesCount = 0;
  let sentWhatsappCount = 0;
  let queuedCount = 0;

  for (const item of scan.candidates) {
    let channel: 'WHATSAPP_EVOLUTION' | 'IN_APP_QUEUE' = 'IN_APP_QUEUE';
    let status: AlertDispatchStatus = 'QUEUED';
    let errorDetail: string | null = null;

    if (
      scan.canalConectado &&
      options?.cnpjDigits &&
      item.recipientPhone &&
      isEvolutionConfigured()
    ) {
      channel = 'WHATSAPP_EVOLUTION';
      try {
        await sendWhatsappTextPg(pool, empresaId, actorUserId, options.cnpjDigits, {
          number: item.recipientPhone,
          text: item.messageText,
        });
        status = 'SENT';
        sentWhatsappCount += 1;
      } catch (err) {
        status = 'FAILED';
        errorDetail = err instanceof Error ? err.message : 'Falha no envio WhatsApp.';
      }
    } else {
      queuedCount += 1;
    }

    await withTenantContext(pool, empresaId, async (client) => {
      const ins = await client.query<{ id: string }>(
        `INSERT INTO frotas.alert_dispatches (
           id, empresa_id, dedup_key, category, severity, entity_id,
           recipient_role, recipient_phone, channel, status, message_text, error_detail
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (empresa_id, dedup_key) DO NOTHING
         RETURNING id`,
        [
          `alt_${crypto.randomUUID().slice(0, 12)}`,
          empresaId,
          item.dedupKey,
          item.category,
          item.severity,
          item.entityId,
          item.recipientRole,
          item.recipientPhone,
          channel,
          status,
          item.messageText,
          errorDetail,
        ],
      );
      if (ins.rows.length > 0) newDispatchesCount += 1;
    });
  }

  await withTenantContext(pool, empresaId, async (client) => {
    await client.query(
      `INSERT INTO frotas.alert_rules_config (empresa_id, last_sweep_at, updated_at)
       VALUES ($1, NOW(), NOW())
       ON CONFLICT (empresa_id) DO UPDATE SET last_sweep_at = NOW(), updated_at = NOW()`,
      [empresaId],
    );

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'ALERT_SWEEP_EXECUTED',
      entityType: 'alert_engine',
      entityId: String(empresaId),
      payload: {
        detectedCount: scan.candidates.length,
        newDispatchesCount,
        sentWhatsappCount,
        queuedCount,
        finesPrazoDesconhecido: scan.finesSemPrazo.length,
        finesPrazoAConfirmar: scan.finesPrazoAConfirmar.length,
      },
    });
  });

  return {
    dryRun: false,
    detectedCount: scan.candidates.length,
    newDispatchesCount,
    sentWhatsappCount,
    queuedCount,
    candidates: scan.candidates,
    finesPrazoDesconhecido: scan.finesSemPrazo.length,
    finesPrazoAConfirmar: scan.finesPrazoAConfirmar.length,
  };
}

export async function acknowledgeAlertDispatchPg(
  pool: PgPoolLike,
  empresaId: number,
  actorUserId: string,
  alertId: string,
): Promise<{ id: string; status: 'ACKNOWLEDGED' }> {
  return withTenantContext(pool, empresaId, async (client) => {
    const res = await client.query<{ id: string }>(
      `UPDATE frotas.alert_dispatches
          SET status = 'ACKNOWLEDGED'
        WHERE id = $1
        RETURNING id`,
      [alertId],
    );
    if (!res.rows[0]) throw new Error('Alerta nao encontrado neste tenant.');

    await appendWormEventTx(client, empresaId, {
      actorUserId,
      action: 'ALERT_ACKNOWLEDGED',
      entityType: 'alert_dispatch',
      entityId: alertId,
      payload: { id: alertId },
    });

    return { id: alertId, status: 'ACKNOWLEDGED' };
  });
}

export function startAlertScheduler(pools: { masterPool: PgPoolLike; appPool: PgPoolLike }) {
  const intervalMs = 15 * 60_000;
  const timer = setInterval(async () => {
    try {
      const empRes = await pools.masterPool.query<{ id: number; cnpj: string }>(
        `SELECT id, cnpj
           FROM public.empresas
          WHERE db_nome = 'renave'
            AND UPPER(COALESCE(ativo, 'S')) = 'S'
            AND UPPER(COALESCE(bloqueio_ativo, 'N')) <> 'S'`,
      );
      for (const emp of empRes.rows) {
        const overview = await getAlertOverviewPg(pools.appPool, emp.id).catch(() => null);
        if (!overview || !overview.config.enabled) continue;
        const lastMs = overview.config.lastSweepAtIso
          ? new Date(overview.config.lastSweepAtIso).getTime()
          : 0;
        const dueMs = overview.config.checkIntervalMinutes * 60_000;
        if (Date.now() - lastMs >= dueMs) {
          await runAlertSweepForTenantPg(pools.appPool, emp.id, 'system:alert-worker', {
            cnpjDigits: emp.cnpj,
            dryRun: false,
          }).catch(() => {});
        }
      }
    } catch {
      // Silencioso: nunca derruba o processo da API
    }
  }, intervalMs);

  timer.unref();
  return timer;
}
