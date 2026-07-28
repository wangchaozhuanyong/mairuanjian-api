#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const strict =
  process.argv.includes('--strict') || process.env.AUTOMATION_EVIDENCE_STRICT === 'true';
const jsonMode = process.argv.includes('--json');
const actionTaskTypes = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const appleWebEvidenceResultStatuses = new Set([
  'normal',
  'need_verify',
  'locked',
  'password_error',
  'risk'
]);
const platformBusinessEvidenceSource = 'businessApiOperationEvidence';
const platformOAuthRefreshEvidenceSource = 'oauthTokenRefreshEvidence';
const defaultPlatformBusinessRequiredOperations = ['order_sync', 'delivery_push', 'refund_query'];
const defaultActionWorkerCommand = 'node';
const defaultActionWorkerArgs = ['scripts/apple-action-worker.mjs'];
const defaultBalanceWorkerCommand = 'node';
const defaultBalanceWorkerArgs = ['scripts/apple-account-balance-worker.mjs'];
const workerDisabledValues = new Set(['1', 'true', 'yes', 'on']);
const defaultIpCheckUrls = [
  'https://ipapi.co/json/',
  'https://ipwho.is/',
  'https://api.country.is/'
];
const result = {
  ok: false,
  strict,
  checkedAt: new Date().toISOString(),
  checks: []
};
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];

function readText(path) {
  return readFileSync(path, 'utf8');
}

function parseEnvFile(path) {
  if (!existsSync(path)) return new Map();
  const values = new Map();
  for (const rawLine of readText(path).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const index = line.indexOf('=');
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values.set(key, value);
  }
  return values;
}

function loadEnvFile(path, { overrideLoaded = false } = {}) {
  const env = parseEnvFile(path);
  let appliedCount = 0;
  let preservedInheritedCount = 0;
  for (const [key, value] of env.entries()) {
    if (process.env[key] === undefined || (overrideLoaded && !inheritedEnvKeys.has(key))) {
      process.env[key] = value;
      appliedCount += 1;
    } else if (overrideLoaded && inheritedEnvKeys.has(key)) {
      preservedInheritedCount += 1;
    }
  }
  envLoadReports.push({
    path,
    exists: existsSync(path),
    keyCount: env.size,
    appliedCount,
    preservedInheritedCount
  });
}

function loadEvidenceEnv() {
  loadEnvFile('.env');
  loadEnvFile('.env.production', { overrideLoaded: true });
}

function getReleaseMode() {
  const productionEnv = parseEnvFile('.env.production');
  return (
    process.env.FIRST_RELEASE_MODE ||
    productionEnv.get('FIRST_RELEASE_MODE') ||
    'semi_auto'
  ).trim();
}

function getRequireAutomationEvidence(releaseMode) {
  return (
    strict || process.env.AUTOMATION_EVIDENCE_REQUIRE === 'true' || releaseMode === 'full_auto'
  );
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isEnabled(value) {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  return workerDisabledValues.has(value.trim().toLowerCase());
}

function parseCountryList(value) {
  return Array.from(
    new Set(
      (value ?? '')
        .split(',')
        .map((item) => normalizeString(item)?.toUpperCase())
        .filter(Boolean)
    )
  ).sort();
}

function getPositiveNumber(value, fallback, minimum = 1) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) && numberValue >= minimum
    ? Math.floor(numberValue)
    : fallback;
}

function hashText(value) {
  return createHash('sha256').update(value).digest('hex');
}

function toStableJsonString(value) {
  return JSON.stringify(toStableJsonValue(value));
}

function toStableJsonValue(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => toStableJsonValue(item));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, toStableJsonValue(item)])
    );
  }
  return value;
}

function toObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function normalizeStringArray(value) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
    : [];
}

function parseCommaSeparatedStringArray(value, fallback = []) {
  if (!normalizeString(value)) return [...fallback];
  return Array.from(
    new Set(
      value
        .split(',')
        .map((item) => normalizeString(item))
        .filter(Boolean)
    )
  );
}

function parseJsonStringArrayEnv(value, fallback = []) {
  if (!normalizeString(value)) return [...fallback];
  try {
    const parsed = JSON.parse(value);
    return normalizeStringArray(parsed);
  } catch {
    return [];
  }
}

function hashNullableString(value) {
  const normalized = normalizeString(value);
  return normalized ? `sha256:${hashText(normalized)}` : null;
}

function getAppleWorkerCommandConfigFingerprint(
  command,
  args,
  timeoutMs,
  fingerprintSource = null
) {
  if (!command) return null;
  return `sha256:${hashText(JSON.stringify({ command, args, timeoutMs, fingerprintSource }))}`;
}

function getAppleActionWorkerFingerprintSource() {
  return {
    signInUrlHash: hashNullableString(
      process.env.APPLE_ACTION_WORKER_SIGN_IN_URL ??
        process.env.APPLE_WEB_CHECK_SIGN_IN_URL ??
        'https://account.apple.com/sign-in'
    ),
    checkRenewalUrlHash: hashNullableString(
      process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL ??
        'https://account.apple.com/account/manage'
    ),
    checkRenewalSuccessSelectorHash: hashNullableString(
      process.env.APPLE_ACTION_WORKER_CHECK_RENEWAL_SUCCESS_SELECTOR
    ),
    sessionDirHash: hashNullableString(
      process.env.APPLE_ACTION_WORKER_SESSION_DIR ?? '.runtime/apple-action-sessions'
    ),
    proxyServerHash: hashNullableString(
      process.env.APPLE_ACTION_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
    ),
    headless: process.env.APPLE_ACTION_WORKER_HEADLESS !== 'false',
    allowDestructiveRecipes: isEnabled(process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES),
    recipeHashes: {
      topup: hashNullableString(process.env.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON),
      cancelSubscription: hashNullableString(
        process.env.APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON
      ),
      changePhone: hashNullableString(process.env.APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON),
      changeSecurity: hashNullableString(
        process.env.APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON
      )
    }
  };
}

