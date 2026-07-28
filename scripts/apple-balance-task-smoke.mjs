#!/usr/bin/env node

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPlaceholderSmokeInput } from './smoke-input-guard.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const defaultSmokeInputName = 'apple-balance-task-smoke.json';
const sensitiveKeyPattern = /(authorization|cookie|token|secret|password|credential|api[_-]?key)/i;
const finalTaskStatuses = new Set([
  'success',
  'failed',
  'cancelled',
  'abnormal',
  'waiting_manual_verify',
  'need_review'
]);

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

function getArgValue(name) {
  const index = args.indexOf(name);
  if (index >= 0) return args[index + 1] || null;
  const prefix = `${name}=`;
  const match = args.find((item) => item.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getDefaultSmokeInputDir() {
  return normalizeString(process.env.FULL_AUTOMATION_SMOKE_INPUT_DIR) ?? '/secure';
}

function getSmokeInputFile() {
  return (
    normalizeString(getArgValue('--input')) ??
    normalizeString(process.env.APPLE_BALANCE_TASK_SMOKE_INPUT) ??
    resolve(getDefaultSmokeInputDir(), defaultSmokeInputName)
  );
}

function toRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function parseJson(text, source) {
  try {
    const parsed = JSON.parse(text);
    const record = toRecord(parsed);
    if (!record) throw new Error('input root must be a JSON object');
    return record;
  } catch (error) {
    throw new Error(
      `${source} must be a JSON object: ${error instanceof Error ? error.message : 'invalid JSON'}`,
      { cause: error }
    );
  }
}

function loadInput() {
  const inputFile = getSmokeInputFile();
  if (!existsSync(inputFile)) {
    throw new Error(
      `input file not found: ${inputFile}. Pass --input /secure/apple-balance-task-smoke.json, set APPLE_BALANCE_TASK_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
    );
  }
  return {
    inputFile,
    input: parseJson(readFileSync(inputFile, 'utf8'), inputFile)
  };
}

function getRequiredString(input, key, envKey) {
  const value = normalizeString(input[key]) || normalizeString(process.env[envKey]);
  if (!value) throw new Error(`${key} or ${envKey} is required`);
  return value;
}

function normalizeBaseUrl(value) {
  const baseUrl = value.replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(
      'adminApiBaseUrl must be a valid URL, for example https://admin.example.com/api'
    );
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('adminApiBaseUrl must use http or https');
  }
  return baseUrl;
}

function getPositiveInteger(value, fallback, minimum = 1) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= minimum ? Math.floor(parsed) : fallback;
}

function normalizeDecimalString(value) {
  const text = normalizeString(value);
  if (!text || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)) return null;
  const [integerPart, fractionPart = ''] = text.split('.');
  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, '') || '0';
  const normalizedFraction = fractionPart.replace(/0+$/, '');
  return normalizedFraction ? `${normalizedInteger}.${normalizedFraction}` : normalizedInteger;
}

function getSmokeConfig(input) {
  const adminApiBaseUrl = normalizeBaseUrl(
    getRequiredString(input, 'adminApiBaseUrl', 'APPLE_BALANCE_TASK_SMOKE_ADMIN_BASE_URL')
  );
  const adminBearerToken = getRequiredString(
    input,
    'adminBearerToken',
    'APPLE_BALANCE_TASK_SMOKE_ADMIN_BEARER_TOKEN'
  );
  const appleAccountId = getRequiredString(
    input,
    'appleAccountId',
    'APPLE_BALANCE_TASK_SMOKE_ACCOUNT_ID'
  );
  const expectedBalance = normalizeDecimalString(
    input.expectedBalance ?? process.env.APPLE_BALANCE_TASK_SMOKE_EXPECTED_BALANCE
  );
  const expectedCurrency =
    normalizeString(input.expectedCurrency) ??
    normalizeString(process.env.APPLE_BALANCE_TASK_SMOKE_EXPECTED_CURRENCY);
  const pollIntervalMs = getPositiveInteger(input.pollIntervalMs, 5000, 500);
  const timeoutMs = getPositiveInteger(input.timeoutMs, 10 * 60 * 1000, 10000);
  const priority = normalizeString(input.priority) ?? 'high';
  const note =
    normalizeString(input.note) ??
    `Apple balance task smoke ${new Date().toISOString()} - disposable test account only`;

  return {
    adminApiBaseUrl,
    adminBearerToken,
    appleAccountId,
    expectedBalance,
    expectedCurrency,
    pollIntervalMs,
    timeoutMs,
    priority,
    note
  };
}

function redactString(value) {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, 'sk-[REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]');
}

function redactValue(value, key = '', depth = 0) {
  if (sensitiveKeyPattern.test(key)) return '[REDACTED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object') return value;
  if (depth > 6) return '[REDACTED_DEPTH]';
  if (Array.isArray(value)) return value.map((item) => redactValue(item, key, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([entryKey, entryValue]) => [
      entryKey,
      redactValue(entryValue, entryKey, depth + 1)
    ])
  );
}

function unwrapApiResponse(value) {
  const record = toRecord(value);
  if (!record) return value;
  if (
    'data' in record &&
    toRecord(record.data) &&
    !('taskType' in record) &&
    !('batch' in record) &&
    !('items' in record)
  ) {
    return record.data;
  }
  return record;
}

async function readResponseJson(response) {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text.slice(0, 1000) };
  }
}

async function callAdminApi(config, path, { method = 'GET', body } = {}) {
  const response = await fetch(`${config.adminApiBaseUrl}${path}`, {
    method,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${config.adminBearerToken}`
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const raw = await readResponseJson(response);
  const data = unwrapApiResponse(raw);
  if (!response.ok) {
    const record = toRecord(data);
    const message =
      normalizeString(record?.message) ?? `admin API returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return data;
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

function getTaskResultPayload(task) {
  return toRecord(task?.resultPayload) ?? {};
}

function getApplePageEvidence(task) {
  const payload = getTaskResultPayload(task);
  return toRecord(payload.applePageEvidence);
}

function getBalanceValue(task) {
  const payload = getTaskResultPayload(task);
  return (
    normalizeDecimalString(payload.balance) ??
    normalizeDecimalString(payload.realTimeBalance) ??
    normalizeDecimalString(payload.balanceSnapshot)
  );
}

function validateTaskResult(task, config) {
  const payload = getTaskResultPayload(task);
  const evidence = getApplePageEvidence(task);
  const balance = getBalanceValue(task);
  const currency = normalizeString(payload.currency);
  const failures = [];

  if (task?.taskType !== 'check_balance') failures.push('taskType must be check_balance');
  if (task?.appleAccountId !== config.appleAccountId) {
    failures.push('task appleAccountId must match requested appleAccountId');
  }
  if (task?.status !== 'success') {
    failures.push('task status must be success after Apple Balance Worker writeback');
  }
  if (payload.source !== 'apple_balance_worker') {
    failures.push('resultPayload.source must be apple_balance_worker');
  }
  if (payload.workerStatus !== 'success') {
    failures.push('resultPayload.workerStatus must be success');
  }
  if (!normalizeString(payload.workerConfigFingerprint)) {
    failures.push('resultPayload.workerConfigFingerprint must be present');
  }
  if (!balance) {
    failures.push('resultPayload.balance or realTimeBalance must be a non-negative Decimal string');
  }
  if (config.expectedBalance && balance !== config.expectedBalance) {
    failures.push(`balance must match expectedBalance ${config.expectedBalance}`);
  }
  if (config.expectedCurrency && currency !== config.expectedCurrency) {
    failures.push(`currency must match expectedCurrency ${config.expectedCurrency}`);
  }
  if (!evidence || !isAppleOfficialEvidenceUrl(evidence.pageUrl)) {
    failures.push('resultPayload.applePageEvidence.pageUrl must be an Apple official page URL');
  }
  if (!normalizeString(evidence?.checkedAt) || Number.isNaN(Date.parse(evidence.checkedAt))) {
    failures.push('resultPayload.applePageEvidence.checkedAt must be a valid timestamp');
  }
  if (!normalizeString(evidence?.pageSummary) && !normalizeString(evidence?.pageTitle)) {
    failures.push('resultPayload.applePageEvidence pageSummary or pageTitle is required');
  }

  return {
    ok: failures.length === 0,
    failures,
    summary: {
      taskId: task?.id ?? null,
      taskType: task?.taskType ?? null,
      appleAccountId: task?.appleAccountId ?? null,
      status: task?.status ?? null,
      manualRequired: task?.manualRequired === true,
      errorCode: task?.errorCode ?? null,
      errorMessage: task?.errorMessage ?? null,
      checkedBalance: balance ?? null,
      currency: currency ?? null,
      source: payload.source ?? null,
      workerStatus: payload.workerStatus ?? null,
      workerConfigFingerprint: payload.workerConfigFingerprint ?? null,
      systemBalanceSnapshot: payload.systemBalanceSnapshot ?? null,
      applePageEvidence: evidence ?? null,
      finishedAt: task?.finishedAt ?? null
    }
  };
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function createBalanceTask(config) {
  const result = await callAdminApi(config, '/apple/automation-tasks/batches/balance-check', {
    method: 'POST',
    body: {
      appleAccountIds: [config.appleAccountId],
      priority: config.priority,
      note: config.note
    }
  });
  const items = Array.isArray(result?.items) ? result.items : [];
  if (items.length !== 1 || !normalizeString(items[0]?.taskId)) {
    throw new Error('batches/balance-check response must contain exactly one created task result');
  }
  return items[0];
}

async function pollTask(config, taskId) {
  const startedAt = Date.now();
  let lastTask = null;
  while (Date.now() - startedAt <= config.timeoutMs) {
    const task = await callAdminApi(
      config,
      `/apple/automation-tasks/${encodeURIComponent(taskId)}`
    );
    lastTask = task;
    const payload = getTaskResultPayload(task);
    const balance = getBalanceValue(task);
    console.log(
      `Task ${taskId}: status=${task?.status ?? 'unknown'} balance=${
        balance ?? '-'
      } workerStatus=${payload.workerStatus ?? '-'} source=${payload.source ?? '-'}`
    );
    if (finalTaskStatuses.has(task?.status)) return task;
    await sleep(config.pollIntervalMs);
  }
  return lastTask;
}

function printHeader(config, inputFile) {
  console.log('Apple balance task smoke');
  console.log('========================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: backend queue smoke. This creates one real check_balance task through the admin API, waits for the Apple Balance Worker to write the result, and validates database-backed Apple official balance evidence.'
  );
  console.log(
    'It does not create Apple accounts, enter Apple credentials itself, bypass verification, call platform APIs, send notifications directly, commit, push, or deploy.'
  );
  console.log('Secret values are never printed.');
  console.log(`Input: ${inputFile}`);
  console.log(`Admin API base: ${config.adminApiBaseUrl}`);
  console.log(`Apple account ID: ${config.appleAccountId}`);
  console.log(`Expected balance: ${config.expectedBalance ?? '(any non-negative Decimal)'}`);
  console.log(`Expected currency: ${config.expectedCurrency ?? '(not checked)'}`);
  console.log(`Timeout: ${config.timeoutMs}ms; poll interval: ${config.pollIntervalMs}ms`);
  console.log(
    'Evidence required: source=apple_balance_worker, workerStatus=success, workerConfigFingerprint, non-negative balance, and Apple official applePageEvidence.'
  );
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
}

async function main() {
  loadReleaseEnv();
  const { inputFile, input } = loadInput();
  assertNoPlaceholderSmokeInput(input, 'Apple balance task smoke');
  const config = getSmokeConfig(input);
  printHeader(config, inputFile);

  const createdTaskResult = await createBalanceTask(config);
  const taskId = createdTaskResult.taskId;
  console.log(
    `Created check_balance task ${taskId}; initial status=${createdTaskResult.status}; manualRequired=${
      createdTaskResult.manualRequired === true
    }; resultSource=${createdTaskResult.resultSource ?? '-'}`
  );

  if (
    createdTaskResult.manualRequired ||
    createdTaskResult.status === 'waiting_manual_verify' ||
    createdTaskResult.resultSource === 'system_snapshot'
  ) {
    const task = await callAdminApi(
      config,
      `/apple/automation-tasks/${encodeURIComponent(taskId)}`
    );
    const result = validateTaskResult(task, config);
    console.error('Smoke result: failed');
    console.error(
      '- created task immediately requires manual verification or only produced a system balance snapshot; Apple Balance Worker did not prove real-time official balance'
    );
    console.error(JSON.stringify(redactValue(result.summary), null, 2));
    process.exitCode = 1;
    return;
  }

  const finalTask = await pollTask(config, taskId);
  const result = validateTaskResult(finalTask, config);

  if (result.ok) {
    console.log();
    console.log('Smoke result: passed');
    console.log(JSON.stringify(redactValue(result.summary), null, 2));
    console.log();
    console.log(
      'Next: rerun npm run automation:evidence-status:strict from a host that can read the production database.'
    );
    return;
  }

  console.error();
  console.error('Smoke result: failed');
  for (const failure of result.failures) {
    console.error(`- ${failure}`);
  }
  console.error(JSON.stringify(redactValue(result.summary), null, 2));
  console.error();
  console.error(
    'This failure means the Apple balance queue + Worker + database evidence path is not proven yet.'
  );
  console.error(
    'Fix the Apple Balance Worker, real Apple balance page evidence, expected balance/currency, or production queue consumer, then rerun with a disposable existing Apple account record.'
  );
  process.exitCode = 1;
}

main().catch((error) => {
  console.error('Apple balance task smoke failed before completion.');
  console.error(error instanceof Error ? redactString(error.message) : 'Unknown error');
  process.exitCode = 1;
});
