type RuntimeEnv = 'development' | 'test' | 'production';

interface RawEnv {
  NODE_ENV?: string;
  APP_PORT?: string;
  APP_PUBLIC_URL?: string;
  CORS_ORIGIN?: string;
  DATABASE_URL?: string;
  FIRST_RELEASE_MODE?: string;
  LEGACY_BUSINESS_READ_ONLY?: string;
  LEGACY_BUSINESS_FROZEN_AT?: string;
  JWT_SECRET?: string;
  FIELD_ENCRYPTION_KEY?: string;
  HASH_SECRET?: string;
  AUTH_PROVIDER?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_EDGE_FUNCTION?: string;
  APPLE_OFFICIAL_PRICE_POLL_ENABLED?: string;
  APPLE_OFFICIAL_PRICE_POLL_INTERVAL_MS?: string;
  APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP?: string;
  APPLE_OFFICIAL_PRICE_POLL_BOOTSTRAP_PROVIDERS?: string;
  APPLE_WEB_CHECK_GATEWAY_REGIONS?: string;
  APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED?: string;
  APPLE_WEB_CHECK_PROCESS_ROLE?: string;
  APPLE_WEB_CHECK_WORKER_ENABLED?: string;
  APPLE_WEB_CHECK_WORKER_INTERVAL_MS?: string;
  APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP?: string;
  APPLE_WEB_CHECK_WORKER_MAX_BATCH?: string;
  APPLE_WEB_CHECK_TIMEOUT_MS?: string;
  APPLE_WEB_CHECK_HEADLESS?: string;
  APPLE_WEB_CHECK_SESSION_DIR?: string;
  APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS?: string;
  APPLE_WEB_CHECK_PROXY_SERVER?: string;
  APPLE_WEB_CHECK_SING_BOX_API_URL?: string;
  APPLE_WEB_CHECK_SING_BOX_SELECTOR?: string;
  APPLE_WEB_CHECK_SING_BOX_API_SECRET?: string;
  APPLE_WEB_CHECK_IP_CHECK_URL?: string;
  APPLE_WEB_CHECK_EXPECTED_COUNTRY?: string;
  APPLE_WEB_CHECK_SIGN_IN_URL?: string;
  APPLE_ACTION_WORKER_DISABLED?: string;
  APPLE_ACTION_WORKER_COMMAND?: string;
  APPLE_ACTION_WORKER_ARGS?: string;
  APPLE_ACTION_WORKER_TIMEOUT_MS?: string;
  APPLE_ACTION_WORKER_STRICT?: string;
  APPLE_ACTION_WORKER_SIGN_IN_URL?: string;
  APPLE_ACTION_WORKER_CHECK_RENEWAL_URL?: string;
  APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES?: string;
  APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON?: string;
  APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON?: string;
  APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON?: string;
  APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON?: string;
  APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON?: string;
  ID_BUSINESS_V2_APPLE_WORKER_ENABLED?: string;
  ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS?: string;
  ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP?: string;
  ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH?: string;
  ID_BUSINESS_V2_APPLE_WORKER_STALE_MS?: string;
  ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE?: string;
  ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT?: string;
  ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED?: string;
  ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS?: string;
  ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP?: string;
  ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS?: string;
  ID_BUSINESS_V2_FREE_MANUAL_MODE?: string;
  ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET?: string;
  APPLE_BALANCE_WORKER_DISABLED?: string;
  APPLE_BALANCE_WORKER_COMMAND?: string;
  APPLE_BALANCE_WORKER_ARGS?: string;
  APPLE_BALANCE_WORKER_TIMEOUT_MS?: string;
  APPLE_BALANCE_WORKER_STRICT?: string;
  APPLE_BALANCE_WORKER_SIGN_IN_URL?: string;
  APPLE_BALANCE_WORKER_BALANCE_URL?: string;
  APPLE_GIFT_CARD_OCR_ENABLED?: string;
  APPLE_GIFT_CARD_OCR_TESSERACT_PATH?: string;
  APPLE_GIFT_CARD_OCR_LANG?: string;
  APPLE_GIFT_CARD_OCR_TIMEOUT_MS?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_COMMAND?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_ARGS?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_TIMEOUT_MS?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_URL?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_HEADLESS?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_PROXY_SERVER?: string;
  APPLE_GIFT_CARD_BALANCE_QUERY_SESSION_DIR?: string;
  FULL_AUTOMATION_SMOKE_INPUT_DIR?: string;
}