function getAppleBalanceWorkerFingerprintSource() {
  return {
    signInUrlHash: hashNullableString(
      process.env.APPLE_BALANCE_WORKER_SIGN_IN_URL ??
        process.env.APPLE_WEB_CHECK_SIGN_IN_URL ??
        'https://account.apple.com/sign-in'
    ),
    balanceUrlHash: hashNullableString(
      process.env.APPLE_BALANCE_WORKER_BALANCE_URL ?? 'https://account.apple.com/account/manage'
    ),
    balanceSelectorHash: hashNullableString(process.env.APPLE_BALANCE_WORKER_BALANCE_SELECTOR),
    sessionDirHash: hashNullableString(
      process.env.APPLE_BALANCE_WORKER_SESSION_DIR ?? '.runtime/apple-account-balance-sessions'
    ),
    proxyServerHash: hashNullableString(
      process.env.APPLE_BALANCE_WORKER_PROXY_SERVER ?? process.env.APPLE_WEB_CHECK_PROXY_SERVER
    ),
    headless: process.env.APPLE_BALANCE_WORKER_HEADLESS !== 'false'
  };
}

function getAppleWebIpCheckUrls() {
  return Array.from(
    new Set(
      [normalizeString(process.env.APPLE_WEB_CHECK_IP_CHECK_URL), ...defaultIpCheckUrls].filter(
        Boolean
      )
    )
  );
}

function getAppleWebWorkerConfigFingerprint() {
  const proxyServer = normalizeString(process.env.APPLE_WEB_CHECK_PROXY_SERVER);
  const singBoxApiUrl = normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_API_URL);
  const singBoxApiSecret = normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_API_SECRET);
  return `sha256:${hashText(
    JSON.stringify({
      adapterVersion:
        normalizeString(process.env.APPLE_WEB_CHECK_ADAPTER_VERSION) ?? 'apple-web-v1',
      headless: process.env.APPLE_WEB_CHECK_HEADLESS !== 'false',
      timeoutMs: getPositiveNumber(process.env.APPLE_WEB_CHECK_TIMEOUT_MS, 45000, 10000),
      sessionDir:
        normalizeString(process.env.APPLE_WEB_CHECK_SESSION_DIR) ?? '.runtime/apple-web-sessions',
      proxyServerHash: proxyServer ? hashText(proxyServer) : null,
      singBoxApiUrlHash: singBoxApiUrl ? hashText(singBoxApiUrl) : null,
      singBoxApiSecretHash: singBoxApiSecret ? hashText(singBoxApiSecret) : null,
      singBoxSelector:
        normalizeString(process.env.APPLE_WEB_CHECK_SING_BOX_SELECTOR) ?? 'apple-web',
      ipCheckUrls: getAppleWebIpCheckUrls(),
      fallbackGatewayRegions: parseCountryList(process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS)
    })
  )}`;
}

function isAppleOfficialUrl(value, { rejectCredentialPage = false } = {}) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (hostname === 'apple.com' || hostname.endsWith('.apple.com')) &&
      (!rejectCredentialPage || !isAppleCredentialPageUrl(url))
    );
  } catch {
    return false;
  }
}

function isAppleCredentialPageUrl(url) {
  return /\/(sign-?in|auth|authorize)\b/i.test(url.pathname);
}

function isNonNegativeDecimalString(value) {
  return /^\d+(\.\d+)?$/.test(String(value).trim());
}

function isSuccessfulHttpStatus(status) {
  return Number.isInteger(status) && status >= 200 && status < 300;
}

function hasValidAppleWebEvidence(payload, expectedFingerprint) {
  const data = toObject(payload);
  if (!data || data.source !== 'apple_web_worker') return false;
  if (normalizeString(data.workerStatus) !== 'success') return false;
  if (normalizeString(data.workerConfigFingerprint) !== expectedFingerprint) return false;
  const resultStatus = normalizeString(data.resultStatus);
  if (!resultStatus || !appleWebEvidenceResultStatuses.has(resultStatus)) return false;
  const evidence = toObject(data.applePageEvidence);
  if (!evidence) return false;
  const pageUrl = normalizeString(evidence.pageUrl ?? evidence.url);
  const checkedAt = normalizeString(
    evidence.checkedAt ?? evidence.completedAt ?? evidence.finishedAt ?? data.checkedAt
  );
  const summary =
    normalizeString(evidence.pageSummary ?? evidence.evidenceSummary ?? evidence.summary) ??
    normalizeString(evidence.pageTitle) ??
    normalizeString(data.message);
  return Boolean(
    pageUrl &&
    isAppleOfficialUrl(pageUrl, { rejectCredentialPage: resultStatus === 'normal' }) &&
    checkedAt &&
    !Number.isNaN(new Date(checkedAt).getTime()) &&
    summary
  );
}

function hasStructuredAppleOfficialPageEvidence(payload) {
  const data = toObject(payload);
  if (!data) return null;
  const evidence = toObject(data.applePageEvidence) ?? data;
  const pageUrl = normalizeString(evidence.pageUrl ?? evidence.url);
  const checkedAt = normalizeString(
    evidence.checkedAt ?? evidence.completedAt ?? evidence.finishedAt
  );
  const summary =
    normalizeString(evidence.pageSummary ?? evidence.evidenceSummary ?? evidence.summary) ??
    normalizeString(evidence.pageTitle);

  if (
    !pageUrl ||
    !isAppleOfficialUrl(pageUrl, { rejectCredentialPage: true }) ||
    !checkedAt ||
    Number.isNaN(new Date(checkedAt).getTime()) ||
    !summary
  ) {
    return null;
  }

  return {
    pageUrl,
    checkedAt: new Date(checkedAt).toISOString(),
    pageSummary: summary.slice(0, 120)
  };
}

function maskAppleId(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const [localPart, domainPart] = text.split('@');
  if (!domainPart) {
    const tail = text.slice(-4);
    return `${'*'.repeat(Math.max(3, text.length - tail.length))}${tail}`;
  }
  const localHead = localPart.slice(0, 2);
  const domainParts = domainPart.split('.');
  const domainHead = domainParts[0]?.slice(0, 1) ?? '';
  const suffix = domainParts.length > 1 ? domainParts.at(-1) : '';
  return `${localHead || '*'}***@${domainHead || '*'}***${suffix ? `.${suffix}` : ''}`;
}

