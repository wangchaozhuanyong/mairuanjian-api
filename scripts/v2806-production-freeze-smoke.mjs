#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoPlaceholderSmokeInput } from './smoke-input-guard.mjs';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const allowLocal = args.includes('--allow-local');
const defaultInputPath = '/secure/v2806-production-freeze-smoke.json';
const nonexistentV2CustomerId = '00000000-0000-0000-0000-000000000000';
const sensitiveKeyPattern = /(authorization|cookie|token|secret|password|credential|api[_-]?key)/i;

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

function toRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function isPathInside(parent, candidate) {
  return candidate === parent || candidate.startsWith(`${parent}${sep}`);
}

function loadSecureInput() {
  const configuredPath =
    normalizeString(getArgValue('--input')) ??
    normalizeString(process.env.V2806_PRODUCTION_FREEZE_SMOKE_INPUT) ??
    defaultInputPath;
  if (!isAbsolute(configuredPath)) {
    throw new Error('V2806 production freeze smoke input must use an absolute path');
  }
  if (!existsSync(configuredPath)) {
    throw new Error(
      `V2806 production freeze smoke input is missing. Create ${defaultInputPath} from the repository example and pass it with --input.`
    );
  }
  const inputPath = realpathSync(configuredPath);
  if (
    isPathInside(rootDir, inputPath) ||
    isPathInside('/tmp', inputPath) ||
    isPathInside('/var/tmp', inputPath)
  ) {
    throw new Error(
      'V2806 production freeze smoke input must stay outside the repository and temporary directories'
    );
  }
  const inputStat = statSync(inputPath);
  if (!inputStat.isFile()) throw new Error('V2806 production freeze smoke input must be a file');
  if ((inputStat.mode & 0o077) !== 0) {
    throw new Error('V2806 production freeze smoke input permissions must be 0600');
  }

  let input;
  try {
    input = toRecord(JSON.parse(readFileSync(inputPath, 'utf8')));
  } catch (error) {
    throw new Error(
      `V2806 production freeze smoke input must be valid JSON: ${
        error instanceof Error ? error.message : 'invalid JSON'
      }`,
      { cause: error }
    );
  }
  if (!input) throw new Error('V2806 production freeze smoke input root must be a JSON object');
  assertNoPlaceholderSmokeInput(input, 'V2806 production freeze smoke');
  return { input, inputPath };
}

function getRequiredString(input, key) {
  const value = normalizeString(input[key]);
  if (!value) throw new Error(`${key} is required`);
  return value;
}

function normalizeConfig(input) {
  const adminApiBaseUrl = getRequiredString(input, 'adminApiBaseUrl').replace(/\/+$/, '');
  const expectedHost = getRequiredString(input, 'expectedHost').toLowerCase();
  const adminBearerToken = getRequiredString(input, 'adminBearerToken');
  const expectedFrozenAt = getRequiredString(input, 'expectedFrozenAt');
  const parsedFrozenAt = new Date(expectedFrozenAt);
  if (Number.isNaN(parsedFrozenAt.getTime())) {
    throw new Error('expectedFrozenAt must be a valid ISO date-time');
  }

  let apiUrl;
  try {
    apiUrl = new URL(adminApiBaseUrl);
  } catch {
    throw new Error('adminApiBaseUrl must be a valid URL');
  }
  if (apiUrl.search || apiUrl.hash) {
    throw new Error('adminApiBaseUrl must not contain query parameters or fragments');
  }
  const localHost = ['127.0.0.1', 'localhost', '::1'].includes(apiUrl.hostname);
  if (apiUrl.protocol !== 'https:' && !(allowLocal && localHost && apiUrl.protocol === 'http:')) {
    throw new Error('adminApiBaseUrl must use HTTPS for production verification');
  }
  if (apiUrl.hostname.toLowerCase() !== expectedHost) {
    throw new Error('adminApiBaseUrl host does not match expectedHost');
  }
  if (!adminApiBaseUrl.endsWith('/api')) {
    throw new Error('adminApiBaseUrl must end with /api');
  }

  return {
    adminApiBaseUrl,
    expectedHost,
    adminBearerToken,
    expectedFrozenAt: parsedFrozenAt.toISOString()
  };
}

function redactValue(value, key = '', depth = 0) {
  if (sensitiveKeyPattern.test(key)) return '[REDACTED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
      .replace(/postgres(?:ql)?:\/\/[^@\s]+@/gi, 'postgresql://***:***@');
  }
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

