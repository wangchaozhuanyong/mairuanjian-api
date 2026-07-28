#!/usr/bin/env node

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const inheritedEnvKeys = new Set(Object.keys(process.env));
const envLoadReports = [];

loadReleaseEnv();

const defaultTargetDir =
  getArgValue('--dir') ||
  getArgValue('--target-dir') ||
  normalizeString(process.env.FULL_AUTOMATION_SMOKE_INPUT_DIR) ||
  '/secure';
const appleActionTaskTypes = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];
const defaultPlatformRequiredOperations = ['order_sync', 'delivery_push', 'refund_query'];

const inputSpecs = [
  {
    key: 'apple_status_real',
    label: 'Apple 官网状态真实登录 smoke',
    pathArg: '--apple-status-real-input',
    envKey: 'APPLE_STATUS_REAL_SMOKE_INPUT',
    defaultName: 'apple-status-smoke.json',
    smokeScript: 'apple-status:real-smoke',
    requiredPaths: [
      '$.expectedResultStatus',
      '$.expectedCountry',
      '$.appleAccount.appleId',
      '$.appleAccount.password',
      '$.appleAccount.region'
    ],
    guidance:
      '填一次性 Apple 测试账号；正常账号 expectedResultStatus=normal，故意错密码测试可另建输入并预期 password_error。'
  },
  {
    key: 'apple_status_task',
    label: 'Apple 官网状态队列 smoke',
    pathArg: '--apple-status-task-input',
    envKey: 'APPLE_STATUS_TASK_SMOKE_INPUT',
    defaultName: 'apple-status-task-smoke.json',
    smokeScript: 'apple-status:task-smoke',
    requiredPaths: [
      '$.adminApiBaseUrl',
      '$.adminBearerToken',
      '$.appleAccountId',
      '$.expectedResultStatus',
      '$.gatewayRegion'
    ],
    guidance: '填生产等效后台 API、管理员 Token 和已有一次性 Apple 账号记录 ID。'
  },
  {
    key: 'apple_balance_task',
    label: 'Apple 余额队列 smoke',
    pathArg: '--apple-balance-task-input',
    envKey: 'APPLE_BALANCE_TASK_SMOKE_INPUT',
    defaultName: 'apple-balance-task-smoke.json',
    smokeScript: 'apple-balance:task-smoke',
    requiredPaths: [
      '$.adminApiBaseUrl',
      '$.adminBearerToken',
      '$.appleAccountId',
      '$.expectedCurrency'
    ],
    guidance: '填已有一次性 Apple 账号记录 ID；expectedBalance 可选，expectedCurrency 必填。'
  },
  {
    key: 'apple_action_task',
    label: 'Apple 动作队列 5/5 smoke',
    pathArg: '--apple-action-task-input',
    envKey: 'APPLE_ACTION_TASK_SMOKE_INPUT',
    defaultName: 'apple-action-task-smoke.json',
    smokeScript: 'apple-action:task-smoke',
    requiredPaths: ['$.adminApiBaseUrl', '$.adminBearerToken', '$.appleAccountId', '$.taskTypes'],
    guidance:
      '关闭 full_auto 动作缺口时必须用一次性账号覆盖 5/5 动作、开启 requireFullCoverage 和 allowDestructiveActions，并填各动作确认字段。'
  },
  {
    key: 'apple_workers_real',
    label: 'Apple Worker 真实页面 smoke',
    pathArg: '--apple-workers-real-input',
    envKey: 'APPLE_WORKERS_REAL_SMOKE_INPUT',
    defaultName: 'apple-worker-smoke.json',
    smokeScript: 'apple-workers:real-smoke',
    requiredPaths: [
      '$.checks',
      '$.appleAccount.appleId',
      '$.appleAccount.password',
      '$.appleAccount.region'
    ],
    guidance: 'checks 至少覆盖 balance 和 check_renewal；账号必须是可丢弃测试号。'
  },
  {
    key: 'platform_oauth_refresh',
    label: '平台 OAuth refresh smoke',
    pathArg: '--platform-oauth-refresh-input',
    envKey: 'PLATFORM_OAUTH_REFRESH_SMOKE_INPUT',
    defaultName: 'platform-oauth-refresh-smoke.json',
    smokeScript: 'platform-oauth-refresh:smoke',
    requiredPaths: ['$.adminApiBaseUrl', '$.adminBearerToken', '$.platform'],
    guidance: '填已配置 OAuth refresh token 的平台 code；该 smoke 会真实请求 token endpoint。'
  },
  {
    key: 'platform_business_api',
    label: '平台业务 API 全覆盖 smoke',
    pathArg: '--platform-business-api-input',
    envKey: 'PLATFORM_BUSINESS_API_SMOKE_INPUT',
    defaultName: 'platform-business-api-smoke.json',
    smokeScript: 'platform-business-api:smoke',
    requiredPaths: [
      '$.adminApiBaseUrl',
      '$.adminBearerToken',
      '$.platform',
      '$.requiredOperations',
      '$.operations'
    ],
    guidance:
      '填平台测试订单 payload 和幂等键；full_auto 默认必须覆盖 order_sync、delivery_push、refund_query。'
  }
];