function hasNormalStatusCheckEvidence(statusCheck) {
  if (statusCheck.resultStatus !== 'normal') return false;
  const remark = typeof statusCheck.remark === 'string' ? statusCheck.remark : '';
  if (!remark.includes('Apple官网证据')) return false;

  const pageUrl = normalizeString(remark.match(/url=([^；\n]+)/)?.[1]);
  const checkedAt = normalizeString(remark.match(/checkedAt=([^；\n]+)/)?.[1]);
  const pageSummary = normalizeString(remark.match(/summary=([^\n]+)/)?.[1]);

  return Boolean(
    pageUrl &&
    isAppleOfficialUrl(pageUrl, { rejectCredentialPage: true }) &&
    checkedAt &&
    !Number.isNaN(new Date(checkedAt).getTime()) &&
    pageSummary
  );
}

function getAutomationResultStatus(task) {
  const payload = toObject(task.resultPayload);
  const resultStatus = normalizeString(payload?.resultStatus ?? payload?.accountStatus);
  return resultStatus && appleWebEvidenceResultStatuses.has(resultStatus) ? resultStatus : null;
}

function hasNormalAutomationEvidence(task) {
  if (getAutomationResultStatus(task) !== 'normal') return false;
  return Boolean(hasStructuredAppleOfficialPageEvidence(task.resultPayload));
}

function hasNormalAccountOfficialEvidence(account) {
  return (
    account.statusChecks.some((statusCheck) => hasNormalStatusCheckEvidence(statusCheck)) ||
    account.automationTasks.some((task) => hasNormalAutomationEvidence(task))
  );
}

function hasValidAppleActionEvidence(payload, taskType, expectedFingerprint) {
  const data = toObject(payload);
  if (!data || data.source !== 'apple_action_worker') return false;
  if (normalizeString(data.workerStatus) !== 'success') return false;
  const workerPayload = toObject(data.workerPayload);
  const fingerprint = normalizeString(
    data.workerConfigFingerprint ?? workerPayload?.workerConfigFingerprint
  );
  if (fingerprint !== expectedFingerprint) return false;
  const evidence = toObject(data.applePageEvidence) ?? toObject(workerPayload?.applePageEvidence);
  if (!evidence) return false;
  const actionType = normalizeString(evidence.actionType ?? evidence.taskType ?? evidence.action);
  const pageUrl = normalizeString(evidence.pageUrl ?? evidence.url);
  const completedAt = normalizeString(
    evidence.completedAt ?? evidence.checkedAt ?? evidence.finishedAt
  );
  const summary =
    normalizeString(evidence.evidenceSummary ?? evidence.summary) ??
    normalizeString(evidence.pageTitle);
  return Boolean(
    actionType === taskType &&
    pageUrl &&
    isAppleOfficialUrl(pageUrl, { rejectCredentialPage: true }) &&
    completedAt &&
    !Number.isNaN(new Date(completedAt).getTime()) &&
    summary
  );
}

function hasValidAppleBalanceEvidence(payload, expectedFingerprint) {
  const data = toObject(payload);
  if (!data || data.source !== 'apple_balance_worker') return false;
  if (normalizeString(data.workerStatus) !== 'success') return false;
  const workerPayload = toObject(data.workerPayload);
  const fingerprint = normalizeString(
    data.workerConfigFingerprint ?? workerPayload?.workerConfigFingerprint
  );
  if (fingerprint !== expectedFingerprint) return false;
  const balance = normalizeString(data.balance ?? data.realTimeBalance);
  if (!balance || !isNonNegativeDecimalString(balance)) return false;
  const evidence = toObject(data.applePageEvidence) ?? toObject(workerPayload?.applePageEvidence);
  const pageUrl = normalizeString(evidence?.pageUrl ?? evidence?.url);
  const checkedAt = normalizeString(
    evidence?.checkedAt ?? evidence?.completedAt ?? evidence?.finishedAt
  );
  const summary =
    normalizeString(evidence?.pageSummary ?? evidence?.evidenceSummary ?? evidence?.summary) ??
    normalizeString(evidence?.pageTitle);
  return Boolean(
    pageUrl &&
    isAppleOfficialUrl(pageUrl, { rejectCredentialPage: true }) &&
    checkedAt &&
    !Number.isNaN(new Date(checkedAt).getTime()) &&
    summary
  );
}

function addCheck(key, label, status, message, details = {}) {
  result.checks.push({ key, label, status, message, ...details });
}

async function loadPrismaClient() {
  try {
    const module = await import('@prisma/client');
    return module.PrismaClient;
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Cannot load @prisma/client'
    };
  }
}

function formatDatabaseUnavailable(error) {
  const message = error instanceof Error ? error.message : String(error || 'Database check failed');
  const databaseHost = message.match(/Can't reach database server at `([^`]+)`/);
  return databaseHost
    ? `database unavailable at ${databaseHost[1]}`
    : message.split(/\r?\n/).find(Boolean) || 'database unavailable';
}

async function checkAppleWebEvidence(prisma) {
  const fingerprint = getAppleWebWorkerConfigFingerprint();
  const tasks = await prisma.automationTask.findMany({
    where: { taskType: 'check_status', status: 'success' },
    select: { id: true, resultPayload: true, finishedAt: true, updatedAt: true },
    orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }],
    take: 20
  });
  const verifiedTask = tasks.find((task) =>
    hasValidAppleWebEvidence(task.resultPayload, fingerprint)
  );
  addCheck(
    'apple_web_status',
    'Apple 官网状态证据',
    verifiedTask ? 'normal' : 'warning',
    verifiedTask
      ? '找到当前 Apple 官网 Worker 配置指纹下的真实状态检测成功任务'
      : '未找到当前 Apple 官网 Worker 配置指纹下带官网页面证据的成功任务',
    {
      workerConfigFingerprint: fingerprint,
      taskId: verifiedTask?.id ?? null,
      finishedAt:
        verifiedTask?.finishedAt?.toISOString?.() ??
        verifiedTask?.updatedAt?.toISOString?.() ??
        null,
      nextActions: verifiedTask
        ? []
        : [
            '在生产 Worker 机器运行 npm run apple-web:runtime-check -- --strict --apple-login-page，确认出口、会话目录、Playwright 和 Apple 登录页可达。',
            '用测试 Apple ID 创建并执行 check_status 官网检测任务，完成验证码/验证页接力后让 Worker 写入 apple_web_worker 成功结果。',
            '确认成功任务的 workerConfigFingerprint 与本脚本输出的当前指纹一致，且 resultPayload.applePageEvidence 来自 Apple 官方页面。'
          ]
    }
  );
}

