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
const defaultSmokeInputName = 'apple-action-task-smoke.json';
const sensitiveKeyPattern = /(authorization|cookie|token|secret|password|credential|api[_-]?key)/i;
const supportedTaskTypes = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const destructiveTaskTypes = new Set([
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security'
]);
const actionRecipeEnvKeys = {
  topup: 'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
  cancel_subscription: 'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
  change_phone: 'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
  change_security: 'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON'
};
const actionConfirmationFields = {
  topup: 'confirmTopupAutomation',
  cancel_subscription: 'confirmCancelSubscriptionAutomation',
  change_phone: 'confirmChangePhoneAutomation',
  change_security: 'confirmChangeSecurityAutomation'
};
const allowedRecipeStepTypes = new Set([
  'goto',
  'click',
  'fill',
  'select',
  'check',
  'press',
  'wait',
  'wait_for_selector',
  'waitForSelector',
  'wait_for_text',
  'waitForText',
  'assert_selector',
  'assertSelector',
  'assert_text',
  'assertText'
]);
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
    normalizeString(process.env.APPLE_ACTION_TASK_SMOKE_INPUT) ??
    resolve(getDefaultSmokeInputDir(), defaultSmokeInputName)
  );
}

function normalizeStringList(value) {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') return normalizeString(value) ? [value.trim()] : [];
  if (!Array.isArray(value)) return [];
  return value.map((item) => normalizeString(item)).filter(Boolean);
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
      `input file not found: ${inputFile}. Pass --input /secure/apple-action-task-smoke.json, set APPLE_ACTION_TASK_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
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

function getStringArray(value, key) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${key} must be a non-empty string array`);
  }
  const normalized = value.map((item) => normalizeString(item));
  if (normalized.some((item) => !item)) {
    throw new Error(`${key} must contain only non-empty strings`);
  }
  return normalized;
}

function getTaskTypes(input) {
  const envTaskTypes = normalizeString(process.env.APPLE_ACTION_TASK_SMOKE_TASK_TYPES)
    ?.split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const taskTypes = getStringArray(input.taskTypes ?? envTaskTypes, 'taskTypes');
  const unique = Array.from(new Set(taskTypes));
  const unsupported = unique.filter((item) => !supportedTaskTypes.includes(item));
  if (unsupported.length) {
    throw new Error(`unsupported taskTypes: ${unsupported.join(', ')}`);
  }
  return unique;
}

function getBoolean(value, fallback = false) {
  if (value === true || value === false) return value;
  const text = normalizeString(value);
  if (!text) return fallback;
  if (['1', 'true', 'yes', 'on'].includes(text.toLowerCase())) return true;
  if (['0', 'false', 'no', 'off'].includes(text.toLowerCase())) return false;
  return fallback;
}