const productionUnsafeValuePattern =
  /(change_me|replace_with|placeholder|your[-_]?domain|example\.(com|net|org)|localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|::1|\.test(?::|\/|$)|\.invalid(?::|\/|$))/i;

function assertUrl(name: string, value: string) {
  try {
    new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }
}

function assertAppleOfficialHttpsUrl(name: string, value: string | undefined) {
  if (typeof value !== 'string' || !value.trim()) return;
  const checkedValue = value.trim();
  try {
    const url = new URL(checkedValue);
    const hostname = url.hostname.toLowerCase();
    if (
      url.protocol !== 'https:' ||
      (hostname !== 'apple.com' && !hostname.endsWith('.apple.com'))
    ) {
      throw new Error(`${name} must point to an Apple official HTTPS URL`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('Apple official HTTPS URL')) {
      throw error;
    }
    throw new Error(`${name} must be a valid URL`, { cause: error });
  }
}

function assertNotPlaceholder(name: string, value: string | undefined, env: RuntimeEnv) {
  if (env !== 'production') {
    return;
  }

  if (!value || productionUnsafeValuePattern.test(value)) {
    throw new Error(`${name} must be configured with a production-safe value`);
  }
}

function assertProductionSmokeInputDir(name: string, value: string | undefined, env: RuntimeEnv) {
  if (env !== 'production' || !hasValue(value)) return;

  const checkedValue = value!.trim();
  if (productionUnsafeValuePattern.test(checkedValue)) {
    throw new Error(`${name} must be configured with a production-safe secure directory`);
  }

  if (!checkedValue.startsWith('/')) {
    throw new Error(`${name} must be an absolute secure directory path in production`);
  }

  const normalized = checkedValue.replace(/\/+$/, '') || '/';
  const segments = normalized.split('/').filter(Boolean);
  if (segments.includes('..')) {
    throw new Error(`${name} must not contain parent-directory traversal`);
  }

  const normalizedCwd = process.cwd().replace(/\/+$/, '');
  if (
    normalizedCwd &&
    (normalized === normalizedCwd || normalized.startsWith(`${normalizedCwd}/`))
  ) {
    throw new Error(`${name} must live outside the application repository`);
  }

  if (
    normalized === '/tmp' ||
    normalized.startsWith('/tmp/') ||
    normalized === '/var/tmp' ||
    normalized.startsWith('/var/tmp/')
  ) {
    throw new Error(`${name} must not use a temporary directory in production`);
  }
}

function assertProductionPublicUrl(name: string, value: string, env: RuntimeEnv) {
  assertUrl(name, value);
  if (env !== 'production') return;

  const url = new URL(value);
  if (url.protocol !== 'https:') {
    throw new Error(`${name} must use https:// in production`);
  }

  if (productionUnsafeValuePattern.test(value)) {
    throw new Error(`${name} must be configured with a production-safe value`);
  }
}

function assertBooleanString(name: string, value: string | undefined) {
  if (value === undefined || value === '') return;
  if (value !== 'true' && value !== 'false') {
    throw new Error(`${name} must be true or false`);
  }
}

function assertJsonObjectString(name: string, value: string | undefined) {
  if (value === undefined || value === '') return;
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${name} must be a JSON object`);
  }
}

function assertOptionalPositiveAmount(name: string, value: string | undefined) {
  if (!hasValue(value)) return;
  const normalized = value!.trim();
  if (!/^\d+(\.\d{1,4})?$/.test(normalized)) {
    throw new Error(`${name} must be a positive amount with at most 4 decimal places`);
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    throw new Error(`${name} must be greater than 0 and at most 1000000`);
  }
}

function assertOptionalSecret(name: string, value: string | undefined) {
  if (!hasValue(value)) return;
  if (value!.trim().length < 32) {
    throw new Error(`${name} must contain at least 32 characters`);
  }
}

function assertEnumString(name: string, value: string | undefined, allowed: string[]) {
  if (value === undefined || value === '') return;
  if (!allowed.includes(value)) {
    throw new Error(`${name} must be one of ${allowed.join(', ')}`);
  }
}

function hasValue(value: string | undefined) {
  return typeof value === 'string' && value.trim() !== '';
}

function assertFullAutoRequired(name: string, value: string | undefined) {
  if (!hasValue(value)) {
    throw new Error(`FIRST_RELEASE_MODE=full_auto requires ${name}`);
  }
}

function assertFullAutoNotDisabled(name: string, value: string | undefined) {
  if (value === 'true') {
    throw new Error(`FIRST_RELEASE_MODE=full_auto requires ${name}=false`);
  }
}

function assertFullAutoProductionConfig(
  config: RawEnv,
  nodeEnv: RuntimeEnv,
  firstReleaseMode: string
) {
  if (nodeEnv !== 'production' || firstReleaseMode !== 'full_auto') return;

  const workerEnabled = config.APPLE_WEB_CHECK_WORKER_ENABLED === 'true';
  const dedicatedWorkerEnabled = config.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED === 'true';
  const processRole = config.APPLE_WEB_CHECK_PROCESS_ROLE ?? 'api';
  if (!workerEnabled && !dedicatedWorkerEnabled) {
    throw new Error(
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_WORKER_ENABLED=true or APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true'
    );
  }

  if (dedicatedWorkerEnabled && workerEnabled && processRole !== 'dedicated_worker') {
    throw new Error(
      'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED=true with APPLE_WEB_CHECK_WORKER_ENABLED=true requires APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker'
    );
  }

  if (processRole === 'dedicated_worker' && !workerEnabled) {
    throw new Error(
      'APPLE_WEB_CHECK_PROCESS_ROLE=dedicated_worker requires APPLE_WEB_CHECK_WORKER_ENABLED=true'
    );
  }

  if (
    !hasValue(config.APPLE_WEB_CHECK_PROXY_SERVER) &&
    !hasValue(config.APPLE_WEB_CHECK_SING_BOX_API_URL)
  ) {
    throw new Error(
      'FIRST_RELEASE_MODE=full_auto requires APPLE_WEB_CHECK_PROXY_SERVER or APPLE_WEB_CHECK_SING_BOX_API_URL'
    );
  }

  assertFullAutoRequired('APPLE_WEB_CHECK_GATEWAY_REGIONS', config.APPLE_WEB_CHECK_GATEWAY_REGIONS);
  assertFullAutoNotDisabled('APPLE_ACTION_WORKER_DISABLED', config.APPLE_ACTION_WORKER_DISABLED);
  assertFullAutoNotDisabled('APPLE_BALANCE_WORKER_DISABLED', config.APPLE_BALANCE_WORKER_DISABLED);
  assertFullAutoRequired(
    'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
    config.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE
  );
  assertFullAutoRequired(
    'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT',
    config.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT
  );
}

export function validateEnv(config: RawEnv) {
  const nodeEnv = (config.NODE_ENV ?? 'development') as RuntimeEnv;
  const allowedEnvs: RuntimeEnv[] = ['development', 'test', 'production'];

  if (!allowedEnvs.includes(nodeEnv)) {
    throw new Error('NODE_ENV must be one of development, test, production');
  }

  const appPort = Number(config.APP_PORT ?? 3000);
  if (!Number.isInteger(appPort) || appPort <= 0 || appPort > 65535) {
    throw new Error('APP_PORT must be a valid TCP port');
  }

  if (nodeEnv === 'production' && !config.CORS_ORIGIN) {
    throw new Error('CORS_ORIGIN is required in production');
  }

  if (config.APP_PUBLIC_URL) {
    assertProductionPublicUrl('APP_PUBLIC_URL', config.APP_PUBLIC_URL, nodeEnv);
  }

  if (config.CORS_ORIGIN) {
    for (const origin of config.CORS_ORIGIN.split(',').map((item) => item.trim())) {
      if (origin) {
        assertProductionPublicUrl('CORS_ORIGIN', origin, nodeEnv);
      }
    }
  }

  if (nodeEnv === 'production' && !config.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production');
  }

  if (config.DATABASE_URL && !config.DATABASE_URL.startsWith('postgresql://')) {
    throw new Error('DATABASE_URL must use postgresql://');
  }

  if (nodeEnv === 'production' && !config.FIRST_RELEASE_MODE) {
    throw new Error('FIRST_RELEASE_MODE is required in production');
  }

  const firstReleaseMode = config.FIRST_RELEASE_MODE ?? 'semi_auto';
  if (firstReleaseMode !== 'semi_auto' && firstReleaseMode !== 'full_auto') {
    throw new Error('FIRST_RELEASE_MODE must be semi_auto or full_auto');
  }

  assertNotPlaceholder('JWT_SECRET', config.JWT_SECRET, nodeEnv);
  assertNotPlaceholder('FIELD_ENCRYPTION_KEY', config.FIELD_ENCRYPTION_KEY, nodeEnv);
  assertNotPlaceholder('HASH_SECRET', config.HASH_SECRET, nodeEnv);
  if (
    hasValue(config.AUTH_PROVIDER) &&
    config.AUTH_PROVIDER !== 'legacy' &&
    config.AUTH_PROVIDER !== 'supabase'
  ) {
    throw new Error('AUTH_PROVIDER must be legacy or supabase');
  }
  if (config.AUTH_PROVIDER === 'supabase') {
    assertUrl('SUPABASE_URL', config.SUPABASE_URL ?? '');
    if (!hasValue(config.SUPABASE_ANON_KEY) && !hasValue(config.SUPABASE_PUBLISHABLE_KEY)) {
      throw new Error('SUPABASE_ANON_KEY or SUPABASE_PUBLISHABLE_KEY is required');
    }
    if (!hasValue(config.SUPABASE_SERVICE_ROLE_KEY) && !hasValue(config.SUPABASE_SECRET_KEY)) {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY is required');
    }
  }
  assertBooleanString('LEGACY_BUSINESS_READ_ONLY', config.LEGACY_BUSINESS_READ_ONLY);
  if (hasValue(config.LEGACY_BUSINESS_FROZEN_AT)) {
    const frozenAt = new Date(config.LEGACY_BUSINESS_FROZEN_AT!);
    if (Number.isNaN(frozenAt.getTime())) {
      throw new Error('LEGACY_BUSINESS_FROZEN_AT must be a valid ISO date-time');
    }
  }
  assertBooleanString(
    'APPLE_OFFICIAL_PRICE_POLL_ENABLED',
    config.APPLE_OFFICIAL_PRICE_POLL_ENABLED
  );
  assertBooleanString(
    'APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP',
    config.APPLE_OFFICIAL_PRICE_POLL_RUN_ON_STARTUP
  );
  assertBooleanString(
    'APPLE_OFFICIAL_PRICE_POLL_BOOTSTRAP_PROVIDERS',
    config.APPLE_OFFICIAL_PRICE_POLL_BOOTSTRAP_PROVIDERS
  );
  assertBooleanString('APPLE_WEB_CHECK_WORKER_ENABLED', config.APPLE_WEB_CHECK_WORKER_ENABLED);
  assertBooleanString(
    'APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED',
    config.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED
  );
  assertEnumString('APPLE_WEB_CHECK_PROCESS_ROLE', config.APPLE_WEB_CHECK_PROCESS_ROLE, [
    'api',
    'dedicated_worker'
  ]);
  assertBooleanString(
    'APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP',
    config.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP
  );
  assertBooleanString('APPLE_WEB_CHECK_HEADLESS', config.APPLE_WEB_CHECK_HEADLESS);
  assertBooleanString(
    'APPLE_GIFT_CARD_BALANCE_QUERY_HEADLESS',
    config.APPLE_GIFT_CARD_BALANCE_QUERY_HEADLESS
  );
  assertBooleanString('APPLE_ACTION_WORKER_DISABLED', config.APPLE_ACTION_WORKER_DISABLED);
  assertBooleanString('APPLE_ACTION_WORKER_STRICT', config.APPLE_ACTION_WORKER_STRICT);
  assertBooleanString(
    'APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES',
    config.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES
  );
  assertBooleanString(
    'ID_BUSINESS_V2_APPLE_WORKER_ENABLED',
    config.ID_BUSINESS_V2_APPLE_WORKER_ENABLED
  );
  assertBooleanString(
    'ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP',
    config.ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP
  );
  assertBooleanString(
    'ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED',
    config.ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED
  );
  assertBooleanString(
    'ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP',
    config.ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP
  );
  assertBooleanString('ID_BUSINESS_V2_FREE_MANUAL_MODE', config.ID_BUSINESS_V2_FREE_MANUAL_MODE);
  assertOptionalSecret(
    'ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET',
    config.ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET
  );
  if (
    nodeEnv === 'production' &&
    config.SUPABASE_EDGE_FUNCTION === 'true' &&
    config.ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED !== 'false'
  ) {
    assertNotPlaceholder(
      'ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET',
      config.ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET,
      nodeEnv
    );
  }
  assertBooleanString('APPLE_BALANCE_WORKER_DISABLED', config.APPLE_BALANCE_WORKER_DISABLED);
  assertBooleanString('APPLE_BALANCE_WORKER_STRICT', config.APPLE_BALANCE_WORKER_STRICT);
  if (config.APPLE_WEB_CHECK_SING_BOX_API_URL) {
    assertUrl('APPLE_WEB_CHECK_SING_BOX_API_URL', config.APPLE_WEB_CHECK_SING_BOX_API_URL);
  }
  if (config.APPLE_WEB_CHECK_PROXY_SERVER) {
    assertUrl('APPLE_WEB_CHECK_PROXY_SERVER', config.APPLE_WEB_CHECK_PROXY_SERVER);
  }
  if (config.APPLE_WEB_CHECK_IP_CHECK_URL) {
    assertUrl('APPLE_WEB_CHECK_IP_CHECK_URL', config.APPLE_WEB_CHECK_IP_CHECK_URL);
  }
  assertAppleOfficialHttpsUrl('APPLE_WEB_CHECK_SIGN_IN_URL', config.APPLE_WEB_CHECK_SIGN_IN_URL);
  assertAppleOfficialHttpsUrl(
    'APPLE_ACTION_WORKER_SIGN_IN_URL',
    config.APPLE_ACTION_WORKER_SIGN_IN_URL
  );
  assertAppleOfficialHttpsUrl(
    'APPLE_ACTION_WORKER_CHECK_RENEWAL_URL',
    config.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL
  );
  assertAppleOfficialHttpsUrl(
    'APPLE_BALANCE_WORKER_SIGN_IN_URL',
    config.APPLE_BALANCE_WORKER_SIGN_IN_URL
  );
  assertAppleOfficialHttpsUrl(
    'APPLE_BALANCE_WORKER_BALANCE_URL',
    config.APPLE_BALANCE_WORKER_BALANCE_URL
  );
  assertAppleOfficialHttpsUrl(
    'APPLE_GIFT_CARD_BALANCE_QUERY_URL',
    config.APPLE_GIFT_CARD_BALANCE_QUERY_URL
  );
  assertProductionSmokeInputDir(
    'FULL_AUTOMATION_SMOKE_INPUT_DIR',
    config.FULL_AUTOMATION_SMOKE_INPUT_DIR,
    nodeEnv
  );
  assertBooleanString('APPLE_GIFT_CARD_OCR_ENABLED', config.APPLE_GIFT_CARD_OCR_ENABLED);
  if (config.APPLE_GIFT_CARD_BALANCE_QUERY_ARGS) {
    const args = JSON.parse(config.APPLE_GIFT_CARD_BALANCE_QUERY_ARGS) as unknown;
    if (!Array.isArray(args) || args.some((item) => typeof item !== 'string')) {
      throw new Error('APPLE_GIFT_CARD_BALANCE_QUERY_ARGS must be a JSON string array');
    }
  }
  if (config.APPLE_ACTION_WORKER_ARGS) {
    const args = JSON.parse(config.APPLE_ACTION_WORKER_ARGS) as unknown;
    if (!Array.isArray(args) || args.some((item) => typeof item !== 'string')) {
      throw new Error('APPLE_ACTION_WORKER_ARGS must be a JSON string array');
    }
  }
  assertJsonObjectString(
    'APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON',
    config.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON
  );
  assertJsonObjectString(
    'APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON',
    config.APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON
  );
  assertJsonObjectString(
    'APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON',
    config.APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON
  );
  assertJsonObjectString(
    'APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON',
    config.APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON
  );
  assertJsonObjectString(
    'APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON',
    config.APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON
  );
  if (config.APPLE_BALANCE_WORKER_ARGS) {
    const args = JSON.parse(config.APPLE_BALANCE_WORKER_ARGS) as unknown;
    if (!Array.isArray(args) || args.some((item) => typeof item !== 'string')) {
      throw new Error('APPLE_BALANCE_WORKER_ARGS must be a JSON string array');
    }
  }

  assertFullAutoProductionConfig(config, nodeEnv, firstReleaseMode);

  const officialPricePollIntervalMs = Number(
    config.APPLE_OFFICIAL_PRICE_POLL_INTERVAL_MS ?? 21600000
  );
  if (
    !Number.isInteger(officialPricePollIntervalMs) ||
    officialPricePollIntervalMs < 60000 ||
    officialPricePollIntervalMs > 7 * 24 * 60 * 60 * 1000
  ) {
    throw new Error('APPLE_OFFICIAL_PRICE_POLL_INTERVAL_MS must be between 60000 and 604800000');
  }

  const appleWebCheckIntervalMs = Number(config.APPLE_WEB_CHECK_WORKER_INTERVAL_MS ?? 60000);
  if (
    !Number.isInteger(appleWebCheckIntervalMs) ||
    appleWebCheckIntervalMs < 30000 ||
    appleWebCheckIntervalMs > 24 * 60 * 60 * 1000
  ) {
    throw new Error('APPLE_WEB_CHECK_WORKER_INTERVAL_MS must be between 30000 and 86400000');
  }

  const appleWebCheckMaxBatch = Number(config.APPLE_WEB_CHECK_WORKER_MAX_BATCH ?? 3);
  if (
    !Number.isInteger(appleWebCheckMaxBatch) ||
    appleWebCheckMaxBatch <= 0 ||
    appleWebCheckMaxBatch > 20
  ) {
    throw new Error('APPLE_WEB_CHECK_WORKER_MAX_BATCH must be between 1 and 20');
  }

  const appleWebCheckTimeoutMs = Number(config.APPLE_WEB_CHECK_TIMEOUT_MS ?? 45000);
  if (
    !Number.isInteger(appleWebCheckTimeoutMs) ||
    appleWebCheckTimeoutMs < 10000 ||
    appleWebCheckTimeoutMs > 5 * 60 * 1000
  ) {
    throw new Error('APPLE_WEB_CHECK_TIMEOUT_MS must be between 10000 and 300000');
  }

  const idBusinessV2AppleWorkerIntervalMs = Number(
    config.ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS ?? 15000
  );
  if (
    !Number.isInteger(idBusinessV2AppleWorkerIntervalMs) ||
    idBusinessV2AppleWorkerIntervalMs < 1000 ||
    idBusinessV2AppleWorkerIntervalMs > 600000
  ) {
    throw new Error('ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS must be between 1000 and 600000');
  }
  const idBusinessV2AppleWorkerMaxBatch = Number(config.ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH ?? 3);
  if (
    !Number.isInteger(idBusinessV2AppleWorkerMaxBatch) ||
    idBusinessV2AppleWorkerMaxBatch < 1 ||
    idBusinessV2AppleWorkerMaxBatch > 20
  ) {
    throw new Error('ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH must be between 1 and 20');
  }
  const idBusinessV2AppleWorkerStaleMs = Number(
    config.ID_BUSINESS_V2_APPLE_WORKER_STALE_MS ?? 600000
  );
  if (
    !Number.isInteger(idBusinessV2AppleWorkerStaleMs) ||
    idBusinessV2AppleWorkerStaleMs < 60000 ||
    idBusinessV2AppleWorkerStaleMs > 86400000
  ) {
    throw new Error('ID_BUSINESS_V2_APPLE_WORKER_STALE_MS must be between 60000 and 86400000');
  }
  assertOptionalPositiveAmount(
    'ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE',
    config.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE
  );
  assertOptionalPositiveAmount(
    'ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT',
    config.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT
  );

  const idBusinessV2ExchangeRateIntervalMs = Number(
    config.ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS ?? 900000
  );
  if (
    !Number.isInteger(idBusinessV2ExchangeRateIntervalMs) ||
    idBusinessV2ExchangeRateIntervalMs < 60000 ||
    idBusinessV2ExchangeRateIntervalMs > 86400000
  ) {
    throw new Error('ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS must be between 60000 and 86400000');
  }
  const idBusinessV2ExchangeRateStaleMs = Number(
    config.ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS ?? 600000
  );
  if (
    !Number.isInteger(idBusinessV2ExchangeRateStaleMs) ||
    idBusinessV2ExchangeRateStaleMs < 60000 ||
    idBusinessV2ExchangeRateStaleMs > 3600000
  ) {
    throw new Error('ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS must be between 60000 and 3600000');
  }

  const appleWebCheckManualInputTtlMs = Number(
    config.APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS ?? 300000
  );
  if (
    !Number.isInteger(appleWebCheckManualInputTtlMs) ||
    appleWebCheckManualInputTtlMs < 30000 ||
    appleWebCheckManualInputTtlMs > 15 * 60 * 1000
  ) {
    throw new Error('APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS must be between 30000 and 900000');
  }

  const appleGiftCardOcrTimeoutMs = Number(config.APPLE_GIFT_CARD_OCR_TIMEOUT_MS ?? 15000);
  if (
    !Number.isInteger(appleGiftCardOcrTimeoutMs) ||
    appleGiftCardOcrTimeoutMs < 1000 ||
    appleGiftCardOcrTimeoutMs > 120000
  ) {
    throw new Error('APPLE_GIFT_CARD_OCR_TIMEOUT_MS must be between 1000 and 120000');
  }

  const appleGiftCardBalanceQueryTimeoutMs = Number(
    config.APPLE_GIFT_CARD_BALANCE_QUERY_TIMEOUT_MS ?? 180000
  );
  if (
    !Number.isInteger(appleGiftCardBalanceQueryTimeoutMs) ||
    appleGiftCardBalanceQueryTimeoutMs < 5000 ||
    appleGiftCardBalanceQueryTimeoutMs > 600000
  ) {
    throw new Error('APPLE_GIFT_CARD_BALANCE_QUERY_TIMEOUT_MS must be between 5000 and 600000');
  }

  const appleActionWorkerTimeoutMs = Number(config.APPLE_ACTION_WORKER_TIMEOUT_MS ?? 180000);
  if (
    !Number.isInteger(appleActionWorkerTimeoutMs) ||
    appleActionWorkerTimeoutMs < 5000 ||
    appleActionWorkerTimeoutMs > 600000
  ) {
    throw new Error('APPLE_ACTION_WORKER_TIMEOUT_MS must be between 5000 and 600000');
  }

  const appleBalanceWorkerTimeoutMs = Number(config.APPLE_BALANCE_WORKER_TIMEOUT_MS ?? 180000);
  if (
    !Number.isInteger(appleBalanceWorkerTimeoutMs) ||
    appleBalanceWorkerTimeoutMs < 5000 ||
    appleBalanceWorkerTimeoutMs > 600000
  ) {
    throw new Error('APPLE_BALANCE_WORKER_TIMEOUT_MS must be between 5000 and 600000');
  }

  return {
    ...config,
    NODE_ENV: nodeEnv,
    APP_PORT: String(appPort),
    FIRST_RELEASE_MODE: firstReleaseMode,
    LEGACY_BUSINESS_READ_ONLY: config.LEGACY_BUSINESS_READ_ONLY ?? 'true',
    LEGACY_BUSINESS_FROZEN_AT: config.LEGACY_BUSINESS_FROZEN_AT ?? '',
    APPLE_OFFICIAL_PRICE_POLL_INTERVAL_MS: String(officialPricePollIntervalMs),
    APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED:
      config.APPLE_WEB_CHECK_DEDICATED_WORKER_ENABLED ?? 'false',
    APPLE_WEB_CHECK_PROCESS_ROLE: config.APPLE_WEB_CHECK_PROCESS_ROLE ?? 'api',
    APPLE_WEB_CHECK_WORKER_ENABLED: config.APPLE_WEB_CHECK_WORKER_ENABLED ?? 'true',
    APPLE_WEB_CHECK_WORKER_INTERVAL_MS: String(appleWebCheckIntervalMs),
    APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP: config.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP ?? 'true',
    APPLE_WEB_CHECK_WORKER_MAX_BATCH: String(appleWebCheckMaxBatch),
    APPLE_WEB_CHECK_TIMEOUT_MS: String(appleWebCheckTimeoutMs),
    APPLE_WEB_CHECK_HEADLESS: config.APPLE_WEB_CHECK_HEADLESS ?? 'true',
    APPLE_WEB_CHECK_SESSION_DIR:
      config.APPLE_WEB_CHECK_SESSION_DIR ?? '.runtime/apple-web-sessions',
    APPLE_WEB_CHECK_MANUAL_INPUT_TTL_MS: String(appleWebCheckManualInputTtlMs),
    APPLE_WEB_CHECK_SIGN_IN_URL:
      config.APPLE_WEB_CHECK_SIGN_IN_URL ?? 'https://account.apple.com/sign-in',
    APPLE_ACTION_WORKER_DISABLED: config.APPLE_ACTION_WORKER_DISABLED ?? 'false',
    APPLE_ACTION_WORKER_COMMAND: hasValue(config.APPLE_ACTION_WORKER_COMMAND)
      ? config.APPLE_ACTION_WORKER_COMMAND
      : 'node',
    APPLE_ACTION_WORKER_ARGS: hasValue(config.APPLE_ACTION_WORKER_ARGS)
      ? config.APPLE_ACTION_WORKER_ARGS
      : '["scripts/apple-action-worker.mjs"]',
    APPLE_ACTION_WORKER_TIMEOUT_MS: String(appleActionWorkerTimeoutMs),
    APPLE_ACTION_WORKER_STRICT: config.APPLE_ACTION_WORKER_STRICT ?? 'false',
    APPLE_ACTION_WORKER_SIGN_IN_URL:
      config.APPLE_ACTION_WORKER_SIGN_IN_URL ?? 'https://account.apple.com/sign-in',
    APPLE_ACTION_WORKER_CHECK_RENEWAL_URL:
      config.APPLE_ACTION_WORKER_CHECK_RENEWAL_URL ?? 'https://account.apple.com/account/manage',
    APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES:
      config.APPLE_ACTION_WORKER_ALLOW_DESTRUCTIVE_RECIPES ?? 'false',
    APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON: config.APPLE_ACTION_WORKER_TOPUP_RECIPE_JSON ?? '',
    APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON:
      config.APPLE_ACTION_WORKER_OPEN_SUBSCRIPTION_RECIPE_JSON ?? '',
    APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON:
      config.APPLE_ACTION_WORKER_CANCEL_SUBSCRIPTION_RECIPE_JSON ?? '',
    APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON:
      config.APPLE_ACTION_WORKER_CHANGE_PHONE_RECIPE_JSON ?? '',
    APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON:
      config.APPLE_ACTION_WORKER_CHANGE_SECURITY_RECIPE_JSON ?? '',
    ID_BUSINESS_V2_APPLE_WORKER_ENABLED: config.ID_BUSINESS_V2_APPLE_WORKER_ENABLED ?? 'false',
    ID_BUSINESS_V2_APPLE_WORKER_INTERVAL_MS: String(idBusinessV2AppleWorkerIntervalMs),
    ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP:
      config.ID_BUSINESS_V2_APPLE_WORKER_RUN_ON_STARTUP ?? 'true',
    ID_BUSINESS_V2_APPLE_WORKER_MAX_BATCH: String(idBusinessV2AppleWorkerMaxBatch),
    ID_BUSINESS_V2_APPLE_WORKER_STALE_MS: String(idBusinessV2AppleWorkerStaleMs),
    ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE:
      config.ID_BUSINESS_V2_APPLE_TOPUP_MAX_FACE_VALUE ?? '',
    ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT:
      config.ID_BUSINESS_V2_APPLE_OPEN_MAX_BALANCE_AMOUNT ?? '',
    ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED:
      config.ID_BUSINESS_V2_EXCHANGE_RATE_AUTO_ENABLED ?? 'true',
    ID_BUSINESS_V2_EXCHANGE_RATE_INTERVAL_MS: String(idBusinessV2ExchangeRateIntervalMs),
    ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP:
      config.ID_BUSINESS_V2_EXCHANGE_RATE_RUN_ON_STARTUP ?? 'true',
    ID_BUSINESS_V2_EXCHANGE_RATE_STALE_MS: String(idBusinessV2ExchangeRateStaleMs),
    ID_BUSINESS_V2_FREE_MANUAL_MODE: config.ID_BUSINESS_V2_FREE_MANUAL_MODE ?? 'false',
    ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET: config.ID_BUSINESS_V2_EXCHANGE_RATE_CRON_SECRET ?? '',
    APPLE_BALANCE_WORKER_DISABLED: config.APPLE_BALANCE_WORKER_DISABLED ?? 'false',
    APPLE_BALANCE_WORKER_COMMAND: hasValue(config.APPLE_BALANCE_WORKER_COMMAND)
      ? config.APPLE_BALANCE_WORKER_COMMAND
      : 'node',
    APPLE_BALANCE_WORKER_ARGS: hasValue(config.APPLE_BALANCE_WORKER_ARGS)
      ? config.APPLE_BALANCE_WORKER_ARGS
      : '["scripts/apple-account-balance-worker.mjs"]',
    APPLE_BALANCE_WORKER_TIMEOUT_MS: String(appleBalanceWorkerTimeoutMs),
    APPLE_BALANCE_WORKER_STRICT: config.APPLE_BALANCE_WORKER_STRICT ?? 'false',
    APPLE_BALANCE_WORKER_SIGN_IN_URL:
      config.APPLE_BALANCE_WORKER_SIGN_IN_URL ?? 'https://account.apple.com/sign-in',
    APPLE_BALANCE_WORKER_BALANCE_URL:
      config.APPLE_BALANCE_WORKER_BALANCE_URL ?? 'https://account.apple.com/account/manage',
    APPLE_GIFT_CARD_OCR_TIMEOUT_MS: String(appleGiftCardOcrTimeoutMs),
    APPLE_GIFT_CARD_BALANCE_QUERY_TIMEOUT_MS: String(appleGiftCardBalanceQueryTimeoutMs)
  };
}
