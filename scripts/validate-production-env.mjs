#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const envFile = process.argv[2] ?? process.env.PROD_ENV_FILE ?? '.env.production';
const useEffectiveProcessEnv = process.env.VALIDATE_PRODUCTION_ENV_EFFECTIVE === 'true';
const placeholderPattern = /^(change_me|replace_with|placeholder|your[-_]?)/i;
const weakValuePattern =
  /(change_me|replace_with|placeholder|your[-_]?domain|example\.(com|net|org)|localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1|\.test(?::|\/|$)|\.invalid(?::|\/|$))/i;
const localRuntimeAllowedKeys = new Set([
  'APPLE_WEB_CHECK_PROXY_SERVER',
  'APPLE_WEB_CHECK_SING_BOX_API_URL'
]);
const requiredKeys = [
  'NODE_ENV',
  'APP_PUBLIC_URL',
  'CORS_ORIGIN',
  'FIRST_RELEASE_MODE',
  'DATABASE_URL',
  'JWT_SECRET',
  'FIELD_ENCRYPTION_KEY',
  'HASH_SECRET',
  'MINIO_ROOT_USER',
  'MINIO_ROOT_PASSWORD',
  'MINIO_ACCESS_KEY',
  'MINIO_SECRET_KEY',
  'MINIO_BUCKET'
];
const optionalKeys = [
  'SEED_ADMIN_PASSWORD',
  'BACKUP_RETENTION_DAYS',
  'BACKUP_RETENTION_COUNT',
  'DOCKER_LOG_MAX_FILE',
  'DOCKER_LOG_MAX_SIZE',
  'APPLE_WEB_CHECK_GATEWAY_REGIONS',
  'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED',
  'APPLE_WEB_CHECK_PROCESS_ROLE',
  'APPLE_WEB_CHECK_WORKER_ENABLED',
  'APPLE_WEB_CHECK_PROXY_SERVER',
  'APPLE_WEB_CHECK_SING_BOX_API_URL',
  'APPLE_WEB_CHECK_IP_CHECK_URL',
  'APPLE_WEB_CHECK_SIGN_IN_URL',
  'APPLE_ACTION_WORKER_DISABLED',
  'APPLE_ACTION_WORKER_COMMAND',
  'APPLE_ACTION_WORKER_ARGS',
  'APPLE_ACTION_WORKER_STRICT',
  'APPLE_ACTION_WORKER_SIGN_IN_URL',
  'APPLE_ACTION_WORKER_CHECK_RENEWAL_URL',
  'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
  'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
  'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
  'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
  'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
  'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON',
  'ID_BUSINESS_V2_APPLE_WORKER_ENABLED',
  'ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS',
  'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP',
  'ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH',
  'ID_BUSINESS_V2_APPLE_WORKER_STALE_MS',
  'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
  'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT',
  'APPLE_BALANCE_WORKER_DISABLED',
  'APPLE_BALANCE_WORKER_COMMAND',
  'APPLE_BALANCE_WORKER_ARGS',
  'APPLE_BALANCE_WORKER_STRICT',
  'APPLE_BALANCE_WORKER_SIGN_IN_URL',
  'APPLE_BALANCE_WORKER_BALANCE_URL',
  'APPLE_GIFT_CARD_BALANCE_QUERY_URL',
  'FULL_AUTOMATION_SMOKE_INPUT_DIR'
];

function parseEnvFile(path) {
  const values = new Map();
  const content = readFileSync(path, 'utf8');

  for (const rawLine of content.split(/\n/)) {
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

function assertUrl(errors, key, value, { requireHttps = true } = {}) {
  try {
    const url = new URL(value);
    if (requireHttps && url.protocol !== 'https:') {
      errors.push(`${key} must use https:// in production`);
    }
  } catch {
    errors.push(`${key} must be a valid URL`);
  }
}

function assertSecret(errors, env, key, minLength) {
  const value = env.get(key) ?? '';

  if (!value) {
    errors.push(`${key} is required`);
    return;
  }

  if (placeholderPattern.test(value) || weakValuePattern.test(value)) {
    errors.push(`${key} contains placeholder or local-only value`);
  }

  if (value.length < minLength) {
    errors.push(`${key} must be at least ${minLength} characters`);
  }
}

function assertSupabaseDatabaseUrl(errors, value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== 'postgresql:') {
      errors.push('DATABASE_URL must use postgresql://');
    }
    if (!hostname.endsWith('.supabase.co') && !hostname.endsWith('.supabase.com')) {
      errors.push('DATABASE_URL must point to Supabase PostgreSQL');
    }
    if (!url.password) {
      errors.push('DATABASE_URL must include the Supabase database password');
    }
    if (url.searchParams.get('sslmode') !== 'require') {
      errors.push('DATABASE_URL must include sslmode=require');
    }
    if (/uperydhdwgzvakyskask/i.test(value)) {
      errors.push('DATABASE_URL must not point to the retired Supabase project');
    }
  } catch {
    errors.push('DATABASE_URL must be a valid PostgreSQL URL');
  }
}

