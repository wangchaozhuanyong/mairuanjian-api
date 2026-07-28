#!/usr/bin/env node

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPlaceholderSmokeInput } from './smoke-input-guard.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];
const defaultPlatformRequiredOperations = ['order_sync', 'delivery_push', 'refund_query'];
const appleActionTaskTypes = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const destructiveAppleActionTaskTypes = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security'
];
const appleActionRecipeEnvKeys = {
  topup: 'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
  cancel_subscription: 'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
  change_phone: 'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
  change_security: 'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON'
};
const appleActionConfirmationFields = {
  topup: 'confirmTopupAutomation',
  cancel_subscription: 'confirmCancelSubscriptionAutomation',
  change_phone: 'confirmChangePhoneAutomation',
  change_security: 'confirmChangeSecurityAutomation'
};
const expectedInputSpecs = [
  {
    key: 'apple_status_real',
    label: 'Apple 官网状态真实登录 smoke',
    pathArg: '--apple-status-real-input',
    envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
    defaultName: 'apple-status-smoke.json',
    defaultPath: '/secure/apple-status-smoke.json',
    validate: validateAppleStatusRealSmoke
  },
  {
    key: 'apple_status_task',
    label: 'Apple 官网状态队列 smoke',
    pathArg: '--apple-status-task-input',
    envKey: 'APPLE_STATUS_TASK_SMOKE_INPUT',
    defaultName: 'apple-status-task-smoke.json',
    defaultPath: '/secure/apple-status-task-smoke.json',
    validate: validateAppleStatusTaskSmoke
  },
  {
    key: 'apple_balance_task',
    label: 'Apple 余额队列 smoke',
    pathArg: '--apple-balance-task-input',
    envKey: 'APPLE_BALANCE_TASK_SMOKE_INPUT',
    defaultName: 'apple-balance-task-smoke.json',
    defaultPath: '/secure/apple-balance-task-smoke.json',
    validate: validateAppleBalanceTaskSmoke
  },
  {
    key: 'apple_action_task',
    label: 'Apple 动作队列 5/5 smoke',
    pathArg: '--apple-action-task-input',
    envKey: 'APPLE_ACTION_TASK_SMOKE_INPUT',
    defaultName: 'apple-action-task-smoke.json',
    defaultPath: '/secure/apple-action-task-smoke.json',
    validate: validateAppleActionTaskSmoke
  },
  {
    key: 'apple_workers_real',
    label: 'Apple Worker 真实页面 smoke',
    pathArg: '--apple-workers-real-input',
    envKey: 'APPLE_WORKERS_REAL_SMOKE_INPUT',
    defaultName: 'apple-worker-smoke.json',
    defaultPath: '/secure/apple-worker-smoke.json',
    validate: validateAppleWorkersRealSmoke
  },
  {
    key: 'platform_oauth_refresh',
    label: '平台 OAuth refresh smoke',
    pathArg: '--platform-oauth-refresh-input',
    envKey: 'PLATFORM_OAUTH_REFRESH_SMOKE_INPUT',
    defaultName: 'platform-oauth-refresh-smoke.json',
    defaultPath: '/secure/platform-oauth-refresh-smoke.json',
    validate: validatePlatformOauthRefreshSmoke
  },
  {
    key: 'platform_business_api',
    label: '平台业务 API 全覆盖 smoke',
    pathArg: '--platform-business-api-input',
    envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
    defaultName: 'platform-business-api-smoke.json',
    defaultPath: '/secure/platform-business-api-smoke.json',
    validate: validatePlatformBusinessApiSmoke
  }
];

loadReleaseEnv();

const results = expectedInputSpecs.map(checkSmokeInputSpec);
const ok = results.every((result) => result.status !== 'error');

if (jsonMode) {
  console.log(
    JSON.stringify(
      {
        ok,
        checkedAt: new Date().toISOString(),
        defaultTargetDir: getDefaultSmokeInputDir(),
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: envLoadReports,
        results,
        nextActions: buildNextActions(results)
      },
      null,
      2
    )
  );
} else {
  printHumanReport(results);
}

if (!ok) process.exitCode = 1;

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

function getInputPath(spec) {
  return (
    getArgValue(spec.pathArg) ||
    normalizeString(process.env[spec.envKey]) ||
    join(getDefaultSmokeInputDir(), spec.defaultName) ||
    spec.defaultPath
  );
}

