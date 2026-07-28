#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPlaceholderSmokeInput } from './smoke-input-guard.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const allowManualRequired = args.includes('--allow-manual-required');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const defaultSmokeInputName = 'apple-worker-smoke.json';
const defaultActionWorkerCommand = 'node';
const defaultActionWorkerArgs = ['scripts/apple-action-worker.mjs'];
const defaultBalanceWorkerCommand = 'node';
const defaultBalanceWorkerArgs = ['scripts/apple-account-balance-worker.mjs'];
const disabledValues = new Set(['1', 'true', 'yes', 'on']);
const successEvidenceErrorCodes = {
  balance: 'balance_success_evidence_invalid',
  check_renewal: 'check_renewal_success_evidence_invalid'
};
const applePageEvidenceRequiredMessages = {
  balance: 'balance success result requires resultPayload.applePageEvidence',
  check_renewal: 'check_renewal success result requires resultPayload.applePageEvidence'
};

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

function readStdin() {
  return new Promise((resolve, reject) => {
    let input = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      input += chunk;
    });
    process.stdin.on('error', reject);
    process.stdin.on('end', () => resolve(input));
  });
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
    normalizeString(process.env.APPLE_WORKERS_REAL_SMOKE_INPUT) ??
    resolve(getDefaultSmokeInputDir(), defaultSmokeInputName)
  );
}

function toRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function isWorkerDisabled(key) {
  return disabledValues.has((process.env[key] ?? '').trim().toLowerCase());
}

function parseWorkerArgs(envKey, fallback = [], { useFallbackForEmptyArray = false } = {}) {
  const value = normalizeString(process.env[envKey]);
  if (!value) return [...fallback];
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
    throw new Error(`${envKey} must be a JSON string array`);
  }
  if (useFallbackForEmptyArray && parsed.length === 0) return [...fallback];
  return parsed;
}

function getEffectiveWorkerConfig({
  kind,
  disabledKey,
  commandKey,
  argsKey,
  defaultCommand,
  defaultArgs
}) {
  const disabled = isWorkerDisabled(disabledKey);
  const configuredCommand = normalizeString(process.env[commandKey]);
  const usingBuiltInDefault = !disabled && !configuredCommand;
  const command = disabled ? null : (configuredCommand ?? defaultCommand);
  const workerArgs = disabled
    ? []
    : usingBuiltInDefault
      ? parseWorkerArgs(argsKey, defaultArgs, { useFallbackForEmptyArray: true })
      : parseWorkerArgs(argsKey, []);

  return {
    kind,
    disabled,
    command,
    args: workerArgs,
    argsCount: workerArgs.length,
    usingBuiltInDefault
  };
}

function getEffectiveWorkerConfigs() {
  return {
    balance: getEffectiveWorkerConfig({
      kind: 'balance',
      disabledKey: 'APPLE_BALANCE_WORKER_DISABLED',
      commandKey: 'APPLE_BALANCE_WORKER_COMMAND',
      argsKey: 'APPLE_BALANCE_WORKER_ARGS',
      defaultCommand: defaultBalanceWorkerCommand,
      defaultArgs: defaultBalanceWorkerArgs
    }),
    action: getEffectiveWorkerConfig({
      kind: 'action',
      disabledKey: 'APPLE_ACTION_WORKER_DISABLED',
      commandKey: 'APPLE_ACTION_WORKER_COMMAND',
      argsKey: 'APPLE_ACTION_WORKER_ARGS',
      defaultCommand: defaultActionWorkerCommand,
      defaultArgs: defaultActionWorkerArgs
    })
  };
}

function parseJson(text, source) {
  try {
    return toRecord(JSON.parse(text));
  } catch (error) {
    throw new Error(
      `${source} must be a JSON object: ${error instanceof Error ? error.message : 'invalid JSON'}`,
      { cause: error }
    );
  }
}

