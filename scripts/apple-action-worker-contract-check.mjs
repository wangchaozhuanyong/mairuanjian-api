#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const checks = [];
const defaultActionWorkerCommand = 'node';
const defaultActionWorkerArgs = ['scripts/apple-action-worker.mjs'];
const disabledValues = new Set(['1', 'true', 'yes', 'on']);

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
  const values = parseEnvFile(path);
  let appliedCount = 0;
  let preservedInheritedCount = 0;
  for (const [key, value] of values.entries()) {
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
    keyCount: values.size,
    appliedCount,
    preservedInheritedCount
  });
}

function loadReleaseEnv() {
  loadEnvFile('.env');
  loadEnvFile('.env.production', { overrideLoaded: true });
}

loadReleaseEnv();

const args = new Set(process.argv.slice(2));
const strict = args.has('--strict') || process.env.APPLE_ACTION_WORKER_STRICT === 'true';
const workerDisabled = disabledValues.has(
  (process.env.APPLE_ACTION_WORKER_DISABLED ?? '').trim().toLowerCase()
);
const configuredCommand = normalizeString(process.env.APPLE_ACTION_WORKER_COMMAND);
const command = workerDisabled ? null : (configuredCommand ?? defaultActionWorkerCommand);
const usingBuiltInDefault = !workerDisabled && !configuredCommand;
const workerArgs = workerDisabled
  ? []
  : usingBuiltInDefault
    ? parseArgs(process.env.APPLE_ACTION_WORKER_ARGS, defaultActionWorkerArgs, {
        useFallbackForEmptyArray: true
      })
    : parseArgs(process.env.APPLE_ACTION_WORKER_ARGS, []);
const timeoutMs = getPositiveNumber(process.env.APPLE_ACTION_WORKER_TIMEOUT_MS, 180000);
const workerConfigFingerprint = getWorkerConfigFingerprint(
  command,
  workerArgs,
  timeoutMs,
  getActionWorkerFingerprintSource()
);
const supportedActionTypes = [
  'topup',
  'open_subscription',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const supportedActionTypeSet = new Set(supportedActionTypes);

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isEnabled(value) {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  return disabledValues.has(value.trim().toLowerCase());
}

function hashNullableString(value) {
  const normalized = normalizeString(value);
  return normalized ? `sha256:${createHash('sha256').update(normalized).digest('hex')}` : null;
}

function getActionWorkerFingerprintSource() {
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
      openSubscription: hashNullableString(
        process.env.APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON
      ),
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

function parseArgs(value, fallback = [], { useFallbackForEmptyArray = false } = {}) {
  if (!normalizeString(value)) return [...fallback];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
      throw new Error('APPLE_ACTION_WORKER_ARGS must be a JSON string array');
    }
    if (useFallbackForEmptyArray && parsed.length === 0) return [...fallback];
    return parsed;
  } catch (error) {
    addCheck(
      'args',
      '参数格式',
      'error',
      error instanceof Error ? error.message : 'APPLE_ACTION_WORKER_ARGS 格式错误'
    );
    return [];
  }
}

function getPositiveNumber(value, fallback) {
  const numberValue = Number(value);
  return Number.isInteger(numberValue) && numberValue > 0 ? numberValue : fallback;
}

function getWorkerConfigFingerprint(commandValue, argsValue, timeoutValue, fingerprintSource) {
  const canonical = JSON.stringify({
    command: commandValue ?? '',
    args: argsValue,
    timeoutMs: timeoutValue,
    fingerprintSource
  });
  return `sha256:${createHash('sha256').update(canonical).digest('hex')}`;
}

function addCheck(key, label, status, message, details = {}) {
  checks.push({ key, label, ...details, status, message });
}

function getWorstStatus() {
  if (checks.some((check) => check.status === 'error')) return 'error';
  if (checks.some((check) => check.status === 'warning')) return 'warning';
  return 'normal';
}

function buildContractPayload(taskType, index) {
  return {
    contractCheck: true,
    taskId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    taskType,
    workerConfigFingerprint,
    appleAccount: {
      id: '00000000-0000-4000-8000-000000000001',
      appleId: 'contract-check@example.invalid',
      password: 'contract-check-password',
      region: 'US',
      currentBalance: '0',
      currency: 'USD',
      status: 'unknown'
    },
    inputPayload: {
      contractCheck: true,
      expectedBehavior:
        'return manual_required without logging into Apple, or success with matching synthetic applePageEvidence'
    },
    executionPlan: {
      dryRun: true,
      adapterVersion: process.env.APPLE_WEB_CHECK_ADAPTER_VERSION || 'apple-web-v1',
      contractTaskTypes: supportedActionTypes
    }
  };
}