function getDefaultSmokeInputDir() {
  return (
    getArgValue('--dir') ||
    getArgValue('--target-dir') ||
    normalizeString(process.env.FULL_AUTOMATION_SMOKE_INPUT_DIR) ||
    '/secure'
  );
}

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeStringList(value) {
  if (value === undefined || value === null || value === false) return [];
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => normalizeString(item))
      .filter(Boolean);
  }
  if (!Array.isArray(value)) return [];
  return value.map((item) => normalizeString(item)).filter(Boolean);
}

function normalizeBoolean(value) {
  if (value === true) return true;
  if (value === false) return false;
  const text = normalizeString(value);
  if (!text) return false;
  return ['1', 'true', 'yes', 'on'].includes(text.toLowerCase());
}

function toRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function parseJsonFile(path) {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    const record = toRecord(parsed);
    if (!record) throw new Error('input root must be a JSON object');
    return record;
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'invalid JSON', { cause: error });
  }
}

function checkSmokeInputSpec(spec) {
  const path = getInputPath(spec);
  const issues = [];
  const warnings = [];
  const details = {};

  if (!existsSync(path)) {
    return {
      key: spec.key,
      label: spec.label,
      path,
      status: 'error',
      issues: [
        `input file not found; copy the matching scripts/fixtures/*.example.json to ${path} and fill real production-equivalent values`
      ],
      warnings,
      details
    };
  }

  let input;
  try {
    input = parseJsonFile(path);
    assertNoPlaceholderSmokeInput(input, spec.label);
    spec.validate(input, { issues, warnings, details });
  } catch (error) {
    issues.push(error instanceof Error ? error.message : String(error));
  }

  return {
    key: spec.key,
    label: spec.label,
    path,
    status: issues.length ? 'error' : warnings.length ? 'warning' : 'normal',
    issues,
    warnings,
    details
  };
}

function validateAppleStatusRealSmoke(input, context) {
  const account = toRecord(input.appleAccount);
  requireFields(input, ['expectedResultStatus', 'expectedCountry'], context.issues);
  requireFields(account, ['appleId', 'password', 'region'], context.issues, 'appleAccount');
  assertExpectedStatusIsNormal(input.expectedResultStatus, context.issues, 'expectedResultStatus');
  assertRegionAllowed(input.expectedCountry, context.issues, 'expectedCountry');
  context.details.expectedResultStatus = normalizeString(input.expectedResultStatus) ?? null;
  context.details.expectedCountry = normalizeString(input.expectedCountry) ?? null;
}

function validateAppleStatusTaskSmoke(input, context) {
  requireAdminTaskFields(input, context.issues);
  requireFields(input, ['appleAccountId', 'expectedResultStatus', 'gatewayRegion'], context.issues);
  assertExpectedStatusIsNormal(input.expectedResultStatus, context.issues, 'expectedResultStatus');
  assertRegionAllowed(input.gatewayRegion, context.issues, 'gatewayRegion');
  context.details.expectedResultStatus = normalizeString(input.expectedResultStatus) ?? null;
  context.details.gatewayRegion = normalizeString(input.gatewayRegion) ?? null;
}

function validateAppleBalanceTaskSmoke(input, context) {
  requireAdminTaskFields(input, context.issues);
  requireFields(input, ['appleAccountId', 'expectedCurrency'], context.issues);
  context.details.expectedCurrency = normalizeString(input.expectedCurrency) ?? null;
}

function validateAppleActionTaskSmoke(input, context) {
  requireAdminTaskFields(input, context.issues);
  requireFields(input, ['appleAccountId'], context.issues);

  const taskTypes = normalizeStringList(input.taskTypes);
  const missingTaskTypes = appleActionTaskTypes.filter((taskType) => !taskTypes.includes(taskType));
  if (missingTaskTypes.length) {
    context.issues.push(
      `taskTypes must cover all ${appleActionTaskTypes.length} Apple action task types before T1702/full_auto; missing ${missingTaskTypes.join(', ')}`
    );
  }
  if (!normalizeBoolean(input.requireFullCoverage)) {
    context.issues.push('requireFullCoverage=true is required for Apple action full-auto smoke');
  }
  if (!normalizeBoolean(input.allowDestructiveActions)) {
    context.issues.push(
      'allowDestructiveActions=true is required only for disposable Apple accounts when covering destructive actions'
    );
  }
  if (!normalizeBoolean(process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES)) {
    context.issues.push(
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true is required before destructive Apple action smoke'
    );
  }

  for (const taskType of destructiveAppleActionTaskTypes) {
    validateActionRecipeEnv(taskType, context.issues);
    const confirmationField = appleActionConfirmationFields[taskType];
    if (!normalizeBoolean(getTaskPayload(input, taskType)?.[confirmationField])) {
      context.issues.push(`inputPayloads.${taskType}.${confirmationField}=true is required`);
    }
  }

  context.details.taskTypes = taskTypes;
  context.details.requireFullCoverage = normalizeBoolean(input.requireFullCoverage);
}

