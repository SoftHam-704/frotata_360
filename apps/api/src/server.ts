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
import { nicRiskForFine } from '../../../packages/shared-domain/src/fine-rules.ts';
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
import { assertCanAssignRole, requireAdmin } from './infra/authz-roles.ts';
import {
  GARAGE_ROUTE_POLICIES,
  GARAGE_STALE_MESSAGE,
  authorizePolicy,
  findRoutePolicy,
  hasGarageContract,
  recheckUserAccess,
} from './infra/garage-authz.ts';
import {
  maskPersonDocument,
  reasonContainsPersonalDocument,
  publicReasonContainsPersonalDocument,
  REASON_WITH_DOCUMENT_MESSAGE,
  PUBLIC_REASON_WITH_DOCUMENT_MESSAGE,
} from '../../../packages/shared-domain/src/personal-data.ts';
import {
  CompanyProfileError,
  LocalCompanyProfileStore,
  checkModuleAccess,
  getFullCompanySettingsPg,
  previewNicheChangePg,
  upsertFullCompanySettingsPg,
  type UpdateFullCompanySettingsInput,
} from './infra/company-profile-service.ts';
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
  cancelFinePg,
  contestDriverNominationPg,
  createDriverPg,
  createFinePg,
  createVehiclePg,
  deleteDriverPg,
  deleteFinePg,
  deleteVehiclePg,
  dispatchZeroAppLinkPg,
  FineFlowBlockedError,
  getControlTowerOverviewPg,
  listDriversPg,
  listFinesPg,
  listVehiclesPg,
  updateDriverPg,
  updateFinePg,
  updateVehiclePg,
} from './infra/control-tower-pg.ts';
import { TowerPeriodError } from './infra/control-tower-domain.ts';
import { createUserRateLimiter } from './infra/rate-limit.ts';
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
import {
  closeAssignmentPg,
  createAssignmentPg,
  deleteVehicleDocumentPg,
  downloadVehicleDocumentPg,
  listAssignmentsPg,
  listVehicleDocumentsPg,
  settleFinePg,
  uploadVehicleDocumentPg,
  type AssignmentSource,
  type VehicleDocType,
} from './infra/fleet-operations-pg.ts';
import {
  createFuelLogPg,
  createMaintenanceOrderPg,
  deleteFuelLogPg,
  getTcoOverviewPg,
  updateMaintenanceStatusPg,
  type FuelType,
  type MaintenanceOrderStatus,
  type MaintenanceOrderType,
} from './infra/tco-operations-pg.ts';
import {
  acknowledgeAlertDispatchPg,
  getAlertOverviewPg,
  runAlertSweepForTenantPg,
  updateAlertConfigPg,
} from './infra/alert-engine-pg.ts';
import {
  buildDefaultCompanySettings,
  CompanySettingsValidationError,
  getCompanySettingsPg,
  upsertCompanySettingsPg,
  validateCompanySettingsInput,
  type BusinessProfile,
  type CompanySettingsRecord,
  type RenaveIntegratorProvider,
} from './infra/company-settings-pg.ts';
import {
  confirmNewCrvIssuedPg,
  createInMemoryRenaveDealerService,
  createStockVehicleEvaluationPg,
  flagLinkedStockPg,
  getDealerPersonPg,
  getElectronicBookArt330Pg,
  recordPeopleExportPg,
  getRenaveDealerOverviewPg,
  RenaveDealerError,
  toPublicVehicle,
  mapOperationRow,
  mapVehicleRow,
  runAptitudeCheckPg,
  submitRenaveSaleExitPg,
  submitRenaveStockEntryPg,
  createDealerPersonPg,
  updateDealerPersonPg,
  editStockVehiclePg,
  editPrepCostPg,
  regularizeLinkedStockPg,
  LINKED_KEPT_MESSAGE,
  cancelRenaveOperationPg,
  effectiveOpSql,
  type RenavePersonPatch,
  type RenaveRegularizeInput,
  type RenaveVehiclePatch,
  type RenavePrepCostInput,
  listDealerPeoplePg,
  findDealerPersonByDocumentPg,
  normalizeLookupDocument,
  upsertUfFeeConfigPg,
  type RenaveUfFeeConfig,
} from './infra/renave-dealer-pg.ts';
import { createInMemoryPanelSettingsStore, handleRenaveDealerPanelRoute, listBookLocal } from './infra/renave-dealer-panel.ts';
import { effectiveOperations } from '../../../packages/shared-domain/src/garage-operations.ts';
import {
  createInMemoryFiscalStore,
  createLocalFiscalRepo,
  createPgFiscalRepo,
  FiscalError,
  handleFiscalRoute,
  insertDeclaredDocument,
  type FiscalNichePort,
} from './infra/fiscal-documents.ts';
import { createGarageFiscalPort } from './infra/fiscal-garage-adapter.ts';
import { XML_MAX_BODY_BYTES } from './infra/fiscal-xml-reader.ts';
import { matchGroup } from './infra/route-match.ts';

const fallbackCompanySettings = new Map<string, CompanySettingsRecord>();
const fallbackCompanyProfiles = new LocalCompanyProfileStore();
const fallbackFiscalStore = createInMemoryFiscalStore();
/** CNPJs da loja (matriz + filiais) para conferir o emitente da NF-e de saida; no modo local so o do token. */
async function garageStoreDocuments(pool: PgPoolLike | null, empresaId: number | null, tokenCnpj: unknown): Promise<string[]> {
  const rows: unknown[] = [tokenCnpj];
  if (pool && empresaId !== null) {
    await withTenantContext(pool, empresaId, async (c) => {
      const own = await c.query('SELECT cnpj FROM frotas.empresa WHERE id = $1 LIMIT 1', [empresaId]);
      const le = await c.query('SELECT cnpj FROM frotas.legal_entities WHERE empresa_id = $1 LIMIT 200', [empresaId]);
      rows.push(...[...own.rows, ...le.rows].map((r) => (r as { cnpj?: string }).cnpj));
    });
  }
  return [...new Set(rows.map((v) => String(v ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase()).filter((v) => v.length === 14))];
}

const fallbackRenaveDealer = createInMemoryRenaveDealerService({
  // H3: cancelamento solta a nota da operacao (espelho do que o PG faz na mesma transacao)
  onCancel: (c) => {
    for (const doc of fallbackFiscalStore.docs.get(c.tenantId) ?? []) {
      if (doc.linkedOperationId !== c.operationId) continue;
      doc.linkedOperationId = null;
      doc.linkedAssetId = null;
      fallbackFiscalStore.worm.push({ tenantId: c.tenantId, action: 'FISCAL_DOCUMENT_UNLINKED_BY_CANCEL', entityId: doc.id, payload: { documentId: doc.id, operationId: c.operationId, cancellationId: c.cancellationId } });
    }
  },
  linkedDocument: (tenantId, accessKey) => {
    const doc = (fallbackFiscalStore.docs.get(tenantId) ?? []).find((d) => d.accessKey === accessKey && d.direction === 'SAIDA');
    return doc ? { vehicleId: doc.linkedAssetId, operationId: doc.linkedOperationId } : null;
  },
  // G6: nota declarada na entrada/venda da garagem entra no modulo fiscal (modo local)
  onDocument: (d) => {
    void insertDeclaredDocument(createLocalFiscalRepo(fallbackFiscalStore, d.tenantId), {
      accessKey: d.accessKey, direction: d.direction, actor: d.actor, assetId: d.vehicleId, operationId: d.operationId,
    }).catch(() => {
      // Limitacao conhecida do modo local: a divergencia de direcao (409 do nucleo) nao vira aviso na resposta da operacao
      // (o hook e assincrono). Nada e ligado: o nucleo recusa o vinculo e a operacao da garagem segue normalmente.
    });
  },
});
const fallbackPanelSettings = createInMemoryPanelSettingsStore();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIST_DIR = path.resolve(__dirname, '../../web/dist');
const WEB_PUBLIC_DIR = path.resolve(__dirname, '../../web/public');

function resolveWebRootDir(): string {
  return fs.existsSync(path.join(WEB_DIST_DIR, 'index.html')) ? WEB_DIST_DIR : WEB_PUBLIC_DIR;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

export interface AppVersionInfo {
  version: string;
  buildId: string | null;
  builtAt: string | null;
}

/**
 * Versao publicada: dist/version.json (gravado pelo build do web). Sem o arquivo, cai na version do package.json da raiz
 * com buildId nulo. Devolve SO esses 3 campos (nada de banco, papel, host ou ambiente).
 */
export function loadAppVersionInfo(
  distDir: string = WEB_DIST_DIR,
  rootPackageJsonPath: string = path.resolve(__dirname, '../../../package.json'),
): AppVersionInfo {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(distDir, 'version.json'), 'utf8')) as Record<string, unknown>;
    if (typeof raw.version === 'string' && raw.version) {
      return {
        version: raw.version,
        buildId: typeof raw.buildId === 'string' ? raw.buildId : null,
        builtAt: typeof raw.builtAt === 'string' ? raw.builtAt : null,
      };
    }
  } catch {
    // sem version.json (ou invalido): usa o package.json
  }
  let version = '0.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(rootPackageJsonPath, 'utf8')) as { version?: unknown };
    if (typeof pkg.version === 'string') version = pkg.version;
  } catch {
    // mantem o padrao
  }
  return { version, buildId: null, builtAt: null };
}

const APP_VERSION_INFO: AppVersionInfo = loadAppVersionInfo();