function runCommand(payload) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, workerArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        APPLE_ACTION_WORKER_CONTRACT_CHECK: 'true'
      }
    });
    let settled = false;
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('timeout'));
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderrLength: stderr.length });
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

function parseWorkerResult(value, expectedTaskType) {
  const parsed = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('worker stdout must be a JSON object');
  }
  if (!['success', 'manual_required', 'failed'].includes(parsed.status)) {
    throw new Error('worker status must be success, manual_required, or failed');
  }
  if (parsed.message != null && typeof parsed.message !== 'string') {
    throw new Error('worker message must be a string when provided');
  }
  if (parsed.errorCode != null && typeof parsed.errorCode !== 'string') {
    throw new Error('worker errorCode must be a string when provided');
  }
  if (
    parsed.resultPayload != null &&
    (typeof parsed.resultPayload !== 'object' || Array.isArray(parsed.resultPayload))
  ) {
    throw new Error('worker resultPayload must be an object when provided');
  }
  if (parsed.status === 'success') {
    validateAppleActionEvidence(parsed.resultPayload, expectedTaskType);
  }
  validateWorkerTaskEcho(parsed.resultPayload, expectedTaskType);
  return parsed;
}

function validateAppleActionEvidence(resultPayload, expectedTaskType) {
  const evidence = resultPayload?.applePageEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    throw new Error('worker success requires resultPayload.applePageEvidence');
  }

  const actionType = normalizeString(evidence.actionType ?? evidence.taskType ?? evidence.action);
  if (!actionType || !supportedActionTypeSet.has(actionType)) {
    throw new Error('applePageEvidence.actionType must be a supported Apple action task type');
  }
  if (actionType !== expectedTaskType) {
    throw new Error('applePageEvidence.actionType must match requested taskType');
  }

  const pageUrl = normalizeString(evidence.pageUrl ?? evidence.url);
  if (!pageUrl || !isAppleOfficialEvidenceUrl(pageUrl)) {
    throw new Error('applePageEvidence.pageUrl must be an Apple official page URL');
  }

  const completedAt = normalizeString(
    evidence.completedAt ?? evidence.checkedAt ?? evidence.finishedAt
  );
  if (!completedAt || Number.isNaN(new Date(completedAt).getTime())) {
    throw new Error('applePageEvidence.completedAt must be a valid timestamp');
  }

  const summary = normalizeString(
    evidence.evidenceSummary ?? evidence.summary ?? evidence.pageTitle
  );
  if (!summary) {
    throw new Error('applePageEvidence.evidenceSummary or pageTitle is required');
  }
}

function validateWorkerTaskEcho(resultPayload, expectedTaskType) {
  if (!resultPayload || typeof resultPayload !== 'object' || Array.isArray(resultPayload)) return;

  const receivedTaskType = normalizeString(resultPayload.receivedTaskType);
  if (receivedTaskType && receivedTaskType !== expectedTaskType) {
    throw new Error('worker resultPayload.receivedTaskType must match requested taskType');
  }

  const echoedSupportedTaskTypes = resultPayload.supportedTaskTypes;
  if (
    Array.isArray(echoedSupportedTaskTypes) &&
    echoedSupportedTaskTypes.every((item) => typeof item === 'string') &&
    !echoedSupportedTaskTypes.includes(expectedTaskType)
  ) {
    throw new Error('worker resultPayload.supportedTaskTypes does not include requested taskType');
  }
}

function isAppleOfficialEvidenceUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return (
      url.protocol === 'https:' &&
      (hostname === 'apple.com' || hostname.endsWith('.apple.com')) &&
      !isAppleCredentialPageUrl(url)
    );
  } catch {
    return false;
  }
}

function isAppleCredentialPageUrl(url) {
  return /\/(sign-?in|auth|authorize)\b/i.test(url.pathname);
}