async function loadInput() {
  const explicitInputFile =
    normalizeString(getArgValue('--input')) ??
    normalizeString(process.env.APPLE_WORKERS_REAL_SMOKE_INPUT);
  const inputFile = explicitInputFile ?? getSmokeInputFile();
  if (existsSync(inputFile)) {
    return parseJson(readFileSync(inputFile, 'utf8'), inputFile);
  }
  if (explicitInputFile || normalizeString(process.env.FULL_AUTOMATION_SMOKE_INPUT_DIR)) {
    throw new Error(
      `input file not found: ${inputFile}. Pass --input /secure/apple-worker-smoke.json, set APPLE_WORKERS_REAL_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
    );
  }

  const stdin = await readStdin();
  if (!stdin.trim()) {
    throw new Error(
      `Missing smoke input. Pass --input /secure/apple-worker-smoke.json, set APPLE_WORKERS_REAL_SMOKE_INPUT, set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}, or pipe a JSON object on stdin.`
    );
  }
  return parseJson(stdin, 'stdin');
}

function getAppleAccount(input) {
  const account = toRecord(input.appleAccount);
  const appleId = normalizeString(account.appleId);
  const password = normalizeString(account.password);
  if (!appleId || !password) {
    throw new Error('appleAccount.appleId and appleAccount.password are required for real smoke');
  }
  return {
    id: normalizeString(account.id) || `smoke-${Date.now()}`,
    appleId,
    password,
    region: normalizeString(account.region) || 'US',
    currentBalance: normalizeString(account.currentBalance) || '0',
    currency: normalizeString(account.currency) || 'USD',
    status: normalizeString(account.status) || 'unknown'
  };
}

function getChecks(input) {
  const rawChecks = Array.isArray(input.checks) ? input.checks : ['balance', 'check_renewal'];
  const checks = rawChecks.filter((item) => item === 'balance' || item === 'check_renewal');
  if (!checks.length) throw new Error('checks must include balance and/or check_renewal');
  return checks;
}

function getInputPayload(input, check) {
  return {
    ...toRecord(input.inputPayload),
    ...toRecord(input[check])
  };
}

function redactValue(value, sensitiveValues) {
  if (typeof value === 'string') return redactText(value, sensitiveValues);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, sensitiveValues));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, redactValue(item, sensitiveValues)])
    );
  }
  return value;
}

function redactText(text, sensitiveValues) {
  let value = text;
  for (const sensitive of sensitiveValues) {
    if (!sensitive) continue;
    value = value.split(sensitive).join('[REDACTED]');
  }
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
}

function getSensitiveValues(account, input) {
  const payload = toRecord(input.inputPayload);
  return [
    account.appleId,
    account.password,
    normalizeString(payload.verificationCode),
    normalizeString(payload.manualCode),
    normalizeString(payload.challengeCode),
    normalizeString(payload.securityCode),
    normalizeString(payload.oneTimeCode)
  ].filter(Boolean);
}

function runWorker(worker, payload, env) {
  if (worker.disabled || !worker.command) {
    return {
      status: 'failed',
      message: `${worker.kind} worker is disabled`,
      errorCode: 'worker_disabled'
    };
  }

  const result = spawnSync(worker.command, worker.args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    input: JSON.stringify(payload),
    env: { ...process.env, ...env }
  });

  if (result.error) {
    return {
      status: 'failed',
      message: result.error.message,
      errorCode: 'worker_spawn_failed'
    };
  }
  if (result.status !== 0) {
    return {
      status: 'failed',
      message: `${worker.kind} worker exited with code ${result.status}; stderr length ${result.stderr.length}`,
      errorCode: 'worker_exit_failed'
    };
  }

  try {
    return toRecord(JSON.parse(result.stdout));
  } catch (error) {
    return {
      status: 'failed',
      message: `${worker.kind} worker returned invalid JSON: ${
        error instanceof Error ? error.message : 'invalid JSON'
      }`,
      errorCode: 'worker_invalid_json'
    };
  }
}

function buildPayload({ taskType, account, inputPayload }) {
  return {
    smokeTest: true,
    taskId: `smoke-${taskType}-${Date.now()}`,
    taskType,
    appleAccount: account,
    inputPayload,
    requestedAt: new Date().toISOString()
  };
}

function isNonNegativeDecimal(value) {
  return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value);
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

function getResultPayload(result, checkName) {
  if (!result.resultPayload || typeof result.resultPayload !== 'object') {
    throw new Error(`${checkName} success result requires resultPayload`);
  }
  if (Array.isArray(result.resultPayload)) {
    throw new Error(`${checkName} success resultPayload must be an object`);
  }
  return result.resultPayload;
}

function validateApplePageEvidence(evidence, checkName) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    throw new Error(
      applePageEvidenceRequiredMessages[checkName] ??
        `${checkName} success result requires resultPayload.applePageEvidence`
    );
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

  return evidence;
}

function validateBalanceSuccess(result) {
  const resultPayload = getResultPayload(result, 'balance');
  const balance = normalizeString(resultPayload.balance ?? resultPayload.realTimeBalance);
  if (!isNonNegativeDecimal(balance)) {
    throw new Error(
      'success result requires resultPayload.balance or resultPayload.realTimeBalance as a non-negative decimal'
    );
  }
  validateApplePageEvidence(resultPayload.applePageEvidence, 'balance');
}

function validateCheckRenewalSuccess(result) {
  const resultPayload = getResultPayload(result, 'check_renewal');
  const evidence = validateApplePageEvidence(resultPayload.applePageEvidence, 'check_renewal');
  const actionType = normalizeString(evidence.actionType ?? evidence.taskType ?? evidence.action);
  if (actionType !== 'check_renewal') {
    throw new Error('applePageEvidence.actionType must match check_renewal');
  }
}

function validateSmokeResult(name, result) {
  if (result.status !== 'success') return result;

  try {
    if (name === 'balance') validateBalanceSuccess(result);
    if (name === 'check_renewal') validateCheckRenewalSuccess(result);
    return result;
  } catch (error) {
    return {
      ...result,
      status: 'failed',
      originalStatus: 'success',
      errorCode: successEvidenceErrorCodes[name] ?? `${name}_success_evidence_invalid`,
      message: error instanceof Error ? error.message : 'success result evidence is invalid'
    };
  }
}

function resultIsPassing(result) {
  if (result.status === 'success') return true;
  return allowManualRequired && result.status === 'manual_required';
}

function printHeader(input, checks, workerConfigs) {
  console.log('Apple workers real smoke');
  console.log('========================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: real worker smoke for explicitly supplied test Apple account. No database rows, platform APIs, notifications, commits, or pushes are changed.'
  );
  console.log(
    'The worker may create local Playwright session files under the configured .runtime session directory.'
  );
  console.log(
    `Selected checks: ${checks.join(', ')}${allowManualRequired ? ' (manual_required allowed)' : ''}`
  );
  console.log(
    'Env precedence: inherited process env > .env.production > .env. Secret values are never printed.'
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
  console.log('Effective workers:');
  for (const [name, worker] of Object.entries(workerConfigs)) {
    console.log(
      `- ${name}: ${worker.disabled ? 'disabled' : worker.usingBuiltInDefault ? 'built-in default' : 'custom command'}; argsCount=${worker.argsCount}`
    );
  }
  if (input.contractCheck === true) {
    console.log(
      'Input contractCheck=true is ignored for real smoke; this command is for real test accounts.'
    );
  }
}

function printResult(name, result, sensitiveValues) {
  console.log();
  console.log(`== ${name} ==`);
  console.log(JSON.stringify(redactValue(result, sensitiveValues), null, 2));
}

async function main() {
  loadReleaseEnv();
  const input = await loadInput();
  assertNoPlaceholderSmokeInput(input, 'Apple workers real smoke');
  const account = getAppleAccount(input);
  const checks = getChecks(input);
  const workerConfigs = getEffectiveWorkerConfigs();
  const sensitiveValues = getSensitiveValues(account, input);
  printHeader(input, checks, workerConfigs);

  const results = [];
  if (checks.includes('balance')) {
    const payload = buildPayload({
      taskType: 'check_balance',
      account,
      inputPayload: getInputPayload(input, 'balance')
    });
    const result = validateSmokeResult('balance', runWorker(workerConfigs.balance, payload, {}));
    results.push({ name: 'balance', result });
    printResult('balance', result, sensitiveValues);
  }

  if (checks.includes('check_renewal')) {
    const payload = buildPayload({
      taskType: 'check_renewal',
      account,
      inputPayload: getInputPayload(input, 'check_renewal')
    });
    const result = validateSmokeResult(
      'check_renewal',
      runWorker(workerConfigs.action, payload, {})
    );
    results.push({ name: 'check_renewal', result });
    printResult('check_renewal', result, sensitiveValues);
  }

  const failed = results.filter((item) => !resultIsPassing(item.result));
  console.log();
  console.log('Summary');
  console.log('-------');
  if (!failed.length) {
    console.log('Real smoke passed for selected checks.');
    console.log(
      'Next step: run the same checks in production-equivalent environment, then let automation:evidence-status:strict verify database evidence written by normal task execution.'
    );
    return;
  }

  console.log('Real smoke did not pass for every selected check.');
  for (const item of failed) {
    console.log(`- ${item.name}: ${item.result.status || 'failed'}`);
  }
  process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Apple worker real smoke failed');
  process.exitCode = 1;
});