async function checkAppleNormalStatusHistoryEvidence(prisma) {
  const pageSize = 200;
  const sampleSize = 20;
  const total = await prisma.appleAccount.count({
    where: { status: 'normal', deletedAt: null }
  });
  const needsReviewSamples = [];
  let verifiedCount = 0;
  let needsReviewCount = 0;

  for (let skip = 0; skip < total; skip += pageSize) {
    const accounts = await prisma.appleAccount.findMany({
      where: { status: 'normal', deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip,
      take: pageSize,
      select: {
        id: true,
        appleId: true,
        appleIdNormalized: true,
        region: true,
        currency: true,
        createdAt: true,
        updatedAt: true,
        statusChecks: {
          where: { resultStatus: 'normal' },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            resultStatus: true,
            remark: true,
            createdAt: true
          }
        },
        automationTasks: {
          where: {
            taskType: 'check_status',
            status: { in: ['success', 'need_review'] }
          },
          orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
          take: 5,
          select: {
            id: true,
            status: true,
            resultPayload: true,
            createdAt: true,
            updatedAt: true,
            finishedAt: true
          }
        }
      }
    });

    for (const account of accounts) {
      if (hasNormalAccountOfficialEvidence(account)) {
        verifiedCount += 1;
        continue;
      }
      needsReviewCount += 1;
      if (needsReviewSamples.length < sampleSize) {
        needsReviewSamples.push({
          id: account.id,
          appleIdMasked: maskAppleId(account.appleIdNormalized || account.appleId),
          region: account.region,
          currency: account.currency,
          createdAt: account.createdAt?.toISOString?.() ?? null,
          updatedAt: account.updatedAt?.toISOString?.() ?? null,
          latestStatusCheckId: account.statusChecks[0]?.id ?? null,
          latestAutomationTaskId: account.automationTasks[0]?.id ?? null
        });
      }
    }
  }

  addCheck(
    'apple_normal_status_history',
    '历史 normal 账号官网证据',
    needsReviewCount === 0 ? 'normal' : 'warning',
    needsReviewCount === 0
      ? `${verifiedCount}/${total} 个 normal Apple ID 可追溯到 Apple 官网页面证据`
      : `${needsReviewCount}/${total} 个 normal Apple ID 缺少状态检测或 Apple 官网 Worker 页面证据`,
    {
      normalAccountCount: total,
      verifiedCount,
      needsReviewCount,
      needsReviewSamples,
      nextActions:
        needsReviewCount === 0
          ? []
          : [
              '运行 npm run apple:normal-evidence-audit -- --env-file=.env.production --strict 查看脱敏样本和证据统计。',
              '对缺证据账号重新执行 Apple 官网状态检测，或人工登录 Apple 官网后通过状态检测入口写入 applePageEvidence。',
              '不能确认官网证据的历史 normal 账号应保守降级为 unknown、need_verify 或其他真实状态，避免继续进入可用库存。'
            ]
    }
  );
}

async function checkAppleActionEvidence(prisma) {
  const workerDisabled = workerDisabledValues.has(
    (process.env.APPLE_ACTION_WORKER_DISABLED ?? '').trim().toLowerCase()
  );
  const configuredCommand = normalizeString(process.env.APPLE_ACTION_WORKER_COMMAND);
  const command = workerDisabled ? null : (configuredCommand ?? defaultActionWorkerCommand);
  const args = workerDisabled
    ? []
    : parseJsonStringArrayEnv(process.env.APPLE_ACTION_WORKER_ARGS, defaultActionWorkerArgs);
  const timeoutMs = getPositiveNumber(process.env.APPLE_ACTION_WORKER_TIMEOUT_MS, 180000);
  const fingerprint = getAppleWorkerCommandConfigFingerprint(
    command,
    args,
    timeoutMs,
    getAppleActionWorkerFingerprintSource()
  );
  if (!fingerprint) {
    addCheck(
      'apple_action_worker',
      'Apple 动作 Worker 证据',
      'warning',
      workerDisabled
        ? 'APPLE_ACTION_WORKER_DISABLED=true，高风险动作不会自动真实执行'
        : 'APPLE_ACTION_WORKER_COMMAND 未配置，高风险动作不会自动真实执行',
      {
        nextActions: [
          '确认 APPLE_ACTION_WORKER_DISABLED 未开启；保留内置动作 Worker 或配置 APPLE_ACTION_WORKER_COMMAND、APPLE_ACTION_WORKER_ARGS 和 APPLE_ACTION_WORKER_TIMEOUT_MS 指向真实 Apple 动作执行器。',
          '运行 npm run apple-action:contract-check -- --strict，确认 5 类动作的 stdin/stdout 协议都能处理。',
          '用测试账号逐项执行 topup、cancel_subscription、change_phone、change_security、check_renewal，并让每项成功结果都带 Apple 官方页面证据。'
        ]
      }
    );
    return;
  }
  const tasks = await prisma.automationTask.findMany({
    where: { taskType: { in: actionTaskTypes }, status: 'success' },
    select: { id: true, taskType: true, resultPayload: true, finishedAt: true, updatedAt: true },
    orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }],
    take: 100
  });
  const verified = new Map();
  for (const task of tasks) {
    if (verified.has(task.taskType)) continue;
    if (hasValidAppleActionEvidence(task.resultPayload, task.taskType, fingerprint)) {
      verified.set(task.taskType, task);
    }
  }
  const missing = actionTaskTypes.filter((taskType) => !verified.has(taskType));
  addCheck(
    'apple_action_worker',
    'Apple 动作 Worker 证据',
    missing.length ? 'warning' : 'normal',
    missing.length
      ? `${verified.size}/${actionTaskTypes.length} 个高风险动作有当前执行器配置下的真实成功证据；缺少：${missing.join(', ')}`
      : '5/5 个高风险动作都有当前执行器配置下的真实成功证据',
    {
      workerConfigFingerprint: fingerprint,
      usingBuiltInDefault: !configuredCommand,
      verifiedTaskTypes: [...verified.keys()],
      missingTaskTypes: missing,
      nextActions: missing.length
        ? [
            '运行 npm run apple-action:contract-check -- --strict，确认当前动作执行器配置仍然有效。',
            `用测试 Apple ID 补跑缺失动作：${missing.join(', ')}。`,
            '确认每个成功任务都写入 source=apple_action_worker、workerStatus=success、当前 workerConfigFingerprint 和对应动作的 applePageEvidence。'
          ]
        : []
    }
  );
}