function assertOptionalNonNegativeInteger(errors, env, key) {
  const value = env.get(key);
  if (value === undefined || value === '') return;
  if (!/^\d+$/.test(value)) {
    errors.push(`${key} must be a non-negative integer`);
  }
}

function assertOptionalPositiveInteger(errors, env, key) {
  const value = env.get(key);
  if (value === undefined || value === '') return;
  if (!/^[1-9]\d*$/.test(value)) {
    errors.push(`${key} must be a positive integer`);
  }
}

function assertOptionalDockerLogSize(errors, env, key) {
  const value = env.get(key);
  if (value === undefined || value === '') return;
  if (!/^\d+(k|m|g)$/i.test(value)) {
    errors.push(`${key} must use Docker size format, for example 20m`);
  }
}

function hasValue(env, key) {
  return typeof env.get(key) === 'string' && env.get(key).trim() !== '';
}

function assertOptionalUrl(errors, env, key, { requireHttps = false } = {}) {
  if (!hasValue(env, key)) return;
  assertUrl(errors, key, env.get(key), { requireHttps });
}

function assertOptionalAppleOfficialHttpsUrl(errors, env, key) {
  if (!hasValue(env, key)) return;
  try {
    const url = new URL(env.get(key));
    const hostname = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      (hostname !== 'apple.com' && !hostname.endsWith('.apple.com'))
    ) {
      errors.push(`${key} must point to an Apple official HTTPS URL`);
    }
  } catch {
    errors.push(`${key} must be a valid URL`);
  }
}

function assertOptionalSmokeInputDir(errors, env, key) {
  if (!hasValue(env, key)) return;

  const value = env.get(key).trim();
  if (weakValuePattern.test(value)) {
    errors.push(`${key} must be a production-safe secure directory`);
  }

  if (!path.isAbsolute(value)) {
    errors.push(`${key} must be an absolute secure directory path`);
  }

  const normalized = path.resolve(value);
  const normalizedCwd = path.resolve(process.cwd());
  const relativeToCwd = path.relative(normalizedCwd, normalized);
  if (
    relativeToCwd === '' ||
    (!relativeToCwd.startsWith('..') && !path.isAbsolute(relativeToCwd))
  ) {
    errors.push(`${key} must live outside the application repository`);
  }

  if (normalized === '/tmp' || normalized.startsWith('/tmp/')) {
    errors.push(`${key} must not use /tmp in production`);
  }

  if (normalized === '/var/tmp' || normalized.startsWith('/var/tmp/')) {
    errors.push(`${key} must not use /var/tmp in production`);
  }
}

function assertOptionalJsonStringArray(errors, env, key) {
  if (!hasValue(env, key)) return;
  try {
    const parsed = JSON.parse(env.get(key));
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) {
      throw new Error(`${key} must be a JSON string array`);
    }
  } catch {
    errors.push(`${key} must be a JSON string array`);
  }
}