function validateAppleWorkersRealSmoke(input, context) {
  const account = toRecord(input.appleAccount);
  requireFields(account, ['appleId', 'password', 'region'], context.issues, 'appleAccount');
  const checks = normalizeStringList(input.checks);
  for (const check of ['balance', 'check_renewal']) {
    if (!checks.includes(check)) {
      context.issues.push(`checks must include ${check} before Apple Worker real smoke closure`);
    }
  }
  context.details.checks = checks;
}

function validatePlatformOauthRefreshSmoke(input, context) {
  requireAdminTaskFields(input, context.issues);
  requireFields(input, ['platform'], context.issues);
  if (input.requireFutureExpiry === false) {
    context.issues.push('requireFutureExpiry must not be false for OAuth refresh full-auto smoke');
  }
  context.details.platform = normalizeString(input.platform) ?? null;
}

function validatePlatformBusinessApiSmoke(input, context) {
  requireAdminTaskFields(input, context.issues);
  requireFields(input, ['platform'], context.issues);

  if (!normalizeBoolean(input.requireFullCoverage)) {
    context.issues.push(
      'requireFullCoverage=true is required for platform business API full-auto smoke'
    );
  }

  const allowOverride = normalizeBoolean(input.allowRequiredOperationOverride);
  const requiredOperations = normalizeStringList(input.requiredOperations);
  const effectiveRequiredOperations = requiredOperations.length
    ? requiredOperations
    : [...defaultPlatformRequiredOperations];
  const missingDefaultOperations = defaultPlatformRequiredOperations.filter(
    (operation) => !effectiveRequiredOperations.includes(operation)
  );
  if (missingDefaultOperations.length && !allowOverride) {
    context.issues.push(
      `requiredOperations must include ${defaultPlatformRequiredOperations.join(
        ', '
      )}; missing ${missingDefaultOperations.join(', ')}`
    );
  }

  const discoverOperations = normalizeBoolean(input.discoverOperations);
  if (discoverOperations) {
    context.warnings.push(
      'discoverOperations=true will verify configured operations only when the real smoke calls the admin API'
    );
  } else {
    const configuredOperations = Array.isArray(input.operations)
      ? input.operations.map((item) => normalizeString(toRecord(item)?.operation)).filter(Boolean)
      : [];
    const missingOperations = effectiveRequiredOperations.filter(
      (operation) => !configuredOperations.includes(operation)
    );
    if (missingOperations.length) {
      context.issues.push(
        `operations must include every required platform business API operation; missing ${missingOperations.join(', ')}`
      );
    }
    for (const operation of configuredOperations) {
      const item = input.operations.find(
        (candidate) => toRecord(candidate)?.operation === operation
      );
      const record = toRecord(item);
      if (
        !normalizeString(record?.idempotencyKey) &&
        !normalizeString(input.idempotencyKeys?.[operation])
      ) {
        context.issues.push(
          `operation ${operation} must have idempotencyKey or idempotencyKeys.${operation}`
        );
      }
    }
  }

  context.details.requiredOperations = effectiveRequiredOperations;
  context.details.discoverOperations = discoverOperations;
  context.details.requireFullCoverage = normalizeBoolean(input.requireFullCoverage);
}

function requireAdminTaskFields(input, issues) {
  requireFields(input, ['adminApiBaseUrl', 'adminBearerToken'], issues);
  const baseUrl = normalizeString(input.adminApiBaseUrl);
  if (baseUrl) {
    try {
      const url = new URL(baseUrl);
      if (!['https:', 'http:'].includes(url.protocol)) {
        issues.push('adminApiBaseUrl must use http or https');
      }
    } catch {
      issues.push('adminApiBaseUrl must be a valid URL');
    }
  }
}