async function checkAppleBalanceEvidence(prisma) {
  const workerDisabled = workerDisabledValues.has(
    (process.env.APPLE_BALANCE_WORKER_DISABLED ?? '').trim().toLowerCase()
  );
  const configuredCommand = normalizeString(process.env.APPLE_BALANCE_WORKER_COMMAND);
  const command = workerDisabled ? null : (configuredCommand ?? defaultBalanceWorkerCommand);
  const args = workerDisabled
    ? []
    : parseJsonStringArrayEnv(process.env.APPLE_BALANCE_WORKER_ARGS, defaultBalanceWorkerArgs);
  const timeoutMs = getPositiveNumber(process.env.APPLE_BALANCE_WORKER_TIMEOUT_MS, 180000);
  const fingerprint = getAppleWorkerCommandConfigFingerprint(
    command,
    args,
    timeoutMs,
    getAppleBalanceWorkerFingerprintSource()
  );
  if (!fingerprint) {
    addCheck(
      'apple_balance_worker',
      'Apple 余额 Worker 证据',
      'warning',
      workerDisabled
        ? 'APPLE_BALANCE_WORKER_DISABLED=true，余额查询只能使用系统快照'
        : 'APPLE_BALANCE_WORKER_COMMAND 未配置，余额查询只能使用系统快照',
      {
        nextActions: [
          '确认 APPLE_BALANCE_WORKER_DISABLED 未开启；保留内置余额 Worker 或配置 APPLE_BALANCE_WORKER_COMMAND、APPLE_BALANCE_WORKER_ARGS 和 APPLE_BALANCE_WORKER_TIMEOUT_MS 指向真实 Apple 余额执行器。',
          '运行 npm run apple-balance:contract-check -- --strict，确认余额执行器协议、余额字段和 Apple 页面证据格式有效。',
          '用测试 Apple ID 跑一次 check_balance，确认成功任务写入 apple_balance_worker、非负余额和 Apple 官方页面证据。'
        ]
      }
    );
    return;
  }
  const tasks = await prisma.automationTask.findMany({
    where: { taskType: 'check_balance', status: 'success' },
    select: { id: true, resultPayload: true, finishedAt: true, updatedAt: true },
    orderBy: [{ finishedAt: 'desc' }, { updatedAt: 'desc' }],
    take: 20
  });
  const verifiedTask = tasks.find((task) =>
    hasValidAppleBalanceEvidence(task.resultPayload, fingerprint)
  );
  addCheck(
    'apple_balance_worker',
    'Apple 余额 Worker 证据',
    verifiedTask ? 'normal' : 'warning',
    verifiedTask
      ? '找到当前余额执行器配置下带 Apple 官网页面证据的成功任务'
      : '未找到当前余额执行器配置下带 Apple 官网页面证据的成功任务',
    {
      workerConfigFingerprint: fingerprint,
      usingBuiltInDefault: !configuredCommand,
      taskId: verifiedTask?.id ?? null,
      finishedAt:
        verifiedTask?.finishedAt?.toISOString?.() ??
        verifiedTask?.updatedAt?.toISOString?.() ??
        null,
      nextActions: verifiedTask
        ? []
        : [
            '运行 npm run apple-balance:contract-check -- --strict，确认当前余额执行器配置仍然有效。',
            '用测试 Apple ID 跑一次真实余额核对，让 Worker 登录 Apple 官网余额页并返回非负余额。',
            '确认成功任务带 source=apple_balance_worker、workerStatus=success、当前 workerConfigFingerprint 和 applePageEvidence。'
          ]
    }
  );
}

function getPlatformBusinessApiOperations(auth) {
  const operations = [];
  if (normalizeString(auth.businessApiUrl)) {
    operations.push({
      source: 'default',
      code: 'default',
      method: auth.businessApiMethod ?? 'POST',
      url: auth.businessApiUrl,
      syncType: auth.businessApiSyncType ?? 'business_api',
      idempotencyKeyTemplate: null,
      payloadTemplate: null,
      requestHeadersTemplate: null,
      responseSuccessPath: null,
      responseSuccessValues: [],
      responseFailureValues: [],
      responseCodePath: null,
      responseSuccessCodes: [],
      responseFailureCodes: [],
      responseMessagePath: null
    });
  }
  for (const operation of Array.isArray(auth.businessApiOperations)
    ? auth.businessApiOperations
    : []) {
    const data = toObject(operation);
    if (!data || !normalizeString(data.code) || !normalizeString(data.url)) continue;
    operations.push({
      source: 'operation',
      code: normalizeString(data.code),
      method: normalizeString(data.method) ?? 'POST',
      url: normalizeString(data.url),
      syncType: normalizeString(data.syncType) ?? 'business_api',
      idempotencyKeyTemplate: data.idempotencyKeyTemplate ?? null,
      payloadTemplate: data.payloadTemplate ?? null,
      requestHeadersTemplate: data.requestHeadersTemplate ?? null,
      responseSuccessPath: data.responseSuccessPath ?? null,
      responseSuccessValues: normalizeStringArray(data.responseSuccessValues),
      responseFailureValues: normalizeStringArray(data.responseFailureValues),
      responseCodePath: data.responseCodePath ?? null,
      responseSuccessCodes: normalizeStringArray(data.responseSuccessCodes),
      responseFailureCodes: normalizeStringArray(data.responseFailureCodes),
      responseMessagePath: data.responseMessagePath ?? null
    });
  }
  return operations;
}

function getPlatformBusinessRequiredOperations() {
  return parseCommaSeparatedStringArray(
    process.env.PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS,
    defaultPlatformBusinessRequiredOperations
  );
}