/** Cache-Control do estatico: shell e arquivos de controle sempre revalidam; /assets/* tem hash no nome (imutavel). */
export function staticCacheControl(urlPath: string): string | null {
  if (urlPath.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/version.json'].includes(urlPath)) return 'no-cache';
  return null;
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

const DEFAULT_BODY_LIMIT_BYTES = 5 * 1024 * 1024;
/** Estouro do limite do corpo: erro tipado, respondido como 413 (nao 500). */
class PayloadTooLargeError extends Error {
  readonly statusCode = 413;
  readonly limitBytes: number;
  constructor(limitBytes: number) {
    super(`Payload excede o limite de ${limitBytes / 1_048_576} MB.`);
    this.name = 'PayloadTooLargeError';
    this.limitBytes = limitBytes;
  }
}

async function readRawBody(req: IncomingMessage, limitBytes = DEFAULT_BODY_LIMIT_BYTES): Promise<string> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  let exceeded = false;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > limitBytes) {
      // para de acumular e DRENA o resto (com teto) para a resposta 413 chegar ao cliente; depois fecha o request
      exceeded = true;
      chunks.length = 0;
      if (totalBytes > limitBytes * 4) { req.destroy(); break; }
      continue;
    }
    if (!exceeded) chunks.push(buf);
  }
  if (exceeded) throw new PayloadTooLargeError(limitBytes);
  return Buffer.concat(chunks).toString('utf8');
}

/** JSON invalido no corpo: erro tipado, respondido como 400 sem ecoar o conteudo recebido. */
class InvalidJsonBodyError extends Error {
  readonly statusCode = 400;
  constructor(message = 'Corpo da requisicao nao e um JSON valido.') {
    super(message);
    this.name = 'InvalidJsonBodyError';
  }
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage, limitBytes = DEFAULT_BODY_LIMIT_BYTES): Promise<T> {
  const raw = await readRawBody(req, limitBytes);
  if (!raw.trim()) return {} as T;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidJsonBodyError();
  }
  // JSON valido que nao e objeto (null, numero, texto, booleano, lista) quebraria os handlers que leem campos do corpo
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new InvalidJsonBodyError('O corpo da requisicao deve ser um objeto JSON.');
  }
  return parsed as T;
}

/**
 * IP do cliente atras do proxy: o nginx ACRESCENTA o IP real ao FINAL de X-Forwarded-For
 * ($proxy_add_x_forwarded_for), entao o ULTIMO valor e o confiavel; o primeiro e forjavel pelo cliente.
 */
export function clientIpFromForwardedFor(header: string | string[] | undefined, fallback: string | undefined): string {
  const raw = Array.isArray(header) ? header.join(',') : String(header ?? '');
  const parts = raw.split(',').map((x) => x.trim()).filter(Boolean);
  return parts[parts.length - 1] || fallback || '127.0.0.1';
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
  const rootDir = resolveWebRootDir();
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath;
  const normalized = path.normalize(cleanPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(rootDir, normalized);
  if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return false;
  }
  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const cacheControl = staticCacheControl(cleanPath);
  res.writeHead(200, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    ...(cacheControl ? { 'Cache-Control': cacheControl } : {}),
  });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

/**
 * CORS so para origens conhecidas (antes: '*' em toda resposta). O site e a API ficam no mesmo dominio, entao o
 * navegador nem precisa de CORS em producao; webhooks sao servidor-a-servidor e nao dependem disto.
 * Permitidas: a origem do APP_PUBLIC_URL, a lista CORS_ALLOWED_ORIGINS (virgulas) e, fora de producao, localhost.
 */
export function resolveAllowedOrigin(origin: string | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!origin) return null;
  const allowed = new Set<string>();
  for (const raw of [env.APP_PUBLIC_URL, ...(env.CORS_ALLOWED_ORIGINS ?? '').split(',')]) {
    const v = raw?.trim();
    if (!v) continue;
    try {
      allowed.add(new URL(v).origin);
    } catch {
      // valor invalido na configuracao: ignorado
    }
  }
  if (allowed.has(origin)) return origin;
  if (env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) return origin;
  return null;
}

/**
 * A5: contrato novo de multas. A aba antiga (anterior a T2) manda prazo padrao e nao conhece origem/cabimento; o servidor
 * recusa o pedido que nao traga o cabecalho da versao do app e as chaves novas (podem ser null: "sem dado").
 */
export const STALE_APP_VERSION_MESSAGE = 'Versão do app desatualizada: atualize a página';
export function hasAppVersionHeader(req: { headers: Record<string, string | string[] | undefined> }): boolean {
  const header = req.headers['x-frotas-app-version'];
  const version = Array.isArray(header) ? header[0] : header;
  return typeof version === 'string' && version.trim() !== '';
}
export function hasFineContractV2(req: { headers: Record<string, string | string[] | undefined> }, body: unknown): boolean {
  if (!hasAppVersionHeader(req)) return false;
  if (typeof body !== 'object' || body === null) return false;
  return 'admiteIndicacao' in body && 'notificationDate' in body;
}

/** C3: o simulador SERPRO so existe em desenvolvimento e teste; NODE_ENV ausente ou qualquer outro valor bloqueia. */
export function isSerproSimulatorAllowed(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'development' || nodeEnv === 'test';
}

