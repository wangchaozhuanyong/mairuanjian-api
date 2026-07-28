#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const checks = [];
const defaultBalanceWorkerCommand = 'node';
const defaultBalanceWorkerArgs = ['scripts/apple-account-balance-worker.mjs'];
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
const strict = args.has('--strict') || process.env.APPLE_BALANCE_WORKER_STRICT === 'true';
const workerDisabled = disabledValues.has(
  (process.env.APPLE_BALANCE_WORKER_DISABLED ?? '').trim().toLowerCase()
);
const configuredCommand = normalizeString(process.env.APPLE_BALANCE_WORKER_COMMAND);
const command = workerDisabled ? null : (configuredCommand ?? defaultBalanceWorkerCommand);
const usingBuiltInDefault = !workerDisabled && !configuredCommand;
const workerArgs = workerDisabled
  ? []
  : usingBuiltInDefault
    ? parseArgs(process.env.APPLE_BALANCE_WORKER_ARGS, defaultBalanceWorkerArgs, {
        useFallbackForEmptyArray: true
      })
    : parseArgs(process.env.APPLE_BALANCE_WORKER_ARGS, []);
const timeoutMs = getPositiveNumber(process.env.APPLE_BALANCE_WORKER_TIMEOUT_MS, 180000);
const workerConfigFingerprint = getWorkerConfigFingerprint(
  command,
  workerArgs,
  timeoutMs,
  getBalanceWorkerFingerprintSource()
);

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function hashNullableString(value) {
  const normalized = normalizeString(value);
  return normalized ? `sha256:${createHash('sha256').update(normalized).digest('hex')}` : null;
}

function getBalanceWorkerFingerprintSource() {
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

function parseArgs(value, fallback = [], { useFallbackForEmptyArray = false } = {}) {
  if (!normalizeString(value)) return [...fallback];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
      throw new Error('APPLE_BALANCE_WORKER_ARGS must be a JSON string array');
    }
    if (useFallbackForEmptyArray && parsed.length === 0) return [...fallback];
    return parsed;
  } catch (error) {
    addCheck(
      'args',
      '参数格式',
      'error',
      error instanceof Error ? error.message : 'APPLE_BALANCE_WORKER_ARGS 格式错误'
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

function buildContractPayload() {
  return {
    contractCheck: true,
    taskId: '00000000-0000-4000-8000-000000000010',
    taskType: 'check_balance',
    workerConfigFingerprint,
    appleAccount: {
      id: '00000000-0000-4000-8000-000000000011',
      appleId: 'balance-contract-check@example.invalid',
      password: 'balance-contract-check-password',
      region: 'US',
      currentBalance: '0',
      currency: 'USD',
      status: 'unknown'
    },
    inputPayload: {
      contractCheck: true,
      expectedBehavior:
        'return manual_required, failed, or success with resultPayload.balance and applePageEvidence'
    },
    executionPlan: {
      dryRun: true,
      adapterVersion: process.env.APPLE_WEB_CHECK_ADAPTER_VERSION || 'apple-web-v1'
    }
  };
}

function runCommand(payload) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, workerArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        APPLE_BALANCE_WORKER_CONTRACT_CHECK: 'true'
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

function parseWorkerResult(value) {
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
    const balance = normalizeString(
      parsed.resultPayload?.balance ?? parsed.resultPayload?.realTimeBalance
    );
    if (!isNonNegativeDecimal(balance)) {
      throw new Error(
        'success result must include resultPayload.balance as a non-negative decimal'
      );
    }
    validateAppleBalanceEvidence(parsed.resultPayload);
  }
  return parsed;
}

function isNonNegativeDecimal(value) {
  return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value);
}

function validateAppleBalanceEvidence(resultPayload) {
  const evidence = resultPayload?.applePageEvidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    throw new Error('balance worker success requires resultPayload.applePageEvidence');
  }

  const pageUrl = normalizeString(evidence.pageUrl ?? evidence.url);
  if (!pageUrl || !isAppleOfficialEvidenceUrl(pageUrl)) {
    throw new Error('applePageEvidence.pageUrl must be an Apple official page URL');
  }

  const checkedAt = normalizeString(
    evidence.checkedAt ?? evidence.completedAt ?? evidence.finishedAt
  );
  if (!checkedAt || Number.isNaN(new Date(checkedAt).getTime())) {
    throw new Error('applePageEvidence.checkedAt must be a valid timestamp');
  }

  const summary = normalizeString(
    evidence.pageSummary ?? evidence.evidenceSummary ?? evidence.summary ?? evidence.pageTitle
  );
  if (!summary) {
    throw new Error('applePageEvidence.pageSummary or pageTitle is required');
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
  if (!command) {
    addCheck(
      'configured',
      '执行器配置',
      strict ? 'error' : 'warning',
      workerDisabled
        ? 'APPLE_BALANCE_WORKER_DISABLED=true；Apple ID 余额核对只保留系统快照参考并转人工/待配置 Worker'
        : 'APPLE_BALANCE_WORKER_COMMAND 未配置；Apple ID 余额核对只保留系统快照参考并转人工/待配置 Worker'
    );
    return printResult(startedAt, null);
  }
  addCheck(
    'configured',
    '执行器配置',
    'normal',
    usingBuiltInDefault
      ? '未显式配置 APPLE_BALANCE_WORKER_COMMAND，已使用内置默认余额 Worker 起点'
      : 'APPLE_BALANCE_WORKER_COMMAND 已配置',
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

  try {
    const commandResult = await runCommand(buildContractPayload());
    if (commandResult.code !== 0) {
      addCheck('process_exit', '执行器进程', 'error', `执行器退出码 ${commandResult.code}`, {
        stderrLength: commandResult.stderrLength
      });
      return printResult(startedAt, null);
    }
    addCheck('process_exit', '执行器进程', 'normal', '执行器进程退出码 0', {
      stderrLength: commandResult.stderrLength
    });

    const workerResult = parseWorkerResult(commandResult.stdout);
    addCheck('stdout_contract', 'stdout 协议', 'normal', 'stdout JSON 协议有效', {
      workerStatus: workerResult.status,
      hasMessage: typeof workerResult.message === 'string',
      hasResultPayload: Boolean(workerResult.resultPayload),
      hasBalance:
        workerResult.status === 'success'
          ? Boolean(
              workerResult.resultPayload?.balance ?? workerResult.resultPayload?.realTimeBalance
            )
          : null
    });
    return printResult(startedAt, workerResult);
  } catch (error) {
    addCheck(
      'stdout_contract',
      'stdout 协议',
      'error',
      error instanceof Error ? error.message : '执行器合同检查失败'
    );
    return printResult(startedAt, null);
  }
}

function printResult(startedAt, workerResult) {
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
    workerStatus: workerResult?.status ?? null,
    checks
  };
  console.log(JSON.stringify(result, null, 2));
  if (!ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : 'Apple balance worker contract check failed'
  );
  process.exitCode = 1;
});
