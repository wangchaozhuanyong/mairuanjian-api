import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  CronJobLogStatus,
  ErrorLog,
  ErrorLogLevel,
  OpsHealthStatus,
  PlatformSyncLog,
  PlatformSyncLogStatus,
  Prisma,
  QueueStatusLog,
  SystemHealthSnapshot,
  AutomationTaskType
} from '@prisma/client';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { execFile } from 'node:child_process';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { access } from 'node:fs/promises';
import { constants as fsConstants, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import Redis from 'ioredis';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { TimedMemoryCache } from '../common/cache/timed-memory-cache';
import { FieldEncryptionService } from '../common/crypto/field-encryption.service';
import { getPagination, type PaginationQuery } from '../common/pagination';
import { PrismaService } from '../common/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

const execFileAsync = promisify(execFile);
const PLATFORM_STATS_WINDOW_DAYS = 30;
const PLATFORM_AUTH_PARAMETER_PREFIX = 'platform_auth_';
const PLATFORM_OAUTH_STATE_PARAMETER_PREFIX = 'platform_oauth_state_';
const APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY = 'apple_web_gateway_subscription';
const APPLE_WEB_GATEWAY_NODES_PARAMETER_KEY = 'apple_web_gateway_nodes';
const APPLE_WEB_GATEWAY_GROUP = 'apple_web_gateway';
const APPLE_WEB_DEFAULT_IP_CHECK_URLS = [
  'https://ipapi.co/json/',
  'https://ipwho.is/',
  'https://api.country.is/'
];
const PLATFORM_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const PLATFORM_OAUTH_TOKEN_EXCHANGE_TIMEOUT_MS = 15_000;
const PLATFORM_API_PING_TIMEOUT_MS = 15_000;
const PLATFORM_BUSINESS_API_TIMEOUT_MS = 20_000;
const PLATFORM_BUSINESS_API_DEFAULT_REQUIRED_OPERATIONS = [
  'order_sync',
  'delivery_push',
  'refund_query'
];
const PLATFORM_OAUTH_AUTO_REFRESH_THRESHOLD_MS = 24 * 60 * 60 * 1000;
const PLATFORM_OAUTH_CALLBACK_SIGNATURE_TOLERANCE_MS = 5 * 60 * 1000;
const OPS_STATUS_CACHE_TTL_MS = 120_000;
const OPS_REDIS_HEALTH_TIMEOUT_MS = 250;
const APPLE_WEB_GATEWAY_SYNC_TIMEOUT_MS = 20_000;
const PLATFORM_PLACEHOLDER_HOSTS = new Set(['example.com', 'example.net', 'example.org']);
const PLATFORM_BUSINESS_API_FORBIDDEN_REQUEST_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'upgrade',
  'te',
  'trailer'
]);
const APPLE_ACTION_WORKER_TASK_TYPES: AutomationTaskType[] = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const APPLE_ACTION_WORKER_DEFAULT_COMMAND = 'node';
const APPLE_ACTION_WORKER_DEFAULT_ARGS = ['scripts/apple-action-worker.mjs'];
const APPLE_BALANCE_WORKER_DEFAULT_COMMAND = 'node';
const APPLE_BALANCE_WORKER_DEFAULT_ARGS = ['scripts/apple-account-balance-worker.mjs'];
const APPLE_WORKER_DISABLED_VALUES = new Set(['1', 'true', 'yes', 'on']);

class PlatformExternalRequestBlockedBeforeHttpError extends BadRequestException {
  constructor(
    message: string,
    readonly reason: string
  ) {
    super(message);
  }
}

interface ListQueueStatusQuery extends PaginationQuery {
  queueName?: string;
  status?: string;
}

interface ListCronJobsQuery extends PaginationQuery {
  keyword?: string;
  status?: string;
}

interface ListPlatformSyncQuery extends PaginationQuery {
  platform?: string;
  status?: string;
}

interface ListErrorLogsQuery extends PaginationQuery {
  keyword?: string;
  module?: string;
  level?: string;
}

interface ListHealthSnapshotsQuery extends PaginationQuery {
  status?: string;
}

export interface CreateErrorLogInput {
  level?: string;
  module?: string;
  message?: string;
  stack?: string | null;
  context?: unknown;
}

export interface TestPlatformConnectionInput {
  syncType?: string;
  metadata?: unknown;
}

export interface ReauthorizePlatformInput {
  reason?: string | null;
  metadata?: unknown;
}

export interface SavePlatformAuthorizationInput {
  authMode?: 'oauth' | 'manual_token' | 'app_credentials';
  apiAuthMode?: 'bearer' | 'x_api_key' | 'none';
  apiPingMethod?: 'GET' | 'POST';
  apiPingUrl?: string | null;
  businessApiMethod?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  businessApiUrl?: string | null;
  businessApiSyncType?: string | null;
  businessApiOperations?: PlatformBusinessApiOperationInput[];
  apiSignatureMode?: 'none' | 'hmac_sha256';
  apiSignatureHeader?: string | null;
  apiTimestampHeader?: string | null;
  apiSignaturePayloadTemplate?: string | null;
  apiSignatureDigestEncoding?: 'hex' | 'base64';
  callbackSignatureMode?: 'none' | 'hmac_sha256';
  callbackSignatureLocation?: 'header' | 'query';
  callbackSignatureName?: string | null;
  callbackTimestampName?: string | null;
  appKey?: string | null;
  appSecret?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  tokenExpiresAt?: string | Date | null;
  shopName?: string | null;
  scopes?: string[];
  authorizationUrl?: string | null;
  tokenUrl?: string | null;
  redirectUri?: string | null;
  clientIdParam?: string | null;
  clearSecrets?: boolean;
  metadata?: unknown;
}

export interface PlatformBusinessApiInput {
  operation?: string | null;
  syncType?: string | null;
  idempotencyKey?: string | null;
  payload?: Record<string, unknown> | null;
  metadata?: unknown;
}

export interface PlatformBusinessApiOperationInput {
  code?: string | null;
  name?: string | null;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | null;
  url?: string | null;
  syncType?: string | null;
  idempotencyKeyTemplate?: string | null;
  payloadTemplate?: unknown;
  requestHeadersTemplate?: unknown;
  responseSuccessPath?: string | null;
  responseSuccessValues?: string[];
  responseFailureValues?: string[];
  responseCodePath?: string | null;
  responseSuccessCodes?: string[];
  responseFailureCodes?: string[];
  responseMessagePath?: string | null;
}

export interface SaveAppleWebGatewaySubscriptionInput {
  subscriptionUrl?: string | null;
  clearSubscription?: boolean;
}

export interface StartPlatformOAuthInput {
  authorizationUrl?: string | null;
  tokenUrl?: string | null;
  redirectUri?: string | null;
  scopes?: string[];
  clientIdParam?: string | null;
  extraParams?: Record<string, string>;
}

export interface HandlePlatformOAuthCallbackInput {
  code?: string;
  state?: string;
  error?: string;
  errorDescription?: string;
  query?: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

export interface PlatformAuthorizationResponse {
  platform: string;
  displayName: string;
  configured: boolean;
  authMode: 'oauth' | 'manual_token' | 'app_credentials';
  apiAuthMode: 'bearer' | 'x_api_key' | 'none';
  apiPingMethod: 'GET' | 'POST';
  apiPingUrl: string | null;
  businessApiMethod: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  businessApiUrl: string | null;
  businessApiSyncType: string | null;
  businessApiOperations: PlatformBusinessApiOperationResponse[];
  businessApiOperationEvidence: PlatformBusinessApiOperationEvidenceResponse[];
  businessApiRequiredOperations: string[];
  businessApiMissingRequiredOperations: string[];
  businessApiRequiredOperationCoveragePassed: boolean;
  apiSignatureMode: 'none' | 'hmac_sha256';
  apiSignatureHeader: string | null;
  apiTimestampHeader: string | null;
  apiSignaturePayloadTemplate: string | null;
  apiSignatureDigestEncoding: 'hex' | 'base64';
  callbackSignatureMode: 'none' | 'hmac_sha256';
  callbackSignatureLocation: 'header' | 'query';
  callbackSignatureName: string | null;
  callbackTimestampName: string | null;
  hasAppKey: boolean;
  appKeyTail: string | null;
  hasAppSecret: boolean;
  hasAccessToken: boolean;
  accessTokenTail: string | null;
  hasRefreshToken: boolean;
  refreshTokenTail: string | null;
  tokenExpiresAt: string | null;
  shopName: string | null;
  scopes: string[];
  authorizationUrl: string | null;
  tokenUrl: string | null;
  redirectUri: string | null;
  clientIdParam: string;
  updatedAt: Date | null;
}

export interface PlatformBusinessApiResponse {
  platform: string;
  operation: string | null;
  syncType: string;
  status: OpsHealthStatus;
  message: string;
  httpStatus: number | null;
  latencyMs: number | null;
  log: PlatformSyncLogResponse;
}

export interface PlatformBusinessApiOperationResponse {
  code: string;
  name: string | null;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  syncType: string;
  idempotencyKeyTemplate: string | null;
  payloadTemplate: unknown | null;
  requestHeadersTemplate: Record<string, string | number | boolean> | null;
  responseSuccessPath: string | null;
  responseSuccessValues: string[];
  responseFailureValues: string[];
  responseCodePath: string | null;
  responseSuccessCodes: string[];
  responseFailureCodes: string[];
  responseMessagePath: string | null;
}

export interface PlatformBusinessApiOperationEvidenceResponse {
  operationCode: string;
  operationName: string | null;
  operationSource: 'default' | 'operation';
  syncType: string;
  operationConfigFingerprint: string;
  verified: boolean;
  lastSuccessAt: Date | null;
  logId: string | null;
  httpStatus: number | null;
  latencyMs: number | null;
  requestCount: number;
  idempotencyKeyTail: string | null;
  message: string | null;
  responseSuccessEvidence: PlatformBusinessApiResponseSuccessEvidence | null;
}

export interface PlatformBusinessApiResponseSuccessEvidence {
  mode: 'configured_success_path' | 'configured_code_path' | 'standard_field';
  field: string;
  value: string;
}

export interface PlatformOAuthStartResponse {
  platform: string;
  displayName: string;
  authorizationUrl: string;
  redirectUri: string;
  stateExpiresAt: string;
}

export interface PlatformOAuthCallbackResponse {
  platform: string;
  status: 'exchanged' | 'received' | 'failed';
  stateValid: boolean;
  signatureVerified: boolean;
  signatureRequired: boolean;
  codeReceived: boolean;
  tokenExchanged: boolean;
  message: string;
}

export interface PlatformOAuthRefreshResponse {
  platform: string;
  displayName: string;
  status: 'refreshed' | 'failed';
  tokenRefreshed: boolean;
  authorization: PlatformAuthorizationResponse | null;
  log: PlatformSyncLogResponse | null;
  message: string;
}

export interface PlatformOAuthRefreshExpiringResponse {
  scannedCount: number;
  eligibleCount: number;
  refreshedCount: number;
  failedCount: number;
  skippedCount: number;
  items: PlatformOAuthRefreshResponse[];
}

export type AppleWebGatewayNodeStatus = 'available' | 'unavailable' | 'unknown';

export interface AppleWebGatewayNodeResponse {
  id: string;
  name: string;
  countryCode: string;
  protocol: string;
  status: AppleWebGatewayNodeStatus;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  failureReason: string | null;
}

export interface AppleWebGatewayCountrySummary {
  countryCode: string;
  total: number;
  available: number;
  unavailable: number;
  unknown: number;
}

export interface AppleWebGatewayStatusResponse {
  configured: boolean;
  subscriptionHost: string | null;
  subscriptionUrlMasked: string | null;
  updatedAt: Date | null;
  lastSyncedAt: string | null;
  lastSyncStatus: 'success' | 'failed' | null;
  lastSyncError: string | null;
  nodeCount: number;
  availableNodeCount: number;
  countrySummary: AppleWebGatewayCountrySummary[];
  nodes: AppleWebGatewayNodeResponse[];
  sidecar: {
    engine: 'sing-box';
    mode: 'external_sidecar';
    managedByApi: false;
    message: string;
  };
}

export interface ComponentStatus {
  name: string;
  status: OpsHealthStatus;
  latencyMs?: number | null;
  message: string;
  checkedAt: string;
  metrics?: Record<string, unknown>;
}

export interface FullAutomationEvidenceCheck {
  key: string;
  status: OpsHealthStatus;
  message: string;
  nextActions: string[];
}

export interface FullAutomationSmokeInputCheck {
  key: string;
  label: string;
  status: OpsHealthStatus;
  path: string | null;
  message: string;
  nextActions: string[];
}

export interface FullAutomationSmokeInputFillPlanItem {
  key: string;
  label: string;
  status: string;
  path: string | null;
  pathArg: string | null;
  envKey: string | null;
  smokeCommand: string | null;
  placeholderPaths: string[];
  missingRequiredPaths: string[];
  fullAutoWarnings: string[];
  guidance: string;
}

export interface FullAutomationEnvFileReport {
  path: string;
  exists: boolean;
  keyCount: number;
  appliedCount: number;
  preservedInheritedCount: number;
}

export interface FullAutomationReadinessRunResponse {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  failedSections: Array<{ title: string; nextAction: string }>;
  nextActions: string[];
  repairSteps: Array<{ status: string; title: string; action: string }>;
  automationEvidenceChecks: FullAutomationEvidenceCheck[];
  productionDatabaseChecks: AppleWebRuntimeDiagnosticCheck[];
  appleWebRuntimeChecks: AppleWebRuntimeDiagnosticCheck[];
  envPrecedence: string | null;
  envFiles: FullAutomationEnvFileReport[];
  smokeInputDefaultTargetDir: string | null;
  smokeInputFillPlan: FullAutomationSmokeInputFillPlanItem[];
  smokeInputChecks: FullAutomationSmokeInputCheck[];
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface ReleaseBlockerReportItem {
  title: string;
  owner: string | null;
  status: string;
  action: string;
  verify: string;
  evidence: string | null;
}

export interface ReleaseBlockersRunResponse {
  ok: boolean;
  status: OpsHealthStatus;
  reportStatus: 'ready' | 'blocked' | 'unknown';
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  generatedAt: string | null;
  releaseMode: 'semi_auto' | 'full_auto';
  telegramDeferred: boolean;
  envPrecedence: string | null;
  envFiles: FullAutomationEnvFileReport[];
  counts: {
    blockers: number;
    deferred: number;
    evidenceWarnings: number;
  };
  blockers: ReleaseBlockerReportItem[];
  deferredItems: ReleaseBlockerReportItem[];
  evidenceWarnings: ReleaseBlockerReportItem[];
  nextActions: string[];
  repairSteps: Array<{ status: string; title: string; action: string }>;
  checks: Record<string, unknown>;
  finalGate: string | null;
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface FullAutomationSmokeInputsInitResult {
  key: string;
  label: string;
  pathArg: string | null;
  envKey: string | null;
  sourcePath: string | null;
  targetPath: string | null;
  status: string;
  message: string;
  warnings: string[];
}

export interface FullAutomationSmokeInputsInitResponse {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  dryRun: boolean;
  overwrite: boolean;
  defaultTargetDir: string | null;
  envPrecedence: string | null;
  envFiles: FullAutomationEnvFileReport[];
  validForSmoke: boolean;
  results: FullAutomationSmokeInputsInitResult[];
  nextActions: string[];
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface FullAutomationSmokeInputsPlanResponse {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  defaultTargetDir: string | null;
  envPrecedence: string | null;
  envFiles: FullAutomationEnvFileReport[];
  fillPlan: FullAutomationSmokeInputFillPlanItem[];
  nextActions: string[];
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface FullAutomationSmokeInputsCheckResponse {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  defaultTargetDir: string | null;
  envPrecedence: string | null;
  envFiles: FullAutomationEnvFileReport[];
  checks: FullAutomationSmokeInputCheck[];
  nextActions: string[];
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface AppleWebRuntimeDiagnosticCheck {
  key: string;
  label: string;
  status: OpsHealthStatus;
  message: string;
  nextActions?: string[];
}

export interface AppleWebProductionVerificationStatus {
  verified: boolean;
  taskId: string | null;
  resultStatus: string | null;
  checkedAt: string | null;
  finishedAt: string | null;
  evidenceSummary: string | null;
  evidenceRequiredAfter: string | null;
  workerConfigFingerprint: string | null;
  evidenceRequiredFingerprint: string | null;
}

export interface AppleWebRuntimeDiagnosticResponse extends ComponentStatus {
  workerEnabled: boolean;
  dedicatedWorkerEnabled: boolean;
  processRole: string;
  currentProcessConsumesTasks: boolean;
  workerConsumerConfigured: boolean;
  checks: AppleWebRuntimeDiagnosticCheck[];
  config: {
    releaseMode: 'semi_auto' | 'full_auto';
    adapterVersion: string;
    headless: boolean;
    timeoutMs: number;
    workerIntervalMs: number;
    workerRunOnStartup: boolean;
    workerMaxBatch: number;
    workerConfigFingerprint: string | null;
    dedicatedWorkerEnabled: boolean;
    processRole: string;
    currentProcessConsumesTasks: boolean;
    workerConsumerConfigured: boolean;
    proxyConfigured: boolean;
    proxyServerMasked: string | null;
    singBoxApiConfigured: boolean;
    singBoxApiUrlMasked: string | null;
    singBoxApiSecretConfigured: boolean;
    singBoxApiReachable: boolean;
    singBoxApiHttpStatus: number | null;
    singBoxApiProbeMessage: string | null;
    singBoxSelector: string;
    singBoxConfigPath: string;
    singBoxConfigExists: boolean;
    sessionDir: string;
    sessionDirExists: boolean;
    sessionDirWritable: boolean;
    ipCheckUrlHost: string | null;
    fallbackGatewayRegions: string[];
    gatewaySubscriptionConfigured: boolean;
    gatewayNodeCount: number;
    gatewayAvailableNodeCount: number;
    playwrightPackageAvailable: boolean;
    playwrightChromiumExecutablePath: string | null;
    playwrightChromiumExecutableExists: boolean;
    productionVerification: AppleWebProductionVerificationStatus;
  };
}

export interface AppleActionProductionVerificationStatus {
  verified: boolean;
  taskId: string | null;
  taskType: string | null;
  finishedAt: string | null;
  evidenceSummary: string | null;
  workerConfigFingerprint: string | null;
  evidenceRequiredFingerprint: string | null;
  verifiedTaskCount: number;
  requiredTaskCount: number;
  missingTaskTypes: string[];
}

export interface AppleActionTaskProductionVerificationStatus {
  taskType: AutomationTaskType;
  verified: boolean;
  taskId: string | null;
  finishedAt: string | null;
  evidenceSummary: string | null;
  workerConfigFingerprint: string | null;
  evidenceRequiredFingerprint: string | null;
}

export interface AppleBalanceProductionVerificationStatus {
  verified: boolean;
  taskId: string | null;
  finishedAt: string | null;
  balance: string | null;
  currency: string | null;
  evidenceSummary: string | null;
  workerConfigFingerprint: string | null;
  evidenceRequiredFingerprint: string | null;
}

export interface AppleActionRuntimeDiagnosticResponse extends ComponentStatus {
  workerConfigured: boolean;
  checks: AppleWebRuntimeDiagnosticCheck[];
  config: {
    commandConfigured: boolean;
    disabledByEnv: boolean;
    usingBuiltInDefault: boolean;
    argsCount: number;
    argsParseOk: boolean;
    argsParseError: string | null;
    timeoutMs: number;
    strict: boolean;
    workerConfigFingerprint: string | null;
    supportedTaskTypes: string[];
    productionVerification: AppleActionProductionVerificationStatus;
    productionVerificationByTaskType: AppleActionTaskProductionVerificationStatus[];
  };
}

export interface AppleBalanceRuntimeDiagnosticResponse extends ComponentStatus {
  workerConfigured: boolean;
  checks: AppleWebRuntimeDiagnosticCheck[];
  config: {
    commandConfigured: boolean;
    disabledByEnv: boolean;
    usingBuiltInDefault: boolean;
    argsCount: number;
    argsParseOk: boolean;
    argsParseError: string | null;
    timeoutMs: number;
    strict: boolean;
    workerConfigFingerprint: string | null;
    supportedTaskTypes: ['check_balance'];
    productionVerification: AppleBalanceProductionVerificationStatus;
  };
}

export type QueueStatusLogResponse = QueueStatusLog;
export type PlatformSyncLogResponse = Omit<PlatformSyncLog, 'errorRate'> & { errorRate: string };
export type SystemHealthSnapshotResponse = Omit<SystemHealthSnapshot, 'diskUsage'> & {
  diskUsage: string | null;
};

export interface PlatformInterfaceStatus {
  platform: string;
  displayName: string;
  status: OpsHealthStatus;
  authorizationStatus:
    | 'configured'
    | 'not_configured'
    | 'not_required'
    | 'unknown'
    | 'expiring'
    | 'expired';
  tokenExpiresAt: string | null;
  lastSyncAt: Date | null;
  lastFailureReason: string | null;
  requestCount: number;
  failedRequestCount: number;
  failureLogCount: number;
  lastFailureAt: Date | null;
  retryLogCount: number;
  lastRetryAt: Date | null;
  errorRate: string;
  canReauthorize: boolean;
  canTestConnection: boolean;
  latestLog: PlatformSyncLogResponse | null;
  message: string;
}

interface PlatformLogStats {
  requestCount: number;
  failedRequestCount: number;
  failureLogCount: number;
  lastFailureAt: Date | null;
  retryLogCount: number;
  lastRetryAt: Date | null;
  errorRate: string;
}

interface PlatformLogStatsRow {
  platform: string;
  requestCount: bigint | number | string | null;
  failedRequestCount: bigint | number | string | null;
  failureLogCount: bigint | number | string | null;
  lastFailureAt: Date | null;
  retryLogCount: bigint | number | string | null;
  lastRetryAt: Date | null;
}

interface PlatformDefinition {
  platform: string;
  displayName: string;
  logAliases: string[];
  authorizationStatus: 'required' | 'not_required';
}

interface PlatformBusinessApiTemplateContext {
  payload: Record<string, unknown>;
  metadata: Record<string, unknown>;
  platform: string;
  operation: string;
  syncType: string;
  now: string;
  appKey?: string | null;
  accessToken?: string | null;
  shopName?: string | null;
}

interface PlatformAuthorizationValue {
  authMode?: string;
  apiAuthMode?: string;
  apiPingMethod?: string;
  apiPingUrl?: string | null;
  businessApiMethod?: string;
  businessApiUrl?: string | null;
  businessApiSyncType?: string | null;
  businessApiOperations?: unknown;
  apiSignatureMode?: string;
  apiSignatureHeader?: string | null;
  apiTimestampHeader?: string | null;
  apiSignaturePayloadTemplate?: string | null;
  apiSignatureDigestEncoding?: string | null;
  callbackSignatureMode?: string;
  callbackSignatureLocation?: string;
  callbackSignatureName?: string | null;
  callbackTimestampName?: string | null;
  appKeyEncrypted?: string | null;
  appKeyTail?: string | null;
  appSecretEncrypted?: string | null;
  accessTokenEncrypted?: string | null;
  accessTokenTail?: string | null;
  refreshTokenEncrypted?: string | null;
  refreshTokenTail?: string | null;
  tokenExpiresAt?: string | null;
  shopName?: string | null;
  scopes?: unknown;
  authorizationUrl?: string | null;
  tokenUrl?: string | null;
  redirectUri?: string | null;
  clientIdParam?: string | null;
  metadata?: unknown;
}

interface AppleWebGatewaySubscriptionValue {
  subscriptionUrlEncrypted?: string | null;
  subscriptionHost?: string | null;
  subscriptionUrlMasked?: string | null;
  updatedAt?: string | null;
  lastSyncedAt?: string | null;
  lastSyncStatus?: 'success' | 'failed' | null;
  lastSyncError?: string | null;
  nodeCount?: number;
  countryCodes?: unknown;
}

interface AppleWebGatewayNodeValue {
  id: string;
  name: string;
  countryCode: string;
  protocol: string;
  status: AppleWebGatewayNodeStatus;
  latencyMs?: number | null;
  lastCheckedAt?: string | null;
  failureReason?: string | null;
  rawEncrypted?: string | null;
  sourceHash?: string | null;
}

interface AppleWebGatewayNodesValue {
  items: AppleWebGatewayNodeValue[];
  syncedAt: string | null;
  sourceHash: string | null;
}

interface ParsedAppleWebGatewayNode {
  id: string;
  name: string;
  countryCode: string;
  protocol: string;
  raw: string;
  sourceHash: string;
}

interface PlatformOAuthTokenExchangeResult {
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: string | null;
  scope: string[];
  tokenType: string | null;
  tokenUrl: string;
  oauthRefreshConfigFingerprint?: string | null;
}

interface PlatformApiPingResult {
  status: PlatformSyncLogStatus;
  healthStatus: OpsHealthStatus;
  message: string;
  errorMessage: string | null;
  latencyMs: number | null;
  requestCount?: number;
  metadata: Record<string, unknown>;
}

@Injectable()
export class OpsService {
  private readonly statusCache = new TimedMemoryCache();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationsService: NotificationsService,
    private readonly fieldEncryptionService: FieldEncryptionService
  ) {}

  async overview() {
    return this.statusCache.getOrSet('overview', OPS_STATUS_CACHE_TTL_MS, async () => {
      const [api, database, redis, fileStorage, disk, queue, recentErrors, cron, platform] =
        await Promise.all([
          this.apiStatus(),
          this.databaseStatus(),
          this.redisStatus(),
          this.fileStorageStatus(),
          this.diskSpace(),
          this.getCurrentQueueStatus(),
          this.getRecentErrors(),
          this.getLatestCronJobs(),
          this.getPlatformCurrentStatus()
        ]);
      const workers = this.toAutomationWorkerStatusFromQueue(queue);

      return {
        components: [
          api,
          database,
          redis,
          fileStorage,
          this.toComponentFromQueue(queue),
          workers,
          disk
        ],
        queue,
        workers,
        cronJobs: cron,
        platformSync: platform,
        recentErrors
      };
    });
  }

  apiStatus(): ComponentStatus {
    return {
      name: 'API',
      status: 'normal',
      latencyMs: 0,
      message: 'API process is running',
      checkedAt: new Date().toISOString(),
      metrics: {
        uptimeSeconds: Math.round(process.uptime()),
        nodeEnv: process.env.NODE_ENV ?? 'development',
        pid: process.pid
      }
    };
  }

  async databaseStatus(): Promise<ComponentStatus> {
    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        name: 'PostgreSQL',
        status: 'normal',
        latencyMs: Date.now() - startedAt,
        message: 'Database connection is healthy',
        checkedAt: new Date().toISOString()
      };
    } catch (error) {
      return {
        name: 'PostgreSQL',
        status: 'critical',
        latencyMs: Date.now() - startedAt,
        message: error instanceof Error ? error.message : 'Database connection failed',
        checkedAt: new Date().toISOString()
      };
    }
  }

  async redisStatus(): Promise<ComponentStatus> {
    const startedAt = Date.now();
    const redis = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
      password: process.env.REDIS_PASSWORD || undefined,
      lazyConnect: true,
      connectTimeout: OPS_REDIS_HEALTH_TIMEOUT_MS,
      commandTimeout: OPS_REDIS_HEALTH_TIMEOUT_MS,
      maxRetriesPerRequest: 0,
      enableOfflineQueue: false
    });

    try {
      await redis.connect();
      const pong = await redis.ping();
      return {
        name: 'Redis',
        status: pong === 'PONG' ? 'normal' : 'warning',
        latencyMs: Date.now() - startedAt,
        message: pong === 'PONG' ? 'Redis ping is healthy' : `Unexpected Redis response: ${pong}`,
        checkedAt: new Date().toISOString()
      };
    } catch (error) {
      return {
        name: 'Redis',
        status: 'error',
        latencyMs: Date.now() - startedAt,
        message: error instanceof Error ? error.message : 'Redis connection failed',
        checkedAt: new Date().toISOString()
      };
    } finally {
      redis.disconnect();
    }
  }

  async fileStorageStatus(): Promise<ComponentStatus> {
    const storageDir = process.env.ATTACHMENT_STORAGE_DIR || 'uploads';
    const startedAt = Date.now();
    try {
      await access(storageDir, fsConstants.R_OK | fsConstants.W_OK);
      return {
        name: '文件存储',
        status: 'normal',
        latencyMs: Date.now() - startedAt,
        message: `Local storage directory is readable and writable: ${storageDir}`,
        checkedAt: new Date().toISOString(),
        metrics: { storageDir }
      };
    } catch (error) {
      return {
        name: '文件存储',
        status: 'error',
        latencyMs: Date.now() - startedAt,
        message: error instanceof Error ? error.message : 'Local storage check failed',
        checkedAt: new Date().toISOString(),
        metrics: { storageDir }
      };
    }
  }

  async diskSpace(): Promise<ComponentStatus> {
    const startedAt = Date.now();
    try {
      const { stdout } = await execFileAsync('df', ['-k', '.']);
      const lines = stdout.trim().split(/\r?\n/);
      const fields = lines[1]?.trim().split(/\s+/) ?? [];
      const sizeKb = Number(fields[1] ?? 0);
      const usedKb = Number(fields[2] ?? 0);
      const availableKb = Number(fields[3] ?? 0);
      const usagePercent = Number(String(fields[4] ?? '0').replace('%', ''));
      const status = this.getDiskStatus(usagePercent);
      return {
        name: '磁盘空间',
        status,
        latencyMs: Date.now() - startedAt,
        message: `Disk usage is ${usagePercent}%`,
        checkedAt: new Date().toISOString(),
        metrics: {
          sizeKb,
          usedKb,
          availableKb,
          usagePercent,
          mount: fields.slice(5).join(' ')
        }
      };
    } catch (error) {
      return {
        name: '磁盘空间',
        status: 'unknown',
        latencyMs: Date.now() - startedAt,
        message: error instanceof Error ? error.message : 'Disk check failed',
        checkedAt: new Date().toISOString()
      };
    }
  }

  async queueStatus(query: ListQueueStatusQuery) {
    const current = await this.getCurrentQueueStatus();
    const pagination = getPagination(query);
    const status = this.parseHealthStatus(query.status, false);
    const where: Prisma.QueueStatusLogWhereInput = {
      queueName: query.queueName || undefined,
      status: status ?? undefined
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.queueStatusLog.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { checkedAt: 'desc' }
      }),
      this.prisma.queueStatusLog.count({ where })
    ]);

    return {
      current,
      logs: this.toPage(
        items.map((item) => this.toQueueStatusResponse(item)),
        total,
        pagination
      )
    };
  }

  async cronJobs(query: ListCronJobsQuery) {
    const pagination = getPagination(query);
    const keyword = query.keyword?.trim();
    const status = this.parseCronStatus(query.status, false);
    const where: Prisma.CronJobLogWhereInput = {
      status: status ?? undefined,
      OR: keyword
        ? [
            { jobName: { contains: keyword, mode: 'insensitive' } },
            { errorMessage: { contains: keyword, mode: 'insensitive' } }
          ]
        : undefined
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.cronJobLog.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.prisma.cronJobLog.count({ where })
    ]);

    return this.toPage(items, total, pagination);
  }

  async platformSyncStatus(query: ListPlatformSyncQuery) {
    const current = await this.getPlatformCurrentStatus();
    const pagination = getPagination(query);
    const status = this.parsePlatformSyncStatus(query.status, false);
    const where: Prisma.PlatformSyncLogWhereInput = {
      platform: query.platform || undefined,
      status: status ?? undefined
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.platformSyncLog.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.prisma.platformSyncLog.count({ where })
    ]);

    return {
      current,
      logs: this.toPage(
        items.map((item) => this.toPlatformSyncResponse(item)),
        total,
        pagination
      )
    };
  }

  async platformStatuses() {
    return this.statusCache.getOrSet('platform-statuses', OPS_STATUS_CACHE_TTL_MS, async () => {
      const platforms = this.getPlatformDefinitions();
      const items = await this.buildPlatformStatuses(platforms);
      this.emitPlatformAuthorizationIncidents(items);
      return { items };
    });
  }

  async platformStatus(platform: string) {
    const status = await this.buildPlatformStatus(this.getPlatformDefinition(platform));
    this.emitPlatformAuthorizationIncidents([status]);
    return status;
  }

  async getAppleWebGateways(): Promise<AppleWebGatewayStatusResponse> {
    const [subscriptionParameter, nodesParameter] = await Promise.all([
      this.getAppleWebGatewaySubscriptionParameter(),
      this.getAppleWebGatewayNodesParameter()
    ]);
    const subscription = this.normalizeAppleWebGatewaySubscriptionValue(
      subscriptionParameter?.value
    );
    const nodes = this.normalizeAppleWebGatewayNodesValue(nodesParameter?.value);

    return this.toAppleWebGatewayStatusResponse(
      subscription,
      subscriptionParameter?.updatedAt ?? null,
      nodes
    );
  }

  async saveAppleWebGatewaySubscription(
    dto: SaveAppleWebGatewaySubscriptionInput,
    operator?: AuthenticatedUser
  ): Promise<AppleWebGatewayStatusResponse> {
    const existing = await this.getAppleWebGatewaySubscriptionParameter();
    const existingValue = this.normalizeAppleWebGatewaySubscriptionValue(existing?.value);
    const clearSubscription = Boolean(dto.clearSubscription);
    const subscriptionUrl =
      dto.subscriptionUrl === undefined
        ? undefined
        : this.normalizeNullableUrl(dto.subscriptionUrl, 'subscriptionUrl');
    const now = new Date();
    const nextValue: AppleWebGatewaySubscriptionValue = {
      ...existingValue,
      updatedAt: now.toISOString()
    };

    if (clearSubscription) {
      nextValue.subscriptionUrlEncrypted = null;
      nextValue.subscriptionHost = null;
      nextValue.subscriptionUrlMasked = null;
      nextValue.lastSyncedAt = null;
      nextValue.lastSyncStatus = null;
      nextValue.lastSyncError = null;
      nextValue.nodeCount = 0;
      nextValue.countryCodes = [];
    } else if (subscriptionUrl !== undefined) {
      nextValue.subscriptionUrlEncrypted = subscriptionUrl
        ? this.fieldEncryptionService.encrypt(subscriptionUrl)
        : null;
      nextValue.subscriptionHost = subscriptionUrl ? this.getUrlHost(subscriptionUrl) : null;
      nextValue.subscriptionUrlMasked = subscriptionUrl
        ? this.maskSecretUrl(subscriptionUrl)
        : null;
      nextValue.lastSyncStatus = null;
      nextValue.lastSyncError = null;
    }

    const parameter = await this.prisma.systemParameter.upsert({
      where: { key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY },
      update: {
        value: this.toNullableJson(nextValue),
        group: APPLE_WEB_GATEWAY_GROUP,
        remark: 'Apple 官网检查 Worker 节点订阅配置',
        updatedByUserId: operator?.id
      },
      create: {
        key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY,
        value: this.toNullableJson(nextValue),
        group: APPLE_WEB_GATEWAY_GROUP,
        remark: 'Apple 官网检查 Worker 节点订阅配置',
        updatedByUserId: operator?.id
      }
    });

    if (clearSubscription) {
      await this.saveAppleWebGatewayNodesValue(
        {
          items: [],
          syncedAt: null,
          sourceHash: null
        },
        operator
      );
    }

    const response = await this.getAppleWebGateways();
    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.apple_web_gateway.subscription.save',
      objectType: 'system_parameter',
      objectId: parameter.id,
      beforeData: existing
        ? this.toAuditJson(
            this.toAppleWebGatewaySubscriptionAuditValue(existingValue, existing.updatedAt)
          )
        : undefined,
      afterData: this.toAuditJson(
        this.toAppleWebGatewaySubscriptionAuditValue(nextValue, parameter.updatedAt)
      ),
      remark: clearSubscription
        ? 'Cleared Apple web gateway subscription'
        : 'Saved Apple web gateway subscription'
    });

    return response;
  }

  async syncAppleWebGateways(operator?: AuthenticatedUser): Promise<AppleWebGatewayStatusResponse> {
    const subscriptionParameter = await this.getAppleWebGatewaySubscriptionParameter();
    const subscription = this.normalizeAppleWebGatewaySubscriptionValue(
      subscriptionParameter?.value
    );
    const subscriptionUrl = this.fieldEncryptionService.decrypt(
      subscription.subscriptionUrlEncrypted
    );

    if (!subscriptionUrl) {
      throw new BadRequestException('Apple web gateway subscription is not configured');
    }

    const startedAt = new Date();
    try {
      const content = await this.fetchAppleWebGatewaySubscription(subscriptionUrl);
      const parsedNodes = this.parseAppleWebGatewaySubscription(content);
      const existingNodes = this.normalizeAppleWebGatewayNodesValue(
        (await this.getAppleWebGatewayNodesParameter())?.value
      );
      const existingById = new Map(existingNodes.items.map((item) => [item.id, item]));
      const nodes: AppleWebGatewayNodeValue[] = parsedNodes.map((node) => {
        const existingNode = existingById.get(node.id);
        return {
          id: node.id,
          name: node.name,
          countryCode: node.countryCode,
          protocol: node.protocol,
          status:
            existingNode?.status ?? (node.countryCode === 'UNKNOWN' ? 'unknown' : 'available'),
          latencyMs: existingNode?.latencyMs ?? null,
          lastCheckedAt: existingNode?.lastCheckedAt ?? null,
          failureReason:
            existingNode?.failureReason ??
            (node.countryCode === 'UNKNOWN' ? '无法从节点名称识别国家' : null),
          rawEncrypted: this.fieldEncryptionService.encrypt(node.raw),
          sourceHash: node.sourceHash
        };
      });
      const syncedAt = new Date().toISOString();
      const nodesValue: AppleWebGatewayNodesValue = {
        items: nodes,
        syncedAt,
        sourceHash: this.hashText(content)
      };

      const nodesParameter = await this.saveAppleWebGatewayNodesValue(nodesValue, operator);
      await this.prisma.systemParameter.upsert({
        where: { key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY },
        update: {
          value: this.toNullableJson({
            ...subscription,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncError: null,
            nodeCount: nodes.length,
            countryCodes: this.getAppleWebGatewayCountryCodes(nodes)
          }),
          group: APPLE_WEB_GATEWAY_GROUP,
          remark: 'Apple 官网检查 Worker 节点订阅配置',
          updatedByUserId: operator?.id
        },
        create: {
          key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY,
          value: this.toNullableJson({
            ...subscription,
            lastSyncedAt: syncedAt,
            lastSyncStatus: 'success',
            lastSyncError: null,
            nodeCount: nodes.length,
            countryCodes: this.getAppleWebGatewayCountryCodes(nodes)
          }),
          group: APPLE_WEB_GATEWAY_GROUP,
          remark: 'Apple 官网检查 Worker 节点订阅配置',
          updatedByUserId: operator?.id
        }
      });

      await this.prisma.platformSyncLog.create({
        data: {
          platform: 'apple-web-gateway',
          syncType: 'node_subscription_sync',
          status: 'success',
          requestCount: 1,
          errorRate: new PrismaNamespace.Decimal(0),
          errorMessage: null,
          startedAt,
          finishedAt: new Date(),
          metadata: this.toNullableJson({
            nodeCount: nodes.length,
            countryCodes: this.getAppleWebGatewayCountryCodes(nodes)
          })
        }
      });
      await this.auditLogsService.create({
        userId: operator?.id,
        module: 'ops',
        action: 'ops.apple_web_gateway.nodes.sync',
        objectType: 'system_parameter',
        objectId: nodesParameter.id,
        afterData: this.toAuditJson({
          nodeCount: nodes.length,
          countryCodes: this.getAppleWebGatewayCountryCodes(nodes)
        }),
        remark: `Synced ${nodes.length} Apple web gateway nodes`
      });

      return this.getAppleWebGateways();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Apple web gateway sync failed';
      await this.prisma.systemParameter.upsert({
        where: { key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY },
        update: {
          value: this.toNullableJson({
            ...subscription,
            lastSyncStatus: 'failed',
            lastSyncError: this.truncateLogMessage(message)
          }),
          group: APPLE_WEB_GATEWAY_GROUP,
          remark: 'Apple 官网检查 Worker 节点订阅配置',
          updatedByUserId: operator?.id
        },
        create: {
          key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY,
          value: this.toNullableJson({
            ...subscription,
            lastSyncStatus: 'failed',
            lastSyncError: this.truncateLogMessage(message)
          }),
          group: APPLE_WEB_GATEWAY_GROUP,
          remark: 'Apple 官网检查 Worker 节点订阅配置',
          updatedByUserId: operator?.id
        }
      });
      await this.prisma.platformSyncLog.create({
        data: {
          platform: 'apple-web-gateway',
          syncType: 'node_subscription_sync',
          status: 'failed',
          requestCount: 1,
          errorRate: new PrismaNamespace.Decimal(1),
          errorMessage: message,
          startedAt,
          finishedAt: new Date(),
          metadata: this.toNullableJson({
            action: 'node_subscription_sync'
          })
        }
      });
      throw new BadRequestException(message);
    }
  }

  async getPlatformAuthorization(platform: string) {
    const definition = this.getPlatformDefinition(platform);
    if (definition.authorizationStatus === 'not_required') {
      throw new BadRequestException('platform does not require authorization');
    }
    return this.getPlatformAuthorizationResponse(definition);
  }

  async savePlatformAuthorization(
    platform: string,
    dto: SavePlatformAuthorizationInput,
    operator?: AuthenticatedUser
  ) {
    const definition = this.getPlatformDefinition(platform);
    if (definition.authorizationStatus === 'not_required') {
      throw new BadRequestException('platform does not require authorization');
    }

    const existing = await this.getPlatformAuthorizationParameter(definition.platform);
    const existingValue = this.normalizePlatformAuthorizationValue(existing?.value);
    const clearSecrets = Boolean(dto.clearSecrets);
    const appKey = dto.appKey === undefined ? undefined : this.normalizeNullableString(dto.appKey);
    const appSecret =
      dto.appSecret === undefined ? undefined : this.normalizeNullableString(dto.appSecret);
    const accessToken =
      dto.accessToken === undefined ? undefined : this.normalizeNullableString(dto.accessToken);
    const refreshToken =
      dto.refreshToken === undefined ? undefined : this.normalizeNullableString(dto.refreshToken);
    const tokenExpiresAt = this.parseOptionalDate(dto.tokenExpiresAt, 'tokenExpiresAt');
    const value: PlatformAuthorizationValue = {
      authMode: this.parseAuthMode(dto.authMode ?? existingValue.authMode ?? 'oauth'),
      apiAuthMode: this.parsePlatformApiAuthMode(
        dto.apiAuthMode ?? existingValue.apiAuthMode ?? 'bearer'
      ),
      apiPingMethod: this.parsePlatformApiPingMethod(
        dto.apiPingMethod ?? existingValue.apiPingMethod ?? 'GET'
      ),
      apiPingUrl:
        dto.apiPingUrl === undefined
          ? (existingValue.apiPingUrl ?? null)
          : this.normalizeNullableUrl(dto.apiPingUrl, 'apiPingUrl'),
      businessApiMethod: this.parsePlatformBusinessApiMethod(
        dto.businessApiMethod ?? existingValue.businessApiMethod ?? 'POST'
      ),
      businessApiUrl:
        dto.businessApiUrl === undefined
          ? (existingValue.businessApiUrl ?? null)
          : this.normalizeNullableUrl(dto.businessApiUrl, 'businessApiUrl'),
      businessApiSyncType:
        dto.businessApiSyncType === undefined
          ? (existingValue.businessApiSyncType ?? null)
          : this.normalizeNullableCode(dto.businessApiSyncType, 'businessApiSyncType'),
      businessApiOperations:
        dto.businessApiOperations === undefined
          ? this.normalizePlatformBusinessApiOperations(existingValue.businessApiOperations)
          : this.normalizePlatformBusinessApiOperations(dto.businessApiOperations),
      apiSignatureMode: this.parsePlatformApiSignatureMode(
        dto.apiSignatureMode ?? existingValue.apiSignatureMode ?? 'none'
      ),
      apiSignatureHeader:
        dto.apiSignatureHeader === undefined
          ? (existingValue.apiSignatureHeader ?? 'x-signature')
          : this.normalizeNullableHeaderName(dto.apiSignatureHeader, 'apiSignatureHeader'),
      apiTimestampHeader:
        dto.apiTimestampHeader === undefined
          ? (existingValue.apiTimestampHeader ?? 'x-timestamp')
          : this.normalizeNullableHeaderName(dto.apiTimestampHeader, 'apiTimestampHeader'),
      apiSignaturePayloadTemplate:
        dto.apiSignaturePayloadTemplate === undefined
          ? (existingValue.apiSignaturePayloadTemplate ?? null)
          : this.normalizeNullableSignaturePayloadTemplate(
              dto.apiSignaturePayloadTemplate,
              'apiSignaturePayloadTemplate'
            ),
      apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
        dto.apiSignatureDigestEncoding ?? existingValue.apiSignatureDigestEncoding ?? 'hex'
      ),
      callbackSignatureMode: this.parsePlatformApiSignatureMode(
        dto.callbackSignatureMode ?? existingValue.callbackSignatureMode ?? 'none'
      ),
      callbackSignatureLocation: this.parseCallbackSignatureLocation(
        dto.callbackSignatureLocation ?? existingValue.callbackSignatureLocation ?? 'header'
      ),
      callbackSignatureName:
        dto.callbackSignatureName === undefined
          ? (existingValue.callbackSignatureName ?? 'x-oauth-signature')
          : this.normalizeNullableHeaderName(dto.callbackSignatureName, 'callbackSignatureName'),
      callbackTimestampName:
        dto.callbackTimestampName === undefined
          ? (existingValue.callbackTimestampName ?? 'x-oauth-timestamp')
          : this.normalizeNullableHeaderName(dto.callbackTimestampName, 'callbackTimestampName'),
      appKeyEncrypted: this.resolveEncryptedField(
        existingValue.appKeyEncrypted,
        appKey,
        clearSecrets
      ),
      appKeyTail: this.resolveSecretTail(existingValue.appKeyTail, appKey, clearSecrets),
      appSecretEncrypted: this.resolveEncryptedField(
        existingValue.appSecretEncrypted,
        appSecret,
        clearSecrets
      ),
      accessTokenEncrypted: this.resolveEncryptedField(
        existingValue.accessTokenEncrypted,
        accessToken,
        clearSecrets
      ),
      accessTokenTail: this.resolveSecretTail(
        existingValue.accessTokenTail,
        accessToken,
        clearSecrets
      ),
      refreshTokenEncrypted: this.resolveEncryptedField(
        existingValue.refreshTokenEncrypted,
        refreshToken,
        clearSecrets
      ),
      refreshTokenTail: this.resolveSecretTail(
        existingValue.refreshTokenTail,
        refreshToken,
        clearSecrets
      ),
      tokenExpiresAt:
        dto.tokenExpiresAt === undefined
          ? (existingValue.tokenExpiresAt ?? null)
          : (tokenExpiresAt?.toISOString() ?? null),
      shopName:
        dto.shopName === undefined
          ? (existingValue.shopName ?? null)
          : this.normalizeNullableString(dto.shopName),
      authorizationUrl:
        dto.authorizationUrl === undefined
          ? (existingValue.authorizationUrl ?? null)
          : this.normalizeNullableUrl(dto.authorizationUrl, 'authorizationUrl'),
      tokenUrl:
        dto.tokenUrl === undefined
          ? (existingValue.tokenUrl ?? null)
          : this.normalizeNullableUrl(dto.tokenUrl, 'tokenUrl'),
      redirectUri:
        dto.redirectUri === undefined
          ? (existingValue.redirectUri ?? null)
          : this.normalizeNullableUrl(dto.redirectUri, 'redirectUri'),
      clientIdParam:
        dto.clientIdParam === undefined
          ? (existingValue.clientIdParam ?? 'client_id')
          : this.normalizeOAuthParamName(dto.clientIdParam || 'client_id', 'clientIdParam'),
      scopes:
        dto.scopes === undefined
          ? this.normalizeStringArray(existingValue.scopes)
          : this.normalizeStringArray(dto.scopes),
      metadata:
        dto.metadata === undefined
          ? (existingValue.metadata ?? {})
          : (this.toObject(dto.metadata) ?? {})
    };

    const parameter = await this.prisma.systemParameter.upsert({
      where: { key: this.getPlatformAuthorizationParameterKey(definition.platform) },
      update: {
        value: this.toNullableJson(value),
        group: 'platform_auth',
        remark: `${definition.displayName}平台授权配置`,
        updatedByUserId: operator?.id
      },
      create: {
        key: this.getPlatformAuthorizationParameterKey(definition.platform),
        value: this.toNullableJson(value),
        group: 'platform_auth',
        remark: `${definition.displayName}平台授权配置`,
        updatedByUserId: operator?.id
      }
    });
    const response = this.toPlatformAuthorizationResponse(definition, value, parameter.updatedAt);

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.platform.authorization.save',
      objectType: 'system_parameter',
      objectId: parameter.id,
      beforeData: existing
        ? this.toAuditJson(
            this.toPlatformAuthorizationResponse(definition, existingValue, existing.updatedAt)
          )
        : undefined,
      afterData: this.toAuditJson(response),
      remark: `Saved platform authorization ${definition.platform}`
    });

    await this.prisma.platformSyncLog.create({
      data: {
        platform: definition.platform,
        syncType: 'authorization_config',
        status: response.configured ? 'success' : 'failed',
        requestCount: 0,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: response.configured ? null : 'Platform authorization secrets are empty',
        startedAt: new Date(),
        finishedAt: new Date(),
        metadata: this.toNullableJson({
          action: 'authorization_config',
          authMode: response.authMode,
          hasAppKey: response.hasAppKey,
          hasAccessToken: response.hasAccessToken,
          hasRefreshToken: response.hasRefreshToken,
          tokenExpiresAt: response.tokenExpiresAt,
          authorizationUrlConfigured: Boolean(response.authorizationUrl),
          redirectUriConfigured: Boolean(response.redirectUri),
          apiPingConfigured: Boolean(response.apiPingUrl),
          businessApiConfigured: Boolean(response.businessApiUrl),
          businessApiMethod: response.businessApiMethod,
          businessApiSyncType: response.businessApiSyncType,
          businessApiOperationCount: response.businessApiOperations.length,
          apiAuthMode: response.apiAuthMode,
          apiSignatureMode: response.apiSignatureMode,
          apiSignaturePayloadTemplateConfigured: Boolean(response.apiSignaturePayloadTemplate),
          apiSignatureDigestEncoding: response.apiSignatureDigestEncoding,
          callbackSignatureMode: response.callbackSignatureMode
        })
      }
    });

    return this.withPlatformBusinessApiOperationEvidence(definition, response, value);
  }

  async startPlatformOAuth(
    platform: string,
    dto: StartPlatformOAuthInput = {},
    operator?: AuthenticatedUser
  ): Promise<PlatformOAuthStartResponse> {
    const definition = this.getPlatformDefinition(platform);
    if (definition.authorizationStatus === 'not_required') {
      throw new BadRequestException('platform does not require authorization');
    }

    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    const value = this.normalizePlatformAuthorizationValue(parameter?.value);
    const appKey = this.fieldEncryptionService.decrypt(value.appKeyEncrypted);
    if (!appKey) {
      throw new BadRequestException('platform appKey is required before OAuth authorization');
    }

    const authorizationUrl = this.normalizeUrl(
      dto.authorizationUrl ?? value.authorizationUrl,
      'authorizationUrl'
    );
    const tokenUrl = this.normalizeUrl(dto.tokenUrl ?? value.tokenUrl, 'tokenUrl');
    const authorizationUrlBlockReason = this.getPlatformExecutionUrlBlockReason(
      authorizationUrl,
      'OAuth 授权地址'
    );
    const tokenUrlBlockReason = this.getPlatformExecutionUrlBlockReason(
      tokenUrl,
      'OAuth Token 地址'
    );
    if (authorizationUrlBlockReason || tokenUrlBlockReason) {
      const message = `${definition.displayName} OAuth 发起已拦截：${
        authorizationUrlBlockReason ?? tokenUrlBlockReason
      }`;
      await this.prisma.platformSyncLog.create({
        data: {
          platform: definition.platform,
          syncType: 'oauth_start',
          status: 'failed',
          requestCount: 0,
          errorRate: new PrismaNamespace.Decimal(0),
          errorMessage: message,
          startedAt: new Date(),
          finishedAt: new Date(),
          metadata: this.toNullableJson({
            action: 'oauth_start',
            reason: authorizationUrlBlockReason
              ? 'placeholder_oauth_authorization_url'
              : 'placeholder_oauth_token_url',
            authorizationHost: this.getUrlHost(authorizationUrl),
            tokenHost: this.getUrlHost(tokenUrl)
          })
        }
      });
      throw new BadRequestException(message);
    }
    const redirectUri = this.normalizeUrl(
      dto.redirectUri ?? value.redirectUri ?? this.getDefaultOAuthRedirectUri(definition.platform),
      'redirectUri'
    );
    const scopes =
      dto.scopes === undefined
        ? this.normalizeStringArray(value.scopes)
        : this.normalizeStringArray(dto.scopes);
    const clientIdParam = this.normalizeOAuthParamName(
      dto.clientIdParam ?? value.clientIdParam ?? 'client_id',
      'clientIdParam'
    );
    const state = randomBytes(24).toString('base64url');
    const stateHash = this.hashRequired(state, 'state');
    const stateExpiresAt = new Date(Date.now() + PLATFORM_OAUTH_STATE_TTL_MS);
    const stateParameter = await this.prisma.systemParameter.upsert({
      where: { key: this.getPlatformOAuthStateParameterKey(definition.platform, stateHash) },
      update: {
        value: this.toNullableJson({
          platform: definition.platform,
          stateHash,
          redirectUri,
          tokenUrl,
          scopes,
          status: 'pending',
          createdByUserId: operator?.id ?? null,
          expiresAt: stateExpiresAt.toISOString()
        }),
        group: 'platform_oauth_state',
        remark: `${definition.displayName} OAuth state`,
        updatedByUserId: operator?.id
      },
      create: {
        key: this.getPlatformOAuthStateParameterKey(definition.platform, stateHash),
        value: this.toNullableJson({
          platform: definition.platform,
          stateHash,
          redirectUri,
          tokenUrl,
          scopes,
          status: 'pending',
          createdByUserId: operator?.id ?? null,
          expiresAt: stateExpiresAt.toISOString()
        }),
        group: 'platform_oauth_state',
        remark: `${definition.displayName} OAuth state`,
        updatedByUserId: operator?.id
      }
    });
    const url = new URL(authorizationUrl);
    url.searchParams.set(clientIdParam, appKey);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('state', state);
    if (scopes.length) url.searchParams.set('scope', scopes.join(' '));
    for (const [key, rawValue] of Object.entries(dto.extraParams ?? {})) {
      if (typeof rawValue === 'string' && rawValue.trim()) {
        url.searchParams.set(this.normalizeOAuthParamName(key, 'extraParams'), rawValue.trim());
      }
    }

    const response: PlatformOAuthStartResponse = {
      platform: definition.platform,
      displayName: definition.displayName,
      authorizationUrl: url.toString(),
      redirectUri,
      stateExpiresAt: stateExpiresAt.toISOString()
    };
    await this.prisma.platformSyncLog.create({
      data: {
        platform: definition.platform,
        syncType: 'oauth_start',
        status: 'success',
        requestCount: 0,
        errorRate: new PrismaNamespace.Decimal(0),
        startedAt: new Date(),
        finishedAt: new Date(),
        metadata: this.toNullableJson({
          action: 'oauth_start',
          redirectUri,
          scopes,
          stateParameterId: stateParameter.id
        })
      }
    });
    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.platform.oauth.start',
      objectType: 'system_parameter',
      objectId: stateParameter.id,
      afterData: this.toAuditJson({
        platform: response.platform,
        redirectUri: response.redirectUri,
        stateExpiresAt: response.stateExpiresAt,
        scopes
      }),
      remark: `Started platform OAuth ${definition.platform}`
    });

    return response;
  }

  async handlePlatformOAuthCallback(
    platform: string,
    dto: HandlePlatformOAuthCallbackInput
  ): Promise<PlatformOAuthCallbackResponse> {
    const definition = this.getPlatformDefinition(platform);
    if (definition.authorizationStatus === 'not_required') {
      throw new BadRequestException('platform does not require authorization');
    }

    const signature = await this.verifyPlatformOAuthCallbackSignature(definition, dto);
    const state = this.normalizeRequiredString(dto.state, 'state');
    const stateHash = this.hashRequired(state, 'state');
    const parameter = await this.prisma.systemParameter.findUnique({
      where: { key: this.getPlatformOAuthStateParameterKey(definition.platform, stateHash) }
    });
    const stateValue = this.toObject(parameter?.value);
    const expiresAt = this.parseOptionalDate(stateValue?.expiresAt, 'expiresAt');
    const expiresAtTime = expiresAt?.getTime() ?? 0;
    const stateValid =
      Boolean(parameter) && stateValue?.status === 'pending' && expiresAtTime >= Date.now();
    const errorMessage =
      this.normalizeNullableString(dto.errorDescription) ?? this.normalizeNullableString(dto.error);
    const code = this.normalizeNullableString(dto.code);
    const callbackOk = signature.valid && stateValid && code && !errorMessage;
    let status: PlatformOAuthCallbackResponse['status'] = callbackOk ? 'received' : 'failed';
    let tokenExchanged = false;
    let message = callbackOk
      ? 'OAuth callback received. Exchanging authorization code for platform token.'
      : signature.valid
        ? errorMessage || 'OAuth callback failed or expired'
        : signature.message;
    let tokenExchange: PlatformOAuthTokenExchangeResult | null = null;

    if (callbackOk) {
      try {
        tokenExchange = await this.exchangePlatformOAuthCode(definition, code, stateValue ?? {});
        const updatedAuthorization = await this.savePlatformOAuthTokens(definition, tokenExchange);
        tokenExchanged = true;
        status = 'exchanged';
        message = 'OAuth token exchange succeeded and platform tokens were saved';
        await this.prisma.platformSyncLog.create({
          data: {
            platform: definition.platform,
            syncType: 'oauth_token_exchange',
            status: 'success',
            requestCount: 1,
            errorRate: new PrismaNamespace.Decimal(0),
            startedAt: new Date(),
            finishedAt: new Date(),
            metadata: this.toNullableJson({
              action: 'oauth_token_exchange',
              externalRequestSent: true,
              accessTokenTail: updatedAuthorization.accessTokenTail,
              refreshTokenReceived: Boolean(tokenExchange.refreshToken),
              tokenExpiresAt: tokenExchange.tokenExpiresAt,
              scopes: tokenExchange.scope
            })
          }
        });
      } catch (error) {
        const blockedBeforeHttp = error instanceof PlatformExternalRequestBlockedBeforeHttpError;
        status = 'failed';
        tokenExchanged = false;
        message = this.getSafeErrorMessage(error, 'OAuth token exchange failed');
        await this.prisma.platformSyncLog.create({
          data: {
            platform: definition.platform,
            syncType: 'oauth_token_exchange',
            status: 'failed',
            requestCount: blockedBeforeHttp ? 0 : 1,
            errorRate: new PrismaNamespace.Decimal(blockedBeforeHttp ? 0 : 1),
            errorMessage: message,
            startedAt: new Date(),
            finishedAt: new Date(),
            metadata: this.toNullableJson({
              action: 'oauth_token_exchange',
              externalRequestSent: !blockedBeforeHttp,
              reason: blockedBeforeHttp ? error.reason : null,
              stateValid,
              codeReceived: Boolean(code)
            })
          }
        });
      }
    }

    if (parameter) {
      await this.prisma.systemParameter.update({
        where: { id: parameter.id },
        data: {
          value: this.toNullableJson({
            ...(stateValue ?? {}),
            status,
            receivedAt: new Date().toISOString(),
            errorMessage,
            signatureVerified: signature.valid,
            signatureRequired: signature.required,
            codeReceived: Boolean(code),
            authorizationCodeTail: callbackOk ? this.getTail(code) : null,
            tokenExchangeStatus: tokenExchanged ? 'success' : callbackOk ? 'failed' : 'skipped',
            tokenExchangedAt: tokenExchanged ? new Date().toISOString() : null,
            tokenExpiresAt: tokenExchange?.tokenExpiresAt ?? null,
            tokenExchangeError: tokenExchanged ? null : callbackOk ? message : null
          }),
          updatedByUserId: null
        }
      });
    }

    const callbackSucceeded = status !== 'failed';
    const log = await this.prisma.platformSyncLog.create({
      data: {
        platform: definition.platform,
        syncType: 'oauth_callback',
        status: callbackSucceeded ? 'success' : 'failed',
        requestCount: 0,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: callbackSucceeded ? null : message,
        startedAt: new Date(),
        finishedAt: new Date(),
        metadata: this.toNullableJson({
          action: 'oauth_callback',
          signatureVerified: signature.valid,
          signatureRequired: signature.required,
          signatureLocation: signature.location,
          stateValid,
          codeReceived: Boolean(code),
          status,
          tokenExchanged
        })
      }
    });
    await this.auditLogsService.create({
      module: 'ops',
      action: 'ops.platform.oauth.callback',
      objectType: 'platform_sync_log',
      objectId: log.id,
      afterData: this.toAuditJson({
        platform: definition.platform,
        status,
        stateValid,
        signatureVerified: signature.valid,
        signatureRequired: signature.required,
        codeReceived: Boolean(code),
        tokenExchanged,
        message
      }),
      remark: `Handled platform OAuth callback ${definition.platform}`
    });

    return {
      platform: definition.platform,
      status,
      stateValid,
      signatureVerified: signature.valid,
      signatureRequired: signature.required,
      codeReceived: Boolean(code),
      tokenExchanged,
      message
    };
  }

  async refreshPlatformOAuthToken(
    platform: string,
    operator?: AuthenticatedUser
  ): Promise<PlatformOAuthRefreshResponse> {
    const definition = this.getPlatformDefinition(platform);
    if (definition.authorizationStatus === 'not_required') {
      throw new BadRequestException('platform does not require authorization');
    }

    try {
      const tokenExchange = await this.exchangePlatformOAuthRefreshToken(definition);
      const authorization = await this.savePlatformOAuthTokens(definition, tokenExchange, operator);
      const log = await this.prisma.platformSyncLog.create({
        data: {
          platform: definition.platform,
          syncType: 'oauth_token_refresh',
          status: 'success',
          requestCount: 1,
          errorRate: new PrismaNamespace.Decimal(0),
          startedAt: new Date(),
          finishedAt: new Date(),
          metadata: this.toNullableJson({
            action: 'oauth_token_refresh',
            externalRequestSent: true,
            oauthRefreshConfigFingerprint: tokenExchange.oauthRefreshConfigFingerprint,
            accessTokenTail: authorization.accessTokenTail,
            refreshTokenReceived: Boolean(tokenExchange.refreshToken),
            tokenExpiresAt: tokenExchange.tokenExpiresAt,
            scopes: tokenExchange.scope
          })
        }
      });
      await this.auditLogsService.create({
        userId: operator?.id,
        module: 'ops',
        action: 'ops.platform.oauth.refresh',
        objectType: 'platform_authorization',
        objectId: definition.platform,
        afterData: this.toAuditJson({
          platform: definition.platform,
          status: 'refreshed',
          tokenExpiresAt: authorization.tokenExpiresAt,
          accessTokenTail: authorization.accessTokenTail,
          refreshTokenTail: authorization.refreshTokenTail
        }),
        remark: `Refreshed platform OAuth token ${definition.platform}`
      });
      return {
        platform: definition.platform,
        displayName: definition.displayName,
        status: 'refreshed',
        tokenRefreshed: true,
        authorization,
        log: this.toPlatformSyncResponse(log),
        message: 'OAuth refresh token exchange succeeded and platform tokens were saved'
      };
    } catch (error) {
      const blockedBeforeHttp = error instanceof PlatformExternalRequestBlockedBeforeHttpError;
      const message = this.getSafeErrorMessage(error, 'OAuth refresh token exchange failed');
      const log = await this.prisma.platformSyncLog.create({
        data: {
          platform: definition.platform,
          syncType: 'oauth_token_refresh',
          status: 'failed',
          requestCount: blockedBeforeHttp ? 0 : 1,
          errorRate: new PrismaNamespace.Decimal(blockedBeforeHttp ? 0 : 1),
          errorMessage: message,
          startedAt: new Date(),
          finishedAt: new Date(),
          metadata: this.toNullableJson({
            action: 'oauth_token_refresh',
            externalRequestSent: !blockedBeforeHttp,
            reason: blockedBeforeHttp ? error.reason : null
          })
        }
      });
      await this.auditLogsService.create({
        userId: operator?.id,
        module: 'ops',
        action: 'ops.platform.oauth.refresh_failed',
        objectType: 'platform_authorization',
        objectId: definition.platform,
        afterData: this.toAuditJson({
          platform: definition.platform,
          status: 'failed',
          message
        }),
        remark: `Failed to refresh platform OAuth token ${definition.platform}`
      });
      return {
        platform: definition.platform,
        displayName: definition.displayName,
        status: 'failed',
        tokenRefreshed: false,
        authorization: null,
        log: this.toPlatformSyncResponse(log),
        message
      };
    }
  }

  async refreshExpiringPlatformOAuthTokens(
    operator?: AuthenticatedUser
  ): Promise<PlatformOAuthRefreshExpiringResponse> {
    const definitions = this.getPlatformDefinitions().filter(
      (definition) => definition.authorizationStatus !== 'not_required'
    );
    const keys = definitions.map((definition) =>
      this.getPlatformAuthorizationParameterKey(definition.platform)
    );
    const parameters = keys.length
      ? await this.prisma.systemParameter.findMany({ where: { key: { in: keys } } })
      : [];
    const parameterByKey = new Map(parameters.map((parameter) => [parameter.key, parameter]));
    const items: PlatformOAuthRefreshResponse[] = [];
    let eligibleCount = 0;
    let skippedCount = 0;

    for (const definition of definitions) {
      const parameter = parameterByKey.get(
        this.getPlatformAuthorizationParameterKey(definition.platform)
      );
      const value = this.normalizePlatformAuthorizationValue(parameter?.value);
      const eligible = this.shouldRefreshPlatformOAuthToken(value);
      if (!eligible) {
        skippedCount += 1;
        continue;
      }
      eligibleCount += 1;
      items.push(await this.refreshPlatformOAuthToken(definition.platform, operator));
    }

    const refreshedCount = items.filter((item) => item.status === 'refreshed').length;
    const failedCount = items.filter((item) => item.status === 'failed').length;
    return {
      scannedCount: definitions.length,
      eligibleCount,
      refreshedCount,
      failedCount,
      skippedCount,
      items
    };
  }

  async automationWorkers(): Promise<ComponentStatus> {
    const [waitingCount, runningCount, failedCount, manualCount] = await this.prisma.$transaction([
      this.prisma.automationTask.count({ where: { status: { in: ['pending', 'queued'] } } }),
      this.prisma.automationTask.count({ where: { status: 'running' } }),
      this.prisma.automationTask.count({ where: { status: 'failed' } }),
      this.prisma.automationTask.count({
        where: { status: { in: ['waiting_manual_verify', 'need_review'] } }
      })
    ]);
    const appleWebWorkerEnabled = this.isAppleWebCheckWorkerEnabled();
    const status =
      failedCount > 0 ? 'error' : waitingCount + runningCount > 0 ? 'warning' : 'normal';

    return {
      name: '自动化 Worker',
      status,
      latencyMs: null,
      message:
        status === 'normal'
          ? 'No pending automation workload'
          : appleWebWorkerEnabled
            ? 'Apple 官网状态 Worker 已开启，请关注运行中、失败和人工验证任务'
            : 'Apple 官网状态 Worker 未开启，请关注待处理任务或启用独立 Worker',
      checkedAt: new Date().toISOString(),
      metrics: {
        waitingCount,
        runningCount,
        failedCount,
        manualCount,
        workerMode: appleWebWorkerEnabled ? 'apple_web_worker' : 'manual_review'
      }
    };
  }

  async appleWebRuntimeDiagnostics(): Promise<AppleWebRuntimeDiagnosticResponse> {
    const [gatewayStatus, playwright] = await Promise.all([
      this.getAppleWebGateways(),
      this.inspectPlaywrightRuntime()
    ]);
    const releaseMode = this.getFirstReleaseMode();
    const workerEnabled = this.isAppleWebCheckWorkerEnabled();
    const dedicatedWorkerEnabled = process.env.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED === 'true';
    const processRole =
      this.normalizeNullableString(process.env.APPLE_WEB_CHECK_PROCESS_ROLE) ?? 'api';
    const currentProcessConsumesTasks = workerEnabled;
    const workerConsumerConfigured =
      workerEnabled || (dedicatedWorkerEnabled && processRole !== 'dedicated_worker');
    const workerConsumerConflict =
      (dedicatedWorkerEnabled && workerEnabled && processRole !== 'dedicated_worker') ||
      (processRole === 'dedicated_worker' && !workerEnabled);
    const fallbackGatewayRegions = this.getAppleWebFallbackGatewayRegions();
    const proxyServer = this.normalizeNullableString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
    const singBoxApiUrl = this.normalizeNullableString(
      process.env.APPLE_WEB_CHECK_SING_BOX_API_URL
    );
    const singBoxConfigPath =
      this.normalizeNullableString(process.env.APPLE_WEB_SING_BOX_CONFIG_PATH) ??
      '.runtime/apple-web-sing-box.json';
    const singBoxConfigExists = await this.pathExists(singBoxConfigPath);
    const sessionDir =
      this.normalizeNullableString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ??
      '.runtime/apple-web-sessions';
    const sessionDirExists = await this.pathExists(sessionDir);
    const sessionDirWritable = sessionDirExists ? await this.pathWritable(sessionDir) : false;
    const singBoxApiConfigured = Boolean(singBoxApiUrl);
    const proxyConfigured = Boolean(proxyServer);
    const singBoxSelector = this.getAppleWebSingBoxSelector();
    const singBoxApiSecret =
      this.normalizeNullableString(process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET) ??
      this.normalizeNullableString(process.env.APPLE_WEB_SING_BOX_API_SECRET);
    const singBoxSidecarProbe = await this.inspectAppleWebSingBoxSidecar(
      singBoxApiUrl,
      singBoxApiSecret,
      singBoxSelector
    );
    const singBoxSidecarConfigurationOk = !singBoxApiConfigured || singBoxSidecarProbe.reachable;
    const managedExitConfigured =
      (proxyConfigured || singBoxSidecarProbe.reachable) && singBoxSidecarConfigurationOk;
    const workerConfigFingerprint = this.getAppleWebWorkerConfigFingerprint();
    const evidenceRequiredAfter =
      this.getAppleWebProductionVerificationRequiredAfter(gatewayStatus);
    const productionVerification = await this.getAppleWebProductionVerificationStatus(
      workerConsumerConfigured && !workerConsumerConflict ? workerConfigFingerprint : null,
      evidenceRequiredAfter
    );

    const checks: AppleWebRuntimeDiagnosticCheck[] = [
      {
        key: 'release_mode',
        label: '发布模式',
        status: releaseMode === 'full_auto' ? 'normal' : 'warning',
        message:
          releaseMode === 'full_auto'
            ? 'FIRST_RELEASE_MODE=full_auto；将按全自动生产门禁解释 Apple / 平台证据'
            : 'FIRST_RELEASE_MODE=semi_auto；可按半自动运营，但不能宣称 unattended full automation'
      },
      {
        key: 'worker_enabled',
        label: 'Worker 消费声明',
        status: workerConsumerConflict ? 'error' : workerConsumerConfigured ? 'normal' : 'warning',
        message: workerConsumerConflict
          ? processRole === 'dedicated_worker' && !workerEnabled
            ? 'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true；当前专用 Worker 进程不会消费 Apple 官网检查任务'
            : 'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true 时，当前进程仍消费任务但 APPLE_WEB_CHECK_PROCESS_ROLE 不是 dedicated_worker；请关闭普通 API 消费或切到专用 Worker 角色'
          : workerEnabled
            ? processRole === 'dedicated_worker'
              ? '当前 dedicated_worker 进程允许消费 Apple 官网检查任务'
              : '当前进程允许消费 Apple 官网检查任务'
            : dedicatedWorkerEnabled
              ? '当前 API 进程不消费官网检查任务，已声明由专用 Apple Web Worker 消费'
              : '未声明任何 Apple 官网检查任务消费者，官网检查会等待 Worker 或转人工'
      },
      {
        key: 'playwright_package',
        label: 'Playwright 包',
        status: playwright.packageAvailable ? 'normal' : 'error',
        message: playwright.packageAvailable
          ? 'Playwright 包可加载'
          : 'Playwright 包不可加载，Worker 无法启动浏览器'
      },
      {
        key: 'playwright_chromium',
        label: 'Chromium Runtime',
        status: playwright.chromiumExecutableExists ? 'normal' : 'error',
        message: playwright.chromiumExecutableExists
          ? 'Chromium 可执行文件存在'
          : 'Chromium runtime 不存在，请在 Worker 机器安装 Playwright Chromium'
      },
      {
        key: 'gateway_nodes',
        label: 'Apple 出口节点',
        status:
          gatewayStatus.availableNodeCount > 0
            ? 'normal'
            : fallbackGatewayRegions.length > 0
              ? 'warning'
              : 'error',
        message:
          gatewayStatus.availableNodeCount > 0
            ? `已同步 ${gatewayStatus.availableNodeCount} 个可用 Apple 出口节点`
            : fallbackGatewayRegions.length > 0
              ? `未同步节点，暂用环境变量国家兜底：${fallbackGatewayRegions.join(', ')}`
              : '未同步可用 Apple 出口节点，官网检查任务会转人工'
      },
      {
        key: 'proxy_or_sidecar',
        label: '代理 / sing-box',
        status: managedExitConfigured ? 'normal' : singBoxApiConfigured ? 'error' : 'warning',
        message: managedExitConfigured
          ? proxyConfigured && singBoxSidecarProbe.reachable
            ? `已配置 APPLE_WEB_CHECK_PROXY_SERVER，且 sing-box 控制端 selector=${singBoxSelector} 可读`
            : proxyConfigured
              ? '已配置 APPLE_WEB_CHECK_PROXY_SERVER；可作为 Apple 官网可控出口前置项'
              : `已连通 sing-box 控制端并读取 selector=${singBoxSelector}`
          : singBoxApiConfigured
            ? (singBoxSidecarProbe.message ??
              '已配置 APPLE_WEB_CHECK_SING_BOX_API_URL，但控制端不可访问；不能当成 full_auto 可控出口')
            : singBoxConfigExists
              ? 'sing-box 配置文件存在，但未配置 APPLE_WEB_CHECK_SING_BOX_API_URL 或 APPLE_WEB_CHECK_PROXY_SERVER；不能当成 full_auto 可控出口'
              : '未配置 APPLE_WEB_CHECK_PROXY_SERVER 或 APPLE_WEB_CHECK_SING_BOX_API_URL，生产环境需先接可控出口',
        nextActions: managedExitConfigured
          ? []
          : singBoxApiConfigured
            ? [
                '确认 sing-box sidecar 已启动，并且 Apple Worker/API 容器能访问 APPLE_WEB_CHECK_SING_BOX_API_URL。',
                '确认 APPLE_WEB_CHECK_SING_BOX_SELECTOR 存在；若生产改用 Playwright proxy，请移除 APPLE_WEB_CHECK_SING_BOX_API_URL。'
              ]
            : [
                '配置 APPLE_WEB_CHECK_PROXY_SERVER，或配置并启动 APPLE_WEB_CHECK_SING_BOX_API_URL 对应的 sing-box sidecar。',
                '配置 APPLE_WEB_CHECK_GATEWAY_REGIONS 后重跑 Apple 官网 runtime 严格预检。'
              ]
      },
      {
        key: 'session_dir',
        label: '会话目录',
        status: sessionDirExists ? (sessionDirWritable ? 'normal' : 'error') : 'warning',
        message: sessionDirExists
          ? sessionDirWritable
            ? '持久化会话目录存在且当前进程可写'
            : '持久化会话目录存在但当前进程不可写，验证码接力和登录态保存会失败'
          : '持久化会话目录尚不存在；生产环境请预创建并确认 Worker 进程可写'
      },
      {
        key: 'production_verification',
        label: '生产联调证据',
        status: productionVerification.verified ? 'normal' : 'warning',
        message: productionVerification.verified
          ? `最近当前 Worker 配置指纹下的 Apple 官网成功任务：${productionVerification.evidenceSummary}`
          : workerConsumerConflict
            ? 'Apple 官网 Worker 消费声明存在冲突；不会把历史成功任务当成当前生产联调已完成'
            : productionVerification.evidenceRequiredAfter
              ? `尚未发现当前 Apple 节点配置之后且 Worker 指纹下的 apple_web_worker 成功任务；需要在 ${productionVerification.evidenceRequiredAfter} 之后重新完成官网联调`
              : workerConsumerConfigured
                ? '尚未发现当前 Worker 配置指纹下带 Apple 页面证据的 apple_web_worker 成功任务；不能把 Worker 开关或旧配置证据当成生产联调已完成'
                : '未声明任何 Apple 官网检查任务消费者；不会把历史成功任务当成当前生产联调已完成'
      }
    ];
    const status = this.getWorstOpsStatus(checks.map((check) => check.status));

    return {
      name: 'Apple 官网 Worker 运行时',
      status,
      latencyMs: null,
      message: this.buildAppleWebRuntimeDiagnosticMessage(
        status,
        workerConsumerConfigured,
        dedicatedWorkerEnabled,
        currentProcessConsumesTasks,
        workerConsumerConflict
      ),
      checkedAt: new Date().toISOString(),
      workerEnabled,
      dedicatedWorkerEnabled,
      processRole,
      currentProcessConsumesTasks,
      workerConsumerConfigured,
      checks,
      config: {
        releaseMode,
        adapterVersion:
          this.normalizeNullableString(process.env.APPLE_WEB_CHECK_ADAPTER_VERSION) ??
          'apple-web-v1',
        headless: process.env.APPLE_WEB_CHECK_HEADLESS !== 'false',
        timeoutMs: this.getAppleWebCheckTimeoutMs(),
        workerIntervalMs: this.getPositiveIntegerEnv('APPLE_WEB_CHECK_WORKER_INTERVAL_MS', 60_000),
        workerRunOnStartup: process.env.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP !== 'false',
        workerMaxBatch: this.getPositiveIntegerEnv('APPLE_WEB_CHECK_WORKER_MAX_BATCH', 3),
        workerConfigFingerprint,
        dedicatedWorkerEnabled,
        processRole,
        currentProcessConsumesTasks,
        workerConsumerConfigured,
        proxyConfigured,
        proxyServerMasked: proxyServer ? this.maskSecretUrlIfValid(proxyServer) : null,
        singBoxApiConfigured,
        singBoxApiUrlMasked: singBoxApiUrl ? this.maskSecretUrlIfValid(singBoxApiUrl) : null,
        singBoxApiSecretConfigured: Boolean(singBoxApiSecret),
        singBoxApiReachable: singBoxSidecarProbe.reachable,
        singBoxApiHttpStatus: singBoxSidecarProbe.httpStatus,
        singBoxApiProbeMessage: singBoxSidecarProbe.message,
        singBoxSelector,
        singBoxConfigPath,
        singBoxConfigExists,
        sessionDir,
        sessionDirExists,
        sessionDirWritable,
        ipCheckUrlHost: this.getUrlHostIfValid(
          this.normalizeNullableString(process.env.APPLE_WEB_CHECK_IP_CHECK_URL) ??
            'https://ipapi.co/json/'
        ),
        fallbackGatewayRegions,
        gatewaySubscriptionConfigured: gatewayStatus.configured,
        gatewayNodeCount: gatewayStatus.nodeCount,
        gatewayAvailableNodeCount: gatewayStatus.availableNodeCount,
        playwrightPackageAvailable: playwright.packageAvailable,
        playwrightChromiumExecutablePath: playwright.chromiumExecutablePath,
        playwrightChromiumExecutableExists: playwright.chromiumExecutableExists,
        productionVerification
      },
      metrics: {
        releaseMode,
        workerEnabled,
        dedicatedWorkerEnabled,
        processRole,
        currentProcessConsumesTasks,
        workerConsumerConfigured,
        playwrightPackageAvailable: playwright.packageAvailable,
        playwrightChromiumExecutableExists: playwright.chromiumExecutableExists,
        gatewayNodeCount: gatewayStatus.nodeCount,
        gatewayAvailableNodeCount: gatewayStatus.availableNodeCount,
        proxyConfigured,
        singBoxApiConfigured,
        singBoxApiReachable: singBoxSidecarProbe.reachable,
        singBoxApiHttpStatus: singBoxSidecarProbe.httpStatus,
        singBoxConfigExists,
        sessionDirExists,
        sessionDirWritable,
        productionVerified: productionVerification.verified,
        workerConfigFingerprint,
        productionVerificationTaskId: productionVerification.taskId,
        productionVerificationFinishedAt: productionVerification.finishedAt,
        productionVerificationWorkerConfigFingerprint:
          productionVerification.workerConfigFingerprint,
        productionEvidenceRequiredFingerprint: productionVerification.evidenceRequiredFingerprint
      }
    };
  }

  async appleActionRuntimeDiagnostics(): Promise<AppleActionRuntimeDiagnosticResponse> {
    const actionWorkerDisabled = this.isEnvFlagEnabled(process.env.APPLE_ACTION_WORKER_DISABLED);
    const configuredCommand = this.normalizeNullableString(process.env.APPLE_ACTION_WORKER_COMMAND);
    const command = actionWorkerDisabled
      ? null
      : (configuredCommand ?? APPLE_ACTION_WORKER_DEFAULT_COMMAND);
    const usingBuiltInDefault = !actionWorkerDisabled && !configuredCommand;
    const args = actionWorkerDisabled
      ? { ok: true, args: [], errorMessage: null }
      : this.parseJsonStringArrayEnvSafe(
          process.env.APPLE_ACTION_WORKER_ARGS,
          APPLE_ACTION_WORKER_DEFAULT_ARGS
        );
    const timeoutMs = this.getPositiveIntegerEnv('APPLE_ACTION_WORKER_TIMEOUT_MS', 180_000);
    const workerConfigFingerprint =
      command && args.ok
        ? this.getAppleWorkerCommandConfigFingerprint({
            command,
            args: args.args,
            timeoutMs,
            fingerprintSource: this.getAppleActionWorkerFingerprintSource()
          })
        : null;
    const productionVerificationByTaskType =
      await this.getAppleActionProductionVerificationByTaskType(workerConfigFingerprint);
    const productionVerification = this.getAppleActionProductionVerificationStatus(
      productionVerificationByTaskType
    );
    const workerConfigured = Boolean(command);
    const strict = process.env.APPLE_ACTION_WORKER_STRICT === 'true';

    const checks: AppleWebRuntimeDiagnosticCheck[] = [
      {
        key: 'action_worker_command',
        label: '动作执行器命令',
        status: workerConfigured ? 'normal' : 'warning',
        message: actionWorkerDisabled
          ? 'APPLE_ACTION_WORKER_DISABLED=true；高风险动作只会转人工验证，不会伪造成功'
          : usingBuiltInDefault
            ? '未显式配置 APPLE_ACTION_WORKER_COMMAND，已使用内置默认动作 Worker 起点；仍需合同检查和真实 Apple 页面动作证据'
            : 'APPLE_ACTION_WORKER_COMMAND 已配置，高风险动作会交给外部执行器'
      },
      {
        key: 'action_worker_args',
        label: '动作执行器参数',
        status: args.ok ? 'normal' : 'error',
        message: args.ok
          ? `APPLE_ACTION_WORKER_ARGS 可解析，参数数量 ${args.args.length}`
          : `APPLE_ACTION_WORKER_ARGS 必须是字符串数组 JSON：${args.errorMessage}`
      },
      {
        key: 'contract_check_required',
        label: '合同检查',
        status: productionVerification.verified ? 'normal' : 'warning',
        message: productionVerification.verified
          ? '所有高风险动作均已有真实成功任务证据；合同检查仍可作为发布前脚本协议检查'
          : workerConfigured
            ? '请执行 npm run apple-action:contract-check -- --strict；合同检查只验证 stdin/stdout 协议，不代表 Apple 页面动作已验收'
            : '未配置动作执行器，合同检查会停在 warning；生产自动动作前必须先配置并通过 strict 检查'
      },
      {
        key: 'production_verification',
        label: '生产动作证据',
        status: productionVerification.verified ? 'normal' : 'warning',
        message: productionVerification.verified
          ? `5/5 个 Apple 动作均有真实成功证据，最近证据：${productionVerification.evidenceSummary}`
          : productionVerification.verifiedTaskCount > 0
            ? `${productionVerification.verifiedTaskCount}/${productionVerification.requiredTaskCount} 个 Apple 动作已有当前执行器配置指纹的真实成功证据；待验收：${productionVerification.missingTaskTypes.join(', ')}`
            : workerConfigFingerprint
              ? '尚未发现匹配当前 Apple 动作执行器配置指纹的 apple_action_worker 成功任务证据；不能把旧执行器证据当成当前生产可用'
              : '尚未发现 apple_action_worker 成功任务证据；不能把脚本配置或合同检查当成真实 Apple 页面动作已完成'
      }
    ];
    const status = this.getWorstOpsStatus(checks.map((check) => check.status));

    return {
      name: 'Apple 动作 Worker 运行时',
      status,
      latencyMs: null,
      message: this.buildAppleActionRuntimeDiagnosticMessage(
        status,
        workerConfigured,
        productionVerification.verified,
        actionWorkerDisabled
      ),
      checkedAt: new Date().toISOString(),
      workerConfigured,
      checks,
      config: {
        commandConfigured: workerConfigured,
        disabledByEnv: actionWorkerDisabled,
        usingBuiltInDefault,
        argsCount: args.args.length,
        argsParseOk: args.ok,
        argsParseError: args.errorMessage,
        timeoutMs,
        strict,
        workerConfigFingerprint,
        supportedTaskTypes: APPLE_ACTION_WORKER_TASK_TYPES,
        productionVerification,
        productionVerificationByTaskType
      },
      metrics: {
        actionWorkerConfigured: workerConfigured,
        actionWorkerArgsParseOk: args.ok,
        actionWorkerArgsCount: args.args.length,
        actionWorkerStrict: strict,
        actionProductionVerified: productionVerification.verified,
        actionProductionVerifiedTaskCount: productionVerification.verifiedTaskCount,
        actionProductionRequiredTaskCount: productionVerification.requiredTaskCount,
        actionProductionMissingTaskTypes: productionVerification.missingTaskTypes,
        actionWorkerConfigFingerprint: workerConfigFingerprint,
        actionVerificationTaskId: productionVerification.taskId,
        actionVerificationTaskType: productionVerification.taskType,
        actionVerificationFinishedAt: productionVerification.finishedAt
      }
    };
  }

  async appleBalanceRuntimeDiagnostics(): Promise<AppleBalanceRuntimeDiagnosticResponse> {
    const balanceWorkerDisabled = this.isEnvFlagEnabled(process.env.APPLE_BALANCE_WORKER_DISABLED);
    const configuredCommand = this.normalizeNullableString(
      process.env.APPLE_BALANCE_WORKER_COMMAND
    );
    const command = balanceWorkerDisabled
      ? null
      : (configuredCommand ?? APPLE_BALANCE_WORKER_DEFAULT_COMMAND);
    const usingBuiltInDefault = !balanceWorkerDisabled && !configuredCommand;
    const args = balanceWorkerDisabled
      ? { ok: true, args: [], errorMessage: null }
      : this.parseJsonStringArrayEnvSafe(
          process.env.APPLE_BALANCE_WORKER_ARGS,
          APPLE_BALANCE_WORKER_DEFAULT_ARGS
        );
    const timeoutMs = this.getPositiveIntegerEnv('APPLE_BALANCE_WORKER_TIMEOUT_MS', 180_000);
    const workerConfigured = Boolean(command);
    const strict = process.env.APPLE_BALANCE_WORKER_STRICT === 'true';
    const workerConfigFingerprint =
      command && args.ok
        ? this.getAppleWorkerCommandConfigFingerprint({
            command,
            args: args.args,
            timeoutMs,
            fingerprintSource: this.getAppleBalanceWorkerFingerprintSource()
          })
        : null;
    const productionVerification =
      await this.getAppleBalanceProductionVerificationStatus(workerConfigFingerprint);

    const checks: AppleWebRuntimeDiagnosticCheck[] = [
      {
        key: 'balance_worker_command',
        label: '余额执行器命令',
        status: workerConfigured ? 'normal' : 'warning',
        message: balanceWorkerDisabled
          ? 'APPLE_BALANCE_WORKER_DISABLED=true；余额查询只会使用系统余额快照并转人工，不会冒充实时余额'
          : usingBuiltInDefault
            ? '未显式配置 APPLE_BALANCE_WORKER_COMMAND，已使用内置默认余额 Worker 起点；仍需合同检查和真实 Apple 官网余额证据'
            : 'APPLE_BALANCE_WORKER_COMMAND 已配置，余额查询会交给外部执行器'
      },
      {
        key: 'balance_worker_args',
        label: '余额执行器参数',
        status: args.ok ? 'normal' : 'error',
        message: args.ok
          ? `APPLE_BALANCE_WORKER_ARGS 可解析，参数数量 ${args.args.length}`
          : `APPLE_BALANCE_WORKER_ARGS 必须是字符串数组 JSON：${args.errorMessage}`
      },
      {
        key: 'contract_check_required',
        label: '合同检查',
        status: productionVerification.verified ? 'normal' : 'warning',
        message: productionVerification.verified
          ? '已发现当前余额执行器配置指纹下的 Apple 官网页面成功任务；合同检查仍可作为发布前脚本协议检查'
          : workerConfigured
            ? '请执行 npm run apple-balance:contract-check -- --strict；合同检查只验证 stdin/stdout 协议，不代表 Apple 官网余额页已验收'
            : '未配置余额执行器，合同检查会停在 warning；生产实时余额前必须先配置并通过 strict 检查'
      },
      {
        key: 'production_verification',
        label: '生产余额证据',
        status: productionVerification.verified ? 'normal' : 'warning',
        message: productionVerification.verified
          ? `最近 Apple 余额 Worker 成功任务：${productionVerification.evidenceSummary}`
          : workerConfigFingerprint
            ? '尚未发现当前余额执行器配置指纹下带 Apple 官网页面证据的 apple_balance_worker 成功任务；更换命令、参数或超时后必须重新验收'
            : '尚未发现带 Apple 官网页面证据的 apple_balance_worker 成功任务；不能把系统余额快照、缺证据 success、旧配置证据或合同检查当成 Apple 官网实时余额已完成'
      }
    ];
    const status = this.getWorstOpsStatus(checks.map((check) => check.status));

    return {
      name: 'Apple 余额 Worker 运行时',
      status,
      latencyMs: null,
      message: this.buildAppleBalanceRuntimeDiagnosticMessage(
        status,
        workerConfigured,
        productionVerification.verified,
        balanceWorkerDisabled
      ),
      checkedAt: new Date().toISOString(),
      workerConfigured,
      checks,
      config: {
        commandConfigured: workerConfigured,
        disabledByEnv: balanceWorkerDisabled,
        usingBuiltInDefault,
        argsCount: args.args.length,
        argsParseOk: args.ok,
        argsParseError: args.errorMessage,
        timeoutMs,
        strict,
        workerConfigFingerprint,
        supportedTaskTypes: ['check_balance'],
        productionVerification
      },
      metrics: {
        balanceWorkerConfigured: workerConfigured,
        balanceWorkerArgsParseOk: args.ok,
        balanceWorkerArgsCount: args.args.length,
        balanceWorkerStrict: strict,
        balanceWorkerConfigFingerprint: workerConfigFingerprint,
        balanceProductionVerified: productionVerification.verified,
        balanceVerificationTaskId: productionVerification.taskId,
        balanceVerificationFinishedAt: productionVerification.finishedAt,
        balanceVerificationValue: productionVerification.balance,
        balanceVerificationCurrency: productionVerification.currency,
        balanceVerificationWorkerConfigFingerprint: productionVerification.workerConfigFingerprint,
        balanceEvidenceRequiredFingerprint: productionVerification.evidenceRequiredFingerprint
      }
    };
  }

  async runFullAutomationReadiness(): Promise<FullAutomationReadinessRunResponse> {
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const projectRoot = this.getProjectRoot();
    const scriptPath = resolve(projectRoot, 'scripts/full-automation-readiness.mjs');
    const timeoutMs = this.getPositiveIntegerEnv(
      'FULL_AUTOMATION_READINESS_TIMEOUT_MS',
      5 * 60 * 1000
    );
    await access(scriptPath, fsConstants.R_OK);

    const command = process.execPath;
    const args = [scriptPath, '--json'];
    let stdout: string;
    let stderr: string;
    let exitCode: number | null = 0;
    let signal: string | null = null;
    let ok = true;

    try {
      const result = await this.executeFullAutomationReadinessCommand(
        command,
        args,
        projectRoot,
        timeoutMs
      );
      stdout = this.toCommandOutputText(result.stdout);
      stderr = this.toCommandOutputText(result.stderr);
    } catch (error) {
      const commandError = error as Error & {
        code?: number | string;
        signal?: string;
        stdout?: string | Buffer;
        stderr?: string | Buffer;
      };
      ok = false;
      exitCode = typeof commandError.code === 'number' ? commandError.code : null;
      signal = typeof commandError.signal === 'string' ? commandError.signal : null;
      stdout = this.toCommandOutputText(commandError.stdout);
      stderr =
        this.toCommandOutputText(commandError.stderr) ||
        (commandError.message ? `Command failed: ${commandError.message}` : '');
    }

    const parsedJson = this.parseFullAutomationReadinessJsonOutput(stdout);
    if (parsedJson) {
      ok = parsedJson.ok;
    }

    const finishedAtMs = Date.now();
    const combinedOutput = this.redactReadinessOutput(
      parsedJson?.outputTail || `${stdout}\n${stderr}`.trim()
    );
    const stdoutTail = parsedJson?.outputTail ?? this.redactReadinessOutput(this.tailText(stdout));
    const stderrTail = this.redactReadinessOutput(this.tailText(stderr));
    const outputTail = this.tailText(combinedOutput);
    const parsedReadiness = parsedJson ?? this.parseFullAutomationReadinessOutput(combinedOutput);

    return {
      ok,
      status: ok ? 'normal' : 'error',
      exitCode,
      signal,
      command,
      args: ['scripts/full-automation-readiness.mjs', '--json'],
      stdoutTail,
      stderrTail,
      outputTail,
      failedSections: parsedReadiness.failedSections,
      nextActions: parsedReadiness.nextActions,
      repairSteps: parsedReadiness.repairSteps,
      automationEvidenceChecks: parsedReadiness.automationEvidenceChecks,
      productionDatabaseChecks: parsedReadiness.productionDatabaseChecks,
      appleWebRuntimeChecks: parsedReadiness.appleWebRuntimeChecks,
      envPrecedence: parsedReadiness.envPrecedence,
      envFiles: parsedReadiness.envFiles,
      smokeInputDefaultTargetDir: parsedReadiness.smokeInputDefaultTargetDir,
      smokeInputFillPlan: parsedReadiness.smokeInputFillPlan,
      smokeInputChecks: parsedReadiness.smokeInputChecks,
      startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      latencyMs: finishedAtMs - startedAtMs,
      message: ok
        ? 'Full automation readiness gate passed in this environment'
        : 'Full automation readiness gate failed; review outputTail for failed sections and next actions'
    };
  }

  async runReleaseBlockers(): Promise<ReleaseBlockersRunResponse> {
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const projectRoot = this.getProjectRoot();
    const scriptPath = resolve(projectRoot, 'scripts/release-blockers.mjs');
    const timeoutMs = this.getPositiveIntegerEnv('RELEASE_BLOCKERS_TIMEOUT_MS', 2 * 60 * 1000);
    await access(scriptPath, fsConstants.R_OK);

    const command = process.execPath;
    const args = [scriptPath, '--json'];
    let stdout: string;
    let stderr: string;
    let exitCode: number | null = 0;
    let signal: string | null = null;
    let commandOk = true;

    try {
      const result = await this.executeReleaseBlockersCommand(
        command,
        args,
        projectRoot,
        timeoutMs
      );
      stdout = this.toCommandOutputText(result.stdout);
      stderr = this.toCommandOutputText(result.stderr);
    } catch (error) {
      const commandError = error as Error & {
        code?: number | string;
        signal?: string;
        stdout?: string | Buffer;
        stderr?: string | Buffer;
      };
      commandOk = false;
      exitCode = typeof commandError.code === 'number' ? commandError.code : null;
      signal = typeof commandError.signal === 'string' ? commandError.signal : null;
      stdout = this.toCommandOutputText(commandError.stdout);
      stderr =
        this.toCommandOutputText(commandError.stderr) ||
        (commandError.message ? `Command failed: ${commandError.message}` : '');
    }

    const parsedReport = this.parseReleaseBlockersJsonOutput(stdout);
    const reportOk = parsedReport?.ok ?? false;
    const finishedAtMs = Date.now();
    const combinedOutput = this.redactReadinessOutput(`${stdout}\n${stderr}`.trim());

    return {
      ok: commandOk && reportOk,
      status: commandOk && reportOk ? 'normal' : 'error',
      reportStatus: parsedReport?.reportStatus ?? 'unknown',
      exitCode,
      signal,
      command,
      args: ['scripts/release-blockers.mjs', '--json'],
      stdoutTail: this.redactReadinessOutput(this.tailText(stdout)),
      stderrTail: this.redactReadinessOutput(this.tailText(stderr)),
      outputTail: this.tailText(combinedOutput),
      generatedAt: parsedReport?.generatedAt ?? null,
      releaseMode: parsedReport?.releaseMode ?? this.getFirstReleaseMode(),
      telegramDeferred: parsedReport?.telegramDeferred ?? false,
      envPrecedence: parsedReport?.envPrecedence ?? null,
      envFiles: parsedReport?.envFiles ?? [],
      counts: parsedReport?.counts ?? {
        blockers: 0,
        deferred: 0,
        evidenceWarnings: 0
      },
      blockers: parsedReport?.blockers ?? [],
      deferredItems: parsedReport?.deferredItems ?? [],
      evidenceWarnings: parsedReport?.evidenceWarnings ?? [],
      nextActions: parsedReport?.nextActions ?? [],
      repairSteps: parsedReport?.repairSteps ?? [],
      checks: parsedReport?.checks ?? {},
      finalGate: parsedReport?.finalGate ?? null,
      startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      latencyMs: finishedAtMs - startedAtMs,
      message: parsedReport
        ? parsedReport.message
        : 'Release blockers report failed; review outputTail before treating launch as ready'
    };
  }

  async initializeFullAutomationSmokeInputs(
    operator?: AuthenticatedUser
  ): Promise<FullAutomationSmokeInputsInitResponse> {
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const projectRoot = this.getProjectRoot();
    const scriptPath = resolve(projectRoot, 'scripts/full-automation-smoke-inputs-init.mjs');
    const timeoutMs = this.getPositiveIntegerEnv(
      'FULL_AUTOMATION_SMOKE_INPUTS_INIT_TIMEOUT_MS',
      60 * 1000
    );
    await access(scriptPath, fsConstants.R_OK);

    const command = process.execPath;
    const args = [scriptPath, '--json'];
    let stdout: string;
    let stderr: string;
    let exitCode: number | null = 0;
    let signal: string | null = null;
    let ok = true;

    try {
      const result = await this.executeFullAutomationSmokeInputsInitCommand(
        command,
        args,
        projectRoot,
        timeoutMs
      );
      stdout = this.toCommandOutputText(result.stdout);
      stderr = this.toCommandOutputText(result.stderr);
    } catch (error) {
      const commandError = error as Error & {
        code?: number | string;
        signal?: string;
        stdout?: string | Buffer;
        stderr?: string | Buffer;
      };
      ok = false;
      exitCode = typeof commandError.code === 'number' ? commandError.code : null;
      signal = typeof commandError.signal === 'string' ? commandError.signal : null;
      stdout = this.toCommandOutputText(commandError.stdout);
      stderr =
        this.toCommandOutputText(commandError.stderr) ||
        (commandError.message ? `Command failed: ${commandError.message}` : '');
    }

    const parsedInit = this.parseFullAutomationSmokeInputsInitJsonOutput(stdout);
    if (parsedInit) {
      ok = parsedInit.ok;
    }

    const finishedAtMs = Date.now();
    const stdoutTail = parsedInit?.outputTail ?? this.redactReadinessOutput(this.tailText(stdout));
    const stderrTail = this.redactReadinessOutput(this.tailText(stderr));
    const outputTail = this.tailText(this.redactReadinessOutput(`${stdout}\n${stderr}`.trim()));
    const validForSmoke = parsedInit?.validForSmoke === true;

    const response: FullAutomationSmokeInputsInitResponse = {
      ok,
      status: ok ? (validForSmoke ? 'normal' : 'warning') : 'error',
      exitCode,
      signal,
      command,
      args: ['scripts/full-automation-smoke-inputs-init.mjs', '--json'],
      stdoutTail,
      stderrTail,
      outputTail,
      dryRun: parsedInit?.dryRun ?? false,
      overwrite: parsedInit?.overwrite ?? false,
      defaultTargetDir: parsedInit?.defaultTargetDir ?? null,
      envPrecedence: parsedInit?.envPrecedence ?? null,
      envFiles: parsedInit?.envFiles ?? [],
      validForSmoke,
      results: parsedInit?.results ?? [],
      nextActions: parsedInit?.nextActions ?? [],
      startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      latencyMs: finishedAtMs - startedAtMs,
      message: ok
        ? 'Smoke input templates initialized or already existed; real values are still required'
        : 'Smoke input template initialization failed; review outputTail and nextActions'
    };

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.automation.smoke_inputs.init',
      objectType: 'full_automation_smoke_inputs',
      objectId: response.defaultTargetDir ?? 'default',
      afterData: this.toAuditJson({
        ok: response.ok,
        status: response.status,
        validForSmoke: response.validForSmoke,
        defaultTargetDir: response.defaultTargetDir,
        envPrecedence: response.envPrecedence,
        envFiles: response.envFiles,
        createdCount: response.results.filter((item) =>
          ['created', 'overwritten'].includes(item.status)
        ).length,
        skippedCount: response.results.filter((item) => item.status === 'skipped').length,
        errorCount: response.results.filter((item) => item.status === 'error').length
      }),
      remark: 'Initialized full automation smoke input templates'
    });

    return response;
  }

  async runFullAutomationSmokeInputsPlan(
    operator?: AuthenticatedUser
  ): Promise<FullAutomationSmokeInputsPlanResponse> {
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const projectRoot = this.getProjectRoot();
    const scriptPath = resolve(projectRoot, 'scripts/full-automation-smoke-inputs-plan.mjs');
    const timeoutMs = this.getPositiveIntegerEnv(
      'FULL_AUTOMATION_SMOKE_INPUTS_PLAN_TIMEOUT_MS',
      60 * 1000
    );
    await access(scriptPath, fsConstants.R_OK);

    const command = process.execPath;
    const args = [scriptPath, '--json'];
    let stdout: string;
    let stderr: string;
    let exitCode: number | null = 0;
    let signal: string | null = null;
    let ok = true;

    try {
      const result = await this.executeFullAutomationSmokeInputsPlanCommand(
        command,
        args,
        projectRoot,
        timeoutMs
      );
      stdout = this.toCommandOutputText(result.stdout);
      stderr = this.toCommandOutputText(result.stderr);
    } catch (error) {
      const commandError = error as Error & {
        code?: number | string;
        signal?: string;
        stdout?: string | Buffer;
        stderr?: string | Buffer;
      };
      ok = false;
      exitCode = typeof commandError.code === 'number' ? commandError.code : null;
      signal = typeof commandError.signal === 'string' ? commandError.signal : null;
      stdout = this.toCommandOutputText(commandError.stdout);
      stderr =
        this.toCommandOutputText(commandError.stderr) ||
        (commandError.message ? `Command failed: ${commandError.message}` : '');
    }

    const parsedPlan = this.parseFullAutomationSmokeInputsPlanJsonOutput(stdout);
    if (parsedPlan) {
      ok = parsedPlan.ok;
    }

    const finishedAtMs = Date.now();
    const stdoutTail = parsedPlan?.outputTail ?? this.redactReadinessOutput(this.tailText(stdout));
    const stderrTail = this.redactReadinessOutput(this.tailText(stderr));
    const outputTail = this.tailText(this.redactReadinessOutput(`${stdout}\n${stderr}`.trim()));
    const fillPlan = parsedPlan?.fillPlan ?? [];
    const pendingCount = fillPlan.filter((item) => item.status !== 'filled_candidate').length;

    const response: FullAutomationSmokeInputsPlanResponse = {
      ok,
      status: parsedPlan ? (ok ? 'normal' : 'warning') : 'error',
      exitCode,
      signal,
      command,
      args: ['scripts/full-automation-smoke-inputs-plan.mjs', '--json'],
      stdoutTail,
      stderrTail,
      outputTail,
      defaultTargetDir: parsedPlan?.defaultTargetDir ?? null,
      envPrecedence: parsedPlan?.envPrecedence ?? null,
      envFiles: parsedPlan?.envFiles ?? [],
      fillPlan,
      nextActions: parsedPlan?.nextActions ?? [],
      startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      latencyMs: finishedAtMs - startedAtMs,
      message: ok
        ? 'Smoke input fill plan has no missing or placeholder fields; real smoke evidence is still required'
        : 'Smoke input fill plan has missing, placeholder, or full_auto coverage items to complete'
    };

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.automation.smoke_inputs.plan',
      objectType: 'full_automation_smoke_inputs',
      objectId: response.defaultTargetDir ?? 'default',
      afterData: this.toAuditJson({
        ok: response.ok,
        status: response.status,
        defaultTargetDir: response.defaultTargetDir,
        envPrecedence: response.envPrecedence,
        envFiles: response.envFiles,
        itemCount: response.fillPlan.length,
        pendingCount,
        filledCandidateCount: response.fillPlan.filter((item) => item.status === 'filled_candidate')
          .length
      }),
      remark: 'Generated full automation smoke input fill plan'
    });

    return response;
  }

  async runFullAutomationSmokeInputsCheck(
    operator?: AuthenticatedUser
  ): Promise<FullAutomationSmokeInputsCheckResponse> {
    const startedAtMs = Date.now();
    const startedAt = new Date(startedAtMs).toISOString();
    const projectRoot = this.getProjectRoot();
    const scriptPath = resolve(projectRoot, 'scripts/full-automation-smoke-inputs-check.mjs');
    const timeoutMs = this.getPositiveIntegerEnv(
      'FULL_AUTOMATION_SMOKE_INPUTS_CHECK_TIMEOUT_MS',
      60 * 1000
    );
    await access(scriptPath, fsConstants.R_OK);

    const command = process.execPath;
    const args = [scriptPath, '--json'];
    let stdout: string;
    let stderr: string;
    let exitCode: number | null = 0;
    let signal: string | null = null;
    let ok = true;

    try {
      const result = await this.executeFullAutomationSmokeInputsCheckCommand(
        command,
        args,
        projectRoot,
        timeoutMs
      );
      stdout = this.toCommandOutputText(result.stdout);
      stderr = this.toCommandOutputText(result.stderr);
    } catch (error) {
      const commandError = error as Error & {
        code?: number | string;
        signal?: string;
        stdout?: string | Buffer;
        stderr?: string | Buffer;
      };
      ok = false;
      exitCode = typeof commandError.code === 'number' ? commandError.code : null;
      signal = typeof commandError.signal === 'string' ? commandError.signal : null;
      stdout = this.toCommandOutputText(commandError.stdout);
      stderr =
        this.toCommandOutputText(commandError.stderr) ||
        (commandError.message ? `Command failed: ${commandError.message}` : '');
    }

    const parsedCheck = this.parseFullAutomationSmokeInputsCheckJsonOutput(stdout);
    if (parsedCheck) {
      ok = parsedCheck.ok;
    }

    const finishedAtMs = Date.now();
    const stdoutTail = parsedCheck?.outputTail ?? this.redactReadinessOutput(this.tailText(stdout));
    const stderrTail = this.redactReadinessOutput(this.tailText(stderr));
    const outputTail = this.tailText(this.redactReadinessOutput(`${stdout}\n${stderr}`.trim()));

    const response: FullAutomationSmokeInputsCheckResponse = {
      ok,
      status: ok ? 'normal' : 'error',
      exitCode,
      signal,
      command,
      args: ['scripts/full-automation-smoke-inputs-check.mjs', '--json'],
      stdoutTail,
      stderrTail,
      outputTail,
      defaultTargetDir: parsedCheck?.defaultTargetDir ?? null,
      envPrecedence: parsedCheck?.envPrecedence ?? null,
      envFiles: parsedCheck?.envFiles ?? [],
      checks: parsedCheck?.checks ?? [],
      nextActions: parsedCheck?.nextActions ?? [],
      startedAt,
      finishedAt: new Date(finishedAtMs).toISOString(),
      latencyMs: finishedAtMs - startedAtMs,
      message: ok
        ? 'Smoke input preflight passed; real smoke commands and production evidence are still required'
        : 'Smoke input preflight failed; fill every listed file with real values before running smoke'
    };

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.automation.smoke_inputs.check',
      objectType: 'full_automation_smoke_inputs',
      objectId: response.defaultTargetDir ?? 'default',
      afterData: this.toAuditJson({
        ok: response.ok,
        status: response.status,
        defaultTargetDir: response.defaultTargetDir,
        envPrecedence: response.envPrecedence,
        envFiles: response.envFiles,
        checkCount: response.checks.length,
        errorCount: response.checks.filter((item) => item.status === 'error').length,
        warningCount: response.checks.filter((item) => item.status === 'warning').length,
        normalCount: response.checks.filter((item) => item.status === 'normal').length
      }),
      remark: 'Ran full automation smoke input preflight'
    });

    return response;
  }

  async errorLogs(query: ListErrorLogsQuery) {
    const pagination = getPagination(query);
    const keyword = query.keyword?.trim();
    const level = this.parseErrorLevel(query.level, false);
    const where: Prisma.ErrorLogWhereInput = {
      module: query.module || undefined,
      level: level ?? undefined,
      OR: keyword
        ? [
            { module: { contains: keyword, mode: 'insensitive' } },
            { message: { contains: keyword, mode: 'insensitive' } },
            { stack: { contains: keyword, mode: 'insensitive' } }
          ]
        : undefined
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.errorLog.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { occurredAt: 'desc' }
      }),
      this.prisma.errorLog.count({ where })
    ]);

    return this.toPage(
      items.map((item) => this.toErrorLogResponse(item)),
      total,
      pagination
    );
  }

  async createErrorLog(dto: CreateErrorLogInput, operator?: AuthenticatedUser) {
    const log = await this.prisma.errorLog.create({
      data: {
        level: this.parseErrorLevel(dto.level ?? 'error', true),
        module: this.normalizeRequiredString(dto.module, 'module'),
        message: this.normalizeRequiredString(dto.message, 'message'),
        stack: this.normalizeNullableString(dto.stack),
        context: this.toNullableJson(dto.context)
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.error_log.create',
      objectType: 'error_log',
      objectId: log.id,
      afterData: this.toAuditJson(this.toErrorLogResponse(log)),
      remark: `Created error log ${log.id}`
    });

    return this.toErrorLogResponse(log);
  }

  async healthSnapshots(query: ListHealthSnapshotsQuery) {
    const pagination = getPagination(query);
    const status = this.parseHealthStatus(query.status, false);
    const where: Prisma.SystemHealthSnapshotWhereInput = status
      ? {
          OR: [
            { apiStatus: status },
            { dbStatus: status },
            { redisStatus: status },
            { storageStatus: status },
            { queueStatus: status },
            { workerStatus: status }
          ]
        }
      : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.systemHealthSnapshot.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { checkedAt: 'desc' }
      }),
      this.prisma.systemHealthSnapshot.count({ where })
    ]);

    return this.toPage(
      items.map((item) => this.toHealthSnapshotResponse(item)),
      total,
      pagination
    );
  }

  async captureHealthSnapshot(operator?: AuthenticatedUser) {
    const [api, database, redis, fileStorage, disk, queue, worker] = await Promise.all([
      this.apiStatus(),
      this.databaseStatus(),
      this.redisStatus(),
      this.fileStorageStatus(),
      this.diskSpace(),
      this.getCurrentQueueStatus(),
      this.automationWorkers()
    ]);
    const diskUsage = this.getMetricNumber(disk.metrics?.usagePercent);
    const snapshot = await this.prisma.systemHealthSnapshot.create({
      data: {
        apiStatus: api.status,
        dbStatus: database.status,
        redisStatus: redis.status,
        storageStatus: fileStorage.status,
        queueStatus: queue.status,
        workerStatus: worker.status,
        diskUsage:
          diskUsage === null ? undefined : new PrismaNamespace.Decimal(diskUsage.toFixed(4)),
        metrics: this.toNullableJson({
          api,
          database,
          redis,
          fileStorage,
          disk,
          queue,
          worker
        })
      }
    });
    const queueLog = await this.prisma.queueStatusLog.create({
      data: {
        queueName: queue.queueName,
        waitingCount: queue.waitingCount,
        activeCount: queue.activeCount,
        failedCount: queue.failedCount,
        delayedCount: queue.delayedCount,
        status: queue.status
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.health_snapshot.create',
      objectType: 'system_health_snapshot',
      objectId: snapshot.id,
      afterData: this.toAuditJson(this.toHealthSnapshotResponse(snapshot)),
      remark: `Captured health snapshot ${snapshot.id}`
    });
    await this.notifyOpsIncidents({ database, queue, disk });

    return {
      snapshot: this.toHealthSnapshotResponse(snapshot),
      queueLog: this.toQueueStatusResponse(queueLog)
    };
  }

  async testPlatformConnection(
    platform: string,
    dto: TestPlatformConnectionInput,
    operator?: AuthenticatedUser
  ) {
    const definition = this.getPlatformDefinition(platform);
    const normalizedPlatform = definition.platform;
    const syncType = this.normalizeCode(dto.syncType || 'test', 'syncType');
    const startedAt = new Date();
    const result = await this.getPlatformTestResult(normalizedPlatform, operator);
    const finishedAt = new Date();
    const metadata = result.metadata ?? {};
    const requestCount = result.requestCount ?? (metadata.externalRequestSent === true ? 1 : 0);
    const log = await this.prisma.platformSyncLog.create({
      data: {
        platform: normalizedPlatform,
        syncType,
        status: result.status,
        requestCount,
        errorRate: new PrismaNamespace.Decimal(
          result.status === 'success' || requestCount === 0 ? 0 : 1
        ),
        errorMessage: result.errorMessage,
        startedAt,
        finishedAt,
        metadata: this.toNullableJson({
          ...(this.toObject(dto.metadata) ?? {}),
          ...metadata,
          message: result.message,
          status: result.healthStatus
        })
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.platform.test_connection',
      objectType: 'platform_sync_log',
      objectId: log.id,
      afterData: this.toAuditJson(this.toPlatformSyncResponse(log)),
      remark: `Tested platform connection ${normalizedPlatform}`
    });

    return {
      platform: normalizedPlatform,
      syncType,
      status: result.healthStatus,
      message: result.message,
      log: this.toPlatformSyncResponse(log)
    };
  }

  async callPlatformBusinessApi(
    platform: string,
    dto: PlatformBusinessApiInput = {},
    operator?: AuthenticatedUser
  ): Promise<PlatformBusinessApiResponse> {
    const definition = this.getPlatformDefinition(platform);
    if (definition.authorizationStatus === 'not_required') {
      throw new BadRequestException('platform does not support business API authorization');
    }

    const startedAt = new Date();
    const result = await this.callConfiguredPlatformBusinessApi(definition, dto, operator);
    const finishedAt = new Date();
    const metadata = this.toObject(result.metadata) ?? {};
    const requestCount = result.requestCount ?? (metadata.externalRequestSent === true ? 1 : 0);
    const log = await this.prisma.platformSyncLog.create({
      data: {
        platform: definition.platform,
        syncType: result.syncType,
        status: result.status,
        requestCount,
        errorRate: new PrismaNamespace.Decimal(
          result.status === 'success' || requestCount === 0 ? 0 : 1
        ),
        errorMessage: result.errorMessage,
        startedAt,
        finishedAt,
        metadata: this.toNullableJson({
          ...(this.toObject(dto.metadata) ?? {}),
          ...result.metadata,
          message: result.message,
          status: result.healthStatus
        })
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.platform.business_api.call',
      objectType: 'platform_sync_log',
      objectId: log.id,
      afterData: this.toAuditJson(this.toPlatformSyncResponse(log)),
      remark: `Called platform business API ${definition.platform}`
    });

    return {
      platform: definition.platform,
      operation: result.operation,
      syncType: result.syncType,
      status: result.healthStatus,
      message: result.message,
      httpStatus: result.httpStatus,
      latencyMs: result.latencyMs,
      log: this.toPlatformSyncResponse(log)
    };
  }

  async reauthorizePlatform(
    platform: string,
    dto: ReauthorizePlatformInput,
    operator?: AuthenticatedUser
  ) {
    const definition = this.getPlatformDefinition(platform);
    const startedAt = new Date();
    const finishedAt = new Date();
    const unsupportedMessage =
      definition.authorizationStatus === 'not_required'
        ? `${definition.displayName} 不需要重新授权`
        : `${definition.displayName} 兼容重新授权入口已记录；请使用 OAuth 发起入口生成真实授权跳转，订单/发货/退款 API 仍需专用 Adapter`;
    const log = await this.prisma.platformSyncLog.create({
      data: {
        platform: definition.platform,
        syncType: 'reauthorize',
        status: 'failed',
        requestCount: 0,
        errorRate: new PrismaNamespace.Decimal(0),
        errorMessage: unsupportedMessage,
        startedAt,
        finishedAt,
        metadata: this.toNullableJson({
          ...(this.toObject(dto.metadata) ?? {}),
          reason: this.normalizeNullableString(dto.reason),
          action: 'reauthorize',
          supported: false
        })
      }
    });

    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.platform.reauthorize',
      objectType: 'platform_sync_log',
      objectId: log.id,
      afterData: this.toAuditJson(this.toPlatformSyncResponse(log)),
      remark: `Requested platform reauthorization ${definition.platform}`
    });

    return {
      platform: definition.platform,
      supported: false,
      status: 'manual_required',
      message: unsupportedMessage,
      log: this.toPlatformSyncResponse(log)
    };
  }

  private async getRecentErrors() {
    const items = await this.prisma.errorLog.findMany({
      take: 8,
      orderBy: { occurredAt: 'desc' }
    });
    return items.map((item) => this.toErrorLogResponse(item));
  }

  private async getLatestCronJobs() {
    return this.prisma.cronJobLog.findMany({
      take: 8,
      orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }]
    });
  }

  private async getCurrentQueueStatus() {
    const [waitingCount, activeCount, failedCount, delayedCount] = await this.prisma.$transaction([
      this.prisma.automationTask.count({ where: { status: { in: ['pending', 'queued'] } } }),
      this.prisma.automationTask.count({ where: { status: 'running' } }),
      this.prisma.automationTask.count({ where: { status: 'failed' } }),
      this.prisma.automationTask.count({
        where: { status: { in: ['waiting_manual_verify', 'need_review'] } }
      })
    ]);
    return {
      queueName: 'apple_automation',
      waitingCount,
      activeCount,
      failedCount,
      delayedCount,
      status: this.getQueueStatus(waitingCount, activeCount, failedCount, delayedCount),
      checkedAt: new Date().toISOString()
    };
  }

  private async getPlatformCurrentStatus() {
    const platforms = this.getPlatformDefinitions();
    const aliases = platforms.flatMap((platform) => platform.logAliases);
    const statsWindowStart = this.getPlatformStatsWindowStart();
    const [latestLogs, statsByAlias] = await Promise.all([
      this.prisma.platformSyncLog.findMany({
        where: { platform: { in: aliases } },
        take: 50,
        orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.getPlatformStatsByAlias(aliases, statsWindowStart)
    ]);
    return platforms.map((platform) => {
      const latest = latestLogs.find((log) => platform.logAliases.includes(log.platform));
      const latestExecution = latestLogs.find(
        (log) =>
          platform.logAliases.includes(log.platform) && this.isPlatformExecutionEvidenceLog(log)
      );
      const stats = this.getPlatformStatsForDefinition(statsByAlias, platform);
      if (!latestExecution) {
        return {
          platform: platform.platform,
          status: 'unknown' as OpsHealthStatus,
          syncType: latest?.syncType ?? null,
          lastCheckedAt: null,
          requestCount: stats.requestCount,
          failedRequestCount: stats.failedRequestCount,
          failureLogCount: stats.failureLogCount,
          lastFailureAt: stats.lastFailureAt,
          retryLogCount: stats.retryLogCount,
          lastRetryAt: stats.lastRetryAt,
          errorRate: stats.errorRate,
          errorMessage: latest
            ? '最近只保存了平台配置，尚未执行真实平台 Ping 或业务 API'
            : '尚未执行真实平台 Ping 或业务 API'
        };
      }
      return {
        platform: platform.platform,
        status: latestExecution.status === 'success' ? 'normal' : 'error',
        syncType: latestExecution.syncType,
        lastCheckedAt: latestExecution.finishedAt ?? latestExecution.createdAt,
        requestCount: stats.requestCount,
        failedRequestCount: stats.failedRequestCount,
        failureLogCount: stats.failureLogCount,
        lastFailureAt: stats.lastFailureAt,
        retryLogCount: stats.retryLogCount,
        lastRetryAt: stats.lastRetryAt,
        errorRate: stats.errorRate,
        errorMessage: latestExecution.errorMessage
      };
    });
  }

  private toComponentFromQueue(queue: Awaited<ReturnType<OpsService['getCurrentQueueStatus']>>) {
    return {
      name: '队列',
      status: queue.status,
      latencyMs: null,
      message:
        queue.status === 'normal'
          ? 'Queue workload is normal'
          : `Queue waiting ${queue.waitingCount}, failed ${queue.failedCount}`,
      checkedAt: queue.checkedAt,
      metrics: {
        waitingCount: queue.waitingCount,
        activeCount: queue.activeCount,
        failedCount: queue.failedCount,
        delayedCount: queue.delayedCount
      }
    };
  }

  private isAppleWebCheckWorkerEnabled() {
    return process.env.APPLE_WEB_CHECK_WORKER_ENABLED !== 'false';
  }

  private getFirstReleaseMode(): 'semi_auto' | 'full_auto' {
    return this.normalizeNullableString(process.env.FIRST_RELEASE_MODE) === 'full_auto'
      ? 'full_auto'
      : 'semi_auto';
  }

  private getProjectRoot() {
    let current = process.cwd();
    for (let depth = 0; depth < 6; depth += 1) {
      if (
        existsSync(resolve(current, 'package.json')) &&
        existsSync(resolve(current, 'scripts/full-automation-readiness.mjs'))
      ) {
        return current;
      }
      const parent = resolve(current, '..');
      if (parent === current) break;
      current = parent;
    }
    return process.cwd();
  }

  private toCommandOutputText(value: string | Buffer | undefined) {
    if (!value) return '';
    return Buffer.isBuffer(value) ? value.toString('utf8') : value;
  }

  private executeFullAutomationReadinessCommand(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number
  ) {
    return execFileAsync(command, args, {
      cwd,
      env: process.env,
      timeout: timeoutMs,
      maxBuffer: this.getPositiveIntegerEnv(
        'FULL_AUTOMATION_READINESS_MAX_BUFFER_BYTES',
        4 * 1024 * 1024
      )
    });
  }

  private executeReleaseBlockersCommand(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number
  ) {
    return execFileAsync(command, args, {
      cwd,
      env: process.env,
      timeout: timeoutMs,
      maxBuffer: this.getPositiveIntegerEnv('RELEASE_BLOCKERS_MAX_BUFFER_BYTES', 2 * 1024 * 1024)
    });
  }

  private executeFullAutomationSmokeInputsInitCommand(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number
  ) {
    return execFileAsync(command, args, {
      cwd,
      env: process.env,
      timeout: timeoutMs,
      maxBuffer: this.getPositiveIntegerEnv(
        'FULL_AUTOMATION_SMOKE_INPUTS_INIT_MAX_BUFFER_BYTES',
        2 * 1024 * 1024
      )
    });
  }

  private executeFullAutomationSmokeInputsPlanCommand(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number
  ) {
    return execFileAsync(command, args, {
      cwd,
      env: process.env,
      timeout: timeoutMs,
      maxBuffer: this.getPositiveIntegerEnv(
        'FULL_AUTOMATION_SMOKE_INPUTS_PLAN_MAX_BUFFER_BYTES',
        2 * 1024 * 1024
      )
    });
  }

  private executeFullAutomationSmokeInputsCheckCommand(
    command: string,
    args: string[],
    cwd: string,
    timeoutMs: number
  ) {
    return execFileAsync(command, args, {
      cwd,
      env: process.env,
      timeout: timeoutMs,
      maxBuffer: this.getPositiveIntegerEnv(
        'FULL_AUTOMATION_SMOKE_INPUTS_CHECK_MAX_BUFFER_BYTES',
        2 * 1024 * 1024
      )
    });
  }

  private tailText(value: string, maxLength = 12_000) {
    if (value.length <= maxLength) return value;
    return value.slice(value.length - maxLength);
  }

  private redactReadinessOutput(value: string) {
    return value
      .replace(/((?:[?&]|\b)(?:token|secret|password|key)=)[^&\s'"]+/gi, '$1***')
      .replace(/((?:postgres|postgresql|mysql|redis):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@')
      .replace(/((?:https?|socks5?):\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@');
  }

  private parseFullAutomationReadinessOutput(value: string) {
    const failedSections: Array<{ title: string; nextAction: string }> = [];
    const repairSteps: Array<{ status: string; title: string; action: string }> = [];
    const automationEvidenceChecks: FullAutomationEvidenceCheck[] = [];
    const productionDatabaseChecks: AppleWebRuntimeDiagnosticCheck[] = [];
    const appleWebRuntimeChecks: AppleWebRuntimeDiagnosticCheck[] = [];
    const smokeInputChecks: FullAutomationSmokeInputCheck[] = [];
    const smokeInputFillPlan: FullAutomationSmokeInputFillPlanItem[] = [];
    let section: 'failed' | 'repair' | null = null;

    for (const rawLine of value.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line === 'Failed sections and next actions') {
        section = 'failed';
        continue;
      }
      if (line === 'Operational repair order') {
        section = 'repair';
        continue;
      }
      if (!line || /^-+$/.test(line)) continue;
      if (!line.startsWith('- ')) continue;

      const evidenceMatch = line.match(/^- ([a-z0-9_:-]+): ([a-z_]+) \| (.*)$/);
      if (evidenceMatch) {
        const status = this.parseHealthStatus(evidenceMatch[2], false);
        if (status) {
          automationEvidenceChecks.push({
            key: evidenceMatch[1],
            status,
            message: this.redactReadinessOutput(evidenceMatch[3]),
            nextActions: []
          });
        }
      }

      if (section === 'failed') {
        const match = line.match(/^- ([^:]+):\s*(.+)$/);
        if (match) {
          failedSections.push({
            title: match[1].trim(),
            nextAction: match[2].trim()
          });
        }
        continue;
      }

      if (section === 'repair') {
        const match = line.match(/^- ([A-Z]+) ([^:]+):\s*(.+)$/);
        if (match) {
          repairSteps.push({
            status: match[1].trim(),
            title: match[2].trim(),
            action: match[3].trim()
          });
        }
      }
    }

    return {
      failedSections,
      repairSteps,
      automationEvidenceChecks,
      productionDatabaseChecks,
      appleWebRuntimeChecks,
      envPrecedence: null,
      envFiles: [],
      smokeInputDefaultTargetDir: null,
      smokeInputFillPlan,
      smokeInputChecks,
      nextActions: failedSections.map((item) => item.nextAction)
    };
  }

  private parseFullAutomationReadinessJsonOutput(value: string) {
    const text = value.trim();
    if (!text.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return {
        ok: parsed.ok === true,
        outputTail:
          typeof parsed.outputTail === 'string'
            ? this.redactReadinessOutput(this.tailText(parsed.outputTail))
            : '',
        failedSections: this.normalizeReadinessFailedSections(parsed.failedSections),
        nextActions: this.normalizeReadinessStringArray(parsed.nextActions),
        repairSteps: this.normalizeReadinessRepairSteps(parsed.repairSteps),
        automationEvidenceChecks: this.normalizeAutomationEvidenceChecks(
          parsed.automationEvidenceChecks
        ),
        productionDatabaseChecks: this.normalizeAppleWebRuntimeChecks(
          parsed.productionDatabaseChecks
        ),
        appleWebRuntimeChecks: this.normalizeAppleWebRuntimeChecks(parsed.appleWebRuntimeChecks),
        envPrecedence: this.normalizeReadinessNullableString(parsed.envPrecedence),
        envFiles: this.normalizeFullAutomationEnvFileReports(parsed.envFiles),
        smokeInputDefaultTargetDir: this.normalizeReadinessNullableString(
          parsed.smokeInputDefaultTargetDir
        ),
        smokeInputFillPlan: this.normalizeSmokeInputFillPlan(parsed.smokeInputFillPlan),
        smokeInputChecks: this.normalizeSmokeInputChecks(parsed.smokeInputChecks)
      };
    } catch {
      return null;
    }
  }

  private parseReleaseBlockersJsonOutput(value: string) {
    const text = value.trim();
    if (!text.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const blockers = this.normalizeReleaseBlockerReportItems(parsed.blockers);
      const deferredItems = this.normalizeReleaseBlockerReportItems(parsed.deferredItems);
      const evidenceWarnings = this.normalizeReleaseBlockerReportItems(parsed.evidenceWarnings);
      const status = typeof parsed.status === 'string' ? parsed.status : '';
      const reportStatus: ReleaseBlockersRunResponse['reportStatus'] =
        status === 'ready' || status === 'blocked' ? status : 'unknown';
      const releaseMode: ReleaseBlockersRunResponse['releaseMode'] =
        parsed.releaseMode === 'full_auto' ? 'full_auto' : 'semi_auto';

      return {
        ok: parsed.ok === true,
        reportStatus,
        generatedAt: this.normalizeReadinessNullableString(parsed.generatedAt),
        releaseMode,
        telegramDeferred: parsed.telegramDeferred === true,
        envPrecedence: this.normalizeReadinessNullableString(parsed.envPrecedence),
        envFiles: this.normalizeFullAutomationEnvFileReports(parsed.envFiles),
        counts: this.normalizeReleaseBlockerCounts(parsed.counts, {
          blockers: blockers.length,
          deferred: deferredItems.length,
          evidenceWarnings: evidenceWarnings.length
        }),
        blockers,
        deferredItems,
        evidenceWarnings,
        nextActions: this.normalizeReadinessStringArray(parsed.nextActions),
        repairSteps: this.normalizeReadinessRepairSteps(parsed.repairSteps),
        checks: this.normalizeReleaseBlockerChecks(parsed.checks),
        finalGate: this.normalizeReadinessNullableString(parsed.finalGate),
        message:
          typeof parsed.message === 'string' && parsed.message.trim()
            ? this.redactReadinessOutput(parsed.message.trim())
            : parsed.ok === true
              ? 'No blocking item detected by this report; run npm run release:ready as the final strict gate.'
              : 'Release blockers reported; do not treat release as ready.'
      };
    } catch {
      return null;
    }
  }

  private parseFullAutomationSmokeInputsInitJsonOutput(value: string) {
    const text = value.trim();
    if (!text.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return {
        ok: parsed.ok === true,
        outputTail: this.redactReadinessOutput(this.tailText(text)),
        dryRun: parsed.dryRun === true,
        overwrite: parsed.overwrite === true,
        defaultTargetDir: this.normalizeReadinessNullableString(parsed.defaultTargetDir),
        envPrecedence: this.normalizeReadinessNullableString(parsed.envPrecedence),
        envFiles: this.normalizeFullAutomationEnvFileReports(parsed.envFiles),
        validForSmoke: parsed.validForSmoke === true,
        results: this.normalizeSmokeInputsInitResults(parsed.results),
        nextActions: this.normalizeReadinessStringArray(parsed.nextActions)
      };
    } catch {
      return null;
    }
  }

  private parseFullAutomationSmokeInputsPlanJsonOutput(value: string) {
    const text = value.trim();
    if (!text.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return {
        ok: parsed.ok === true,
        outputTail: this.redactReadinessOutput(this.tailText(text)),
        defaultTargetDir: this.normalizeReadinessNullableString(parsed.defaultTargetDir),
        envPrecedence: this.normalizeReadinessNullableString(parsed.envPrecedence),
        envFiles: this.normalizeFullAutomationEnvFileReports(parsed.envFiles),
        fillPlan: this.normalizeSmokeInputFillPlan(parsed.results),
        nextActions: this.normalizeReadinessStringArray(parsed.nextActions)
      };
    } catch {
      return null;
    }
  }

  private parseFullAutomationSmokeInputsCheckJsonOutput(value: string) {
    const text = value.trim();
    if (!text.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      return {
        ok: parsed.ok === true,
        outputTail: this.redactReadinessOutput(this.tailText(text)),
        defaultTargetDir: this.normalizeReadinessNullableString(parsed.defaultTargetDir),
        envPrecedence: this.normalizeReadinessNullableString(parsed.envPrecedence),
        envFiles: this.normalizeFullAutomationEnvFileReports(parsed.envFiles),
        checks: this.normalizeSmokeInputCheckResults(parsed.results),
        nextActions: this.normalizeReadinessStringArray(parsed.nextActions)
      };
    } catch {
      return null;
    }
  }

  private normalizeReleaseBlockerReportItems(value: unknown): ReleaseBlockerReportItem[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): ReleaseBlockerReportItem | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { title?: unknown }).title !== 'string' ||
          typeof (item as { status?: unknown }).status !== 'string' ||
          typeof (item as { action?: unknown }).action !== 'string' ||
          typeof (item as { verify?: unknown }).verify !== 'string'
        ) {
          return null;
        }
        const rawOwner = (item as { owner?: unknown }).owner;
        const rawEvidence = (item as { evidence?: unknown }).evidence;
        return {
          title: this.redactReadinessOutput((item as { title: string }).title.trim()),
          owner:
            typeof rawOwner === 'string' && rawOwner.trim()
              ? this.redactReadinessOutput(rawOwner.trim())
              : null,
          status: this.redactReadinessOutput((item as { status: string }).status.trim()),
          action: this.redactReadinessOutput((item as { action: string }).action.trim()),
          verify: this.redactReadinessOutput((item as { verify: string }).verify.trim()),
          evidence:
            typeof rawEvidence === 'string' && rawEvidence.trim()
              ? this.redactReadinessOutput(rawEvidence.trim())
              : null
        };
      })
      .filter((item): item is ReleaseBlockerReportItem => Boolean(item));
  }

  private normalizeReleaseBlockerCounts(
    value: unknown,
    fallback: ReleaseBlockersRunResponse['counts']
  ) {
    if (!value || typeof value !== 'object') return fallback;
    const record = value as Record<string, unknown>;
    return {
      blockers: this.normalizeNonNegativeInteger(record.blockers),
      deferred: this.normalizeNonNegativeInteger(record.deferred),
      evidenceWarnings: this.normalizeNonNegativeInteger(record.evidenceWarnings)
    };
  }

  private normalizeReleaseBlockerChecks(value: unknown) {
    const redacted = this.redactReadinessValue(value);
    return redacted && typeof redacted === 'object' && !Array.isArray(redacted)
      ? (redacted as Record<string, unknown>)
      : {};
  }

  private redactReadinessValue(value: unknown): unknown {
    if (typeof value === 'string') return this.redactReadinessOutput(value);
    if (Array.isArray(value)) return value.map((item) => this.redactReadinessValue(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, this.redactReadinessValue(item)])
      );
    }
    return value;
  }

  private normalizeReadinessFailedSections(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is { title: string; nextAction: string } =>
        Boolean(
          item &&
          typeof item === 'object' &&
          typeof (item as { title?: unknown }).title === 'string' &&
          typeof (item as { nextAction?: unknown }).nextAction === 'string'
        )
      )
      .map((item) => ({
        title: item.title,
        nextAction: item.nextAction
      }));
  }

  private normalizeReadinessRepairSteps(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is { status: string; title: string; action: string } =>
        Boolean(
          item &&
          typeof item === 'object' &&
          typeof (item as { status?: unknown }).status === 'string' &&
          typeof (item as { title?: unknown }).title === 'string' &&
          typeof (item as { action?: unknown }).action === 'string'
        )
      )
      .map((item) => ({
        status: this.redactReadinessOutput(item.status.trim()),
        title: this.redactReadinessOutput(item.title.trim()),
        action: this.redactReadinessOutput(item.action.trim())
      }));
  }

  private normalizeAutomationEvidenceChecks(value: unknown): FullAutomationEvidenceCheck[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): FullAutomationEvidenceCheck | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { key?: unknown }).key !== 'string' ||
          typeof (item as { message?: unknown }).message !== 'string'
        ) {
          return null;
        }
        const status = this.parseHealthStatus((item as { status?: unknown }).status, false);
        if (!status) return null;
        return {
          key: (item as { key: string }).key.trim(),
          status,
          message: this.redactReadinessOutput((item as { message: string }).message),
          nextActions: this.normalizeReadinessStringArray(
            (item as { nextActions?: unknown }).nextActions
          )
        };
      })
      .filter((item): item is FullAutomationEvidenceCheck => Boolean(item));
  }

  private normalizeReadinessStringArray(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
      .map((item) => this.redactReadinessOutput(item.trim()));
  }

  private normalizeReadinessNullableString(value: unknown) {
    return typeof value === 'string' && value.trim()
      ? this.redactReadinessOutput(value.trim())
      : null;
  }

  private normalizeFullAutomationEnvFileReports(value: unknown): FullAutomationEnvFileReport[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): FullAutomationEnvFileReport | null => {
        if (!item || typeof item !== 'object') return null;
        const record = item as Record<string, unknown>;
        if (typeof record.path !== 'string' || !record.path.trim()) return null;
        return {
          path: this.redactReadinessOutput(record.path.trim()),
          exists: record.exists === true,
          keyCount: this.normalizeNonNegativeInteger(record.keyCount),
          appliedCount: this.normalizeNonNegativeInteger(record.appliedCount),
          preservedInheritedCount: this.normalizeNonNegativeInteger(record.preservedInheritedCount)
        };
      })
      .filter((item): item is FullAutomationEnvFileReport => Boolean(item));
  }

  private normalizeNonNegativeInteger(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? Math.trunc(value)
      : 0;
  }

  private normalizeAppleWebRuntimeChecks(value: unknown): AppleWebRuntimeDiagnosticCheck[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): AppleWebRuntimeDiagnosticCheck | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { key?: unknown }).key !== 'string' ||
          typeof (item as { label?: unknown }).label !== 'string' ||
          typeof (item as { message?: unknown }).message !== 'string'
        ) {
          return null;
        }
        const status = this.parseHealthStatus((item as { status?: unknown }).status, false);
        if (!status) return null;
        return {
          key: (item as { key: string }).key.trim(),
          label: (item as { label: string }).label.trim(),
          status,
          message: this.redactReadinessOutput((item as { message: string }).message),
          nextActions: this.normalizeReadinessStringArray(
            (item as { nextActions?: unknown }).nextActions
          )
        };
      })
      .filter((item): item is AppleWebRuntimeDiagnosticCheck => Boolean(item));
  }

  private normalizeSmokeInputFillPlan(value: unknown): FullAutomationSmokeInputFillPlanItem[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): FullAutomationSmokeInputFillPlanItem | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { key?: unknown }).key !== 'string' ||
          typeof (item as { label?: unknown }).label !== 'string' ||
          typeof (item as { status?: unknown }).status !== 'string'
        ) {
          return null;
        }
        const rawPath = (item as { path?: unknown }).path;
        const rawPathArg = (item as { pathArg?: unknown }).pathArg;
        const rawEnvKey = (item as { envKey?: unknown }).envKey;
        const rawSmokeCommand = (item as { smokeCommand?: unknown }).smokeCommand;
        const rawGuidance = (item as { guidance?: unknown }).guidance;
        return {
          key: (item as { key: string }).key.trim(),
          label: (item as { label: string }).label.trim(),
          status: (item as { status: string }).status.trim(),
          path: typeof rawPath === 'string' ? this.redactReadinessOutput(rawPath.trim()) : null,
          pathArg: typeof rawPathArg === 'string' ? rawPathArg.trim() : null,
          envKey: typeof rawEnvKey === 'string' ? rawEnvKey.trim() : null,
          smokeCommand:
            typeof rawSmokeCommand === 'string'
              ? this.redactReadinessOutput(rawSmokeCommand.trim())
              : null,
          placeholderPaths: this.normalizeReadinessStringArray(
            (item as { placeholderPaths?: unknown }).placeholderPaths
          ),
          missingRequiredPaths: this.normalizeReadinessStringArray(
            (item as { missingRequiredPaths?: unknown }).missingRequiredPaths
          ),
          fullAutoWarnings: this.normalizeReadinessStringArray(
            (item as { fullAutoWarnings?: unknown }).fullAutoWarnings
          ),
          guidance: typeof rawGuidance === 'string' ? this.redactReadinessOutput(rawGuidance) : ''
        };
      })
      .filter((item): item is FullAutomationSmokeInputFillPlanItem => Boolean(item));
  }

  private normalizeSmokeInputChecks(value: unknown): FullAutomationSmokeInputCheck[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): FullAutomationSmokeInputCheck | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { key?: unknown }).key !== 'string' ||
          typeof (item as { label?: unknown }).label !== 'string' ||
          typeof (item as { message?: unknown }).message !== 'string'
        ) {
          return null;
        }
        const status = this.parseHealthStatus((item as { status?: unknown }).status, false);
        if (!status) return null;
        const rawPath = (item as { path?: unknown }).path;
        return {
          key: (item as { key: string }).key.trim(),
          label: (item as { label: string }).label.trim(),
          status,
          path: typeof rawPath === 'string' ? this.redactReadinessOutput(rawPath.trim()) : null,
          message: this.redactReadinessOutput((item as { message: string }).message),
          nextActions: this.normalizeReadinessStringArray(
            (item as { nextActions?: unknown }).nextActions
          )
        };
      })
      .filter((item): item is FullAutomationSmokeInputCheck => Boolean(item));
  }

  private normalizeSmokeInputCheckResults(value: unknown): FullAutomationSmokeInputCheck[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): FullAutomationSmokeInputCheck | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { key?: unknown }).key !== 'string' ||
          typeof (item as { label?: unknown }).label !== 'string'
        ) {
          return null;
        }
        const status = this.parseHealthStatus((item as { status?: unknown }).status, false);
        if (!status) return null;
        const rawPath = (item as { path?: unknown }).path;
        const nextActions = [
          ...this.normalizeReadinessStringArray((item as { issues?: unknown }).issues),
          ...this.normalizeReadinessStringArray((item as { warnings?: unknown }).warnings)
        ];
        const rawMessage = (item as { message?: unknown }).message;
        const fallbackMessage =
          nextActions[0] ??
          (status === 'normal'
            ? 'Smoke input is present and passes local preflight checks.'
            : 'Smoke input needs attention before real smoke execution.');
        return {
          key: (item as { key: string }).key.trim(),
          label: (item as { label: string }).label.trim(),
          status,
          path: typeof rawPath === 'string' ? this.redactReadinessOutput(rawPath.trim()) : null,
          message:
            typeof rawMessage === 'string' && rawMessage.trim()
              ? this.redactReadinessOutput(rawMessage.trim())
              : fallbackMessage,
          nextActions
        };
      })
      .filter((item): item is FullAutomationSmokeInputCheck => Boolean(item));
  }

  private normalizeSmokeInputsInitResults(value: unknown): FullAutomationSmokeInputsInitResult[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item): FullAutomationSmokeInputsInitResult | null => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as { key?: unknown }).key !== 'string' ||
          typeof (item as { label?: unknown }).label !== 'string' ||
          typeof (item as { status?: unknown }).status !== 'string' ||
          typeof (item as { message?: unknown }).message !== 'string'
        ) {
          return null;
        }
        return {
          key: (item as { key: string }).key.trim(),
          label: (item as { label: string }).label.trim(),
          pathArg: this.normalizeReadinessNullableString((item as { pathArg?: unknown }).pathArg),
          envKey: this.normalizeReadinessNullableString((item as { envKey?: unknown }).envKey),
          sourcePath: this.normalizeReadinessNullableString(
            (item as { sourcePath?: unknown }).sourcePath
          ),
          targetPath: this.normalizeReadinessNullableString(
            (item as { targetPath?: unknown }).targetPath
          ),
          status: (item as { status: string }).status.trim(),
          message: this.redactReadinessOutput((item as { message: string }).message),
          warnings: this.normalizeReadinessStringArray((item as { warnings?: unknown }).warnings)
        };
      })
      .filter((item): item is FullAutomationSmokeInputsInitResult => Boolean(item));
  }

  private async inspectPlaywrightRuntime() {
    try {
      const { chromium } = await import('playwright');
      const executablePath = chromium.executablePath();
      return {
        packageAvailable: true,
        chromiumExecutablePath: executablePath,
        chromiumExecutableExists: await this.pathExists(executablePath)
      };
    } catch {
      return {
        packageAvailable: false,
        chromiumExecutablePath: null,
        chromiumExecutableExists: false
      };
    }
  }

  private async inspectAppleWebSingBoxSidecar(
    apiUrl: string | null,
    apiSecret: string | null,
    selector: string
  ): Promise<{ reachable: boolean; httpStatus: number | null; message: string | null }> {
    if (!apiUrl) return { reachable: false, httpStatus: null, message: null };

    let probeUrl: URL;
    try {
      probeUrl = new URL(`/proxies/${encodeURIComponent(selector)}`, apiUrl);
    } catch {
      return {
        reachable: false,
        httpStatus: null,
        message: 'APPLE_WEB_CHECK_SING_BOX_API_URL 不是有效 URL；不能当成 full_auto 可控出口'
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(probeUrl, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          ...(apiSecret ? { authorization: `Bearer ${apiSecret}` } : {})
        },
        signal: controller.signal
      });
      if (response.ok) {
        return {
          reachable: true,
          httpStatus: response.status,
          message: `已连通 sing-box 控制端并读取 selector=${selector}`
        };
      }
      return {
        reachable: false,
        httpStatus: response.status,
        message:
          response.status === 401 || response.status === 403
            ? 'sing-box 控制端鉴权失败；请确认 APPLE_WEB_CHECK_SING_BOX_API_SECRET'
            : `sing-box 控制端返回 HTTP ${response.status}；请确认 selector=${selector} 存在`
      };
    } catch (error) {
      return {
        reachable: false,
        httpStatus: null,
        message:
          error instanceof Error && error.name === 'AbortError'
            ? 'sing-box 控制端探测超时；请确认 sidecar 已启动且网络可达'
            : 'sing-box 控制端不可访问；请确认 sidecar 已启动且 API URL 可达'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async pathExists(pathname: string) {
    try {
      await access(pathname, fsConstants.F_OK);
      return true;
    } catch {
      return false;
    }
  }

  private async pathWritable(pathname: string) {
    try {
      await access(pathname, fsConstants.W_OK);
      return true;
    } catch {
      return false;
    }
  }

  private getAppleWebFallbackGatewayRegions() {
    return Array.from(
      new Set(
        (process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS ?? '')
          .split(',')
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();
  }

  private getAppleWebCheckTimeoutMs() {
    const value = Number(process.env.APPLE_WEB_CHECK_TIMEOUT_MS);
    if (!Number.isFinite(value) || value < 10_000) return 45_000;
    return Math.floor(value);
  }

  private getPositiveIntegerEnv(key: string, fallback: number) {
    const value = Number(process.env[key]);
    return Number.isInteger(value) && value > 0 ? value : fallback;
  }

  private getWorstOpsStatus(statuses: OpsHealthStatus[]): OpsHealthStatus {
    if (statuses.includes('critical')) return 'critical';
    if (statuses.includes('error')) return 'error';
    if (statuses.includes('warning')) return 'warning';
    if (statuses.includes('unknown')) return 'unknown';
    return 'normal';
  }

  private buildAppleWebRuntimeDiagnosticMessage(
    status: OpsHealthStatus,
    workerConsumerConfigured: boolean,
    dedicatedWorkerEnabled: boolean,
    currentProcessConsumesTasks: boolean,
    workerConsumerConflict: boolean
  ) {
    if (workerConsumerConflict) {
      return 'Apple 官网 Worker 消费声明配置异常；系统不会伪造官网检测成功';
    }
    if (!workerConsumerConfigured) {
      return 'Apple 官网 Worker 未声明消费者；系统不会伪造官网检测成功';
    }
    const modeMessage =
      dedicatedWorkerEnabled && !currentProcessConsumesTasks
        ? 'Apple 官网由专用 Worker 消费，当前 API 进程只展示诊断和证据'
        : 'Apple 官网 Worker 前置运行条件';
    if (status === 'normal') return `${modeMessage}已基本具备`;
    if (status === 'error') return `${modeMessage}缺失，官网检测会失败或转人工`;
    return `${modeMessage}仍有运行条件需要核对`;
  }

  private buildAppleActionRuntimeDiagnosticMessage(
    status: OpsHealthStatus,
    workerConfigured: boolean,
    productionVerified: boolean,
    disabledByEnv = false
  ) {
    if (disabledByEnv)
      return 'Apple 动作 Worker 已被 APPLE_ACTION_WORKER_DISABLED 显式关闭；高风险动作会转人工';
    if (!workerConfigured) return 'Apple 动作 Worker 未配置；高风险动作会转人工，不会伪造成功';
    if (status === 'error') return 'Apple 动作 Worker 配置存在错误，高风险动作会失败或转人工';
    if (productionVerified) return 'Apple 动作 Worker 已发现真实成功任务证据';
    return 'Apple 动作 Worker 已配置，但仍缺少真实 Apple 页面动作成功证据';
  }

  private buildAppleBalanceRuntimeDiagnosticMessage(
    status: OpsHealthStatus,
    workerConfigured: boolean,
    productionVerified: boolean,
    disabledByEnv = false
  ) {
    if (disabledByEnv)
      return 'Apple 余额 Worker 已被 APPLE_BALANCE_WORKER_DISABLED 显式关闭；余额查询会转人工';
    if (!workerConfigured)
      return 'Apple 余额 Worker 未配置；余额查询只会使用系统快照，不会伪造实时余额';
    if (status === 'error') return 'Apple 余额 Worker 配置存在错误，实时余额查询会失败或转人工';
    if (productionVerified) return 'Apple 余额 Worker 已发现真实成功余额任务证据';
    return 'Apple 余额 Worker 已配置，但仍缺少真实 Apple 官网余额成功证据';
  }

  private async getAppleActionProductionVerificationByTaskType(
    expectedWorkerConfigFingerprint: string | null
  ): Promise<AppleActionTaskProductionVerificationStatus[]> {
    const emptyByTaskType = () =>
      APPLE_ACTION_WORKER_TASK_TYPES.map((taskType) => ({
        taskType,
        verified: false,
        taskId: null,
        finishedAt: null,
        evidenceSummary: null,
        workerConfigFingerprint: null,
        evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
      }));

    if (!expectedWorkerConfigFingerprint) {
      return emptyByTaskType();
    }

    const recentTasks = await this.prisma.automationTask.findMany({
      where: {
        taskType: { in: APPLE_ACTION_WORKER_TASK_TYPES },
        status: 'success'
      },
      select: {
        id: true,
        taskType: true,
        resultPayload: true,
        finishedAt: true,
        updatedAt: true
      },
      orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }],
      take: 100
    });

    const evidenceByTaskType = new Map<
      AutomationTaskType,
      AppleActionTaskProductionVerificationStatus
    >(
      APPLE_ACTION_WORKER_TASK_TYPES.map((taskType) => [
        taskType,
        {
          taskType,
          verified: false,
          taskId: null,
          finishedAt: null,
          evidenceSummary: null,
          workerConfigFingerprint: null,
          evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
        }
      ])
    );

    for (const task of recentTasks) {
      if (!APPLE_ACTION_WORKER_TASK_TYPES.includes(task.taskType)) continue;
      if (evidenceByTaskType.get(task.taskType)?.verified) continue;
      const verification = this.getAppleActionWorkerVerificationPayload(
        task.resultPayload,
        task.taskType,
        expectedWorkerConfigFingerprint
      );
      if (!verification) continue;

      evidenceByTaskType.set(task.taskType, {
        taskType: task.taskType,
        verified: true,
        taskId: task.id,
        finishedAt: task.finishedAt?.toISOString() ?? task.updatedAt.toISOString(),
        evidenceSummary: verification.evidenceSummary,
        workerConfigFingerprint: verification.workerConfigFingerprint,
        evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
      });
    }

    return APPLE_ACTION_WORKER_TASK_TYPES.map((taskType) =>
      evidenceByTaskType.get(taskType)
    ).filter((item): item is AppleActionTaskProductionVerificationStatus => Boolean(item));
  }

  private getAppleActionProductionVerificationStatus(
    evidenceByTaskType: AppleActionTaskProductionVerificationStatus[]
  ): AppleActionProductionVerificationStatus {
    const verifiedItems = evidenceByTaskType.filter((item) => item.verified);
    const latest = verifiedItems
      .slice()
      .sort(
        (a, b) => new Date(b.finishedAt ?? 0).getTime() - new Date(a.finishedAt ?? 0).getTime()
      )[0];
    const missingTaskTypes = evidenceByTaskType
      .filter((item) => !item.verified)
      .map((item) => item.taskType);

    if (latest) {
      return {
        verified: missingTaskTypes.length === 0,
        taskId: latest.taskId,
        taskType: latest.taskType,
        finishedAt: latest.finishedAt,
        evidenceSummary: latest.evidenceSummary,
        workerConfigFingerprint: latest.workerConfigFingerprint,
        evidenceRequiredFingerprint: latest.evidenceRequiredFingerprint,
        verifiedTaskCount: verifiedItems.length,
        requiredTaskCount: evidenceByTaskType.length,
        missingTaskTypes
      };
    }

    return {
      verified: false,
      taskId: null,
      taskType: null,
      finishedAt: null,
      evidenceSummary: null,
      workerConfigFingerprint: null,
      evidenceRequiredFingerprint: evidenceByTaskType[0]?.evidenceRequiredFingerprint ?? null,
      verifiedTaskCount: 0,
      requiredTaskCount: evidenceByTaskType.length,
      missingTaskTypes
    };
  }

  private async getAppleBalanceProductionVerificationStatus(
    expectedWorkerConfigFingerprint: string | null
  ): Promise<AppleBalanceProductionVerificationStatus> {
    if (!expectedWorkerConfigFingerprint) {
      return {
        verified: false,
        taskId: null,
        finishedAt: null,
        balance: null,
        currency: null,
        evidenceSummary: null,
        workerConfigFingerprint: null,
        evidenceRequiredFingerprint: null
      };
    }

    const recentTasks = await this.prisma.automationTask.findMany({
      where: {
        taskType: 'check_balance',
        status: 'success'
      },
      select: {
        id: true,
        resultPayload: true,
        finishedAt: true,
        updatedAt: true
      },
      orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }],
      take: 20
    });

    for (const task of recentTasks) {
      const verification = this.getAppleBalanceWorkerVerificationPayload(
        task.resultPayload,
        expectedWorkerConfigFingerprint
      );
      if (!verification) continue;

      return {
        verified: true,
        taskId: task.id,
        finishedAt: task.finishedAt?.toISOString() ?? task.updatedAt.toISOString(),
        balance: verification.balance,
        currency: verification.currency,
        evidenceSummary: verification.evidenceSummary,
        workerConfigFingerprint: verification.workerConfigFingerprint,
        evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
      };
    }

    return {
      verified: false,
      taskId: null,
      finishedAt: null,
      balance: null,
      currency: null,
      evidenceSummary: null,
      workerConfigFingerprint: null,
      evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
    };
  }

  private getAppleActionWorkerVerificationPayload(
    payload: Prisma.JsonValue | null | undefined,
    taskType: AutomationTaskType,
    expectedWorkerConfigFingerprint: string | null
  ) {
    if (!APPLE_ACTION_WORKER_TASK_TYPES.includes(taskType)) return null;
    const data = this.toObject(payload);
    if (!data || data.source !== 'apple_action_worker') return null;
    if (this.getNullableString(data.workerStatus) !== 'success') return null;
    const workerPayload = this.toObject(data.workerPayload);
    const workerConfigFingerprint = this.getNullableString(
      data.workerConfigFingerprint ?? workerPayload?.workerConfigFingerprint
    );
    if (
      expectedWorkerConfigFingerprint &&
      workerConfigFingerprint !== expectedWorkerConfigFingerprint
    ) {
      return null;
    }

    const evidence =
      this.toObject(data.applePageEvidence) ?? this.toObject(workerPayload?.applePageEvidence);
    if (!evidence) return null;
    const actionType = this.getNullableString(
      evidence.actionType ?? evidence.taskType ?? evidence.action
    );
    if (actionType !== taskType) return null;
    const pageUrl = this.getNullableString(evidence.pageUrl ?? evidence.url);
    if (!pageUrl || !this.isAppleOfficialEvidenceUrl(pageUrl)) return null;
    const completedAt = this.getNullableString(
      evidence.completedAt ?? evidence.checkedAt ?? evidence.finishedAt
    );
    if (!completedAt || Number.isNaN(new Date(completedAt).getTime())) return null;
    const evidenceSummary =
      this.getNullableString(evidence.evidenceSummary ?? evidence.summary) ??
      this.getNullableString(evidence.pageTitle);
    if (!evidenceSummary) return null;

    return {
      evidenceSummary,
      workerConfigFingerprint: workerConfigFingerprint ?? null
    };
  }

  private isAppleOfficialEvidenceUrl(value: string) {
    try {
      const url = new URL(value);
      const hostname = url.hostname.toLowerCase();
      return (
        url.protocol === 'https:' && (hostname === 'apple.com' || hostname.endsWith('.apple.com'))
      );
    } catch {
      return false;
    }
  }

  private getAppleBalanceWorkerVerificationPayload(
    payload: Prisma.JsonValue | null | undefined,
    expectedWorkerConfigFingerprint: string | null
  ) {
    const data = this.toObject(payload);
    if (!data || data.source !== 'apple_balance_worker') return null;
    if (this.getNullableString(data.workerStatus) !== 'success') return null;
    const workerPayload = this.toObject(data.workerPayload);
    const workerConfigFingerprint = this.getNullableString(
      data.workerConfigFingerprint ?? workerPayload?.workerConfigFingerprint
    );
    if (
      expectedWorkerConfigFingerprint &&
      workerConfigFingerprint !== expectedWorkerConfigFingerprint
    ) {
      return null;
    }

    const balance = this.getNullableString(data.balance ?? data.realTimeBalance);
    if (!balance || !this.isNonNegativeDecimalString(balance)) return null;
    const currency = this.getNullableString(data.currency) ?? null;
    const evidence =
      this.toObject(data.applePageEvidence) ?? this.toObject(workerPayload?.applePageEvidence);
    if (!evidence) return null;
    const pageUrl = this.getNullableString(evidence.pageUrl ?? evidence.url);
    if (!pageUrl || !this.isAppleOfficialEvidenceUrl(pageUrl)) return null;
    const checkedAt = this.getNullableString(
      evidence.checkedAt ?? evidence.completedAt ?? evidence.finishedAt
    );
    if (!checkedAt || Number.isNaN(new Date(checkedAt).getTime())) return null;
    const evidenceSummary =
      this.getNullableString(
        evidence.pageSummary ?? evidence.evidenceSummary ?? evidence.summary
      ) ?? this.getNullableString(evidence.pageTitle);
    if (!evidenceSummary) return null;

    return {
      balance,
      currency,
      evidenceSummary,
      workerConfigFingerprint: workerConfigFingerprint ?? null
    };
  }

  private isNonNegativeDecimalString(value: string) {
    return /^\d+(\.\d+)?$/.test(value.trim());
  }

  private getAppleWebProductionVerificationRequiredAfter(
    gatewayStatus: AppleWebGatewayStatusResponse
  ) {
    if (!gatewayStatus.configured) return null;
    const timestamps = [gatewayStatus.updatedAt, gatewayStatus.lastSyncedAt]
      .map((value) => (value ? new Date(value) : null))
      .filter((value): value is Date => Boolean(value && !Number.isNaN(value.getTime())));
    if (!timestamps.length) return null;
    return new Date(Math.max(...timestamps.map((value) => value.getTime())));
  }

  private async getAppleWebProductionVerificationStatus(
    expectedWorkerConfigFingerprint: string | null,
    evidenceRequiredAfter: Date | null = null
  ): Promise<AppleWebProductionVerificationStatus> {
    if (!expectedWorkerConfigFingerprint) {
      return {
        verified: false,
        taskId: null,
        resultStatus: null,
        checkedAt: null,
        finishedAt: null,
        evidenceSummary: null,
        evidenceRequiredAfter: evidenceRequiredAfter?.toISOString() ?? null,
        workerConfigFingerprint: null,
        evidenceRequiredFingerprint: null
      };
    }

    const recentTasks = await this.prisma.automationTask.findMany({
      where: {
        taskType: 'check_status',
        status: 'success',
        ...(evidenceRequiredAfter
          ? {
              OR: [
                { finishedAt: { gte: evidenceRequiredAfter } },
                { finishedAt: null, updatedAt: { gte: evidenceRequiredAfter } }
              ]
            }
          : {})
      },
      select: {
        id: true,
        resultPayload: true,
        finishedAt: true,
        updatedAt: true
      },
      orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }],
      take: 20
    });

    for (const task of recentTasks) {
      const verification = this.getAppleWebWorkerVerificationPayload(
        task.resultPayload,
        expectedWorkerConfigFingerprint
      );
      if (!verification) continue;

      return {
        verified: true,
        taskId: task.id,
        resultStatus: verification.resultStatus,
        checkedAt: verification.checkedAt,
        finishedAt: task.finishedAt?.toISOString() ?? task.updatedAt.toISOString(),
        evidenceSummary: verification.evidenceSummary,
        evidenceRequiredAfter: evidenceRequiredAfter?.toISOString() ?? null,
        workerConfigFingerprint: verification.workerConfigFingerprint,
        evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
      };
    }

    return {
      verified: false,
      taskId: null,
      resultStatus: null,
      checkedAt: null,
      finishedAt: null,
      evidenceSummary: null,
      evidenceRequiredAfter: evidenceRequiredAfter?.toISOString() ?? null,
      workerConfigFingerprint: null,
      evidenceRequiredFingerprint: expectedWorkerConfigFingerprint
    };
  }

  private getAppleWebWorkerVerificationPayload(
    payload: Prisma.JsonValue | null | undefined,
    expectedWorkerConfigFingerprint: string
  ) {
    const data = this.toObject(payload);
    if (!data || data.source !== 'apple_web_worker') return null;
    if (this.getNullableString(data.workerStatus) !== 'success') return null;
    const workerConfigFingerprint = this.getNullableString(data.workerConfigFingerprint);
    if (workerConfigFingerprint !== expectedWorkerConfigFingerprint) return null;

    const evidence = this.toObject(data.applePageEvidence);
    if (!evidence) return null;

    const resultStatus = this.getNullableString(data.resultStatus);
    const checkedAt = this.getNullableString(data.checkedAt);
    const evidenceSummary =
      this.getNullableString(evidence.summary) ??
      this.getNullableString(data.message) ??
      'Apple 官网页面证据已回写';

    return {
      resultStatus,
      checkedAt,
      evidenceSummary,
      workerConfigFingerprint
    };
  }

  private toAutomationWorkerStatusFromQueue(
    queue: Awaited<ReturnType<OpsService['getCurrentQueueStatus']>>
  ): ComponentStatus {
    const waitingCount = queue.waitingCount;
    const runningCount = queue.activeCount;
    const failedCount = queue.failedCount;
    const manualCount = queue.delayedCount;
    const status =
      failedCount > 0 ? 'error' : waitingCount + runningCount > 0 ? 'warning' : 'normal';

    return {
      name: '自动化 Worker',
      status,
      latencyMs: null,
      message:
        status === 'normal'
          ? 'No pending automation workload'
          : 'Apple ID 自动化任务当前需要人工关注',
      checkedAt: queue.checkedAt,
      metrics: {
        waitingCount,
        runningCount,
        failedCount,
        manualCount,
        workerMode: 'manual_review'
      }
    };
  }

  private async notifyOpsIncidents(input: {
    database: ComponentStatus;
    queue: Awaited<ReturnType<OpsService['getCurrentQueueStatus']>>;
    disk: ComponentStatus;
  }) {
    const events: Array<{ eventCode: string; title: string; summary: string; detail: string }> = [];
    if (input.database.status === 'error' || input.database.status === 'critical') {
      events.push({
        eventCode: 'ops.database.connection_abnormal',
        title: '数据库连接异常',
        summary: '数据库健康检查失败',
        detail: input.database.message
      });
    }
    if (input.queue.status === 'warning' || input.queue.status === 'error') {
      events.push({
        eventCode: 'ops.queue.backlog',
        title: '队列积压严重',
        summary: `队列 ${input.queue.queueName} 状态异常`,
        detail: `waiting=${input.queue.waitingCount}, failed=${input.queue.failedCount}, delayed=${input.queue.delayedCount}`
      });
    }
    if (input.disk.status === 'critical') {
      events.push({
        eventCode: 'ops.disk.low',
        title: '磁盘空间不足',
        summary: '磁盘空间已达到高风险阈值',
        detail: input.disk.message
      });
    }

    for (const event of events) {
      try {
        await this.notificationsService.triggerEvent({
          eventCode: event.eventCode,
          module: 'ops',
          title: event.title,
          content: event.summary,
          payload: {
            title: event.title,
            summary: event.summary,
            detail: event.detail
          }
        });
      } catch {
        // 运维快照不能因为系统通知异常而写入失败。
      }
    }
  }

  private getAppleWebGatewaySubscriptionParameter() {
    return this.prisma.systemParameter.findUnique({
      where: { key: APPLE_WEB_GATEWAY_SUBSCRIPTION_PARAMETER_KEY }
    });
  }

  private getAppleWebGatewayNodesParameter() {
    return this.prisma.systemParameter.findUnique({
      where: { key: APPLE_WEB_GATEWAY_NODES_PARAMETER_KEY }
    });
  }

  private async saveAppleWebGatewayNodesValue(
    value: AppleWebGatewayNodesValue,
    operator?: AuthenticatedUser
  ) {
    return this.prisma.systemParameter.upsert({
      where: { key: APPLE_WEB_GATEWAY_NODES_PARAMETER_KEY },
      update: {
        value: this.toNullableJson(value),
        group: APPLE_WEB_GATEWAY_GROUP,
        remark: 'Apple 官网检查 Worker 节点池',
        updatedByUserId: operator?.id
      },
      create: {
        key: APPLE_WEB_GATEWAY_NODES_PARAMETER_KEY,
        value: this.toNullableJson(value),
        group: APPLE_WEB_GATEWAY_GROUP,
        remark: 'Apple 官网检查 Worker 节点池',
        updatedByUserId: operator?.id
      }
    });
  }

  private normalizeAppleWebGatewaySubscriptionValue(
    value: unknown
  ): AppleWebGatewaySubscriptionValue {
    const data = this.toObject(value) ?? {};
    return {
      subscriptionUrlEncrypted: this.getNullableString(data.subscriptionUrlEncrypted),
      subscriptionHost: this.getNullableString(data.subscriptionHost),
      subscriptionUrlMasked: this.getNullableString(data.subscriptionUrlMasked),
      updatedAt: this.getNullableString(data.updatedAt),
      lastSyncedAt: this.getNullableString(data.lastSyncedAt),
      lastSyncStatus: this.parseAppleWebGatewaySyncStatus(data.lastSyncStatus),
      lastSyncError: this.getNullableString(data.lastSyncError),
      nodeCount: this.getMetricNumber(data.nodeCount) ?? 0,
      countryCodes: this.normalizeStringArray(data.countryCodes)
    };
  }

  private parseAppleWebGatewaySyncStatus(value: unknown): 'success' | 'failed' | null {
    if (value === 'success' || value === 'failed') return value;
    return null;
  }

  private normalizeAppleWebGatewayNodesValue(value: unknown): AppleWebGatewayNodesValue {
    const data = this.toObject(value) ?? {};
    const rawItems = Array.isArray(data.items) ? data.items : [];
    const items = rawItems
      .map((item) => this.normalizeAppleWebGatewayNodeValue(item))
      .filter((item): item is AppleWebGatewayNodeValue => Boolean(item));

    return {
      items,
      syncedAt: this.getNullableString(data.syncedAt),
      sourceHash: this.getNullableString(data.sourceHash)
    };
  }

  private normalizeAppleWebGatewayNodeValue(value: unknown): AppleWebGatewayNodeValue | null {
    const data = this.toObject(value);
    if (!data) return null;
    const id = this.getNullableString(data.id);
    const name = this.getNullableString(data.name);
    const countryCode = this.getNullableString(data.countryCode);
    const protocol = this.getNullableString(data.protocol);
    if (!id || !name || !countryCode || !protocol) return null;

    return {
      id,
      name,
      countryCode: countryCode.toUpperCase(),
      protocol: protocol.toLowerCase(),
      status: this.parseAppleWebGatewayNodeStatus(data.status),
      latencyMs: this.getMetricNumber(data.latencyMs),
      lastCheckedAt: this.getNullableString(data.lastCheckedAt),
      failureReason: this.getNullableString(data.failureReason),
      rawEncrypted: this.getNullableString(data.rawEncrypted),
      sourceHash: this.getNullableString(data.sourceHash)
    };
  }

  private parseAppleWebGatewayNodeStatus(value: unknown): AppleWebGatewayNodeStatus {
    if (value === 'available' || value === 'unavailable' || value === 'unknown') return value;
    return 'unknown';
  }

  private toAppleWebGatewayStatusResponse(
    subscription: AppleWebGatewaySubscriptionValue,
    updatedAt: Date | null,
    nodesValue: AppleWebGatewayNodesValue
  ): AppleWebGatewayStatusResponse {
    const nodes = nodesValue.items
      .map((node) => this.toAppleWebGatewayNodeResponse(node))
      .sort((left, right) =>
        `${left.countryCode}:${left.name}`.localeCompare(`${right.countryCode}:${right.name}`)
      );

    return {
      configured: Boolean(subscription.subscriptionUrlEncrypted),
      subscriptionHost: subscription.subscriptionHost ?? null,
      subscriptionUrlMasked: subscription.subscriptionUrlMasked ?? null,
      updatedAt,
      lastSyncedAt: subscription.lastSyncedAt ?? nodesValue.syncedAt,
      lastSyncStatus: subscription.lastSyncStatus ?? null,
      lastSyncError: subscription.lastSyncError ?? null,
      nodeCount: nodes.length,
      availableNodeCount: nodes.filter((node) => node.status === 'available').length,
      countrySummary: this.buildAppleWebGatewayCountrySummary(nodes),
      nodes,
      sidecar: {
        engine: 'sing-box',
        mode: 'external_sidecar',
        managedByApi: false,
        message: '当前后台只管理节点订阅和节点分配，sing-box sidecar 由服务器部署脚本管理。'
      }
    };
  }

  private toAppleWebGatewayNodeResponse(
    node: AppleWebGatewayNodeValue
  ): AppleWebGatewayNodeResponse {
    return {
      id: node.id,
      name: node.name,
      countryCode: node.countryCode,
      protocol: node.protocol,
      status: node.status,
      latencyMs: node.latencyMs ?? null,
      lastCheckedAt: node.lastCheckedAt ?? null,
      failureReason: node.failureReason ?? null
    };
  }

  private buildAppleWebGatewayCountrySummary(
    nodes: AppleWebGatewayNodeResponse[]
  ): AppleWebGatewayCountrySummary[] {
    const summary = new Map<string, AppleWebGatewayCountrySummary>();
    for (const node of nodes) {
      const item =
        summary.get(node.countryCode) ??
        ({
          countryCode: node.countryCode,
          total: 0,
          available: 0,
          unavailable: 0,
          unknown: 0
        } satisfies AppleWebGatewayCountrySummary);
      item.total += 1;
      item[node.status] += 1;
      summary.set(node.countryCode, item);
    }

    return Array.from(summary.values()).sort((left, right) =>
      left.countryCode.localeCompare(right.countryCode)
    );
  }

  private toAppleWebGatewaySubscriptionAuditValue(
    value: AppleWebGatewaySubscriptionValue,
    updatedAt: Date | null
  ) {
    return {
      configured: Boolean(value.subscriptionUrlEncrypted),
      subscriptionHost: value.subscriptionHost ?? null,
      subscriptionUrlMasked: value.subscriptionUrlMasked ?? null,
      lastSyncedAt: value.lastSyncedAt ?? null,
      lastSyncStatus: value.lastSyncStatus ?? null,
      lastSyncError: value.lastSyncError ?? null,
      nodeCount: value.nodeCount ?? 0,
      countryCodes: this.normalizeStringArray(value.countryCodes),
      updatedAt: updatedAt?.toISOString() ?? value.updatedAt ?? null
    };
  }

  private async fetchAppleWebGatewaySubscription(subscriptionUrl: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), APPLE_WEB_GATEWAY_SYNC_TIMEOUT_MS);
    try {
      const response = await fetch(subscriptionUrl, {
        signal: controller.signal,
        headers: {
          'user-agent': 'AppleBusinessGatewaySync/1.0'
        }
      });
      if (!response.ok) {
        throw new BadRequestException(
          `Apple web gateway subscription returned HTTP ${response.status}`
        );
      }
      const text = await response.text();
      if (!text.trim()) {
        throw new BadRequestException('Apple web gateway subscription is empty');
      }
      return text;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      const message =
        error instanceof Error && error.name === 'AbortError'
          ? 'Apple web gateway subscription sync timed out'
          : 'Apple web gateway subscription sync failed';
      throw new BadRequestException(message);
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseAppleWebGatewaySubscription(content: string): ParsedAppleWebGatewayNode[] {
    const candidates = new Map<string, ParsedAppleWebGatewayNode>();
    const variants = [content, this.tryDecodeSubscriptionBase64(content)].filter(
      (item): item is string => Boolean(item)
    );

    for (const variant of variants) {
      for (const uri of this.extractAppleWebGatewayUris(variant)) {
        const node = this.parseAppleWebGatewayUri(uri);
        if (node) candidates.set(node.id, node);
      }
      for (const node of this.extractClashAppleWebGatewayNodes(variant)) {
        candidates.set(node.id, node);
      }
    }

    const nodes = Array.from(candidates.values()).sort((left, right) =>
      `${left.countryCode}:${left.name}`.localeCompare(`${right.countryCode}:${right.name}`)
    );
    if (!nodes.length) {
      throw new BadRequestException('No supported Apple web gateway nodes were found');
    }
    return nodes;
  }

  private extractAppleWebGatewayUris(content: string) {
    const supportedSchemes = '(?:vmess|vless|trojan|ss|ssr|hysteria2|hy2)';
    const uris = new Set<string>();
    for (const line of content.split(/\r?\n/)) {
      const matches = line.match(new RegExp(`${supportedSchemes}:\\/\\/[^\\s"']+`, 'gi')) ?? [];
      for (const match of matches) {
        uris.add(match.replace(/[),\]}]+$/g, '').trim());
      }
    }
    return Array.from(uris);
  }

  private parseAppleWebGatewayUri(raw: string): ParsedAppleWebGatewayNode | null {
    const schemeMatch = raw.match(/^([a-zA-Z0-9+.-]+):\/\//);
    if (!schemeMatch) return null;
    const protocol = this.normalizeAppleWebGatewayProtocol(schemeMatch[1]);
    const parsed =
      protocol === 'vmess' ? this.parseVmessGatewayUri(raw) : this.parseUrlStyleGatewayUri(raw);

    const displayName = this.sanitizeGatewayNodeName(
      parsed.name ?? parsed.server ?? `${protocol.toUpperCase()} 节点`
    );
    const countryCode = this.inferAppleWebGatewayCountryCode(displayName, parsed.server);
    const sourceHash = this.hashText(raw);

    return {
      id: `awg_${sourceHash.slice(0, 16)}`,
      name: displayName,
      countryCode,
      protocol,
      raw,
      sourceHash
    };
  }

  private parseVmessGatewayUri(raw: string) {
    const encoded = raw.replace(/^vmess:\/\//i, '');
    const decoded = this.decodeBase64Loose(encoded);
    const data = decoded ? this.safeJsonParse(decoded) : null;
    return {
      name:
        this.getNullableString(data?.ps) ??
        this.getNullableString(data?.name) ??
        this.getNullableString(data?.remarks),
      server: this.getNullableString(data?.add) ?? this.getNullableString(data?.server)
    };
  }

  private parseUrlStyleGatewayUri(raw: string) {
    try {
      const url = new URL(raw);
      const name = url.hash ? decodeURIComponent(url.hash.slice(1).replace(/\+/g, ' ')) : null;
      return {
        name: this.getNullableString(name),
        server: this.getNullableString(url.hostname)
      };
    } catch {
      const nameMatch = raw.match(/#(.+)$/);
      return {
        name: nameMatch ? this.getNullableString(decodeURIComponent(nameMatch[1])) : null,
        server: null
      };
    }
  }

  private extractClashAppleWebGatewayNodes(content: string): ParsedAppleWebGatewayNode[] {
    const nodes: ParsedAppleWebGatewayNode[] = [];
    const inlineMatches = content.matchAll(/-\s*\{([^}]+)\}/g);
    for (const match of inlineMatches) {
      const node = this.toParsedAppleWebGatewayNodeFromMap(
        this.parseInlineGatewayNodeMap(match[1] ?? ''),
        match[0]
      );
      if (node) nodes.push(node);
    }

    const blocks = this.parseBlockGatewayNodeMaps(content);
    for (const block of blocks) {
      const node = this.toParsedAppleWebGatewayNodeFromMap(block, JSON.stringify(block));
      if (node) nodes.push(node);
    }

    return nodes;
  }

  private parseInlineGatewayNodeMap(value: string) {
    return value.split(',').reduce<Record<string, string>>((result, item) => {
      const [rawKey, ...rawValueParts] = item.split(':');
      const key = rawKey?.trim();
      const rawValue = rawValueParts.join(':').trim();
      if (key && rawValue) result[key] = this.cleanGatewayNodeMapValue(rawValue);
      return result;
    }, {});
  }

  private parseBlockGatewayNodeMaps(content: string) {
    const blocks: Record<string, string>[] = [];
    let current: Record<string, string> | null = null;

    for (const line of content.split(/\r?\n/)) {
      const start = line.match(/^\s*-\s*name:\s*(.+)$/);
      if (start) {
        if (current) blocks.push(current);
        current = { name: this.cleanGatewayNodeMapValue(start[1] ?? '') };
        continue;
      }

      if (!current) continue;
      const entry = line.match(/^\s+([a-zA-Z0-9_-]+):\s*(.+)$/);
      if (entry) {
        current[entry[1] ?? ''] = this.cleanGatewayNodeMapValue(entry[2] ?? '');
      } else if (/^\s*-\s+/.test(line)) {
        blocks.push(current);
        current = null;
      }
    }

    if (current) blocks.push(current);
    return blocks;
  }

  private cleanGatewayNodeMapValue(value: string) {
    return value.trim().replace(/^['"]|['"]$/g, '');
  }

  private toParsedAppleWebGatewayNodeFromMap(
    data: Record<string, string>,
    raw: string
  ): ParsedAppleWebGatewayNode | null {
    const protocol = this.normalizeAppleWebGatewayProtocol(data.type ?? data.protocol ?? '');
    if (!protocol) return null;
    const name = this.sanitizeGatewayNodeName(data.name ?? data.ps ?? data.remarks ?? '');
    if (!name) return null;
    const server = this.getNullableString(data.server) ?? this.getNullableString(data.add);
    const countryCode = this.inferAppleWebGatewayCountryCode(name, server);
    const sourceHash = this.hashText(raw);

    return {
      id: `awg_${sourceHash.slice(0, 16)}`,
      name,
      countryCode,
      protocol,
      raw,
      sourceHash
    };
  }

  private normalizeAppleWebGatewayProtocol(value: string | undefined) {
    const normalized = (value ?? '').trim().toLowerCase();
    if (normalized === 'hy2') return 'hysteria2';
    if (
      normalized === 'vmess' ||
      normalized === 'vless' ||
      normalized === 'trojan' ||
      normalized === 'ss' ||
      normalized === 'ssr' ||
      normalized === 'hysteria2'
    ) {
      return normalized;
    }
    return '';
  }

  private inferAppleWebGatewayCountryCode(name: string, server?: string | null) {
    const text = `${name} ${server ?? ''}`.toLowerCase();
    const countries = [
      {
        code: 'HK',
        keywords: ['香港', 'hong kong', 'hongkong'],
        tokens: ['hk', 'hkg']
      },
      {
        code: 'US',
        keywords: [
          '美国',
          '美國',
          'united states',
          'america',
          'los angeles',
          'new york',
          'dallas',
          'chicago',
          'san jose',
          'seattle',
          'ashburn',
          'silicon valley',
          '洛杉矶',
          '洛杉磯',
          '圣何塞'
        ],
        tokens: ['us', 'usa', 'la', 'ny']
      },
      {
        code: 'MY',
        keywords: ['马来西亚', '馬來西亞', '马来', '馬來', '大马', 'malaysia', 'kuala lumpur'],
        tokens: ['my', 'mys']
      },
      { code: 'SG', keywords: ['新加坡', 'singapore'], tokens: ['sg', 'sin'] },
      { code: 'JP', keywords: ['日本', 'japan', 'tokyo', 'osaka'], tokens: ['jp', 'jpn'] },
      { code: 'KR', keywords: ['韩国', '韓國', 'korea', 'seoul'], tokens: ['kr', 'kor'] },
      { code: 'TW', keywords: ['台湾', '台灣', 'taiwan', 'taipei'], tokens: ['tw', 'twn'] },
      {
        code: 'CN',
        keywords: ['中国大陆', '中國大陸', '中国', '中國', 'china'],
        tokens: ['cn', 'chn']
      },
      {
        code: 'GB',
        keywords: ['英国', '英國', 'united kingdom', 'london'],
        tokens: ['uk', 'gb', 'gbr']
      },
      { code: 'CA', keywords: ['加拿大', 'canada', 'toronto', 'vancouver'], tokens: ['ca', 'can'] },
      { code: 'AU', keywords: ['澳大利亚', '澳洲', 'australia', 'sydney'], tokens: ['au', 'aus'] },
      { code: 'DE', keywords: ['德国', '德國', 'germany', 'frankfurt'], tokens: ['de', 'deu'] },
      { code: 'FR', keywords: ['法国', '法國', 'france', 'paris'], tokens: ['fr', 'fra'] },
      { code: 'NL', keywords: ['荷兰', '荷蘭', 'netherlands', 'amsterdam'], tokens: ['nl', 'nld'] },
      { code: 'TH', keywords: ['泰国', '泰國', 'thailand', 'bangkok'], tokens: ['th', 'tha'] },
      { code: 'VN', keywords: ['越南', 'vietnam'], tokens: ['vn', 'vnm'] },
      {
        code: 'ID',
        keywords: ['印尼', '印度尼西亚', 'indonesia', 'jakarta'],
        tokens: ['id', 'idn']
      },
      {
        code: 'PH',
        keywords: ['菲律宾', '菲律賓', 'philippines', 'manila'],
        tokens: ['ph', 'phl']
      },
      { code: 'IN', keywords: ['印度', 'india', 'mumbai', 'delhi'], tokens: ['in', 'ind'] }
    ];

    for (const country of countries) {
      if (country.keywords.some((keyword) => text.includes(keyword))) return country.code;
      if (country.tokens.some((token) => this.hasGatewayCountryToken(text, token))) {
        return country.code;
      }
    }

    return 'UNKNOWN';
  }

  private hasGatewayCountryToken(text: string, token: string) {
    return new RegExp(`(^|[\\s_\\-\\[\\]().|#/])${token}($|[\\s_\\-\\[\\]().|#/])`, 'i').test(text);
  }

  private sanitizeGatewayNodeName(value: string) {
    return (value || '')
      .split('')
      .filter((char) => {
        const code = char.charCodeAt(0);
        return code >= 32 && code !== 127;
      })
      .join('')
      .trim()
      .slice(0, 120);
  }

  private tryDecodeSubscriptionBase64(content: string) {
    const compact = content.trim().replace(/\s+/g, '');
    if (compact.length < 12 || !/^[a-zA-Z0-9+/=_-]+$/.test(compact)) return null;
    const decoded = this.decodeBase64Loose(compact);
    if (!decoded) return null;
    return decoded.includes('://') || decoded.includes('proxies:') ? decoded : null;
  }

  private decodeBase64Loose(value: string) {
    try {
      const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      return Buffer.from(padded, 'base64').toString('utf8');
    } catch {
      return null;
    }
  }

  private safeJsonParse(value: string): Record<string, unknown> | null {
    try {
      const parsed = JSON.parse(value);
      return this.toObject(parsed);
    } catch {
      return null;
    }
  }

  private getAppleWebGatewayCountryCodes(nodes: AppleWebGatewayNodeValue[]) {
    return Array.from(new Set(nodes.map((node) => node.countryCode).filter(Boolean))).sort();
  }

  private getUrlHost(value: string) {
    return new URL(value).host;
  }

  private getUrlHostIfValid(value: string | null | undefined) {
    if (!value) return null;
    try {
      return this.getUrlHost(value);
    } catch {
      return null;
    }
  }

  private maskSecretUrl(value: string) {
    const url = new URL(value);
    if (url.username) url.username = '***';
    if (url.password) url.password = '***';
    for (const key of Array.from(url.searchParams.keys())) {
      url.searchParams.set(key, '***');
    }
    return url.toString();
  }

  private maskSecretUrlIfValid(value: string) {
    try {
      return this.maskSecretUrl(value);
    } catch {
      return '[configured]';
    }
  }

  private getAppleWorkerCommandConfigFingerprint(config: {
    command: string;
    args: string[];
    timeoutMs: number;
    fingerprintSource?: unknown;
  }) {
    return `sha256:${this.hashText(
      JSON.stringify({
        command: config.command,
        args: config.args,
        timeoutMs: config.timeoutMs,
        fingerprintSource: config.fingerprintSource ?? null
      })
    )}`;
  }

  private getAppleActionWorkerFingerprintSource() {
    return {
      signInUrlHash: this.hashNullableString(
        process.env.APPLE_ACTION_WORKER_SIGN_IN_URL ??
          process.env.APPLE_WEB_CHECK_SIGN_IN_URL ??
          'https://account.apple.com/sign-in'
      ),
      checkRenewalUrlHash: this.hashNullableString(
        process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL ??
          'https://account.apple.com/account/manage'
      ),
      checkRenewalSuccessSelectorHash: this.hashNullableString(
        process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR
      ),
      sessionDirHash: this.hashNullableString(
        process.env.APPLE_ACTION_WORKER_SESSION_DIR ?? '.runtime/apple-action-sessions'
      ),
      proxyServerHash: this.hashNullableString(
        process.env.APPLE_ACTION_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
      ),
      headless: process.env.APPLE_ACTION_WORKER_HEADLESS !== 'false',
      allowDestructiveRecipes: this.isEnvFlagEnabled(
        process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES
      ),
      recipeHashes: {
        topup: this.hashNullableString(process.env.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON),
        cancelSubscription: this.hashNullableString(
          process.env.APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON
        ),
        changePhone: this.hashNullableString(
          process.env.APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON
        ),
        changeSecurity: this.hashNullableString(
          process.env.APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON
        )
      }
    };
  }

  private getAppleBalanceWorkerFingerprintSource() {
    return {
      signInUrlHash: this.hashNullableString(
        process.env.APPLE_BALANCE_WORKER_SIGN_IN_URL ??
          process.env.APPLE_WEB_CHECK_SIGN_IN_URL ??
          'https://account.apple.com/sign-in'
      ),
      balanceUrlHash: this.hashNullableString(
        process.env.APPLE_BALANCE_WORKER_BALANCE_URL ?? 'https://account.apple.com/account/manage'
      ),
      balanceSelectorHash: this.hashNullableString(
        process.env.APPLE_BALANCE_WORKER_BALANCE_SELECTOR
      ),
      sessionDirHash: this.hashNullableString(
        process.env.APPLE_BALANCE_WORKER_SESSION_DIR ?? '.runtime/apple-account-balance-sessions'
      ),
      proxyServerHash: this.hashNullableString(
        process.env.APPLE_BALANCE_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
      ),
      headless: process.env.APPLE_BALANCE_WORKER_HEADLESS !== 'false'
    };
  }

  private hashNullableString(value: string | undefined) {
    const normalized = this.normalizeNullableString(value);
    return normalized ? `sha256:${this.hashText(normalized)}` : null;
  }

  private getAppleWebWorkerConfigFingerprint() {
    return `sha256:${this.hashText(
      JSON.stringify(this.getAppleWebWorkerConfigFingerprintSource())
    )}`;
  }

  private getAppleWebWorkerConfigFingerprintSource() {
    const proxyServer = this.normalizeNullableString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
    const singBoxApiUrl = this.normalizeNullableString(
      process.env.APPLE_WEB_CHECK_SING_BOX_API_URL
    );
    const singBoxApiSecret = this.normalizeNullableString(
      process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET
    );

    return {
      adapterVersion:
        this.normalizeNullableString(process.env.APPLE_WEB_CHECK_ADAPTER_VERSION) ?? 'apple-web-v1',
      headless: process.env.APPLE_WEB_CHECK_HEADLESS !== 'false',
      timeoutMs: this.getAppleWebCheckTimeoutMs(),
      sessionDir:
        this.normalizeNullableString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ??
        '.runtime/apple-web-sessions',
      proxyServerHash: proxyServer ? this.hashText(proxyServer) : null,
      singBoxApiUrlHash: singBoxApiUrl ? this.hashText(singBoxApiUrl) : null,
      singBoxApiSecretHash: singBoxApiSecret ? this.hashText(singBoxApiSecret) : null,
      singBoxSelector: this.getAppleWebSingBoxSelector(),
      ipCheckUrls: this.getAppleWebIpCheckUrls(),
      fallbackGatewayRegions: this.getAppleWebFallbackGatewayRegions()
    };
  }

  private getAppleWebSingBoxSelector() {
    return (
      this.normalizeNullableString(process.env.APPLE_WEB_CHECK_SING_BOX_SELECTOR) ?? 'apple-web'
    );
  }

  private getAppleWebIpCheckUrls() {
    const configuredUrl = this.normalizeNullableString(process.env.APPLE_WEB_CHECK_IP_CHECK_URL);
    return Array.from(
      new Set(
        [configuredUrl, ...APPLE_WEB_DEFAULT_IP_CHECK_URLS].filter((url): url is string =>
          Boolean(url)
        )
      )
    );
  }

  private getPlatformBusinessApiOperationConfigFingerprint(
    value: PlatformAuthorizationValue,
    operation: PlatformBusinessApiOperationResponse & { source: 'default' | 'operation' }
  ) {
    return `sha256:${this.hashText(
      this.toStableJsonString({
        operation: {
          source: operation.source,
          code: operation.code,
          method: operation.method,
          url: operation.url,
          syncType: operation.syncType,
          idempotencyKeyTemplate: operation.idempotencyKeyTemplate,
          payloadTemplate: operation.payloadTemplate,
          requestHeadersTemplate: operation.requestHeadersTemplate,
          responseSuccessPath: operation.responseSuccessPath,
          responseSuccessValues: operation.responseSuccessValues,
          responseFailureValues: operation.responseFailureValues,
          responseCodePath: operation.responseCodePath,
          responseSuccessCodes: operation.responseSuccessCodes,
          responseFailureCodes: operation.responseFailureCodes,
          responseMessagePath: operation.responseMessagePath
        },
        authorization: {
          apiAuthMode: this.parsePlatformApiAuthMode(value.apiAuthMode),
          apiSignatureMode: this.parsePlatformApiSignatureMode(value.apiSignatureMode),
          apiSignatureHeader: value.apiSignatureHeader ?? 'x-signature',
          apiTimestampHeader: value.apiTimestampHeader ?? 'x-timestamp',
          apiSignaturePayloadTemplate: value.apiSignaturePayloadTemplate ?? null,
          apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
            value.apiSignatureDigestEncoding
          ),
          appKeyEncryptedHash: value.appKeyEncrypted ? this.hashText(value.appKeyEncrypted) : null,
          appSecretEncryptedHash: value.appSecretEncrypted
            ? this.hashText(value.appSecretEncrypted)
            : null,
          accessTokenEncryptedHash: value.accessTokenEncrypted
            ? this.hashText(value.accessTokenEncrypted)
            : null,
          shopName: value.shopName ?? null
        }
      })
    )}`;
  }

  private getPlatformOAuthRefreshConfigFingerprint(value: PlatformAuthorizationValue) {
    return `sha256:${this.hashText(
      this.toStableJsonString({
        authMode: this.parseAuthMode(value.authMode),
        tokenUrl: value.tokenUrl ?? null,
        clientIdParam: value.clientIdParam ?? 'client_id',
        appKeyEncryptedHash: value.appKeyEncrypted ? this.hashText(value.appKeyEncrypted) : null,
        appSecretEncryptedHash: value.appSecretEncrypted
          ? this.hashText(value.appSecretEncrypted)
          : null
      })
    )}`;
  }

  private toStableJsonString(value: unknown) {
    return JSON.stringify(this.toStableJsonValue(value));
  }

  private toStableJsonValue(value: unknown): unknown {
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map((item) => this.toStableJsonValue(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([, item]) => item !== undefined)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, item]) => [key, this.toStableJsonValue(item)])
      );
    }
    return value;
  }

  private hashText(value: string) {
    return createHash('sha256').update(value).digest('hex');
  }

  private async getPlatformAuthorizationResponse(
    definition: PlatformDefinition,
    options: { includeBusinessApiOperationEvidence?: boolean } = {}
  ): Promise<PlatformAuthorizationResponse> {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    const value = this.normalizePlatformAuthorizationValue(parameter?.value);
    const response = this.toPlatformAuthorizationResponse(
      definition,
      value,
      parameter?.updatedAt ?? null
    );
    if (options.includeBusinessApiOperationEvidence === false) return response;
    return this.withPlatformBusinessApiOperationEvidence(definition, response, value);
  }

  private getPlatformAuthorizationParameter(platform: string) {
    return this.prisma.systemParameter.findUnique({
      where: { key: this.getPlatformAuthorizationParameterKey(platform) }
    });
  }

  private getPlatformAuthorizationParameterKey(platform: string) {
    return `${PLATFORM_AUTH_PARAMETER_PREFIX}${platform}`;
  }

  private async exchangePlatformOAuthCode(
    definition: PlatformDefinition,
    code: string,
    stateValue: Record<string, unknown>
  ): Promise<PlatformOAuthTokenExchangeResult> {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    const value = this.normalizePlatformAuthorizationValue(parameter?.value);
    let tokenUrl: string;
    try {
      tokenUrl = this.normalizeUrl(
        this.getNullableString(stateValue.tokenUrl) ?? value.tokenUrl,
        'tokenUrl'
      );
    } catch (error) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        `${definition.displayName} OAuth Token 交换已拦截：${this.getSafeErrorMessage(
          error,
          'tokenUrl is invalid'
        )}`,
        'oauth_token_url_invalid'
      );
    }
    const tokenUrlBlockReason = this.getPlatformExecutionUrlBlockReason(
      tokenUrl,
      'OAuth Token 地址'
    );
    if (tokenUrlBlockReason) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        `${definition.displayName} OAuth Token 交换已拦截：${tokenUrlBlockReason}`,
        'placeholder_oauth_token_url'
      );
    }
    const appKey = this.fieldEncryptionService.decrypt(value.appKeyEncrypted);
    const appSecret = this.fieldEncryptionService.decrypt(value.appSecretEncrypted);
    if (!appKey) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        'platform appKey is required before OAuth token exchange',
        'oauth_app_key_missing'
      );
    }

    let redirectUri: string;
    let clientIdParam: string;
    try {
      redirectUri = this.normalizeUrl(
        this.getNullableString(stateValue.redirectUri) ??
          value.redirectUri ??
          this.getDefaultOAuthRedirectUri(definition.platform),
        'redirectUri'
      );
      clientIdParam = this.normalizeOAuthParamName(
        value.clientIdParam ?? 'client_id',
        'clientIdParam'
      );
    } catch (error) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        `${definition.displayName} OAuth Token 交换已拦截：${this.getSafeErrorMessage(
          error,
          'OAuth token exchange request config is invalid'
        )}`,
        'oauth_token_request_config_invalid'
      );
    }
    const body = new URLSearchParams();
    body.set('grant_type', 'authorization_code');
    body.set('code', code);
    body.set('redirect_uri', redirectUri);
    body.set(clientIdParam, appKey);
    if (appSecret) body.set('client_secret', appSecret);

    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded'
      },
      body,
      signal: AbortSignal.timeout(PLATFORM_OAUTH_TOKEN_EXCHANGE_TIMEOUT_MS)
    });
    const responseText = await response.text();
    const payload = this.parseOAuthTokenResponsePayload(
      responseText,
      response.headers.get('content-type')
    );
    if (!response.ok) {
      const endpointError = this.getOAuthEndpointErrorMessage(payload);
      throw new BadRequestException(
        endpointError
          ? `OAuth token endpoint returned ${response.status}: ${endpointError}`
          : `OAuth token endpoint returned ${response.status}`
      );
    }

    const accessToken =
      this.getNullableString(payload.access_token) ?? this.getNullableString(payload.accessToken);
    if (!accessToken) {
      throw new BadRequestException('OAuth token endpoint did not return access_token');
    }
    const refreshToken =
      this.getNullableString(payload.refresh_token) ?? this.getNullableString(payload.refreshToken);
    const fallbackScopes =
      this.parseOAuthScope(stateValue.scopes).length > 0 ? stateValue.scopes : value.scopes;

    return {
      accessToken,
      refreshToken,
      tokenExpiresAt: this.resolveOAuthTokenExpiresAt(payload),
      scope: this.parseOAuthScope(payload.scope ?? fallbackScopes),
      tokenType:
        this.getNullableString(payload.token_type) ?? this.getNullableString(payload.tokenType),
      tokenUrl
    };
  }

  private async exchangePlatformOAuthRefreshToken(
    definition: PlatformDefinition
  ): Promise<PlatformOAuthTokenExchangeResult> {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    const value = this.normalizePlatformAuthorizationValue(parameter?.value);
    let tokenUrl: string;
    try {
      tokenUrl = this.normalizeUrl(value.tokenUrl, 'tokenUrl');
    } catch (error) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        `${definition.displayName} OAuth Token 刷新已拦截：${this.getSafeErrorMessage(
          error,
          'tokenUrl is invalid'
        )}`,
        'oauth_token_url_invalid'
      );
    }
    const tokenUrlBlockReason = this.getPlatformExecutionUrlBlockReason(
      tokenUrl,
      'OAuth Token 地址'
    );
    if (tokenUrlBlockReason) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        `${definition.displayName} OAuth Token 刷新已拦截：${tokenUrlBlockReason}`,
        'placeholder_oauth_token_url'
      );
    }
    const appKey = this.fieldEncryptionService.decrypt(value.appKeyEncrypted);
    const appSecret = this.fieldEncryptionService.decrypt(value.appSecretEncrypted);
    const refreshToken = this.fieldEncryptionService.decrypt(value.refreshTokenEncrypted);
    const oauthRefreshConfigFingerprint = this.getPlatformOAuthRefreshConfigFingerprint({
      ...value,
      tokenUrl,
      clientIdParam: value.clientIdParam ?? 'client_id'
    });
    if (!appKey) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        'platform appKey is required before OAuth token refresh',
        'oauth_app_key_missing'
      );
    }
    if (!refreshToken) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        'platform refreshToken is required before OAuth token refresh',
        'oauth_refresh_token_missing'
      );
    }

    let clientIdParam: string;
    try {
      clientIdParam = this.normalizeOAuthParamName(
        value.clientIdParam ?? 'client_id',
        'clientIdParam'
      );
    } catch (error) {
      throw new PlatformExternalRequestBlockedBeforeHttpError(
        `${definition.displayName} OAuth Token 刷新已拦截：${this.getSafeErrorMessage(
          error,
          'OAuth token refresh request config is invalid'
        )}`,
        'oauth_token_request_config_invalid'
      );
    }
    const body = new URLSearchParams();
    body.set('grant_type', 'refresh_token');
    body.set('refresh_token', refreshToken);
    body.set(clientIdParam, appKey);
    if (appSecret) body.set('client_secret', appSecret);

    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded'
      },
      body,
      signal: AbortSignal.timeout(PLATFORM_OAUTH_TOKEN_EXCHANGE_TIMEOUT_MS)
    });
    const responseText = await response.text();
    const payload = this.parseOAuthTokenResponsePayload(
      responseText,
      response.headers.get('content-type')
    );
    if (!response.ok) {
      const endpointError = this.getOAuthEndpointErrorMessage(payload);
      throw new BadRequestException(
        endpointError
          ? `OAuth token endpoint returned ${response.status}: ${endpointError}`
          : `OAuth token endpoint returned ${response.status}`
      );
    }

    const accessToken =
      this.getNullableString(payload.access_token) ?? this.getNullableString(payload.accessToken);
    if (!accessToken) {
      throw new BadRequestException('OAuth token endpoint did not return access_token');
    }
    const nextRefreshToken =
      this.getNullableString(payload.refresh_token) ?? this.getNullableString(payload.refreshToken);
    const fallbackScopes =
      this.parseOAuthScope(payload.scope).length > 0 ? payload.scope : value.scopes;

    return {
      accessToken,
      refreshToken: nextRefreshToken,
      tokenExpiresAt: this.resolveOAuthTokenExpiresAt(payload),
      scope: this.parseOAuthScope(fallbackScopes),
      tokenType:
        this.getNullableString(payload.token_type) ?? this.getNullableString(payload.tokenType),
      tokenUrl,
      oauthRefreshConfigFingerprint
    };
  }

  private async savePlatformOAuthTokens(
    definition: PlatformDefinition,
    tokenExchange: PlatformOAuthTokenExchangeResult,
    operator?: AuthenticatedUser
  ): Promise<PlatformAuthorizationResponse> {
    const existing = await this.getPlatformAuthorizationParameter(definition.platform);
    const existingValue = this.normalizePlatformAuthorizationValue(existing?.value);
    const refreshTokenEncrypted =
      tokenExchange.refreshToken === null
        ? (existingValue.refreshTokenEncrypted ?? null)
        : this.fieldEncryptionService.encrypt(tokenExchange.refreshToken);
    const refreshTokenTail =
      tokenExchange.refreshToken === null
        ? (existingValue.refreshTokenTail ?? null)
        : this.getTail(tokenExchange.refreshToken);
    const value: PlatformAuthorizationValue = {
      ...existingValue,
      authMode: 'oauth',
      accessTokenEncrypted: this.fieldEncryptionService.encrypt(tokenExchange.accessToken),
      accessTokenTail: this.getTail(tokenExchange.accessToken),
      refreshTokenEncrypted,
      refreshTokenTail,
      tokenExpiresAt: tokenExchange.tokenExpiresAt ?? existingValue.tokenExpiresAt ?? null,
      tokenUrl: tokenExchange.tokenUrl,
      scopes: tokenExchange.scope.length
        ? tokenExchange.scope
        : this.normalizeStringArray(existingValue.scopes),
      metadata: {
        ...(this.toObject(existingValue.metadata) ?? {}),
        lastTokenExchangeAt: new Date().toISOString(),
        tokenType: tokenExchange.tokenType,
        tokenExpiresAt: tokenExchange.tokenExpiresAt
      }
    };

    const parameter = await this.prisma.systemParameter.upsert({
      where: { key: this.getPlatformAuthorizationParameterKey(definition.platform) },
      update: {
        value: this.toNullableJson(value),
        group: 'platform_auth',
        remark: `${definition.displayName}平台授权配置`,
        updatedByUserId: operator?.id
      },
      create: {
        key: this.getPlatformAuthorizationParameterKey(definition.platform),
        value: this.toNullableJson(value),
        group: 'platform_auth',
        remark: `${definition.displayName}平台授权配置`,
        updatedByUserId: operator?.id
      }
    });
    const response = this.toPlatformAuthorizationResponse(definition, value, parameter.updatedAt);
    await this.auditLogsService.create({
      userId: operator?.id,
      module: 'ops',
      action: 'ops.platform.oauth.token_exchange',
      objectType: 'system_parameter',
      objectId: parameter.id,
      beforeData: existing
        ? this.toAuditJson(
            this.toPlatformAuthorizationResponse(definition, existingValue, existing.updatedAt)
          )
        : undefined,
      afterData: this.toAuditJson(response),
      remark: `Exchanged platform OAuth token ${definition.platform}`
    });
    return this.withPlatformBusinessApiOperationEvidence(definition, response, value);
  }

  private parseOAuthTokenResponsePayload(
    responseText: string,
    contentType: string | null
  ): Record<string, unknown> {
    const text = responseText.trim();
    if (!text) return {};
    const jsonLike =
      Boolean(contentType?.includes('json')) || text.startsWith('{') || text.startsWith('[');
    if (jsonLike) {
      const parsed = JSON.parse(text);
      const data = this.toObject(parsed);
      if (!data) throw new BadRequestException('OAuth token endpoint returned invalid JSON');
      return data;
    }
    return Object.fromEntries(new URLSearchParams(text).entries()) as Record<string, unknown>;
  }

  private resolveOAuthTokenExpiresAt(payload: Record<string, unknown>) {
    const absolute =
      this.getNullableString(payload.expires_at) ?? this.getNullableString(payload.expiresAt);
    if (absolute) return this.parseOptionalDate(absolute, 'expires_at')?.toISOString() ?? null;
    const expiresIn = this.getNullableNumber(payload.expires_in ?? payload.expiresIn);
    if (expiresIn === null || expiresIn <= 0) return null;
    return new Date(Date.now() + Math.trunc(expiresIn) * 1000).toISOString();
  }

  private parseOAuthScope(value: unknown) {
    if (Array.isArray(value)) return this.normalizeStringArray(value);
    if (typeof value !== 'string') return [];
    return value
      .split(/[\s,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private getOAuthEndpointErrorMessage(payload: Record<string, unknown>) {
    const message =
      this.getNullableString(payload.error_description) ??
      this.getNullableString(payload.errorDescription) ??
      this.getNullableString(payload.message) ??
      this.getNullableString(payload.error);
    return message ? this.truncateLogMessage(message) : null;
  }

  private getSafeErrorMessage(error: unknown, fallback: string) {
    if (error instanceof BadRequestException) {
      const response = error.getResponse();
      if (typeof response === 'string') return this.truncateLogMessage(response);
      const data = this.toObject(response);
      const message = Array.isArray(data?.message)
        ? this.normalizeStringArray(data.message).join('; ')
        : this.getNullableString(data?.message);
      return this.truncateLogMessage(message ?? error.message ?? fallback);
    }
    if (error instanceof Error) return this.truncateLogMessage(error.message || fallback);
    return fallback;
  }

  private truncateLogMessage(value: string) {
    const normalized = value.replace(/\s+/g, ' ').trim();
    return normalized.length > 500 ? `${normalized.slice(0, 497)}...` : normalized;
  }

  private normalizePlatformAuthorizationValue(value: unknown): PlatformAuthorizationValue {
    const data = this.toObject(value) ?? {};
    return {
      authMode: this.parseAuthMode(data.authMode),
      apiAuthMode: this.parsePlatformApiAuthMode(data.apiAuthMode),
      apiPingMethod: this.parsePlatformApiPingMethod(data.apiPingMethod),
      apiPingUrl: this.getNullableString(data.apiPingUrl),
      businessApiMethod: this.parsePlatformBusinessApiMethod(data.businessApiMethod),
      businessApiUrl: this.getNullableString(data.businessApiUrl),
      businessApiSyncType: this.getNullableString(data.businessApiSyncType),
      businessApiOperations: this.normalizePlatformBusinessApiOperations(
        data.businessApiOperations
      ),
      apiSignatureMode: this.parsePlatformApiSignatureMode(data.apiSignatureMode),
      apiSignatureHeader: this.getNullableString(data.apiSignatureHeader) ?? 'x-signature',
      apiTimestampHeader: this.getNullableString(data.apiTimestampHeader) ?? 'x-timestamp',
      apiSignaturePayloadTemplate: this.getNullableString(data.apiSignaturePayloadTemplate),
      apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
        data.apiSignatureDigestEncoding
      ),
      callbackSignatureMode: this.parsePlatformApiSignatureMode(data.callbackSignatureMode),
      callbackSignatureLocation: this.parseCallbackSignatureLocation(
        data.callbackSignatureLocation
      ),
      callbackSignatureName:
        this.getNullableString(data.callbackSignatureName) ?? 'x-oauth-signature',
      callbackTimestampName:
        this.getNullableString(data.callbackTimestampName) ?? 'x-oauth-timestamp',
      appKeyEncrypted: this.getNullableString(data.appKeyEncrypted),
      appKeyTail: this.getNullableString(data.appKeyTail),
      appSecretEncrypted: this.getNullableString(data.appSecretEncrypted),
      accessTokenEncrypted: this.getNullableString(data.accessTokenEncrypted),
      accessTokenTail: this.getNullableString(data.accessTokenTail),
      refreshTokenEncrypted: this.getNullableString(data.refreshTokenEncrypted),
      refreshTokenTail: this.getNullableString(data.refreshTokenTail),
      tokenExpiresAt: this.getNullableString(data.tokenExpiresAt),
      shopName: this.getNullableString(data.shopName),
      scopes: this.normalizeStringArray(data.scopes),
      authorizationUrl: this.getNullableString(data.authorizationUrl),
      tokenUrl: this.getNullableString(data.tokenUrl),
      redirectUri: this.getNullableString(data.redirectUri),
      clientIdParam: this.getNullableString(data.clientIdParam) ?? 'client_id',
      metadata: this.toObject(data.metadata) ?? {}
    };
  }

  private toPlatformAuthorizationResponse(
    definition: PlatformDefinition,
    value: PlatformAuthorizationValue,
    updatedAt: Date | null
  ): PlatformAuthorizationResponse {
    const hasAppKey = Boolean(value.appKeyEncrypted);
    const hasAppSecret = Boolean(value.appSecretEncrypted);
    const hasAccessToken = Boolean(value.accessTokenEncrypted);
    const hasRefreshToken = Boolean(value.refreshTokenEncrypted);
    const businessApiOperations = this.normalizePlatformBusinessApiOperations(
      value.businessApiOperations
    );
    const businessApiRequiredOperations = this.getPlatformBusinessApiRequiredOperations();
    const businessApiMissingRequiredOperations =
      this.getMissingRequiredPlatformBusinessApiOperations(
        businessApiOperations,
        businessApiRequiredOperations
      );
    return {
      platform: definition.platform,
      displayName: definition.displayName,
      configured: hasAppKey || hasAppSecret || hasAccessToken || hasRefreshToken,
      authMode: this.parseAuthMode(value.authMode),
      apiAuthMode: this.parsePlatformApiAuthMode(value.apiAuthMode),
      apiPingMethod: this.parsePlatformApiPingMethod(value.apiPingMethod),
      apiPingUrl: value.apiPingUrl ?? null,
      businessApiMethod: this.parsePlatformBusinessApiMethod(value.businessApiMethod),
      businessApiUrl: value.businessApiUrl ?? null,
      businessApiSyncType: value.businessApiSyncType ?? null,
      businessApiOperations,
      businessApiOperationEvidence: [],
      businessApiRequiredOperations,
      businessApiMissingRequiredOperations,
      businessApiRequiredOperationCoveragePassed: businessApiMissingRequiredOperations.length === 0,
      apiSignatureMode: this.parsePlatformApiSignatureMode(value.apiSignatureMode),
      apiSignatureHeader: value.apiSignatureHeader ?? 'x-signature',
      apiTimestampHeader: value.apiTimestampHeader ?? 'x-timestamp',
      apiSignaturePayloadTemplate: value.apiSignaturePayloadTemplate ?? null,
      apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
        value.apiSignatureDigestEncoding
      ),
      callbackSignatureMode: this.parsePlatformApiSignatureMode(value.callbackSignatureMode),
      callbackSignatureLocation: this.parseCallbackSignatureLocation(
        value.callbackSignatureLocation
      ),
      callbackSignatureName: value.callbackSignatureName ?? 'x-oauth-signature',
      callbackTimestampName: value.callbackTimestampName ?? 'x-oauth-timestamp',
      hasAppKey,
      appKeyTail: value.appKeyTail ?? null,
      hasAppSecret,
      hasAccessToken,
      accessTokenTail: value.accessTokenTail ?? null,
      hasRefreshToken,
      refreshTokenTail: value.refreshTokenTail ?? null,
      tokenExpiresAt: value.tokenExpiresAt ?? null,
      shopName: value.shopName ?? null,
      scopes: this.normalizeStringArray(value.scopes),
      authorizationUrl: value.authorizationUrl ?? null,
      tokenUrl: value.tokenUrl ?? null,
      redirectUri: value.redirectUri ?? null,
      clientIdParam: value.clientIdParam ?? 'client_id',
      updatedAt
    };
  }

  private async withPlatformBusinessApiOperationEvidence(
    definition: PlatformDefinition,
    response: PlatformAuthorizationResponse,
    value: PlatformAuthorizationValue
  ): Promise<PlatformAuthorizationResponse> {
    return {
      ...response,
      businessApiOperationEvidence: await this.getPlatformBusinessApiOperationEvidence(
        definition.platform,
        response,
        value
      )
    };
  }

  private async getPlatformBusinessApiOperationEvidence(
    platform: string,
    authorization: PlatformAuthorizationResponse,
    value: PlatformAuthorizationValue
  ): Promise<PlatformBusinessApiOperationEvidenceResponse[]> {
    const operations = this.getPlatformBusinessApiEvidenceOperations(authorization, value);
    if (!operations.length) return [];
    const syncTypes = [...new Set(operations.map((operation) => operation.syncType))];
    const logs = await this.prisma.platformSyncLog.findMany({
      where: {
        platform,
        status: 'success',
        requestCount: { gt: 0 },
        syncType: { in: syncTypes },
        ...(authorization.updatedAt
          ? {
              OR: [
                { finishedAt: { gte: authorization.updatedAt } },
                { finishedAt: null, createdAt: { gte: authorization.updatedAt } }
              ]
            }
          : {})
      },
      take: 200,
      orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
    });

    return operations.map((operation) => {
      const latestLog =
        logs.find((log) =>
          this.isPlatformBusinessApiOperationEvidenceLog(log, operation, authorization.updatedAt)
        ) ?? null;
      const metadata = this.toObject(latestLog?.metadata);
      return {
        ...operation,
        verified: Boolean(latestLog),
        lastSuccessAt: latestLog?.finishedAt ?? latestLog?.createdAt ?? null,
        logId: latestLog?.id ?? null,
        httpStatus: this.getNullableNumber(metadata?.httpStatus),
        latencyMs: this.getNullableNumber(metadata?.latencyMs),
        requestCount: latestLog ? Math.max(0, latestLog.requestCount) : 0,
        idempotencyKeyTail: this.getNullableString(metadata?.idempotencyKeyTail),
        message: this.getNullableString(metadata?.responseMessage),
        responseSuccessEvidence: this.getPlatformBusinessApiResponseSuccessEvidenceMetadata(
          metadata?.responseSuccessEvidence
        )
      };
    });
  }

  private getPlatformBusinessApiEvidenceOperations(
    authorization: PlatformAuthorizationResponse,
    value: PlatformAuthorizationValue
  ): Array<
    Pick<
      PlatformBusinessApiOperationEvidenceResponse,
      | 'operationCode'
      | 'operationName'
      | 'operationSource'
      | 'syncType'
      | 'operationConfigFingerprint'
    >
  > {
    const operations: Array<
      Pick<
        PlatformBusinessApiOperationEvidenceResponse,
        | 'operationCode'
        | 'operationName'
        | 'operationSource'
        | 'syncType'
        | 'operationConfigFingerprint'
      >
    > = [];
    if (authorization.businessApiUrl) {
      const operation = this.buildDefaultPlatformBusinessApiOperation(value);
      operations.push({
        operationCode: operation.code,
        operationName: operation.name,
        operationSource: operation.source,
        syncType: operation.syncType,
        operationConfigFingerprint: this.getPlatformBusinessApiOperationConfigFingerprint(
          value,
          operation
        )
      });
    }
    for (const operation of authorization.businessApiOperations) {
      operations.push({
        operationCode: operation.code,
        operationName: operation.name,
        operationSource: 'operation',
        syncType: operation.syncType,
        operationConfigFingerprint: this.getPlatformBusinessApiOperationConfigFingerprint(value, {
          ...operation,
          source: 'operation'
        })
      });
    }
    return operations;
  }

  private getPlatformBusinessApiRequiredOperations() {
    const configuredOperations = (process.env.PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const sourceOperations = configuredOperations.length
      ? configuredOperations
      : PLATFORM_BUSINESS_API_DEFAULT_REQUIRED_OPERATIONS;
    return Array.from(
      new Set(
        sourceOperations.map((operation, index) =>
          this.normalizeCode(operation, `PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS[${index}]`)
        )
      )
    );
  }

  private getMissingRequiredPlatformBusinessApiOperations(
    operations: PlatformBusinessApiOperationResponse[],
    requiredOperations: string[]
  ) {
    const configuredCodes = new Set(operations.map((operation) => operation.code));
    return requiredOperations.filter((operation) => !configuredCodes.has(operation));
  }

  private isPlatformBusinessApiOperationEvidenceLog(
    log: Pick<
      PlatformSyncLog,
      'syncType' | 'status' | 'requestCount' | 'metadata' | 'finishedAt' | 'createdAt'
    >,
    operation: Pick<
      PlatformBusinessApiOperationEvidenceResponse,
      'operationCode' | 'operationSource' | 'syncType' | 'operationConfigFingerprint'
    >,
    authorizationUpdatedAt: Date | null
  ) {
    if (log.status !== 'success' || log.requestCount <= 0 || log.syncType !== operation.syncType) {
      return false;
    }
    if (authorizationUpdatedAt) {
      const logTime = log.finishedAt ?? log.createdAt;
      if (!logTime || logTime < authorizationUpdatedAt) return false;
    }
    const metadata = this.toObject(log.metadata);
    if (this.getNullableString(metadata?.action) !== 'platform_business_api') return false;
    if (metadata?.externalRequestSent !== true) return false;
    const httpStatus = this.getNullableNumber(metadata?.httpStatus);
    if (!this.isSuccessfulHttpStatus(httpStatus)) return false;
    if (
      !this.getPlatformBusinessApiResponseSuccessEvidenceMetadata(metadata?.responseSuccessEvidence)
    ) {
      return false;
    }
    if (
      this.getNullableString(metadata?.operationConfigFingerprint) !==
      operation.operationConfigFingerprint
    ) {
      return false;
    }
    const operationCode = this.getNullableString(metadata?.operationCode);
    if (operation.operationSource === 'default') {
      return operationCode === 'default' || operationCode === null;
    }
    return operationCode === operation.operationCode;
  }

  private isSuccessfulHttpStatus(status: number | null | undefined) {
    return typeof status === 'number' && status >= 200 && status < 300;
  }

  private getPlatformBusinessApiResponseSuccessEvidenceMetadata(
    value: unknown
  ): PlatformBusinessApiResponseSuccessEvidence | null {
    const data = this.toObject(value);
    if (!data) return null;
    const mode = this.getNullableString(data.mode);
    if (
      mode !== 'configured_success_path' &&
      mode !== 'configured_code_path' &&
      mode !== 'standard_field'
    ) {
      return null;
    }
    const field = this.getNullableString(data.field);
    const evidenceValue = this.getNullableString(data.value);
    if (!field || !evidenceValue) return null;
    return {
      mode,
      field,
      value: evidenceValue
    };
  }

  private resolveEncryptedField(
    existingValue: string | null | undefined,
    newValue: string | null | undefined,
    clearSecrets: boolean
  ) {
    if (clearSecrets) return null;
    if (newValue === undefined) return existingValue ?? null;
    return this.fieldEncryptionService.encrypt(newValue);
  }

  private resolveSecretTail(
    existingValue: string | null | undefined,
    newValue: string | null | undefined,
    clearSecrets: boolean
  ) {
    if (clearSecrets) return null;
    if (newValue === undefined) return existingValue ?? null;
    return this.getTail(newValue);
  }

  private parseAuthMode(value: unknown): 'oauth' | 'manual_token' | 'app_credentials' {
    if (value === undefined || value === null || value === '') return 'oauth';
    if (value === 'oauth' || value === 'manual_token' || value === 'app_credentials') return value;
    throw new BadRequestException('authMode is invalid');
  }

  private parsePlatformApiAuthMode(value: unknown): 'bearer' | 'x_api_key' | 'none' {
    if (value === undefined || value === null || value === '') return 'bearer';
    if (value === 'bearer' || value === 'x_api_key' || value === 'none') return value;
    throw new BadRequestException('apiAuthMode is invalid');
  }

  private parsePlatformApiPingMethod(value: unknown): 'GET' | 'POST' {
    if (value === undefined || value === null || value === '') return 'GET';
    if (value === 'GET' || value === 'POST') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toUpperCase();
      if (normalized === 'GET' || normalized === 'POST') return normalized;
    }
    throw new BadRequestException('apiPingMethod is invalid');
  }

  private parsePlatformBusinessApiMethod(
    value: unknown
  ): 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' {
    if (value === undefined || value === null || value === '') return 'POST';
    if (
      value === 'GET' ||
      value === 'POST' ||
      value === 'PUT' ||
      value === 'PATCH' ||
      value === 'DELETE'
    ) {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toUpperCase();
      if (
        normalized === 'GET' ||
        normalized === 'POST' ||
        normalized === 'PUT' ||
        normalized === 'PATCH' ||
        normalized === 'DELETE'
      ) {
        return normalized;
      }
    }
    throw new BadRequestException('businessApiMethod is invalid');
  }

  private normalizePlatformBusinessApiOperations(
    value: unknown
  ): PlatformBusinessApiOperationResponse[] {
    if (value === undefined || value === null || value === '') return [];
    if (!Array.isArray(value)) {
      throw new BadRequestException('businessApiOperations must be an array');
    }
    if (value.length > 20) {
      throw new BadRequestException('businessApiOperations supports at most 20 operations');
    }
    const seenCodes = new Set<string>();
    return value.map((item, index) => {
      const data = this.toObject(item);
      if (!data) {
        throw new BadRequestException(`businessApiOperations[${index}] must be an object`);
      }
      const code = this.normalizeCode(data.code, `businessApiOperations[${index}].code`);
      if (seenCodes.has(code)) {
        throw new BadRequestException(`businessApiOperations[${index}].code is duplicated`);
      }
      seenCodes.add(code);
      const method = this.parsePlatformBusinessApiMethod(data.method ?? 'POST');
      const url = this.normalizeUrlTemplate(data.url, `businessApiOperations[${index}].url`);
      const syncType = this.normalizeCode(
        data.syncType || code,
        `businessApiOperations[${index}].syncType`
      );
      return {
        code,
        name: this.normalizeNullableString(this.getNullableString(data.name)),
        method,
        url,
        syncType,
        idempotencyKeyTemplate: this.normalizeNullableIdempotencyKeyTemplate(
          data.idempotencyKeyTemplate,
          `businessApiOperations[${index}].idempotencyKeyTemplate`
        ),
        payloadTemplate:
          data.payloadTemplate === undefined || data.payloadTemplate === null
            ? null
            : this.toNullableJson(data.payloadTemplate),
        requestHeadersTemplate:
          data.requestHeadersTemplate === undefined || data.requestHeadersTemplate === null
            ? null
            : this.normalizePlatformBusinessApiRequestHeadersTemplate(
                data.requestHeadersTemplate,
                `businessApiOperations[${index}].requestHeadersTemplate`
              ),
        responseSuccessPath: this.normalizeNullableBusinessApiPath(
          data.responseSuccessPath,
          `businessApiOperations[${index}].responseSuccessPath`
        ),
        responseSuccessValues: this.normalizeStringArray(data.responseSuccessValues),
        responseFailureValues: this.normalizeStringArray(data.responseFailureValues),
        responseCodePath: this.normalizeNullableBusinessApiPath(
          data.responseCodePath,
          `businessApiOperations[${index}].responseCodePath`
        ),
        responseSuccessCodes: this.normalizeStringArray(data.responseSuccessCodes),
        responseFailureCodes: this.normalizeStringArray(data.responseFailureCodes),
        responseMessagePath: this.normalizeNullableBusinessApiPath(
          data.responseMessagePath,
          `businessApiOperations[${index}].responseMessagePath`
        )
      };
    });
  }

  private normalizeNullableBusinessApiPath(value: unknown, field: string) {
    const normalized = this.getNullableString(value);
    if (!normalized) return null;
    if (!/^[a-zA-Z0-9_.-]+$/.test(normalized)) {
      throw new BadRequestException(`${field} format is invalid`);
    }
    return normalized;
  }

  private normalizePlatformBusinessApiRequestHeadersTemplate(value: unknown, field: string) {
    const data = this.toObject(value);
    if (!data) {
      throw new BadRequestException(`${field} must be an object`);
    }
    const entries = Object.entries(data);
    if (entries.length > 30) {
      throw new BadRequestException(`${field} supports at most 30 headers`);
    }
    return Object.fromEntries(
      entries.map(([rawName, rawValue]) => {
        const name = this.normalizeBusinessApiRequestHeaderName(rawName, `${field}.${rawName}`);
        if (
          rawValue === undefined ||
          rawValue === null ||
          (typeof rawValue === 'string' && !rawValue.trim())
        ) {
          throw new BadRequestException(`${field}.${rawName} is required`);
        }
        if (
          typeof rawValue !== 'string' &&
          typeof rawValue !== 'number' &&
          typeof rawValue !== 'boolean'
        ) {
          throw new BadRequestException(`${field}.${rawName} must be a scalar value`);
        }
        return [name, rawValue];
      })
    );
  }

  private normalizeBusinessApiRequestHeaderName(value: unknown, field: string) {
    const name = this.normalizeNullableHeaderName(value, field);
    if (!name) throw new BadRequestException(`${field} is required`);
    if (PLATFORM_BUSINESS_API_FORBIDDEN_REQUEST_HEADERS.has(name)) {
      throw new BadRequestException(`${field} is not allowed`);
    }
    return name;
  }

  private resolvePlatformBusinessApiOperation(
    value: PlatformAuthorizationValue,
    requestedOperation: string | null | undefined
  ): (PlatformBusinessApiOperationResponse & { source: 'default' | 'operation' }) | null {
    const operations = this.normalizePlatformBusinessApiOperations(value.businessApiOperations);
    const requestedCode = this.normalizeNullableCode(requestedOperation, 'operation');
    if (requestedCode) {
      if (requestedCode === 'default' && value.businessApiUrl) {
        return this.buildDefaultPlatformBusinessApiOperation(value);
      }
      const operation = operations.find((item) => item.code === requestedCode);
      return operation ? { ...operation, source: 'operation' } : null;
    }
    if (value.businessApiUrl) {
      return this.buildDefaultPlatformBusinessApiOperation(value);
    }
    return operations[0] ? { ...operations[0], source: 'operation' } : null;
  }

  private buildDefaultPlatformBusinessApiOperation(
    value: PlatformAuthorizationValue
  ): PlatformBusinessApiOperationResponse & { source: 'default' } {
    return {
      code: 'default',
      name: '默认业务 API',
      method: this.parsePlatformBusinessApiMethod(value.businessApiMethod),
      url: this.normalizeUrl(value.businessApiUrl, 'businessApiUrl'),
      syncType: this.normalizeCode(
        value.businessApiSyncType || 'platform_business_api',
        'businessApiSyncType'
      ),
      idempotencyKeyTemplate: null,
      payloadTemplate: null,
      requestHeadersTemplate: null,
      responseSuccessPath: null,
      responseSuccessValues: [],
      responseFailureValues: [],
      responseCodePath: null,
      responseSuccessCodes: [],
      responseFailureCodes: [],
      responseMessagePath: null,
      source: 'default'
    };
  }

  private parsePlatformApiSignatureMode(value: unknown): 'none' | 'hmac_sha256' {
    if (value === undefined || value === null || value === '') return 'none';
    if (value === 'none' || value === 'hmac_sha256') return value;
    throw new BadRequestException('apiSignatureMode is invalid');
  }

  private parsePlatformApiSignatureDigestEncoding(value: unknown): 'hex' | 'base64' {
    if (value === undefined || value === null || value === '') return 'hex';
    if (value === 'hex' || value === 'base64') return value;
    throw new BadRequestException('apiSignatureDigestEncoding is invalid');
  }

  private normalizeNullableSignaturePayloadTemplate(value: unknown, field: string) {
    const normalized = this.getNullableString(value);
    if (!normalized) return null;
    if (normalized.length > 2000) {
      throw new BadRequestException(`${field} supports at most 2000 characters`);
    }
    return normalized;
  }

  private normalizeNullableIdempotencyKeyTemplate(value: unknown, field: string) {
    const normalized = this.getNullableString(value);
    if (!normalized) return null;
    if (normalized.length > 500) {
      throw new BadRequestException(`${field} supports at most 500 characters`);
    }
    return normalized;
  }

  private parseCallbackSignatureLocation(value: unknown): 'header' | 'query' {
    if (value === undefined || value === null || value === '') return 'header';
    if (value === 'header' || value === 'query') return value;
    throw new BadRequestException('callbackSignatureLocation is invalid');
  }

  private normalizeNullableHeaderName(value: unknown, field: string) {
    const normalized = typeof value === 'string' ? value.trim() : '';
    if (!normalized) return null;
    if (!/^[a-zA-Z0-9!#$%&'*+.^_`|~-]+$/.test(normalized)) {
      throw new BadRequestException(`${field} format is invalid`);
    }
    return normalized.toLowerCase();
  }

  private parseOptionalDate(value: unknown, field: string) {
    if (value === undefined || value === null || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value !== 'string') throw new BadRequestException(`${field} is invalid`);
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new BadRequestException(`${field} is invalid`);
    return date;
  }

  private normalizeNullableUrl(value: string | null | undefined, field: string) {
    const normalized = this.normalizeNullableString(value);
    return normalized ? this.normalizeUrl(normalized, field) : null;
  }

  private normalizeUrlTemplate(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
    const normalized = value.trim();
    this.assertUrlTemplateHasStaticOrigin(normalized, field);
    this.normalizeUrl(this.getUrlTemplateValidationUrl(normalized), field);
    return normalized;
  }

  private assertUrlTemplateHasStaticOrigin(value: string, field: string) {
    const firstTemplateIndex = value.indexOf('{{');
    if (firstTemplateIndex === -1) return;
    const schemeSeparatorIndex = value.indexOf('://');
    const authorityStartIndex = schemeSeparatorIndex === -1 ? 0 : schemeSeparatorIndex + 3;
    const pathStartOffset = value.slice(authorityStartIndex).search(/[/?#]/);
    const pathStartIndex =
      pathStartOffset === -1 ? value.length : authorityStartIndex + pathStartOffset;
    if (firstTemplateIndex < pathStartIndex) {
      throw new BadRequestException(`${field} cannot template protocol, host, or origin`);
    }
  }

  private getUrlTemplateValidationUrl(value: string) {
    return value.replace(/{{\s*[a-zA-Z0-9_.-]+\s*}}/g, 'template-value');
  }

  private normalizeUrl(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
    try {
      return new URL(value.trim()).toString();
    } catch {
      throw new BadRequestException(`${field} must be a valid URL`);
    }
  }

  private getPlatformExecutionUrlBlockReason(value: string, label: string) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return `${label} 格式无效，不能执行真实平台接口`;
    }
    const host = url.hostname.toLowerCase();
    const isPlaceholderHost =
      PLATFORM_PLACEHOLDER_HOSTS.has(host) ||
      [...PLATFORM_PLACEHOLDER_HOSTS].some((placeholderHost) =>
        host.endsWith(`.${placeholderHost}`)
      );
    if (isPlaceholderHost) {
      return `${label} 仍是示例占位 URL（${host}），请按平台文档改成真实接口地址后再执行`;
    }
    return null;
  }

  private normalizeOAuthParamName(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
    const normalized = value.trim();
    if (!/^[a-zA-Z0-9_.:-]+$/.test(normalized)) {
      throw new BadRequestException(`${field} format is invalid`);
    }
    return normalized;
  }

  private getDefaultOAuthRedirectUri(platform: string) {
    const publicUrl =
      process.env.APP_PUBLIC_URL || `http://localhost:${process.env.APP_PORT ?? 3000}`;
    return new URL(`/api/ops/platforms/${platform}/oauth/callback`, publicUrl).toString();
  }

  private getPlatformOAuthStateParameterKey(platform: string, stateHash: string) {
    return `${PLATFORM_OAUTH_STATE_PARAMETER_PREFIX}${platform}_${stateHash.slice(0, 64)}`;
  }

  private hashRequired(value: string, field: string) {
    const hash = this.fieldEncryptionService.hash(value);
    if (!hash) throw new BadRequestException(`${field} is required`);
    return hash;
  }

  private normalizeStringArray(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private parseJsonStringArrayEnvSafe(value: string | undefined, fallback: string[] = []) {
    const normalized = this.normalizeNullableString(value);
    if (!normalized) {
      return { ok: true, args: [...fallback], errorMessage: null };
    }

    try {
      const parsed = JSON.parse(normalized) as unknown;
      if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
        return { ok: false, args: [], errorMessage: 'value is not a JSON string array' };
      }

      return {
        ok: true,
        args: parsed.map((item) => item.trim()).filter(Boolean),
        errorMessage: null
      };
    } catch (error) {
      return {
        ok: false,
        args: [],
        errorMessage: error instanceof Error ? error.message : 'invalid JSON'
      };
    }
  }

  private getNullableString(value: unknown) {
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private getValueAtPath(value: unknown, path: string): unknown {
    if (!path) return value;
    let current: unknown = value;
    for (const segment of path.split('.')) {
      if (!segment) return undefined;
      if (Array.isArray(current) && /^\d+$/.test(segment)) {
        current = current[Number(segment)];
        continue;
      }
      const data = this.toObject(current);
      if (!data || !(segment in data)) return undefined;
      current = data[segment];
    }
    return current;
  }

  private getTail(value: string | null | undefined) {
    if (!value) return null;
    return value.slice(-4);
  }

  private async getPlatformTestResult(
    platform: string,
    operator?: AuthenticatedUser
  ): Promise<{
    status: PlatformSyncLogStatus;
    healthStatus: OpsHealthStatus;
    message: string;
    errorMessage: string | null;
    requestCount?: number;
    metadata?: Record<string, unknown>;
  }> {
    const definition = this.getPlatformDefinition(platform);
    if (definition.platform === 'file-storage') {
      const storage = await this.fileStorageStatus();
      return {
        status: storage.status === 'normal' ? 'success' : 'failed',
        healthStatus: storage.status,
        message: storage.message,
        errorMessage: storage.status === 'normal' ? null : storage.message,
        requestCount: 0,
        metadata: {
          action: 'internal_component_check',
          component: 'file-storage',
          externalRequestSent: false
        }
      };
    }
    if (definition.platform === 'automation-service') {
      const worker = await this.automationWorkers();
      return {
        status: worker.status === 'normal' ? 'success' : 'failed',
        healthStatus: worker.status,
        message: worker.message,
        errorMessage: worker.status === 'normal' ? null : worker.message,
        requestCount: 0,
        metadata: {
          action: 'internal_component_check',
          component: 'automation-service',
          externalRequestSent: false
        }
      };
    }
    if (definition.platform === 'telegram') {
      if (await this.platformHasApiPingUrl(definition)) {
        return this.testConfiguredPlatformApi(definition, operator);
      }
      const enabledConfig = await this.prisma.telegramConfig.count({
        where: { enabled: true, deletedAt: null }
      });
      const ok = enabledConfig > 0;
      const message = ok
        ? 'Telegram 已启用配置，但平台连接检查未发送 Telegram API；请在通知中心执行 Telegram 真实发送测试，或配置真实 Ping URL 后再检查。'
        : '未启用 Telegram 配置';
      return {
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        requestCount: 0,
        metadata: {
          action: 'telegram_config_check',
          supported: false,
          reason: ok ? 'telegram_real_test_required' : 'telegram_config_not_enabled',
          telegramConfigEnabled: ok,
          realTelegramApiSent: false,
          externalRequestSent: false
        }
      };
    }
    return this.testConfiguredPlatformApi(definition, operator);
  }

  private async testConfiguredPlatformApi(
    definition: PlatformDefinition,
    operator?: AuthenticatedUser
  ): Promise<PlatformApiPingResult> {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    let value = this.normalizePlatformAuthorizationValue(parameter?.value);
    if (!value.apiPingUrl) {
      const message = `${definition.displayName} 真实平台 Ping URL 未配置；当前只能保存授权参数，不能证明订单、发货或退款 API 已接通`;
      return {
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          action: 'platform_api_ping',
          supported: false,
          reason: 'api_ping_url_not_configured',
          externalRequestSent: false
        }
      };
    }

    const apiPingUrl = this.normalizeUrl(value.apiPingUrl, 'apiPingUrl');
    const apiAuthMode = this.parsePlatformApiAuthMode(value.apiAuthMode);
    const apiPingMethod = this.parsePlatformApiPingMethod(value.apiPingMethod);
    const apiSignatureMode = this.parsePlatformApiSignatureMode(value.apiSignatureMode);
    const blockedUrlReason = this.getPlatformExecutionUrlBlockReason(apiPingUrl, '平台 Ping URL');
    if (blockedUrlReason) {
      const message = `${definition.displayName} 真实平台 Ping 已拦截：${blockedUrlReason}`;
      return {
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          action: 'platform_api_ping',
          supported: false,
          reason: 'placeholder_api_ping_url',
          apiPingHost: this.getUrlHost(apiPingUrl),
          apiPingMethod,
          apiAuthMode,
          apiSignatureMode,
          autoRefreshAttempted: false,
          autoRefreshStatus: 'skipped',
          externalRequestSent: false
        }
      };
    }

    const refresh = await this.refreshPlatformAccessTokenIfNeeded(definition, value, operator);
    if (refresh.status === 'failed') {
      const message = `${definition.displayName} Token 自动刷新失败，未执行平台 Ping：${refresh.message}`;
      return {
        status: 'failed',
        healthStatus: 'error',
        message,
        errorMessage: message,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          action: 'platform_api_ping',
          supported: true,
          autoRefreshAttempted: true,
          autoRefreshStatus: 'failed',
          externalRequestSent: false
        }
      };
    }
    value = refresh.value;

    const appKey = this.fieldEncryptionService.decrypt(value.appKeyEncrypted);
    const accessToken = this.fieldEncryptionService.decrypt(value.accessTokenEncrypted);
    const appSecret = this.fieldEncryptionService.decrypt(value.appSecretEncrypted);
    if (apiAuthMode !== 'none' && !accessToken) {
      const message = `${definition.displayName} Access Token 未配置，无法执行真实平台 Ping`;
      return {
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          action: 'platform_api_ping',
          supported: true,
          apiAuthMode,
          apiPingMethod,
          apiSignatureMode,
          autoRefreshAttempted: refresh.attempted,
          autoRefreshStatus: refresh.status,
          externalRequestSent: false
        }
      };
    }
    if (apiSignatureMode === 'hmac_sha256' && !appSecret) {
      const message = `${definition.displayName} App Secret 未配置，无法执行 HMAC 签名平台 Ping`;
      return {
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          action: 'platform_api_ping',
          supported: true,
          apiAuthMode,
          apiPingMethod,
          apiSignatureMode,
          autoRefreshAttempted: refresh.attempted,
          autoRefreshStatus: refresh.status,
          externalRequestSent: false
        }
      };
    }

    const headers: Record<string, string> = {
      accept: 'application/json'
    };
    let requestBody: string | undefined;
    if (apiAuthMode === 'bearer' && accessToken) {
      headers.authorization = `Bearer ${accessToken}`;
    }
    if (apiAuthMode === 'x_api_key' && accessToken) {
      headers['x-api-key'] = accessToken;
    }
    const requestInit: RequestInit = {
      method: apiPingMethod,
      headers,
      signal: AbortSignal.timeout(PLATFORM_API_PING_TIMEOUT_MS)
    };
    if (apiPingMethod === 'POST') {
      headers['content-type'] = 'application/json';
      requestBody = JSON.stringify({
        action: 'ping',
        platform: definition.platform,
        checkedAt: new Date().toISOString()
      });
      requestInit.body = requestBody;
    }
    if (apiSignatureMode === 'hmac_sha256' && appSecret) {
      try {
        this.applyPlatformApiSignatureHeaders({
          headers,
          method: apiPingMethod,
          url: apiPingUrl,
          body: requestBody ?? '',
          secret: appSecret,
          signatureHeader: value.apiSignatureHeader ?? 'x-signature',
          timestampHeader: value.apiTimestampHeader ?? 'x-timestamp',
          payloadTemplate: value.apiSignaturePayloadTemplate ?? null,
          digestEncoding: this.parsePlatformApiSignatureDigestEncoding(
            value.apiSignatureDigestEncoding
          ),
          context: {
            platform: definition.platform,
            operation: null,
            syncType: 'platform_api_ping',
            appKey,
            accessToken,
            shopName: value.shopName ?? null
          }
        });
      } catch (error) {
        const message = `${definition.displayName} 平台 Ping 签名模板配置错误，未执行真实请求：${this.getSafeErrorMessage(
          error,
          'platform API signature failed'
        )}`;
        return {
          status: 'failed',
          healthStatus: 'warning',
          message,
          errorMessage: message,
          latencyMs: null,
          requestCount: 0,
          metadata: {
            action: 'platform_api_ping',
            supported: true,
            reason: 'api_signature_template_invalid',
            apiPingHost: this.getUrlHost(apiPingUrl),
            apiPingMethod,
            apiAuthMode,
            apiSignatureMode,
            apiSignatureApplied: false,
            apiSignaturePayloadTemplateConfigured: Boolean(value.apiSignaturePayloadTemplate),
            apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
              value.apiSignatureDigestEncoding
            ),
            autoRefreshAttempted: refresh.attempted,
            autoRefreshStatus: refresh.status,
            externalRequestSent: false
          }
        };
      }
    }

    const startedAt = Date.now();
    try {
      const response = await fetch(apiPingUrl, requestInit);
      const latencyMs = Date.now() - startedAt;
      const responseText = await response.text();
      const payload = this.parsePlatformApiPingPayload(
        responseText,
        response.headers.get('content-type')
      );
      const endpointPayload = this.toObject(payload) ?? {};
      const endpointFailure = this.getPlatformApiFailureMessage(payload);
      const httpFailure = response.ok
        ? null
        : this.getOAuthEndpointErrorMessage(endpointPayload) || `HTTP ${response.status}`;
      const failureMessage = httpFailure ?? endpointFailure;
      const metadata = {
        action: 'platform_api_ping',
        supported: true,
        apiPingHost: this.getUrlHost(apiPingUrl),
        apiPingMethod,
        apiAuthMode,
        apiSignatureMode,
        apiSignatureApplied: apiSignatureMode !== 'none',
        apiSignaturePayloadTemplateConfigured: Boolean(value.apiSignaturePayloadTemplate),
        apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
          value.apiSignatureDigestEncoding
        ),
        httpStatus: response.status,
        latencyMs,
        autoRefreshAttempted: refresh.attempted,
        autoRefreshStatus: refresh.status,
        externalRequestSent: true,
        responseStatus: this.getNullableString(this.toObject(payload)?.status)
      };
      if (failureMessage) {
        const message = `${definition.displayName} 真实平台 Ping 失败：${failureMessage}`;
        return {
          status: 'failed',
          healthStatus: 'error',
          message,
          errorMessage: message,
          latencyMs,
          requestCount: 1,
          metadata
        };
      }

      return {
        status: 'success',
        healthStatus: 'normal',
        message: `${definition.displayName} 真实平台 Ping 成功（${response.status}，${latencyMs}ms）`,
        errorMessage: null,
        latencyMs,
        requestCount: 1,
        metadata
      };
    } catch (error) {
      const message = `${definition.displayName} 真实平台 Ping 失败：${this.getSafeErrorMessage(
        error,
        'platform API ping failed'
      )}`;
      return {
        status: 'failed',
        healthStatus: 'error',
        message,
        errorMessage: message,
        latencyMs: null,
        requestCount: 1,
        metadata: {
          action: 'platform_api_ping',
          supported: true,
          apiPingHost: this.getUrlHost(apiPingUrl),
          apiPingMethod,
          apiAuthMode,
          apiSignatureMode,
          apiSignatureApplied: apiSignatureMode !== 'none',
          apiSignaturePayloadTemplateConfigured: Boolean(value.apiSignaturePayloadTemplate),
          apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
            value.apiSignatureDigestEncoding
          ),
          autoRefreshAttempted: refresh.attempted,
          autoRefreshStatus: refresh.status,
          externalRequestSent: true
        }
      };
    }
  }

  private async callConfiguredPlatformBusinessApi(
    definition: PlatformDefinition,
    dto: PlatformBusinessApiInput,
    operator?: AuthenticatedUser
  ): Promise<{
    operation: string | null;
    syncType: string;
    status: PlatformSyncLogStatus;
    healthStatus: OpsHealthStatus;
    message: string;
    errorMessage: string | null;
    httpStatus: number | null;
    latencyMs: number | null;
    requestCount?: number;
    metadata: Record<string, unknown>;
  }> {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    let value = this.normalizePlatformAuthorizationValue(parameter?.value);
    const operation = this.resolvePlatformBusinessApiOperation(value, dto.operation);
    const syncType = operation
      ? operation.syncType
      : this.normalizeCode(dto.syncType || 'platform_business_api', 'syncType');
    const initialOperationConfigFingerprint = operation
      ? this.getPlatformBusinessApiOperationConfigFingerprint(value, operation)
      : null;
    const baseMetadata = {
      action: 'platform_business_api',
      operationCode: operation?.code ?? null,
      operationSource: operation?.source ?? null,
      operationConfigFingerprint: initialOperationConfigFingerprint,
      syncType,
      externalRequestSent: false
    };
    if (!operation) {
      const operationCode = this.getNullableString(dto.operation);
      const message = operationCode
        ? `${definition.displayName} 业务 API 操作 ${operationCode} 未配置，不能执行真实平台接口`
        : `${definition.displayName} 业务 API URL 未配置或操作模板未配置，不能执行真实订单、发货或退款接口`;
      return {
        operation: operationCode ?? null,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...baseMetadata,
          supported: false,
          reason: operationCode
            ? 'business_api_operation_not_configured'
            : 'business_api_url_not_configured'
        }
      };
    }

    const businessApiUrlTemplate = operation.url;
    const businessApiMethod = operation.method;
    const businessApiUrlForBlock = this.getUrlTemplateValidationUrl(businessApiUrlTemplate);
    const blockedUrlReason = this.getPlatformExecutionUrlBlockReason(
      businessApiUrlForBlock,
      '业务 API URL'
    );
    if (blockedUrlReason) {
      const message = `${definition.displayName} 业务 API 调用已拦截：${blockedUrlReason}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...baseMetadata,
          supported: false,
          reason: 'placeholder_business_api_url',
          businessApiHost: this.getUrlHost(businessApiUrlForBlock),
          businessApiMethod,
          autoRefreshAttempted: false,
          autoRefreshStatus: 'skipped'
        }
      };
    }

    const payloadObject =
      dto.payload === undefined || dto.payload === null ? {} : this.toObject(dto.payload);
    if (!payloadObject) {
      throw new BadRequestException('payload must be an object');
    }
    const payloadKeys = Object.keys(payloadObject).slice(0, 20);
    const templateContext = {
      payload: payloadObject,
      metadata: this.toObject(dto.metadata) ?? {},
      platform: definition.platform,
      operation: operation.code,
      syncType,
      now: new Date().toISOString()
    };
    const missingTemplatePaths = this.getPlatformBusinessApiTemplateMissingValues(
      operation.payloadTemplate,
      templateContext
    );
    if (missingTemplatePaths.length) {
      const message = `${definition.displayName} 业务 API 模板缺少必填数据：${missingTemplatePaths.join(
        ', '
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...baseMetadata,
          supported: true,
          reason: 'business_api_template_missing_values',
          businessApiHost: this.getUrlHost(businessApiUrlForBlock),
          businessApiMethod,
          autoRefreshAttempted: false,
          autoRefreshStatus: 'skipped',
          payloadKeys,
          payloadTemplateApplied: operation.payloadTemplate !== null,
          missingTemplatePaths: missingTemplatePaths.slice(0, 20)
        }
      };
    }
    const requestPayload = this.buildPlatformBusinessApiRequestPayload(operation, templateContext);
    const requestPayloadKeys = this.toObject(requestPayload)
      ? Object.keys(this.toObject(requestPayload) ?? {}).slice(0, 20)
      : [];
    const idempotencyMissingPaths = this.getPlatformBusinessApiTemplateMissingValues(
      operation.idempotencyKeyTemplate,
      templateContext
    );
    if (idempotencyMissingPaths.length) {
      const message = `${definition.displayName} 业务 API 幂等键模板缺少必填数据：${idempotencyMissingPaths.join(
        ', '
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          ...baseMetadata,
          supported: true,
          reason: 'business_api_idempotency_template_missing_values',
          businessApiHost: this.getUrlHost(businessApiUrlForBlock),
          businessApiMethod,
          autoRefreshAttempted: false,
          autoRefreshStatus: 'skipped',
          payloadKeys,
          requestPayloadKeys,
          payloadTemplateApplied: operation.payloadTemplate !== null,
          idempotencyKeyTemplateConfigured: Boolean(operation.idempotencyKeyTemplate),
          missingIdempotencyTemplatePaths: idempotencyMissingPaths.slice(0, 20)
        }
      };
    }
    let idempotency: { idempotencyKeyHash: string; idempotencyKeyTail: string | null } | null;
    try {
      idempotency = this.buildPlatformBusinessApiIdempotencyMetadata(
        this.resolvePlatformBusinessApiIdempotencyKey(operation, dto, templateContext)
      );
    } catch (error) {
      const message = `${definition.displayName} 业务 API 幂等键模板配置错误，未执行真实请求：${this.getSafeErrorMessage(
        error,
        'platform business API idempotency key failed'
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        requestCount: 0,
        metadata: {
          ...baseMetadata,
          supported: true,
          reason: 'business_api_idempotency_template_invalid',
          businessApiHost: this.getUrlHost(businessApiUrlForBlock),
          businessApiMethod,
          autoRefreshAttempted: false,
          autoRefreshStatus: 'skipped',
          payloadKeys,
          requestPayloadKeys,
          payloadTemplateApplied: operation.payloadTemplate !== null,
          idempotencyKeyTemplateConfigured: Boolean(operation.idempotencyKeyTemplate)
        }
      };
    }
    if (idempotency) {
      const previousSuccessLog = await this.findSuccessfulPlatformBusinessApiIdempotencyLog({
        platform: definition.platform,
        syncType,
        operationCode: operation.code,
        idempotencyKeyHash: idempotency.idempotencyKeyHash
      });
      if (previousSuccessLog?.status === 'success') {
        const message = `${definition.displayName} 业务 API 重复请求已拦截：同一幂等键已有成功日志 ${previousSuccessLog.id}，未再次请求外部平台；如需重新联调，请更换测试订单或幂等键`;
        return {
          operation: operation.code,
          syncType,
          status: 'failed',
          healthStatus: 'warning',
          message,
          errorMessage: message,
          httpStatus: null,
          latencyMs: null,
          requestCount: 0,
          metadata: {
            ...baseMetadata,
            supported: true,
            reason: 'business_api_idempotency_duplicate_success',
            externalRequestSent: false,
            businessApiHost: this.getUrlHost(businessApiUrlForBlock),
            businessApiMethod,
            autoRefreshAttempted: false,
            autoRefreshStatus: 'skipped',
            payloadKeys,
            requestPayloadKeys,
            payloadTemplateApplied: operation.payloadTemplate !== null,
            idempotencyKeyTemplateConfigured: Boolean(operation.idempotencyKeyTemplate),
            ...idempotency,
            previousSuccessLogId: previousSuccessLog.id,
            previousSuccessAt:
              previousSuccessLog.finishedAt?.toISOString() ??
              previousSuccessLog.createdAt?.toISOString() ??
              null
          }
        };
      }
    }

    const refresh = await this.refreshPlatformAccessTokenIfNeeded(definition, value, operator);
    if (refresh.status === 'failed') {
      const message = `${definition.displayName} Token 自动刷新失败，未执行业务 API：${refresh.message}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'error',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...baseMetadata,
          supported: true,
          autoRefreshAttempted: true,
          autoRefreshStatus: 'failed'
        }
      };
    }
    value = refresh.value;

    const apiAuthMode = this.parsePlatformApiAuthMode(value.apiAuthMode);
    const apiSignatureMode = this.parsePlatformApiSignatureMode(value.apiSignatureMode);
    const appKey = this.fieldEncryptionService.decrypt(value.appKeyEncrypted);
    const accessToken = this.fieldEncryptionService.decrypt(value.accessTokenEncrypted);
    const appSecret = this.fieldEncryptionService.decrypt(value.appSecretEncrypted);
    const requestTemplateContext: PlatformBusinessApiTemplateContext = {
      ...templateContext,
      appKey,
      accessToken,
      shopName: value.shopName ?? null
    };
    const requestHeaderNames = operation.requestHeadersTemplate
      ? Object.keys(operation.requestHeadersTemplate).slice(0, 30)
      : [];
    const businessApiHost = this.getUrlHost(businessApiUrlForBlock);
    const operationConfigFingerprint = this.getPlatformBusinessApiOperationConfigFingerprint(
      value,
      operation
    );
    const commonMetadata = {
      ...baseMetadata,
      operationConfigFingerprint,
      supported: true,
      businessApiHost,
      businessApiMethod,
      apiAuthMode,
      apiSignatureMode,
      apiSignatureApplied: apiSignatureMode === 'hmac_sha256' && Boolean(appSecret),
      apiSignaturePayloadTemplateConfigured: Boolean(value.apiSignaturePayloadTemplate),
      apiSignatureDigestEncoding: this.parsePlatformApiSignatureDigestEncoding(
        value.apiSignatureDigestEncoding
      ),
      autoRefreshAttempted: refresh.attempted,
      autoRefreshStatus: refresh.status,
      payloadKeys,
      requestPayloadKeys,
      payloadTemplateApplied: operation.payloadTemplate !== null,
      idempotencyKeyTemplateConfigured: Boolean(operation.idempotencyKeyTemplate),
      ...(idempotency ?? {}),
      requestHeadersTemplateApplied: operation.requestHeadersTemplate !== null,
      requestHeaderNames
    };
    if (apiAuthMode !== 'none' && !accessToken) {
      const message = `${definition.displayName} Access Token 未配置，无法执行真实业务 API`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: commonMetadata
      };
    }
    if (apiSignatureMode === 'hmac_sha256' && !appSecret) {
      const message = `${definition.displayName} App Secret 未配置，无法执行 HMAC 签名业务 API`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: commonMetadata
      };
    }
    const missingHeaderTemplatePaths = this.getPlatformBusinessApiTemplateMissingValues(
      operation.requestHeadersTemplate,
      requestTemplateContext
    );
    if (missingHeaderTemplatePaths.length) {
      const message = `${definition.displayName} 业务 API 请求头模板缺少必填数据：${missingHeaderTemplatePaths.join(
        ', '
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...commonMetadata,
          reason: 'business_api_header_template_missing_values',
          missingHeaderTemplatePaths: missingHeaderTemplatePaths.slice(0, 20)
        }
      };
    }
    const missingUrlTemplatePaths = this.getPlatformBusinessApiTemplateMissingValues(
      businessApiUrlTemplate,
      requestTemplateContext
    );
    if (missingUrlTemplatePaths.length) {
      const message = `${definition.displayName} 业务 API URL 模板缺少必填数据：${missingUrlTemplatePaths.join(
        ', '
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...commonMetadata,
          reason: 'business_api_url_template_missing_values',
          missingUrlTemplatePaths: missingUrlTemplatePaths.slice(0, 20)
        }
      };
    }
    let renderedBusinessApiUrl: string;
    try {
      renderedBusinessApiUrl = this.renderPlatformBusinessApiUrlTemplate(
        businessApiUrlTemplate,
        requestTemplateContext
      );
    } catch (error) {
      const message = `${definition.displayName} 业务 API URL 模板配置错误，未执行真实请求：${this.getSafeErrorMessage(
        error,
        'platform business API URL failed'
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...commonMetadata,
          reason: 'business_api_url_template_invalid'
        }
      };
    }

    const headers: Record<string, string> = {
      accept: 'application/json'
    };
    if (apiAuthMode === 'bearer' && accessToken) {
      headers.authorization = `Bearer ${accessToken}`;
    }
    if (apiAuthMode === 'x_api_key' && accessToken) {
      headers['x-api-key'] = accessToken;
    }
    const requestInit: RequestInit = {
      method: businessApiMethod,
      headers,
      signal: AbortSignal.timeout(PLATFORM_BUSINESS_API_TIMEOUT_MS)
    };
    const requestBody = businessApiMethod === 'GET' ? '' : JSON.stringify(requestPayload);
    const requestUrl =
      businessApiMethod === 'GET'
        ? this.buildPlatformBusinessApiGetUrl(renderedBusinessApiUrl, requestPayload)
        : renderedBusinessApiUrl;
    if (businessApiMethod !== 'GET') {
      headers['content-type'] = 'application/json';
      requestInit.body = requestBody;
    }
    try {
      Object.assign(
        headers,
        this.buildPlatformBusinessApiRequestHeaders(operation, requestTemplateContext)
      );
    } catch (error) {
      const message = `${definition.displayName} 业务 API 请求头模板配置错误，未执行真实请求：${this.getSafeErrorMessage(
        error,
        'platform business API request headers failed'
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'warning',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        metadata: {
          ...commonMetadata,
          reason: 'business_api_header_template_invalid'
        }
      };
    }
    if (apiSignatureMode === 'hmac_sha256' && appSecret) {
      try {
        this.applyPlatformApiSignatureHeaders({
          headers,
          method: businessApiMethod,
          url: requestUrl,
          body: requestBody,
          secret: appSecret,
          signatureHeader: value.apiSignatureHeader ?? 'x-signature',
          timestampHeader: value.apiTimestampHeader ?? 'x-timestamp',
          payloadTemplate: value.apiSignaturePayloadTemplate ?? null,
          digestEncoding: this.parsePlatformApiSignatureDigestEncoding(
            value.apiSignatureDigestEncoding
          ),
          context: {
            platform: definition.platform,
            operation: operation.code,
            syncType,
            appKey,
            accessToken,
            shopName: value.shopName ?? null
          }
        });
      } catch (error) {
        const message = `${definition.displayName} 业务 API 签名模板配置错误，未执行真实请求：${this.getSafeErrorMessage(
          error,
          'platform business API signature failed'
        )}`;
        return {
          operation: operation.code,
          syncType,
          status: 'failed',
          healthStatus: 'warning',
          message,
          errorMessage: message,
          httpStatus: null,
          latencyMs: null,
          metadata: {
            ...commonMetadata,
            reason: 'api_signature_template_invalid',
            apiSignatureApplied: false
          }
        };
      }
    }

    const startedAt = Date.now();
    try {
      const response = await fetch(requestUrl, requestInit);
      const latencyMs = Date.now() - startedAt;
      const responseText = await response.text();
      const payload = this.parsePlatformApiPingPayload(
        responseText,
        response.headers.get('content-type')
      );
      const endpointPayload = this.toObject(payload) ?? {};
      const endpointFailure = this.getPlatformBusinessApiFailureMessage(payload, operation);
      const httpFailure = response.ok
        ? null
        : this.getOAuthEndpointErrorMessage(endpointPayload) || `HTTP ${response.status}`;
      const failureMessage = httpFailure ?? endpointFailure;
      const responseStatus = operation.responseSuccessPath
        ? this.getNullableString(this.getValueAtPath(payload, operation.responseSuccessPath))
        : this.getNullableString(endpointPayload.status);
      const responseCode = operation.responseCodePath
        ? this.getNullableString(this.getValueAtPath(payload, operation.responseCodePath))
        : this.getNullableString(endpointPayload.code);
      const responseSuccessEvidence = failureMessage
        ? null
        : this.getPlatformBusinessApiResponseSuccessEvidence(payload, operation);
      const metadata = {
        ...commonMetadata,
        externalRequestSent: true,
        httpStatus: response.status,
        latencyMs,
        responseStatus,
        responseCode,
        responseSuccessEvidence,
        responseKeys: Object.keys(endpointPayload).slice(0, 20)
      };
      if (failureMessage) {
        const message = `${definition.displayName} 业务 API 调用失败：${failureMessage}`;
        return {
          operation: operation.code,
          syncType,
          status: 'failed',
          healthStatus: 'error',
          message,
          errorMessage: message,
          httpStatus: response.status,
          latencyMs,
          metadata
        };
      }
      if (!responseSuccessEvidence) {
        const message = `${definition.displayName} 业务 API 调用失败：platform response missing business success evidence`;
        return {
          operation: operation.code,
          syncType,
          status: 'failed',
          healthStatus: 'error',
          message,
          errorMessage: message,
          httpStatus: response.status,
          latencyMs,
          metadata
        };
      }

      return {
        operation: operation.code,
        syncType,
        status: 'success',
        healthStatus: 'normal',
        message: `${definition.displayName} 业务 API 调用成功（${response.status}，${latencyMs}ms）`,
        errorMessage: null,
        httpStatus: response.status,
        latencyMs,
        metadata
      };
    } catch (error) {
      const message = `${definition.displayName} 业务 API 调用失败：${this.getSafeErrorMessage(
        error,
        'platform business API failed'
      )}`;
      return {
        operation: operation.code,
        syncType,
        status: 'failed',
        healthStatus: 'error',
        message,
        errorMessage: message,
        httpStatus: null,
        latencyMs: null,
        requestCount: 1,
        metadata: {
          ...commonMetadata,
          externalRequestSent: true
        }
      };
    }
  }

  private buildPlatformBusinessApiRequestPayload(
    operation: PlatformBusinessApiOperationResponse,
    context: PlatformBusinessApiTemplateContext
  ): unknown {
    if (operation.payloadTemplate === null || operation.payloadTemplate === undefined) {
      return context.payload;
    }
    return this.renderPlatformBusinessApiTemplate(operation.payloadTemplate, context);
  }

  private resolvePlatformBusinessApiIdempotencyKey(
    operation: PlatformBusinessApiOperationResponse,
    dto: PlatformBusinessApiInput,
    context: PlatformBusinessApiTemplateContext
  ) {
    const rawValue = operation.idempotencyKeyTemplate
      ? this.renderPlatformBusinessApiTemplate(operation.idempotencyKeyTemplate, context)
      : dto.idempotencyKey;
    if (rawValue === undefined || rawValue === null) return null;
    if (
      typeof rawValue !== 'string' &&
      typeof rawValue !== 'number' &&
      typeof rawValue !== 'boolean'
    ) {
      throw new BadRequestException('idempotencyKey must render a scalar value');
    }
    const normalized = String(rawValue).trim();
    if (!normalized) return null;
    if (normalized.length > 300) {
      throw new BadRequestException('idempotencyKey supports at most 300 characters');
    }
    return normalized;
  }

  private buildPlatformBusinessApiIdempotencyMetadata(idempotencyKey: string | null) {
    if (!idempotencyKey) return null;
    return {
      idempotencyKeyHash: this.hashText(idempotencyKey),
      idempotencyKeyTail: this.getTail(idempotencyKey)
    };
  }

  private findSuccessfulPlatformBusinessApiIdempotencyLog(input: {
    platform: string;
    syncType: string;
    operationCode: string;
    idempotencyKeyHash: string;
  }) {
    return this.prisma.platformSyncLog.findFirst({
      where: {
        platform: input.platform,
        syncType: input.syncType,
        status: 'success',
        AND: [
          { metadata: { path: ['action'], equals: 'platform_business_api' } },
          { metadata: { path: ['operationCode'], equals: input.operationCode } },
          { metadata: { path: ['idempotencyKeyHash'], equals: input.idempotencyKeyHash } }
        ]
      },
      orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
    });
  }

  private buildPlatformBusinessApiRequestHeaders(
    operation: PlatformBusinessApiOperationResponse,
    context: PlatformBusinessApiTemplateContext
  ) {
    if (
      operation.requestHeadersTemplate === null ||
      operation.requestHeadersTemplate === undefined
    ) {
      return {};
    }
    const rendered = this.renderPlatformBusinessApiTemplate(
      operation.requestHeadersTemplate,
      context
    );
    const data = this.toObject(rendered);
    if (!data) {
      throw new BadRequestException('requestHeadersTemplate must render an object');
    }

    const headers: Record<string, string> = {};
    for (const [rawName, rawValue] of Object.entries(data)) {
      const name = this.normalizeBusinessApiRequestHeaderName(
        rawName,
        `requestHeadersTemplate.${rawName}`
      );
      if (
        rawValue === undefined ||
        rawValue === null ||
        (typeof rawValue === 'string' && !rawValue.trim())
      ) {
        throw new BadRequestException(`requestHeadersTemplate.${rawName} is required`);
      }
      if (
        typeof rawValue !== 'string' &&
        typeof rawValue !== 'number' &&
        typeof rawValue !== 'boolean'
      ) {
        throw new BadRequestException(`requestHeadersTemplate.${rawName} must be a scalar value`);
      }
      headers[name] = String(rawValue).trim();
    }
    return headers;
  }

  private renderPlatformBusinessApiUrlTemplate(
    urlTemplate: string,
    context: PlatformBusinessApiTemplateContext
  ) {
    const rendered = this.renderPlatformBusinessApiTemplate(urlTemplate, context);
    if (typeof rendered !== 'string') {
      throw new BadRequestException('business API URL template must render a string');
    }
    return this.normalizeUrl(rendered, 'businessApiUrl');
  }

  private buildPlatformBusinessApiGetUrl(url: string, requestPayload: unknown) {
    const queryItems = this.toPlatformBusinessApiQueryItems(requestPayload);
    if (!queryItems.length) return url;
    const parsedUrl = new URL(url);
    for (const [key, value] of queryItems) {
      parsedUrl.searchParams.append(key, value);
    }
    return parsedUrl.toString();
  }

  private toPlatformBusinessApiQueryItems(value: unknown): Array<[string, string]> {
    const data = this.toObject(value);
    if (data) {
      const items: Array<[string, string]> = [];
      for (const [key, rawValue] of Object.entries(data)) {
        for (const item of this.toPlatformBusinessApiQueryValues(rawValue)) {
          items.push([key, item]);
        }
      }
      return items;
    }
    return this.toPlatformBusinessApiQueryValues(value).map((item) => ['value', item]);
  }

  private toPlatformBusinessApiQueryValues(value: unknown): string[] {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) {
      return value.flatMap((item) => this.toPlatformBusinessApiQueryValues(item));
    }
    if (typeof value === 'string') return value.trim() ? [value] : [];
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
      return [String(value)];
    }
    return [JSON.stringify(value)];
  }

  private getPlatformBusinessApiTemplateMissingValues(
    value: unknown,
    context: PlatformBusinessApiTemplateContext
  ) {
    const missingPaths = new Set<string>();
    this.collectPlatformBusinessApiTemplateMissingValues(value, context, missingPaths);
    return [...missingPaths].sort();
  }

  private collectPlatformBusinessApiTemplateMissingValues(
    value: unknown,
    context: PlatformBusinessApiTemplateContext,
    missingPaths: Set<string>
  ) {
    if (typeof value === 'string') {
      const templatePattern = /{{\s*([a-zA-Z0-9_.-]+)\s*}}/g;
      for (const match of value.matchAll(templatePattern)) {
        const path = match[1];
        const resolved = this.resolvePlatformBusinessApiTemplateValue(path, context);
        if (
          resolved === undefined ||
          resolved === null ||
          (typeof resolved === 'string' && !resolved.trim())
        ) {
          missingPaths.add(path);
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        this.collectPlatformBusinessApiTemplateMissingValues(item, context, missingPaths);
      }
      return;
    }
    const data = this.toObject(value);
    if (data) {
      for (const item of Object.values(data)) {
        this.collectPlatformBusinessApiTemplateMissingValues(item, context, missingPaths);
      }
    }
  }

  private renderPlatformBusinessApiTemplate(
    value: unknown,
    context: PlatformBusinessApiTemplateContext
  ): unknown {
    if (typeof value === 'string') {
      const exactMatch = value.match(/^{{\s*([a-zA-Z0-9_.-]+)\s*}}$/);
      if (exactMatch) {
        return this.resolvePlatformBusinessApiTemplateValue(exactMatch[1], context);
      }
      return value.replace(/{{\s*([a-zA-Z0-9_.-]+)\s*}}/g, (_match, path: string) => {
        const resolved = this.resolvePlatformBusinessApiTemplateValue(path, context);
        if (resolved === undefined || resolved === null) return '';
        if (typeof resolved === 'string') return resolved;
        if (typeof resolved === 'number' || typeof resolved === 'boolean') return String(resolved);
        return JSON.stringify(resolved);
      });
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.renderPlatformBusinessApiTemplate(item, context));
    }
    const data = this.toObject(value);
    if (data) {
      return Object.fromEntries(
        Object.entries(data).map(([key, item]) => [
          key,
          this.renderPlatformBusinessApiTemplate(item, context)
        ])
      );
    }
    return value;
  }

  private resolvePlatformBusinessApiTemplateValue(
    path: string,
    context: PlatformBusinessApiTemplateContext
  ): unknown {
    if (path === 'payload') return context.payload;
    if (path === 'metadata') return context.metadata;
    if (path === 'platform') return context.platform;
    if (path === 'operation') return context.operation;
    if (path === 'syncType') return context.syncType;
    if (path === 'now') return context.now;
    if (path === 'appKey') return context.appKey;
    if (path === 'accessToken') return context.accessToken;
    if (path === 'shopName') return context.shopName;
    if (path.startsWith('payload.')) {
      return this.getValueAtPath(context.payload, path.slice('payload.'.length));
    }
    if (path.startsWith('metadata.')) {
      return this.getValueAtPath(context.metadata, path.slice('metadata.'.length));
    }
    return undefined;
  }

  private getPlatformBusinessApiFailureMessage(
    payload: unknown,
    operation: PlatformBusinessApiOperationResponse
  ) {
    const successValue = operation.responseSuccessPath
      ? this.getValueAtPath(payload, operation.responseSuccessPath)
      : undefined;
    const codeValue = operation.responseCodePath
      ? this.getValueAtPath(payload, operation.responseCodePath)
      : undefined;
    const message =
      (operation.responseMessagePath
        ? this.getNullableString(this.getValueAtPath(payload, operation.responseMessagePath))
        : null) ?? this.getPlatformApiPayloadMessage(payload);

    const missingSuccessPathFailure = this.getMissingPlatformBusinessApiPathFailure(
      successValue,
      operation.responseSuccessPath
    );
    if (missingSuccessPathFailure) return missingSuccessPathFailure;
    const missingCodePathFailure = this.getMissingPlatformBusinessApiPathFailure(
      codeValue,
      operation.responseCodePath
    );
    if (missingCodePathFailure) return missingCodePathFailure;

    const successFailure = this.getMappedPlatformBusinessApiFailure({
      value: successValue,
      successValues: operation.responseSuccessValues,
      failureValues: operation.responseFailureValues,
      field: operation.responseSuccessPath,
      message
    });
    if (successFailure) return successFailure;

    const codeFailure = this.getMappedPlatformBusinessApiFailure({
      value: codeValue,
      successValues: operation.responseSuccessCodes,
      failureValues: operation.responseFailureCodes,
      field: operation.responseCodePath,
      message
    });
    if (codeFailure) return codeFailure;

    const genericFailure = this.getPlatformApiFailureMessage(payload);
    if (genericFailure) return genericFailure;

    return this.getPlatformBusinessApiSuccessEvidenceMissingMessage(payload, operation);
  }

  private getMissingPlatformBusinessApiPathFailure(value: unknown, field: string | null) {
    if (!field) return null;
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
      return `platform response missing ${field}`;
    }
    return null;
  }

  private getPlatformBusinessApiSuccessEvidenceMissingMessage(
    payload: unknown,
    operation: PlatformBusinessApiOperationResponse
  ) {
    if (operation.responseSuccessPath || operation.responseCodePath) return null;
    if (this.hasStandardPlatformBusinessApiSuccessEvidence(payload)) return null;
    return 'platform response missing business success evidence';
  }

  private hasStandardPlatformBusinessApiSuccessEvidence(payload: unknown) {
    return Boolean(this.getStandardPlatformBusinessApiResponseSuccessEvidence(payload));
  }

  private getPlatformBusinessApiResponseSuccessEvidence(
    payload: unknown,
    operation: PlatformBusinessApiOperationResponse
  ): PlatformBusinessApiResponseSuccessEvidence | null {
    if (operation.responseSuccessPath) {
      const value = this.getValueAtPath(payload, operation.responseSuccessPath);
      if (value !== undefined && value !== null && !(typeof value === 'string' && !value.trim())) {
        return {
          mode: 'configured_success_path',
          field: operation.responseSuccessPath,
          value: this.toPlatformBusinessApiEvidenceValue(value)
        };
      }
    }
    if (operation.responseCodePath) {
      const value = this.getValueAtPath(payload, operation.responseCodePath);
      if (value !== undefined && value !== null && !(typeof value === 'string' && !value.trim())) {
        return {
          mode: 'configured_code_path',
          field: operation.responseCodePath,
          value: this.toPlatformBusinessApiEvidenceValue(value)
        };
      }
    }
    return this.getStandardPlatformBusinessApiResponseSuccessEvidence(payload);
  }

  private getStandardPlatformBusinessApiResponseSuccessEvidence(
    payload: unknown
  ): PlatformBusinessApiResponseSuccessEvidence | null {
    const data = this.toObject(payload);
    if (!data) return null;
    for (const field of ['success', 'ok']) {
      const value = data[field];
      if (this.isPlatformBusinessApiSuccessValue(value)) {
        return {
          mode: 'standard_field',
          field,
          value: this.toPlatformBusinessApiEvidenceValue(value)
        };
      }
    }
    for (const field of ['code', 'errorCode', 'errcode']) {
      const value = data[field];
      if (this.isPlatformBusinessApiSuccessValue(value)) {
        return {
          mode: 'standard_field',
          field,
          value: this.toPlatformBusinessApiEvidenceValue(value)
        };
      }
    }
    for (const field of ['status', 'deliveryStatus', 'result']) {
      const value = data[field];
      if (this.isPlatformBusinessApiSuccessValue(value)) {
        return {
          mode: 'standard_field',
          field,
          value: this.toPlatformBusinessApiEvidenceValue(value)
        };
      }
    }
    return null;
  }

  private toPlatformBusinessApiEvidenceValue(value: unknown) {
    if (typeof value === 'string') return this.truncateLogMessage(value).slice(0, 120);
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
      return String(value);
    }
    return this.truncateLogMessage(JSON.stringify(value)).slice(0, 120);
  }

  private isPlatformBusinessApiSuccessValue(value: unknown) {
    if (value === true) return true;
    if (value === false || value === undefined || value === null) return false;
    const normalized = String(value).trim().toLowerCase();
    return ['0', '1', '200', 'true', 'ok', 'success', 'succeeded', 'completed'].includes(
      normalized
    );
  }

  private isPlatformBusinessApiFailureValue(value: unknown) {
    if (value === false) return true;
    if (value === true || value === undefined || value === null) return false;
    const normalized = String(value).trim().toLowerCase();
    return [
      'failed',
      'failure',
      'fail',
      'error',
      'rejected',
      'unauthorized',
      'forbidden',
      'invalid'
    ].includes(normalized);
  }

  private getMappedPlatformBusinessApiFailure(input: {
    value: unknown;
    successValues: string[];
    failureValues: string[];
    field: string | null;
    message: string | null;
  }) {
    if (input.value === undefined || input.value === null || !input.field) return null;
    const normalizedValue = String(input.value).trim().toLowerCase();
    const failureValues = input.failureValues.map((item) => item.trim().toLowerCase());
    if (failureValues.includes(normalizedValue)) {
      return input.message ?? `platform response ${input.field}=${String(input.value)}`;
    }
    if (this.isPlatformBusinessApiFailureValue(input.value)) {
      return input.message ?? `platform response ${input.field}=${String(input.value)}`;
    }
    const successValues = input.successValues.map((item) => item.trim().toLowerCase());
    if (successValues.length && !successValues.includes(normalizedValue)) {
      return input.message ?? `platform response ${input.field}=${String(input.value)}`;
    }
    if (!successValues.length && !this.isPlatformBusinessApiSuccessValue(input.value)) {
      return `platform response ${input.field}=${String(
        input.value
      )} is not a standard success value; configure responseSuccessValues/responseSuccessCodes explicitly`;
    }
    if (!successValues.length && input.value === false) {
      return input.message ?? `platform response ${input.field}=false`;
    }
    return null;
  }

  private getPlatformApiPayloadMessage(payload: unknown) {
    const data = this.toObject(payload);
    if (!data) return null;
    return (
      this.getNullableString(data.message) ??
      this.getNullableString(data.error_description) ??
      this.getNullableString(data.error) ??
      null
    );
  }

  private async refreshPlatformAccessTokenIfNeeded(
    definition: PlatformDefinition,
    value: PlatformAuthorizationValue,
    operator?: AuthenticatedUser
  ): Promise<{
    value: PlatformAuthorizationValue;
    attempted: boolean;
    status: 'skipped' | 'refreshed' | 'failed';
    message: string | null;
  }> {
    if (!this.shouldRefreshPlatformOAuthToken(value)) {
      return { value, attempted: false, status: 'skipped', message: null };
    }

    const result = await this.refreshPlatformOAuthToken(definition.platform, operator);
    if (result.status !== 'refreshed') {
      return { value, attempted: true, status: 'failed', message: result.message };
    }

    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    return {
      value: this.normalizePlatformAuthorizationValue(parameter?.value),
      attempted: true,
      status: 'refreshed',
      message: result.message
    };
  }

  private applyPlatformApiSignatureHeaders(input: {
    headers: Record<string, string>;
    method: string;
    url: string;
    body: string;
    secret: string;
    signatureHeader: string;
    timestampHeader: string;
    payloadTemplate: string | null;
    digestEncoding: 'hex' | 'base64';
    context: {
      platform: string;
      operation: string | null;
      syncType: string;
      appKey?: string | null;
      accessToken?: string | null;
      shopName?: string | null;
    };
  }) {
    const timestamp = new Date().toISOString();
    const url = new URL(input.url);
    const pathWithQuery = `${url.pathname}${url.search}`;
    const method = input.method.toUpperCase();
    const bodyHash = createHash('sha256').update(input.body).digest('hex');
    const bodyHashBase64 = createHash('sha256').update(input.body).digest('base64');
    const templateContext: Record<string, string | null> = {
      method,
      url: input.url,
      origin: url.origin,
      path: url.pathname,
      query: url.search ? url.search.slice(1) : '',
      pathWithQuery,
      timestamp,
      body: input.body,
      bodyHash,
      bodyHashHex: bodyHash,
      bodyHashBase64,
      platform: input.context.platform,
      operation: input.context.operation,
      syncType: input.context.syncType,
      appKey: input.context.appKey ?? null,
      accessToken: input.context.accessToken ?? null,
      shopName: input.context.shopName ?? null
    };
    const canonical = input.payloadTemplate
      ? this.renderPlatformApiSignaturePayloadTemplate(input.payloadTemplate, templateContext)
      : [method, pathWithQuery, timestamp, bodyHash].join('\n');
    const signature = createHmac('sha256', input.secret)
      .update(canonical)
      .digest(input.digestEncoding);
    input.headers[input.timestampHeader] = timestamp;
    input.headers[input.signatureHeader] = signature;
  }

  private renderPlatformApiSignaturePayloadTemplate(
    template: string,
    context: Record<string, string | null>
  ) {
    const missing = new Set<string>();
    const rendered = template.replace(/{{\s*([a-zA-Z0-9_.-]+)\s*}}/g, (_match, key: string) => {
      const value = context[key];
      if (value === undefined || value === null) {
        missing.add(key);
        return '';
      }
      return value;
    });
    if (missing.size) {
      throw new BadRequestException(
        `apiSignaturePayloadTemplate has unknown variables: ${[...missing].sort().join(', ')}`
      );
    }
    return rendered;
  }

  private async verifyPlatformOAuthCallbackSignature(
    definition: PlatformDefinition,
    dto: HandlePlatformOAuthCallbackInput
  ): Promise<{
    valid: boolean;
    required: boolean;
    location: 'header' | 'query' | null;
    message: string;
  }> {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    const value = this.normalizePlatformAuthorizationValue(parameter?.value);
    const mode = this.parsePlatformApiSignatureMode(value.callbackSignatureMode);
    if (mode === 'none') {
      return {
        valid: true,
        required: false,
        location: null,
        message: 'OAuth callback signature is not required'
      };
    }

    const location = this.parseCallbackSignatureLocation(value.callbackSignatureLocation);
    const signatureName = value.callbackSignatureName ?? 'x-oauth-signature';
    const timestampName = value.callbackTimestampName ?? 'x-oauth-timestamp';
    const appSecret = this.fieldEncryptionService.decrypt(value.appSecretEncrypted);
    if (!appSecret) {
      return {
        valid: false,
        required: true,
        location,
        message: `${definition.displayName} App Secret 未配置，无法校验 OAuth 回调签名`
      };
    }

    const signature =
      location === 'header'
        ? this.getHeaderValue(dto.headers, signatureName)
        : this.getQueryValue(dto.query, signatureName);
    const timestamp =
      location === 'header'
        ? this.getHeaderValue(dto.headers, timestampName)
        : this.getQueryValue(dto.query, timestampName);
    if (!signature || !timestamp) {
      return {
        valid: false,
        required: true,
        location,
        message: `${definition.displayName} OAuth 回调缺少签名或时间戳`
      };
    }

    const timestampDate = this.parseCallbackSignatureTimestamp(timestamp);
    if (!timestampDate) {
      return {
        valid: false,
        required: true,
        location,
        message: `${definition.displayName} OAuth 回调时间戳格式无效`
      };
    }
    if (
      Math.abs(Date.now() - timestampDate.getTime()) >
      PLATFORM_OAUTH_CALLBACK_SIGNATURE_TOLERANCE_MS
    ) {
      return {
        valid: false,
        required: true,
        location,
        message: `${definition.displayName} OAuth 回调签名时间戳已过期`
      };
    }

    const canonical = [
      'GET',
      definition.platform,
      timestamp,
      this.buildNormalizedCallbackQuery(dto.query, [signatureName, timestampName])
    ].join('\n');
    const expected = createHmac('sha256', appSecret).update(canonical).digest('hex');
    const valid = this.safeEqualSignature(signature, expected);
    return {
      valid,
      required: true,
      location,
      message: valid
        ? 'OAuth callback signature verified'
        : `${definition.displayName} OAuth 回调签名不匹配`
    };
  }

  private getHeaderValue(headers: Record<string, unknown> | undefined, name: string) {
    const normalizedName = name.toLowerCase();
    for (const [key, value] of Object.entries(headers ?? {})) {
      if (key.toLowerCase() === normalizedName) return this.getCallbackValue(value);
    }
    return null;
  }

  private getQueryValue(query: Record<string, unknown> | undefined, name: string) {
    return this.getCallbackValue(query?.[name]);
  }

  private getCallbackValue(value: unknown) {
    if (Array.isArray(value)) {
      const first = value.find((item) => typeof item === 'string' && item.trim());
      return typeof first === 'string' ? first.trim() : null;
    }
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private parseCallbackSignatureTimestamp(value: string) {
    if (/^\d+$/.test(value)) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return null;
      return new Date(value.length <= 10 ? numeric * 1000 : numeric);
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private buildNormalizedCallbackQuery(
    query: Record<string, unknown> | undefined,
    excludedKeys: string[]
  ) {
    const excluded = new Set(excludedKeys);
    const pairs: Array<[string, string]> = [];
    for (const [key, rawValue] of Object.entries(query ?? {})) {
      if (excluded.has(key)) continue;
      const values = Array.isArray(rawValue) ? rawValue : [rawValue];
      for (const value of values) {
        if (typeof value === 'string') pairs.push([key, value]);
      }
    }
    return pairs
      .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
        leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey)
      )
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&');
  }

  private safeEqualSignature(actual: string, expected: string) {
    const normalizedActual = actual.startsWith('sha256=') ? actual.slice('sha256='.length) : actual;
    try {
      const actualBuffer = Buffer.from(normalizedActual, 'hex');
      const expectedBuffer = Buffer.from(expected, 'hex');
      return (
        actualBuffer.length === expectedBuffer.length &&
        timingSafeEqual(actualBuffer, expectedBuffer)
      );
    } catch {
      return false;
    }
  }

  private shouldRefreshPlatformOAuthToken(value: PlatformAuthorizationValue) {
    const authMode = this.parseAuthMode(value.authMode);
    const tokenExpiresAt = this.parseOptionalDate(value.tokenExpiresAt, 'tokenExpiresAt');
    return (
      authMode === 'oauth' &&
      Boolean(value.refreshTokenEncrypted) &&
      Boolean(value.tokenUrl) &&
      (!value.accessTokenEncrypted ||
        (tokenExpiresAt !== null &&
          tokenExpiresAt.getTime() - Date.now() <= PLATFORM_OAUTH_AUTO_REFRESH_THRESHOLD_MS))
    );
  }

  private async platformHasApiPingUrl(definition: PlatformDefinition) {
    const parameter = await this.getPlatformAuthorizationParameter(definition.platform);
    const value = this.normalizePlatformAuthorizationValue(parameter?.value);
    return Boolean(value.apiPingUrl);
  }

  private parsePlatformApiPingPayload(responseText: string, contentType: string | null) {
    const text = responseText.trim();
    if (!text) return {};
    if (contentType?.includes('application/json') || text.startsWith('{') || text.startsWith('[')) {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return {};
      }
    }
    return {};
  }

  private getPlatformApiFailureMessage(payload: unknown) {
    const data = this.toObject(payload);
    if (!data) return null;
    const explicitSuccess = data.success ?? data.ok;
    if (explicitSuccess === false) {
      return (
        this.getNullableString(data.message) ??
        this.getNullableString(data.error_description) ??
        this.getNullableString(data.error) ??
        'platform returned success=false'
      );
    }
    const code = data.code ?? data.errorCode ?? data.errcode;
    if (code !== undefined && code !== null && String(code).trim()) {
      const normalizedCode = String(code).trim().toLowerCase();
      if (!['0', '200', 'ok', 'success'].includes(normalizedCode)) {
        return (
          this.getNullableString(data.message) ??
          this.getNullableString(data.error_description) ??
          this.getNullableString(data.error) ??
          `platform code ${String(code).trim()}`
        );
      }
    }
    const status = this.getNullableString(data.status ?? data.deliveryStatus ?? data.result);
    if (!status) return null;
    if (this.isPlatformBusinessApiFailureValue(status)) {
      return (
        this.getNullableString(data.message) ??
        this.getNullableString(data.error_description) ??
        this.getNullableString(data.error) ??
        `platform status ${status}`
      );
    }
    return null;
  }

  private async buildPlatformStatus(
    definition: PlatformDefinition
  ): Promise<PlatformInterfaceStatus> {
    const statsWindowStart = this.getPlatformStatsWindowStart();
    const [
      recentLogs,
      latestFailure,
      statsByAlias,
      componentStatus,
      baseAuthorizationStatus,
      platformAuthorization
    ] = await Promise.all([
      this.prisma.platformSyncLog.findMany({
        where: { platform: { in: definition.logAliases } },
        take: 20,
        orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.prisma.platformSyncLog.findFirst({
        where: { platform: { in: definition.logAliases }, status: 'failed' },
        orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.getPlatformStatsByAlias(definition.logAliases, statsWindowStart),
      this.getPlatformLiveComponentStatus(definition),
      this.getPlatformAuthorizationStatus(definition),
      definition.authorizationStatus === 'not_required'
        ? Promise.resolve(null)
        : this.getPlatformAuthorizationResponse(definition, {
            includeBusinessApiOperationEvidence: false
          })
    ]);
    const latestLog = recentLogs[0] ?? null;
    const latestExecutionLog =
      recentLogs.find((log) => this.isPlatformExecutionEvidenceLog(log)) ?? null;
    const latestOAuthTokenLog =
      recentLogs.find((log) => this.isPlatformOAuthTokenEvidenceLog(log)) ?? null;
    const stats = this.getPlatformStatsForDefinition(statsByAlias, definition);

    const tokenExpiresAtDate =
      this.extractTokenExpiresAt(latestOAuthTokenLog?.metadata) ??
      this.extractTokenExpiresAt(latestExecutionLog?.metadata) ??
      this.parseOptionalDate(platformAuthorization?.tokenExpiresAt, 'tokenExpiresAt');
    const authorizationStatus = this.applyTokenAuthorizationStatus(
      baseAuthorizationStatus,
      tokenExpiresAtDate
    );
    const rawStatus = latestExecutionLog
      ? latestExecutionLog.status === 'success'
        ? 'normal'
        : 'error'
      : componentStatus.status;
    const status =
      authorizationStatus === 'expired'
        ? 'error'
        : authorizationStatus === 'expiring' && rawStatus === 'normal'
          ? 'warning'
          : rawStatus;
    const authorizationMessage = this.getAuthorizationMessage(definition, authorizationStatus);
    const message =
      authorizationMessage ?? latestExecutionLog?.errorMessage ?? componentStatus.message;

    return {
      platform: definition.platform,
      displayName: definition.displayName,
      status,
      authorizationStatus,
      tokenExpiresAt: tokenExpiresAtDate?.toISOString() ?? null,
      lastSyncAt: latestExecutionLog?.finishedAt ?? latestExecutionLog?.createdAt ?? null,
      lastFailureReason: latestFailure?.errorMessage ?? null,
      requestCount: stats.requestCount,
      failedRequestCount: stats.failedRequestCount,
      failureLogCount: stats.failureLogCount,
      lastFailureAt: stats.lastFailureAt,
      retryLogCount: stats.retryLogCount,
      lastRetryAt: stats.lastRetryAt,
      errorRate: stats.errorRate,
      canReauthorize: definition.authorizationStatus !== 'not_required',
      canTestConnection: true,
      latestLog: latestExecutionLog
        ? this.toPlatformSyncResponse(latestExecutionLog)
        : latestLog
          ? this.toPlatformSyncResponse(latestLog)
          : null,
      message
    };
  }

  private async buildPlatformStatuses(
    definitions: PlatformDefinition[]
  ): Promise<PlatformInterfaceStatus[]> {
    const aliases = definitions.flatMap((definition) => definition.logAliases);
    const statsWindowStart = this.getPlatformStatsWindowStart();
    const authorizationKeys = definitions
      .filter((definition) => definition.authorizationStatus !== 'not_required')
      .map((definition) => this.getPlatformAuthorizationParameterKey(definition.platform));

    const [
      latestLogs,
      latestFailures,
      statsByAlias,
      authorizationParameters,
      telegramEnabledCount,
      fileStorageStatus,
      automationWorkerStatus
    ] = await Promise.all([
      this.prisma.platformSyncLog.findMany({
        where: { platform: { in: aliases } },
        take: 50,
        orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.prisma.platformSyncLog.findMany({
        where: { platform: { in: aliases }, status: 'failed' },
        take: 50,
        orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
      }),
      this.getPlatformStatsByAlias(aliases, statsWindowStart),
      authorizationKeys.length
        ? this.prisma.systemParameter.findMany({
            where: { key: { in: authorizationKeys } }
          })
        : Promise.resolve([]),
      this.prisma.telegramConfig.count({
        where: { enabled: true, deletedAt: null }
      }),
      this.fileStorageStatus(),
      this.automationWorkers()
    ]);

    const authorizationParameterByKey = new Map(
      authorizationParameters.map((parameter) => [parameter.key, parameter])
    );
    const componentStatusByPlatform = new Map<string, ComponentStatus>([
      [
        'telegram',
        {
          name: 'Telegram',
          status: 'warning',
          latencyMs: null,
          message:
            telegramEnabledCount > 0
              ? 'Telegram 已启用配置；平台列表未发送 Telegram API，请使用通知中心真实发送测试或配置 Ping URL。'
              : '未启用 Telegram 配置',
          checkedAt: new Date().toISOString()
        }
      ],
      ['file-storage', fileStorageStatus],
      ['automation-service', automationWorkerStatus]
    ]);

    return definitions.map((definition) =>
      this.buildPlatformStatusFromSnapshot({
        definition,
        latestLogs,
        latestFailures,
        statsByAlias,
        authorizationParameterByKey,
        telegramEnabledCount,
        componentStatusByPlatform
      })
    );
  }

  private buildPlatformStatusFromSnapshot(input: {
    definition: PlatformDefinition;
    latestLogs: PlatformSyncLog[];
    latestFailures: PlatformSyncLog[];
    statsByAlias: Map<string, PlatformLogStats>;
    authorizationParameterByKey: Map<string, { value: Prisma.JsonValue; updatedAt: Date }>;
    telegramEnabledCount: number;
    componentStatusByPlatform: Map<string, ComponentStatus>;
  }): PlatformInterfaceStatus {
    const {
      definition,
      latestLogs,
      latestFailures,
      statsByAlias,
      authorizationParameterByKey,
      telegramEnabledCount,
      componentStatusByPlatform
    } = input;
    const latestLog = latestLogs.find((log) => definition.logAliases.includes(log.platform));
    const latestExecutionLog = latestLogs.find(
      (log) =>
        definition.logAliases.includes(log.platform) && this.isPlatformExecutionEvidenceLog(log)
    );
    const latestOAuthTokenLog = latestLogs.find(
      (log) =>
        definition.logAliases.includes(log.platform) && this.isPlatformOAuthTokenEvidenceLog(log)
    );
    const latestFailure = latestFailures.find((log) =>
      definition.logAliases.includes(log.platform)
    );
    const stats = this.getPlatformStatsForDefinition(statsByAlias, definition);
    const authorizationParameter = authorizationParameterByKey.get(
      this.getPlatformAuthorizationParameterKey(definition.platform)
    );
    const platformAuthorization =
      definition.authorizationStatus === 'not_required'
        ? null
        : this.toPlatformAuthorizationResponse(
            definition,
            this.normalizePlatformAuthorizationValue(authorizationParameter?.value),
            authorizationParameter?.updatedAt ?? null
          );
    const baseAuthorizationStatus = this.getPlatformAuthorizationStatusFromSnapshot({
      definition,
      authorization: platformAuthorization,
      telegramEnabledCount
    });
    const componentStatus = this.getSnapshotPlatformComponentStatus({
      definition,
      authorizationParameter,
      componentStatusByPlatform
    });
    const tokenExpiresAtDate =
      this.extractTokenExpiresAt(latestOAuthTokenLog?.metadata) ??
      this.extractTokenExpiresAt(latestExecutionLog?.metadata) ??
      this.parseOptionalDate(platformAuthorization?.tokenExpiresAt, 'tokenExpiresAt');
    const authorizationStatus = this.applyTokenAuthorizationStatus(
      baseAuthorizationStatus,
      tokenExpiresAtDate
    );
    const rawStatus = latestExecutionLog
      ? latestExecutionLog.status === 'success'
        ? 'normal'
        : 'error'
      : componentStatus.status;
    const status =
      authorizationStatus === 'expired'
        ? 'error'
        : authorizationStatus === 'expiring' && rawStatus === 'normal'
          ? 'warning'
          : rawStatus;
    const authorizationMessage = this.getAuthorizationMessage(definition, authorizationStatus);
    const message =
      authorizationMessage ?? latestExecutionLog?.errorMessage ?? componentStatus.message;

    return {
      platform: definition.platform,
      displayName: definition.displayName,
      status,
      authorizationStatus,
      tokenExpiresAt: tokenExpiresAtDate?.toISOString() ?? null,
      lastSyncAt: latestExecutionLog?.finishedAt ?? latestExecutionLog?.createdAt ?? null,
      lastFailureReason: latestFailure?.errorMessage ?? null,
      requestCount: stats.requestCount,
      failedRequestCount: stats.failedRequestCount,
      failureLogCount: stats.failureLogCount,
      lastFailureAt: stats.lastFailureAt,
      retryLogCount: stats.retryLogCount,
      lastRetryAt: stats.lastRetryAt,
      errorRate: stats.errorRate,
      canReauthorize: definition.authorizationStatus !== 'not_required',
      canTestConnection: true,
      latestLog: latestExecutionLog
        ? this.toPlatformSyncResponse(latestExecutionLog)
        : latestLog
          ? this.toPlatformSyncResponse(latestLog)
          : null,
      message
    };
  }

  private isPlatformExecutionEvidenceLog(
    log: Pick<PlatformSyncLog, 'syncType' | 'metadata' | 'requestCount'>
  ) {
    const metadata = this.toObject(log.metadata);
    const action = this.getNullableString(metadata?.action);
    const localOnlyActions = new Set([
      'authorization_config',
      'oauth_start',
      'oauth_callback',
      'oauth_token_exchange',
      'oauth_token_refresh',
      'reauthorize'
    ]);
    if (localOnlyActions.has(action ?? '') || localOnlyActions.has(log.syncType)) {
      return false;
    }
    if (log.requestCount <= 0) {
      return false;
    }

    return Boolean(action) || log.syncType !== 'authorization_config';
  }

  private isPlatformOAuthTokenEvidenceLog(
    log: Pick<PlatformSyncLog, 'syncType' | 'status' | 'metadata' | 'requestCount'>
  ) {
    if (log.status !== 'success' || log.requestCount <= 0) return false;
    const metadata = this.toObject(log.metadata);
    const action = this.getNullableString(metadata?.action);
    const oauthTokenActions = new Set(['oauth_token_exchange', 'oauth_token_refresh']);
    return oauthTokenActions.has(log.syncType) || oauthTokenActions.has(action ?? '');
  }

  private getSnapshotPlatformComponentStatus(input: {
    definition: PlatformDefinition;
    authorizationParameter: { value: Prisma.JsonValue; updatedAt: Date } | undefined;
    componentStatusByPlatform: Map<string, ComponentStatus>;
  }): ComponentStatus {
    if (input.definition.authorizationStatus === 'not_required') {
      const existing = input.componentStatusByPlatform.get(input.definition.platform);
      return (
        existing ?? {
          name: input.definition.displayName,
          status: 'unknown' as OpsHealthStatus,
          latencyMs: null,
          message: `${input.definition.displayName} 暂无实时平台状态`,
          checkedAt: new Date().toISOString()
        }
      );
    }

    const existing = input.componentStatusByPlatform.get(input.definition.platform);
    const value = this.normalizePlatformAuthorizationValue(input.authorizationParameter?.value);
    const operations = this.normalizePlatformBusinessApiOperations(value.businessApiOperations);
    const hasApiPingUrl = Boolean(value.apiPingUrl);
    const hasBusinessApi = Boolean(value.businessApiUrl) || operations.length > 0;
    if (existing && !hasApiPingUrl && !hasBusinessApi) {
      return existing;
    }

    const checkedAt = new Date().toISOString();
    const base = {
      name: input.definition.displayName,
      latencyMs: null,
      checkedAt,
      metrics: {
        apiPingConfigured: hasApiPingUrl,
        businessApiConfigured: hasBusinessApi,
        businessApiOperationCount: operations.length
      }
    };

    if (hasApiPingUrl) {
      return {
        ...base,
        status: 'warning',
        message: `${input.definition.displayName} 已配置真实平台 Ping URL；平台列表不会自动请求外部平台，请点击“配置检查”运行真实 Ping。`
      };
    }

    if (hasBusinessApi) {
      return {
        ...base,
        status: 'warning',
        message: `${input.definition.displayName} 已配置业务 API Adapter；平台列表不会自动调用外部接口，请点击“调用业务 API”做真实联调。`
      };
    }

    return {
      ...base,
      status: existing?.status === 'normal' ? 'warning' : (existing?.status ?? 'warning'),
      message: `${input.definition.displayName} 已保存授权参数，但未配置 Ping URL 或业务 API Adapter；不能证明真实平台订单、发货或退款 API 已接通。`
    };
  }

  private getPlatformAuthorizationStatusFromSnapshot(input: {
    definition: PlatformDefinition;
    authorization: PlatformAuthorizationResponse | null;
    telegramEnabledCount: number;
  }): PlatformInterfaceStatus['authorizationStatus'] {
    const { definition, authorization, telegramEnabledCount } = input;

    if (definition.authorizationStatus === 'not_required') return 'not_required';
    if (definition.platform === 'telegram') {
      return telegramEnabledCount > 0 ? 'configured' : 'not_configured';
    }
    return authorization?.configured ? 'configured' : 'not_configured';
  }

  private async notifyPlatformAuthorizationIncidents(statuses: PlatformInterfaceStatus[]) {
    const invalidPlatforms = statuses.filter(
      (status) =>
        status.canReauthorize &&
        (status.authorizationStatus === 'not_configured' ||
          status.authorizationStatus === 'expired')
    );
    const expiringPlatforms = statuses.filter(
      (status) => status.canReauthorize && status.authorizationStatus === 'expiring'
    );

    await this.triggerPlatformAuthorizationNotification({
      eventCode: 'platform.auth.invalid',
      title: '平台授权已失效',
      content: this.formatPlatformAuthorizationContent(invalidPlatforms, '授权未配置或已失效'),
      platforms: invalidPlatforms
    });
    await this.triggerPlatformAuthorizationNotification({
      eventCode: 'platform.auth.expiring',
      title: '平台授权即将过期',
      content: this.formatPlatformAuthorizationContent(expiringPlatforms, '授权将在 7 天内过期'),
      platforms: expiringPlatforms
    });
  }

  private emitPlatformAuthorizationIncidents(statuses: PlatformInterfaceStatus[]) {
    void this.notifyPlatformAuthorizationIncidents(statuses).catch(() => undefined);
  }

  private async triggerPlatformAuthorizationNotification(input: {
    eventCode: string;
    title: string;
    content: string;
    platforms: PlatformInterfaceStatus[];
  }) {
    if (!input.platforms.length) return;
    if (await this.isNotificationRecentlyTriggered(input.eventCode)) return;

    try {
      await this.notificationsService.triggerEvent({
        eventCode: input.eventCode,
        module: 'platform',
        title: input.title,
        content: input.content,
        payload: {
          title: input.title,
          summary: input.content,
          platforms: input.platforms.map((platform) => ({
            platform: platform.platform,
            displayName: platform.displayName,
            authorizationStatus: platform.authorizationStatus,
            tokenExpiresAt: platform.tokenExpiresAt,
            message: platform.message
          }))
        }
      });
    } catch {
      // 平台状态页不能因为系统通知异常而加载失败。
    }
  }

  private async isNotificationRecentlyTriggered(eventCode: string) {
    const rule = await this.prisma.notificationRule.findUnique({
      where: { eventCode },
      select: { lastTriggeredAt: true }
    });
    if (!rule?.lastTriggeredAt) return false;
    return Date.now() - rule.lastTriggeredAt.getTime() < 60 * 60 * 1000;
  }

  private formatPlatformAuthorizationContent(platforms: PlatformInterfaceStatus[], reason: string) {
    if (!platforms.length) return '';
    return `${platforms.map((platform) => platform.displayName).join('、')} ${reason}`;
  }

  private applyTokenAuthorizationStatus(
    status: PlatformInterfaceStatus['authorizationStatus'],
    tokenExpiresAt: Date | null
  ): PlatformInterfaceStatus['authorizationStatus'] {
    if (status !== 'configured' || !tokenExpiresAt) return status;
    const diffMs = tokenExpiresAt.getTime() - Date.now();
    if (diffMs <= 0) return 'expired';
    return diffMs <= 7 * 24 * 60 * 60 * 1000 ? 'expiring' : status;
  }

  private getAuthorizationMessage(
    definition: PlatformDefinition,
    status: PlatformInterfaceStatus['authorizationStatus']
  ) {
    if (status === 'not_configured') return `${definition.displayName} 授权未配置`;
    if (status === 'expired') return `${definition.displayName} 授权已过期`;
    if (status === 'expiring') return `${definition.displayName} 授权即将过期`;
    return null;
  }

  private extractTokenExpiresAt(metadata: unknown) {
    const data = this.toObject(metadata);
    const value = data?.tokenExpiresAt ?? data?.token_expires_at;
    if (typeof value !== 'string' && !(value instanceof Date)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private async getPlatformLiveComponentStatus(
    definition: PlatformDefinition
  ): Promise<ComponentStatus> {
    if (definition.platform === 'file-storage') return this.fileStorageStatus();
    if (definition.platform === 'automation-service') return this.automationWorkers();
    if (definition.platform === 'telegram') {
      if (await this.platformHasApiPingUrl(definition)) {
        const ping = await this.testConfiguredPlatformApi(definition);
        return {
          name: definition.displayName,
          status: ping.healthStatus,
          latencyMs: ping.latencyMs,
          message: ping.message,
          checkedAt: new Date().toISOString()
        };
      }
      const count = await this.prisma.telegramConfig.count({
        where: { enabled: true, deletedAt: null }
      });
      return {
        name: definition.displayName,
        status: 'warning',
        latencyMs: null,
        message:
          count > 0
            ? 'Telegram 已启用配置；平台状态未发送 Telegram API，请使用通知中心真实发送测试或配置 Ping URL。'
            : '未启用 Telegram 配置',
        checkedAt: new Date().toISOString()
      };
    }
    const ping = await this.testConfiguredPlatformApi(definition);
    return {
      name: definition.displayName,
      status: ping.healthStatus,
      latencyMs: ping.latencyMs,
      message: ping.message,
      checkedAt: new Date().toISOString()
    };
  }

  private async getPlatformAuthorizationStatus(
    definition: PlatformDefinition
  ): Promise<PlatformInterfaceStatus['authorizationStatus']> {
    if (definition.authorizationStatus === 'not_required') return 'not_required';
    if (definition.platform === 'telegram') {
      const count = await this.prisma.telegramConfig.count({
        where: { enabled: true, deletedAt: null }
      });
      return count > 0 ? 'configured' : 'not_configured';
    }
    const authorization = await this.getPlatformAuthorizationResponse(definition, {
      includeBusinessApiOperationEvidence: false
    });
    return authorization.configured ? 'configured' : 'not_configured';
  }

  private getPlatformStatsWindowStart() {
    return new Date(Date.now() - PLATFORM_STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  }

  private async getPlatformStatsByAlias(aliases: string[], statsWindowStart: Date) {
    if (!aliases.length) return new Map<string, PlatformLogStats>();
    if (typeof this.prisma.$queryRaw !== 'function') {
      return this.getPlatformStatsByAliasWithPrisma(aliases, statsWindowStart);
    }

    try {
      const retryCondition = PrismaNamespace.sql`(
        lower(sync_type) LIKE '%retry%'
        OR lower(COALESCE(metadata->>'action', '')) = 'retry'
        OR COALESCE(metadata->>'retry', '') = 'true'
        OR (
          COALESCE(metadata->>'retryCount', '') ~ '^[0-9]+$'
          AND (metadata->>'retryCount')::int > 0
        )
        OR (
          COALESCE(metadata->>'retry_count', '') ~ '^[0-9]+$'
          AND (metadata->>'retry_count')::int > 0
        )
        OR (
          COALESCE(metadata->>'attempt', '') ~ '^[0-9]+$'
          AND (metadata->>'attempt')::int > 1
        )
        OR (
          COALESCE(metadata->>'attemptNo', '') ~ '^[0-9]+$'
          AND (metadata->>'attemptNo')::int > 1
        )
        OR (
          COALESCE(metadata->>'attempt_no', '') ~ '^[0-9]+$'
          AND (metadata->>'attempt_no')::int > 1
        )
      )`;
      const rows = await this.prisma.$queryRaw<PlatformLogStatsRow[]>`
        SELECT
          platform,
          COALESCE(SUM(GREATEST(request_count, 0)), 0) AS "requestCount",
          COALESCE(
            SUM(
              CASE
                WHEN request_count <= 0 THEN 0
                WHEN ROUND(request_count * LEAST(GREATEST(error_rate::numeric, 0), 1)) > 0
                  THEN ROUND(request_count * LEAST(GREATEST(error_rate::numeric, 0), 1))::int
                WHEN status::text = 'failed' THEN request_count
                ELSE 0
              END
            ),
            0
          ) AS "failedRequestCount",
          COUNT(*) FILTER (WHERE status::text = 'failed') AS "failureLogCount",
          MAX(CASE WHEN status::text = 'failed' THEN COALESCE(finished_at, created_at) END) AS "lastFailureAt",
          COUNT(*) FILTER (WHERE ${retryCondition}) AS "retryLogCount",
          MAX(CASE WHEN ${retryCondition} THEN COALESCE(finished_at, created_at) END) AS "lastRetryAt"
        FROM platform_sync_logs
        WHERE platform IN (${PrismaNamespace.join(aliases)})
          AND created_at >= ${statsWindowStart}
          AND request_count > 0
          AND sync_type <> 'authorization_config'
          AND sync_type <> 'oauth_start'
          AND sync_type <> 'oauth_callback'
          AND sync_type <> 'oauth_token_exchange'
          AND sync_type <> 'oauth_token_refresh'
          AND sync_type <> 'reauthorize'
          AND COALESCE(metadata->>'action', '') <> 'authorization_config'
          AND COALESCE(metadata->>'action', '') <> 'oauth_start'
          AND COALESCE(metadata->>'action', '') <> 'oauth_callback'
          AND COALESCE(metadata->>'action', '') <> 'oauth_token_exchange'
          AND COALESCE(metadata->>'action', '') <> 'oauth_token_refresh'
          AND COALESCE(metadata->>'action', '') <> 'reauthorize'
        GROUP BY platform
      `;
      if (!Array.isArray(rows) || rows.some((row) => typeof row.platform !== 'string')) {
        throw new Error('Unexpected platform stats row shape');
      }
      return new Map(rows.map((row) => [row.platform, this.toPlatformLogStatsFromRow(row)]));
    } catch {
      return this.getPlatformStatsByAliasWithPrisma(aliases, statsWindowStart);
    }
  }

  private async getPlatformStatsByAliasWithPrisma(aliases: string[], statsWindowStart: Date) {
    const logs = await this.prisma.platformSyncLog.findMany({
      where: {
        platform: { in: aliases },
        createdAt: { gte: statsWindowStart }
      },
      orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }]
    });
    return this.buildPlatformStatsByAliasFromLogs(
      logs.filter((log) => this.isPlatformExecutionEvidenceLog(log))
    );
  }

  private buildPlatformStatsByAliasFromLogs(logs: PlatformSyncLog[]) {
    const logsByAlias = new Map<string, PlatformSyncLog[]>();
    for (const log of logs) {
      const items = logsByAlias.get(log.platform) ?? [];
      items.push(log);
      logsByAlias.set(log.platform, items);
    }
    return new Map(
      Array.from(logsByAlias.entries()).map(([alias, items]) => [
        alias,
        this.calculatePlatformLogStats(items)
      ])
    );
  }

  private getPlatformStatsForDefinition(
    statsByAlias: Map<string, PlatformLogStats>,
    definition: PlatformDefinition
  ): PlatformLogStats {
    let requestCount = 0;
    let failedRequestCount = 0;
    let failureLogCount = 0;
    let lastFailureAt: Date | null = null;
    let retryLogCount = 0;
    let lastRetryAt: Date | null = null;

    for (const alias of definition.logAliases) {
      const stats = statsByAlias.get(alias);
      if (!stats) continue;
      requestCount += stats.requestCount;
      failedRequestCount += stats.failedRequestCount;
      failureLogCount += stats.failureLogCount;
      lastFailureAt = this.pickLatestDate(lastFailureAt, stats.lastFailureAt);
      retryLogCount += stats.retryLogCount;
      lastRetryAt = this.pickLatestDate(lastRetryAt, stats.lastRetryAt);
    }

    return {
      requestCount,
      failedRequestCount,
      failureLogCount,
      lastFailureAt,
      retryLogCount,
      lastRetryAt,
      errorRate: this.formatRatio(requestCount === 0 ? 0 : failedRequestCount / requestCount)
    };
  }

  private toPlatformLogStatsFromRow(row: PlatformLogStatsRow): PlatformLogStats {
    const requestCount = this.getCountNumber(row.requestCount);
    const failedRequestCount = this.getCountNumber(row.failedRequestCount);
    return {
      requestCount,
      failedRequestCount,
      failureLogCount: this.getCountNumber(row.failureLogCount),
      lastFailureAt: row.lastFailureAt,
      retryLogCount: this.getCountNumber(row.retryLogCount),
      lastRetryAt: row.lastRetryAt,
      errorRate: this.formatRatio(requestCount === 0 ? 0 : failedRequestCount / requestCount)
    };
  }

  private calculatePlatformLogStats(logs: PlatformSyncLog[]): PlatformLogStats {
    let requestCount = 0;
    let failedRequestCount = 0;
    let failureLogCount = 0;
    let lastFailureAt: Date | null = null;
    let retryLogCount = 0;
    let lastRetryAt: Date | null = null;

    for (const log of logs) {
      const currentRequestCount = Math.max(0, log.requestCount);
      const currentFailedRequestCount = this.getFailedRequestCount(log);
      const logTime = log.finishedAt ?? log.createdAt;
      const isFailure = log.status === 'failed';
      const isRetry = this.isRetryPlatformLog(log);

      requestCount += currentRequestCount;
      failedRequestCount += currentFailedRequestCount;
      if (isFailure) {
        failureLogCount += 1;
        lastFailureAt = this.pickLatestDate(lastFailureAt, logTime);
      }
      if (isRetry) {
        retryLogCount += 1;
        lastRetryAt = this.pickLatestDate(lastRetryAt, logTime);
      }
    }

    return {
      requestCount,
      failedRequestCount,
      failureLogCount,
      lastFailureAt,
      retryLogCount,
      lastRetryAt,
      errorRate: this.formatRatio(requestCount === 0 ? 0 : failedRequestCount / requestCount)
    };
  }

  private getFailedRequestCount(log: PlatformSyncLog) {
    const requestCount = Math.max(0, log.requestCount);
    if (requestCount === 0) return 0;
    const errorRate = this.clampRatio(this.getDecimalNumber(log.errorRate));
    const failedByRate = Math.round(requestCount * errorRate);
    if (failedByRate > 0) return failedByRate;
    return log.status === 'failed' ? requestCount : 0;
  }

  private isRetryPlatformLog(log: PlatformSyncLog) {
    const syncType = log.syncType.toLowerCase();
    const metadata = this.toObject(log.metadata);
    const action = typeof metadata?.action === 'string' ? metadata.action.toLowerCase() : '';
    const retryCount = Number(metadata?.retryCount ?? metadata?.retry_count ?? 0);
    const attempt = Number(metadata?.attempt ?? metadata?.attemptNo ?? metadata?.attempt_no ?? 1);

    return (
      syncType.includes('retry') ||
      action === 'retry' ||
      metadata?.retry === true ||
      retryCount > 0 ||
      attempt > 1
    );
  }

  private pickLatestDate(current: Date | null, candidate: Date | null) {
    if (!candidate) return current;
    if (!current) return candidate;
    return candidate.getTime() > current.getTime() ? candidate : current;
  }

  private getDecimalNumber(value: unknown) {
    const numberValue =
      value && typeof value === 'object' && 'toString' in value
        ? Number(value.toString())
        : Number(value);
    return Number.isFinite(numberValue) ? numberValue : 0;
  }

  private clampRatio(value: number) {
    if (!Number.isFinite(value)) return 0;
    if (value < 0) return 0;
    if (value > 1) return 1;
    return value;
  }

  private formatRatio(value: number) {
    return this.clampRatio(value).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  }

  private getPlatformDefinition(platform: string) {
    const normalizedPlatform = this.normalizeCode(platform, 'platform');
    const definition = this.getPlatformDefinitions().find((item) =>
      item.logAliases.includes(normalizedPlatform)
    );
    if (!definition) throw new BadRequestException('platform is invalid');
    return definition;
  }

  private getPlatformDefinitions(): PlatformDefinition[] {
    return [
      {
        platform: 'telegram',
        displayName: 'Telegram',
        logAliases: ['telegram'],
        authorizationStatus: 'required'
      },
      {
        platform: 'file-storage',
        displayName: '文件存储',
        logAliases: ['file-storage', 'storage'],
        authorizationStatus: 'not_required'
      },
      {
        platform: 'automation-service',
        displayName: '自动化服务',
        logAliases: ['automation-service', 'automation'],
        authorizationStatus: 'not_required'
      }
    ];
  }

  private getQueueStatus(
    waitingCount: number,
    activeCount: number,
    failedCount: number,
    delayedCount: number
  ): OpsHealthStatus {
    if (failedCount > 0) return 'error';
    if (waitingCount >= 100 || delayedCount >= 20) return 'warning';
    if (activeCount >= 20) return 'warning';
    return 'normal';
  }

  private getDiskStatus(usagePercent: number): OpsHealthStatus {
    if (!Number.isFinite(usagePercent)) return 'unknown';
    if (usagePercent >= 90) return 'critical';
    if (usagePercent >= 80) return 'warning';
    return 'normal';
  }

  private parseHealthStatus(value: unknown, strict: true): OpsHealthStatus;
  private parseHealthStatus(value: unknown, strict?: false): OpsHealthStatus | undefined;
  private parseHealthStatus(value: unknown, strict = true) {
    if (value === undefined || value === null || value === '') {
      if (strict) throw new BadRequestException('status is required');
      return undefined;
    }
    if (
      value === 'normal' ||
      value === 'warning' ||
      value === 'error' ||
      value === 'critical' ||
      value === 'unknown'
    ) {
      return value;
    }
    throw new BadRequestException('status is invalid');
  }

  private parseCronStatus(value: unknown, strict: true): CronJobLogStatus;
  private parseCronStatus(value: unknown, strict?: false): CronJobLogStatus | undefined;
  private parseCronStatus(value: unknown, strict = true) {
    if (value === undefined || value === null || value === '') {
      if (strict) throw new BadRequestException('status is required');
      return undefined;
    }
    if (value === 'running' || value === 'success' || value === 'failed' || value === 'skipped') {
      return value;
    }
    throw new BadRequestException('cron status is invalid');
  }

  private parsePlatformSyncStatus(value: unknown, strict: true): PlatformSyncLogStatus;
  private parsePlatformSyncStatus(
    value: unknown,
    strict?: false
  ): PlatformSyncLogStatus | undefined;
  private parsePlatformSyncStatus(value: unknown, strict = true) {
    if (value === undefined || value === null || value === '') {
      if (strict) throw new BadRequestException('status is required');
      return undefined;
    }
    if (value === 'success' || value === 'failed') return value;
    throw new BadRequestException('platform sync status is invalid');
  }

  private parseErrorLevel(value: unknown, strict: true): ErrorLogLevel;
  private parseErrorLevel(value: unknown, strict?: false): ErrorLogLevel | undefined;
  private parseErrorLevel(value: unknown, strict = true) {
    if (value === undefined || value === null || value === '') {
      if (strict) throw new BadRequestException('level is required');
      return undefined;
    }
    if (value === 'info' || value === 'warn' || value === 'error' || value === 'fatal') {
      return value;
    }
    throw new BadRequestException('level is invalid');
  }

  private normalizeRequiredString(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(`${field} is required`);
    }
    return value.trim();
  }

  private normalizeNullableString(value: string | null | undefined) {
    if (value === null || value === undefined) return null;
    const normalized = value.trim();
    return normalized || null;
  }

  private isEnvFlagEnabled(value: string | null | undefined) {
    return APPLE_WORKER_DISABLED_VALUES.has((value ?? '').trim().toLowerCase());
  }

  private normalizeCode(value: unknown, field: string) {
    const normalized = this.normalizeRequiredString(value, field);
    if (!/^[a-zA-Z0-9_.:-]+$/.test(normalized)) {
      throw new BadRequestException(`${field} format is invalid`);
    }
    return normalized;
  }

  private normalizeNullableCode(value: unknown, field: string) {
    if (value === undefined || value === null || value === '') return null;
    return this.normalizeCode(value, field);
  }

  private getMetricNumber(value: unknown) {
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
  }

  private getCountNumber(value: bigint | number | string | null) {
    const numberValue = typeof value === 'bigint' ? Number(value) : Number(value ?? 0);
    if (!Number.isFinite(numberValue)) return 0;
    return Math.max(0, Math.trunc(numberValue));
  }

  private getCountNumberValue(value: unknown) {
    const numberValue = Number(value ?? 0);
    if (!Number.isFinite(numberValue)) return 0;
    return Math.max(0, Math.trunc(numberValue));
  }

  private getNullableNumber(value: unknown) {
    if (value === null || value === undefined || value === '') return null;
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
  }

  private toNullableJson(value: unknown) {
    if (value === undefined || value === null) return PrismaNamespace.JsonNull;
    return value as Prisma.InputJsonValue;
  }

  private toObject(value: unknown) {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private toAuditJson(data: unknown) {
    return JSON.parse(JSON.stringify(data)) as Prisma.InputJsonValue;
  }

  private toQueueStatusResponse(log: QueueStatusLog): QueueStatusLogResponse {
    return log;
  }

  private toPlatformSyncResponse(log: PlatformSyncLog): PlatformSyncLogResponse {
    return {
      ...log,
      errorRate: log.errorRate.toString()
    };
  }

  private toHealthSnapshotResponse(snapshot: SystemHealthSnapshot): SystemHealthSnapshotResponse {
    return {
      ...snapshot,
      diskUsage: snapshot.diskUsage?.toString() ?? null
    };
  }

  private toErrorLogResponse(log: ErrorLog) {
    return log;
  }

  private toPage<T>(items: T[], total: number, pagination: { page: number; pageSize: number }) {
    return {
      items,
      total,
      page: pagination.page,
      pageSize: pagination.pageSize
    };
  }
}
