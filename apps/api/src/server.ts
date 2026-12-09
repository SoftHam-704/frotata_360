import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_SALE_NOTIFICATION_DAYS,
  UF_CAPABILITIES_2026,
  decideDemobilizationTrack,
  type BrazilianUf,
} from '../../../packages/shared-domain/src/uf-capabilities.ts';
import { calculateFleetRiskAndSavings } from '../../../packages/shared-domain/src/roi-engine.ts';
import {
  normalizeCnpj,
  normalizeCpf,
  normalizePlate,
  normalizeRenavam,
} from '../../../packages/shared-domain/src/value-objects/br-identifiers.ts';
import {
  signAuthToken,
  verifyAuthToken,
  verifyPassword,
  verifyWebhookHmac,
  type AuthTokenPayload,
} from './infra/security.ts';
import type { FrotasStore } from './infra/store.ts';
import { getClockHealthSummary } from './infra/ntp-health.ts';
import { askIrisPhaseA, getIrisPhaseAHealth } from './infra/iris-phase-a.ts';
import {
  AuthServiceError,
  changePasswordPg,
  createUserPg,
  deleteUserPg,
  listUsersPg,
  loginByCnpjAndNamePg,
  normalizeLoginPart,
  updateUserPg,
} from './infra/auth-service.ts';
import {
  confirmDriverNominationPg,
  contestDriverNominationPg,
  createDriverPg,
  createFinePg,
  createVehiclePg,
  deleteDriverPg,
  deleteFinePg,
  deleteVehiclePg,
  dispatchZeroAppLinkPg,
  getControlTowerOverviewPg,
  updateDriverPg,
  updateFinePg,
  updateVehiclePg,
} from './infra/control-tower-pg.ts';
import { TenantAccessError, withTenantContext, type PgPoolLike } from './infra/tenant-schema.ts';
import {
  connectWhatsappQrPg,
  disconnectWhatsappPg,
  getWhatsappStatusPg,
  handleEvolutionWebhookPg,
  resolveAuthorizedInstanceName,
  sendWhatsappTextPg,
  validateEvolutionWebhookSecret,
} from './infra/whatsapp-evolution.ts';
import {
  CertificateComplianceError,
  getSerproHomologReadinessPg,
  listCertificatesA1RlsPg,
  revokeCertificateA1RlsPg,
  simulateSerproWebhookPg,
  uploadCertificateA1RlsPg,
} from './infra/certificate-vault.ts';
import {
  createDemobilizationCasePg,
  getAuditTrailWithVerificationPg,
  listDemobilizationCasesPg,
  updateDemobilizationCaseStatusPg,
  type DemobilizationCaseStatus,
} from './infra/demobilization-audit-pg.ts';
import {
  PublicZeroAppError,
  decidePublicNominationPg,
  getPublicNominationPreviewPg,
} from './infra/public-zero-app-pg.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_PUBLIC_DIR = path.resolve(__dirname, '../../web/public');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readRawBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 1024 * 1024) {
      throw new Error('Payload excede o limite de 1 MB.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const raw = await readRawBody(req);
  if (!raw.trim()) return {} as T;
  return JSON.parse(raw) as T;
}

function daysUntil(isoDate: string): number {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

function getCnhStatus(expiresAtIso: string): 'VALIDA' | 'VENCENDO_30D' | 'VENCIDA' {
  const days = daysUntil(expiresAtIso);
  if (days < 0) return 'VENCIDA';
  if (days <= 30) return 'VENCENDO_30D';
  return 'VALIDA';
}

function extractAuth(req: IncomingMessage): AuthTokenPayload | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return verifyAuthToken(token);
}