function getMissingRequiredPlatformBusinessOperations(operationRecords, requiredOperations) {
  if (!requiredOperations.length) return [];
  const byPlatform = new Map();
  for (const record of operationRecords) {
    if (!byPlatform.has(record.platform)) byPlatform.set(record.platform, new Set());
    const code = normalizeString(record.operation.code);
    if (code && code !== 'default') byPlatform.get(record.platform).add(code);
  }
  const missing = [];
  for (const [platform, operationCodes] of byPlatform.entries()) {
    const missingOperations = requiredOperations.filter(
      (operation) => !operationCodes.has(operation)
    );
    if (missingOperations.length) {
      missing.push({ platform, missingOperations });
    }
  }
  return missing;
}

function getPlatformOperationFingerprint(auth, operation) {
  return `sha256:${hashText(
    toStableJsonString({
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
        apiAuthMode: auth.apiAuthMode ?? 'bearer',
        apiSignatureMode: auth.apiSignatureMode ?? 'none',
        apiSignatureHeader: auth.apiSignatureHeader ?? 'x-signature',
        apiTimestampHeader: auth.apiTimestampHeader ?? 'x-timestamp',
        apiSignaturePayloadTemplate: auth.apiSignaturePayloadTemplate ?? null,
        apiSignatureDigestEncoding: auth.apiSignatureDigestEncoding ?? 'hex',
        appKeyEncryptedHash: auth.appKeyEncrypted ? hashText(auth.appKeyEncrypted) : null,
        appSecretEncryptedHash: auth.appSecretEncrypted ? hashText(auth.appSecretEncrypted) : null,
        accessTokenEncryptedHash: auth.accessTokenEncrypted
          ? hashText(auth.accessTokenEncrypted)
          : null,
        shopName: auth.shopName ?? null
      }
    })
  )}`;
}

function getPlatformOAuthRefreshConfigFingerprint(auth) {
  return `sha256:${hashText(
    toStableJsonString({
      authMode: normalizeString(auth.authMode) ?? 'oauth',
      tokenUrl: normalizeString(auth.tokenUrl),
      clientIdParam: normalizeString(auth.clientIdParam) ?? 'client_id',
      appKeyEncryptedHash: normalizeString(auth.appKeyEncrypted)
        ? hashText(normalizeString(auth.appKeyEncrypted))
        : null,
      appSecretEncryptedHash: normalizeString(auth.appSecretEncrypted)
        ? hashText(normalizeString(auth.appSecretEncrypted))
        : null
    })
  )}`;
}

function getPlatformOAuthRefreshRecords(parameters) {
  const records = [];
  for (const parameter of parameters) {
    const auth = toObject(parameter.value) ?? {};
    const platform = parameter.key.replace(/^platform_auth_/, '');
    const authMode = normalizeString(auth.authMode);
    const hasRefreshToken = Boolean(normalizeString(auth.refreshTokenEncrypted));
    const hasTokenUrl = Boolean(normalizeString(auth.tokenUrl));
    const hasAppKey = Boolean(normalizeString(auth.appKeyEncrypted));
    if (authMode !== 'oauth' && !hasRefreshToken && !hasTokenUrl) continue;
    const missing = [];
    if (!hasAppKey) missing.push('appKey');
    if (!hasRefreshToken) missing.push('refreshToken');
    if (!hasTokenUrl) missing.push('tokenUrl');
    records.push({
      platform,
      auth,
      fingerprint: getPlatformOAuthRefreshConfigFingerprint(auth),
      updatedAt: parameter.updatedAt,
      missing
    });
  }
  return records;
}

function isMatchingPlatformOAuthRefreshLog(log, record) {
  if (log.platform !== record.platform) return false;
  if (log.status !== 'success' || log.requestCount <= 0 || log.syncType !== 'oauth_token_refresh') {
    return false;
  }
  const logTime = log.finishedAt ?? log.createdAt;
  if (record.updatedAt && (!logTime || logTime < record.updatedAt)) return false;
  const metadata = toObject(log.metadata);
  if (normalizeString(metadata?.action) !== 'oauth_token_refresh') return false;
  if (metadata?.externalRequestSent !== true) return false;
  if (normalizeString(metadata?.oauthRefreshConfigFingerprint) !== record.fingerprint) {
    return false;
  }
  if (!normalizeString(metadata?.accessTokenTail)) return false;
  const tokenExpiresAt = normalizeString(metadata?.tokenExpiresAt);
  if (!tokenExpiresAt) return false;
  const expiresAt = new Date(tokenExpiresAt).getTime();
  return Number.isFinite(expiresAt) && expiresAt > Date.now();
}