function assertOptionalJsonObject(errors, env, key) {
  if (!hasValue(env, key)) return;
  try {
    const parsed = JSON.parse(env.get(key));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${key} must be a JSON object`);
    }
  } catch {
    errors.push(`${key} must be a JSON object`);
  }
}

function assertOptionalPositiveAmount(errors, env, key) {
  if (!hasValue(env, key)) return;
  const value = env.get(key).trim();
  const amount = Number(value);
  if (
    !/^\d+(\.\d{1,4})?$/.test(value) ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 1_000_000
  ) {
    errors.push(`${key} must be greater than 0, at most 1000000, with at most 4 decimals`);
  }
}

function assertOptionalEnum(errors, env, key, allowed) {
  if (!hasValue(env, key)) return;
  if (!allowed.includes(env.get(key))) {
    errors.push(`${key} must be one of ${allowed.join(', ')}`);
  }
}

function assertOptionalBoolean(errors, env, key) {
  assertOptionalEnum(errors, env, key, ['true', 'false']);
}

function assertFullAutoValue(errors, env, key) {
  if (!hasValue(env, key)) {
    errors.push(`FIRST_RELEASE_MODE=full_auto requires ${key}`);
  }
}

function assertFullAutoNotDisabled(errors, env, key) {
  if ((env.get(key) ?? '').trim() === 'true') {
    errors.push(`FIRST_RELEASE_MODE=full_auto requires ${key}=false`);
  }
}

function assertFullAutoEnv(errors, env) {
  const workerEnabled = (env.get('APPLE_WEB_CHECK_WORKER_ENABLED') ?? '').trim() === 'true';
  const dedicatedWorkerEnabled =
    (env.get('APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED') ?? '').trim() === 'true';
  const processRole = (env.get('APPLE_WEB_CHECK_PROCESS_ROLE') ?? 'api').trim();
  if (!workerEnabled && !dedicatedWorkerEnabled) {
    errors.push(
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_WORKER_ENABLED=true or APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true'
    );
  }

  if (dedicatedWorkerEnabled && workerEnabled && processRole !== 'dedicated_worker') {
    errors.push(
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true with APPLE_WEB_CHECK_WORKER_ENABLED=true requires APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker'
    );
  }

  if (processRole === 'dedicated_worker' && !workerEnabled) {
    errors.push(
      'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true'
    );
  }

  if (
    !hasValue(env, 'APPLE_WEB_CHECK_PROXY_SERVER') &&
    !hasValue(env, 'APPLE_WEB_CHECK_SING_BOX_API_URL')
  ) {
    errors.push(
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_PROXY_SERVER or APPLE_WEB_CHECK_SING_BOX_API_URL'
    );
  }

  assertFullAutoValue(errors, env, 'APPLE_WEB_CHECK_GATEWAY_REGIONS');
  assertFullAutoNotDisabled(errors, env, 'APPLE_ACTION_WORKER_DISABLED');
  assertFullAutoNotDisabled(errors, env, 'APPLE_BALANCE_WORKER_DISABLED');
  assertFullAutoValue(errors, env, 'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE');
  assertFullAutoValue(errors, env, 'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT');
}

function applyProcessEnvOverrides(env) {
  if (!useEffectiveProcessEnv) return;

  for (const key of [...requiredKeys, ...optionalKeys]) {
    if (process.env[key] !== undefined) {
      env.set(key, process.env[key]);
    }
  }
}

function main() {
  if (!existsSync(envFile)) {
    console.error(
      `Missing ${envFile}. Copy .env.production.example and fill real production values.`
    );
    process.exit(1);
  }

  const env = parseEnvFile(envFile);
  applyProcessEnvOverrides(env);
  const errors = [];

  for (const key of requiredKeys) {
    if (!env.has(key) || env.get(key) === '') {
      errors.push(`${key} is required`);
    }
  }

  if (env.get('NODE_ENV') !== 'production') {
    errors.push('NODE_ENV must be production');
  }

  const releaseMode = env.get('FIRST_RELEASE_MODE');
  if (env.has('FIRST_RELEASE_MODE')) {
    if (releaseMode !== 'semi_auto' && releaseMode !== 'full_auto') {
      errors.push('FIRST_RELEASE_MODE must be semi_auto or full_auto');
    }
  }

  if (env.has('APP_PUBLIC_URL')) {
    assertUrl(errors, 'APP_PUBLIC_URL', env.get('APP_PUBLIC_URL'));
  }

  if (env.has('CORS_ORIGIN')) {
    for (const origin of env.get('CORS_ORIGIN').split(',')) {
      if (origin.trim()) {
        assertUrl(errors, 'CORS_ORIGIN', origin.trim());
      }
    }
  }

  if (env.has('DATABASE_URL')) {
    assertSupabaseDatabaseUrl(errors, env.get('DATABASE_URL'));
  }
  assertSecret(errors, env, 'JWT_SECRET', 32);
  assertSecret(errors, env, 'FIELD_ENCRYPTION_KEY', 32);
  assertSecret(errors, env, 'HASH_SECRET', 32);
  assertSecret(errors, env, 'MINIO_ROOT_PASSWORD', 16);
  assertSecret(errors, env, 'MINIO_SECRET_KEY', 16);

  if (env.has('SEED_ADMIN_PASSWORD') && env.get('SEED_ADMIN_PASSWORD')) {
    assertSecret(errors, env, 'SEED_ADMIN_PASSWORD', 12);
  }

  assertOptionalNonNegativeInteger(errors, env, 'BACKUP_RETENTION_DAYS');
  assertOptionalNonNegativeInteger(errors, env, 'BACKUP_RETENTION_COUNT');
  assertOptionalNonNegativeInteger(errors, env, 'DOCKER_LOG_MAX_FILE');
  assertOptionalDockerLogSize(errors, env, 'DOCKER_LOG_MAX_SIZE');
  assertOptionalUrl(errors, env, 'APPLE_WEB_CHECK_PROXY_SERVER');
  assertOptionalUrl(errors, env, 'APPLE_WEB_CHECK_SING_BOX_API_URL');
  assertOptionalUrl(errors, env, 'APPLE_WEB_CHECK_IP_CHECK_URL');
  assertOptionalAppleOfficialHttpsUrl(errors, env, 'APPLE_WEB_CHECK_SIGN_IN_URL');
  assertOptionalAppleOfficialHttpsUrl(errors, env, 'APPLE_ACTION_WORKER_SIGN_IN_URL');
  assertOptionalAppleOfficialHttpsUrl(errors, env, 'APPLE_ACTION_WORKER_CHECK_RENEWAL_URL');
  assertOptionalAppleOfficialHttpsUrl(errors, env, 'APPLE_BALANCE_WORKER_SIGN_IN_URL');
  assertOptionalAppleOfficialHttpsUrl(errors, env, 'APPLE_BALANCE_WORKER_BALANCE_URL');
  assertOptionalAppleOfficialHttpsUrl(errors, env, 'APPLE_GIFT_CARD_BALANCE_QUERY_URL');
  assertOptionalSmokeInputDir(errors, env, 'FULL_AUTOMATION_SMOKE_INPUT_DIR');
  assertOptionalEnum(errors, env, 'APPLE_WEB_CHECK_PROCESS_ROLE', ['api', 'dedicated_worker']);
  assertOptionalBoolean(errors, env, 'APPLE_ACTION_WORKER_DISABLED');
  assertOptionalBoolean(errors, env, 'APPLE_ACTION_WORKER_STRICT');
  assertOptionalBoolean(errors, env, 'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES');
  assertOptionalBoolean(errors, env, 'APPLE_BALANCE_WORKER_DISABLED');
  assertOptionalBoolean(errors, env, 'APPLE_BALANCE_WORKER_STRICT');
  assertOptionalJsonStringArray(errors, env, 'APPLE_ACTION_WORKER_ARGS');
  assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON');
  assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON');
  assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON');
  assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON');
  assertOptionalJsonObject(errors, env, 'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON');
  assertOptionalBoolean(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_ENABLED');
  assertOptionalBoolean(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP');
  assertOptionalPositiveInteger(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS');
  assertOptionalPositiveInteger(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH');
  assertOptionalPositiveInteger(errors, env, 'ID_BUSINESS_V2_APPLE_WORKER_STALE_MS');
  assertOptionalPositiveAmount(errors, env, 'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE');
  assertOptionalPositiveAmount(errors, env, 'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT');
  assertOptionalJsonStringArray(errors, env, 'APPLE_BALANCE_WORKER_ARGS');

  if (releaseMode === 'full_auto') {
    assertFullAutoEnv(errors, env);
  }

  for (const [key, value] of env.entries()) {
    if (value && weakValuePattern.test(value) && !localRuntimeAllowedKeys.has(key)) {
      errors.push(`${key} contains placeholder or local-only value`);
    }
  }

  if (errors.length) {
    console.error(
      `Production env check failed for ${envFile}${useEffectiveProcessEnv ? ' using effective process env overrides' : ''}:`
    );
    for (const error of [...new Set(errors)]) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }

  console.log(
    `Production env check passed for ${envFile}${useEffectiveProcessEnv ? ' using effective process env overrides' : ''}.`
  );
}

main();