/** Detalhe do /health (banco, papel, modo) so para quem consulta de dentro do proprio servidor, sem passar pelo proxy. */
export function isLocalHealthRequest(remoteAddress: string | undefined, forwardedFor: string | string[] | undefined): boolean {
  if (forwardedFor !== undefined && String(forwardedFor).trim() !== '') return false;
  return remoteAddress === '127.0.0.1' || remoteAddress === '::1' || remoteAddress === '::ffff:127.0.0.1';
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
  // H2-fix2 I-A: 20 consultas de documento por minuto por usuario, em memoria (um unico processo PM2; reiniciar zera)
  const allowDocumentLookup = createUserRateLimiter(20, 60_000);
  // teto diario: so o limite por minuto ainda permitiria varrer os CPFs possiveis em menos de 8 h
  const allowDocumentLookupDaily = createUserRateLimiter(200, 86_400_000);
  return http.createServer(async (req, res) => {
    try {
      const method = req.method ?? 'GET';
      const parsedUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const pathname = parsedUrl.pathname;

      const allowedOrigin = resolveAllowedOrigin(typeof req.headers.origin === 'string' ? req.headers.origin : undefined);
      res.setHeader('Vary', 'Origin');
      if (allowedOrigin) res.setHeader('Access-Control-Allow-Origin', allowedOrigin);

      if (method === 'OPTIONS') {
        res.writeHead(204, allowedOrigin
          ? {
              'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
              'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Efrotas-Signature, X-Frotas-App-Version',
            }
          : {});
        res.end();
        return;
      }

      if (method === 'GET' && pathname === '/api/v1/version') {
        // Publico, sem login: so versao e build (para conferir a publicacao com curl).
        sendJson(res, 200, APP_VERSION_INFO);
        return;
      }

      if (method === 'GET' && pathname === '/health') {
        const audit = store.verifyAuditChain('tnt_softham_demo');
        if (!isLocalHealthRequest(req.socket.remoteAddress, req.headers['x-forwarded-for'])) {
          // Publico: so o necessario para saber se esta no ar (sem banco, papel ou modo de armazenamento)
          sendJson(res, 200, { status: 'ok', service: 'softham-frotas-360-api', timestampIso: new Date().toISOString() });
          return;
        }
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
          const ipAddress = clientIpFromForwardedFor(req.headers['x-forwarded-for'], req.socket.remoteAddress);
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
            const pgSettings = await getCompanySettingsPg(
              options.authPools.appPool,
              pgAuth.tenant.empresaId,
            );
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
                businessProfile: pgSettings.businessProfile,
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
        const localSettings =
          fallbackCompanySettings.get(user.tenantId) ?? buildDefaultCompanySettings(user.tenantId);
        sendJson(res, 200, {
          accessToken: token,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            tenantId: user.tenantId,
            tenantName: tenant?.name ?? user.tenantId,
            businessProfile: localSettings.businessProfile,
          },
        });
        return;
      }

      // Webhook SERPRO e-Frotas (D-57 / adendo 01 ajuste 7): rota NAO INTEGRADA. Sem assinatura HMAC valida = 401;
      // com assinatura valida = 501 e NADA e gravado (o legado em memoria inventava valor, data e prazo; a ingestao real
      // vira na fase SERPRO, gravando em frotas.efrotas_webhook_inbox). Sem segredo configurado nada e valido: 401.
      if (method === 'POST' && pathname === '/api/v1/webhooks/efrotas') {
        const rawBody = await readRawBody(req);
        const webhookSecret = process.env.SERPRO_EFROTAS_WEBHOOK_SECRET;
        const signatureHeader = String(req.headers['x-efrotas-signature'] ?? '');
        if (!webhookSecret || !signatureHeader || !verifyWebhookHmac(rawBody, signatureHeader, webhookSecret)) {
          sendJson(res, 401, { error: 'Assinatura HMAC do webhook ausente ou invalida.' });
          return;
        }
        sendJson(res, 501, {
          error: 'Integracao SERPRO e-Frotas nao disponivel: o evento nao foi gravado.',
          code: 'NAO_INTEGRADO',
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
          decodeURIComponent(matchGroup(publicGetMatch, 1)),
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
        // D-66r: o motivo vai para a trilha de auditoria, entao nao carrega CPF/CNPJ (aqui so o de DV valido)
        if (body.decision === 'CONTESTED' && publicReasonContainsPersonalDocument(body.contestReason ?? '')) {
          sendJson(res, 422, { error: PUBLIC_REASON_WITH_DOCUMENT_MESSAGE });
          return;
        }
        const userAgent = String(req.headers['user-agent'] ?? 'unknown');
        const publicClientIp =
          clientIpFromForwardedFor(req.headers['x-forwarded-for'], req.socket.remoteAddress);
        const result = await decidePublicNominationPg(
          options.authPools.appPool,
          decodeURIComponent(matchGroup(publicDecideMatch, 1)),
          {
            decision: body.decision,
            cpfLast4: body.cpfLast4,
            contestReason: body.contestReason,
            ipAddress: publicClientIp,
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
          clientIpFromForwardedFor(req.headers['x-forwarded-for'], req.socket.remoteAddress);

        if (method === 'GET' && pathname === '/api/v1/auth/me') {
          const tenant = store.getTenant(tenantId);
          const currentSettings =
            pgEmpresaId !== null && options?.authPools
              ? await getFullCompanySettingsPg(options.authPools.appPool, pgEmpresaId, {
                  cnpj: auth.cnpj,
                  legalName: auth.tenantName ?? tenant?.name,
                })
              : fallbackCompanyProfiles.getFull(tenantId, {
                  cnpj: auth.cnpj,
                  legalName: auth.tenantName ?? tenant?.name,
                });
          sendJson(res, 200, {
            id: auth.sub,
            name: auth.name,
            email: auth.email,
            role: auth.role,
            tenantId,
            tenantName: auth.tenantName ?? tenant?.name ?? tenantId,
            cnpj: auth.cnpj ?? null,
            businessProfile: currentSettings.businessProfile,
            activeNiches: currentSettings.activeNiches,
            primaryNiche: currentSettings.primaryNiche,
            enabledModules: currentSettings.enabledModules,
            homeView: currentSettings.homeView,
          });
          return;
        }

        if (method === 'GET' && pathname === '/api/v1/settings/company') {
          const tenant = store.getTenant(tenantId);
          const localDealerOv = fallbackRenaveDealer.getOverview(tenantId, null, null, 'SERPRO_HOMOLOG');
          const currentSettings =
            pgEmpresaId !== null && options?.authPools
              ? await getFullCompanySettingsPg(options.authPools.appPool, pgEmpresaId, {
                  cnpj: auth.cnpj,
                  legalName: auth.tenantName ?? tenant?.name,
                })
              : fallbackCompanyProfiles.getFull(
                  tenantId,
                  { cnpj: auth.cnpj, legalName: auth.tenantName ?? tenant?.name },
                  {
                    garageVehicles: localDealerOv.vehicles.length,
                    pendingRenaveOps: localDealerOv.operations.filter((o) =>
                      ['PENDENTE', 'ENVIADA'].includes(o.status),
                    ).length,
                    fleetVehicles: store.listVehicles(tenantId).length,
                    fleetDrivers: store.listDrivers(tenantId).length,
                    fleetFines: store.listFines(tenantId).length,
                  },
                );
          sendJson(res, 200, currentSettings);
          return;
        }

        if (method === 'POST' && pathname === '/api/v1/settings/company/preview-niche-change') {
          const authz = requireAdmin(auth.role, 'simular troca de nicho da empresa');
          if (!authz.ok) {
            sendJson(res, authz.statusCode, { error: authz.error });
            return;
          }
          const body = await readJsonBody<{
            activeNiches?: string[];
            primaryNiche?: string;
          }>(req);
          if (!body.activeNiches || !Array.isArray(body.activeNiches)) {
            sendJson(res, 400, { error: 'Informe activeNiches (array de nichos).' });
            return;
          }
          try {
            if (pgEmpresaId !== null && options?.authPools) {
              const preview = await previewNicheChangePg(
                options.authPools.appPool,
                pgEmpresaId,
                body.activeNiches,
                body.primaryNiche,
              );
              sendJson(res, 200, preview);
              return;
            }
            const localDealerOv = fallbackRenaveDealer.getOverview(tenantId, null, null, 'SERPRO_HOMOLOG');
            const preview = fallbackCompanyProfiles.previewNicheChange(
              tenantId,
              body.activeNiches,
              body.primaryNiche,
              {
                garageVehicles: localDealerOv.vehicles.length,
                pendingRenaveOps: localDealerOv.operations.filter((o) =>
                  ['PENDENTE', 'ENVIADA'].includes(o.status),
                ).length,
                fleetVehicles: store.listVehicles(tenantId).length,
                fleetFines: store.listFines(tenantId).length,
              },
            );
            sendJson(res, 200, preview);
            return;
          } catch (err) {
            if (err instanceof CompanyProfileError) {
              sendJson(res, err.statusCode, { error: err.message });
              return;
            }
            throw err;
          }
        }

        if (method === 'PUT' && pathname === '/api/v1/settings/company') {
          const authz = requireAdmin(
            auth.role,
            'alterar as configuracoes e o ramo de atividade da empresa',
          );
          if (!authz.ok) {
            sendJson(res, authz.statusCode, { error: authz.error });
            return;
          }
          const body = await readJsonBody<UpdateFullCompanySettingsInput>(req);
          if (!body.businessProfile && (!body.activeNiches || body.activeNiches.length === 0) && !body.profile) {
            sendJson(res, 400, {
              error: 'Informe activeNiches, profile ou businessProfile (FROTA, GARAGEM_RENAVE ou HIBRIDO).',
            });
            return;
          }
          const tenant = store.getTenant(tenantId);
          try {
            if (pgEmpresaId !== null && options?.authPools) {
              const saved = await upsertFullCompanySettingsPg(
                options.authPools.appPool,
                pgEmpresaId,
                auth.sub,
                body,
                { cnpj: auth.cnpj, legalName: auth.tenantName ?? tenant?.name },
              );
              sendJson(res, 200, saved);
              return;
            }
            const localDealerOv = fallbackRenaveDealer.getOverview(tenantId, null, null, 'SERPRO_HOMOLOG');
            const localSaved = fallbackCompanyProfiles.upsertFull(
              tenantId,
              auth.sub,
              body,
              { cnpj: auth.cnpj, legalName: auth.tenantName ?? tenant?.name },
              {
                garageVehicles: localDealerOv.vehicles.length,
                pendingRenaveOps: localDealerOv.operations.filter((o) =>
                  ['PENDENTE', 'ENVIADA'].includes(o.status),
                ).length,
                fleetVehicles: store.listVehicles(tenantId).length,
                fleetDrivers: store.listDrivers(tenantId).length,
                fleetFines: store.listFines(tenantId).length,
              },
            );
            fallbackCompanySettings.set(tenantId, localSaved);
            sendJson(res, 200, localSaved);
            return;
          } catch (err) {
            if (err instanceof CompanySettingsValidationError || err instanceof CompanyProfileError) {
              sendJson(res, err.statusCode, { error: err.message });
              return;
            }
            throw err;
          }
        }

        // Modulo Fiscal (G6): serve a todos os nichos; nucleo neutro, a garagem entra pelo adaptador
        if (pathname.startsWith('/api/v1/fiscal/')) {
          const activeSettings =
            pgEmpresaId !== null && options?.authPools
              ? await getFullCompanySettingsPg(options.authPools.appPool, pgEmpresaId)
              : fallbackCompanyProfiles.getFull(tenantId);
          const modCheck = checkModuleAccess(activeSettings.activeNiches, pathname);
          if (!modCheck.ok) {
            sendJson(res, modCheck.statusCode, { error: modCheck.error });
            return;
          }
          const usePg = pgEmpresaId !== null && Boolean(options?.authPools);
          const appPool = options?.authPools?.appPool;
          // D-83 no Fiscal: toda gravacao e toda leitura de gerente/dono (CPF inteiro) releem papel e situacao no banco.
          // So fica de fora o GET do balcao, que ja sai mascarado. Erro na releitura derruba a requisicao (falha fechada)
          if (usePg && (method !== 'GET' || auth.role !== 'OPERATOR')) {
            const fresh = await recheckUserAccess(appPool!, pgEmpresaId!, auth.sub, auth.role);
            if (!fresh.ok) {
              sendJson(res, fresh.statusCode, { error: fresh.error });
              return;
            }
          }
          const cleanDoc = (v: unknown) => String(v ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase() || null;
          let storeDocument = cleanDoc(auth.cnpj);
          if (!storeDocument && usePg) {
            try {
              const r = await withTenantContext(appPool!, pgEmpresaId!, (c) => c.query('SELECT cnpj FROM frotas.empresa WHERE id = $1 LIMIT 1', [pgEmpresaId]));
              storeDocument = cleanDoc((r.rows[0] as { cnpj?: string } | undefined)?.cnpj);
            } catch {
              storeDocument = null;
            }
          }
          // conjunto de CNPJs da empresa (matriz + filiais); no modo local so o do token
          const storeDocuments = new Set<string>(storeDocument ? [storeDocument] : []);
          if (usePg && /\/documents\/import-xml$/.test(pathname)) {
            const le = await withTenantContext(appPool!, pgEmpresaId!, (c) => c.query('SELECT cnpj FROM frotas.legal_entities WHERE empresa_id = $1 LIMIT 200', [pgEmpresaId]));
            for (const row of le.rows as Array<{ cnpj?: string }>) { const d = cleanDoc(row.cnpj); if (d) storeDocuments.add(d); }
          }
          const hasGarage = activeSettings.activeNiches.some((n) => n === 'REVENDA_USADOS' || n === 'CONCESSIONARIA');
          // colunas explicitas (sem curinga): so o que o adaptador usa, mais as que o mapeador exige
          const VEH_COLS = 'id, vin_chassi, plate, renavam, brand, model, year_fab, year_model, uf, stock_state, aptitude_status, entry_title, seller_person_id, buyer_person_id, purchase_value_cents, sale_value_cents, nfe_entry_key, nfe_exit_key, stock_entry_at, sold_at, created_at, updated_at';
          const OP_COLS = 'id, stock_vehicle_id, idempotency_key, operation_type, provider_id, status, operation_value_cents, nfe_key, legal_title, operator_user_id, occurred_at, updated_at, cancels_operation_id';
          let port: FiscalNichePort | null = null;
          if (hasGarage) {
            const pgq = <T>(sql: string, params: unknown[], map: (r: Record<string, unknown>) => T) =>
              withTenantContext(appPool!, pgEmpresaId!, async (c) => (await c.query(sql, params)).rows.map((r) => map(r as Record<string, unknown>)));
            port = createGarageFiscalPort(
              usePg
                ? {
                    vehicles: () => pgq(`SELECT ${VEH_COLS} FROM frotas.renave_stock_vehicles WHERE empresa_id = $1`, [pgEmpresaId], mapVehicleRow),
                    operations: () => pgq(`SELECT ${OP_COLS} FROM frotas.renave_operations_queue o WHERE o.empresa_id = $1 AND ${effectiveOpSql('o')}`, [pgEmpresaId], mapOperationRow),
                    vehicleById: async (id) => (await pgq(`SELECT ${VEH_COLS} FROM frotas.renave_stock_vehicles WHERE empresa_id = $1 AND id = $2`, [pgEmpresaId, id], mapVehicleRow))[0] ?? null,
                    operationById: async (id) => (await pgq(`SELECT ${OP_COLS}, (${effectiveOpSql('o')}) AS effective FROM frotas.renave_operations_queue o WHERE o.empresa_id = $1 AND o.id = $2`, [pgEmpresaId, id], (r) => ({ ...mapOperationRow(r), effective: r.effective === true })))[0] ?? null,
                    peopleDocuments: async (ids) => {
                      if (!ids.length) return new Map<string, string>();
                      const rows = await pgq('SELECT id, document FROM frotas.renave_dealer_people WHERE empresa_id = $1 AND id = ANY($2)', [pgEmpresaId, ids], (r) => [String(r.id), String(r.document)] as [string, string]);
                      return new Map(rows);
                    },
                  }
                : {
                    vehicles: async () => fallbackRenaveDealer.getVehicles(tenantId),
                    operations: async () => fallbackRenaveDealer.getOperations(tenantId),
                    vehicleById: async (id) => fallbackRenaveDealer.getVehicles(tenantId).find((v) => v.id === id) ?? null,
                    operationById: async (id) => {
                      const all = fallbackRenaveDealer.getOperations(tenantId);
                      const op = all.find((o) => o.id === id);
                      return op ? { ...op, effective: effectiveOperations(all).includes(op) } : null;
                    },
                    peopleDocuments: async (ids) => new Map(fallbackRenaveDealer.getPeople(tenantId).filter((p) => ids.includes(p.id)).map((p) => [p.id, p.document] as [string, string])),
                  },
              { companyId: tenantId, storeDocument },
            );
          }
          const handled = await handleFiscalRoute({
            method,
            pathname,
            query: parsedUrl.searchParams,
            actor: { id: auth.sub, role: auth.role },
            storeDocument,
            storeDocuments: [...storeDocuments],
            repo: usePg ? createPgFiscalRepo(appPool!, pgEmpresaId!) : createLocalFiscalRepo(fallbackFiscalStore, tenantId),
            port,
            // so a importacao em lote tem corpo maior (XML_MAX_BODY_BYTES); o limite global de 5 MB nao muda
            readBody: () => readJsonBody<Record<string, unknown>>(req, pathname === '/api/v1/fiscal/documents/import-xml' ? XML_MAX_BODY_BYTES : DEFAULT_BODY_LIMIT_BYTES),
            send: (status, body) => sendJson(res, status, body),
          });
          if (handled) return;
        }

        // Modulo Garagens & Concessionarias RENAVE (Bloco 1) — protegido por guarda de modulo (N4)
        if (pathname.startsWith('/api/v1/renave-dealer/')) {
          const activeSettings =
            pgEmpresaId !== null && options?.authPools
              ? await getFullCompanySettingsPg(options.authPools.appPool, pgEmpresaId)
              : fallbackCompanyProfiles.getFull(tenantId);

          const modCheck = checkModuleAccess(activeSettings.activeNiches, pathname);
          if (!modCheck.ok) {
            sendJson(res, modCheck.statusCode, { error: modCheck.error });
            return;
          }

          const usePg = pgEmpresaId !== null && Boolean(options?.authPools);
          const appPool = options?.authPools?.appPool;

          // H2 (D-65r): UMA tabela rota -> papeis. Rota fora da tabela nao responde; o papel e conferido aqui, no servidor.
          const garagePolicy = findRoutePolicy(GARAGE_ROUTE_POLICIES, method, pathname.slice('/api/v1/renave-dealer/'.length));
          if (!garagePolicy) {
            sendJson(res, 404, { error: `Rota nao encontrada: ${method} ${pathname}` });
            return;
          }
          const garageAuthz = authorizePolicy(garagePolicy, auth.role);
          if (!garageAuthz.ok) {
            sendJson(res, garageAuthz.statusCode, { error: garageAuthz.error });
            return;
          }
          // gravacao: o corpo e lido UMA vez aqui; app antigo (sem versao no cabecalho ou sem o marcador de contrato) -> 409 (D-86)
          let garageBody: Record<string, unknown> = {};
          if (garagePolicy.write || method === 'POST') {
            garageBody = await readJsonBody<Record<string, unknown>>(req);
            if (garagePolicy.write && (!hasAppVersionHeader(req) || !hasGarageContract(garageBody))) {
              sendJson(res, 409, { error: GARAGE_STALE_MESSAGE, code: 'APP_DESATUALIZADO' });
              return;
            }
            delete garageBody.contratoGaragem;
          }
          // D-83: gravacao e leitura sensivel releem papel e situacao no banco (o token vale 8 h)
          if (usePg && (garagePolicy.write || garagePolicy.freshRead)) {
            const fresh = await recheckUserAccess(appPool!, pgEmpresaId!, auth.sub, auth.role);
            if (!fresh.ok) {
              sendJson(res, fresh.statusCode, { error: fresh.error });
              return;
            }
          }
          const takeBody = <T,>(): T => garageBody as unknown as T;

          try {
            // G4: painel, Livro art. 330 completo, parametros e preco anunciado (modulo proprio)
            const panelHandled = await handleRenaveDealerPanelRoute({
              method,
              pathname,
              query: parsedUrl.searchParams,
              actor: { id: auth.sub, role: auth.role },
              tenantId,
              pg: usePg ? { pool: appPool!, empresaId: pgEmpresaId! } : null,
              local: { dealer: fallbackRenaveDealer, settings: fallbackPanelSettings },
              readiness: activeSettings.readiness,
              readBody: () => Promise.resolve(garageBody),
              send: (status, body) => sendJson(res, status, body),
            });
            if (panelHandled) return;
            if (method === 'GET' && pathname === '/api/v1/renave-dealer/overview') {
              const ov = usePg
                ? await getRenaveDealerOverviewPg(appPool!, pgEmpresaId!)
                : fallbackRenaveDealer.getOverview(
                    tenantId,
                    activeSettings.dealerUf || null,
                    activeSettings.dealerCnaePrincipal,
                    activeSettings.renaveIntegratorProvider,
                    Boolean(activeSettings.dealerUf),
                  );
              sendJson(res, 200, { ...ov, vehicles: ov.vehicles.map(toPublicVehicle) });
              return;
            }

            if (method === 'GET' && pathname === '/api/v1/renave-dealer/people') {
              const people = usePg
                ? await listDealerPeoplePg(appPool!, pgEmpresaId!)
                : [...fallbackRenaveDealer.getPeople(tenantId)].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));
              // D-70r: a lista mostra o CPF mascarado para TODOS os papeis; o numero inteiro so na ficha
              sendJson(res, 200, people.map((pe) => ({ ...pe, document: maskPersonDocument(pe.personType, pe.document) })));
              return;
            }

            if (method === 'GET' && pathname === '/api/v1/renave-dealer/people/export') {
              const everyone = usePg
                ? await listDealerPeoplePg(appPool!, pgEmpresaId!)
                : [...fallbackRenaveDealer.getPeople(tenantId)].sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'));
              if (usePg) await recordPeopleExportPg(appPool!, pgEmpresaId!, auth.sub, everyone.length);
              const csvCell = (v: unknown) => {
                const raw = String(v ?? '');
                const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
                return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
              };
              const csvLines = [
                ['Tipo', 'CPF / CNPJ', 'Nome / Razão social', 'Telefone', 'E-mail', 'Cidade', 'UF'].join(';'),
                ...everyone.map((pe) =>
                  [pe.personType, maskPersonDocument(pe.personType, pe.document), pe.fullName, pe.phone, pe.email, pe.city, pe.uf].map(csvCell).join(';'),
                ),
              ];
              res.writeHead(200, {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': 'attachment; filename="clientes-parceiros-garagem.csv"',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'no-store',
              });
              res.end(`\uFEFF${csvLines.join('\r\n')}\r\n`);
              return;
            }

            const personMatch = /^\/api\/v1\/renave-dealer\/people\/([^/]+)$/.exec(pathname);
            if (method === 'GET' && personMatch) {
              const personId = matchGroup(personMatch, 1);
              const person = usePg
                ? await getDealerPersonPg(appPool!, pgEmpresaId!, personId)
                : (fallbackRenaveDealer.getPeople(tenantId).find((pe) => pe.id === personId) ?? null);
              if (!person) {
                sendJson(res, 404, { error: 'Pessoa nao encontrada nesta loja.' });
                return;
              }
              // D-70r: CPF inteiro so para gerente e dono; o balcao ve o numero mascarado
              const canSeeFullCpf = auth.role === 'ADMIN' || auth.role === 'FLEET_MANAGER';
              sendJson(res, 200, canSeeFullCpf ? person : { ...person, document: maskPersonDocument(person.personType, person.document) });
              return;
            }

            // I-2: procura pelo numero inteiro (no corpo: nao vai para URL, log nem trilha) e devolve so o mascarado
            if (method === 'POST' && pathname === '/api/v1/renave-dealer/people/lookup') {
              if (!allowDocumentLookup(`${tenantId}:${auth.sub}`)) {
                sendJson(res, 429, { error: 'Muitas consultas de documento seguidas. Aguarde um minuto e tente de novo.' });
                return;
              }
              if (!allowDocumentLookupDaily(`${tenantId}:${auth.sub}`)) {
                sendJson(res, 429, { error: 'Limite diário de consultas de documento atingido. Procure o gerente.' });
                return;
              }
              const documento = normalizeLookupDocument(takeBody<{ documento?: unknown }>().documento);
              if (!documento) {
                sendJson(res, 422, { error: 'Informe o documento completo: CPF com 11 dígitos ou CNPJ com 14 caracteres.' });
                return;
              }
              const found = usePg
                ? await findDealerPersonByDocumentPg(appPool!, pgEmpresaId!, documento)
                : (fallbackRenaveDealer.getPeople(tenantId).find((pe) => pe.document === documento) ?? null);
              sendJson(res, 200, found
                ? { encontrada: true, pessoa: { id: found.id, fullName: found.fullName, personType: found.personType, document: maskPersonDocument(found.personType, found.document) } }
                : { encontrada: false });
              return;
            }

            if (method === 'POST' && pathname === '/api/v1/renave-dealer/people') {
              const body = takeBody<{
                personType: 'PF' | 'PJ';
                document: string;
                fullName: string;
                phone?: string | null;
                email?: string | null;
                city?: string | null;
                uf?: string | null;
                roleTags?: string[];
              }>();
              // POST responde "ja cadastrado": para o balcao conta nos mesmos tetos da consulta de documento
              if (auth.role === 'OPERATOR') {
                if (!allowDocumentLookup(`${tenantId}:${auth.sub}`)) {
                  sendJson(res, 429, { error: 'Muitas consultas de documento seguidas. Aguarde um minuto e tente de novo.' });
                  return;
                }
                if (!allowDocumentLookupDaily(`${tenantId}:${auth.sub}`)) {
                  sendJson(res, 429, { error: 'Limite diário de consultas de documento atingido. Procure o gerente.' });
                  return;
                }
              }
              const saved = usePg
                ? await createDealerPersonPg(appPool!, pgEmpresaId!, auth.sub, body)
                : fallbackRenaveDealer.upsertPerson(tenantId, body);
              sendJson(res, 201, { ...saved, document: maskPersonDocument(saved.personType, saved.document) });
              return;
            }

            if (method === 'PATCH' && personMatch) {
              const personId = matchGroup(personMatch, 1);
              const body = takeBody<RenavePersonPatch>();
              const saved = usePg
                ? await updateDealerPersonPg(appPool!, pgEmpresaId!, auth.sub, auth.role, personId, body)
                : fallbackRenaveDealer.updatePerson(tenantId, auth.role, personId, body);
              sendJson(res, 200, { ...saved, document: maskPersonDocument(saved.personType, saved.document) });
              return;
            }

            if (method === 'POST' && pathname === '/api/v1/renave-dealer/vehicles') {
              const body = takeBody<{
                vinChassi: string;
                plate: string;
                renavam: string;
                brand: string;
                model: string;
                version?: string | null;
                yearFab: number;
                yearModel: number;
                color?: string;
                odometerKm?: number;
                crvNumber?: string | null;
                crvType?: 'DIGITAL' | 'PAPEL';
                crvSecurityCode?: string | null;
                uf?: string;
                purchaseValueCents?: number;
                prepCostCents?: number;
              }>();
              const saved = usePg
                ? await createStockVehicleEvaluationPg(appPool!, pgEmpresaId!, auth.sub, body)
                : fallbackRenaveDealer.createVehicle(tenantId, body);
              sendJson(res, 201, toPublicVehicle(saved));
              return;
            }

            const aptMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/aptitude$/.exec(pathname);
            if (method === 'POST' && aptMatch) {
              const body = takeBody<{
                hasOpenDebts?: boolean;
                hasActiveGravame?: boolean;
                notes?: string;
                aptitudeSource?: string;
              }>();
              const result = usePg
                ? await runAptitudeCheckPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(aptMatch, 1), body)
                : fallbackRenaveDealer.runAptitude(tenantId, auth.sub, matchGroup(aptMatch, 1), body);
              sendJson(res, 200, { ...result, vehicle: toPublicVehicle(result.vehicle) });
              return;
            }

            const entryMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/entry$/.exec(pathname);
            if (method === 'POST' && entryMatch) {
              const body = takeBody<{
                entryMode: 'USADO_TERCEIRO' | 'VEICULO_PROPRIO';
                sellerPersonId?: string | null;
                purchaseValueCents: number;
                prepCostCents?: number;
                nfeEntryNumber?: string | null;
                nfeEntryKey?: string | null;
                sellerSignedAt?: string | null;
                idempotencyKey?: string;
                stockEntryAt?: string | null;
                readyForSaleAt?: string | null;
              }>();
              const result = usePg
                ? await submitRenaveStockEntryPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(entryMatch, 1), body, { allowRepurchase: false })
                : fallbackRenaveDealer.submitEntry(tenantId, auth.sub, matchGroup(entryMatch, 1), body, { allowRepurchase: false });
              sendJson(res, 200, { ...result, vehicle: toPublicVehicle(result.vehicle) });
              return;
            }

            const saleMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/sale-exit$/.exec(pathname);
            if (method === 'POST' && saleMatch) {
              const body = takeBody<{
                buyerPersonId: string;
                saleValueCents: number;
                nfeExitNumber: string;
                nfeExitKey: string;
                crvNumber?: string | null;
                crvSecurityCode?: string | null;
                idempotencyKey?: string;
                soldAt?: string | null;
                belowCostReason?: string;
              }>();
              // D-66r: o custo vem do banco (linha travada), nunca do corpo; so o papel e o motivo entram
              const storeDocuments = await garageStoreDocuments(usePg ? appPool! : null, pgEmpresaId, auth.cnpj);
              const saleOpts = { actorRole: auth.role, belowCostReason: body.belowCostReason, storeDocuments };
              const result = usePg
                ? await submitRenaveSaleExitPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(saleMatch, 1), body, saleOpts)
                : fallbackRenaveDealer.submitSaleExit(tenantId, auth.sub, matchGroup(saleMatch, 1), body, saleOpts);
              sendJson(res, 200, { ...result, vehicle: toPublicVehicle(result.vehicle) });
              return;
            }

            const crvMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/confirm-crv$/.exec(pathname);
            if (method === 'POST' && crvMatch) {
              const body = takeBody<{ newCrvIssuedAt?: string; evidenceNote?: string }>();
              const result = usePg
                ? await confirmNewCrvIssuedPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(crvMatch, 1), body)
                : fallbackRenaveDealer.confirmCrv(tenantId, auth.sub, matchGroup(crvMatch, 1), body);
              sendJson(res, 200, toPublicVehicle(result));
              return;
            }

            const linkedMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/flag-linked$/.exec(pathname);
            if (method === 'POST' && linkedMatch) {
              const body = takeBody<{ reason?: string; kind?: string }>();
              const result = usePg
                ? await flagLinkedStockPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(linkedMatch, 1), body.reason || '', body.kind)
                : fallbackRenaveDealer.flagLinked(tenantId, matchGroup(linkedMatch, 1), body.reason || '', body.kind);
              sendJson(res, 200, toPublicVehicle(result));
              return;
            }

            const regularizeMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/regularize-linked$/.exec(pathname);
            if (method === 'POST' && regularizeMatch) {
              const body = takeBody<RenaveRegularizeInput>();
              const result = usePg
                ? await regularizeLinkedStockPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(regularizeMatch, 1), body)
                : fallbackRenaveDealer.regularizeLinked(tenantId, auth.sub, matchGroup(regularizeMatch, 1), body);
              const aviso = result.stockState === 'ESTOQUE_VINCULADO' ? { aviso: LINKED_KEPT_MESSAGE } : {};
              sendJson(res, 200, { ...toPublicVehicle(result), ...aviso });
              return;
            }

            const vehicleMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)$/.exec(pathname);
            if (method === 'PATCH' && vehicleMatch) {
              const body = takeBody<RenaveVehiclePatch>();
              const result = usePg
                ? await editStockVehiclePg(appPool!, pgEmpresaId!, auth.sub, auth.role, matchGroup(vehicleMatch, 1), body)
                : fallbackRenaveDealer.editVehicle(tenantId, auth.role, matchGroup(vehicleMatch, 1), body);
              sendJson(res, 200, toPublicVehicle(result));
              return;
            }

            const costsMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/costs$/.exec(pathname);
            if (method === 'PATCH' && costsMatch) {
              const body = takeBody<RenavePrepCostInput>();
              const result = usePg
                ? await editPrepCostPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(costsMatch, 1), body)
                : fallbackRenaveDealer.editPrepCost(tenantId, matchGroup(costsMatch, 1), body);
              sendJson(res, 200, { ...result, vehicle: toPublicVehicle(result.vehicle) });
              return;
            }

            // estorno, cancelamento e desfazer: a mesma operacao CANCELAMENTO, um tipo por rota
            const cancelEntryMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/cancel-entry$/.exec(pathname);
            const cancelSaleMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/cancel-sale$/.exec(pathname);
            const undoCrvMatch = /^\/api\/v1\/renave-dealer\/vehicles\/([^/]+)\/undo-crv$/.exec(pathname);
            const undoMatch = cancelEntryMatch ?? cancelSaleMatch ?? undoCrvMatch;
            if (method === 'POST' && undoMatch) {
              const kind = cancelEntryMatch ? 'ENTRADA' : cancelSaleMatch ? 'VENDA' : 'CONFIRMACAO';
              const body = takeBody<{ reason?: string }>();
              const result = usePg
                ? await cancelRenaveOperationPg(appPool!, pgEmpresaId!, auth.sub, matchGroup(undoMatch, 1), kind, body)
                : fallbackRenaveDealer.cancelOperation(tenantId, auth.sub, matchGroup(undoMatch, 1), kind, body);
              sendJson(res, 200, { ...result, vehicle: toPublicVehicle(result.vehicle) });
              return;
            }

            if (method === 'GET' && pathname === '/api/v1/renave-dealer/electronic-book') {
              if (usePg) {
                const book = await getElectronicBookArt330Pg(appPool!, pgEmpresaId!);
                sendJson(res, 200, book);
                return;
              }
              const ov = fallbackRenaveDealer.getOverview(
                tenantId,
                activeSettings.dealerUf || null,
                activeSettings.dealerCnaePrincipal,
                activeSettings.renaveIntegratorProvider,
              );
              const book = listBookLocal(fallbackRenaveDealer, tenantId, null);
              sendJson(res, 200, {
                legalBasis: 'Art. 330 do CTB + Resolucao CONTRAN 1.026/2026 (Livro Eletronico RENAVE)',
                generatedAtIso: new Date().toISOString(),
                pilotUf: ov.pilotUf,
                totalVehicles: ov.vehicles.length,
                totalOperations: book.total,
                divergences: ov.divergences,
                entries: book.entries,
              });
              return;
            }

            if (method === 'PUT' && pathname === '/api/v1/renave-dealer/uf-fees') {
              const authz = requireAdmin(auth.role, 'alterar taxas e regras por UF');
              if (!authz.ok) {
                sendJson(res, authz.statusCode, { error: authz.error });
                return;
              }
              const body = takeBody<RenaveUfFeeConfig>();
              const saved = usePg
                ? await upsertUfFeeConfigPg(appPool!, pgEmpresaId!, auth.sub, body)
                : fallbackRenaveDealer.upsertUfFees(tenantId, body);
              sendJson(res, 200, saved);
              return;
            }
          } catch (err) {
            if (err instanceof RenaveDealerError || err instanceof FiscalError) {
              sendJson(res, err.statusCode, { error: err.message });
              return;
            }
            // duplicidade em portugues de garagem (o 23505 global diz "placa, RENAVAM, CPF ou AIT", que e da frota)
            const pgDup = err as { code?: string; constraint?: string; detail?: string } | null;
            if (pgDup?.code === '23505') {
              const where = `${pgDup.constraint ?? ''} ${pgDup.detail ?? ''}`;
              if (/vin_chassi/.test(where)) {
                sendJson(res, 409, { error: 'Chassi ja cadastrado nesta loja: abra a ficha do veiculo.' });
                return;
              }
              // indice unico do cancelamento: duplo clique que passou pela checagem de estado
              if (/renave_ops_cancels/.test(where)) {
                sendJson(res, 409, { error: 'Operacao ja cancelada.' });
                return;
              }
              if (/document/.test(where)) {
                sendJson(res, 409, { error: 'Ja existe pessoa com este documento nesta loja.' });
                return;
              }
              if (/idempotency_key/.test(where)) {
                sendJson(res, 409, { error: 'Operacao ja registrada.' });
                return;
              }
            }
            throw err;
          }
        }

        // Guarda bilateral de modulo para rotas exclusivas de Frota (AUD-N7-01 / D-14)
        const FLEET_ONLY_PREFIXES = [
          '/api/v1/control-tower',
          '/api/v1/vehicles',
          '/api/v1/drivers',
          '/api/v1/fines',
          '/api/v1/assignments',
          '/api/v1/tco',
        ];
        if (
          FLEET_ONLY_PREFIXES.some(
            (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
          )
        ) {
          const activeSettings =
            pgEmpresaId !== null && options?.authPools
              ? await getFullCompanySettingsPg(options.authPools.appPool, pgEmpresaId)
              : fallbackCompanyProfiles.getFull(tenantId);
          const modCheck = checkModuleAccess(activeSettings.activeNiches, pathname);
          if (!modCheck.ok) {
            sendJson(res, modCheck.statusCode, { error: modCheck.error });
            return;
          }
        }

        // Rotas reais PostgreSQL (RLS+FORCE via frotas_app)
        if (pgEmpresaId !== null && options?.authPools) {
          const { appPool } = options.authPools;

          if (method === 'GET' && pathname === '/api/v1/control-tower/overview') {
            const overview = await getControlTowerOverviewPg(appPool, pgEmpresaId, {
              period: parsedUrl.searchParams.get('period'),
              from: parsedUrl.searchParams.get('from'),
              to: parsedUrl.searchParams.get('to'),
            });
            sendJson(res, 200, overview);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/vehicles') {
            sendJson(res, 200, { items: await listVehiclesPg(appPool, pgEmpresaId) });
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
            // M2: CPF mascarado e sem recalcular o overview inteiro
            sendJson(res, 200, { items: await listDriversPg(appPool, pgEmpresaId) });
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
            sendJson(res, 200, { items: await listFinesPg(appPool, pgEmpresaId) });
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
              notificationDate?: string | null;
              sneDeadlineIso?: string;
              driverIdDeadlineIso?: string;
              sneEligible?: boolean | null;
              admiteIndicacao?: boolean | null;
            }>(req);
            if (!hasFineContractV2(req, body)) {
              sendJson(res, 409, { error: STALE_APP_VERSION_MESSAGE, code: 'APP_DESATUALIZADO' });
              return;
            }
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
              notificationDate: body.notificationDate,
              sneDeadlineIso: body.sneDeadlineIso,
              driverIdDeadlineIso: body.driverIdDeadlineIso,
              sneEligible: body.sneEligible,
              admiteIndicacao: body.admiteIndicacao,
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
              matchGroup(dispatchMatch, 1),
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
              matchGroup(confirmMatch, 1),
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
            if (reasonContainsPersonalDocument(body.reason)) {
              sendJson(res, 422, { error: REASON_WITH_DOCUMENT_MESSAGE });
              return;
            }
            const result = await contestDriverNominationPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              matchGroup(contestMatch, 1),
              { reason: body.reason, ipAddress: clientIp },
            );
            sendJson(res, 200, result);
            return;
          }

          // B3: cancelar auto (multa com trilha nao e excluida); motivo obrigatorio
          const cancelFineMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/cancel$/);
          if (method === 'POST' && cancelFineMatch) {
            const body = await readJsonBody<{ reason?: string }>(req);
            if (!body.reason?.trim()) {
              sendJson(res, 400, { error: 'Informe o motivo do cancelamento.' });
              return;
            }
            if (reasonContainsPersonalDocument(body.reason)) {
              sendJson(res, 422, { error: REASON_WITH_DOCUMENT_MESSAGE });
              return;
            }
            const result = await cancelFinePg(appPool, pgEmpresaId, auth.sub, matchGroup(cancelFineMatch, 1), {
              reason: body.reason,
            });
            sendJson(res, 200, result);
            return;
          }

          const vehicleIdMatch = pathname.match(/^\/api\/v1\/vehicles\/([^/]+)$/);
          if (method === 'PUT' && vehicleIdMatch) {
            if (!hasAppVersionHeader(req)) {
              sendJson(res, 409, { error: STALE_APP_VERSION_MESSAGE, code: 'APP_DESATUALIZADO' });
              return;
            }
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
            const updated = await updateVehiclePg(appPool, pgEmpresaId, auth.sub, matchGroup(vehicleIdMatch, 1), {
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
            const deleted = await deleteVehiclePg(appPool, pgEmpresaId, auth.sub, matchGroup(vehicleIdMatch, 1));
            sendJson(res, 200, deleted);
            return;
          }

          const driverIdMatch = pathname.match(/^\/api\/v1\/drivers\/([^/]+)$/);
          if (method === 'PUT' && driverIdMatch) {
            if (!hasAppVersionHeader(req)) {
              sendJson(res, 409, { error: STALE_APP_VERSION_MESSAGE, code: 'APP_DESATUALIZADO' });
              return;
            }
            const body = await readJsonBody<{
              name?: string;
              cpf?: string;
              cnhNumber?: string;
              cnhCategory?: string;
              cnhExpiresAt?: string;
              phoneWhatsapp?: string;
              status?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE';
            }>(req);
            // M2: as listas devolvem CPF mascarado; na edicao o CPF e opcional (sem ele, o gravado nao muda)
            if (!body.name || !body.cnhNumber || !body.cnhExpiresAt) {
              sendJson(res, 400, {
                error: 'Campos obrigatorios: name, cnhNumber e cnhExpiresAt.',
              });
              return;
            }
            const updated = await updateDriverPg(appPool, pgEmpresaId, auth.sub, matchGroup(driverIdMatch, 1), {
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
            const deleted = await deleteDriverPg(appPool, pgEmpresaId, auth.sub, matchGroup(driverIdMatch, 1));
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/fines/dispatch-batch') {
            const body = await readJsonBody<{ fineIds?: string[] }>(req);
            const ids = Array.isArray(body.fineIds) ? body.fineIds : [];
            const results = [];
            const blocked: Array<{ fineId: string; code: string; reason: string }> = [];
            for (const fid of ids) {
              try {
                results.push(
                  await dispatchZeroAppLinkPg(appPool, pgEmpresaId, auth.sub, fid, {
                    cnpjDigits: auth.cnpj,
                  }),
                );
              } catch (err) {
                // multa sem condutor / sem prazo de fonte: bloqueada e listada, o lote segue
                if (err instanceof FineFlowBlockedError) {
                  blocked.push({ fineId: fid, code: err.code, reason: err.message });
                  continue;
                }
                throw err;
              }
            }
            sendJson(res, 200, { dispatchedCount: results.length, items: results, blockedCount: blocked.length, blocked });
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
              infractionDateIso?: string;
              notificationDate?: string | null;
              sneEligible?: boolean | null;
              admiteIndicacao?: boolean | null;
              sneDeadlineIso?: string | null;
              driverIdDeadlineIso?: string | null;
              driverId?: string | null;
              status?: string;
            }>(req);
            if (!hasFineContractV2(req, body)) {
              sendJson(res, 409, { error: STALE_APP_VERSION_MESSAGE, code: 'APP_DESATUALIZADO' });
              return;
            }
            if (!body.plate || !body.aitNumber || !body.description || body.originalAmountCents === undefined) {
              sendJson(res, 400, {
                error: 'Campos obrigatorios: plate, aitNumber, description e originalAmountCents.',
              });
              return;
            }
            const updated = await updateFinePg(appPool, pgEmpresaId, auth.sub, matchGroup(fineIdMatch, 1), {
              plate: body.plate,
              aitNumber: body.aitNumber,
              issuingAgency: body.issuingAgency,
              infractionCode: body.infractionCode,
              description: body.description,
              originalAmountCents: Number(body.originalAmountCents),
              infractionDateIso: body.infractionDateIso,
              notificationDate: body.notificationDate,
              sneEligible: body.sneEligible,
              admiteIndicacao: body.admiteIndicacao,
              sneDeadlineIso: body.sneDeadlineIso,
              driverIdDeadlineIso: body.driverIdDeadlineIso,
              driverId: body.driverId,
              status: body.status,
            });
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'DELETE' && fineIdMatch) {
            const deleted = await deleteFinePg(appPool, pgEmpresaId, auth.sub, matchGroup(fineIdMatch, 1));
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/users') {
            const items = await listUsersPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/users') {
            const authz = requireAdmin(auth.role, 'criar usuarios da empresa');
            if (!authz.ok) {
              sendJson(res, authz.statusCode, { error: authz.error });
              return;
            }
            const body = await readJsonBody<{
              nome?: string;
              sobrenome?: string;
              email?: string | null;
              senha?: string;
              role?: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
              deveTrocarSenha?: boolean;
            }>(req);
            const roleCheck = assertCanAssignRole(auth.role, body.role);
            if (!roleCheck.ok) {
              sendJson(res, roleCheck.statusCode, { error: roleCheck.error });
              return;
            }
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
            const authz = requireAdmin(auth.role, 'editar usuarios ou alterar permissoes');
            if (!authz.ok) {
              sendJson(res, authz.statusCode, { error: authz.error });
              return;
            }
            const body = await readJsonBody<{
              nome?: string;
              sobrenome?: string;
              email?: string | null;
              role?: 'ADMIN' | 'FLEET_MANAGER' | 'OPERATOR';
              deveTrocarSenha?: boolean;
              ativo?: boolean;
              senha?: string;
            }>(req);
            const roleCheck = assertCanAssignRole(auth.role, body.role);
            if (!roleCheck.ok) {
              sendJson(res, roleCheck.statusCode, { error: roleCheck.error });
              return;
            }
            if (!body.nome || !body.sobrenome) {
              sendJson(res, 400, { error: 'Informe nome e sobrenome.' });
              return;
            }
            const updated = await updateUserPg(appPool, pgEmpresaId, matchGroup(userIdMatch, 1), {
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
            const authz = requireAdmin(auth.role, 'excluir usuarios da empresa');
            if (!authz.ok) {
              sendJson(res, authz.statusCode, { error: authz.error });
              return;
            }
            const deleted = await deleteUserPg(appPool, pgEmpresaId, matchGroup(userIdMatch, 1), auth.sub);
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
            const authz = requireAdmin(auth.role, 'enviar certificado digital e-CNPJ A1');
            if (!authz.ok) {
              sendJson(res, authz.statusCode, { error: authz.error });
              return;
            }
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
            if (body.subjectCnpjOverride && process.env.NODE_ENV !== 'test') {
              sendJson(res, 422, {
                error: 'O campo subjectCnpjOverride nao e permitido fora de ambiente de testes.',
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
            const authz = requireAdmin(auth.role, 'revogar certificado digital e-CNPJ A1');
            if (!authz.ok) {
              sendJson(res, authz.statusCode, { error: authz.error });
              return;
            }
            const revoked = await revokeCertificateA1RlsPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              matchGroup(certRevokeMatch, 1),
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
            // A2/C3: simulador so existe em development/test (ausente ou qualquer outro valor: a rota nao existe)
            if (!isSerproSimulatorAllowed(process.env.NODE_ENV)) {
              sendJson(res, 404, { error: 'Rota nao encontrada.' });
              return;
            }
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
              matchGroup(demobStatusMatch, 1),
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

          if (method === 'GET' && pathname === '/api/v1/assignments') {
            const items = await listAssignmentsPg(appPool, pgEmpresaId);
            sendJson(res, 200, { items });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/assignments') {
            const body = await readJsonBody<{
              vehicleId?: string;
              driverId?: string;
              startedAtIso?: string;
              endedAtIso?: string | null;
              source?: AssignmentSource;
              closePreviousActive?: boolean;
            }>(req);
            if (!body.vehicleId || !body.driverId) {
              sendJson(res, 400, { error: 'Informe vehicleId e driverId.' });
              return;
            }
            const created = await createAssignmentPg(appPool, pgEmpresaId, auth.sub, {
              vehicleId: body.vehicleId,
              driverId: body.driverId,
              startedAtIso: body.startedAtIso,
              endedAtIso: body.endedAtIso,
              source: body.source,
              closePreviousActive: body.closePreviousActive,
            });
            sendJson(res, 201, created);
            return;
          }

          const closeAssignMatch = pathname.match(/^\/api\/v1\/assignments\/([^/]+)\/close$/);
          if (method === 'POST' && closeAssignMatch) {
            const body = await readJsonBody<{ endedAtIso?: string }>(req);
            const closed = await closeAssignmentPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              matchGroup(closeAssignMatch, 1),
              body.endedAtIso,
            );
            sendJson(res, 200, closed);
            return;
          }

          const settleFineMatch = pathname.match(/^\/api\/v1\/fines\/([^/]+)\/settle$/);
          if (method === 'POST' && settleFineMatch) {
            const body = await readJsonBody<{
              mode?: 'PAID_SNE' | 'PAID_FULL';
              paidAmountCents?: number;
              paidAtIso?: string;
              receiptRef?: string;
            }>(req);
            if (body.mode !== 'PAID_SNE' && body.mode !== 'PAID_FULL') {
              sendJson(res, 400, { error: 'Informe mode: PAID_SNE ou PAID_FULL.' });
              return;
            }
            const settled = await settleFinePg(appPool, pgEmpresaId, auth.sub, matchGroup(settleFineMatch, 1), {
              mode: body.mode,
              paidAmountCents: body.paidAmountCents,
              paidAtIso: body.paidAtIso,
              receiptRef: body.receiptRef,
            });
            sendJson(res, 200, settled);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/documents') {
            const vehicleId = parsedUrl.searchParams.get('vehicleId') ?? undefined;
            const items = await listVehicleDocumentsPg(appPool, pgEmpresaId, vehicleId);
            sendJson(res, 200, { items });
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/documents') {
            const body = await readJsonBody<{
              vehicleId?: string;
              docType?: VehicleDocType;
              exerciseYear?: number | null;
              fileName?: string;
              mimeType?: string;
              contentBase64?: string;
              expiresAtIso?: string | null;
            }>(req);
            if (!body.vehicleId || !body.docType || !body.fileName || !body.mimeType || !body.contentBase64) {
              sendJson(res, 400, {
                error: 'Informe vehicleId, docType, fileName, mimeType e contentBase64.',
              });
              return;
            }
            const created = await uploadVehicleDocumentPg(appPool, pgEmpresaId, auth.sub, {
              vehicleId: body.vehicleId,
              docType: body.docType,
              exerciseYear: body.exerciseYear,
              fileName: body.fileName,
              mimeType: body.mimeType,
              contentBase64: body.contentBase64,
              expiresAtIso: body.expiresAtIso,
            });
            sendJson(res, 201, created);
            return;
          }

          const docDownloadMatch = pathname.match(/^\/api\/v1\/documents\/([^/]+)\/download$/);
          if (method === 'GET' && docDownloadMatch) {
            const doc = await downloadVehicleDocumentPg(appPool, pgEmpresaId, matchGroup(docDownloadMatch, 1));
            sendJson(res, 200, doc);
            return;
          }

          const docIdMatch = pathname.match(/^\/api\/v1\/documents\/([^/]+)$/);
          if (method === 'DELETE' && docIdMatch) {
            const deleted = await deleteVehicleDocumentPg(appPool, pgEmpresaId, auth.sub, matchGroup(docIdMatch, 1));
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/tco/overview') {
            const tco = await getTcoOverviewPg(appPool, pgEmpresaId);
            sendJson(res, 200, tco);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/tco/fuel-logs') {
            const body = await readJsonBody<{
              vehicleId?: string;
              driverId?: string | null;
              fueledAtIso?: string;
              odometerKm?: number;
              fuelType?: FuelType;
              liters?: number;
              totalCostCents?: number;
              stationName?: string | null;
              notes?: string | null;
            }>(req);
            if (
              !body.vehicleId ||
              body.odometerKm === undefined ||
              !body.fuelType ||
              body.liters === undefined ||
              body.totalCostCents === undefined
            ) {
              sendJson(res, 400, {
                error: 'Informe vehicleId, odometerKm, fuelType, liters e totalCostCents.',
              });
              return;
            }
            const created = await createFuelLogPg(appPool, pgEmpresaId, auth.sub, {
              vehicleId: body.vehicleId,
              driverId: body.driverId,
              fueledAtIso: body.fueledAtIso,
              odometerKm: Number(body.odometerKm),
              fuelType: body.fuelType,
              liters: Number(body.liters),
              totalCostCents: Number(body.totalCostCents),
              stationName: body.stationName,
              notes: body.notes,
            });
            sendJson(res, 201, created);
            return;
          }

          const fuelIdMatch = pathname.match(/^\/api\/v1\/tco\/fuel-logs\/([^/]+)$/);
          if (method === 'DELETE' && fuelIdMatch) {
            const deleted = await deleteFuelLogPg(appPool, pgEmpresaId, auth.sub, matchGroup(fuelIdMatch, 1));
            sendJson(res, 200, deleted);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/tco/maintenance') {
            const body = await readJsonBody<{
              vehicleId?: string;
              orderType?: MaintenanceOrderType;
              status?: MaintenanceOrderStatus;
              description?: string;
              providerName?: string | null;
              odometerKm?: number;
              nextDueKm?: number | null;
              nextDueDateIso?: string | null;
              costCents?: number;
            }>(req);
            if (!body.vehicleId || !body.orderType || !body.description) {
              sendJson(res, 400, {
                error: 'Informe vehicleId, orderType e description.',
              });
              return;
            }
            const created = await createMaintenanceOrderPg(appPool, pgEmpresaId, auth.sub, {
              vehicleId: body.vehicleId,
              orderType: body.orderType,
              status: body.status,
              description: body.description,
              providerName: body.providerName,
              odometerKm: body.odometerKm,
              nextDueKm: body.nextDueKm,
              nextDueDateIso: body.nextDueDateIso,
              costCents: body.costCents,
            });
            sendJson(res, 201, created);
            return;
          }

          const maintStatusMatch = pathname.match(/^\/api\/v1\/tco\/maintenance\/([^/]+)\/status$/);
          if (method === 'PATCH' && maintStatusMatch) {
            const body = await readJsonBody<{
              status?: MaintenanceOrderStatus;
              costCents?: number;
            }>(req);
            if (!body.status) {
              sendJson(res, 400, { error: 'Informe o novo status da ordem de manutencao.' });
              return;
            }
            const updated = await updateMaintenanceStatusPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              matchGroup(maintStatusMatch, 1),
              { status: body.status, costCents: body.costCents },
            );
            sendJson(res, 200, updated);
            return;
          }

          if (method === 'GET' && pathname === '/api/v1/alerts/overview') {
            const overview = await getAlertOverviewPg(appPool, pgEmpresaId);
            sendJson(res, 200, overview);
            return;
          }

          if (method === 'PUT' && pathname === '/api/v1/alerts/config') {
            const authz = requireAdmin(auth.role, 'alterar a configuracao do robo de alertas');
            if (!authz.ok) {
              sendJson(res, authz.statusCode, { error: authz.error });
              return;
            }
            const body = await readJsonBody<{
              enabled?: boolean;
              managerWhatsapp?: string | null;
              notifyDriversWhatsapp?: boolean;
              alertDaysTiers?: number[];
              nicUrgentHours?: number;
              checkIntervalMinutes?: number;
            }>(req);
            const saved = await updateAlertConfigPg(appPool, pgEmpresaId, auth.sub, body);
            sendJson(res, 200, saved);
            return;
          }

          if (method === 'POST' && pathname === '/api/v1/alerts/sweep') {
            const body = await readJsonBody<{ dryRun?: boolean }>(req);
            const result = await runAlertSweepForTenantPg(appPool, pgEmpresaId, auth.sub, {
              cnpjDigits: auth.cnpj,
              dryRun: Boolean(body.dryRun),
            });
            sendJson(res, 200, result);
            return;
          }

          const ackAlertMatch = pathname.match(/^\/api\/v1\/alerts\/([^/]+)\/ack$/);
          if (method === 'POST' && ackAlertMatch) {
            const out = await acknowledgeAlertDispatchPg(
              appPool,
              pgEmpresaId,
              auth.sub,
              matchGroup(ackAlertMatch, 1),
            );
            sendJson(res, 200, out);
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
              admiteIndicacao: f.admiteIndicacao,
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
              cnhCategory: (body.cnhCategory ?? '').toUpperCase(),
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
          const fineId = matchGroup(nominateMatch, 1);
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
          const fineId = matchGroup(paySneMatch, 1);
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
              admiteIndicacao: f.admiteIndicacao,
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
            { key: string; label: string; finesCount: number; totalOriginalCents: number; pendingNicRiskCents: number; nicSemDadoCount: number }
          >();
          const byDriverMap = new Map<
            string,
            { key: string; label: string; finesCount: number; totalOriginalCents: number; pendingNicRiskCents: number; nicSemDadoCount: number }
          >();

          for (const f of fines) {
            // D-56: NIC so para multa que admite indicacao; sem dado entra na contagem "sem dado", nunca como zero
            const nicResult = f.driverIdentificationPending
              ? nicRiskForFine({ originalCents: f.originalAmountCents, admiteIndicacao: f.admiteIndicacao })
              : null;
            const nicRisk = nicResult?.status === 'RISCO' ? nicResult.nicCents : 0;
            const nicSemDado = nicResult?.status === 'SEM_DADO' ? 1 : 0;
            const p = byPlateMap.get(f.plate) ?? {
              key: f.plate,
              label: f.plate,
              finesCount: 0,
              totalOriginalCents: 0,
              pendingNicRiskCents: 0,
              nicSemDadoCount: 0,
            };
            p.finesCount += 1;
            p.totalOriginalCents += f.originalAmountCents;
            p.pendingNicRiskCents += nicRisk;
            p.nicSemDadoCount += nicSemDado;
            byPlateMap.set(f.plate, p);

            const dKey = f.nominatedDriverId ?? 'UNASSIGNED';
            const dLabel = f.nominatedDriverName ?? 'Sem condutor indicado';
            const d = byDriverMap.get(dKey) ?? {
              key: dKey,
              label: dLabel,
              finesCount: 0,
              totalOriginalCents: 0,
              pendingNicRiskCents: 0,
              nicSemDadoCount: 0,
            };
            d.finesCount += 1;
            d.totalOriginalCents += f.originalAmountCents;
            d.pendingNicRiskCents += nicRisk;
            d.nicSemDadoCount += nicSemDado;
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
        // arquivo estatico inexistente (ex.: /apple-touch-icon-precomposed.png que o iOS procura) responde 404,
        // e nao o index.html com 200: o iPhone tomava o HTML como icone e ficava sem icone na tela de inicio
        if (/\.(png|jpe?g|gif|webp|svg|ico|js|mjs|css|map|json|webmanifest|txt|xml|woff2?|ttf)$/i.test(pathname)) {
          sendJson(res, 404, { error: 'Recurso nao encontrado.' });
          return;
        }
        if (serveStaticFile('/index.html', res)) return;
      }

      sendJson(res, 404, { error: 'Recurso nao encontrado.' });
    } catch (err) {
      if (err instanceof InvalidJsonBodyError) {
        sendJson(res, 400, { error: err.message });
        return;
      }
      if (err instanceof PayloadTooLargeError) {
        res.setHeader('Connection', 'close');
        sendJson(res, 413, { error: err.message, limiteBytes: err.limitBytes });
        return;
      }
      if (err instanceof AuthServiceError) {
        const status = err.code === 'DUPLICATE_USER_NAME' ? 409 : 422;
        sendJson(res, status, { error: err.message, code: err.code });
        return;
      }
      if (err instanceof CertificateComplianceError) {
        sendJson(res, 422, { error: err.message, code: err.code });
        return;
      }
      if (err instanceof FineFlowBlockedError) {
        sendJson(res, err.statusCode, { error: err.message, code: err.code });
        return;
      }
      if (err instanceof TowerPeriodError) {
        sendJson(res, err.statusCode, { error: err.message });
        return;
      }
      if (err instanceof PublicZeroAppError) {
        const status =
          err.code === 'INVALID_TOKEN' || err.code === 'NOT_FOUND'
            ? 404
            : err.code === 'EXPIRED'
              ? 410
              : err.code === 'ALREADY_DECIDED' || err.code === 'NOT_AVAILABLE'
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
