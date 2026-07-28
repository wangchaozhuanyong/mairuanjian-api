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
const defaultSmokeInputName = 'platform-oauth-refresh-smoke.json';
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
    normalizeString(process.env.PLATFORM_OAUTH_REFRESH_SMOKE_INPUT) ??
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
      `input file not found: ${inputFile}. Pass --input /secure/platform-oauth-refresh-smoke.json, set PLATFORM_OAUTH_REFRESH_SMOKE_INPUT, or set FULL_AUTOMATION_SMOKE_INPUT_DIR to the secure directory containing ${defaultSmokeInputName}.`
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

function getBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true) return true;
  if (value === false) return false;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  }
  throw new Error(`expected boolean value, got ${JSON.stringify(value)}`);
}

function getNumber(value, fallback, field) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${field} must be a positive number`);
  }
  return parsed;
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function redactString(value) {
  return String(value)
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer ***')
    .replace(
      /([?&](?:token|access_token|refresh_token|secret|password|api_key)=)[^&#\s]+/gi,
      '$1***'
    )
    .replace(/\b(sk|pk|pat|ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]+\b/g, '$1_***')
    .replace(/\b[A-Za-z0-9._%+-]{2,}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (email) => {
      const [name, domain] = email.split('@');
      return `${name.slice(0, 2)}***@${domain}`;
    })
    .replace(/\b\d{6,}\b/g, (digits) => `${digits.slice(0, 2)}***${digits.slice(-2)}`);
}

function redactValue(value, key = '') {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (sensitiveKeyPattern.test(key)) return value ? '***' : value;
    return redactString(value);
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redactValue(item, key));
  const output = {};
  for (const [entryKey, entryValue] of Object.entries(value)) {
    output[entryKey] = sensitiveKeyPattern.test(entryKey)
      ? '***'
      : redactValue(entryValue, entryKey);
  }
  return output;
}

function unwrapApiResponse(raw) {
  const record = toRecord(raw);
  if (!record) return raw;
  if ('data' in record) return record.data;
  return raw;
}

async function readResponseJson(response) {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text };
  }
}

function buildConfig(input) {
  const adminApiBaseUrl = normalizeBaseUrl(
    getRequiredString(input, 'adminApiBaseUrl', 'ADMIN_API_BASE_URL')
  );
  const adminBearerToken = getRequiredString(input, 'adminBearerToken', 'ADMIN_BEARER_TOKEN');
  const platform = getRequiredString(input, 'platform', 'PLATFORM_OAUTH_REFRESH_SMOKE_PLATFORM');
  const requireRefreshToken = getBoolean(
    input.requireRefreshToken ?? process.env.PLATFORM_OAUTH_REFRESH_SMOKE_REQUIRE_REFRESH_TOKEN,
    false
  );
  const requireFutureExpiry = getBoolean(
    input.requireFutureExpiry ?? process.env.PLATFORM_OAUTH_REFRESH_SMOKE_REQUIRE_FUTURE_EXPIRY,
    true
  );
  const timeoutMs = getNumber(input.timeoutMs, 60_000, 'timeoutMs');
  return {
    adminApiBaseUrl,
    adminBearerToken,
    platform,
    requireRefreshToken,
    requireFutureExpiry,
    timeoutMs
  };
}

function validateRefreshResult(result, config) {
  const failures = [];
  const record = toRecord(result);
  if (!record) {
    return ['admin API response data must be an object'];
  }

  if (normalizeString(record.platform) !== config.platform) {
    failures.push(
      `platform mismatch: expected ${config.platform}, got ${normalizeString(record.platform) ?? '<missing>'}`
    );
  }
  if (record.status !== 'refreshed') {
    failures.push(`status must be refreshed, got ${String(record.status ?? '<missing>')}`);
  }
  if (record.tokenRefreshed !== true) {
    failures.push('tokenRefreshed must be true');
  }

  const log = toRecord(record.log);
  const metadata = toRecord(log?.metadata) ?? {};
  const requestCount = toNumber(log?.requestCount) ?? 0;
  if (!log) {
    failures.push('log must be present');
  } else {
    if (log.status !== 'success') failures.push('log.status must be success');
    if (log.syncType !== 'oauth_token_refresh') {
      failures.push('log.syncType must be oauth_token_refresh');
    }
    if (requestCount <= 0) failures.push('log.requestCount must be greater than 0');
    if (metadata.action !== 'oauth_token_refresh') {
      failures.push('log.metadata.action must be oauth_token_refresh');
    }
    if (metadata.externalRequestSent !== true) {
      failures.push('log.metadata.externalRequestSent must be true');
    }
    if (!normalizeString(metadata.oauthRefreshConfigFingerprint)) {
      failures.push('log.metadata.oauthRefreshConfigFingerprint is required');
    }
    if (!normalizeString(metadata.accessTokenTail)) {
      failures.push('log.metadata.accessTokenTail is required');
    }
  }

  const authorization = toRecord(record.authorization);
  if (!authorization) {
    failures.push('authorization summary is required');
    return failures;
  }
  if (authorization.hasAccessToken !== true) {
    failures.push('authorization.hasAccessToken must be true after refresh');
  }
  if (!normalizeString(authorization.accessTokenTail)) {
    failures.push('authorization.accessTokenTail is required after refresh');
  }
  if (config.requireRefreshToken && authorization.hasRefreshToken !== true) {
    failures.push('authorization.hasRefreshToken must be true when requireRefreshToken=true');
  }
  if (config.requireRefreshToken && !normalizeString(authorization.refreshTokenTail)) {
    failures.push('authorization.refreshTokenTail is required when requireRefreshToken=true');
  }
  const tokenExpiresAt = normalizeString(authorization.tokenExpiresAt);
  if (config.requireFutureExpiry) {
    if (!tokenExpiresAt) {
      failures.push('authorization.tokenExpiresAt is required when requireFutureExpiry=true');
    } else {
      const expiresAt = Date.parse(tokenExpiresAt);
      if (!Number.isFinite(expiresAt)) {
        failures.push(`authorization.tokenExpiresAt is invalid: ${tokenExpiresAt}`);
      } else if (expiresAt <= Date.now()) {
        failures.push(`authorization.tokenExpiresAt is not in the future: ${tokenExpiresAt}`);
      }
    }
    const logTokenExpiresAt = normalizeString(metadata.tokenExpiresAt);
    if (!logTokenExpiresAt) {
      failures.push('log.metadata.tokenExpiresAt is required when requireFutureExpiry=true');
    } else {
      const expiresAt = Date.parse(logTokenExpiresAt);
      if (!Number.isFinite(expiresAt)) {
        failures.push(`log.metadata.tokenExpiresAt is invalid: ${logTokenExpiresAt}`);
      } else if (expiresAt <= Date.now()) {
        failures.push(`log.metadata.tokenExpiresAt is not in the future: ${logTokenExpiresAt}`);
      }
    }
  }

  return failures;
}

async function runRefresh(config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  const endpoint = `${config.adminApiBaseUrl}/ops/platforms/${encodeURIComponent(
    config.platform
  )}/oauth/refresh`;
  const startedAt = Date.now();
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${config.adminBearerToken}`
      },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }

  const raw = await readResponseJson(response);
  const data = unwrapApiResponse(raw);
  return {
    httpStatus: response.status,
    ok: response.ok,
    latencyMs: Date.now() - startedAt,
    data
  };
}