function serveStaticFile(urlPath: string, res: ServerResponse): boolean {
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath;
  const normalized = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(WEB_PUBLIC_DIR, normalized);
  if (!fullPath.startsWith(WEB_PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return false;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

export interface FrotasServerOptions {
  authPools?: {
    masterPool: PgPoolLike;
    appPool: PgPoolLike;
    dbRoleName?: string;
  };
}

export function createFrotasServer(
  store: FrotasStore,
  options?: FrotasServerOptions,
): http.Server {
  return http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const parsedUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const pathname = parsedUrl.pathname;

      if (method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Efrotas-Signature',
        });
        res.end();
        return;
      }

      if (method === 'GET' && pathname === '/health') {
        const audit = store.verifyAuditChain('tnt_softham_demo');
        sendJson(res, 200, {
          status: 'ok',
          service: 'softham-frotas-360-api',
          hostingProvider: process.env.HOSTING_PROVIDER ?? 'hostinger-nuvion',
          region: process.env.APP_REGION ?? 'br-sp',
          storageMode: process.env.STORAGE_MODE ?? 'local-file',
          authBackend: options?.authPools ? 'postgres-rls' : 'local-demo',
          dbRole: options?.authPools?.dbRoleName ?? null,
          tenantStrategy: 'single-schema-rls-force',
          targetDatabase: process.env.DB_NAME ?? 'renave',
          targetSchema: 'frotas',
          clock: getClockHealthSummary(),
          iris: getIrisPhaseAHealth(),
          renaveActiveUfsLoaded: Object.values(UF_CAPABILITIES_2026).filter(
            (u) => u.renaveUsedStatus === 'ACTIVE',
          ).length,
          totalUfsLoaded: Object.keys(UF_CAPABILITIES_2026).length,
          auditChainValid: audit.valid,
          timestampIso: new Date().toISOString(),
        });
        return;
      }

      // Login multi-tenant: padrao oficial Alvenar (CNPJ + Nome + Sobrenome + Senha) + retrocompatibilidade email/password
      if (method === 'POST' && pathname === '/api/v1/auth/login') {
        const body = await readJsonBody<{
          cnpj?: string;
          nome?: string;
          sobrenome?: string;
          senha?: string;
          email?: string;
          password?: string;
        }>(req);

        if (options?.authPools) {
          if (!body.cnpj || !body.nome || !body.sobrenome || !body.senha) {
            sendJson(res, 400, { error: 'Informe CNPJ, nome, sobrenome e senha.' });
            return;
          }
          const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
          const ipAddress = forwarded || req.socket.remoteAddress || '127.0.0.1';
          try {
            const pgAuth = await loginByCnpjAndNamePg({
              masterPool: options.authPools.masterPool,
              appPool: options.authPools.appPool,
              cnpj: body.cnpj,
              nome: body.nome,
              sobrenome: body.sobrenome,
              senha: body.senha,
              ipAddress,
            });
            sendJson(res, 200, {
              accessToken: pgAuth.accessToken,
              user: {
                id: pgAuth.user.id,
                name: `${pgAuth.user.nome} ${pgAuth.user.sobrenome}`,
                nome: pgAuth.user.nome,
                sobrenome: pgAuth.user.sobrenome,
                email: pgAuth.user.email,
                role: pgAuth.user.role,
                tenantId: String(pgAuth.tenant.empresaId),
                tenantName: pgAuth.tenant.razaoSocial,
                cnpj: pgAuth.tenant.cnpj,
                deveTrocarSenha: pgAuth.user.deveTrocarSenha,
              },
            });
            return;
          } catch (authErr) {
            if (authErr instanceof AuthServiceError) {
              const code = authErr.code === 'TOO_MANY_ATTEMPTS' ? 429 : 401;
              sendJson(res, code, { error: authErr.message, code: authErr.code });
              return;
            }
            if (authErr instanceof TenantAccessError) {
              if (authErr.code === 'INVALID_CNPJ') {
                sendJson(res, 400, { error: authErr.message, code: authErr.code });
                return;
              }
              if (authErr.code === 'TENANT_INACTIVE' || authErr.code === 'TENANT_BLOCKED') {
                sendJson(res, 403, {
                  error: 'Empresa inativa ou bloqueada. Contate o suporte SoftHam.',
                  code: authErr.code,
                });
                return;
              }
              sendJson(res, 401, { error: 'CNPJ, nome, sobrenome ou senha invalidos.' });
              return;
            }
            throw authErr;
          }
        }

        let user = null;
        if (body.cnpj && body.nome && body.sobrenome && body.senha) {
          const cleanCnpj = body.cnpj.replace(/\D/g, '');
          const demoEntities = store.listLegalEntities('tnt_softham_demo');
          const cnpjMatches = demoEntities.some((e) => e.cnpj.replace(/\D/g, '') === cleanCnpj);
          const candidate = store.findUserByEmail('admin@frotas360.local');
          const fullNorm = normalizeLoginPart(`${body.nome} ${body.sobrenome}`);
          const demoMatchesName =
            fullNorm === 'gestor frota' ||
            fullNorm === 'admin demo' ||
            (candidate ? normalizeLoginPart(candidate.name).includes(normalizeLoginPart(body.nome)) : false);
          if (cnpjMatches && demoMatchesName && candidate && verifyPassword(body.senha, candidate.passwordHash)) {
            user = candidate;
          }
        } else if (body.email && body.password) {
          const candidate = store.findUserByEmail(body.email);
          if (candidate && verifyPassword(body.password, candidate.passwordHash)) {
            user = candidate;
          }
        } else {
          sendJson(res, 400, { error: 'Informe CNPJ, nome, sobrenome e senha.' });
          return;
        }

        if (!user) {
          sendJson(res, 401, { error: 'CNPJ, nome, sobrenome ou senha invalidos.' });
          return;
        }
        const tenant = store.getTenant(user.tenantId);
        const token = signAuthToken({
          sub: user.id,
          tenantId: user.tenantId,
          role: user.role,
          email: user.email,
          name: user.name,
        });
        sendJson(res, 200, {
          accessToken: token,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            tenantId: user.tenantId,
            tenantName: tenant?.name ?? user.tenantId,
          },
        });
        return;
      }

      // Webhook SERPRO e-Frotas (ingestao rapida <1s + idempotencia por eventId)
      if (method === 'POST' && pathname === '/api/v1/webhooks/efrotas') {
        const rawBody = await readRawBody(req);
        const webhookSecret = process.env.SERPRO_EFROTAS_WEBHOOK_SECRET;
        const signatureHeader = String(req.headers['x-efrotas-signature'] ?? '');
        if (webhookSecret && signatureHeader) {
          if (!verifyWebhookHmac(rawBody, signatureHeader, webhookSecret)) {
            sendJson(res, 401, { error: 'Assinatura HMAC do webhook invalida.' });
            return;
          }
        }

        const payload = JSON.parse(rawBody || '{}') as {
          eventId?: string;
          tenantId?: string;
          plate?: string;
          aitNumber?: string;
          issuingAgency?: string;
          infractionCode?: string;
          description?: string;
          originalAmountCents?: number;
          sneDeadlineDays?: number;
          driverIdDeadlineDays?: number;
        };

        if (!payload.eventId || !payload.plate || !payload.aitNumber) {
          sendJson(res, 400, { error: 'Campos obrigatorios no webhook: eventId, plate e aitNumber.' });
          return;
        }

        if (store.hasProcessedWebhook(payload.eventId)) {
          sendJson(res, 202, {
            accepted: true,
            duplicate: true,
            eventId: payload.eventId,
            message: 'Evento ja processado anteriormente (idempotente).',
          });
          return;
        }

        const tenantId = payload.tenantId ?? 'tnt_softham_demo';
        const normalizedPlate = normalizePlate(payload.plate);
        const vehicle = store.findVehicleByPlate(tenantId, normalizedPlate);
        if (!vehicle) {
          sendJson(res, 404, { error: `Placa ${normalizedPlate} nao cadastrada neste tenant.` });
          return;
        }

        const now = Date.now();
        const sneDays = payload.sneDeadlineDays ?? 5;
        const drvDays = payload.driverIdDeadlineDays ?? 7;

        const createdFine = store.createFine(
          {
            tenantId,
            vehicleId: vehicle.id,
            plate: vehicle.plate,
            aitNumber: payload.aitNumber,
            issuingAgency: payload.issuingAgency ?? 'SERPRO e-Frotas / Orgao Autuador',
            infractionCode: payload.infractionCode ?? '745-50',
            description: payload.description ?? 'Autuacao recebida via push SERPRO e-Frotas',
            infractionDateIso: new Date(now).toISOString(),
            sneDeadlineIso: new Date(now + sneDays * 86400000).toISOString(),
            driverIdDeadlineIso: new Date(now + drvDays * 86400000).toISOString(),
            originalAmountCents: payload.originalAmountCents ?? 19523,
            sneDiscount40Eligible: true,
            driverIdentificationPending: true,
            nominatedDriverId: null,
            nominatedDriverName: null,
            status: 'OPEN',
            paidAmountCents: null,
            paidAtIso: null,
            source: 'EFROTAS_WEBHOOK',
            externalEventId: payload.eventId,
          },
          'webhook:efrotas',
        );

        sendJson(res, 202, {
          accepted: true,
          duplicate: false,
          eventId: payload.eventId,
          fineId: createdFine.id,
          plate: createdFine.plate,
        });
        return;
      }

      // Webhook Evolution API (padrao RepOne: responde 200 imediatamente, valida secret e filtra db_nome='renave')
      if (method === 'POST' && pathname === '/api/v1/webhooks/evolution') {
        const body = await readJsonBody<{
          event?: string;
          instance?: string;
          data?: Record<string, unknown>;
        }>(req);
        sendJson(res, 200, { received: true });

        if (!validateEvolutionWebhookSecret(req.headers, parsedUrl.searchParams.get('token'))) {
          return;
        }
        if (options?.authPools) {
          const { masterPool, appPool } = options.authPools;
          setImmediate(() => {
            handleEvolutionWebhookPg(masterPool, appPool, body).catch(() => {});
          });
        }
        return;
      }

      // Rotas publicas Zero-App do Motorista (sem login JWT; isolamento 100% RLS+FORCE via prefixo empresaId + SHA-256)
      const publicGetMatch = pathname.match(/^\/api\/v1\/public\/m\/([^/]+)$/);
      if (method === 'GET' && publicGetMatch) {
        if (!options?.authPools) {
          sendJson(res, 503, { error: 'Modo PostgreSQL indisponivel para link publico.' });
          return;
        }
        const preview = await getPublicNominationPreviewPg(
          options.authPools.appPool,
          decodeURIComponent(publicGetMatch[1]),
        );
        sendJson(res, 200, preview);
        return;
      }

      const publicDecideMatch = pathname.match(/^\/api\/v1\/public\/m\/([^/]+)\/decide$/);
      if (method === 'POST' && publicDecideMatch) {
        if (!options?.authPools) {
          sendJson(res, 503, { error: 'Modo PostgreSQL indisponivel para link publico.' });
          return;
        }
        const body = await readJsonBody<{
          decision?: 'ACCEPTED' | 'CONTESTED';
          cpfLast4?: string;
          contestReason?: string;
        }>(req);
        if (body.decision !== 'ACCEPTED' && body.decision !== 'CONTESTED') {
          sendJson(res, 400, { error: 'Informe decision: ACCEPTED ou CONTESTED.' });
          return;
        }
        const userAgent = String(req.headers['user-agent'] ?? 'unknown');
        const result = await decidePublicNominationPg(
          options.authPools.appPool,
          decodeURIComponent(publicDecideMatch[1]),
          {
            decision: body.decision,
            cpfLast4: body.cpfLast4,
            contestReason: body.contestReason,
            ipAddress: clientIp,
            userAgent,
          },
        );
        sendJson(res, 200, result);
        return;
      }

      // Rotas protegidas por JWT (tenantId sempre extraido do token)
      if (pathname.startsWith('/api/v1/')) {
        const auth = extractAuth(req);
        if (!auth) {
          sendJson(res, 401, { error: 'Autenticacao obrigatoria. Envie Bearer token.' });
          return;
        }

        const tenantId = auth.tenantId;
        const pgEmpresaId =
          options?.authPools &&
          Number.isInteger(Number(tenantId)) &&
          Number(tenantId) > 0
            ? Number(tenantId)
            : null;
        const clientIp =
          String(req.headers['x-forwarded-for'] ?? '')
            .split(',')[0]
            .trim() ||
          req.socket.remoteAddress ||
          '127.0.0.1';

        if (method === 'GET' && pathname === '/api/v1/auth/me') {
          const tenant = store.getTenant(tenantId);
          sendJson(res, 200, {
            id: auth.sub,
            name: auth.name,
            email: auth.email,
            role: auth.role,
            tenantId,
            tenantName: auth.tenantName ?? tenant?.name ?? tenantId,
            cnpj: auth.cnpj ?? null,
          });
          return;
        }

        // Rotas reais PostgreSQL (RLS+FORCE via frotas_app)
        if (pgEmpresaId !== null && options?.authPools) {
          const { appPool } = options.authPools;

          if (method === 'GET' && pathname === '/api/v1/control-tower/overview') {
            const overview = await getControlTowerOverviewPg(appPool, pgEmpresaId);
            sendJson(res, 200, overview);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/vehicles') {
            const overview = await getControlTowerOverviewPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items: overview.vehicles });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/vehicles') {
            const body = await readJsonBody<{
              legalEntityId?: string;
              plate?: string;
              renavam?: string;
              uf?: BrazilianUf;
              modelName?: string;
              brandModel?: string;
              crlvExpiresAt?: string | null;
              hasActiveGravame?: boolean;
            }>(req);
            if (!body.plate || !body.renavam || !body.uf) {
              sendJson(res, 400, { error: 'Campos obrigatorios: plate, renavam e uf.' });
              return;
            }
            const created = await createVehiclePg(appPool, pgEmpresaId, auth.sub, {
              legalEntityId: body.legalEntityId,
              plate: body.plate,
              renavam: body.renavam,
              uf: body.uf,
              modelName: body.modelName ?? body.brandModel,
              crlvExpiresAt: body.crlvExpiresAt,
              hasActiveGravame: body.hasActiveGravame,
            });
            sendJson(res, 201, created);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/drivers') {
            const overview = await getControlTowerOverviewPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items: overview.drivers });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/drivers') {
            const body = await readJsonBody<{
              name?: string;
              cpf?: string;
              cnhNumber?: string;
              cnhCategory?: string;
              cnhExpiresAt?: string;
              cnhExpiresAtIso?: string;
              phoneWhatsapp?: string;
              phone?: string;
            }>(req);
            const cnhExp = body.cnhExpiresAt ?? body.cnhExpiresAtIso;
            if (!body.name || !body.cpf || !body.cnhNumber || !cnhExp) {
              sendJson(res, 400, {
                error: 'Campos obrigatorios: name, cpf, cnhNumber e cnhExpiresAt.',
              });
              return;
            }
            const created = await createDriverPg(appPool, pgEmpresaId, auth.sub, {
              name: body.name,
              cpf: body.cpf,
              cnhNumber: body.cnhNumber,
              cnhCategory: body.cnhCategory,
              cnhExpiresAt: cnhExp,
              phoneWhatsapp: body.phoneWhatsapp ?? body.phone,
            });
            sendJson(res, 201, created);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/fines') {
            const overview = await getControlTowerOverviewPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items: overview.infractions });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/fines') {
            const body = await readJsonBody<{
              plate?: string;
              aitNumber?: string;
              issuingAgency?: string;
              infractionCode?: string;
              description?: string;
              originalAmountCents?: number;
              driverId?: string | null;
              infractionDateIso?: string;
              sneDeadlineIso?: string;
              driverIdDeadlineIso?: string;
            }>(req);
            if (!body.plate || !body.aitNumber || !body.description || body.originalAmountCents === undefined) {
              sendJson(res, 400, {
                error: 'Campos obrigatorios: plate, aitNumber, description e originalAmountCents.',
              });
              return;
            }
            const created = await createFinePg(appPool, pgEmpresaId, auth.sub, {
              plate: body.plate,
              aitNumber: body.aitNumber,
              issuingAgency: body.issuingAgency,
              infractionCode: body.infractionCode,
              description: body.description,
              originalAmountCents: Number(body.originalAmountCents),
              driverId: body.driverId,
              infractionDateIso: body.infractionDateIso,
              sneDeadlineIso: body.sneDeadlineIso,
              driverIdDeadlineIso: body.driverIdDeadlineIso,
            });
            sendJson(res, 201, created);
            return;
          }

          const dispatchMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/dispatch-link$/);
          if (method === 'POST' && dispatchMatch) {
            const result = await dispatchZeroAppLinkPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              dispatchMatch[1],
              { cnpjDigits: auth.cnpj },
            );
            sendJson(res, 200, result);
            return;
          }

          const confirmMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/confirm-indication$/);
          if (method === 'POST' && confirmMatch) {
            const body = await readJsonBody<{ cpfLast4?: string }>(req);
            const result = await confirmDriverNominationPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              confirmMatch[1],
              { cpfLast4: body.cpfLast4, ipAddress: clientIp },
            );
            sendJson(res, 200, result);
            return;
          }

          const contestMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/contest$/);
          if (method === 'POST' && contestMatch) {
            const body = await readJsonBody<{ reason?: string }>(req);
            if (!body.reason?.trim()) {
              sendJson(res, 400, { error: 'Informe o motivo da contestacao.' });
              return;
            }
            const result = await contestDriverNominationPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              contestMatch[1],
              { reason: body.reason, ipAddress: clientIp },
            );
            sendJson(res, 200, result);
            return;
          }

          const vehicleIdMatch = pathname.match(/^\/api\/v1\/vehicles\/([^/]+)$/);
          if (method === 'PUT' && vehicleIdMatch) {
            const body = await readJsonBody<{
              plate?: string;
              renavam?: string;
              uf?: BrazilianUf;
              modelName?: string;
              crlvExpiresAt?: string | null;
              hasActiveGravame?: boolean;
              status?: 'ACTIVE' | 'MAINTENANCE' | 'DEMOBILIZING' | 'INACTIVE';
            }>(req);
            if (!body.plate || !body.renavam || !body.uf) {
              sendJson(res, 400, { error: 'Campos obrigatorios: plate, renavam e uf.' });
              return;
            }
            const updated = await updateVehiclePg(appPool, pgEmpresaId, auth.sub, vehicleIdMatch[1], {
              plate: body.plate,
              renavam: body.renavam,
              uf: body.uf,
              modelName: body.modelName,
              crlvExpiresAt: body.crlvExpiresAt,
              hasActiveGravame: body.hasActiveGravame,
              status: body.status,
            });
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'DELETE' && vehicleIdMatch) {
            const deleted = await deleteVehiclePg(appPool, pgEmpresaId, auth.sub, vehicleIdMatch[1]);
            sendJson(res, 200, deleted);
            return;
          }

          const driverIdMatch = pathname.match(/^\/api\/v1\/drivers\/([^/]+)$/);
          if (method === 'PUT' && driverIdMatch) {
            const body = await readJsonBody<{
              name?: string;
              cpf?: string;
              cnhNumber?: string;
              cnhCategory?: string;
              cnhExpiresAt?: string;
              phoneWhatsapp?: string;
              status?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE';
            }>(req);
            if (!body.name || !body.cpf || !body.cnhNumber || !body.cnhExpiresAt) {
              sendJson(res, 400, {
                error: 'Campos obrigatorios: name, cpf, cnhNumber e cnhExpiresAt.',
              });
              return;
            }
            const updated = await updateDriverPg(appPool, pgEmpresaId, auth.sub, driverIdMatch[1], {
              name: body.name,
              cpf: body.cpf,
              cnhNumber: body.cnhNumber,
              cnhCategory: body.cnhCategory,
              cnhExpiresAt: body.cnhExpiresAt,
              phoneWhatsapp: body.phoneWhatsapp,
              status: body.status,
            });
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'DELETE' && driverIdMatch) {
            const deleted = await deleteDriverPg(appPool, pgEmpresaId, auth.sub, driverIdMatch[1]);
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/fines/dispatch-batch') {
            const body = await readJsonBody<{ fineIds?: string[] }>(req);
            const ids = Array.isArray(body.fineIds) ? body.fineIds : [];
            const results = [];
            for (const fid of ids) {
              results.push(
                await dispatchZeroAppLinkPg(appPool, pgEmpresaId, auth.sub, fid, {
                  cnpjDigits: auth.cnpj,
                }),
              );
            }
            sendJson(res, 200, { dispatchedCount: results.length, items: results });
            return;
          }

          const fineIdMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)$/);
          if (method === 'PUT' && fineIdMatch) {
            const body = await readJsonBody<{
              plate?: string;
              aitNumber?: string;
              issuingAgency?: string;
              infractionCode?: string;
              description?: string;
              originalAmountCents?: number;
              sneEligible?: boolean;
              driverIdDeadlineIso?: string;
              driverId?: string | null;
              status?: string;
            }>(req);
            if (!body.plate || !body.aitNumber || !body.description || body.originalAmountCents === undefined) {
              sendJson(res, 400, {
                error: 'Campos obrigatorios: plate, aitNumber, description e originalAmountCents.',
              });
              return;
            }
            const updated = await updateFinePg(appPool, pgEmpresaId, auth.sub, fineIdMatch[1], {
              plate: body.plate,
              aitNumber: body.aitNumber,
              issuingAgency: body.issuingAgency,
              infractionCode: body.infractionCode,
              description: body.description,
              originalAmountCents: Number(body.originalAmountCents),
              sneEligible: body.sneEligible,
              driverIdDeadlineIso: body.driverIdDeadlineIso,
              driverId: body.driverId,
              status: body.status,
            });
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'DELETE' && fineIdMatch) {
            const deleted = await deleteFinePg(appPool, pgEmpresaId, auth.sub, fineIdMatch[1]);
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/users') {
            const items = await listUsersPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/users') {
            const body = await readJsonBody<{
              nome?: string;
              sobrenome?: string;
              email?: string | null;
              senha?: string;
              role?: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
              deveTrocarSenha?: boolean;
            }>(req);
            if (!body.nome || !body.sobrenome || !body.senha) {
              sendJson(res, 400, { error: 'Informe nome, sobrenome e senha.' });
              return;
            }
            const created = await createUserPg(appPool, pgEmpresaId, {
              nome: body.nome,
              sobrenome: body.sobrenome,
              email: body.email,
              senha: body.senha,
              role: body.role ?? 'OPERATOR',
              deveTrocarSenha: body.deveTrocarSenha ?? true,
            });
            sendJson(res, 201, created);
            return;
          }

          const userIdMatch = pathname.match(/^\/api\/v1\/users\/([^/]+)$/);
          if (method === 'PUT' && userIdMatch) {
            const body = await readJsonBody<{
              nome?: string;
              sobrenome?: string;
              email?: string | null;
              role?: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
              deveTrocarSenha?: boolean;
              ativo?: boolean;
              senha?: string;
            }>(req);
            if (!body.nome || !body.sobrenome) {
              sendJson(res, 400, { error: 'Informe nome e sobrenome.' });
              return;
            }
            const updated = await updateUserPg(appPool, pgEmpresaId, userIdMatch[1], {
              nome: body.nome,
              sobrenome: body.sobrenome,
              email: body.email,
              role: body.role ?? 'OPERATOR',
              deveTrocarSenha: Boolean(body.deveTrocarSenha),
              ativo: body.ativo !== false,
              senha: body.senha,
            });
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'DELETE' && userIdMatch) {
            const deleted = await deleteUserPg(appPool, pgEmpresaId, userIdMatch[1], auth.sub);
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/auth/change-password') {
            const body = await readJsonBody<{ newPassword?: string }>(req);
            if (!body.newPassword) {
              sendJson(res, 400, { error: 'Informe a nova senha.' });
              return;
            }
            const result = await changePasswordPg(appPool, pgEmpresaId, auth.sub, body.newPassword);
            sendJson(res, 200, result);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/whatsapp/status') {
            const tenantCnpj = auth.cnpj ?? '';
            const status = await getWhatsappStatusPg(appPool, pgEmpresaId, tenantCnpj);
            sendJson(res, 200, status);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/whatsapp/connect') {
            const body = await readJsonBody<{ instance?: string }>(req);
            const tenantCnpj = resolveAuthorizedInstanceName(auth.cnpj ?? '', body.instance);
            const qr = await connectWhatsappQrPg(appPool, pgEmpresaId, auth.sub, tenantCnpj);
            sendJson(res, 200, qr);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/whatsapp/disconnect') {
            const body = await readJsonBody<{ instance?: string }>(req);
            const tenantCnpj = resolveAuthorizedInstanceName(auth.cnpj ?? '', body.instance);
            const out = await disconnectWhatsappPg(appPool, pgEmpresaId, auth.sub, tenantCnpj);
            sendJson(res, 200, out);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/whatsapp/send-test') {
            const body = await readJsonBody<{ number?: string; text?: string }>(req);
            if (!body.number || !body.text) {
              sendJson(res, 400, { error: 'Informe number e text.' });
              return;
            }
            const out = await sendWhatsappTextPg(appPool, pgEmpresaId, auth.sub, auth.cnpj ?? '', {
              number: body.number,
              text: body.text,
            });
            sendJson(res, 200, out);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/certificates') {
            const items = await listCertificatesA1RlsPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/certificates') {
            const body = await readJsonBody<{
              pfxBase64?: string;
              passphrase?: string;
              subjectCnpjOverride?: string;
              fileName?: string;
            }>(req);
            if (!body.pfxBase64 || !body.passphrase) {
              sendJson(res, 400, {
                error: 'Informe o arquivo do certificado (.pfx/.p12) e a senha.',
              });
              return;
            }
            const created = await uploadCertificateA1RlsPg(appPool, pgEmpresaId, auth.sub, {
              pfxBase64: body.pfxBase64,
              passphrase: body.passphrase,
              subjectCnpjOverride: body.subjectCnpjOverride,
              fileName: body.fileName,
            });
            sendJson(res, 201, created);
            return;
          }

          const certRevokeMatch = pathname.match(/^\/api\/v1\/certificates\/([^/]+)\/revoke$/);
          if (method === 'POST' && certRevokeMatch) {
            const revoked = await revokeCertificateA1RlsPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              certRevokeMatch[1],
            );
            sendJson(res, 200, revoked);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/serpro/readiness') {
            const readiness = await getSerproHomologReadinessPg(appPool, pgEmpresaId);
            sendJson(res, 200, readiness);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/serpro/simulate-webhook') {
            const body = await readJsonBody<{ plate?: string; aitNumber?: string }>(req);
            const result = await simulateSerproWebhookPg(appPool, pgEmpresaId, auth.sub, {
              plate: body.plate,
              aitNumber: body.aitNumber,
            });
            sendJson(res, 201, result);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/demobilization/cases') {
            const data = await listDemobilizationCasesPg(appPool, pgEmpresaId);
            sendJson(res, 200, data);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/demobilization/cases') {
            const body = await readJsonBody<{
              vehicleId?: string;
              sellerPrimaryCnae?: string;
              sellerSecondaryCnaes?: string[];
              isIteBodybuilder?: boolean;
              buyerName?: string | null;
              buyerDocument?: string | null;
              saleValueCents?: number;
            }>(req);
            if (!body.vehicleId) {
              sendJson(res, 400, { error: 'Informe vehicleId para abrir a desmobilizacao.' });
              return;
            }
            const created = await createDemobilizationCasePg(appPool, pgEmpresaId, auth.sub, {
              vehicleId: body.vehicleId,
              sellerPrimaryCnae: body.sellerPrimaryCnae,
              sellerSecondaryCnaes: body.sellerSecondaryCnaes,
              isIteBodybuilder: body.isIteBodybuilder,
              buyerName: body.buyerName,
              buyerDocument: body.buyerDocument,
              saleValueCents: body.saleValueCents,
            });
            sendJson(res, 201, created);
            return;
          }

          const demobStatusMatch = pathname.match(/^\/api\/v1\/demobilization\/cases\/([^/]+)\/status$/);
          if (method === 'PATCH' && demobStatusMatch) {
            const body = await readJsonBody<{ status?: DemobilizationCaseStatus }>(req);
            if (!body.status) {
              sendJson(res, 400, { error: 'Informe o novo status da desmobilizacao.' });
              return;
            }
            const updated = await updateDemobilizationCaseStatusPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              demobStatusMatch[1],
              body.status,
            );
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/audit/events') {
            const audit = await getAuditTrailWithVerificationPg(appPool, pgEmpresaId, 100);
            sendJson(res, 200, audit);
            return;
          }
        }

        if (method === 'GET' && pathname === '/api/v1/legal-entities') {
          sendJson(res, 200, { items: store.listLegalEntities(tenantId) });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/dashboard/summary') {
          const tenant = store.getTenant(tenantId);
          const vehicles = store.listVehicles(tenantId);
          const drivers = store.listDrivers(tenantId);
          const fines = store.listFines(tenantId);
          const savings = store.listAuditedSavings(tenantId);
          const auditCheck = store.verifyAuditChain(tenantId);

          const openFines = fines.filter((f) => f.status === 'OPEN' || f.status === 'DRIVER_NOMINATED');
          const riskAndSavings = calculateFleetRiskAndSavings({
            activeVehiclesCount: vehicles.filter((v) => v.status !== 'SOLD').length,
            pricePerVehicleCents: tenant?.pricePerVehicleCents ?? 2490,
            openFines: openFines.map((f) => ({
              originalAmountCents: f.originalAmountCents,
              sneDiscount40Eligible: f.sneDiscount40Eligible,
              daysToSneDeadline: daysUntil(f.sneDeadlineIso),
              driverIdentificationPending: f.driverIdentificationPending,
              daysToDriverIdDeadline: daysUntil(f.driverIdDeadlineIso),
            })),
            auditedEvents: savings.map((s) => ({
              type: s.type,
              avoidedCostCents: s.avoidedCostCents,
            })),
          });

          const cnhAlerts = drivers.filter((d) => getCnhStatus(d.cnhExpiresAtIso) !== 'VALIDA');
          const crlvPending = vehicles.filter((v) => !v.crlvValid);

          sendJson(res, 200, {
            tenantName: tenant?.name ?? tenantId,
            fleet: {
              totalVehicles: vehicles.length,
              activeVehicles: vehicles.filter((v) => v.status === 'ACTIVE').length,
              demobilizingVehicles: vehicles.filter((v) => v.status === 'DEMOBILIZING').length,
              vehiclesWithGravame: vehicles.filter((v) => v.hasActiveGravame).length,
              crlvPendingCount: crlvPending.length,
            },
            drivers: {
              totalDrivers: drivers.length,
              cnhExpiringOrExpiredCount: cnhAlerts.length,
            },
            fines: {
              totalCount: fines.length,
              openCount: openFines.length,
              pendingNominationCount: openFines.filter((f) => f.driverIdentificationPending).length,
              paidSneCount: fines.filter((f) => f.status === 'PAID_SNE').length,
            },
            financial: riskAndSavings,
            audit: auditCheck,
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/vehicles') {
          sendJson(res, 200, { items: store.listVehicles(tenantId) });
          return;
        }

        if (method === 'POST' && pathname === '/api/v1/vehicles') {
          const body = await readJsonBody<{
            legalEntityId?: string;
            plate?: string;
            renavam?: string;
            vinChassi?: string;
            brandModel?: string;
            year?: number;
            uf?: BrazilianUf;
            odometerKm?: number;
            hasActiveGravame?: boolean;
          }>(req);

          if (!body.plate || !body.renavam || !body.brandModel || !body.uf) {
            sendJson(res, 400, { error: 'Campos obrigatorios: plate, renavam, brandModel e uf.' });
            return;
          }
          if (!(body.uf in UF_CAPABILITIES_2026)) {
            sendJson(res, 400, { error: `UF invalida: ${body.uf}` });
            return;
          }

          const plate = normalizePlate(body.plate);
          const renavam = normalizeRenavam(body.renavam);
          if (store.findVehicleByPlate(tenantId, plate)) {
            sendJson(res, 409, { error: `Ja existe veiculo cadastrado com a placa ${plate}.` });
            return;
          }

          const entities = store.listLegalEntities(tenantId);
          const legalEntityId = body.legalEntityId ?? entities[0]?.id ?? 'le_default';
          const created = store.createVehicle(
            {
              tenantId,
              legalEntityId,
              plate,
              renavam,
              vinChassi: (body.vinChassi ?? '9BWZZZ377VT000000').toUpperCase(),
              brandModel: body.brandModel.trim(),
              year: Number(body.year ?? new Date().getFullYear()),
              uf: body.uf,
              odometerKm: Math.max(0, Number(body.odometerKm ?? 0)),
              status: 'ACTIVE',
              crlvYear: new Date().getFullYear(),
              crlvValid: true,
              hasActiveGravame: Boolean(body.hasActiveGravame),
              assignedDriverId: null,
            },
            auth.sub,
          );
          sendJson(res, 201, created);
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/drivers') {
          const items = store.listDrivers(tenantId).map((d) => ({
            ...d,
            cnhStatus: getCnhStatus(d.cnhExpiresAtIso),
            cnhDaysRemaining: daysUntil(d.cnhExpiresAtIso),
          }));
          sendJson(res, 200, { items });
          return;
        }

        if (method === 'POST' && pathname === '/api/v1/drivers') {
          const body = await readJsonBody<{
            name?: string;
            cpf?: string;
            cnhNumber?: string;
            cnhCategory?: string;
            cnhExpiresAtIso?: string;
            phone?: string;
          }>(req);

          if (!body.name || !body.cpf || !body.cnhNumber || !body.cnhExpiresAtIso) {
            sendJson(res, 400, {
              error: 'Campos obrigatorios: name, cpf, cnhNumber e cnhExpiresAtIso.',
            });
            return;
          }

          const created = store.createDriver(
            {
              tenantId,
              name: body.name.trim(),
              cpf: normalizeCpf(body.cpf),
              cnhNumber: body.cnhNumber.replace(/\D/g, ''),
              cnhCategory: (body.cnhCategory ?? 'B').toUpperCase(),
              cnhExpiresAtIso: new Date(body.cnhExpiresAtIso).toISOString(),
              phone: (body.phone ?? '').replace(/\D/g, ''),
              active: true,
            },
            auth.sub,
          );
          sendJson(res, 201, {
            ...created,
            cnhStatus: getCnhStatus(created.cnhExpiresAtIso),
            cnhDaysRemaining: daysUntil(created.cnhExpiresAtIso),
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/fines') {
          const items = store.listFines(tenantId).map((f) => ({
            ...f,
            daysToSneDeadline: daysUntil(f.sneDeadlineIso),
            daysToDriverIdDeadline: daysUntil(f.driverIdDeadlineIso),
            sneDiscount40Cents: f.sneDiscount40Eligible
              ? Math.round(f.originalAmountCents * 0.4)
              : 0,
          }));
          sendJson(res, 200, { items, auditedSavings: store.listAuditedSavings(tenantId) });
          return;
        }

        const nominateMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/nominate-driver$/);
        if (method === 'POST' && nominateMatch) {
          const fineId = nominateMatch[1];
          const body = await readJsonBody<{ driverId?: string }>(req);
          if (!body.driverId) {
            sendJson(res, 400, { error: 'Informe driverId.' });
            return;
          }
          const result = store.nominateDriverForFine({
            tenantId,
            fineId,
            driverId: body.driverId,
            actorUserId: auth.sub,
          });
          sendJson(res, 200, result);
          return;
        }

        const paySneMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/pay-sne$/);
        if (method === 'POST' && paySneMatch) {
          const fineId = paySneMatch[1];
          const result = store.payFineWithSne({
            tenantId,
            fineId,
            actorUserId: auth.sub,
          });
          sendJson(res, 200, result);
          return;
        }

        if (method === 'POST' && pathname === '/api/v1/demobilization/simulate') {
          const body = await readJsonBody<{
            vehicleUf?: BrazilianUf;
            sellerPrimaryCnae?: string;
            sellerSecondaryCnaes?: string[];
            isIteBodybuilder?: boolean;
            hasActiveFinancingGravame?: boolean;
            isCertificateExpired?: boolean;
          }>(req);

          if (!body.vehicleUf || !(body.vehicleUf in UF_CAPABILITIES_2026) || !body.sellerPrimaryCnae) {
            sendJson(res, 400, { error: 'Informe vehicleUf valida (2 letras) e sellerPrimaryCnae.' });
            return;
          }

          const decision = decideDemobilizationTrack({
            vehicleUf: body.vehicleUf,
            sellerPrimaryCnae: body.sellerPrimaryCnae,
            sellerSecondaryCnaes: body.sellerSecondaryCnaes,
            isIteBodybuilder: Boolean(body.isIteBodybuilder),
            hasActiveFinancingGravame: Boolean(body.hasActiveFinancingGravame),
            isCertificateExpired: Boolean(body.isCertificateExpired),
          });

          sendJson(res, 200, {
            ...decision,
            ufCapability: UF_CAPABILITIES_2026[body.vehicleUf],
            saleNotificationDeadlineDays: DEFAULT_SALE_NOTIFICATION_DAYS,
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/demobilization/cases') {
          sendJson(res, 200, {
            items: store.listDemobilizationCases(tenantId),
            ufCapabilities: UF_CAPABILITIES_2026,
          });
          return;
        }

        if (method === 'POST' && pathname === '/api/v1/demobilization/cases') {
          const body = await readJsonBody<{
            vehicleId?: string;
            sellerLegalEntityId?: string;
          }>(req);

          if (!body.vehicleId || !body.sellerLegalEntityId) {
            sendJson(res, 400, { error: 'Informe vehicleId e sellerLegalEntityId.' });
            return;
          }

          const vehicle = store.listVehicles(tenantId).find((v) => v.id === body.vehicleId);
          if (!vehicle) {
            sendJson(res, 404, { error: 'Veiculo nao encontrado.' });
            return;
          }

          const seller = store
            .listLegalEntities(tenantId)
            .find((e) => e.id === body.sellerLegalEntityId);
          if (!seller) {
            sendJson(res, 404, { error: 'CNPJ vendedor nao encontrado.' });
            return;
          }

          const decision = decideDemobilizationTrack({
            vehicleUf: vehicle.uf,
            sellerPrimaryCnae: seller.primaryCnae,
            sellerSecondaryCnaes: seller.secondaryCnaes,
            isIteBodybuilder: seller.isIteBodybuilder,
            hasActiveFinancingGravame: vehicle.hasActiveGravame,
            isCertificateExpired: seller.certificateStatus === 'EXPIRED',
          });

          const created = store.createDemobilizationCase(
            {
              tenantId,
              vehicleId: vehicle.id,
              plate: vehicle.plate,
              vehicleUf: vehicle.uf,
              sellerLegalEntityId: seller.id,
              sellerCnpj: normalizeCnpj(seller.cnpj),
              sellerPrimaryCnae: seller.primaryCnae,
              recommendedTrack: decision.track,
              reason: decision.reason,
              dispensesPhysicalEntryInspection: decision.dispensesPhysicalEntryInspection,
              saleNotificationDeadlineDays: DEFAULT_SALE_NOTIFICATION_DAYS,
              status: 'READY_FOR_DISPATCH',
            },
            auth.sub,
          );
          sendJson(res, 201, created);
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/iris/health') {
          sendJson(res, 200, getIrisPhaseAHealth());
          return;
        }

        if (method === 'POST' && pathname === '/api/v1/iris/ask') {
          const body = await readJsonBody<{ question?: string }>(req);
          if (!body.question || !body.question.trim()) {
            sendJson(res, 400, { error: 'Informe o campo question.' });
            return;
          }
          // Escopo do tenant vem exclusivamente do token JWT, nunca do prompt (PLY-006)
          sendJson(res, 200, askIrisPhaseA({ question: body.question, tenantId }));
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/reports/rankings') {
          const tenant = store.getTenant(tenantId);
          const vehicles = store.listVehicles(tenantId);
          const fines = store.listFines(tenantId);
          const auditedSavings = store.listAuditedSavings(tenantId);

          const openFines = fines
            .filter((f) => f.status !== 'PAID_SNE' && f.status !== 'PAID_FULL')
            .map((f) => ({
              originalAmountCents: f.originalAmountCents,
              sneDiscount40Eligible: f.sneDiscount40Eligible,
              daysToSneDeadline: daysUntil(f.sneDeadlineIso),
              driverIdentificationPending: f.driverIdentificationPending,
              daysToDriverIdDeadline: daysUntil(f.driverIdDeadlineIso),
            }));

          const financialSummary = calculateFleetRiskAndSavings({
            activeVehiclesCount: vehicles.length,
            pricePerVehicleCents: tenant?.pricePerVehicleCents ?? 2490,
            openFines,
            auditedEvents: auditedSavings.map((s) => ({
              type: s.type,
              avoidedCostCents: s.avoidedCostCents,
            })),
          });

          const byPlateMap = new Map<
            string,
            { key: string; label: string; finesCount: number; totalOriginalCents: number; pendingNicRiskCents: number }
          >();
          const byDriverMap = new Map<
            string,
            { key: string; label: string; finesCount: number; totalOriginalCents: number; pendingNicRiskCents: number }
          >();

          for (const f of fines) {
            const nicRisk = f.driverIdentificationPending ? f.originalAmountCents : 0;
            const p = byPlateMap.get(f.plate) ?? {
              key: f.plate,
              label: f.plate,
              finesCount: 0,
              totalOriginalCents: 0,
              pendingNicRiskCents: 0,
            };
            p.finesCount += 1;
            p.totalOriginalCents += f.originalAmountCents;
            p.pendingNicRiskCents += nicRisk;
            byPlateMap.set(f.plate, p);

            const dKey = f.nominatedDriverId ?? 'UNASSIGNED';
            const dLabel = f.nominatedDriverName ?? 'Sem condutor indicado';
            const d = byDriverMap.get(dKey) ?? {
              key: dKey,
              label: dLabel,
              finesCount: 0,
              totalOriginalCents: 0,
              pendingNicRiskCents: 0,
            };
            d.finesCount += 1;
            d.totalOriginalCents += f.originalAmountCents;
            d.pendingNicRiskCents += nicRisk;
            byDriverMap.set(dKey, d);
          }

          const sortDesc = (a: { totalOriginalCents: number }, b: { totalOriginalCents: number }) =>
            b.totalOriginalCents - a.totalOriginalCents;

          sendJson(res, 200, {
            financialSummary,
            rankings: {
              byDriver: [...byDriverMap.values()].sort(sortDesc),
              byPlate: [...byPlateMap.values()].sort(sortDesc),
            },
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/audit/events') {
          const events = store.listAuditEvents(tenantId).slice().reverse();
          sendJson(res, 200, { items: events });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/audit/verify') {
          sendJson(res, 200, store.verifyAuditChain(tenantId));
          return;
        }

        sendJson(res, 404, { error: `Rota nao encontrada: ${method} ${pathname}` });
        return;
      }

      // Frontend Web App (apps/web/public)
      if (method === 'GET') {
        if (serveStaticFile(pathname, res)) return;
        if (serveStaticFile('/index.html', res)) return;
      }

      sendJson(res, 404, { error: 'Recurso nao encontrado.' });
    } catch (err) {
      if (err instanceof AuthServiceError) {
        const status = err.code === 'DUPLICATE_USER_NAME' ? 409 : 422;
        sendJson(res, status, { error: err.message, code: err.code });
        return;
      }
      if (err instanceof CertificateComplianceError) {
        sendJson(res, 422, { error: err.message, code: err.code });
        return;
      }
      if (err instanceof PublicZeroAppError) {
        const status =
          err.code === 'INVALID_TOKEN' || err.code === 'NOT_FOUND'
            ? 404
            : err.code === 'EXPIRED'
              ? 410
              : err.code === 'ALREADY_DECIDED'
                ? 409
                : 422;
        sendJson(res, status, { error: err.message, code: err.code });
        return;
      }
      const pgCode = (err as { code?: string } | null)?.code;
      const message = err instanceof Error ? err.message : 'Erro interno inesperado.';
      const status =
        /acesso nao autorizado/i.test(message)
          ? 403
          : pgCode === '23505' || pgCode === '23503'
            ? 409
            : /invalida|invalido|bloqueada|nao encontrad|ja foi liquidada|obrigatori|nao conferem|cadastre ao menos|nao e permitido|pelo menos 6/i.test(
                  message,
                )
              ? 422
              : 500;
      sendJson(res, status, {
        error:
          pgCode === '23505'
            ? 'Registro duplicado (placa, RENAVAM, CPF ou AIT ja cadastrado).'
            : pgCode === '23503'
              ? 'Registro possui vinculos de auditoria/termos ativos. Inative-o em vez de excluir.'
              : message,
      });
    }
  });
}