function requireFields(record, fields, issues, prefix = '') {
  if (!record) {
    issues.push(`${prefix || 'input'} must be a JSON object`);
    return;
  }
  for (const field of fields) {
    if (!normalizeString(record[field])) {
      issues.push(`${prefix ? `${prefix}.` : ''}${field} is required`);
    }
  }
}

function assertExpectedStatusIsNormal(value, issues, field) {
  const status = normalizeString(value);
  if (status !== 'normal') {
    issues.push(`${field}=normal is required to prove the Apple normal-success path`);
  }
}

function parseGatewayRegions() {
  return normalizeStringList(process.env.APPLE_WEB_CHECK_GATEWAY_REGIONS).map((item) =>
    item.toUpperCase()
  );
}

function assertRegionAllowed(value, issues, field) {
  const region = normalizeString(value)?.toUpperCase();
  if (!region) return;
  const allowed = parseGatewayRegions();
  if (allowed.length && !allowed.includes(region)) {
    issues.push(
      `${field}=${region} is not in APPLE_WEB_CHECK_GATEWAY_REGIONS=${allowed.join(',')}`
    );
  }
}

function getTaskPayload(input, taskType) {
  const rootPayload = toRecord(input.inputPayload) ?? {};
  const mappedPayloads = toRecord(input.inputPayloads) ?? {};
  const taskPayload = toRecord(mappedPayloads[taskType]) ?? {};
  return { ...rootPayload, ...taskPayload };
}

function validateActionRecipeEnv(taskType, issues) {
  const envKey = appleActionRecipeEnvKeys[taskType];
  const rawRecipe = normalizeString(process.env[envKey]);
  if (!rawRecipe) {
    issues.push(`${envKey} is required before ${taskType} full-auto smoke`);
    return;
  }
  let recipe;
  try {
    recipe = toRecord(JSON.parse(rawRecipe));
  } catch {
    issues.push(`${envKey} must be valid JSON`);
    return;
  }
  if (!recipe) {
    issues.push(`${envKey} must be a JSON object`);
    return;
  }
  const startUrl = normalizeString(recipe.startUrl) || normalizeString(recipe.url);
  if (!startUrl || !isAppleOfficialUrl(startUrl)) {
    issues.push(`${envKey}.startUrl must be an Apple official HTTPS URL`);
  }
  if (!Array.isArray(recipe.steps) || recipe.steps.length === 0) {
    issues.push(`${envKey}.steps must include at least one real page step`);
  }
  if (
    !normalizeStringList(recipe.successSelectors).length &&
    !normalizeStringList(recipe.successSelector).length &&
    !normalizeStringList(recipe.successTexts).length &&
    !normalizeStringList(recipe.successText).length &&
    !normalizeStringList(recipe.successTextFrom).length &&
    !normalizeStringList(recipe.successTextsFrom).length
  ) {
    issues.push(`${envKey} must define successSelectors, successTexts, or successTextFrom`);
  }
}

function isAppleOfficialUrl(value) {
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

function buildNextActions(results) {
  return results
    .filter((result) => result.status === 'error')
    .map((result) => `${result.label}: ${result.issues[0]}`);
}

function printHumanReport(results) {
  console.log('Full automation smoke input preflight');
  console.log('======================================');
  console.log(
    'This check is read-only: it does not log in to Apple, call platform APIs, or write DB records.'
  );
  console.log();
  for (const result of results) {
    const marker = result.status === 'normal' ? 'OK' : result.status === 'warning' ? 'WARN' : 'FIX';
    console.log(`[${marker}] ${result.label}`);
    console.log(`  file: ${result.path}`);
    for (const issue of result.issues) {
      console.log(`  - ${issue}`);
    }
    for (const warning of result.warnings) {
      console.log(`  - ${warning}`);
    }
  }
  console.log();
  if (results.every((result) => result.status !== 'error')) {
    console.log(
      'Smoke input preflight passed. Next: run the real smoke commands, then automation:evidence-status:strict from a host that can read production DB.'
    );
  } else {
    console.log(
      'Smoke input preflight failed. Fix every [FIX] item before running production-equivalent smoke commands or claiming full_auto.'
    );
  }
}
