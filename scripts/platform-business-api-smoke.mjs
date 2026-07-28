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
const defaultSmokeInputName = 'platform-business-api-smoke.json';
const DEFAULT_FULL_COVERAGE_REQUIRED_OPERATIONS = ['order_sync', 'delivery_push', 'refund_query'];
const sensitiveKeyPattern =
  /(authorization|cookie|token|secret|password|credential|api[_-]?key|app[_-]?key|app[_-]?secret|access[_-]?token|refresh[_-]?token)/i;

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
    normalizeString(process.env.PLATFORM_BUSINESS_API_SMOKE_INPUT) ??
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
      `input file not found: ${inputFile}. Pass --input /secure/platform-business-api-smoke.json, set PLATFORM_BUSINESS_API_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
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

function getMergedString(operationInput, input, key, envKey) {
  return (
    normalizeString(operationInput[key]) ||
    normalizeString(input[key]) ||
    normalizeString(process.env[envKey])
  );
}

function isEnabled(value) {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function normalizeStringList(value, field) {
  if (value === undefined || value === null || value === false) return [];
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => normalizeString(item))
      .filter(Boolean);
  }
  if (!Array.isArray(value)) throw new Error(`${field} must be a string array or comma list`);
  const normalized = value.map((item) => normalizeString(item));
  if (normalized.some((item) => !item)) {
    throw new Error(`${field} must contain only non-empty strings`);
  }
  return normalized;
}

function shouldRequireFullCoverage(input) {
  return (
    isEnabled(input.requireFullCoverage) ||
    isEnabled(process.env.PLATFORM_BUSINESS_API_SMOKE_REQUIRE_FULL_COVERAGE)
  );
}

function shouldAllowRequiredOperationOverride(input) {
  return (
    isEnabled(input.allowRequiredOperationOverride) ||
    isEnabled(process.env.PLATFORM_BUSINESS_API_SMOKE_ALLOW_REQUIRED_OPERATION_OVERRIDE)
  );
}

function getRequiredOperations(input, requireFullCoverage) {
  let configuredOperations;
  if (input.requiredOperations === undefined) {
    const envValue = normalizeString(process.env.PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS);
    configuredOperations = envValue
      ? normalizeStringList(envValue, 'PLATFORM_BUSINESS_API_SMOKE_REQUIRED_OPERATIONS')
      : [];
  } else {
    configuredOperations = normalizeStringList(input.requiredOperations, 'requiredOperations');
  }

  if (requireFullCoverage && !configuredOperations.length) {
    return [...DEFAULT_FULL_COVERAGE_REQUIRED_OPERATIONS];
  }

  if (requireFullCoverage && configuredOperations.length) {
    const missingDefaults = DEFAULT_FULL_COVERAGE_REQUIRED_OPERATIONS.filter(
      (operation) => !configuredOperations.includes(operation)
    );
    if (missingDefaults.length && !shouldAllowRequiredOperationOverride(input)) {
      throw new Error(
        `requireFullCoverage=true requiredOperations must include ${DEFAULT_FULL_COVERAGE_REQUIRED_OPERATIONS.join(
          ', '
        )}; missing ${missingDefaults.join(
          ', '
        )}. Set allowRequiredOperationOverride=true only when the production evidence gate has an explicit required-operation override.`
      );
    }
  }

  return configuredOperations;
}

function getSmokeOperationInputs(input) {
  if (input.operations === undefined) {
    return [{ input, index: 0, total: 1 }];
  }

  if (!Array.isArray(input.operations) || input.operations.length === 0) {
    throw new Error('operations must be a non-empty array when provided');
  }

  return input.operations.map((item, index) => {
    const operationInput = toRecord(item);
    if (!operationInput) {
      throw new Error(`operations[${index}] must be a JSON object`);
    }
    return { input: operationInput, index, total: input.operations.length };
  });
}

function getOptionalObject(value, field) {
  if (value === undefined) return {};
  const record = toRecord(value);
  if (!record) throw new Error(`${field} must be a JSON object when provided`);
  return record;
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function getMappedObject(input, key, operationCode) {
  const map = toRecord(input[key]);
  if (!map || !operationCode || !hasOwn(map, operationCode)) return undefined;
  return map[operationCode];
}

function getMappedString(input, key, operationCode) {
  const map = toRecord(input[key]);
  if (!map || !operationCode) return null;
  return normalizeString(map[operationCode]);
}

async function readPlatformAuthorization(config) {
  const endpoint = `${config.adminApiBaseUrl}/ops/platforms/${encodeURIComponent(
    config.platform
  )}/authorization`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${config.adminBearerToken}`
      }
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message ? redactString(error.message) : 'fetch failed';
    throw new Error(`failed to discover configured platform business API operations: ${message}`, {
      cause: error
    });
  }

  const raw = await readResponseJson(response);
  const data = unwrapApiResponse(raw);
  if (!response.ok) {
    throw new Error(
      `failed to discover configured platform business API operations: admin API returned HTTP ${response.status}`
    );
  }
  const record = toRecord(data);
  if (!record) {
    throw new Error(
      'failed to discover configured platform business API operations: invalid response'
    );
  }
  return record;
}