async function request(config, method, path, body) {
  const url = `${config.adminApiBaseUrl}/${path.replace(/^\/+/, '')}`;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${config.adminBearerToken}`,
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  return {
    method,
    path,
    status: response.status,
    errorCode: normalizeString(payload?.errorCode),
    frozenAt: normalizeString(payload?.details?.frozenAt)
  };
}

function assertStatus(result, status, label) {
  if (result.status !== status) {
    throw new Error(`${label} returned ${result.status}; expected ${status}`);
  }
}

function assertLegacyFreeze(result, expectedFrozenAt, label) {
  assertStatus(result, 423, label);
  if (result.errorCode !== 'LEGACY_BUSINESS_READ_ONLY') {
    throw new Error(`${label} did not return LEGACY_BUSINESS_READ_ONLY`);
  }
  if (!result.frozenAt || Number.isNaN(new Date(result.frozenAt).getTime())) {
    throw new Error(`${label} did not return a valid production freeze timestamp`);
  }
  if (new Date(result.frozenAt).toISOString() !== expectedFrozenAt) {
    throw new Error(`${label} freeze timestamp does not match expectedFrozenAt`);
  }
}

async function runSmoke(config) {
  const oldRead = await request(config, 'GET', 'apple/accounts?page=1&pageSize=1');
  assertStatus(oldRead, 200, 'Legacy Apple account read');

  const oldWrites = [];
  for (const [path, label] of [
    ['apple/accounts', 'Legacy Apple account create'],
    ['source-platforms', 'Legacy source platform create'],
    ['codes/services', 'Legacy code service create']
  ]) {
    const result = await request(config, 'POST', path, {});
    assertLegacyFreeze(result, config.expectedFrozenAt, label);
    oldWrites.push(result);
  }

  const v2Read = await request(config, 'GET', 'id-business-v2/customers?page=1&pageSize=1');
  assertStatus(v2Read, 200, 'V2 customer read');

  const v2SafeWriteProbe = await request(
    config,
    'DELETE',
    `id-business-v2/customers/${nonexistentV2CustomerId}`
  );
  assertStatus(v2SafeWriteProbe, 404, 'V2 nonexistent customer delete');
  if (v2SafeWriteProbe.errorCode === 'LEGACY_BUSINESS_READ_ONLY') {
    throw new Error('V2 write route was incorrectly blocked by the legacy archive interceptor');
  }

  const sharedRead = await request(config, 'GET', 'users?page=1&pageSize=1');
  assertStatus(sharedRead, 200, 'Shared user read');

  return {
    ok: true,
    mode: allowLocal
      ? 'local_v2806_freeze_http_verification'
      : 'production_v2806_freeze_http_verification',
    checkedAt: new Date().toISOString(),
    expectedHost: config.expectedHost,
    expectedFrozenAt: config.expectedFrozenAt,
    noBusinessRowsCreatedOrDeleted: true,
    checks: [oldRead, ...oldWrites, v2Read, v2SafeWriteProbe, sharedRead],
    oldReadPassed: true,
    legacyWritesBlocked: oldWrites.length,
    v2ReadPassed: true,
    v2WriteRouteNotArchived: true,
    sharedReadPassed: true
  };
}

function printResult(result) {
  if (jsonMode) {
    console.log(JSON.stringify(redactValue(result), null, 2));
    return;
  }
  console.log('V2806 production freeze HTTP verification');
  console.log('=========================================');
  console.log(`Mode: ${result.mode}`);
  console.log(`Legacy writes blocked: ${result.legacyWritesBlocked}/3`);
  console.log(`V2 write route not archived: ${result.v2WriteRouteNotArchived ? 'yes' : 'no'}`);
  console.log(`Shared read passed: ${result.sharedReadPassed ? 'yes' : 'no'}`);
  console.log(`Freeze timestamp: ${result.expectedFrozenAt}`);
}

try {
  const { input } = loadSecureInput();
  const config = normalizeConfig(input);
  const result = await runSmoke(config);
  printResult(result);
} catch (error) {
  const failure = redactValue({
    ok: false,
    mode: allowLocal
      ? 'local_v2806_freeze_http_verification'
      : 'production_v2806_freeze_http_verification',
    checkedAt: new Date().toISOString(),
    v2806Complete: false,
    errorCode: error?.code || 'V2806_PRODUCTION_FREEZE_SMOKE_FAILED',
    message: error instanceof Error ? error.message : 'Unknown verification failure'
  });
  if (jsonMode) console.log(JSON.stringify(failure, null, 2));
  else {
    console.error('V2806 production freeze HTTP verification failed.');
    console.error(failure.message);
  }
  process.exitCode = 1;
}