async function main() {
  loadReleaseEnv();
  const { inputFile, input } = loadInput();
  assertNoPlaceholderSmokeInput(input, 'Platform OAuth refresh smoke');
  const config = buildConfig(input);

  console.log('Platform OAuth refresh smoke');
  console.log('============================');
  console.log(`Input: ${inputFile}`);
  console.log(
    'Mode: real backend smoke. This can refresh the configured platform token, write platform_sync_logs/audit_logs, and call the configured external OAuth token endpoint.'
  );
  console.log(
    'No Apple account, redeem code, platform order, Telegram message, git commit, or deployment is changed.'
  );
  console.log('Env precedence: inherited process env > .env.production > .env.');
  for (const report of envLoadReports) {
    console.log(
      `Loaded ${report.path}: ${report.appliedCount}/${report.keyCount} keys applied${
        report.preservedInheritedCount
          ? `, ${report.preservedInheritedCount} inherited keys preserved`
          : ''
      }`
    );
  }
  console.log(`Platform: ${config.platform}`);
  console.log(`Require refresh token after refresh: ${config.requireRefreshToken ? 'yes' : 'no'}`);
  console.log(`Require future token expiry: ${config.requireFutureExpiry ? 'yes' : 'no'}`);

  let result;
  try {
    result = await runRefresh(config);
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? `request timed out after ${config.timeoutMs} ms`
        : error instanceof Error && error.message
          ? error.message
          : 'request failed';
    console.error(`\nFAIL: ${redactString(message)}`);
    process.exitCode = 1;
    return;
  }

  const failures = [];
  if (!result.ok) {
    failures.push(`admin API returned HTTP ${result.httpStatus}`);
  }
  failures.push(...validateRefreshResult(result.data, config));

  const sanitized = redactValue({
    httpStatus: result.httpStatus,
    latencyMs: result.latencyMs,
    data: result.data
  });

  if (failures.length) {
    console.error('\nPlatform OAuth refresh smoke failed.');
    for (const failure of failures) {
      console.error(`- ${redactString(failure)}`);
    }
    console.error('\nResponse summary:');
    console.error(JSON.stringify(sanitized, null, 2));
    console.error(
      '\nFix the platform token URL, app credentials, refresh token, callback/token exchange config, or network access. Placeholder URLs and request-before-HTTP failures must stay failed; do not mark OAuth refresh ready from authorization_config or oauth_callback logs.'
    );
    process.exitCode = 1;
    return;
  }

  console.log('\nPlatform OAuth refresh smoke passed.');
  console.log(JSON.stringify(sanitized, null, 2));
  console.log(
    '\nNext: run npm run automation:evidence-status:strict from a network that can read production DB so oauth_token_refresh evidence is evaluated together with platform business API evidence.'
  );
}

main().catch((error) => {
  console.error(
    redactString(error instanceof Error && error.message ? error.message : String(error))
  );
  process.exitCode = 1;
});
