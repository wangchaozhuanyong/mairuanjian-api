export interface Role {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  rolePermissions?: Array<{
    permission: Permission;
  }>;
  _count?: {
    userRoles: number;
  };
}

export interface Permission {
  id: string;
  name: string;
  code: string;
  module: string;
  action: string;
}

export interface CurrentUser {
  id: string;
  username: string;
  displayName: string;
  roles: string[];
  permissions: string[];
}

export interface ManagedUser {
  id: string;
  username: string;
  displayName: string;
  phone?: string | null;
  email?: string | null;
  status: 'active' | 'disabled';
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
  roles: Role[];
  roleIds: string[];
}

export interface AuditLog {
  id: string;
  module: string;
  action: string;
  objectType?: string | null;
  objectId?: string | null;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
  remark?: string | null;
  createdAt: string;
  user?: {
    id: string;
    username: string;
    displayName: string;
  } | null;
}

export interface SourcePlatform {
  id: string;
  name: string;
  feeRate: string;
  feeFixed: string;
  status: 'active' | 'disabled';
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CodeDeliveryAdapterAuthMode = 'none' | 'bearer' | 'x_api_key';

export interface SourcePlatformDeliveryAdapterConfig {
  platformId: string;
  platformName: string;
  configured: boolean;
  endpointUrl?: string | null;
  authMode: CodeDeliveryAdapterAuthMode;
  hasAccessToken: boolean;
  accessTokenTail?: string | null;
  retryMaxAttempts: number;
  retryDelayMs: number;
  rateLimitMaxPerMinute: number;
  updatedAt?: string | null;
}

export type PaidCurrency = 'CNY' | 'MYR' | 'USD' | 'USDT';

export interface OrderEntryP2pExchangeRateQuote {
  provider: string;
  available: boolean;
  merchantBuyRateToRmb?: string;
  merchantSellRateToRmb?: string;
  midRateToRmb?: string;
  adCount: number;
  usedAdCount: number;
  errorMessage?: string;
}

export interface OrderEntryExchangeRateQuote {
  paidCurrency: PaidCurrency;
  available: boolean;
  rateToRmb: string;
  rawRateToRmb: string;
  bufferPercent: string;
  source: 'fixed' | 'free_daily' | 'p2p_otc';
  provider: string;
  collectedAt: string;
  expiresAt: string;
  errorMessage?: string;
  merchantBuyRateToRmb?: string;
  merchantSellRateToRmb?: string;
  midRateToRmb?: string;
  p2pQuotes?: OrderEntryP2pExchangeRateQuote[];
}

export interface AppleAccountSourceChannel {
  id: string;
  name: string;
  status: 'active' | 'disabled';
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AppleAccountOwnershipType = 'consigned' | 'sold';

export interface Customer {
  id: string;
  name: string;
  maskedPhone?: string | null;
  phoneTail?: string | null;
  wechat?: string | null;
  sourcePlatformId?: string | null;
  sourcePlatform?: Pick<SourcePlatform, 'id' | 'name'> | null;
  tags: string[];
  remark?: string | null;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface RevealedCustomerPhone {
  customerId: string;
  phone: string;
  revealedAt: string;
}

export interface MessageTemplate {
  id: string;
  name: string;
  type: 'renewal' | 'delivery' | 'after_sale' | 'notification' | 'custom';
  channel: 'internal' | 'telegram' | 'customer_service';
  content: string;
  variables: string[];
  status: 'active' | 'disabled';
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NotificationLevel = 'info' | 'warning' | 'error' | 'critical';
export type NotificationLogStatus = 'pending' | 'sent' | 'failed' | 'skipped';
export type TelegramTestStatus = 'not_tested' | 'success' | 'failed';

export interface NotificationRule {
  id: string;
  name: string;
  eventCode: string;
  module: string;
  level: NotificationLevel;
  enabled: boolean;
  channels: Array<'telegram' | 'system'>;
  recipients?: Record<string, unknown> | null;
  triggerCondition?: Record<string, unknown> | null;
  rateLimit?: Record<string, unknown> | null;
  lastTriggeredAt?: string | null;
  createdAt: string;
  updatedAt: string;
  templates?: NotificationTemplate[];
}

export interface NotificationTemplate {
  id: string;
  name: string;
  eventCode: string;
  ruleId?: string | null;
  channel: 'telegram' | 'system';
  title: string;
  content: string;
  variables: Array<string | Record<string, unknown>>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  rule?: Pick<
    NotificationRule,
    'id' | 'name' | 'eventCode' | 'module' | 'level' | 'enabled'
  > | null;
}

export interface NotificationLog {
  id: string;
  ruleId?: string | null;
  eventCode: string;
  module: string;
  channel: 'telegram' | 'system';
  recipient?: string | null;
  recipientUserId?: string | null;
  title: string;
  contentDigest: string;
  payload?: Record<string, unknown> | null;
  status: NotificationLogStatus;
  errorMessage?: string | null;
  retryCount: number;
  triggeredAt: string;
  sentAt?: string | null;
  readAt?: string | null;
  createdAt: string;
}

export interface NavigationNotificationBadge {
  sectionKey: string;
  label: string;
  count: number;
  todoCount: number;
  failedCount: number;
}

export interface NavigationNotificationBadges {
  totalCount: number;
  todoCount: number;
  failedCount: number;
  items: NavigationNotificationBadge[];
  generatedAt: string;
}

export type NavigationItemBadgeTone =
  | 'blue'
  | 'green'
  | 'orange'
  | 'red'
  | 'purple'
  | 'cyan'
  | 'neutral';

export interface NavigationItemBadge {
  itemKey: string;
  label: string;
  count: number;
  tone: NavigationItemBadgeTone;
  description: string;
}

export interface NavigationItemBadges {
  totalCount: number;
  items: NavigationItemBadge[];
  generatedAt: string;
}

export interface TelegramConfig {
  id: string;
  notificationName: string;
  enabled: boolean;
  hasBotToken: boolean;
  botTokenTail?: string | null;
  chatId: string;
  notificationLevel: NotificationLevel;
  silentStartTime?: string | null;
  silentEndTime?: string | null;
  retryCount: number;
  lastTestStatus: TelegramTestStatus;
  lastTestError?: string | null;
  lastTestAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationOverview {
  enabledRuleCount: number;
  failedLogCount: number;
  unreadCount: number;
  telegramCount: number;
  recentLogs: NotificationLog[];
}

export type LoginLogStatus = 'success' | 'failed' | 'blocked';
export type IpWhitelistScope = 'admin' | 'api' | 'automation';
export type SensitiveAccessApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export interface SecurityUserSnapshot {
  id: string;
  username: string;
  displayName: string;
}

export interface LoginLog {
  id: string;
  userId?: string | null;
  user?: SecurityUserSnapshot | null;
  username: string;
  status: LoginLogStatus;
  failureReason?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  location?: string | null;
  abnormal: boolean;
  createdAt: string;
}

export interface ActiveSession {
  id: string;
  userId: string;
  user: SecurityUserSnapshot;
  ip?: string | null;
  userAgent?: string | null;
  lastActiveAt: string;
  expiresAt: string;
  revokedAt?: string | null;
  createdAt: string;
}

export interface SecuritySetting {
  id?: string | null;
  key: string;
  value: Record<string, unknown>;
  remark?: string | null;
  updatedByUserId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface MyMfaStatus {
  enabled: boolean;
  configured: boolean;
  recoveryCodeCount: number;
  enabledAt?: string | null;
  lastUsedAt?: string | null;
  disabledAt?: string | null;
}

export interface MyMfaSetup extends MyMfaStatus {
  secret: string;
  otpauthUrl: string;
}

export interface MyMfaEnableResult extends MyMfaStatus {
  recoveryCodes: string[];
}

export interface IpWhitelist {
  id: string;
  ipOrCidr: string;
  scope: IpWhitelistScope;
  enabled: boolean;
  remark?: string | null;
  createdByUserId?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

export interface SensitiveAccessLog {
  id: string;
  userId?: string | null;
  user?: SecurityUserSnapshot | null;
  module: string;
  fieldName: string;
  objectType: string;
  objectId?: string | null;
  accessReason?: string | null;
  approved: boolean;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

export interface SensitiveAccessApproval {
  id: string;
  requesterId: string;
  requester: SecurityUserSnapshot;
  approverId?: string | null;
  approver?: SecurityUserSnapshot | null;
  module: string;
  fieldName: string;
  objectType: string;
  objectId?: string | null;
  reason: string;
  status: SensitiveAccessApprovalStatus;
  decisionNote?: string | null;
  approvedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityOverview {
  failedLoginCount: number;
  abnormalLoginCount: number;
  activeSessionCount: number;
  pendingApprovalCount: number;
  enabledWhitelistCount: number;
  recentLoginLogs: LoginLog[];
}

export type DataJobStatus = 'pending' | 'running' | 'success' | 'failed' | 'cancelled';
export type BackupJobType = 'database' | 'files' | 'config';
export type DataDictionaryStatus = 'active' | 'disabled';

export interface BackupJob {
  id: string;
  jobType: BackupJobType;
  status: DataJobStatus;
  storagePath?: string | null;
  fileSize?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  errorMessage?: string | null;
  remark?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
}

export interface RestoreJob {
  id: string;
  backupJobId?: string | null;
  backupJob?: Pick<BackupJob, 'id' | 'jobType' | 'status' | 'storagePath' | 'createdAt'> | null;
  status: DataJobStatus;
  restoreScope: string;
  approvalNote?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  errorMessage?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
}

export interface DataImportJob {
  id: string;
  module: string;
  filePath?: string | null;
  status: DataJobStatus;
  totalCount: number;
  successCount: number;
  failedCount: number;
  errorReport?: string | null;
  remark?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
  finishedAt?: string | null;
}

export interface DataExportJob {
  id: string;
  module: string;
  exportScope?: Record<string, unknown> | null;
  fields: string[];
  containsSensitive: boolean;
  status: DataJobStatus;
  filePath?: string | null;
  downloadExpiresAt?: string | null;
  errorMessage?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
  finishedAt?: string | null;
}

export interface RecycleBinRecord {
  id: string;
  module: string;
  objectType: string;
  objectId?: string | null;
  objectLabel: string;
  snapshotData?: Record<string, unknown> | null;
  deletedById?: string | null;
  deletedBy?: SecurityUserSnapshot | null;
  deletedAt: string;
  restoredById?: string | null;
  restoredBy?: SecurityUserSnapshot | null;
  restoredAt?: string | null;
}

export interface DataCleanupJob {
  id: string;
  module: string;
  cleanupScope?: Record<string, unknown> | null;
  status: DataJobStatus;
  affectedCount: number;
  approvalNote?: string | null;
  errorMessage?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
  finishedAt?: string | null;
}

export interface DataCleanupPreview {
  jobId: string;
  module: string;
  cleanupScope: Record<string, unknown>;
  estimatedAffectedCount: number;
}

export interface DuplicateMergeJob {
  id: string;
  module: string;
  matchRule?: Record<string, unknown> | null;
  primaryObjectId?: string | null;
  duplicateObjectIds: string[];
  status: DataJobStatus;
  affectedCount: number;
  approvalNote?: string | null;
  errorMessage?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
  finishedAt?: string | null;
}

export interface DataDictionary {
  id: string;
  group: string;
  code: string;
  label: string;
  value?: string | null;
  sortOrder: number;
  status: DataDictionaryStatus;
  remark?: string | null;
  createdByUserId?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  updatedByUserId?: string | null;
  updatedBy?: SecurityUserSnapshot | null;
  createdAt: string;
  updatedAt: string;
}

export interface SystemParameter {
  id: string | null;
  key: string;
  value: Record<string, unknown>;
  group: string;
  remark?: string | null;
  updatedByUserId?: string | null;
  updatedBy?: SecurityUserSnapshot | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface DataCenterOverview {
  failedBackupCount: number;
  runningImportCount: number;
  runningExportCount: number;
  recycleBinCount: number;
  dictionaryCount: number;
  recentBackupJobs: BackupJob[];
  recentImportJobs: DataImportJob[];
  recentExportJobs: DataExportJob[];
}

export type OpsHealthStatus = 'normal' | 'warning' | 'error' | 'critical' | 'unknown';
export type CronJobLogStatus = 'running' | 'success' | 'failed' | 'skipped';
export type PlatformSyncLogStatus = 'success' | 'failed';
export type ErrorLogLevel = 'info' | 'warn' | 'error' | 'fatal';

export interface OpsComponentStatus {
  name: string;
  status: OpsHealthStatus;
  latencyMs?: number | null;
  message: string;
  checkedAt: string;
  metrics?: Record<string, unknown>;
}

export interface FullAutomationEnvFileReport {
  path: string;
  exists: boolean;
  keyCount: number;
  appliedCount: number;
  preservedInheritedCount: number;
}

export interface FullAutomationReadinessRunResult {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  failedSections?: Array<{ title: string; nextAction: string }>;
  repairSteps?: Array<{ status: string; title: string; action: string }>;
  automationEvidenceChecks?: Array<{
    key: string;
    status: OpsHealthStatus;
    message: string;
    nextActions?: string[];
  }>;
  productionDatabaseChecks?: AppleWebRuntimeDiagnosticCheck[];
  appleWebRuntimeChecks?: AppleWebRuntimeDiagnosticCheck[];
  envPrecedence?: string | null;
  envFiles?: FullAutomationEnvFileReport[];
  smokeInputDefaultTargetDir?: string | null;
  smokeInputFillPlan?: Array<{
    key: string;
    label: string;
    status: string;
    path?: string | null;
    pathArg?: string | null;
    envKey?: string | null;
    smokeCommand?: string | null;
    placeholderPaths?: string[];
    missingRequiredPaths?: string[];
    fullAutoWarnings?: string[];
    guidance?: string;
  }>;
  smokeInputChecks?: Array<{
    key: string;
    label: string;
    status: OpsHealthStatus;
    path?: string | null;
    message: string;
    nextActions?: string[];
  }>;
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
  nextActions?: string[];
}

export interface ReleaseBlockerReportItem {
  title: string;
  owner?: string | null;
  status: string;
  action: string;
  verify: string;
  evidence?: string | null;
}

export interface ReleaseBlockersRunResult {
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
  generatedAt?: string | null;
  releaseMode: 'semi_auto' | 'full_auto';
  telegramDeferred: boolean;
  envPrecedence?: string | null;
  envFiles?: FullAutomationEnvFileReport[];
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
  finalGate?: string | null;
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface FullAutomationSmokeInputsInitResult {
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
  defaultTargetDir?: string | null;
  envPrecedence?: string | null;
  envFiles?: FullAutomationEnvFileReport[];
  validForSmoke: boolean;
  results: Array<{
    key: string;
    label: string;
    pathArg?: string | null;
    envKey?: string | null;
    sourcePath?: string | null;
    targetPath?: string | null;
    status: string;
    message: string;
    warnings: string[];
  }>;
  nextActions: string[];
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface FullAutomationSmokeInputsPlanResult {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  defaultTargetDir?: string | null;
  envPrecedence?: string | null;
  envFiles?: FullAutomationEnvFileReport[];
  fillPlan: Array<{
    key: string;
    label: string;
    status: string;
    path?: string | null;
    pathArg?: string | null;
    envKey?: string | null;
    smokeCommand?: string | null;
    placeholderPaths: string[];
    missingRequiredPaths: string[];
    fullAutoWarnings: string[];
    guidance: string;
  }>;
  nextActions: string[];
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  message: string;
}

export interface FullAutomationSmokeInputsCheckResult {
  ok: boolean;
  status: OpsHealthStatus;
  exitCode: number | null;
  signal: string | null;
  command: string;
  args: string[];
  stdoutTail: string;
  stderrTail: string;
  outputTail: string;
  defaultTargetDir?: string | null;
  envPrecedence?: string | null;
  envFiles?: FullAutomationEnvFileReport[];
  checks: Array<{
    key: string;
    label: string;
    status: OpsHealthStatus;
    path?: string | null;
    message: string;
    nextActions?: string[];
  }>;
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
  taskId?: string | null;
  resultStatus?: string | null;
  checkedAt?: string | null;
  finishedAt?: string | null;
  evidenceSummary?: string | null;
  evidenceRequiredAfter?: string | null;
  workerConfigFingerprint?: string | null;
  evidenceRequiredFingerprint?: string | null;
}

export interface AppleWebRuntimeDiagnostics extends OpsComponentStatus {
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
    workerConfigFingerprint?: string | null;
    dedicatedWorkerEnabled: boolean;
    processRole: string;
    currentProcessConsumesTasks: boolean;
    workerConsumerConfigured: boolean;
    proxyConfigured: boolean;
    proxyServerMasked?: string | null;
    singBoxApiConfigured: boolean;
    singBoxApiUrlMasked?: string | null;
    singBoxApiSecretConfigured: boolean;
    singBoxApiReachable?: boolean;
    singBoxApiHttpStatus?: number | null;
    singBoxApiProbeMessage?: string | null;
    singBoxSelector: string;
    singBoxConfigPath: string;
    singBoxConfigExists: boolean;
    sessionDir: string;
    sessionDirExists: boolean;
    sessionDirWritable: boolean;
    ipCheckUrlHost?: string | null;
    fallbackGatewayRegions: string[];
    gatewaySubscriptionConfigured: boolean;
    gatewayNodeCount: number;
    gatewayAvailableNodeCount: number;
    playwrightPackageAvailable: boolean;
    playwrightChromiumExecutablePath?: string | null;
    playwrightChromiumExecutableExists: boolean;
    productionVerification: AppleWebProductionVerificationStatus;
  };
}

export interface AppleActionProductionVerificationStatus {
  verified: boolean;
  taskId?: string | null;
  taskType?: string | null;
  finishedAt?: string | null;
  evidenceSummary?: string | null;
  workerConfigFingerprint?: string | null;
  evidenceRequiredFingerprint?: string | null;
  verifiedTaskCount: number;
  requiredTaskCount: number;
  missingTaskTypes: string[];
}

export interface AppleActionTaskProductionVerificationStatus {
  taskType: string;
  verified: boolean;
  taskId?: string | null;
  finishedAt?: string | null;
  evidenceSummary?: string | null;
  workerConfigFingerprint?: string | null;
  evidenceRequiredFingerprint?: string | null;
}

export interface AppleActionRuntimeDiagnostics extends OpsComponentStatus {
  workerConfigured: boolean;
  checks: AppleWebRuntimeDiagnosticCheck[];
  config: {
    commandConfigured: boolean;
    disabledByEnv: boolean;
    usingBuiltInDefault: boolean;
    argsCount: number;
    argsParseOk: boolean;
    argsParseError?: string | null;
    timeoutMs: number;
    strict: boolean;
    workerConfigFingerprint?: string | null;
    supportedTaskTypes: string[];
    productionVerification: AppleActionProductionVerificationStatus;
    productionVerificationByTaskType: AppleActionTaskProductionVerificationStatus[];
  };
}

export interface AppleBalanceProductionVerificationStatus {
  verified: boolean;
  taskId?: string | null;
  finishedAt?: string | null;
  balance?: string | null;
  currency?: string | null;
  evidenceSummary?: string | null;
  workerConfigFingerprint?: string | null;
  evidenceRequiredFingerprint?: string | null;
}

export interface AppleBalanceRuntimeDiagnostics extends OpsComponentStatus {
  workerConfigured: boolean;
  checks: AppleWebRuntimeDiagnosticCheck[];
  config: {
    commandConfigured: boolean;
    disabledByEnv: boolean;
    usingBuiltInDefault: boolean;
    argsCount: number;
    argsParseOk: boolean;
    argsParseError?: string | null;
    timeoutMs: number;
    strict: boolean;
    workerConfigFingerprint?: string | null;
    supportedTaskTypes: string[];
    productionVerification: AppleBalanceProductionVerificationStatus;
  };
}

export interface OpsQueueCurrent {
  queueName: string;
  waitingCount: number;
  activeCount: number;
  failedCount: number;
  delayedCount: number;
  status: OpsHealthStatus;
  checkedAt: string;
}

export interface QueueStatusLog {
  id: string;
  queueName: string;
  waitingCount: number;
  activeCount: number;
  failedCount: number;
  delayedCount: number;
  status: OpsHealthStatus;
  checkedAt: string;
}

export interface CronJobLog {
  id: string;
  jobName: string;
  status: CronJobLogStatus;
  startedAt?: string | null;
  finishedAt?: string | null;
  errorMessage?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface PlatformCurrentStatus {
  platform: string;
  status: OpsHealthStatus;
  syncType?: string | null;
  lastCheckedAt?: string | null;
  requestCount: number;
  failedRequestCount?: number;
  failureLogCount?: number;
  lastFailureAt?: string | null;
  retryLogCount?: number;
  lastRetryAt?: string | null;
  errorRate: string;
  errorMessage?: string | null;
}

export interface PlatformSyncLog {
  id: string;
  platform: string;
  syncType: string;
  status: PlatformSyncLogStatus;
  requestCount: number;
  errorRate: string;
  errorMessage?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export type PlatformAuthorizationStatus =
  | 'configured'
  | 'expiring'
  | 'expired'
  | 'not_configured'
  | 'not_required'
  | 'unknown';

export interface PlatformInterfaceStatus {
  platform: string;
  displayName: string;
  status: OpsHealthStatus;
  authorizationStatus: PlatformAuthorizationStatus;
  tokenExpiresAt?: string | null;
  lastSyncAt?: string | null;
  lastFailureReason?: string | null;
  requestCount: number;
  failedRequestCount: number;
  failureLogCount: number;
  lastFailureAt?: string | null;
  retryLogCount: number;
  lastRetryAt?: string | null;
  errorRate: string;
  canReauthorize: boolean;
  canTestConnection: boolean;
  latestLog?: PlatformSyncLog | null;
  message: string;
}

export type PlatformAuthMode = 'oauth' | 'manual_token' | 'app_credentials';
export type PlatformApiAuthMode = 'bearer' | 'x_api_key' | 'none';
export type PlatformApiPingMethod = 'GET' | 'POST';
export type PlatformBusinessApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type PlatformApiSignatureMode = 'none' | 'hmac_sha256';
export type PlatformApiSignatureDigestEncoding = 'hex' | 'base64';
export type PlatformCallbackSignatureLocation = 'header' | 'query';

export interface PlatformBusinessApiOperation {
  code: string;
  name?: string | null;
  method: PlatformBusinessApiMethod;
  url: string;
  syncType: string;
  idempotencyKeyTemplate?: string | null;
  payloadTemplate?: unknown | null;
  requestHeadersTemplate?: Record<string, string | number | boolean> | null;
  responseSuccessPath?: string | null;
  responseSuccessValues: string[];
  responseFailureValues: string[];
  responseCodePath?: string | null;
  responseSuccessCodes: string[];
  responseFailureCodes: string[];
  responseMessagePath?: string | null;
}

export interface PlatformBusinessApiOperationEvidence {
  operationCode: string;
  operationName?: string | null;
  operationSource: 'default' | 'operation';
  syncType: string;
  operationConfigFingerprint: string;
  verified: boolean;
  lastSuccessAt?: string | null;
  logId?: string | null;
  httpStatus?: number | null;
  latencyMs?: number | null;
  requestCount: number;
  idempotencyKeyTail?: string | null;
  message?: string | null;
  responseSuccessEvidence?: {
    mode: 'configured_success_path' | 'configured_code_path' | 'standard_field';
    field: string;
    value: string;
  } | null;
}

export interface PlatformAuthorizationConfig {
  platform: string;
  displayName: string;
  configured: boolean;
  authMode: PlatformAuthMode;
  apiAuthMode: PlatformApiAuthMode;
  apiPingMethod: PlatformApiPingMethod;
  apiPingUrl?: string | null;
  businessApiMethod: PlatformBusinessApiMethod;
  businessApiUrl?: string | null;
  businessApiSyncType?: string | null;
  businessApiOperations: PlatformBusinessApiOperation[];
  businessApiOperationEvidence: PlatformBusinessApiOperationEvidence[];
  businessApiRequiredOperations: string[];
  businessApiMissingRequiredOperations: string[];
  businessApiRequiredOperationCoveragePassed: boolean;
  apiSignatureMode: PlatformApiSignatureMode;
  apiSignatureHeader?: string | null;
  apiTimestampHeader?: string | null;
  apiSignaturePayloadTemplate?: string | null;
  apiSignatureDigestEncoding: PlatformApiSignatureDigestEncoding;
  callbackSignatureMode: PlatformApiSignatureMode;
  callbackSignatureLocation: PlatformCallbackSignatureLocation;
  callbackSignatureName?: string | null;
  callbackTimestampName?: string | null;
  hasAppKey: boolean;
  appKeyTail?: string | null;
  hasAppSecret: boolean;
  hasAccessToken: boolean;
  accessTokenTail?: string | null;
  hasRefreshToken: boolean;
  refreshTokenTail?: string | null;
  tokenExpiresAt?: string | null;
  shopName?: string | null;
  scopes: string[];
  authorizationUrl?: string | null;
  tokenUrl?: string | null;
  redirectUri?: string | null;
  clientIdParam: string;
  updatedAt?: string | null;
}

export interface SavePlatformAuthorizationPayload {
  authMode?: PlatformAuthMode;
  apiAuthMode?: PlatformApiAuthMode;
  apiPingMethod?: PlatformApiPingMethod;
  apiPingUrl?: string | null;
  businessApiMethod?: PlatformBusinessApiMethod;
  businessApiUrl?: string | null;
  businessApiSyncType?: string | null;
  businessApiOperations?: PlatformBusinessApiOperation[];
  apiSignatureMode?: PlatformApiSignatureMode;
  apiSignatureHeader?: string | null;
  apiTimestampHeader?: string | null;
  apiSignaturePayloadTemplate?: string | null;
  apiSignatureDigestEncoding?: PlatformApiSignatureDigestEncoding;
  callbackSignatureMode?: PlatformApiSignatureMode;
  callbackSignatureLocation?: PlatformCallbackSignatureLocation;
  callbackSignatureName?: string | null;
  callbackTimestampName?: string | null;
  appKey?: string | null;
  appSecret?: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  shopName?: string | null;
  scopes?: string[];
  authorizationUrl?: string | null;
  tokenUrl?: string | null;
  redirectUri?: string | null;
  clientIdParam?: string | null;
  clearSecrets?: boolean;
}

export interface PlatformBusinessApiPayload {
  operation?: string | null;
  syncType?: string | null;
  idempotencyKey?: string | null;
  payload?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export interface PlatformBusinessApiResult {
  platform: string;
  operation?: string | null;
  syncType: string;
  status: OpsHealthStatus;
  message: string;
  httpStatus?: number | null;
  latencyMs?: number | null;
  log: PlatformSyncLog;
}

export type AppleWebGatewayNodeStatus = 'available' | 'unavailable' | 'unknown';

export interface AppleWebGatewayNode {
  id: string;
  name: string;
  countryCode: string;
  protocol: string;
  status: AppleWebGatewayNodeStatus;
  latencyMs?: number | null;
  lastCheckedAt?: string | null;
  failureReason?: string | null;
}

export interface AppleWebGatewayCountrySummary {
  countryCode: string;
  total: number;
  available: number;
  unavailable: number;
  unknown: number;
}

export interface AppleWebGatewayStatus {
  configured: boolean;
  subscriptionHost?: string | null;
  subscriptionUrlMasked?: string | null;
  updatedAt?: string | null;
  lastSyncedAt?: string | null;
  lastSyncStatus?: 'success' | 'failed' | null;
  lastSyncError?: string | null;
  nodeCount: number;
  availableNodeCount: number;
  countrySummary: AppleWebGatewayCountrySummary[];
  nodes: AppleWebGatewayNode[];
  sidecar: {
    engine: 'sing-box';
    mode: 'external_sidecar';
    managedByApi: false;
    message: string;
  };
}

export interface SaveAppleWebGatewaySubscriptionPayload {
  subscriptionUrl?: string | null;
  clearSubscription?: boolean;
}

export interface StartPlatformOAuthPayload {
  authorizationUrl?: string | null;
  tokenUrl?: string | null;
  redirectUri?: string | null;
  scopes?: string[];
  clientIdParam?: string | null;
}

export interface PlatformOAuthStartResult {
  platform: string;
  displayName: string;
  authorizationUrl: string;
  redirectUri: string;
  stateExpiresAt: string;
}

export interface PlatformOAuthRefreshResult {
  platform: string;
  displayName: string;
  status: 'refreshed' | 'failed';
  tokenRefreshed: boolean;
  authorization?: PlatformAuthorizationConfig | null;
  log?: PlatformSyncLog | null;
  message: string;
}

export interface ErrorLog {
  id: string;
  level: ErrorLogLevel;
  module: string;
  message: string;
  stack?: string | null;
  context?: Record<string, unknown> | null;
  occurredAt: string;
}

export interface SystemHealthSnapshot {
  id: string;
  apiStatus: OpsHealthStatus;
  dbStatus: OpsHealthStatus;
  redisStatus: OpsHealthStatus;
  storageStatus: OpsHealthStatus;
  queueStatus: OpsHealthStatus;
  workerStatus: OpsHealthStatus;
  diskUsage?: string | null;
  metrics?: Record<string, unknown> | null;
  checkedAt: string;
}

export interface OpsOverview {
  components: OpsComponentStatus[];
  queue: OpsQueueCurrent;
  workers: OpsComponentStatus;
  cronJobs: CronJobLog[];
  platformSync: PlatformCurrentStatus[];
  recentErrors: ErrorLog[];
}

export type AppAnnouncementLevel = 'info' | 'warning' | 'error';
export type AppVersionStatus = 'draft' | 'released' | 'deprecated';

export interface AppAnnouncement {
  id: string;
  title: string;
  content: string;
  level: AppAnnouncementLevel;
  enabled: boolean;
  startAt?: string | null;
  endAt?: string | null;
  createdById?: string | null;
  updatedByUserId?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  updatedBy?: SecurityUserSnapshot | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface MaintenanceWindow {
  id?: string | null;
  enabled: boolean;
  reason: string;
  allowedRoles: string[];
  allowedIps: string[];
  startAt?: string | null;
  endAt?: string | null;
  createdById?: string | null;
  updatedByUserId?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  updatedBy?: SecurityUserSnapshot | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  deletedAt?: string | null;
}

export interface FeatureFlag {
  id: string;
  key: string;
  name: string;
  enabled: boolean;
  config?: Record<string, unknown> | null;
  remark?: string | null;
  updatedByUserId?: string | null;
  updatedBy?: SecurityUserSnapshot | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface EffectiveFeatureFlag {
  key: string;
  enabled: boolean;
  config?: Record<string, unknown> | null;
  updatedAt: string;
}

export interface AppVersion {
  id: string;
  version: string;
  title: string;
  status: AppVersionStatus;
  releaseNotes: string;
  impactModules: string[];
  releasedAt?: string | null;
  createdById?: string | null;
  createdBy?: SecurityUserSnapshot | null;
  createdAt: string;
}

export interface MaintenanceOverview {
  enabledAnnouncementCount: number;
  maintenanceModeEnabled: boolean;
  activeMaintenanceWindow: MaintenanceWindow;
  enabledFeatureFlagCount: number;
  latestVersion?: AppVersion | null;
  recentAnnouncements: AppAnnouncement[];
  recentVersions: AppVersion[];
}

export type LaunchChecklistStatus = 'pending' | 'in_progress' | 'passed' | 'blocked' | 'waived';
export type LaunchChecklistPriority = 'P0' | 'P1' | 'P2';

export interface LaunchChecklistItem {
  id: string;
  category: string;
  title: string;
  priority: LaunchChecklistPriority;
  status: LaunchChecklistStatus;
  owner?: string | null;
  evidence?: string | null;
  remark?: string | null;
  updatedAt?: string | null;
}

export interface LaunchChecklist {
  items: LaunchChecklistItem[];
  updatedAt?: string | null;
  updatedBy?: SecurityUserSnapshot | null;
}

export interface Attachment {
  id: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: string;
  businessModule?: string | null;
  objectType?: string | null;
  objectId?: string | null;
  purpose?: string | null;
  remark?: string | null;
  createdAt: string;
  createdBy?: {
    id: string;
    username: string;
    displayName: string;
  } | null;
}

export interface AppleAccount {
  id: string;
  appleIdMasked: string;
  appleIdTail: string;
  region: string;
  currency: string;
  currentBalance: string;
  balanceCostAmount: string;
  averageCost: string;
  ownershipType: AppleAccountOwnershipType;
  purchaseCost: string;
  salePrice: string;
  soldAt?: string | null;
  soldOrderId?: string | null;
  soldCustomerId?: string | null;
  sourceChannelId?: string | null;
  sourceChannel?: Pick<AppleAccountSourceChannel, 'id' | 'name' | 'status'> | null;
  sourcePlatformId?: string | null;
  sourcePlatform?: Pick<AppleAccountSourceChannel, 'id' | 'name' | 'status'> | null;
  status: 'normal' | 'need_verify' | 'locked' | 'password_error' | 'risk' | 'unknown';
  isManuallyLocked: boolean;
  manualLockReason?: string | null;
  hasPassword: boolean;
  hasSecurityInfo: boolean;
  hasPhone: boolean;
  hasRecoveryEmail: boolean;
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleAccountOption {
  id: string;
  appleIdMasked: string;
  region: string;
  currency: string;
  currentBalance: string;
  status: AppleAccount['status'];
}

export type AppleAccountSecretField =
  | 'appleId'
  | 'password'
  | 'securityInfo'
  | 'phone'
  | 'recoveryEmail';

export interface RevealedAppleAccountSecret {
  accountId: string;
  field: AppleAccountSecretField;
  label: string;
  value: string;
  revealedAt: string;
}

export interface AppleAccountImportError {
  rowNo: number;
  appleId?: string | null;
  reason: string;
}

export interface AppleAccountImportResult {
  totalCount: number;
  successCount: number;
  failedCount: number;
  accounts: Array<AppleAccount & { rowNo?: number }>;
  errors: AppleAccountImportError[];
}

export interface AppleBalanceTopup {
  id: string;
  appleAccountId: string;
  faceValue: string;
  costAmount: string;
  balanceBefore: string;
  balanceAfter: string;
  costBefore: string;
  costAfter: string;
  avgCostBefore: string;
  avgCostAfter: string;
  hasGiftCardCode: boolean;
  giftCardCode?: string | null;
  giftCardCodeTail?: string | null;
  remark?: string | null;
  createdAt: string;
}

export interface RevealedGiftCardCode {
  topupId: string;
  appleAccountId: string;
  giftCardCode: string;
  giftCardCodeTail?: string | null;
  revealedAt: string;
}

export interface AppleBalanceConsumption {
  id: string;
  appleAccountId: string;
  amount: string;
  costAmount: string;
  avgUnitCost: string;
  balanceBefore: string;
  balanceAfter: string;
  costBefore: string;
  costAfter: string;
  reason?: string | null;
  relatedObjectType?: string | null;
  relatedObjectId?: string | null;
  remark?: string | null;
  createdAt: string;
}

export interface AppleBalanceAdjustment {
  id: string;
  appleAccountId: string;
  oldBalance: string;
  newBalance: string;
  difference: string;
  oldCostRmb: string;
  newCostRmb: string;
  costAdjustMethod: 'none' | 'current_avg' | 'manual';
  costRmbChange: string;
  reason: string;
  evidenceAttachmentId?: string | null;
  evidenceAttachment?: Pick<
    Attachment,
    'id' | 'originalName' | 'mimeType' | 'sizeBytes' | 'createdAt'
  > | null;
  operator?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
}

export interface AppleAccountStatusCheck {
  id: string;
  appleAccountId: string;
  checkType: 'manual' | 'automation';
  resultStatus: AppleAccount['status'];
  balanceSnapshot?: string | null;
  remark?: string | null;
  evidenceAttachmentId?: string | null;
  evidenceAttachment?: Pick<
    Attachment,
    'id' | 'originalName' | 'mimeType' | 'sizeBytes' | 'createdAt'
  > | null;
  operator?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
}

export interface AppleService {
  id: string;
  name: string;
  category: string;
  defaultPrice: string;
  officialBasePrice: string;
  officialCostValue: string;
  appleBalancePriceRuleType: AppleBalancePriceRuleType;
  appleBalancePriceRuleValue?: string | null;
  currency: string;
  defaultPeriodType: 'month' | 'day' | 'manual';
  defaultPeriodValue: number;
  expireCalcType: 'by_month' | 'by_day' | 'manual';
  requireAppleId: boolean;
  requireServiceAccount: boolean;
  autoMatchAppleId: boolean;
  lockRule: 'by_service' | 'global';
  allowedRegions: string[];
  minBalanceRequired: string;
  status: 'enabled' | 'paused' | 'disabled';
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AppleBalancePriceRuleType = 'inherit' | 'percent' | 'fixed_add' | 'manual';

export interface AppleServicePlatformMapping {
  id: string;
  serviceId: string;
  sourcePlatformId: string;
  sourcePlatform: Pick<SourcePlatform, 'id' | 'name' | 'feeRate' | 'feeFixed' | 'status'>;
  shopName?: string | null;
  platformItemId: string;
  platformSkuId: string;
  skuKeyword?: string | null;
  platformPrice: string;
  platformFeeType: 'none' | 'rate' | 'fixed' | 'mixed';
  platformFeeValue: string;
  allowAutoOrder: boolean;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AppleOfficialPriceCollectMethod = 'manual' | 'webpage' | 'api';
export type AppleOfficialPriceSourceStatus = 'enabled' | 'disabled';
export type ApplePriceChangeType =
  | 'price_changed'
  | 'new_plan'
  | 'removed_plan'
  | 'period_changed'
  | 'currency_changed';
export type ApplePriceChangeReviewStatus = 'pending' | 'approved' | 'ignored';

export interface AppleOfficialPriceSource {
  id: string;
  name: string;
  provider: string;
  priceSourceType: string;
  region: string;
  currency: string;
  sourceUrl?: string | null;
  collectMethod: AppleOfficialPriceCollectMethod;
  checkIntervalHours: number;
  status: AppleOfficialPriceSourceStatus;
  lastCheckedAt?: string | null;
  remark?: string | null;
  createdBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  updatedBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleOfficialPriceSnapshot {
  id: string;
  sourceId: string;
  source?: Pick<
    AppleOfficialPriceSource,
    'id' | 'name' | 'provider' | 'region' | 'currency'
  > | null;
  appleServiceId?: string | null;
  appleService?: Pick<AppleService, 'id' | 'name' | 'category' | 'currency'> | null;
  automationTaskId?: string | null;
  provider: string;
  planCode?: string | null;
  serviceName: string;
  category: string;
  region: string;
  currency: string;
  officialPrice: string;
  appleBalancePrice?: string | null;
  periodType: AppleService['defaultPeriodType'];
  periodValue: number;
  rawPayload?: Record<string, unknown> | null;
  collectedAt: string;
}

export type AppleServiceRegionPriceStatus = 'active' | 'disabled' | 'needs_review';

export interface AppleServiceRegionPrice {
  id: string;
  serviceId: string;
  sourceSnapshotId?: string | null;
  sourceSnapshot?: Pick<AppleOfficialPriceSnapshot, 'id' | 'provider' | 'collectedAt'> | null;
  provider: string;
  serviceName: string;
  category: string;
  region: string;
  currency: string;
  officialPrice: string;
  appleBalancePrice: string;
  periodType: AppleService['defaultPeriodType'];
  periodValue: number;
  status: AppleServiceRegionPriceStatus;
  collectedAt?: string | null;
  confirmedAt?: string | null;
  remark?: string | null;
  service: AppleService;
  createdAt: string;
  updatedAt: string;
}

export interface ApplePriceChangeReview {
  id: string;
  sourceId: string;
  source?: Pick<
    AppleOfficialPriceSource,
    'id' | 'name' | 'provider' | 'region' | 'currency'
  > | null;
  snapshotId?: string | null;
  snapshot?: Pick<
    AppleOfficialPriceSnapshot,
    | 'id'
    | 'provider'
    | 'planCode'
    | 'serviceName'
    | 'region'
    | 'currency'
    | 'officialPrice'
    | 'appleBalancePrice'
    | 'collectedAt'
  > | null;
  appleServiceId?: string | null;
  appleService?: Pick<
    AppleService,
    | 'id'
    | 'name'
    | 'category'
    | 'currency'
    | 'officialBasePrice'
    | 'officialCostValue'
    | 'appleBalancePriceRuleType'
    | 'appleBalancePriceRuleValue'
    | 'defaultPeriodType'
    | 'defaultPeriodValue'
    | 'status'
  > | null;
  automationTaskId?: string | null;
  changeType: ApplePriceChangeType;
  oldValue?: Record<string, unknown> | null;
  newValue: Record<string, unknown>;
  status: ApplePriceChangeReviewStatus;
  reviewedBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  reviewedAt?: string | null;
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleOfficialPriceCheckBatchItem {
  id: string;
  batchId: string;
  sourceId: string;
  sourceName: string;
  provider: string;
  region: string;
  currency: string;
  status: AutomationTaskStatus;
  taskId?: string | null;
  snapshotCount: number;
  reviewCount: number;
  message?: string | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleOfficialPriceCheckBatch {
  id: string;
  provider: string;
  trigger: string;
  scanRemovedPlans: boolean;
  status: AutomationTaskStatus;
  totalCount: number;
  completedCount: number;
  successCount: number;
  failedCount: number;
  manualRequiredCount: number;
  snapshotCount: number;
  reviewCount: number;
  pendingReviewCount: number;
  message?: string | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  items: AppleOfficialPriceCheckBatchItem[];
  reused?: boolean;
}

export type AppleOfficialPriceCheckResultStatus =
  | 'unchanged'
  | ApplePriceChangeType
  | 'failed'
  | 'manual_required';

export interface AppleOfficialPriceCheckBatchResultRow {
  id: string;
  batchItemId?: string | null;
  taskId?: string | null;
  snapshotId?: string | null;
  reviewId?: string | null;
  sourceId?: string | null;
  sourceName: string;
  provider: string;
  serviceName: string;
  category: string;
  region: string;
  currency: string;
  status: AppleOfficialPriceCheckResultStatus;
  reviewStatus?: ApplePriceChangeReviewStatus | null;
  oldOfficialPrice?: string | null;
  newOfficialPrice?: string | null;
  oldAppleBalancePrice?: string | null;
  newAppleBalancePrice?: string | null;
  periodType?: AppleService['defaultPeriodType'] | null;
  periodValue?: number | null;
  message?: string | null;
  collectedAt?: string | null;
}

export interface AppleOfficialPriceCheckBatchResults {
  batch: AppleOfficialPriceCheckBatch;
  summary: {
    totalCount: number;
    unchangedCount: number;
    changedCount: number;
    newPlanCount: number;
    removedPlanCount: number;
    failedCount: number;
    manualRequiredCount: number;
  };
  items: AppleOfficialPriceCheckBatchResultRow[];
}

export interface AvailableAppleAccount {
  appleAccountId: string;
  accountMasked: string;
  region: string;
  currency: string;
  balance: string;
  balanceCostAmount: string;
  avgUnitCost: string;
  ownershipType: AppleAccountOwnershipType;
  purchaseCost: string;
  salePrice: string;
  soldCustomerId?: string | null;
  status: AppleAccount['status'];
  isManuallyLocked: boolean;
  availability: 'available' | 'unavailable' | 'need_confirm';
  reason?: string | null;
}

export interface AppleOrder {
  id: string;
  orderNo: string;
  customerId: string;
  customer: Pick<Customer, 'id' | 'name' | 'maskedPhone' | 'phoneTail' | 'wechat'>;
  sourcePlatformId?: string | null;
  sourcePlatform?: Pick<SourcePlatform, 'id' | 'name'> | null;
  externalOrderNo?: string | null;
  serviceId: string;
  service: Pick<
    AppleService,
    'id' | 'name' | 'category' | 'currency' | 'officialCostValue' | 'allowedRegions'
  >;
  servicePriceId?: string | null;
  serviceRegion?: string | null;
  servicePrice?: Omit<
    AppleServiceRegionPrice,
    'service' | 'sourceSnapshot' | 'createdAt' | 'updatedAt'
  > | null;
  appleAccountId?: string | null;
  appleAccount?: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    averageCost: string;
    ownershipType: AppleAccountOwnershipType;
    purchaseCost: string;
    salePrice: string;
  } | null;
  serviceAccount?: string | null;
  currentPlan?: string | null;
  targetPlan?: string | null;
  startTime?: string | null;
  expireTime?: string | null;
  paidAmount: string;
  paidCurrency: PaidCurrency;
  paidExchangeRateToRmb: string;
  paidAmountRmb: string;
  platformFee: string;
  platformFeeRmb: string;
  refundLoss: string;
  refundLossRmb: string;
  appleCostValue: string;
  appleCostRmb: string;
  appleAccountOwnershipType: AppleAccountOwnershipType;
  appleAccountPurchaseCost: string;
  appleAccountSalePrice: string;
  appleAccountSaleProfit: string;
  profitAmount: string;
  status: 'pending' | 'active' | 'completed' | 'cancelled' | 'abnormal';
  remark?: string | null;
  activationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceActivation {
  id: string;
  orderId: string;
  order: Pick<AppleOrder, 'id' | 'orderNo' | 'status'>;
  customerId: string;
  customer: Pick<Customer, 'id' | 'name' | 'wechat'>;
  appleAccountId?: string | null;
  appleAccount?: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    averageCost: string;
  } | null;
  serviceId: string;
  service: Pick<AppleService, 'id' | 'name' | 'category' | 'currency'>;
  servicePriceId?: string | null;
  serviceRegion?: string | null;
  currentPlan?: string | null;
  targetPlan?: string | null;
  startTime?: string | null;
  expireTime?: string | null;
  daysUntilExpire?: number | null;
  consumedValue: string;
  currency: string;
  avgUnitCost: string;
  costRmb: string;
  paidAmount: string;
  paidCurrency: PaidCurrency;
  paidExchangeRateToRmb: string;
  paidAmountRmb: string;
  platformFee: string;
  platformFeeRmb: string;
  refundLoss: string;
  refundLossRmb: string;
  appleAccountOwnershipType: AppleAccountOwnershipType;
  appleAccountPurchaseCost: string;
  appleAccountSalePrice: string;
  appleAccountSaleProfit: string;
  profitAmount: string;
  sourcePlatformId?: string | null;
  sourcePlatform?: Pick<SourcePlatform, 'id' | 'name'> | null;
  externalOrderNo?: string | null;
  status: 'active' | 'expired' | 'cancelled' | 'abnormal';
  autoRenewStatus: 'enabled' | 'disabled' | 'unknown';
  renewalDecision: 'unconfirmed' | 'renew' | 'no_renew' | 'change_plan';
  renewalNote?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleAccountOwnershipReportGroup {
  ownershipType: AppleAccountOwnershipType;
  count: number;
  currentBalance: string;
  balanceCostAmount: string;
  purchaseCost: string;
  salePrice: string;
  saleProfit: string;
}

export interface AppleAccountOwnershipReport {
  consigned: AppleAccountOwnershipReportGroup;
  sold: AppleAccountOwnershipReportGroup;
}

export interface AppleOrderEntryContext {
  latestOrder: {
    orderId: string;
    orderNo: string;
    serviceId: string;
    serviceName: string;
    serviceCategory: string;
    servicePriceId?: string | null;
    serviceRegion?: string | null;
    serviceAccount?: string | null;
    currentPlan?: string | null;
    targetPlan?: string | null;
    startTime?: string | null;
    expireTime?: string | null;
    daysUntilExpire?: number | null;
    expireStatus?: 'active' | 'expired' | null;
    paidAmount: string;
    paidCurrency: PaidCurrency;
    paidAmountRmb: string;
    platformFeeRmb: string;
    refundLossRmb: string;
    appleCostValue: string;
    appleCostRmb: string;
    appleAccountOwnershipType: AppleAccountOwnershipType;
    appleAccountPurchaseCost: string;
    appleAccountSalePrice: string;
    profitAmount: string;
    profitRate?: string | null;
    status: AppleOrder['status'];
    createdAt: string;
  } | null;
  checkedAt: string;
}

export interface RenewalTask {
  id: string;
  taskType:
    | 'contact_customer'
    | 'remind_customer_reply'
    | 'confirm_payment'
    | 'topup_apple_balance'
    | 'check_balance'
    | 'cancel_subscription'
    | 'change_plan'
    | 'wait_auto_renewal'
    | 'check_renewal_result'
    | 'notify_customer'
    | 'handle_abnormal'
    | 'after_sale';
  title: string;
  status:
    | 'pending'
    | 'processing'
    | 'waiting_customer'
    | 'waiting_payment'
    | 'waiting_auto_renewal'
    | 'waiting_manual_verify'
    | 'completed'
    | 'cancelled'
    | 'failed'
    | 'abnormal'
    | 'postponed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  customerId: string;
  customer: Pick<Customer, 'id' | 'name' | 'wechat'>;
  appleAccountId?: string | null;
  appleAccount?: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    averageCost: string;
  } | null;
  serviceId: string;
  service: Pick<AppleService, 'id' | 'name' | 'category' | 'currency' | 'officialCostValue'>;
  activationId: string;
  activation: Pick<
    ServiceActivation,
    'id' | 'expireTime' | 'status' | 'autoRenewStatus' | 'renewalDecision' | 'renewalNote'
  > & {
    daysUntilExpire?: number | null;
  };
  orderId: string;
  order: Pick<AppleOrder, 'id' | 'orderNo' | 'status'>;
  currentPlan?: string | null;
  targetPlan?: string | null;
  customerDecision:
    | 'not_contacted'
    | 'contacted_waiting_reply'
    | 'confirmed_renewal'
    | 'confirmed_no_renewal'
    | 'change_plan'
    | 'considering'
    | 'paid'
    | 'unpaid'
    | 'cancelled'
    | 'renewed_success'
    | 'abnormal';
  requiredAction?: string | null;
  currentBalance: string;
  expectedChargeAmount: string;
  suggestedTopupAmount: string;
  expectedChargeTime?: string | null;
  cancelDeadline?: string | null;
  remindAt?: string | null;
  dueAt?: string | null;
  assignedToUserId?: string | null;
  assignedTo?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  note?: string | null;
  resultNote?: string | null;
  evidenceAttachmentId?: string | null;
  evidenceAttachment?: Pick<
    Attachment,
    'id' | 'originalName' | 'mimeType' | 'sizeBytes' | 'createdAt'
  > | null;
  completedByUserId?: string | null;
  completedBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export interface AppleActionPlanItem {
  id: string;
  planId: string;
  activationId: string;
  customerId: string;
  customer: Pick<Customer, 'id' | 'name' | 'wechat'>;
  serviceId: string;
  service: Pick<AppleService, 'id' | 'name' | 'category' | 'currency' | 'officialCostValue'>;
  activation: Pick<
    ServiceActivation,
    'id' | 'expireTime' | 'status' | 'autoRenewStatus' | 'renewalDecision' | 'renewalNote'
  > & {
    daysUntilExpire?: number | null;
  };
  currentPlan?: string | null;
  targetPlan?: string | null;
  expireTime?: string | null;
  customerDecision: 'unconfirmed' | 'renew' | 'no_renew' | 'change_plan';
  actionType: 'renew' | 'cancel' | 'change_plan' | 'wait_customer';
  expectedChargeAmount: string;
  cancelDeadline?: string | null;
  taskId?: string | null;
  task?: Pick<RenewalTask, 'id' | 'taskType' | 'title' | 'status' | 'priority' | 'dueAt'> | null;
  status: 'pending' | 'completed' | 'abnormal';
  note?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleActionPlan {
  id: string;
  appleAccountId: string;
  appleAccount: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    averageCost: string;
    status: AppleAccount['status'];
  };
  planDate: string;
  currentBalance: string;
  avgUnitCost: string;
  activeServiceCount: number;
  renewServicesCount: number;
  cancelServicesCount: number;
  pendingCustomerCount: number;
  requiredRenewalAmount: string;
  suggestedTopupAmount: string;
  hasWrongChargeRisk: boolean;
  status: 'pending' | 'processing' | 'completed' | 'abnormal';
  mainNote?: string | null;
  itemCount: number;
  createdBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  completedBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  items?: AppleActionPlanItem[];
}

export interface AppleExpiringCustomerTask {
  id: string;
  taskType: RenewalTask['taskType'];
  title: string;
  status: RenewalTask['status'];
  priority: RenewalTask['priority'];
  customerDecision: RenewalTask['customerDecision'];
  currentBalance: string;
  expectedChargeAmount: string;
  suggestedTopupAmount: string;
  dueAt?: string | null;
  targetPlan?: string | null;
  createdAt: string;
}

export interface AppleExpiringCustomer {
  id: string;
  activationId: string;
  orderId: string;
  orderNo: string;
  externalOrderNo?: string | null;
  sourcePlatform?: Pick<SourcePlatform, 'id' | 'name'> | null;
  customer: Pick<Customer, 'id' | 'name' | 'wechat'> & {
    phoneMasked?: string | null;
    phoneTail?: string | null;
  };
  service: Pick<AppleService, 'id' | 'name' | 'category' | 'currency' | 'officialCostValue'>;
  servicePrice?: Pick<
    AppleServiceRegionPrice,
    | 'id'
    | 'serviceId'
    | 'serviceName'
    | 'category'
    | 'region'
    | 'currency'
    | 'officialPrice'
    | 'appleBalancePrice'
    | 'periodType'
    | 'periodValue'
    | 'status'
  > | null;
  appleAccount?: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    averageCost: string;
    ownershipType: AppleAccountOwnershipType;
    status: AppleAccount['status'];
  } | null;
  appleAccountOwnershipType: AppleAccountOwnershipType;
  serviceRegion?: string | null;
  serviceAccount?: string | null;
  currentPlan?: string | null;
  targetPlan?: string | null;
  currentPackageSummary: string;
  startTime?: string | null;
  expireTime?: string | null;
  daysUntilExpire?: number | null;
  consumedValue: string;
  currency: string;
  paidAmount: string;
  paidCurrency: string;
  paidAmountRmb: string;
  lastPaidAmount: string;
  lastPaidCurrency: string;
  lastPaidAmountRmb: string;
  status: ServiceActivation['status'];
  autoRenewStatus: ServiceActivation['autoRenewStatus'];
  renewalDecision: ServiceActivation['renewalDecision'];
  renewalNote?: string | null;
  renewalSubmitted: boolean;
  renewalTask?: AppleExpiringCustomerTask | null;
  renewalTasks: AppleExpiringCustomerTask[];
  createdAt: string;
  updatedAt: string;
}

export type AutomationTaskType =
  | 'check_status'
  | 'check_balance'
  | 'topup'
  | 'cancel_subscription'
  | 'change_phone'
  | 'change_security'
  | 'check_renewal'
  | 'official_price_check';

export type AutomationTaskStatus =
  | 'pending'
  | 'queued'
  | 'running'
  | 'waiting_manual_verify'
  | 'success'
  | 'failed'
  | 'skipped'
  | 'cancelled'
  | 'need_review';

export type AutomationTaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type AutomationTaskBatchType = 'status_check' | 'balance_check' | 'official_price_check';

export interface AutomationTaskAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: string;
  createdAt: string;
}

export interface AutomationTaskLog {
  id: string;
  taskId: string;
  level: 'info' | 'warning' | 'error' | 'success';
  message: string;
  payload?: Record<string, unknown> | null;
  screenshotAttachmentId?: string | null;
  screenshotAttachment?: AutomationTaskAttachment | null;
  task?: Pick<
    AppleAutomationTask,
    | 'id'
    | 'taskType'
    | 'status'
    | 'priority'
    | 'manualRequired'
    | 'queueJobId'
    | 'errorCode'
    | 'errorMessage'
    | 'createdAt'
  > | null;
  createdAt: string;
}

export interface AppleAutomationTaskBatch {
  id: string;
  batchType: AutomationTaskBatchType;
  status: AutomationTaskStatus;
  totalCount: number;
  queuedCount: number;
  runningCount: number;
  successCount: number;
  failedCount: number;
  manualRequiredCount: number;
  note?: string | null;
  createdBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppleAutomationTaskBatchResult {
  taskId: string;
  batchId?: string | null;
  taskType: AutomationTaskType;
  appleAccountId?: string | null;
  appleAccount?: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    status: AppleAccount['status'];
  } | null;
  status: AutomationTaskStatus;
  manualRequired: boolean;
  resultStatus?: AppleAccount['status'] | string | null;
  systemBalance?: string | null;
  checkedBalance?: string | null;
  currency?: string | null;
  resultSource: string;
  errorCode?: string | null;
  errorMessage?: string | null;
  suggestedAction: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
}

export interface AppleAutomationTaskBatchResults {
  batch: AppleAutomationTaskBatch;
  items: AppleAutomationTaskBatchResult[];
}

export interface AppleAutomationWorkbenchCapability {
  mode: string;
  enabled: boolean;
  ready: boolean;
  queuedCount: number;
  runningCount: number;
  manualRequiredCount: number;
  failedCount: number;
  message: string;
}

export interface AppleAutomationStatusCheckCapability extends AppleAutomationWorkbenchCapability {
  gatewayConfigured: boolean;
  configuredRegions: string[];
  availableGatewayCountries: string[];
  workerIntervalMs: number;
  workerMaxBatch: number;
}

export interface AppleAutomationWorkbenchStatus {
  checkedAt: string;
  statusCheck: AppleAutomationStatusCheckCapability;
  balanceCheck: AppleAutomationWorkbenchCapability;
  officialPriceCheck: AppleAutomationWorkbenchCapability;
}

export type AppleGiftCardQueryAccountStatus = 'ready' | 'disabled';

export interface AppleGiftCardQueryAccount {
  id: string;
  appleIdMasked: string;
  passwordSaved: boolean;
  status: AppleGiftCardQueryAccountStatus;
  remark?: string | null;
  updatedAt: string;
}

export interface AppleGiftCardQueryAccounts {
  items: AppleGiftCardQueryAccount[];
  maxAccounts: number;
  updatedAt?: string | null;
}

export type AppleGiftCardBalanceCheckRowStatus =
  | 'pending_ocr'
  | 'waiting_worker'
  | 'manual_required'
  | 'success'
  | 'failed';

export interface AppleGiftCardBalanceCheckRow {
  id: string;
  attachmentId: string;
  fileName: string;
  extractedCode: string;
  assignedAppleId: string;
  status: AppleGiftCardBalanceCheckRowStatus;
  balance: string;
  currency: string;
  message: string;
  applePageEvidence?: {
    pageUrl: string;
    pageTitle: string;
    pageSummary: string;
    checkedAt: string;
  } | null;
}

export interface AppleGiftCardBalanceCheckRun {
  id: string;
  status: 'waiting_worker' | 'manual_required' | 'completed' | 'failed';
  accountCount: number;
  imageCount: number;
  rows: AppleGiftCardBalanceCheckRow[];
  createdAt: string;
}

export interface AppleAutomationTask {
  id: string;
  batchId?: string | null;
  taskType: AutomationTaskType;
  appleAccountId: string;
  appleAccount: {
    id: string;
    appleIdMasked: string;
    region: string;
    currency: string;
    currentBalance: string;
    status: AppleAccount['status'];
  };
  customerId?: string | null;
  customer?: Pick<Customer, 'id' | 'name' | 'wechat'> | null;
  serviceId?: string | null;
  service?: Pick<AppleService, 'id' | 'name' | 'category' | 'currency'> | null;
  activationId?: string | null;
  activation?: Pick<
    ServiceActivation,
    'id' | 'expireTime' | 'status' | 'autoRenewStatus' | 'renewalDecision'
  > | null;
  priority: AutomationTaskPriority;
  status: AutomationTaskStatus;
  hasInputPayload: boolean;
  resultPayload?: Record<string, unknown> | null;
  screenshotAttachmentId?: string | null;
  screenshotAttachment?: AutomationTaskAttachment | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  createdBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  retryCount: number;
  manualRequired: boolean;
  queueJobId?: string | null;
  createdAt: string;
  updatedAt: string;
  logs?: AutomationTaskLog[];
}

export interface AppleProfitSummary {
  orderCount: number;
  paidAmount: string;
  platformFee: string;
  refundLoss: string;
  appleCostRmb: string;
  profitAmount: string;
  grossMarginRate: string;
  averageOrderProfit: string;
}

export interface AppleProfitGroup extends AppleProfitSummary {
  key: string;
  label: string;
  meta?: Record<string, string | null>;
}

export interface AppleProfitRecentOrder {
  id: string;
  orderNo: string;
  status: AppleOrder['status'];
  paidAmount: string;
  platformFee: string;
  refundLoss: string;
  appleCostRmb: string;
  profitAmount: string;
  serviceName?: string | null;
  sourcePlatformName?: string | null;
  appleAccountMasked?: string | null;
  createdAt: string;
}

export interface AppleProfitReport {
  summary: AppleProfitSummary;
  daily: AppleProfitGroup[];
  byService: AppleProfitGroup[];
  bySourcePlatform: AppleProfitGroup[];
  byAppleAccount: AppleProfitGroup[];
  recentOrders: AppleProfitRecentOrder[];
}

export interface CodeService {
  id: string;
  name: string;
  faceValue: string;
  defaultPrice: string;
  defaultCost: string;
  deliveryMode: 'auto' | 'semi_auto' | 'manual';
  exactFaceValueOnly: boolean;
  allowCombination: boolean;
  status: 'enabled' | 'paused' | 'disabled';
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CodePlatformMapping {
  id: string;
  platformId: string;
  platform: Pick<SourcePlatform, 'id' | 'name' | 'status'>;
  shopId?: string | null;
  platformItemId: string;
  platformSkuId: string;
  skuKeyword?: string | null;
  serviceId: string;
  service: Pick<CodeService, 'id' | 'name' | 'faceValue' | 'status'>;
  faceValue: string;
  quantity: number;
  deliveryTemplateId?: string | null;
  deliveryTemplate?: Pick<MessageTemplate, 'id' | 'name' | 'type' | 'channel' | 'status'> | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RedeemCodeBatch {
  id: string;
  batchNo: string;
  serviceId: string;
  service: Pick<CodeService, 'id' | 'name' | 'faceValue' | 'defaultCost' | 'status'>;
  faceValue: string;
  totalCount: number;
  successCount: number;
  failedCount: number;
  defaultCost: string;
  remark?: string | null;
  importedBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
}

export interface RedeemCodeInventoryItem {
  id: string;
  serviceId: string;
  service: Pick<CodeService, 'id' | 'name' | 'faceValue' | 'defaultCost' | 'status'>;
  batchId: string;
  batch: Pick<RedeemCodeBatch, 'id' | 'batchNo' | 'createdAt'>;
  codeTail: string;
  hasCode: boolean;
  faceValue: string;
  cost: string;
  status:
    | 'unsold'
    | 'locked'
    | 'delivered'
    | 'delivery_failed'
    | 'after_sale'
    | 'reissued'
    | 'voided'
    | 'refunded';
  lockedOrderId?: string | null;
  deliveredOrderId?: string | null;
  deliveredPlatformId?: string | null;
  deliveredPlatform?: Pick<SourcePlatform, 'id' | 'name'> | null;
  deliveredAt?: string | null;
  expireAt?: string | null;
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RedeemCodeImportError {
  rowNo: number;
  codeTail?: string | null;
  reason: string;
}

export interface RedeemCodeImportResult {
  batch: RedeemCodeBatch;
  successCount: number;
  failedCount: number;
  errors: RedeemCodeImportError[];
}

export interface RevealedRedeemCode {
  id: string;
  serviceId: string;
  batchId: string;
  redeemCode: string;
  codeTail: string;
  revealedAt: string;
}

export interface CodePlatformOrder {
  id: string;
  platformId: string;
  platform: Pick<SourcePlatform, 'id' | 'name' | 'status'>;
  externalOrderNo: string;
  buyerId?: string | null;
  buyerNameMasked?: string | null;
  itemId: string;
  skuId: string;
  itemTitle?: string | null;
  skuName?: string | null;
  serviceId?: string | null;
  service?: Pick<CodeService, 'id' | 'name' | 'faceValue' | 'defaultCost' | 'status'> | null;
  faceValue?: string | null;
  quantity: number;
  paidAmount: string;
  platformFee: string;
  costAmount: string;
  profitAmount: string;
  orderStatus: string;
  deliveryStatus: 'pending' | 'delivered' | 'failed' | 'manual';
  refundStatus: 'none' | 'refunding' | 'refunded';
  lockedCodeCount: number;
  deliveredCodeCount: number;
  lockedCodes: Array<{
    id: string;
    codeTail: string;
    faceValue: string;
    cost: string;
    status: RedeemCodeInventoryItem['status'];
  }>;
  deliveredCodes: Array<{
    id: string;
    codeTail: string;
    faceValue: string;
    cost: string;
    status: RedeemCodeInventoryItem['status'];
  }>;
  paidAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedDeliveryContent {
  orderId: string;
  externalOrderNo: string;
  deliveryContent: string;
  codeCount: number;
  codeTails: string[];
  generatedAt: string;
}

export interface CodeDeliveryLog {
  id: string;
  orderId: string;
  order: Pick<CodePlatformOrder, 'id' | 'externalOrderNo' | 'deliveryStatus'>;
  platformId: string;
  platform: Pick<SourcePlatform, 'id' | 'name'>;
  externalOrderNo: string;
  codeId: string;
  code: {
    id: string;
    codeTail: string;
    status: RedeemCodeInventoryItem['status'];
  };
  faceValue: string;
  deliveryMethod: 'eticket' | 'dummy_send' | 'message_card' | 'manual';
  deliveryContentSnapshot: string;
  deliveryStatus: 'success' | 'failed' | 'pending';
  errorMessage?: string | null;
  cost: string;
  paidAmount: string;
  profit: string;
  createdAt: string;
}

export interface CodeAfterSale {
  id: string;
  orderId: string;
  order: {
    id: string;
    externalOrderNo: string;
    itemTitle?: string | null;
    skuName?: string | null;
    deliveryStatus: CodePlatformOrder['deliveryStatus'];
    refundStatus: CodePlatformOrder['refundStatus'];
    paidAmount: string;
    platformFee: string;
    costAmount: string;
    profitAmount: string;
    platform: Pick<SourcePlatform, 'id' | 'name'>;
    service?: Pick<CodeService, 'id' | 'name' | 'faceValue' | 'status'> | null;
  };
  originalCodeId: string;
  originalCode: {
    id: string;
    codeTail: string;
    faceValue: string;
    cost: string;
    status: RedeemCodeInventoryItem['status'];
  };
  newCodeId?: string | null;
  newCode?: {
    id: string;
    codeTail: string;
    faceValue: string;
    cost: string;
    status: RedeemCodeInventoryItem['status'];
  } | null;
  reason: string;
  status: 'pending' | 'completed' | 'rejected';
  handledBy?: Pick<ManagedUser, 'id' | 'username' | 'displayName'> | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface ReissueCodeAfterSaleResult {
  afterSale: CodeAfterSale;
  deliveryContent: string;
  codeTail: string;
}

export interface CodeProfitSummary {
  orderCount: number;
  codeCount: number;
  afterSaleCount: number;
  paidAmount: string;
  platformFee: string;
  costAmount: string;
  refundAmount: string;
  profitAmount: string;
  netProfitAmount: string;
  grossMarginRate: string;
  averageOrderProfit: string;
}

export interface CodeProfitGroup extends CodeProfitSummary {
  key: string;
  label: string;
  meta?: Record<string, string | null>;
}

export interface CodeProfitRecentOrder {
  id: string;
  externalOrderNo: string;
  deliveryStatus: CodePlatformOrder['deliveryStatus'];
  refundStatus: CodePlatformOrder['refundStatus'];
  itemTitle?: string | null;
  skuName?: string | null;
  serviceName?: string | null;
  platformName: string;
  paidAmount: string;
  platformFee: string;
  costAmount: string;
  refundAmount: string;
  profitAmount: string;
  netProfitAmount: string;
  codeCount: number;
  afterSaleCount: number;
  createdAt: string;
  deliveredAt?: string | null;
}

export interface CodeProfitReport {
  summary: CodeProfitSummary;
  daily: CodeProfitGroup[];
  byService: CodeProfitGroup[];
  byPlatform: CodeProfitGroup[];
  recentOrders: CodeProfitRecentOrder[];
}

export interface PageResult<TItem> {
  items: TItem[];
  total: number;
  page: number;
  pageSize: number;
}

export type TableDensity = 'compact' | 'default' | 'loose';

export interface UserTableView {
  id: string;
  userId: string;
  tableKey: string;
  viewName: string;
  filters: Record<string, unknown>;
  sortConfig: Record<string, unknown>;
  columns: string[];
  density: TableDensity;
  pageSize: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}