function getDiscoveredSmokeOperationInputs(authorization) {
  const operations = [];
  if (normalizeString(authorization.businessApiUrl)) {
    operations.push({
      operation: 'default',
      syncType: normalizeString(authorization.businessApiSyncType) ?? undefined,
      idempotencyKeyTemplate: null,
      discoverySource: 'platform_authorization'
    });
  }

  for (const item of Array.isArray(authorization.businessApiOperations)
    ? authorization.businessApiOperations
    : []) {
    const operation = toRecord(item);
    const code = normalizeString(operation?.code);
    if (!code || !normalizeString(operation?.url)) continue;
    operations.push({
      operation: code,
      syncType: normalizeString(operation.syncType) ?? undefined,
      idempotencyKeyTemplate: operation.idempotencyKeyTemplate ?? null,
      discoverySource: 'platform_authorization'
    });
  }

  if (!operations.length) {
    throw new Error(
      'discoverOperations=true found no configured businessApiUrl or businessApiOperations'
    );
  }

  return operations.map((input, index) => ({
    input,
    index,
    total: operations.length,
    discovered: true
  }));
}

function assertRequiredOperationCoverage(operationItems, requiredOperations, requireFullCoverage) {
  if (!requiredOperations.length) return;
  const configuredOperations = new Set(
    operationItems
      .map((item) => normalizeString(item.input.operation))
      .filter((item) => item && item !== 'default')
  );
  const missing = requiredOperations.filter((operation) => !configuredOperations.has(operation));
  if (!missing.length) return;
  throw new Error(
    `required platform business API operations missing from this smoke: ${missing.join(', ')}. ${
      requireFullCoverage
        ? 'requireFullCoverage=true requires every committed platform business operation before claiming T1706/full automation.'
        : 'Configure businessApiOperations or add operations for every required platform operation before claiming T1706/full automation.'
    }`
  );
}