async function main() {
  const startedAt = Date.now();
  const contractTaskResults = [];
  if (!command) {
    addCheck(
      'configured',
      '执行器配置',
      strict ? 'error' : 'warning',
      workerDisabled
        ? 'APPLE_ACTION_WORKER_DISABLED=true；高风险 Apple 动作会转人工'
        : 'APPLE_ACTION_WORKER_COMMAND 未配置；高风险 Apple 动作会转人工'
    );
    return printResult(startedAt, null);
  }
  addCheck(
    'configured',
    '执行器配置',
    'normal',
    usingBuiltInDefault
      ? '未显式配置 APPLE_ACTION_WORKER_COMMAND，已使用内置默认动作 Worker 起点'
      : 'APPLE_ACTION_WORKER_COMMAND 已配置',
    {
      command,
      argsCount: workerArgs.length,
      usingBuiltInDefault,
      workerConfigFingerprint
    }
  );

  if (checks.some((check) => check.status === 'error')) {
    return printResult(startedAt, null);
  }

  for (const [index, taskType] of supportedActionTypes.entries()) {
    try {
      const commandResult = await runCommand(buildContractPayload(taskType, index));
      if (commandResult.code !== 0) {
        addCheck(
          `process_exit:${taskType}`,
          `执行器进程：${taskType}`,
          'error',
          `执行器退出码 ${commandResult.code}`,
          {
            taskType,
            stderrLength: commandResult.stderrLength
          }
        );
        contractTaskResults.push({ taskType, status: 'process_error' });
        continue;
      }
      addCheck(
        `process_exit:${taskType}`,
        `执行器进程：${taskType}`,
        'normal',
        '执行器进程退出码 0',
        {
          taskType,
          stderrLength: commandResult.stderrLength
        }
      );

      const workerResult = parseWorkerResult(commandResult.stdout, taskType);
      const contractStatusOk = workerResult.status !== 'failed';
      addCheck(
        `stdout_contract:${taskType}`,
        `stdout 协议：${taskType}`,
        contractStatusOk ? 'normal' : 'error',
        contractStatusOk
          ? 'stdout JSON 协议有效'
          : 'contractCheck 合成任务不能返回 failed；不登录 Apple 时应返回 manual_required',
        {
          taskType,
          workerStatus: workerResult.status,
          hasMessage: typeof workerResult.message === 'string',
          hasResultPayload: Boolean(workerResult.resultPayload)
        }
      );
      contractTaskResults.push({
        taskType,
        status: workerResult.status,
        hasResultPayload: Boolean(workerResult.resultPayload)
      });
    } catch (error) {
      addCheck(
        `stdout_contract:${taskType}`,
        `stdout 协议：${taskType}`,
        'error',
        error instanceof Error ? error.message : '执行器合同检查失败',
        { taskType }
      );
      contractTaskResults.push({ taskType, status: 'contract_error' });
    }
  }

  const successfulTaskCount = contractTaskResults.filter((result) =>
    ['success', 'manual_required'].includes(result.status)
  ).length;
  addCheck(
    'task_type_coverage',
    '动作类型覆盖',
    successfulTaskCount === supportedActionTypes.length ? 'normal' : 'error',
    `已检查 ${successfulTaskCount}/${supportedActionTypes.length} 个 Apple 高风险动作合同任务`,
    {
      checkedTaskTypes: supportedActionTypes,
      contractTaskResults
    }
  );

  return printResult(startedAt, contractTaskResults);
}

function printResult(startedAt, contractTaskResults) {
  const status = getWorstStatus();
  const hasError = checks.some((check) => check.status === 'error');
  const hasWarning = checks.some((check) => check.status === 'warning');
  const ok = !hasError && (!strict || !hasWarning);
  const result = {
    ok,
    status,
    strict,
    envPrecedence: 'inherited process env > .env.production > .env',
    envFiles: envLoadReports,
    commandConfigured: Boolean(command),
    argsCount: workerArgs.length,
    timeoutMs,
    latencyMs: Date.now() - startedAt,
    requiredTaskTypes: supportedActionTypes,
    requiredTaskCount: supportedActionTypes.length,
    checkedTaskCount: Array.isArray(contractTaskResults) ? contractTaskResults.length : 0,
    contractTaskResults: Array.isArray(contractTaskResults) ? contractTaskResults : [],
    checks
  };
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : 'Apple action worker contract check failed'
  );
  process.exitCode = 1;
});