const results = inputSpecs.map(buildFillPlan);
const ok = results.every((result) => result.status === 'filled_candidate');

if (jsonMode) {
  console.log(
    JSON.stringify(
      {
        ok,
        checkedAt: new Date().toISOString(),
        defaultTargetDir,
        envPrecedence: 'inherited process env > .env.production > .env',
        envFiles: envLoadReports,
        validForSmoke: false,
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

function getTargetPath(spec) {
  return (
    getArgValue(spec.pathArg) ||
    normalizeString(process.env[spec.envKey]) ||
    join(defaultTargetDir, spec.defaultName)
  );
}

function parseJsonFile(path) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('input root must be a JSON object');
  }
  return parsed;
}

function getPathValue(input, path) {
  const parts = path.replace(/^\$\./, '').split('.');
  let value = input;
  for (const part of parts) {
    if (!value || typeof value !== 'object') return undefined;
    value = value[part];
  }
  return value;
}

function isEmptyRequiredValue(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function isPlaceholderLikeString(value) {
  const text = normalizeString(value);
  if (!text) return false;
  if (
    /(^|[\s:/._@-])(replace_with|placeholder|your-admin-api|your-domain)([\s:/._@-]|$)/i.test(text)
  ) {
    return true;
  }

  try {
    const url = new URL(text);
    const hostname = url.hostname.toLowerCase();
    return (
      hostname === 'example.com' ||
      hostname.endsWith('.example.com') ||
      hostname === 'example.net' ||
      hostname.endsWith('.example.net') ||
      hostname === 'example.org' ||
      hostname.endsWith('.example.org') ||
      hostname.endsWith('.test') ||
      hostname.endsWith('.invalid')
    );
  } catch {
    return false;
  }
}

function collectPlaceholderPaths(value, path = '$', findings = []) {
  if (typeof value === 'string') {
    if (isPlaceholderLikeString(value)) findings.push(path);
    return findings;
  }
  if (!value || typeof value !== 'object') return findings;
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectPlaceholderPaths(item, `${path}[${index}]`, findings));
    return findings;
  }
  for (const [key, item] of Object.entries(value)) {
    collectPlaceholderPaths(item, `${path}.${key}`, findings);
  }
  return findings;
}

function buildFillPlan(spec) {
  const targetPath = resolve(getTargetPath(spec));
  const smokeCommand = `npm run ${spec.smokeScript} -- --input ${quoteShellArg(targetPath)}`;
  if (!existsSync(targetPath)) {
    return {
      key: spec.key,
      label: spec.label,
      path: targetPath,
      pathArg: spec.pathArg,
      envKey: spec.envKey,
      smokeCommand,
      status: 'missing',
      placeholderPaths: [],
      missingRequiredPaths: spec.requiredPaths,
      fullAutoWarnings: [],
      guidance: spec.guidance
    };
  }

  let input;
  try {
    input = parseJsonFile(targetPath);
  } catch (error) {
    return {
      key: spec.key,
      label: spec.label,
      path: targetPath,
      pathArg: spec.pathArg,
      envKey: spec.envKey,
      smokeCommand,
      status: 'invalid_json',
      placeholderPaths: [],
      missingRequiredPaths: [],
      fullAutoWarnings: [error instanceof Error ? error.message : String(error)],
      guidance: spec.guidance
    };
  }

  const placeholderPaths = [...new Set(collectPlaceholderPaths(input))].sort();
  const missingRequiredPaths = spec.requiredPaths
    .filter((path) => isEmptyRequiredValue(getPathValue(input, path)))
    .sort();
  const fullAutoWarnings = buildFullAutoWarnings(spec.key, input);
  const status =
    placeholderPaths.length || missingRequiredPaths.length || fullAutoWarnings.length
      ? 'needs_real_values'
      : 'filled_candidate';

  return {
    key: spec.key,
    label: spec.label,
    path: targetPath,
    pathArg: spec.pathArg,
    envKey: spec.envKey,
    smokeCommand,
    status,
    placeholderPaths,
    missingRequiredPaths,
    fullAutoWarnings,
    guidance: spec.guidance
  };
}

function quoteShellArg(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function normalizeStringList(value) {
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
  return text ? ['1', 'true', 'yes', 'on'].includes(text.toLowerCase()) : false;
}

function buildFullAutoWarnings(key, input) {
  const warnings = [];
  if (key === 'apple_action_task') {
    const taskTypes = normalizeStringList(input.taskTypes);
    const missingTaskTypes = appleActionTaskTypes.filter(
      (taskType) => !taskTypes.includes(taskType)
    );
    if (missingTaskTypes.length) {
      warnings.push(`taskTypes missing full-auto actions: ${missingTaskTypes.join(', ')}`);
    }
    if (!normalizeBoolean(input.requireFullCoverage))
      warnings.push('requireFullCoverage must be true');
    if (!normalizeBoolean(input.allowDestructiveActions)) {
      warnings.push(
        'allowDestructiveActions must be true for disposable full-coverage action smoke'
      );
    }
    const payloads =
      input.inputPayloads && typeof input.inputPayloads === 'object' ? input.inputPayloads : {};
    const confirmationFields = {
      topup: 'confirmTopupAutomation',
      cancel_subscription: 'confirmCancelSubscriptionAutomation',
      change_phone: 'confirmChangePhoneAutomation',
      change_security: 'confirmChangeSecurityAutomation'
    };
    for (const [taskType, field] of Object.entries(confirmationFields)) {
      if (!normalizeBoolean(payloads?.[taskType]?.[field])) {
        warnings.push(`inputPayloads.${taskType}.${field} must be true`);
      }
    }
  }

  if (key === 'apple_workers_real') {
    const checks = normalizeStringList(input.checks);
    for (const check of ['balance', 'check_renewal']) {
      if (!checks.includes(check)) warnings.push(`checks must include ${check}`);
    }
  }

  if (key === 'platform_business_api') {
    if (!normalizeBoolean(input.requireFullCoverage))
      warnings.push('requireFullCoverage must be true');
    const requiredOperations = normalizeStringList(input.requiredOperations);
    const configuredOperations = Array.isArray(input.operations)
      ? input.operations.map((operation) => normalizeString(operation?.operation)).filter(Boolean)
      : [];
    for (const operation of defaultPlatformRequiredOperations) {
      if (!requiredOperations.includes(operation)) {
        warnings.push(`requiredOperations must include ${operation}`);
      }
      if (!configuredOperations.includes(operation))
        warnings.push(`operations must include ${operation}`);
    }
  }

  return warnings.sort();
}

function buildNextActions(results) {
  const actions = [];
  if (results.some((result) => result.status === 'missing')) {
    actions.push(
      'Run npm run automation:smoke-inputs:init -- --dir /path/to/secure-smoke-inputs, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to that secure directory before rerunning plan/check/full-ready.'
    );
  }
  if (results.some((result) => result.status === 'needs_real_values')) {
    actions.push(
      'Replace every listed placeholder or missing field with real production-equivalent test values; keep the files out of Git.'
    );
  }
  actions.push(
    'Run npm run automation:smoke-inputs-check with the same --dir or FULL_AUTOMATION_SMOKE_INPUT_DIR before any real smoke.'
  );
  actions.push(
    'Run the real smoke commands and automation:evidence-status:strict before claiming full_auto.'
  );
  return actions;
}

function printHumanReport(results) {
  console.log('Full automation smoke input fill plan');
  console.log('=====================================');
  console.log(
    'This is read-only and redacted: it prints field paths only, never Apple IDs, passwords, tokens, or order payload values.'
  );
  console.log('Env precedence: inherited process env > .env.production > .env.');
  console.log(`Default input directory: ${defaultTargetDir}`);
  console.log();
  for (const result of results) {
    const marker =
      result.status === 'filled_candidate'
        ? 'CHECK'
        : result.status === 'missing'
          ? 'MISSING'
          : result.status === 'invalid_json'
            ? 'FIX'
            : 'FILL';
    console.log(`[${marker}] ${result.label}`);
    console.log(`  file: ${result.path}`);
    console.log(`  arg:  ${result.pathArg}`);
    console.log(`  env:  ${result.envKey}`);
    console.log(`  run:  ${result.smokeCommand}`);
    console.log(`  note: ${result.guidance}`);
    for (const path of result.placeholderPaths) console.log(`  - placeholder: ${path}`);
    for (const path of result.missingRequiredPaths) console.log(`  - missing: ${path}`);
    for (const warning of result.fullAutoWarnings) console.log(`  - full_auto: ${warning}`);
  }
  console.log();
  for (const action of buildNextActions(results)) console.log(`Next: ${action}`);
}