async function getSmokeConfigs(input) {
  assertNoPlaceholderSmokeInput(input, 'Platform business API smoke');

  const adminApiBaseUrl = normalizeBaseUrl(
    getRequiredString(input, 'adminApiBaseUrl', 'PLATFORM_BUSINESS_API_SMOKE_ADMIN_BASE_URL')
  );
  const adminBearerToken = getRequiredString(
    input,
    'adminBearerToken',
    'PLATFORM_BUSINESS_API_SMOKE_ADMIN_BEARER_TOKEN'
  );
  const rootPayload = getOptionalObject(input.payload, 'payload');
  const rootMetadata = getOptionalObject(input.metadata, 'metadata');
  const discoverOperations =
    input.operations === undefined &&
    (isEnabled(input.discoverOperations) ||
      isEnabled(process.env.PLATFORM_BUSINESS_API_SMOKE_DISCOVER_OPERATIONS));
  const discoveryPlatform = discoverOperations
    ? getRequiredString(input, 'platform', 'PLATFORM_BUSINESS_API_SMOKE_PLATFORM')
    : null;
  const authorization = discoverOperations
    ? await readPlatformAuthorization({
        adminApiBaseUrl,
        adminBearerToken,
        platform: discoveryPlatform
      })
    : null;
  const operationInputs = authorization
    ? getDiscoveredSmokeOperationInputs(authorization)
    : getSmokeOperationInputs(input);
  const requireFullCoverage = shouldRequireFullCoverage(input);
  const allowRequiredOperationOverride = shouldAllowRequiredOperationOverride(input);
  const requiredOperations = getRequiredOperations(input, requireFullCoverage);
  assertRequiredOperationCoverage(operationInputs, requiredOperations, requireFullCoverage);

  return operationInputs.map((operationItem) => {
    const operationInput = operationItem.input;
    const platform = getMergedString(
      operationInput,
      input,
      'platform',
      'PLATFORM_BUSINESS_API_SMOKE_PLATFORM'
    );
    if (!platform)
      throw new Error(`operations[${operationItem.index}].platform or platform is required`);

    const payload = hasOwn(operationInput, 'payload')
      ? getOptionalObject(operationInput.payload, `operations[${operationItem.index}].payload`)
      : getMappedObject(input, 'operationPayloads', normalizeString(operationInput.operation)) !==
          undefined
        ? getOptionalObject(
            getMappedObject(input, 'operationPayloads', normalizeString(operationInput.operation)),
            `operationPayloads.${normalizeString(operationInput.operation)}`
          )
        : rootPayload;
    const metadata = {
      ...rootMetadata,
      ...(getMappedObject(input, 'operationMetadata', normalizeString(operationInput.operation)) !==
      undefined
        ? getOptionalObject(
            getMappedObject(input, 'operationMetadata', normalizeString(operationInput.operation)),
            `operationMetadata.${normalizeString(operationInput.operation)}`
          )
        : {}),
      ...(hasOwn(operationInput, 'metadata')
        ? getOptionalObject(operationInput.metadata, `operations[${operationItem.index}].metadata`)
        : {})
    };
    const operation = normalizeString(operationInput.operation) || normalizeString(input.operation);
    const syncType = normalizeString(operationInput.syncType) || normalizeString(input.syncType);
    const idempotencyKey =
      normalizeString(operationInput.idempotencyKey) ||
      getMappedString(input, 'idempotencyKeys', operation) ||
      normalizeString(input.idempotencyKey);
    const idempotencyKeyTemplate =
      typeof operationInput.idempotencyKeyTemplate === 'string' &&
      operationInput.idempotencyKeyTemplate.trim()
        ? operationInput.idempotencyKeyTemplate.trim()
        : null;
    if (operationItem.discovered && !idempotencyKey && !idempotencyKeyTemplate) {
      throw new Error(
        `discovered operation ${operation ?? 'default'} has no idempotencyKey and no idempotencyKeyTemplate; add idempotencyKeys.${operation ?? 'default'} or configure idempotencyKeyTemplate before real smoke`
      );
    }
    const requestBody = {
      ...(operation ? { operation } : {}),
      ...(syncType ? { syncType } : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      payload,
      metadata: {
        ...metadata,
        smokeSource: 'platform-business-api-smoke',
        smokeOperationIndex: operationItem.index + 1,
        smokeOperationTotal: operationItem.total,
        ...(operationItem.discovered ? { smokeDiscoverySource: 'platform_authorization' } : {})
      }
    };

    return {
      adminApiBaseUrl,
      adminBearerToken,
      platform,
      operation,
      syncType,
      idempotencyKey,
      idempotencyKeyTemplate,
      discovered: Boolean(operationItem.discovered),
      operationIndex: operationItem.index,
      operationTotal: operationItem.total,
      requiredOperations,
      requireFullCoverage,
      allowRequiredOperationOverride,
      label: `${operationItem.index + 1}/${operationItem.total} ${platform}:${
        operation ?? 'default'
      }`,
      requestBody
    };
  });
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
  const output = {};
  for (const [entryKey, entryValue] of Object.entries(value)) {
    output[entryKey] = redactValue(entryValue, entryKey, depth + 1);
  }
  return output;
}

function unwrapApiResponse(value) {
  const record = toRecord(value);
  if (!record) return value;
  if ('data' in record && toRecord(record.data) && !('platform' in record) && !('log' in record)) {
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

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function getEvidence(result, config) {
  const data = toRecord(result);
  const log = toRecord(data?.log);
  const metadata = toRecord(log?.metadata) ?? {};
  const httpStatus = toNumber(data?.httpStatus ?? metadata.httpStatus);
  const requestCount = toNumber(log?.requestCount ?? metadata.requestCount) ?? 0;
  const responseSuccessEvidence = toRecord(metadata.responseSuccessEvidence);
  const operationConfigFingerprint = normalizeString(metadata.operationConfigFingerprint);
  const action = normalizeString(metadata.action);
  const failures = [];

  if (!data) failures.push('response data must be an object');
  if (!log) failures.push('response.log must be present');
  if (data?.status !== 'normal') failures.push('top-level status must be normal');
  if (log?.status !== 'success') failures.push('log.status must be success');
  if (action !== 'platform_business_api') {
    failures.push('log.metadata.action must be platform_business_api');
  }
  if (requestCount <= 0) failures.push('log.requestCount must be greater than 0');
  if (metadata.externalRequestSent !== true) {
    failures.push('log.metadata.externalRequestSent must be true');
  }
  if (!httpStatus || httpStatus < 200 || httpStatus >= 300) {
    failures.push('httpStatus must be a real 2xx platform response');
  }
  if (!responseSuccessEvidence) {
    failures.push('log.metadata.responseSuccessEvidence must be present');
  } else {
    if (!normalizeString(responseSuccessEvidence.mode)) {
      failures.push('log.metadata.responseSuccessEvidence.mode must be present');
    }
    if (!normalizeString(responseSuccessEvidence.field)) {
      failures.push('log.metadata.responseSuccessEvidence.field must be present');
    }
    if (!hasOwn(responseSuccessEvidence, 'value')) {
      failures.push('log.metadata.responseSuccessEvidence.value must be present');
    }
  }
  if (!operationConfigFingerprint) {
    failures.push('log.metadata.operationConfigFingerprint must be present');
  }
  if (config.operation && metadata.operationCode !== config.operation) {
    failures.push('metadata.operationCode must match requested operation');
  }
  if (!config.operation) {
    const operationCode = normalizeString(metadata.operationCode);
    if (operationCode && operationCode !== 'default') {
      failures.push('metadata.operationCode must be default or empty for default operation smoke');
    }
  }
  if (config.syncType && data?.syncType !== config.syncType && log?.syncType !== config.syncType) {
    failures.push('syncType must match requested syncType');
  }

  return {
    ok: failures.length === 0,
    failures,
    summary: {
      platform: data?.platform ?? config.platform,
      operation: data?.operation ?? metadata.operationCode ?? null,
      syncType: data?.syncType ?? log?.syncType ?? null,
      status: data?.status ?? null,
      logStatus: log?.status ?? null,
      logId: log?.id ?? null,
      action,
      requestCount,
      externalRequestSent: metadata.externalRequestSent === true,
      httpStatus,
      latencyMs: data?.latencyMs ?? metadata.latencyMs ?? null,
      operationConfigFingerprint,
      responseSuccessEvidence,
      message: data?.message ?? metadata.message ?? log?.errorMessage ?? null
    }
  };
}

function printHeader(configs, inputFile) {
  const firstConfig = configs[0];
  console.log('Platform business API real smoke');
  console.log('================================');
  console.log(
    'Mode: real backend smoke. This can read platform authorization config, write platform_sync_logs/audit_logs, refresh platform tokens, and call the configured external platform business API.'
  );
  console.log(
    'It does not commit, push, deploy, send Telegram messages, or modify Apple accounts.'
  );
  console.log(
    'Evidence required: requestCount>0, externalRequestSent=true, 2xx httpStatus, operationConfigFingerprint, and responseSuccessEvidence.'
  );
  console.log('Secret values are never printed.');
  console.log(`Input: ${inputFile}`);
  console.log(`Admin API base: ${firstConfig.adminApiBaseUrl}`);
  console.log(`Platform: ${[...new Set(configs.map((config) => config.platform))].join(', ')}`);
  console.log(
    `Operation: ${configs.length === 1 ? (firstConfig.operation ?? '(default)') : '(batch)'}`
  );
  console.log(
    `Sync type: ${configs.length === 1 ? (firstConfig.syncType ?? '(from platform config)') : '(per operation)'}`
  );
  console.log(`Operations: ${configs.length}`);
  console.log(`Full coverage required: ${firstConfig.requireFullCoverage ? 'yes' : 'no'}`);
  console.log(
    `Required operation override: ${firstConfig.allowRequiredOperationOverride ? 'yes' : 'no'}`
  );
  console.log(
    `Required operations: ${
      firstConfig.requiredOperations.length
        ? firstConfig.requiredOperations.join(', ')
        : '(not enforced)'
    }`
  );
  if (!firstConfig.requireFullCoverage) {
    console.log(
      'Coverage boundary: this smoke only proves selected operations. For T1706/full_auto closure, rerun with requireFullCoverage=true and cover order_sync, delivery_push, and refund_query unless the production evidence gate has an explicit required-operation override.'
    );
  } else if (firstConfig.allowRequiredOperationOverride) {
    console.log(
      'Coverage override active: this full-coverage smoke uses a narrowed requiredOperations list. Keep this only when the production evidence gate has the same explicit required-operation override.'
    );
  }
  for (const config of configs) {
    console.log(
      `- ${config.label}; syncType=${config.syncType ?? '(from platform config)'}; payloadKeys=${
        Object.keys(config.requestBody.payload ?? {}).join(', ') || '(none)'
      }; metadataKeys=${
        Object.keys(config.requestBody.metadata ?? {}).join(', ') || '(none)'
      }; discovered=${config.discovered ? 'yes' : 'no'}; idempotency=${
        config.idempotencyKey ? 'input' : config.idempotencyKeyTemplate ? 'template' : 'none'
      }`
    );
  }
  console.log(
    `Payload keys: ${Object.keys(firstConfig.requestBody.payload ?? {}).join(', ') || '(none)'}`
  );
  console.log(
    `Metadata keys: ${Object.keys(firstConfig.requestBody.metadata ?? {}).join(', ') || '(none)'}`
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

async function runSmoke(config) {
  const endpoint = `${config.adminApiBaseUrl}/ops/platforms/${encodeURIComponent(
    config.platform
  )}/business-api`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${config.adminBearerToken}`
      },
      body: JSON.stringify(config.requestBody)
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message ? redactString(error.message) : 'fetch failed';
    return {
      ok: false,
      httpOk: false,
      status: null,
      data: null,
      failures: [`admin API request failed: ${message}`],
      summary: {
        platform: config.platform,
        operation: config.operation,
        syncType: config.syncType,
        status: null,
        logStatus: null,
        logId: null,
        requestCount: 0,
        externalRequestSent: false,
        httpStatus: null,
        latencyMs: null,
        operationConfigFingerprint: null,
        responseSuccessEvidence: null,
        message
      }
    };
  }
  const raw = await readResponseJson(response);
  const data = unwrapApiResponse(raw);
  if (!response.ok) {
    return {
      ok: false,
      httpOk: false,
      status: response.status,
      data,
      failures: [`admin API returned HTTP ${response.status}`]
    };
  }
  const evidence = getEvidence(data, config);
  return {
    ok: evidence.ok,
    httpOk: true,
    status: response.status,
    data,
    ...evidence
  };
}

async function main() {
  loadReleaseEnv();
  const { inputFile, input } = loadInput();
  const configs = await getSmokeConfigs(input);
  printHeader(configs, inputFile);

  const results = [];
  for (const config of configs) {
    console.log(`Running operation ${config.label}`);
    const result = await runSmoke(config);
    results.push({ config, result });
    if (result.ok) {
      console.log(`Operation ${config.label}: passed`);
    } else {
      console.log(`Operation ${config.label}: failed`);
      for (const failure of result.failures ?? []) {
        console.log(`- ${failure}`);
      }
    }
  }

  const failed = results.filter((item) => !item.result.ok);
  const summaries = results.map(({ config, result }) => ({
    label: config.label,
    ok: result.ok,
    failures: result.failures ?? [],
    summary: result.summary ?? result.data ?? {}
  }));
  const firstConfig = configs[0];

  if (!failed.length) {
    console.log();
    console.log('Smoke result: passed');
    console.log(
      JSON.stringify(redactValue(configs.length === 1 ? summaries[0].summary : summaries), null, 2)
    );
    console.log();
    console.log(
      'Next: rerun npm run automation:evidence-status:strict from a host that can read the production database.'
    );
    if (!firstConfig.requireFullCoverage) {
      console.log(
        'Full-auto boundary: do not use this partial smoke alone to close T1706; rerun with requireFullCoverage=true for the committed platform operations.'
      );
    }
    return;
  }

  console.error();
  console.error('Smoke result: failed');
  console.error(JSON.stringify(redactValue(summaries), null, 2));
  console.error();
  console.error(
    'This failure means the platform business API is not proven as real automation evidence yet.'
  );
  console.error(
    'Fix the platform URL, token, signature, payload template, idempotency key, operation discovery input, or success response mapping, then rerun every failed smoke operation with a new safe test order.'
  );
  process.exitCode = 1;
}

main().catch((error) => {
  console.error('Platform business API real smoke failed before the backend call.');
  console.error(error instanceof Error ? redactString(error.message) : 'Unknown error');
  process.exitCode = 1;
});