async function checkPlatformOAuthRefreshEvidence(prisma) {
  const parameters = await prisma.systemParameter.findMany({
    where: { group: 'platform_auth' },
    select: { key: true, value: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' }
  });
  const records = getPlatformOAuthRefreshRecords(parameters);
  if (!records.length) {
    addCheck(
      'platform_oauth_refresh',
      '平台 OAuth refresh 证据',
      'warning',
      '未配置任何 OAuth refresh 平台授权，不能证明 refresh token 已真实可用',
      {
        evidenceSource: platformOAuthRefreshEvidenceSource,
        nextActions: [
          '在后台平台授权配置里按真实平台文档填写 OAuth tokenUrl、App Key 和 refreshToken。',
          '复制 scripts/fixtures/platform-oauth-refresh-smoke.example.json 到 /secure/platform-oauth-refresh-smoke.json，填入平台和管理员 Token 后运行 npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json。',
          '不要把 authorization_config、oauth_start、oauth_callback 或 requestCount=0 的失败日志当作 refresh token 已真实可用。'
        ]
      }
    );
    return;
  }

  const platforms = [...new Set(records.map((record) => record.platform))];
  const logs = await prisma.platformSyncLog.findMany({
    where: {
      platform: { in: platforms },
      status: 'success',
      requestCount: { gt: 0 },
      syncType: 'oauth_token_refresh'
    },
    orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 500
  });
  const verified = records.filter(
    (record) =>
      record.missing.length === 0 &&
      logs.some((log) => isMatchingPlatformOAuthRefreshLog(log, record))
  );
  addCheck(
    'platform_oauth_refresh',
    '平台 OAuth refresh 证据',
    verified.length === records.length ? 'normal' : 'warning',
    `${verified.length}/${records.length} 个当前平台 OAuth refresh 配置有真实成功日志`,
    {
      evidenceSource: platformOAuthRefreshEvidenceSource,
      platformCount: records.length,
      verifiedCount: verified.length,
      missing: records
        .filter((record) => !verified.includes(record))
        .map((record) =>
          record.missing.length
            ? `${record.platform}:missing(${record.missing.join(',')})`
            : record.platform
        ),
      nextActions:
        verified.length === records.length
          ? []
          : [
              '打开后台“平台状态 -> 授权配置”，逐个平台确认 tokenUrl、App Key 和 refreshToken 已按真实平台文档配置。',
              '复制 scripts/fixtures/platform-oauth-refresh-smoke.example.json 到 /secure/platform-oauth-refresh-smoke.json，针对缺失平台运行 npm run platform-oauth-refresh:smoke -- --input /secure/platform-oauth-refresh-smoke.json。',
              '确认成功日志为 syncType=oauth_token_refresh、metadata.action=oauth_token_refresh、requestCount>0、externalRequestSent=true，并带当前 oauthRefreshConfigFingerprint、accessTokenTail 和未来 tokenExpiresAt。',
              '配置更新、Token URL/App Key/App Secret 变更或旧日志缺指纹后，必须重新跑 OAuth refresh smoke。'
            ]
    }
  );
}

function isMatchingPlatformBusinessApiLog(log, platform, operation, fingerprint, updatedAt) {
  if (log.platform !== platform) return false;
  if (log.status !== 'success' || log.requestCount <= 0 || log.syncType !== operation.syncType) {
    return false;
  }
  const logTime = log.finishedAt ?? log.createdAt;
  if (updatedAt && (!logTime || logTime < updatedAt)) return false;
  const metadata = toObject(log.metadata);
  if (normalizeString(metadata?.action) !== 'platform_business_api') return false;
  if (metadata?.externalRequestSent !== true) return false;
  if (!isSuccessfulHttpStatus(metadata?.httpStatus)) return false;
  if (!hasPlatformBusinessApiResponseSuccessEvidence(metadata?.responseSuccessEvidence)) {
    return false;
  }
  if (normalizeString(metadata?.operationConfigFingerprint) !== fingerprint) return false;
  const operationCode = normalizeString(metadata?.operationCode);
  if (operation.source === 'default') return operationCode === 'default' || operationCode === null;
  return operationCode === operation.code;
}

function hasPlatformBusinessApiResponseSuccessEvidence(value) {
  const data = toObject(value);
  if (!data) return false;
  const mode = normalizeString(data.mode);
  if (
    mode !== 'configured_success_path' &&
    mode !== 'configured_code_path' &&
    mode !== 'standard_field'
  ) {
    return false;
  }
  return Boolean(normalizeString(data.field) && normalizeString(data.value));
}

async function checkPlatformBusinessApiEvidence(prisma) {
  const parameters = await prisma.systemParameter.findMany({
    where: { group: 'platform_auth' },
    select: { key: true, value: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' }
  });
  const operationRecords = [];
  for (const parameter of parameters) {
    const auth = toObject(parameter.value) ?? {};
    const platform = parameter.key.replace(/^platform_auth_/, '');
    for (const operation of getPlatformBusinessApiOperations(auth)) {
      operationRecords.push({
        platform,
        operation,
        fingerprint: getPlatformOperationFingerprint(auth, operation),
        updatedAt: parameter.updatedAt
      });
    }
  }
  if (!operationRecords.length) {
    addCheck(
      'platform_business_api',
      '平台业务 API 证据',
      'warning',
      '未配置任何平台业务 API URL 或操作模板，不能证明订单/发货/退款 API 已接通',
      {
        requiredOperations: getPlatformBusinessRequiredOperations(),
        nextActions: [
          '在后台平台授权配置里按真实平台文档填写业务 API URL 或 businessApiOperations。',
          '至少为订单同步、发货回传、退款查询配置真实 URL、请求体模板、请求头/签名模板和成功回执字段。',
          '复制 scripts/fixtures/platform-business-api-smoke.example.json 到 /secure/platform-business-api-smoke.json，填入真实测试订单参数后运行 npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json，或在后台用同样的真实 payload 调用业务 API，直到每个当前配置指纹下都有 requestCount>0 的 success 日志。'
        ]
      }
    );
    return;
  }

  const syncTypes = [...new Set(operationRecords.map((item) => item.operation.syncType))];
  const platforms = [...new Set(operationRecords.map((item) => item.platform))];
  const requiredOperations = getPlatformBusinessRequiredOperations();
  const missingRequiredOperations = getMissingRequiredPlatformBusinessOperations(
    operationRecords,
    requiredOperations
  );
  const logs = await prisma.platformSyncLog.findMany({
    where: {
      platform: { in: platforms },
      status: 'success',
      requestCount: { gt: 0 },
      syncType: { in: syncTypes }
    },
    orderBy: [{ finishedAt: 'desc' }, { createdAt: 'desc' }],
    take: 500
  });
  const verified = operationRecords.filter((record) =>
    logs.some((log) =>
      isMatchingPlatformBusinessApiLog(
        log,
        record.platform,
        record.operation,
        record.fingerprint,
        record.updatedAt
      )
    )
  );
  const allConfiguredOperationsVerified = verified.length === operationRecords.length;
  const requiredOperationCoveragePassed = missingRequiredOperations.length === 0;
  addCheck(
    'platform_business_api',
    '平台业务 API 证据',
    allConfiguredOperationsVerified && requiredOperationCoveragePassed ? 'normal' : 'warning',
    requiredOperationCoveragePassed
      ? `${verified.length}/${operationRecords.length} 个当前平台业务 API 操作模板有真实成功日志`
      : `${verified.length}/${operationRecords.length} 个当前平台业务 API 操作模板有真实成功日志；缺少必需操作配置：${missingRequiredOperations
          .map((item) => `${item.platform}:${item.missingOperations.join('|')}`)
          .join(', ')}`,
    {
      evidenceSource: platformBusinessEvidenceSource,
      operationCount: operationRecords.length,
      verifiedCount: verified.length,
      requiredOperations,
      missingRequiredOperations,
      missing: operationRecords
        .filter((record) => !verified.includes(record))
        .map((record) => `${record.platform}:${record.operation.code}`),
      nextActions:
        allConfiguredOperationsVerified && requiredOperationCoveragePassed
          ? []
          : [
              '打开后台“平台状态 -> 授权配置”，逐个平台核对 businessApiOperationEvidence 中缺失的操作。',
              `按真实平台文档至少配置必需操作模板：${requiredOperations.join(', ')}；如果某个平台确实不需要某类操作，请用 PLATFORM_BUSINESS_API_REQUIRED_OPERATIONS 明确调整门禁口径。`,
              '复制 scripts/fixtures/platform-business-api-smoke.example.json 到 /secure/platform-business-api-smoke.json，针对缺失操作填入真实测试订单、发货或退款参数并运行 npm run platform-business-api:smoke -- --input /secure/platform-business-api-smoke.json；也可以在后台用同样的真实 payload 调用缺失操作。',
              '不要使用示例 URL、空 payload、重复幂等键或旧配置成功日志。',
              '确认每个缺失操作都有当前 operationConfigFingerprint 下 requestCount>0、externalRequestSent=true、2xx httpStatus 且带 responseSuccessEvidence 的 success 平台日志。'
            ]
    }
  );
}

function getCheckNextActions(check) {
  if (check.status === 'normal') return [];
  if (Array.isArray(check.nextActions) && check.nextActions.length) return check.nextActions;
  if (check.key === 'database') {
    return [
      '在能访问生产数据库的服务器或 CI 环境运行 npm run automation:evidence-status:strict。',
      '确认 DATABASE_URL 指向当前生产库，并且网络、防火墙、SSL 和数据库用户权限允许只读查询 apple_accounts、apple_account_status_checks、automation_tasks、system_parameters、platform_sync_logs。',
      '数据库恢复可读后重新运行本脚本；数据库不可达不能证明 Apple 或平台自动化已经真实可用。'
    ];
  }
  return [];
}

function printNextActions(releaseMode, hardGate) {
  const pending = result.checks
    .map((check) => ({
      check,
      nextActions: getCheckNextActions(check)
    }))
    .filter((item) => item.nextActions.length);

  if (!pending.length) return;

  console.log();
  console.log('Next actions');
  console.log('------------');
  if (hardGate) {
    console.log(
      'Strict full-automation gate is active. Every item below must be resolved before claiming full automation is production-ready.'
    );
  } else if (releaseMode === 'semi_auto') {
    console.log(
      'Semi-auto release mode allows these items to remain post-launch work, but they are still required before claiming full automation.'
    );
  }
  for (const { check, nextActions } of pending) {
    console.log(`- ${check.key}:`);
    for (const action of nextActions) {
      console.log(`  - ${action}`);
    }
  }
}

function printHumanSummary() {
  const releaseMode = getReleaseMode() === 'full_auto' ? 'full_auto' : 'semi_auto';
  const hardGate = getRequireAutomationEvidence(releaseMode);
  console.log('Automation evidence status');
  console.log('==========================');
  console.log(`Generated at: ${result.checkedAt}`);
  console.log(`Mode: ${strict ? 'strict' : 'report'}`);
  console.log(`Release mode: ${releaseMode}`);
  console.log(`Hard gate active: ${hardGate ? 'yes' : 'no'}`);
  console.log('No files, database rows, notifications, Apple pages, or platform APIs are changed.');
  console.log('Env precedence: inherited process env > .env.production > .env.');
  for (const report of envLoadReports) {
    console.log(
      `Loaded ${report.path}: ${report.exists ? `${report.appliedCount}/${report.keyCount} keys applied` : 'missing'}${
        report.preservedInheritedCount
          ? `, ${report.preservedInheritedCount} inherited keys preserved`
          : ''
      }`
    );
  }
  console.log();
  for (const check of result.checks) {
    console.log(`- ${check.key}: ${check.status} | ${check.message}`);
  }
  console.log();
  console.log(`Overall: ${result.ok ? 'passed' : 'not passed'}`);
  printNextActions(releaseMode, hardGate);
}

function getJsonChecks() {
  return result.checks.map((check) => ({
    ...check,
    nextActions: getCheckNextActions(check)
  }));
}

function printJsonSummary() {
  const releaseMode = getReleaseMode() === 'full_auto' ? 'full_auto' : 'semi_auto';
  const hardGate = getRequireAutomationEvidence(releaseMode);
  console.log(
    JSON.stringify(
      {
        ...result,
        mode: strict ? 'strict' : 'report',
        releaseMode,
        hardGate,
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: envLoadReports,
        checks: getJsonChecks(),
        message: result.ok
          ? 'Automation evidence gate passed.'
          : 'Automation evidence gate did not pass; do not claim full automation.'
      },
      null,
      2
    )
  );
}

function printSummary() {
  if (jsonMode) {
    printJsonSummary();
    return;
  }
  printHumanSummary();
}

async function main() {
  loadEvidenceEnv();
  const releaseMode = getReleaseMode() === 'full_auto' ? 'full_auto' : 'semi_auto';
  const hardGate = getRequireAutomationEvidence(releaseMode);
  const PrismaClient = await loadPrismaClient();
  if (PrismaClient.error) {
    addCheck('database', '数据库连接', 'error', PrismaClient.error);
    result.ok = false;
    printSummary();
    if (hardGate) process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    await checkAppleWebEvidence(prisma);
    await checkAppleNormalStatusHistoryEvidence(prisma);
    await checkAppleActionEvidence(prisma);
    await checkAppleBalanceEvidence(prisma);
    await checkPlatformOAuthRefreshEvidence(prisma);
    await checkPlatformBusinessApiEvidence(prisma);
  } catch (error) {
    addCheck('database', '数据库查询', 'error', formatDatabaseUnavailable(error));
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }

  result.ok = result.checks.every((check) => check.status === 'normal');
  printSummary();
  if (hardGate && !result.ok) process.exitCode = 1;
}

await main();