function isTruthyPayloadValue(value) {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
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

function assertDestructiveTaskTypesAllowed(config) {
  const selectedDestructive = config.taskTypes.filter((taskType) =>
    destructiveTaskTypes.has(taskType)
  );
  if (!selectedDestructive.length) return;
  if (config.allowDestructiveActions) return;
  throw new Error(
    `taskTypes ${selectedDestructive.join(', ')} can change the Apple account. Set allowDestructiveActions=true only for disposable test accounts and safe payloads.`
  );
}

function getRecipeStartUrl(recipe) {
  return normalizeString(recipe.startUrl) || normalizeString(recipe.url);
}

function getRecipeSteps(recipe) {
  return Array.isArray(recipe.steps) ? recipe.steps : [];
}

function getRecipeSuccessSelectors(recipe) {
  return [
    ...normalizeStringList(recipe.successSelectors),
    ...normalizeStringList(recipe.successSelector)
  ];
}

function getRecipeSuccessTexts(recipe) {
  return [...normalizeStringList(recipe.successTexts), ...normalizeStringList(recipe.successText)];
}

function getRecipeSuccessTextPaths(recipe) {
  return [
    ...normalizeStringList(recipe.successTextFrom),
    ...normalizeStringList(recipe.successTextsFrom)
  ];
}

function getActionRecipeEnvKey(taskType) {
  return actionRecipeEnvKeys[taskType] || null;
}

function getActionConfirmationField(taskType, recipe) {
  return normalizeString(recipe?.confirmationField) || actionConfirmationFields[taskType] || null;
}

function validateActionRecipe(taskType, recipe) {
  const errors = [];
  const startUrl = getRecipeStartUrl(recipe);
  if (!startUrl) errors.push('startUrl is required');
  if (startUrl && !isAppleOfficialUrl(startUrl)) {
    errors.push('startUrl must be an Apple official HTTPS URL');
  }

  const steps = getRecipeSteps(recipe);
  if (!steps.length) errors.push('steps must include at least one real page step');
  for (const [index, rawStep] of steps.entries()) {
    const step = toRecord(rawStep);
    if (!step) {
      errors.push(`steps[${index}] must be an object`);
      continue;
    }
    const type = normalizeString(step.type);
    if (!type || !allowedRecipeStepTypes.has(type)) {
      errors.push(`steps[${index}].type is unsupported`);
    }
    if (type === 'goto') {
      const stepUrl = normalizeString(step.url);
      if (!stepUrl || !isAppleOfficialUrl(stepUrl)) {
        errors.push(`steps[${index}].url must be an Apple official HTTPS URL`);
      }
    }
    if (
      [
        'click',
        'fill',
        'select',
        'check',
        'press',
        'wait_for_selector',
        'waitForSelector',
        'assert_selector',
        'assertSelector'
      ].includes(type) &&
      !normalizeString(step.selector)
    ) {
      errors.push(`steps[${index}].selector is required`);
    }
    if (
      ['wait_for_text', 'waitForText', 'assert_text', 'assertText'].includes(type) &&
      !normalizeString(step.text) &&
      !normalizeString(step.textFrom)
    ) {
      errors.push(`steps[${index}].text or textFrom is required`);
    }
    if (
      ['fill', 'select'].includes(type) &&
      !normalizeString(step.value) &&
      !normalizeString(step.valueFrom)
    ) {
      errors.push(`steps[${index}].value or valueFrom is required`);
    }
    if (type === 'press' && !normalizeString(step.key)) {
      errors.push(`steps[${index}].key is required`);
    }
  }

  if (
    !getRecipeSuccessSelectors(recipe).length &&
    !getRecipeSuccessTexts(recipe).length &&
    !getRecipeSuccessTextPaths(recipe).length
  ) {
    errors.push('successSelectors, successTexts, or successTextFrom is required');
  }

  if (!getActionConfirmationField(taskType, recipe)) {
    errors.push('confirmationField is required');
  }

  return errors;
}

function readActionRecipe(taskType) {
  const envKey = getActionRecipeEnvKey(taskType);
  if (!envKey) return { envKey: null, recipe: null, errorMessage: null };
  const rawRecipe = normalizeString(process.env[envKey]);
  if (!rawRecipe) return { envKey, recipe: null, errorMessage: null };

  try {
    const recipe = toRecord(JSON.parse(rawRecipe));
    if (!recipe) {
      return { envKey, recipe: null, errorMessage: `${envKey} must be a JSON object` };
    }
    const errors = validateActionRecipe(taskType, recipe);
    return {
      envKey,
      recipe: errors.length ? null : recipe,
      errorMessage: errors.length ? `${envKey} is invalid: ${errors.join('; ')}` : null
    };
  } catch (error) {
    return {
      envKey,
      recipe: null,
      errorMessage:
        error instanceof Error
          ? `${envKey} is invalid JSON: ${error.message}`
          : `${envKey} is invalid`
    };
  }
}

function assertDestructiveRecipePreflight(config) {
  const selectedDestructive = config.taskTypes.filter((taskType) =>
    destructiveTaskTypes.has(taskType)
  );
  if (!selectedDestructive.length) return;

  if (!getBoolean(process.env.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES)) {
    throw new Error(
      'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES=true is required before creating destructive smoke tasks (apple_action_worker_destructive_recipes_disabled).'
    );
  }

  for (const taskType of selectedDestructive) {
    const recipeInfo = readActionRecipe(taskType);
    if (recipeInfo.errorMessage) throw new Error(recipeInfo.errorMessage);
    if (!recipeInfo.recipe) {
      throw new Error(
        `${taskType} requires ${recipeInfo.envKey} before creating a destructive smoke task.`
      );
    }

    const confirmationField = getActionConfirmationField(taskType, recipeInfo.recipe);
    const payload = mergePayloadForTask(config, taskType);
    if (!isTruthyPayloadValue(payload[confirmationField])) {
      throw new Error(
        `${taskType} requires inputPayload.${confirmationField}=true before creating a destructive smoke task (apple_action_worker_recipe_confirmation_required).`
      );
    }
  }
}

function assertFullCoverageIfRequired(config) {
  if (!config.requireFullCoverage) return;
  const missing = supportedTaskTypes.filter((taskType) => !config.taskTypes.includes(taskType));
  if (!missing.length) return;
  throw new Error(
    `requireFullCoverage=true requires all ${supportedTaskTypes.length} Apple action taskTypes. Missing: ${missing.join(', ')}`
  );
}

function getRecordMap(input, key) {
  const value = input[key];
  if (value === undefined || value === null) return {};
  const record = toRecord(value);
  if (!record) throw new Error(`${key} must be an object when provided`);
  return record;
}

function getSmokeConfig(input) {
  const adminApiBaseUrl = normalizeBaseUrl(
    getRequiredString(input, 'adminApiBaseUrl', 'APPLE_ACTION_TASK_SMOKE_ADMIN_BASE_URL')
  );
  const adminBearerToken = getRequiredString(
    input,
    'adminBearerToken',
    'APPLE_ACTION_TASK_SMOKE_ADMIN_BEARER_TOKEN'
  );
  const appleAccountId = getRequiredString(
    input,
    'appleAccountId',
    'APPLE_ACTION_TASK_SMOKE_ACCOUNT_ID'
  );
  const taskTypes = getTaskTypes(input);
  const allowDestructiveActions = getBoolean(
    input.allowDestructiveActions ?? process.env.APPLE_ACTION_TASK_SMOKE_ALLOW_DESTRUCTIVE_ACTIONS
  );
  const requireFullCoverage =
    getBoolean(input.requireFullCoverage) ||
    getBoolean(process.env.APPLE_ACTION_TASK_SMOKE_REQUIRE_FULL_COVERAGE);
  const pollIntervalMs = getPositiveInteger(input.pollIntervalMs, 5000, 500);
  const timeoutMs = getPositiveInteger(input.timeoutMs, 10 * 60 * 1000, 10000);
  const priority = normalizeString(input.priority) ?? 'high';
  const inputPayload = toRecord(input.inputPayload) ?? {};
  const inputPayloads = getRecordMap(input, 'inputPayloads');
  const refs = toRecord(input.refs) ?? {};
  const refsByTaskType = getRecordMap(input, 'refsByTaskType');
  const expectedResultStates = getRecordMap(input, 'expectedResultStates');
  const note =
    normalizeString(input.note) ??
    `Apple action task smoke ${new Date().toISOString()} - disposable test account only`;
  const config = {
    adminApiBaseUrl,
    adminBearerToken,
    appleAccountId,
    taskTypes,
    allowDestructiveActions,
    requireFullCoverage,
    pollIntervalMs,
    timeoutMs,
    priority,
    inputPayload,
    inputPayloads,
    refs,
    refsByTaskType,
    expectedResultStates,
    note
  };
  assertDestructiveTaskTypesAllowed(config);
  assertFullCoverageIfRequired(config);
  assertDestructiveRecipePreflight(config);
  return config;
}

function redactString(value) {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, 'sk-[REDACTED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/\b\d{6,}\b/g, '[REDACTED_NUMBER]');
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

function getEvidenceCompletedAt(evidence) {
  return (
    normalizeString(evidence?.completedAt) ??
    normalizeString(evidence?.checkedAt) ??
    normalizeString(evidence?.finishedAt)
  );
}

function getEvidenceSummary(evidence) {
  return (
    normalizeString(evidence?.evidenceSummary) ??
    normalizeString(evidence?.summary) ??
    normalizeString(evidence?.pageSummary) ??
    normalizeString(evidence?.pageTitle)
  );
}

function getExpectedResultState(config, taskType) {
  return normalizeString(config.expectedResultStates[taskType]);
}

function validateTaskResult(task, config, taskType) {
  const payload = getTaskResultPayload(task);
  const evidence = getApplePageEvidence(task);
  const completedAt = getEvidenceCompletedAt(evidence);
  const expectedResultState = getExpectedResultState(config, taskType);
  const failures = [];

  if (task?.taskType !== taskType) failures.push(`taskType must be ${taskType}`);
  if (task?.appleAccountId !== config.appleAccountId) {
    failures.push('task appleAccountId must match requested appleAccountId');
  }
  if (task?.status !== 'success') {
    failures.push('task status must be success after Apple Action Worker writeback');
  }
  if (payload.source !== 'apple_action_worker') {
    failures.push('resultPayload.source must be apple_action_worker');
  }
  if (payload.workerStatus !== 'success') {
    failures.push('resultPayload.workerStatus must be success');
  }
  if (!normalizeString(payload.workerConfigFingerprint)) {
    failures.push('resultPayload.workerConfigFingerprint must be present');
  }
  if (!evidence || !isAppleOfficialEvidenceUrl(evidence.pageUrl)) {
    failures.push('resultPayload.applePageEvidence.pageUrl must be an Apple official page URL');
  }
  if (normalizeString(evidence?.actionType) !== taskType) {
    failures.push(`resultPayload.applePageEvidence.actionType must match ${taskType}`);
  }
  if (!completedAt || Number.isNaN(Date.parse(completedAt))) {
    failures.push('resultPayload.applePageEvidence.completedAt must be a valid timestamp');
  }
  if (!getEvidenceSummary(evidence)) {
    failures.push('resultPayload.applePageEvidence evidenceSummary or pageTitle is required');
  }
  if (expectedResultState && normalizeString(evidence?.resultState) !== expectedResultState) {
    failures.push(`applePageEvidence.resultState must match ${expectedResultState}`);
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
      source: payload.source ?? null,
      workerStatus: payload.workerStatus ?? null,
      workerConfigFingerprint: payload.workerConfigFingerprint ?? null,
      applePageEvidence: evidence ?? null,
      finishedAt: task?.finishedAt ?? null
    }
  };
}

function mergePayloadForTask(config, taskType) {
  const taskPayload = toRecord(config.inputPayloads[taskType]) ?? {};
  return {
    ...config.inputPayload,
    ...taskPayload,
    smokeTaskType: taskType,
    smokeSource: 'apple-action-task-smoke',
    smokeNote: config.note
  };
}

function getRefsForTask(config, taskType) {
  const refs = {
    ...config.refs,
    ...(toRecord(config.refsByTaskType[taskType]) ?? {})
  };
  return Object.fromEntries(
    Object.entries(refs).filter(([, value]) => normalizeString(value) !== null)
  );
}

async function createActionTask(config, taskType) {
  const result = await callAdminApi(config, '/apple/automation-tasks', {
    method: 'POST',
    body: {
      taskType,
      appleAccountId: config.appleAccountId,
      priority: config.priority,
      ...getRefsForTask(config, taskType),
      inputPayload: mergePayloadForTask(config, taskType)
    }
  });
  if (!normalizeString(result?.id)) {
    throw new Error('automation task create response must contain task id');
  }
  return result;
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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
      `Task ${taskId}: type=${task?.taskType ?? '-'} status=${
        task?.status ?? 'unknown'
      } workerStatus=${payload.workerStatus ?? '-'} source=${payload.source ?? '-'}`
    );
    if (finalTaskStatuses.has(task?.status)) return task;
    await sleep(config.pollIntervalMs);
  }
  return lastTask;
}

