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
const defaultSmokeInputName = 'apple-status-task-smoke.json';
const sensitiveKeyPattern = /(authorization|cookie|token|secret|password|credential|api[_-]?key)/i;
const finalTaskStatuses = new Set([
  'completed',
  'failed',
  'cancelled',
  'abnormal',
  'waiting_manual_verify',
  'need_review'
]);
const allowedExpectedStatuses = new Set([
  'normal',
  'need_verify',
  'locked',
  'password_error',
  'risk',
  'unknown'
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
    normalizeString(process.env.APPLE_STATUS_TASK_SMOKE_INPUT) ??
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
      `input file not found: ${inputFile}. Pass --input /secure/apple-status-task-smoke.json, set APPLE_STATUS_TASK_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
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

function getExpectedResultStatus(input) {
  const expected = normalizeString(input.expectedResultStatus) ?? 'normal';
  if (!allowedExpectedStatuses.has(expected)) {
    throw new Error(
      'expectedResultStatus must be one of normal, need_verify, locked, password_error, risk, unknown'
    );
  }
  return expected;
}

function getSmokeConfig(input) {
  const adminApiBaseUrl = normalizeBaseUrl(
    getRequiredString(input, 'adminApiBaseUrl', 'APPLE_STATUS_TASK_SMOKE_ADMIN_BASE_URL')
  );
  const adminBearerToken = getRequiredString(
    input,
    'adminBearerToken',
    'APPLE_STATUS_TASK_SMOKE_ADMIN_BEARER_TOKEN'
  );
  const appleAccountId = getRequiredString(
    input,
    'appleAccountId',
    'APPLE_STATUS_TASK_SMOKE_ACCOUNT_ID'
  );
  const expectedResultStatus = getExpectedResultStatus(input);
  const pollIntervalMs = getPositiveInteger(input.pollIntervalMs, 5000, 500);
  const timeoutMs = getPositiveInteger(input.timeoutMs, 10 * 60 * 1000, 10000);
  const priority = normalizeString(input.priority) ?? 'high';
  const gatewayRegion = normalizeString(input.gatewayRegion);
  const note =
    normalizeString(input.note) ??
    `Apple status task smoke ${new Date().toISOString()} - disposable test account only`;

  return {
    adminApiBaseUrl,
    adminBearerToken,
    appleAccountId,
    expectedResultStatus,
    pollIntervalMs,
    timeoutMs,
    priority,
    gatewayRegion,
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

function isAppleOfficialEvidenceUrl(value, { rejectCredentialPage = false } = {}) {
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

function getTaskResultPayload(task) {
  return toRecord(task?.resultPayload) ?? {};
}

function getApplePageEvidence(task) {
  const payload = getTaskResultPayload(task);
  return toRecord(payload.applePageEvidence);
}

function validateTaskResult(task, config) {
  const payload = getTaskResultPayload(task);
  const evidence = getApplePageEvidence(task);
  const failures = [];

  if (task?.taskType !== 'check_status') failures.push('taskType must be check_status');
  if (task?.appleAccountId !== config.appleAccountId) {
    failures.push('task appleAccountId must match requested appleAccountId');
  }
  if (task?.status !== 'completed' && task?.status !== 'need_review') {
    failures.push('task status must be completed or need_review after Worker writeback');
  }
  if (payload.source !== 'apple_web_worker') {
    failures.push('resultPayload.source must be apple_web_worker');
  }
  if (payload.workerStatus !== 'success') {
    failures.push('resultPayload.workerStatus must be success');
  }
  if (payload.resultStatus !== config.expectedResultStatus) {
    failures.push(
      `resultPayload.resultStatus must match expectedResultStatus ${config.expectedResultStatus}`
    );
  }
  if (!normalizeString(payload.workerConfigFingerprint)) {
    failures.push('resultPayload.workerConfigFingerprint must be present');
  }
  if (
    !evidence ||
    !isAppleOfficialEvidenceUrl(evidence.pageUrl, {
      rejectCredentialPage: config.expectedResultStatus === 'normal'
    })
  ) {
    failures.push('resultPayload.applePageEvidence.pageUrl must be an Apple official page URL');
  }
  if (!normalizeString(evidence?.checkedAt) || Number.isNaN(Date.parse(evidence.checkedAt))) {
    failures.push('resultPayload.applePageEvidence.checkedAt must be a valid timestamp');
  }
  if (!normalizeString(evidence?.pageSummary) && !normalizeString(evidence?.pageTitle)) {
    failures.push('resultPayload.applePageEvidence pageSummary or pageTitle is required');
  }
  if (config.expectedResultStatus === 'normal' && task?.status !== 'completed') {
    failures.push('expected normal status must finish as completed');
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
      resultStatus: payload.resultStatus ?? null,
      source: payload.source ?? null,
      workerStatus: payload.workerStatus ?? null,
      workerConfigFingerprint: payload.workerConfigFingerprint ?? null,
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

async function createStatusTask(config) {
  const result = await callAdminApi(config, '/apple/automation-tasks/batch-status-check', {
    method: 'POST',
    body: {
      appleAccountIds: [config.appleAccountId],
      priority: config.priority,
      ...(config.gatewayRegion ? { gatewayRegion: config.gatewayRegion } : {}),
      note: config.note
    }
  });
  const items = Array.isArray(result?.items) ? result.items : [];
  if (items.length !== 1 || !normalizeString(items[0]?.id)) {
    throw new Error('batch-status-check response must contain exactly one created task');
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
    console.log(
      `Task ${taskId}: status=${task?.status ?? 'unknown'} resultStatus=${
        payload.resultStatus ?? '-'
      } workerStatus=${payload.workerStatus ?? '-'}`
    );
    if (finalTaskStatuses.has(task?.status)) return task;
    await sleep(config.pollIntervalMs);
  }
  return lastTask;
}

function printHeader(config, inputFile) {
  console.log('Apple status task smoke');
  console.log('=======================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: backend queue smoke. This creates one real check_status task through the admin API, waits for the Apple Web Worker to write the result, and validates database-backed Apple official page evidence.'
  );
  console.log(
    'It does not create Apple accounts, enter Apple credentials itself, bypass verification, call platform APIs, send notifications directly, commit, push, or deploy.'
  );
  console.log('Secret values are never printed.');
  console.log(`Input: ${inputFile}`);
  console.log(`Admin API base: ${config.adminApiBaseUrl}`);
  console.log(`Apple account ID: ${config.appleAccountId}`);
  console.log(`Expected result status: ${config.expectedResultStatus}`);
  console.log(`Gateway region: ${config.gatewayRegion ?? '(account region default)'}`);
  console.log(`Timeout: ${config.timeoutMs}ms; poll interval: ${config.pollIntervalMs}ms`);
  console.log(
    'Evidence required: source=apple_web_worker, workerStatus=success, workerConfigFingerprint, resultStatus match, and Apple official applePageEvidence.'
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
  assertNoPlaceholderSmokeInput(input, 'Apple status task smoke');
  const config = getSmokeConfig(input);
  printHeader(config, inputFile);

  const createdTask = await createStatusTask(config);
  console.log(
    `Created check_status task ${createdTask.id}; initial status=${createdTask.status}; manualRequired=${
      createdTask.manualRequired === true
    }`
  );
  if (createdTask.manualRequired || createdTask.status === 'waiting_manual_verify') {
    const result = validateTaskResult(createdTask, config);
    console.error('Smoke result: failed');
    console.error('- created task immediately requires manual verification; Worker did not run');
    console.error(JSON.stringify(redactValue(result.summary), null, 2));
    process.exitCode = 1;
    return;
  }

  const finalTask = await pollTask(config, createdTask.id);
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
    'This failure means the Apple status queue + Worker + database evidence path is not proven yet.'
  );
  console.error(
    'Fix the Apple Web Worker, exit nodes, test account status, verification handoff, or expectedResultStatus, then rerun with a disposable existing Apple account record.'
  );
  process.exitCode = 1;
}

main().catch((error) => {
  console.error('Apple status task smoke failed before completion.');
  console.error(error instanceof Error ? redactString(error.message) : 'Unknown error');
  process.exitCode = 1;
});