function printHeader(config, inputFile) {
  console.log('Apple action task smoke');
  console.log('=======================');
  console.log(`Generated at: ${new Date().toISOString()}`);
  console.log(
    'Mode: backend queue smoke. This creates real high-risk Apple action tasks through the admin API, waits for the Apple Action Worker to write results, and validates database-backed Apple official page evidence.'
  );
  console.log(
    'It does not create Apple accounts, enter Apple credentials itself, bypass verification, call platform APIs, send notifications directly, commit, push, or deploy.'
  );
  console.log(
    'Selected destructive taskTypes may change the disposable Apple test account when the configured Worker is real; allowDestructiveActions=true is required for those taskTypes.'
  );
  console.log('Secret values are never printed.');
  console.log(`Input: ${inputFile}`);
  console.log(`Admin API base: ${config.adminApiBaseUrl}`);
  console.log(`Apple account ID: ${config.appleAccountId}`);
  console.log(`Task types: ${config.taskTypes.join(', ')}`);
  console.log(
    `Coverage: ${config.taskTypes.length}/${supportedTaskTypes.length} Apple action task types selected${
      config.requireFullCoverage ? ' (full coverage required)' : ''
    }`
  );
  console.log(`Destructive actions allowed: ${config.allowDestructiveActions ? 'yes' : 'no'}`);
  console.log(`Timeout per task: ${config.timeoutMs}ms; poll interval: ${config.pollIntervalMs}ms`);
  console.log(
    'Evidence required: source=apple_action_worker, workerStatus=success, workerConfigFingerprint, matching actionType, and Apple official applePageEvidence.'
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

async function runTaskSmoke(config, taskType) {
  const createdTask = await createActionTask(config, taskType);
  console.log(
    `Created ${taskType} task ${createdTask.id}; initial status=${createdTask.status}; manualRequired=${
      createdTask.manualRequired === true
    }`
  );
  if (
    createdTask.manualRequired ||
    createdTask.status === 'waiting_manual_verify' ||
    getTaskResultPayload(createdTask).source === 'apple_action_worker_required'
  ) {
    const result = validateTaskResult(createdTask, config, taskType);
    return {
      ok: false,
      taskType,
      failures: [
        'created task immediately requires manual verification; Apple Action Worker did not run',
        ...result.failures
      ],
      summary: result.summary
    };
  }

  const finalTask = await pollTask(config, createdTask.id);
  return {
    taskType,
    ...validateTaskResult(finalTask, config, taskType)
  };
}

function getMissingCoverage(taskTypes) {
  return supportedTaskTypes.filter((taskType) => !taskTypes.includes(taskType));
}

function printCoverageFooter(taskTypes) {
  const missing = getMissingCoverage(taskTypes);
  console.log(
    `Coverage result: ${taskTypes.length}/${supportedTaskTypes.length} Apple action task types verified by this smoke run.`
  );
  if (!missing.length) {
    console.log(
      'This smoke covered every Apple action task type, but production full automation still requires automation:evidence-status:strict from a host that can read the production database.'
    );
    return;
  }
  console.log(
    `This smoke passed only for selected taskTypes. It does not prove full Apple action automation; missing taskTypes: ${missing.join(', ')}.`
  );
  console.log(
    'For T1702/full_auto closure, rerun with taskTypes covering all five actions, allowDestructiveActions=true only on disposable accounts, and requireFullCoverage=true.'
  );
}

async function main() {
  loadReleaseEnv();
  const { inputFile, input } = loadInput();
  assertNoPlaceholderSmokeInput(input, 'Apple action task smoke');
  const config = getSmokeConfig(input);
  printHeader(config, inputFile);

  const results = [];
  for (const taskType of config.taskTypes) {
    console.log(`== ${taskType} ==`);
    const result = await runTaskSmoke(config, taskType);
    results.push(result);
    if (!result.ok) {
      break;
    }
    console.log(`Task ${taskType}: passed`);
    console.log();
  }

  const failed = results.filter((result) => !result.ok);
  if (!failed.length && results.length === config.taskTypes.length) {
    console.log('Smoke result: passed');
    console.log(JSON.stringify(redactValue(results.map((result) => result.summary)), null, 2));
    console.log();
    printCoverageFooter(config.taskTypes);
    console.log();
    console.log(
      'Next: rerun npm run automation:evidence-status:strict from a host that can read the production database.'
    );
    return;
  }

  console.error();
  console.error('Smoke result: failed');
  for (const result of failed) {
    console.error(`- ${result.taskType}`);
    for (const failure of result.failures) {
      console.error(`  - ${failure}`);
    }
  }
  console.error(JSON.stringify(redactValue(results.map((result) => result.summary)), null, 2));
  console.error();
  console.error(
    'This failure means the Apple action queue + Worker + database evidence path is not proven yet.'
  );
  console.error(
    'Fix the Apple Action Worker, official page evidence, task input payload, verification handoff, or production queue consumer, then rerun with a disposable existing Apple account record.'
  );
  process.exitCode = 1;
}

main().catch((error) => {
  console.error('Apple action task smoke failed before completion.');
  console.error(error instanceof Error ? redactString(error.message) : 'Unknown error');
  process.exitCode = 1;
});
